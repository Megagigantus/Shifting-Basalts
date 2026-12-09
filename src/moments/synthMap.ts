// 3D map, Warden boss, reveal, and token-step cue recipes (wardenPiston, wardenSlam, wardenBloodied, doorReveal, enemyReveal, tokenStep).
// Receives SynthKit from synth.ts to avoid circular runtime imports.
import soundDesignData from '../data/sound-design.json'
import type { Recipe, SynthKit, Voice } from './synth'
import {
  boundedGappedTimes,
  clampFreq,
  clampPan,
  makeInharmonicTone,
  makeStoneKnock,
  makeSubThump,
  pickOne,
  rndInt,
  rndRange,
} from './synthTricks'

export type MapKey =
  | 'wardenPiston'
  | 'wardenSlam'
  | 'wardenBloodied'
  | 'doorReveal'
  | 'enemyReveal'
  | 'tokenStep'

/** Ring times in seconds for each map cue, covering the shared hall reverb tail. */
export const MAP_LENGTH: Record<MapKey, number> = {
  wardenPiston: soundDesignData.map.lengths.wardenPiston,
  wardenSlam: soundDesignData.map.lengths.wardenSlam,
  wardenBloodied: soundDesignData.map.lengths.wardenBloodied,
  doorReveal: soundDesignData.map.lengths.doorReveal,
  enemyReveal: soundDesignData.map.lengths.enemyReveal,
  tokenStep: soundDesignData.map.lengths.tokenStep,
}

interface EnemyRevealBase {
  breathFromHz: readonly number[]
  breathToHz: readonly number[]
  breathVol: number
  breathQ: number
  bodyDur: readonly number[]
  echoVolScale: number
  echoWet: number
  echoDry: number
}

type EnemyRevealFlavor =
  | (EnemyRevealBase & {
      style: 'shimmer'
      bedF0: readonly number[]
      bedF1: readonly number[]
      bedQ: number
      bedVol: number
      glintCount: readonly number[]
      glintGap: readonly number[]
      glintMaxSpan: number
      glintNotes: readonly number[]
      glintDur: number
      glintVol: number
      glintPanSpread: number
      echoDur: number
    })
  | (EnemyRevealBase & {
      style: 'stoneRune'
      grindF0: readonly number[]
      grindF1: readonly number[]
      grindRough: number
      grindDarkHz: number
      grindVol: number
      grindPan: readonly number[]
      runeDelayShare: number
      runeEndShare: number
      runeNotes: readonly number[]
      runeVol: number
      runeDur: number
      runeWet: number
      runeDry: number
      runePartials: readonly (readonly number[])[]
      echoDur: number
    })
  | (EnemyRevealBase & {
      style: 'clockwork'
      toneNotes: readonly number[]
      toneDetune: number
      toneLpHz: number
      toneVol: number
      clickCount: readonly number[]
      clickGap: readonly number[]
      clickMaxSpan: number
      clickF0: readonly number[]
      clickF1: readonly number[]
      clickDur: number
      clickVol: number
      clickTickHz: readonly number[]
      clickTickVol: number
      clickPanSpread: number
    })
  | (EnemyRevealBase & {
      style: 'fadePad'
      padNotes: readonly number[]
      padDetune: number
      padLpHz: number
      padVol: number
      wispNote: number
      wispVol: number
      wispDur: number
      wispPan: readonly number[]
      echoDur: number
    })
  | (EnemyRevealBase & {
      style: 'echoPulse'
      pulseCount: readonly number[]
      pulseGap: readonly number[]
      pulseNotes: readonly number[]
      pulseDur: number
      pulseVol: number
      pulseDecay: number
      pulseWetStart: number
      pulseWetEnd: number
      pulseDryStart: number
      pulseDryEnd: number
      pulsePanSpread: number
      pulsePartials: readonly (readonly number[])[]
      echoDur: number
    })
  | (EnemyRevealBase & {
      style: 'glassSweep'
      panEdge: number
      noiseF0: readonly number[]
      noiseF1: readonly number[]
      noiseQ: number
      noiseVol: number
      toneStartNote: number
      toneEndNote: number
      toneVol: number
      pingNote: number
      pingVol: number
      echoDur: number
    })
  | (EnemyRevealBase & {
      style: 'reverseBend'
      chordNotes: readonly number[]
      bendRatio: readonly number[]
      chordLpHz: number
      chordVol: number
      echoDur: number
    })

function resolveEnemyRevealFlavor(flavor: string | undefined): EnemyRevealFlavor {
  const flavors = soundDesignData.enemyRevealFlavors as Record<string, unknown>
  const raw =
    flavor && !flavor.startsWith('_') && Object.hasOwn(flavors, flavor)
      ? flavors[flavor]
      : flavors.default
  return raw as EnemyRevealFlavor
}

function shuffledItems<T>(v: Voice, items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(v.rnd() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

function playBentChord(
  kit: SynthKit,
  v: Voice,
  t: number,
  dur: number,
  notes: readonly number[],
  bendRatio: number,
  lpHz: number,
  vol: number,
  dry: number,
  wet: number,
  pan: number,
  k: number,
  reverseSwell: boolean,
): void {
  const end = t + dur
  const sum = kit.G(1)
  for (const note of notes) {
    const f0 = clampFreq(kit, kit.mtof(note) * k)
    const f1 = clampFreq(kit, f0 * bendRatio)
    for (const [type, mult, amp] of [
      ['triangle', 1, 0.55],
      ['sine', 1.004, 0.45],
    ] as const) {
      const startHz = clampFreq(kit, f0 * mult)
      const endHz = clampFreq(kit, f1 * mult)
      const o = kit.O(type, startHz, t, end + 0.05)
      o.frequency.setValueAtTime(startHz, t)
      o.frequency.exponentialRampToValueAtTime(endHz, end)
      const og = kit.G(amp / notes.length)
      o.connect(og)
      og.connect(sum)
    }
  }
  const lp = kit.F('lowpass', clampFreq(kit, lpHz * k), 0.75)
  const env = kit.G(0)
  if (reverseSwell) {
    const peakAt = t + dur * 0.88
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), peakAt)
    env.gain.linearRampToValueAtTime(0, end)
  } else {
    kit.swell(env.gain, t, Math.min(0.06, dur * 0.2), vol, dur * 0.15, Math.max(0.1, dur * 0.65))
  }
  sum.connect(lp)
  lp.connect(env)
  kit.out(env, v, dry, wet, pan)
}

function playEnemyRevealBodyAndEcho(
  kit: SynthKit,
  v: Voice,
  flv: EnemyRevealFlavor,
  bodyStart: number,
  bodyDur: number,
  echoDelay: number,
  panSpread: number,
  k: number,
): void {
  const bodyEnd = bodyStart + bodyDur

  switch (flv.style) {
    case 'stoneRune': {
      const pan = clampPan(rndRange(v, flv.grindPan))
      kit.slide(
        v,
        bodyStart,
        bodyDur,
        flv.grindVol,
        clampFreq(kit, rndRange(v, flv.grindF0) * k),
        clampFreq(kit, rndRange(v, flv.grindF1) * k),
        pan,
        { rough: flv.grindRough, dark: flv.grindDarkHz, wet: 0.3 },
      )
      const runeNote = pickOne(v, flv.runeNotes)
      const runeHz = kit.mtof(runeNote) * k
      const runeTime = bodyStart + bodyDur * flv.runeDelayShare
      makeInharmonicTone(
        kit,
        v,
        runeTime,
        runeHz,
        flv.runeVol,
        flv.runeDur,
        flv.runePartials,
        pan * 0.5,
        flv.runeWet,
        flv.runeDry,
      )
      const lastElemTime = bodyStart + bodyDur * flv.runeEndShare
      makeInharmonicTone(
        kit,
        v,
        lastElemTime + echoDelay,
        runeHz,
        flv.runeVol * flv.echoVolScale,
        flv.echoDur,
        flv.runePartials,
        clampPan(-pan * 0.4),
        flv.echoWet,
        flv.echoDry,
      )
      return
    }

    case 'clockwork': {
      const toneSum = kit.G(1)
      for (const note of flv.toneNotes) {
        const baseHz = clampFreq(kit, kit.mtof(note) * k)
        for (const [type, mult, amp] of [
          ['triangle', 1, 0.55],
          ['sine', flv.toneDetune, 0.45],
        ] as const) {
          const o = kit.O(type, clampFreq(kit, baseHz * mult), bodyStart, bodyEnd + 0.05)
          const og = kit.G(amp / flv.toneNotes.length)
          o.connect(og)
          og.connect(toneSum)
        }
      }
      const lp = kit.F('lowpass', clampFreq(kit, flv.toneLpHz * k), 1.1)
      const toneEnv = kit.G(0)
      kit.swell(toneEnv.gain, bodyStart, bodyDur * 0.2, flv.toneVol, bodyDur * 0.45, bodyDur * 0.35)
      toneSum.connect(lp)
      lp.connect(toneEnv)
      kit.out(toneEnv, v, 0.72, 0.4)

      const clickCount = rndInt(v, flv.clickCount)
      const clickTimes = boundedGappedTimes(
        v,
        bodyStart + 0.04,
        clickCount,
        flv.clickGap[0],
        flv.clickGap[1],
        (clickCount - 1) * flv.clickGap[0],
        Math.min(flv.clickMaxSpan, Math.max((clickCount - 1) * flv.clickGap[0], bodyDur - 0.08)),
      )
      let lastF0 = rndRange(v, flv.clickF0) * k
      let lastF1 = rndRange(v, flv.clickF1) * k
      let lastTickHz = rndRange(v, flv.clickTickHz) * k
      let lastPan = 0
      for (const ct of clickTimes) {
        lastF0 = rndRange(v, flv.clickF0) * k
        lastF1 = rndRange(v, flv.clickF1) * k
        lastTickHz = rndRange(v, flv.clickTickHz) * k
        lastPan = clampPan((v.rnd() * 2 - 1) * flv.clickPanSpread)
        makeStoneKnock(
          kit,
          v,
          ct,
          lastF0,
          lastF1,
          flv.clickDur,
          flv.clickVol,
          lastTickHz,
          flv.clickTickVol,
          lastPan,
          0.32,
          0.85,
        )
      }
      const lastClickTime = clickTimes[clickTimes.length - 1] ?? bodyStart
      makeStoneKnock(
        kit,
        v,
        lastClickTime + echoDelay,
        lastF0,
        lastF1,
        flv.clickDur * 1.15,
        flv.clickVol * flv.echoVolScale,
        lastTickHz * 0.9,
        flv.clickTickVol * flv.echoVolScale,
        clampPan(-lastPan * 0.6),
        flv.echoWet,
        flv.echoDry,
      )
      return
    }

    case 'fadePad': {
      const padSum = kit.G(1)
      for (const note of flv.padNotes) {
        const baseHz = clampFreq(kit, kit.mtof(note) * k)
        for (const [type, mult, amp] of [
          ['sine', 1, 0.6],
          ['triangle', flv.padDetune, 0.4],
        ] as const) {
          const o = kit.O(type, clampFreq(kit, baseHz * mult), bodyStart, bodyEnd + 0.06)
          const og = kit.G(amp / flv.padNotes.length)
          o.connect(og)
          og.connect(padSum)
        }
      }
      const lp = kit.F('lowpass', clampFreq(kit, flv.padLpHz * k), 0.7)
      const padEnv = kit.G(0)
      kit.swell(padEnv.gain, bodyStart, bodyDur * 0.64, flv.padVol, bodyDur * 0.1, bodyDur * 0.26)
      padSum.connect(lp)
      lp.connect(padEnv)
      kit.out(padEnv, v, 0.55, 0.68)

      const wispTime = bodyStart + bodyDur * 0.68
      const wispHz = clampFreq(kit, kit.mtof(flv.wispNote) * k)
      const wispPan = clampPan(rndRange(v, flv.wispPan))
      const wispOsc = kit.O('sine', wispHz, wispTime, wispTime + flv.wispDur + 0.05)
      const wispEnv = kit.G(0)
      kit.swell(wispEnv.gain, wispTime, flv.wispDur * 0.35, flv.wispVol, 0, flv.wispDur * 0.65)
      wispOsc.connect(wispEnv)
      kit.out(wispEnv, v, 0.5, 0.7, wispPan)

      const echoTime = wispTime + echoDelay
      const echoOsc = kit.O('sine', wispHz, echoTime, echoTime + flv.echoDur + 0.05)
      const echoEnv = kit.G(0)
      kit.swell(
        echoEnv.gain,
        echoTime,
        flv.echoDur * 0.25,
        flv.wispVol * flv.echoVolScale,
        0,
        flv.echoDur * 0.75,
      )
      echoOsc.connect(echoEnv)
      kit.out(echoEnv, v, flv.echoDry, flv.echoWet, clampPan(-wispPan * 0.7))
      return
    }

    case 'echoPulse': {
      const count = rndInt(v, flv.pulseCount)
      const gap = rndRange(v, flv.pulseGap)
      const note = pickOne(v, flv.pulseNotes)
      const baseHz = kit.mtof(note) * k
      const startSide = v.rnd() < 0.5 ? -1 : 1
      let lastTime = bodyStart
      let lastVol = flv.pulseVol
      let lastPan = 0

      for (let i = 0; i < count; i++) {
        const pt = bodyStart + i * gap
        const progress = count > 1 ? i / (count - 1) : 0
        const vol = flv.pulseVol * Math.pow(flv.pulseDecay, i)
        const wet = flv.pulseWetStart + progress * (flv.pulseWetEnd - flv.pulseWetStart)
        const dry = flv.pulseDryStart + progress * (flv.pulseDryEnd - flv.pulseDryStart)
        const pan = clampPan(startSide * (1 - progress * 1.5) * flv.pulsePanSpread)
        makeInharmonicTone(kit, v, pt, baseHz, vol, flv.pulseDur, flv.pulsePartials, pan, wet, dry)
        lastTime = pt
        lastVol = vol
        lastPan = pan
      }

      makeInharmonicTone(
        kit,
        v,
        lastTime + echoDelay,
        baseHz,
        lastVol * flv.echoVolScale,
        flv.echoDur,
        flv.pulsePartials,
        clampPan(-lastPan * 0.6),
        flv.echoWet,
        flv.echoDry,
      )
      return
    }

    case 'glassSweep': {
      const dir = v.rnd() < 0.5 ? -1 : 1
      const pan0 = clampPan(dir * flv.panEdge)
      const pan1 = clampPan(-dir * flv.panEdge)
      const sweepPan = kit.ctx().createStereoPanner()
      sweepPan.pan.setValueAtTime(pan0, bodyStart)
      sweepPan.pan.linearRampToValueAtTime(pan1, bodyEnd)

      const n = kit.N(bodyStart, bodyEnd + 0.05)
      const nf0 = clampFreq(kit, rndRange(v, flv.noiseF0) * k)
      const nf1 = clampFreq(kit, rndRange(v, flv.noiseF1) * k)
      const bp = kit.F('bandpass', nf0, flv.noiseQ)
      bp.frequency.setValueAtTime(nf0, bodyStart)
      bp.frequency.exponentialRampToValueAtTime(nf1, bodyEnd)
      const ng = kit.G(0)
      kit.swell(ng.gain, bodyStart, bodyDur * 0.35, flv.noiseVol, bodyDur * 0.15, bodyDur * 0.5)
      n.connect(bp)
      bp.connect(ng)
      ng.connect(sweepPan)

      const tf0 = clampFreq(kit, kit.mtof(flv.toneStartNote) * k)
      const tf1 = clampFreq(kit, kit.mtof(flv.toneEndNote) * k)
      const toneOsc = kit.O('sine', tf0, bodyStart, bodyEnd + 0.05)
      toneOsc.frequency.setValueAtTime(tf0, bodyStart)
      toneOsc.frequency.exponentialRampToValueAtTime(tf1, bodyEnd)
      const toneG = kit.G(0)
      kit.swell(toneG.gain, bodyStart, bodyDur * 0.4, flv.toneVol, bodyDur * 0.15, bodyDur * 0.45)
      toneOsc.connect(toneG)
      toneG.connect(sweepPan)
      kit.out(sweepPan, v, 0.65, 0.58)

      const pingTime = bodyEnd - 0.04
      const pingHz = clampFreq(kit, kit.mtof(flv.pingNote) * k)
      kit.ping(v, pingTime, pingHz, flv.pingVol, pan1, 0.45)

      const echoTime = pingTime + echoDelay
      const echoOsc = kit.O('sine', pingHz, echoTime, echoTime + flv.echoDur + 0.05)
      const echoG = kit.G(0)
      kit.perc(echoG.gain, echoTime, flv.pingVol * flv.echoVolScale, flv.echoDur, 0.005)
      echoOsc.connect(echoG)
      kit.out(echoG, v, flv.echoDry, flv.echoWet, clampPan(pan1 * 0.8))
      return
    }

    case 'reverseBend': {
      const bendRatio = rndRange(v, flv.bendRatio)
      const pan = clampPan((v.rnd() * 2 - 1) * panSpread)
      playBentChord(
        kit,
        v,
        bodyStart,
        bodyDur,
        flv.chordNotes,
        bendRatio,
        flv.chordLpHz,
        flv.chordVol,
        0.65,
        0.55,
        pan,
        k,
        true,
      )
      const lastElemTime = bodyEnd - 0.05
      playBentChord(
        kit,
        v,
        lastElemTime + echoDelay,
        flv.echoDur,
        flv.chordNotes,
        Math.min(0.99, bendRatio + 0.05),
        flv.chordLpHz * 0.85,
        flv.chordVol * flv.echoVolScale,
        flv.echoDry,
        flv.echoWet,
        clampPan(-pan * 0.65),
        k,
        false,
      )
      return
    }

    case 'shimmer': {
      const bedF0 = clampFreq(kit, rndRange(v, flv.bedF0) * k)
      const bedF1 = clampFreq(kit, rndRange(v, flv.bedF1) * k)
      const bedNoise = kit.N(bodyStart, bodyEnd + 0.05)
      const bedBp = kit.F('bandpass', bedF0, flv.bedQ)
      bedBp.frequency.setValueAtTime(bedF0, bodyStart)
      bedBp.frequency.exponentialRampToValueAtTime(bedF1, bodyEnd)
      const bedG = kit.G(0)
      kit.swell(bedG.gain, bodyStart, bodyDur * 0.3, flv.bedVol, bodyDur * 0.25, bodyDur * 0.45)
      bedNoise.connect(bedBp)
      bedBp.connect(bedG)
      kit.out(bedG, v, 0.5, 0.72)

      const glintCount = rndInt(v, flv.glintCount)
      const glintTimes = boundedGappedTimes(
        v,
        bodyStart + 0.04,
        glintCount,
        flv.glintGap[0],
        flv.glintGap[1],
        (glintCount - 1) * flv.glintGap[0],
        Math.min(flv.glintMaxSpan, Math.max((glintCount - 1) * flv.glintGap[0], bodyDur - 0.06)),
      )
      let lastNote = pickOne(v, flv.glintNotes)
      let lastPan = 0
      for (const gt of glintTimes) {
        lastNote = pickOne(v, flv.glintNotes)
        lastPan = clampPan((v.rnd() * 2 - 1) * flv.glintPanSpread)
        const go = kit.O('sine', clampFreq(kit, kit.mtof(lastNote) * k), gt, gt + flv.glintDur + 0.05)
        const gg = kit.G(0)
        kit.perc(gg.gain, gt, flv.glintVol, flv.glintDur, 0.006)
        go.connect(gg)
        kit.out(gg, v, 0.45, 0.75, lastPan)
      }
      const lastGlintTime = glintTimes[glintTimes.length - 1] ?? bodyStart
      const echoTime = lastGlintTime + echoDelay
      const echoOsc = kit.O(
        'sine',
        clampFreq(kit, kit.mtof(lastNote) * k),
        echoTime,
        echoTime + flv.echoDur + 0.05,
      )
      const echoG = kit.G(0)
      kit.perc(echoG.gain, echoTime, flv.glintVol * flv.echoVolScale, flv.echoDur, 0.008)
      echoOsc.connect(echoG)
      kit.out(echoG, v, flv.echoDry, flv.echoWet, clampPan(-lastPan * 0.6))
      return
    }
  }
}

/** Build the six 3D map, Warden, reveal, and token-step recipes from a SynthKit without importing synth.ts at runtime. */
export function mapRecipes(kit: SynthKit): Record<MapKey, Recipe> {
  return {
    wardenPiston(v, t, k) {
      const cfg = soundDesignData.map.wardenPiston

      // Lead: hydraulic stone groan (slow low sawtooth glide through 400..700 Hz LP + soft slide, 0.3..0.5 s).
      const leadDur = rndRange(v, cfg.leadDur)
      const leadEnd = t + leadDur
      const groanF0 = clampFreq(kit, rndRange(v, cfg.groanF0) * k)
      const groanF1 = clampFreq(kit, rndRange(v, cfg.groanF1) * k)
      const groanOsc = kit.O('sawtooth', groanF0, t, leadEnd + 0.06)
      groanOsc.frequency.setValueAtTime(groanF0, t)
      groanOsc.frequency.exponentialRampToValueAtTime(groanF1, leadEnd)
      const groanLp = kit.F('lowpass', clampFreq(kit, rndRange(v, cfg.groanLpHz) * k), cfg.groanLpQ)
      const groanG = kit.G(0)
      const groanAtt = Math.min(0.08, leadDur * 0.25)
      const groanRel = Math.min(0.14, leadDur * 0.35)
      kit.swell(
        groanG.gain,
        t,
        groanAtt,
        cfg.groanVol,
        Math.max(0, leadDur - groanAtt - groanRel),
        groanRel,
      )
      groanOsc.connect(groanLp)
      groanLp.connect(groanG)
      kit.out(groanG, v, 0.85, 0.28)

      kit.slide(
        v,
        t,
        leadDur,
        cfg.leadSlideVol,
        clampFreq(kit, rndRange(v, cfg.leadSlideF0) * k),
        clampFreq(kit, rndRange(v, cfg.leadSlideF1) * k),
        0,
        { rough: rndRange(v, cfg.leadSlideRough), dark: cfg.leadSlideDarkHz, wet: 0.26 },
      )

      // Body + Tail: three staggered hex section grinds (L/C/R in variant order, random direction),
      // each locking into a quiet wet gold chime in D at that section's pan.
      const panEdge = rndRange(v, cfg.panEdge)
      const panOrder = shuffledItems(v, [-panEdge, 0, panEdge])
      let secStart = leadEnd - cfg.bodyOverlap

      for (let i = 0; i < 3; i++) {
        const pan = clampPan(panOrder[i])
        const secDur = rndRange(v, cfg.sectionDur)
        const rising = v.rnd() < 0.5
        const f0 = clampFreq(kit, rndRange(v, rising ? cfg.riseF0 : cfg.sinkF0) * k)
        const f1 = clampFreq(kit, rndRange(v, rising ? cfg.riseF1 : cfg.sinkF1) * k)

        kit.slide(v, secStart, secDur, cfg.sectionVol, f0, f1, pan, {
          rough: rndRange(v, cfg.sectionRough),
          wet: 0.3,
        })

        const chimeTime = secStart + secDur + cfg.chimeDelay
        const chimeNote = pickOne(v, cfg.chimeNotes)
        const chimeDur = rndRange(v, cfg.chimeDur)
        makeInharmonicTone(
          kit,
          v,
          chimeTime,
          kit.mtof(chimeNote) * k,
          cfg.chimeVol,
          chimeDur,
          cfg.chimePartials,
          pan,
          cfg.chimeWet,
          cfg.chimeDry,
        )

        secStart += rndRange(v, cfg.sectionStagger)
      }
    },

    wardenSlam(v, t, k) {
      const cfg = soundDesignData.map.wardenSlam

      // Lead: wind-up groan (rising low groan + stone creak, 0.3..0.5 s).
      const leadDur = rndRange(v, cfg.leadDur)
      const leadEnd = t + leadDur
      const groanF0 = clampFreq(kit, rndRange(v, cfg.groanF0) * k)
      const groanF1 = clampFreq(kit, rndRange(v, cfg.groanF1) * k)
      const groanOsc = kit.O('sawtooth', groanF0, t, leadEnd + 0.04)
      groanOsc.frequency.setValueAtTime(groanF0, t)
      groanOsc.frequency.exponentialRampToValueAtTime(groanF1, leadEnd)

      const lpF0 = clampFreq(kit, rndRange(v, cfg.groanLpF0) * k)
      const lpF1 = clampFreq(kit, rndRange(v, cfg.groanLpF1) * k)
      const groanLp = kit.F('lowpass', lpF0, cfg.groanLpQ)
      groanLp.frequency.setValueAtTime(lpF0, t)
      groanLp.frequency.exponentialRampToValueAtTime(lpF1, leadEnd)

      const groanG = kit.G(0)
      kit.swell(groanG.gain, t, leadDur * 0.72, cfg.groanVol, leadDur * 0.1, leadDur * 0.18)
      groanOsc.connect(groanLp)
      groanLp.connect(groanG)
      kit.out(groanG, v, 0.85, 0.26)

      const creakStart = t + cfg.creakDelay
      const creakDur = Math.max(0.18, leadDur - cfg.creakDelay)
      const creakPan = clampPan((v.rnd() * 2 - 1) * cfg.creakPanSpread)
      kit.slide(
        v,
        creakStart,
        creakDur,
        cfg.creakVol,
        clampFreq(kit, rndRange(v, cfg.creakF0) * k),
        clampFreq(kit, rndRange(v, cfg.creakF1) * k),
        creakPan,
        { rough: rndRange(v, cfg.creakRough), panEnd: 0, wet: 0.28 },
      )

      // Body: impact with sub boom (70..90 -> 32..42 Hz, 0.5..0.8 s), heavy stone crack, and low-mid thump.
      const impactTime = leadEnd - cfg.impactOverlap
      const subF0 = rndRange(v, cfg.subF0) * k
      const subF1 = rndRange(v, cfg.subF1) * k
      const subDur = rndRange(v, cfg.subDur)
      makeSubThump(kit, v, impactTime, subF0, subF1, subDur, cfg.subVol, 0, cfg.subWet)

      const triF0 = clampFreq(kit, subF0)
      const triF1 = clampFreq(kit, subF1)
      const subTri = kit.O('triangle', triF0, impactTime, impactTime + subDur + 0.05)
      subTri.frequency.setValueAtTime(triF0, impactTime)
      subTri.frequency.exponentialRampToValueAtTime(triF1, impactTime + subDur * 0.48)
      const subTriLp = kit.F('lowpass', clampFreq(kit, cfg.subTriLpHz * k), 0.8)
      const subTriG = kit.G(0)
      kit.perc(subTriG.gain, impactTime, cfg.subTriVol, subDur * 0.85, 0.005)
      subTri.connect(subTriLp)
      subTriLp.connect(subTriG)
      kit.out(subTriG, v, 0.85, 0.22)

      makeStoneKnock(
        kit,
        v,
        impactTime,
        rndRange(v, cfg.crackF0) * k,
        rndRange(v, cfg.crackF1) * k,
        cfg.crackDur,
        cfg.crackVol,
        rndRange(v, cfg.crackTickHz) * k,
        cfg.crackTickVol,
        0,
        0.28,
      )
      kit.noiseBurst(
        v,
        impactTime,
        'bandpass',
        clampFreq(kit, rndRange(v, cfg.crackBurstHz) * k),
        1.1,
        cfg.crackBurstVol,
        cfg.crackBurstDur,
        0.24,
      )
      kit.thud(
        v,
        impactTime + 0.008,
        clampFreq(kit, rndRange(v, cfg.thumpF0) * k),
        clampFreq(kit, rndRange(v, cfg.thumpF1) * k),
        cfg.thumpVol,
        cfg.thumpDur,
      )

      // Tail: rubble rain (5..8 small knocks >= 115 ms apart, fading, wide pan) + triangle floor rumble (~1 s).
      const rubbleStart = impactTime + rndRange(v, cfg.rubbleDelay)
      const rubbleCount = rndInt(v, cfg.rubbleCount)
      const rubbleTimes = boundedGappedTimes(
        v,
        rubbleStart,
        rubbleCount,
        cfg.rubbleGap[0],
        cfg.rubbleGap[1],
        (rubbleCount - 1) * cfg.rubbleGap[0],
        cfg.rubbleMaxSpan,
      )
      for (let i = 0; i < rubbleTimes.length; i++) {
        const progress = rubbleTimes.length > 1 ? i / (rubbleTimes.length - 1) : 1
        const decay = 1 - progress * 0.72
        const pan = clampPan((v.rnd() * 2 - 1) * cfg.rubblePanSpread)
        makeStoneKnock(
          kit,
          v,
          rubbleTimes[i],
          rndRange(v, cfg.rubbleF0) * k,
          rndRange(v, cfg.rubbleF1) * k,
          rndRange(v, cfg.rubbleDur),
          cfg.rubbleVol * decay,
          rndRange(v, cfg.rubbleTickHz) * k,
          cfg.rubbleTickVol * decay,
          pan,
          0.32 + progress * 0.35,
          0.85 - progress * 0.35,
        )
      }

      const rumbleStart = impactTime + cfg.rumbleDelay
      const rumbleDur = rndRange(v, cfg.rumbleDur)
      const rumbleEnd = rumbleStart + rumbleDur
      const rumbleF0 = clampFreq(kit, rndRange(v, cfg.rumbleF0) * k)
      const rumbleF1 = clampFreq(kit, rndRange(v, cfg.rumbleF1) * k)
      const rumbleOsc = kit.O('triangle', rumbleF0, rumbleStart, rumbleEnd + 0.06)
      rumbleOsc.frequency.setValueAtTime(rumbleF0, rumbleStart)
      rumbleOsc.frequency.exponentialRampToValueAtTime(rumbleF1, rumbleEnd)
      const rumbleLp = kit.F('lowpass', clampFreq(kit, cfg.rumbleLpHz * k), 0.7)
      const rumbleG = kit.G(0)
      kit.swell(
        rumbleG.gain,
        rumbleStart,
        0.08,
        cfg.rumbleVol,
        0.1,
        Math.max(0.2, rumbleDur - 0.18),
      )
      rumbleOsc.connect(rumbleLp)
      rumbleLp.connect(rumbleG)
      kit.out(rumbleG, v, 0.85, 0.35)
    },

    wardenBloodied(v, t, k) {
      const cfg = soundDesignData.map.wardenBloodied

      // Lead: lens crack (bright noise burst + 2..3 high inharmonic pings at once, then 1 follow-up crack 65..115 ms later).
      kit.noiseBurst(
        v,
        t,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.crackNoiseHz) * k),
        0.8,
        cfg.crackNoiseVol,
        cfg.crackNoiseDur,
        0.28,
      )
      const pingCount = rndInt(v, cfg.crackPingCount)
      const crackNotes = shuffledItems(v, cfg.crackNotes)
      const pingPans = pingCount === 3 ? [-cfg.crackPingPan, 0, cfg.crackPingPan] : [-cfg.crackPingPan, cfg.crackPingPan]
      for (let i = 0; i < pingCount; i++) {
        const note = crackNotes[i % crackNotes.length]
        const freq = clampFreq(kit, kit.mtof(note) * rndRange(v, cfg.crackPingDetune) * k)
        kit.ping(v, t, freq, cfg.crackPingVol, clampPan(pingPans[i]), 0.32)
      }

      const followupTime = t + rndRange(v, cfg.followupDelay)
      kit.noiseBurst(
        v,
        followupTime,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.crackNoiseHz) * 1.12 * k),
        0.85,
        cfg.crackNoiseVol * cfg.followupScale,
        cfg.crackNoiseDur * 0.85,
        0.3,
        clampPan((v.rnd() * 2 - 1) * cfg.crackPingPan),
      )
      const followNote = pickOne(v, cfg.crackNotes)
      kit.ping(
        v,
        followupTime,
        clampFreq(kit, kit.mtof(followNote) * rndRange(v, cfg.crackPingDetune) * k),
        cfg.crackPingVol * cfg.followupScale,
        clampPan((v.rnd() * 2 - 1) * cfg.crackPingPan),
        0.35,
      )

      // Body: rune hum swelling (low D tone with fifth above and slight detune, soft lowpass opening over 0.6..0.9 s).
      const humStart = t + rndRange(v, cfg.humDelay)
      const humDur = rndRange(v, cfg.humDur)
      const humEnd = humStart + humDur
      const rootHz = clampFreq(kit, kit.mtof(cfg.humNote) * k)
      const detune = rndRange(v, cfg.humDetune)
      const humSum = kit.G(1)
      for (const [type, mult, amp] of [
        ['sawtooth', 1, 0.42],
        ['triangle', detune, 0.38],
        ['triangle', cfg.humFifthRatio, 0.28],
      ] as const) {
        const o = kit.O(type, clampFreq(kit, rootHz * mult), humStart, humEnd + 0.06)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(humSum)
      }
      const humLpF0 = clampFreq(kit, cfg.humLpF0 * k)
      const humLpF1 = clampFreq(kit, cfg.humLpF1 * k)
      const humLp = kit.F('lowpass', humLpF0, cfg.humLpQ)
      humLp.frequency.setValueAtTime(humLpF0, humStart)
      humLp.frequency.exponentialRampToValueAtTime(humLpF1, humStart + humDur * 0.72)
      const humEnv = kit.G(0)
      kit.swell(humEnv.gain, humStart, humDur * 0.55, cfg.humVol, humDur * 0.15, humDur * 0.3)
      humSum.connect(humLp)
      humLp.connect(humEnv)
      kit.out(humEnv, v, 0.78, 0.42)

      // Tail: meadow-light chime (3 or 4 warm bell notes from D major, spread 110..155 ms, uneven harmonics, long wet tail).
      const chimeCount = rndInt(v, cfg.chimeCount)
      const orderedNotes =
        v.rnd() < 0.5
          ? cfg.chimeNotes.slice(0, chimeCount)
          : shuffledItems(v, cfg.chimeNotes).slice(0, chimeCount)
      const panDir = v.rnd() < 0.5 ? 1 : -1
      let chimeTime = humStart + humDur * cfg.chimeStartShare

      for (let i = 0; i < orderedNotes.length; i++) {
        const normPos = orderedNotes.length > 1 ? i / (orderedNotes.length - 1) - 0.5 : 0
        const pan = clampPan(panDir * normPos * cfg.chimePanSpread)
        const chimeDur = rndRange(v, cfg.chimeDur)
        makeInharmonicTone(
          kit,
          v,
          chimeTime,
          kit.mtof(orderedNotes[i]) * k,
          cfg.chimeVol,
          chimeDur,
          cfg.chimePartials,
          pan,
          cfg.chimeWet,
          cfg.chimeDry,
        )
        chimeTime += rndRange(v, cfg.chimeGap)
      }
    },

    doorReveal(v, t, k) {
      const cfg = soundDesignData.map.doorReveal

      // Lead: soft rune click (quiet muted tick with a little ring).
      kit.noiseBurst(
        v,
        t,
        'bandpass',
        clampFreq(kit, rndRange(v, cfg.clickNoiseHz) * k),
        cfg.clickQ,
        cfg.clickVol,
        cfg.clickDur,
        0.24,
      )
      makeInharmonicTone(
        kit,
        v,
        t,
        kit.mtof(cfg.clickRingNote) * k,
        cfg.clickRingVol,
        cfg.clickRingDur,
        cfg.clickRingPartials,
        0,
        0.38,
        0.7,
      )

      // Body: warm rising glow tone (two soft tones a fifth apart in D, rising gently over 0.5..0.8 s, swelling).
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const bodyDur = rndRange(v, cfg.bodyDur)
      const bodyEnd = bodyStart + bodyDur
      const baseNote = pickOne(v, cfg.glowNotes)
      const baseHz = clampFreq(kit, kit.mtof(baseNote) * k)
      const riseRatio = Math.pow(2, rndRange(v, cfg.glowRiseSemitones) / 12)

      const glowSum = kit.G(1)
      for (const [type, mult, amp] of [
        ['sine', 1, 0.72],
        ['triangle', cfg.glowFifthRatio, cfg.glowFifthVol],
      ] as const) {
        const f0 = clampFreq(kit, baseHz * mult)
        const f1 = clampFreq(kit, f0 * riseRatio)
        const o = kit.O(type, f0, bodyStart, bodyEnd + 0.05)
        o.frequency.setValueAtTime(f0, bodyStart)
        o.frequency.exponentialRampToValueAtTime(f1, bodyEnd)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(glowSum)
      }
      const glowLp = kit.F('lowpass', clampFreq(kit, cfg.glowLpHz * k), 0.7)
      const glowEnv = kit.G(0)
      kit.swell(glowEnv.gain, bodyStart, bodyDur * 0.45, cfg.glowVol, bodyDur * 0.2, bodyDur * 0.35)
      glowSum.connect(glowLp)
      glowLp.connect(glowEnv)
      kit.out(glowEnv, v, 0.7, 0.52)

      // Tail: gold bell (inharmonic, in D, 0.8..1.2 s ring).
      const bellTime = bodyEnd - cfg.bellOverlap
      const bellNote = pickOne(v, cfg.bellNotes)
      const bellDur = rndRange(v, cfg.bellDur)
      makeInharmonicTone(
        kit,
        v,
        bellTime,
        kit.mtof(bellNote) * k,
        cfg.bellVol,
        bellDur,
        cfg.bellPartials,
        0,
        cfg.bellWet,
        cfg.bellDry,
      )
    },

    enemyReveal(v, t, k) {
      const cfg = soundDesignData.map.enemyReveal
      const flv = resolveEnemyRevealFlavor(v.flavor)

      // Lead: spectral breath (bandpassed noise swelling and fading, 0.25..0.4 s).
      const breathDur = rndRange(v, cfg.breathDur)
      const breathPan = clampPan((v.rnd() * 2 - 1) * cfg.breathPanSpread)
      kit.breath(
        v,
        t,
        breathDur,
        flv.breathVol,
        clampFreq(kit, rndRange(v, flv.breathFromHz) * k),
        clampFreq(kit, rndRange(v, flv.breathToHz) * k),
        cfg.breathWet,
        flv.breathQ,
        breathPan,
      )

      // Body (0.4..0.8 s) + Tail (short echo of the body's last element, 150..250 ms later).
      const bodyStart = t + breathDur - cfg.bodyOverlap
      const bodyDur = rndRange(v, flv.bodyDur)
      const echoDelay = rndRange(v, cfg.echoDelay)
      playEnemyRevealBodyAndEcho(kit, v, flv, bodyStart, bodyDur, echoDelay, cfg.panSpread, k)
    },

    tokenStep(v, t, k) {
      const cfg = soundDesignData.map.tokenStep
      const pan = clampPan(rndRange(v, cfg.panSpread))

      // Lead: light stone step (short low-mid knock with soft body, pitch and colour varying per variant).
      const stepF0 = rndRange(v, cfg.stepF0) * k
      const stepF1 = rndRange(v, cfg.stepF1) * k
      const stepDur = rndRange(v, cfg.stepDur)
      const tickHz = rndRange(v, cfg.tickHz) * k
      makeStoneKnock(
        kit,
        v,
        t,
        stepF0,
        stepF1,
        stepDur,
        cfg.stepVol,
        tickHz,
        cfg.tickVol,
        pan,
        cfg.stepWet,
        cfg.stepDry,
      )

      const softDur = rndRange(v, cfg.softBodyDur)
      const softF0 = clampFreq(kit, rndRange(v, cfg.softBodyF0) * k)
      const softF1 = clampFreq(kit, rndRange(v, cfg.softBodyF1) * k)
      const softOsc = kit.O('triangle', softF0, t, t + softDur + 0.04)
      softOsc.frequency.setValueAtTime(softF0, t)
      softOsc.frequency.exponentialRampToValueAtTime(softF1, t + softDur * 0.5)
      const softLp = kit.F('lowpass', clampFreq(kit, cfg.softBodyLpHz * k), 0.7)
      const softG = kit.G(0)
      kit.perc(softG.gain, t, cfg.softBodyVol, softDur, 0.004)
      softOsc.connect(softLp)
      softLp.connect(softG)
      kit.out(softG, v, cfg.stepDry, cfg.stepWet, pan)

      // Body: none.
      // Tail: one tiny dust tick (very quiet high tick 40..90 ms after the step).
      const dustTime = t + rndRange(v, cfg.dustDelay)
      const dustPan = clampPan(pan + rndRange(v, cfg.dustPanOffset))
      kit.noiseBurst(
        v,
        dustTime,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.dustHz) * k),
        1.4,
        cfg.dustVol,
        cfg.dustDur,
        cfg.dustWet,
        dustPan,
      )
    },
  }
}
