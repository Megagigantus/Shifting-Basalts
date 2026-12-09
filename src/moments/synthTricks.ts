// Room-trick cue recipes (snapPillar, staticVent, shatterStep, crushingColumns, ricochetMonolith, magneticFloor).
// Receives SynthKit from synth.ts to avoid circular runtime imports.
import soundDesignData from '../data/sound-design.json'
import type { Recipe, SynthKit, Voice } from './synth'

export type TrickKey =
  | 'snapPillar'
  | 'staticVent'
  | 'shatterStep'
  | 'crushingColumns'
  | 'ricochetMonolith'
  | 'magneticFloor'

/** Ring times in seconds for each trick cue, covering the shared hall reverb tail. */
export const TRICK_LENGTH: Record<TrickKey, number> = {
  snapPillar: soundDesignData.tricks.lengths.snapPillar,
  staticVent: soundDesignData.tricks.lengths.staticVent,
  shatterStep: soundDesignData.tricks.lengths.shatterStep,
  crushingColumns: soundDesignData.tricks.lengths.crushingColumns,
  ricochetMonolith: soundDesignData.tricks.lengths.ricochetMonolith,
  magneticFloor: soundDesignData.tricks.lengths.magneticFloor,
}

/**
 * Per-recipe level trims. Starts at 1 for each key; the loudness task will
 * measure and tune them.
 */
export const TRICK_TRIM: Record<TrickKey, number> = {
  // Rough starting levels: loudest 300 ms raised toward about -15 dB, capped so peaks stay under 0.9.
  // The loudness task replaces these with measured values.
  snapPillar: 1.8,
  staticVent: 1.66,
  shatterStep: 2.8,
  crushingColumns: 1.5,
  ricochetMonolith: 1.8,
  magneticFloor: 1,
}

export function clampPan(pan: number): number {
  return Math.max(-1, Math.min(1, pan))
}

export function clampFreq(kit: SynthKit, hz: number): number {
  const nyq = kit.ctx().sampleRate * 0.45
  return Math.max(20, Math.min(nyq, hz))
}

export function rndRange(v: Voice, range: readonly number[]): number {
  return range[0] + v.rnd() * (range[1] - range[0])
}

export function rndInt(v: Voice, range: readonly number[]): number {
  return Math.min(range[1], Math.floor(range[0] + v.rnd() * (range[1] - range[0] + 1)))
}

export function pickOne<T>(v: Voice, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(v.rnd() * items.length))]
}

/** Generate `count` irregular times inside `[start, start + span]` respecting `minGap`. */
export function spacedTimes(v: Voice, start: number, span: number, count: number, minGap: number): number[] {
  if (count <= 0) return []
  if (count === 1) return [start]
  const gapCount = count - 1
  const slack = Math.max(0, span - gapCount * minGap)
  const weights: number[] = []
  let weightSum = 0
  for (let i = 0; i < gapCount; i++) {
    const w = 0.15 + Math.pow(v.rnd(), 1.35) * 1.6
    weights.push(w)
    weightSum += w
  }
  const out: number[] = []
  let cursor = start
  for (let i = 0; i < count; i++) {
    out.push(cursor)
    if (i < gapCount) {
      const share = weightSum > 0 ? weights[i] / weightSum : 1 / gapCount
      cursor += minGap + slack * share
    }
  }
  return out
}

/**
 * Generate `count` irregular event times whose gaps each stay inside `[minGap, maxGap]`
 * while keeping total span within `[minSpan, maxSpan]`.
 */
export function boundedGappedTimes(
  v: Voice,
  start: number,
  count: number,
  minGap: number,
  maxGap: number,
  minSpan: number,
  maxSpan: number,
  includeInitialGap = false,
): number[] {
  if (count <= 0) return []
  const gapCount = includeInitialGap ? count : count - 1
  if (gapCount === 0) return [start]

  const gaps: number[] = []
  let total = 0
  for (let i = 0; i < gapCount; i++) {
    const g = minGap + v.rnd() * (maxGap - minGap)
    gaps.push(g)
    total += g
  }

  const targetMin = Math.min(gapCount * maxGap, Math.max(gapCount * minGap, minSpan))
  const targetMax = Math.max(targetMin, Math.min(gapCount * maxGap, maxSpan))

  if (total > targetMax) {
    const excess = total - gapCount * minGap
    if (excess > 0) {
      const scale = Math.max(0, (targetMax - gapCount * minGap) / excess)
      for (let i = 0; i < gapCount; i++) {
        gaps[i] = minGap + (gaps[i] - minGap) * scale
      }
    }
  } else if (total < targetMin) {
    let headroom = 0
    for (let i = 0; i < gapCount; i++) headroom += maxGap - gaps[i]
    if (headroom > 0) {
      const scale = Math.min(1, (targetMin - total) / headroom)
      for (let i = 0; i < gapCount; i++) {
        gaps[i] = gaps[i] + (maxGap - gaps[i]) * scale
      }
    }
  }

  const times: number[] = []
  let cursor = start
  if (includeInitialGap) {
    for (let i = 0; i < count; i++) {
      cursor += gaps[i]
      times.push(cursor)
    }
  } else {
    for (let i = 0; i < count; i++) {
      times.push(cursor)
      if (i < gapCount) cursor += gaps[i]
    }
  }
  return times
}

/** Short low-mid stone knock paired with a crisp bandpass tick. */
export function makeStoneKnock(
  kit: SynthKit,
  v: Voice,
  t: number,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  tickHz: number,
  tickVol: number,
  pan: number,
  wet = 0.2,
  dry = 0.9,
): void {
  const safeF0 = clampFreq(kit, f0)
  const safeF1 = clampFreq(kit, f1)
  const o = kit.O('sine', safeF0, t, t + dur + 0.05)
  o.frequency.setValueAtTime(safeF0, t)
  o.frequency.exponentialRampToValueAtTime(safeF1, t + Math.max(0.02, dur * 0.42))
  const g = kit.G(0)
  kit.perc(g.gain, t, vol, dur, 0.003)
  o.connect(g)
  kit.out(g, v, dry, wet, pan)

  if (tickVol > 0) {
    kit.noiseBurst(
      v,
      t,
      'bandpass',
      clampFreq(kit, Math.max(200, tickHz)),
      1.4,
      tickVol,
      Math.min(0.032, dur * 0.4),
      wet * 0.65,
      pan,
    )
  }
}

/** Low sine/triangle sub thump (no low-passed noise rumble). */
export function makeSubThump(
  kit: SynthKit,
  v: Voice,
  t: number,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  pan = 0,
  wet = 0.24,
): void {
  const safeF0 = clampFreq(kit, f0)
  const safeF1 = clampFreq(kit, f1)
  const o = kit.O('sine', safeF0, t, t + dur + 0.05)
  o.frequency.setValueAtTime(safeF0, t)
  o.frequency.exponentialRampToValueAtTime(safeF1, t + Math.max(0.03, dur * 0.45))
  const g = kit.G(0)
  kit.perc(g.gain, t, vol, dur, 0.004)
  o.connect(g)
  kit.out(g, v, 0.92, wet, pan)
}

/** Enveloped frequency-gliding oscillator for chirps, zaps and whines. */
export function makeChirp(
  kit: SynthKit,
  v: Voice,
  t: number,
  f0: number,
  f1: number,
  dur: number,
  vol: number,
  pan = 0,
  wet = 0.25,
  dry = 0.85,
  type: OscillatorType = 'sine',
): void {
  const safeF0 = clampFreq(kit, f0)
  const safeF1 = clampFreq(kit, f1)
  const o = kit.O(type, safeF0, t, t + dur + 0.04)
  o.frequency.setValueAtTime(safeF0, t)
  o.frequency.exponentialRampToValueAtTime(safeF1, t + dur)
  const g = kit.G(0)
  kit.perc(g.gain, t, vol, dur, 0.002)
  o.connect(g)
  kit.out(g, v, dry, wet, pan)
}

/** Additive bell-like tone with slightly uneven inharmonic partials. */
export function makeInharmonicTone(
  kit: SynthKit,
  v: Voice,
  t: number,
  fundamentalHz: number,
  vol: number,
  dur: number,
  partials: readonly (readonly number[])[],
  pan = 0,
  wet = 0.65,
  dry = 0.55,
): void {
  const mix = kit.G(1)
  for (const [ratio, amp, decayScale] of partials) {
    const f = clampFreq(kit, fundamentalHz * ratio)
    const d = Math.max(0.05, dur * decayScale)
    const o = kit.O('sine', f, t, t + d + 0.06)
    const g = kit.G(0)
    kit.perc(g.gain, t, vol * amp, d, 0.004)
    o.connect(g)
    g.connect(mix)
  }
  kit.out(mix, v, dry, wet, pan)
}

/** Build the six room-trick recipes from a SynthKit without importing synth.ts at runtime. */
export function trickRecipes(kit: SynthKit): Record<TrickKey, Recipe> {
  return {
    snapPillar(v, t, k) {
      const cfg = soundDesignData.tricks.snapPillar
      const pan = clampPan(rndRange(v, cfg.panSpread))

      // Lead: thin high crack ping (short bright filtered noise tick + quick high sine ping).
      kit.noiseBurst(
        v,
        t,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.crackTickHz) * k),
        1.1,
        cfg.crackTickVol,
        cfg.crackTickDur,
        0.16,
        pan,
      )
      const pingFreq = clampFreq(kit, kit.mtof(pickOne(v, cfg.crackPingNotes)) * k)
      const pingDur = rndRange(v, cfg.crackPingDur)
      const pingOsc = kit.O('sine', pingFreq, t, t + pingDur + 0.04)
      const pingGain = kit.G(0)
      kit.perc(pingGain.gain, t, cfg.crackPingVol, pingDur, 0.002)
      pingOsc.connect(pingGain)
      kit.out(pingGain, v, 0.85, 0.25, pan)

      // Body: fast upward stone grind over 0.25..0.45 s, slightly panned by variant.
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const bodyDur = rndRange(v, cfg.bodyDur)
      const f0 = clampFreq(kit, rndRange(v, cfg.grindF0) * k)
      const f1 = clampFreq(kit, rndRange(v, cfg.grindF1) * k)
      kit.slide(v, bodyStart, bodyDur, cfg.grindVol, f0, f1, pan, {
        rough: rndRange(v, cfg.grindRough),
        panEnd: pan * 0.85,
        wet: 0.25,
      })

      const core0 = clampFreq(kit, rndRange(v, cfg.coreF0) * k)
      const core1 = clampFreq(kit, rndRange(v, cfg.coreF1) * k)
      const core = kit.O('triangle', core0, bodyStart, bodyStart + bodyDur + 0.05)
      core.frequency.setValueAtTime(core0, bodyStart)
      core.frequency.exponentialRampToValueAtTime(core1, bodyStart + bodyDur)
      const coreLp = kit.F('lowpass', clampFreq(kit, cfg.coreLpHz), 0.8)
      const coreGain = kit.G(0)
      const coreAtt = Math.min(0.06, bodyDur * 0.25)
      const coreRel = Math.min(0.1, bodyDur * 0.35)
      kit.swell(
        coreGain.gain,
        bodyStart,
        coreAtt,
        cfg.coreVol,
        Math.max(0, bodyDur - coreAtt - coreRel),
        coreRel,
      )
      core.connect(coreLp)
      coreLp.connect(coreGain)
      kit.out(coreGain, v, 0.85, 0.2, pan)

      // Tail: one heavy clack with sub weight, then a low-mid ringing stone tone in D.
      const clackTime = bodyStart + bodyDur - 0.01
      makeSubThump(
        kit,
        v,
        clackTime,
        rndRange(v, cfg.clackSubF0) * k,
        rndRange(v, cfg.clackSubF1) * k,
        rndRange(v, cfg.clackSubDur),
        cfg.clackSubVol,
        pan * 0.7,
        0.24,
      )
      makeStoneKnock(
        kit,
        v,
        clackTime,
        rndRange(v, cfg.clackKnockF0) * k,
        rndRange(v, cfg.clackKnockF1) * k,
        cfg.clackKnockDur,
        cfg.clackKnockVol,
        rndRange(v, cfg.clackTickHz) * k,
        cfg.clackTickVol,
        pan * 0.8,
        0.24,
      )

      const ringTime = clackTime + cfg.ringDelay
      const ringNote = pickOne(v, cfg.ringNotes)
      const ringDur = rndRange(v, cfg.ringDur)
      makeInharmonicTone(
        kit,
        v,
        ringTime,
        kit.mtof(ringNote) * k,
        cfg.ringVol,
        ringDur,
        cfg.ringPartials,
        pan * 0.5,
        cfg.ringWet,
        0.55,
      )
    },

    staticVent(v, t, k) {
      const cfg = soundDesignData.tricks.staticVent

      // Lead: sharp electric snap (very short bright noise + fast downward sine chirp).
      kit.noiseBurst(
        v,
        t,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.snapNoiseHz) * k),
        0.9,
        cfg.snapNoiseVol,
        cfg.snapNoiseDur,
        0.2,
      )
      makeChirp(
        kit,
        v,
        t,
        rndRange(v, cfg.snapChirpF0) * k,
        rndRange(v, cfg.snapChirpF1) * k,
        cfg.snapChirpDur,
        cfg.snapChirpVol,
        0,
        0.22,
      )

      // Body (0.6..1.0 s): bandpassed crackle bed with irregular gain + 3..5 irregular discharges (>= 110 ms apart).
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const bodyDur = rndRange(v, cfg.bodyDur)
      const bodyEnd = bodyStart + bodyDur

      const bedNoise = kit.N(bodyStart, bodyEnd + 0.05)
      const bedBp = kit.F('bandpass', clampFreq(kit, rndRange(v, cfg.bedFreqHz) * k), cfg.bedQ)
      const bedIrreg = kit.G(0.6)
      bedIrreg.gain.setValueAtTime(0.6, bodyStart)
      let cursor = bodyStart
      while (cursor < bodyEnd) {
        cursor = Math.min(bodyEnd, cursor + rndRange(v, cfg.bedStepDur))
        bedIrreg.gain.linearRampToValueAtTime(rndRange(v, cfg.bedGainRange), cursor)
      }
      const bedEnv = kit.G(0)
      const bedAtt = Math.min(0.05, bodyDur * 0.15)
      const bedRel = Math.min(0.14, bodyDur * 0.25)
      kit.swell(bedEnv.gain, bodyStart, bedAtt, cfg.bedVol, Math.max(0, bodyDur - bedAtt - bedRel), bedRel)
      bedNoise.connect(bedBp)
      bedBp.connect(bedIrreg)
      bedIrreg.connect(bedEnv)
      kit.out(bedEnv, v, 0.78, 0.32)

      const dischargeCount = rndInt(v, cfg.dischargeCount)
      const dischargeSpan = Math.max(0, bodyDur - cfg.dischargePad * 2)
      const dischargeTimes = spacedTimes(
        v,
        bodyStart + cfg.dischargePad,
        dischargeSpan,
        dischargeCount,
        cfg.dischargeMinGap,
      )
      for (const dt of dischargeTimes) {
        const pan = clampPan((v.rnd() * 2 - 1) * cfg.dischargePan)
        makeChirp(
          kit,
          v,
          dt,
          rndRange(v, cfg.dischargeZapF0) * k,
          rndRange(v, cfg.dischargeZapF1) * k,
          rndRange(v, cfg.dischargeZapDur),
          rndRange(v, cfg.dischargeZapVol),
          pan,
          0.26,
        )
        kit.noiseBurst(
          v,
          dt,
          'highpass',
          clampFreq(kit, rndRange(v, cfg.dischargeTickHz) * k),
          0.85,
          rndRange(v, cfg.dischargeTickVol),
          cfg.dischargeTickDur,
          0.2,
          pan,
        )
      }

      // Tail: ozone fizz thinning upward + fading electrical hum in low D with detuned partner.
      const tailStart = bodyEnd - cfg.tailOverlap
      const fizzDur = rndRange(v, cfg.fizzDur)
      const fizzNoise = kit.N(tailStart, tailStart + fizzDur + 0.05)
      const fizzF0 = clampFreq(kit, rndRange(v, cfg.fizzF0) * k)
      const fizzF1 = clampFreq(kit, rndRange(v, cfg.fizzF1) * k)
      const fizzHp = kit.F('highpass', fizzF0, 0.8)
      fizzHp.frequency.setValueAtTime(fizzF0, tailStart)
      fizzHp.frequency.exponentialRampToValueAtTime(fizzF1, tailStart + fizzDur)
      const fizzGain = kit.G(0)
      kit.swell(fizzGain.gain, tailStart, 0.06, cfg.fizzVol, 0, Math.max(0.1, fizzDur - 0.06))
      fizzNoise.connect(fizzHp)
      fizzHp.connect(fizzGain)
      kit.out(fizzGain, v, 0.65, 0.45)

      const humDur = rndRange(v, cfg.humDur)
      const humNote = pickOne(v, cfg.humNotes)
      const humFreq = clampFreq(kit, kit.mtof(humNote) * k)
      const detune = rndRange(v, cfg.humDetune)
      const humEnv = kit.G(0)
      const humAtt = Math.min(0.05, humDur * 0.12)
      const humHold = Math.min(0.08, humDur * 0.14)
      kit.swell(humEnv.gain, tailStart, humAtt, cfg.humVol, humHold, Math.max(0.1, humDur - humAtt - humHold))
      for (const [mult, amp] of [[1, 0.65], [detune, 0.55]] as const) {
        const o = kit.O('sine', clampFreq(kit, humFreq * mult), tailStart, tailStart + humDur + 0.05)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(humEnv)
      }
      kit.out(humEnv, v, 0.82, 0.35)
    },

    shatterStep(v, t, k) {
      const cfg = soundDesignData.tricks.shatterStep

      // Lead: glassy crack (bright noise burst + 2 high inharmonic pings at once).
      kit.noiseBurst(
        v,
        t,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.crackNoiseHz) * k),
        0.8,
        cfg.crackNoiseVol,
        cfg.crackNoiseDur,
        0.25,
      )
      const noteIdxA = Math.floor(v.rnd() * cfg.crackNotes.length)
      const noteIdxB = (noteIdxA + 1 + Math.floor(v.rnd() * (cfg.crackNotes.length - 1))) % cfg.crackNotes.length
      const crackSide = v.rnd() < 0.5 ? -1 : 1
      for (const [idx, side] of [[noteIdxA, crackSide], [noteIdxB, -crackSide]] as const) {
        const freq = clampFreq(kit, kit.mtof(cfg.crackNotes[idx]) * rndRange(v, cfg.crackPingDetune) * k)
        kit.ping(v, t, freq, cfg.crackPingVol, side * cfg.crackPingPan, 0.28)
      }

      // Body: burst of 5..9 stone fragment knocks over 0.15..0.35 s, irregular spacing >= 25 ms, louder first, widely panned.
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const fragCount = rndInt(v, cfg.fragCount)
      const minBurstSpan = (fragCount - 1) * cfg.fragMinGap * 1.18
      const bodySpan = Math.min(cfg.bodySpan[1], Math.max(minBurstSpan, rndRange(v, cfg.bodySpan)))
      const fragTimes = spacedTimes(v, bodyStart, bodySpan, fragCount, cfg.fragMinGap)
      for (let i = 0; i < fragTimes.length; i++) {
        const progress = fragTimes.length > 1 ? i / (fragTimes.length - 1) : 0
        const decayScale = 1 - progress * 0.62
        const pan = clampPan((v.rnd() * 2 - 1) * cfg.fragPanSpread)
        makeStoneKnock(
          kit,
          v,
          fragTimes[i],
          rndRange(v, cfg.fragF0) * k,
          rndRange(v, cfg.fragF1) * k,
          rndRange(v, cfg.fragDur),
          cfg.fragVol * decayScale,
          rndRange(v, cfg.fragTickHz) * k,
          cfg.fragTickVol * decayScale,
          pan,
          0.24,
        )
      }

      // Tail: 4..7 tiny shards settling and tinkling, irregular gaps 110..350 ms, quieter and wetter.
      const tailStart = bodyStart + bodySpan + rndRange(v, cfg.tailDelay)
      const shardCount = rndInt(v, cfg.shardCount)
      const shardTimes = boundedGappedTimes(
        v,
        tailStart,
        shardCount,
        cfg.shardGap[0],
        cfg.shardGap[1],
        cfg.shardSpanBounds[0],
        cfg.shardSpanBounds[1],
      )
      for (let i = 0; i < shardTimes.length; i++) {
        const p = shardTimes.length > 1 ? i / (shardTimes.length - 1) : 1
        const note = pickOne(v, cfg.shardNotes)
        const vol = cfg.shardVol * (1 - p * 0.72)
        const wet = cfg.shardWetStart + p * (cfg.shardWetEnd - cfg.shardWetStart)
        const pan = clampPan((v.rnd() * 2 - 1) * cfg.shardPanSpread)
        kit.ping(v, shardTimes[i], clampFreq(kit, kit.mtof(note) * k), vol, pan, wet)
      }
    },

    crushingColumns(v, t, k) {
      const cfg = soundDesignData.tricks.crushingColumns
      const edge = rndRange(v, cfg.panEdge)

      // Lead: twin scrapes hard left and hard right, starting together with slightly different pitch.
      const leftF0 = clampFreq(kit, rndRange(v, cfg.leftF0) * k)
      const rightF0 = clampFreq(kit, leftF0 * rndRange(v, cfg.rightF0Ratio))
      const rise = rndRange(v, cfg.riseRatio)
      const leftF1 = clampFreq(kit, leftF0 * rise)
      const rightF1 = clampFreq(kit, rightF0 * rise)

      for (const [pan, fRef] of [[-edge, leftF0], [edge, rightF0]] as const) {
        kit.noiseBurst(
          v,
          t,
          'bandpass',
          clampFreq(kit, rndRange(v, cfg.leadAccentHz) * (fRef / leftF0) * k),
          1.8,
          cfg.leadAccentVol,
          cfg.leadAccentDur,
          0.18,
          pan,
        )
      }

      // Body (0.6..1.0 s): both grinds move toward centre pan and rise slightly as they converge.
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const bodyDur = rndRange(v, cfg.bodyDur)
      const rough = rndRange(v, cfg.rough)
      kit.slide(v, bodyStart, bodyDur, cfg.slideVol, leftF0, leftF1, -edge, {
        rough,
        panEnd: 0,
        wet: 0.28,
      })
      kit.slide(v, bodyStart, bodyDur, cfg.slideVol, rightF0, rightF1, edge, {
        rough,
        panEnd: 0,
        wet: 0.28,
      })

      // Tail: massive slam at centre (low sine/triangle sub thump + short mid stone crack), then dust fall.
      const slamTime = bodyStart + bodyDur - cfg.slamOverlap
      const subF0 = rndRange(v, cfg.subF0) * k
      const subF1 = rndRange(v, cfg.subF1) * k
      const subDur = rndRange(v, cfg.subDur)
      makeSubThump(kit, v, slamTime, subF0, subF1, subDur, cfg.subVol, 0, 0.28)

      const triF0 = clampFreq(kit, subF0)
      const triF1 = clampFreq(kit, subF1)
      const subTri = kit.O('triangle', triF0, slamTime, slamTime + subDur + 0.05)
      subTri.frequency.setValueAtTime(triF0, slamTime)
      subTri.frequency.exponentialRampToValueAtTime(triF1, slamTime + subDur * 0.45)
      const subTriLp = kit.F('lowpass', clampFreq(kit, cfg.subTriLpHz), 0.8)
      const subTriG = kit.G(0)
      kit.perc(subTriG.gain, slamTime, cfg.subTriVol, subDur * 0.85, 0.004)
      subTri.connect(subTriLp)
      subTriLp.connect(subTriG)
      kit.out(subTriG, v, 0.85, 0.2)

      makeStoneKnock(
        kit,
        v,
        slamTime,
        rndRange(v, cfg.crackKnockF0) * k,
        rndRange(v, cfg.crackKnockF1) * k,
        cfg.crackKnockDur,
        cfg.crackKnockVol,
        rndRange(v, cfg.crackTickHz) * k,
        cfg.crackTickVol,
        0,
        0.26,
      )
      kit.noiseBurst(
        v,
        slamTime,
        'bandpass',
        clampFreq(kit, rndRange(v, cfg.crackBurstHz) * k),
        1.1,
        cfg.crackBurstVol,
        cfg.crackBurstDur,
        0.25,
      )

      const dustStart = slamTime + cfg.dustDelay
      const dustDur = rndRange(v, cfg.dustDur)
      const dustF0 = clampFreq(kit, rndRange(v, cfg.dustF0) * k)
      const dustF1 = clampFreq(kit, rndRange(v, cfg.dustF1) * k)
      const dustNoise = kit.N(dustStart, dustStart + dustDur + 0.06)
      const dustHp = kit.F('highpass', dustF0, 0.7)
      dustHp.frequency.setValueAtTime(dustF0, dustStart)
      dustHp.frequency.exponentialRampToValueAtTime(dustF1, dustStart + dustDur)
      const dustGain = kit.G(0)
      const dustAtt = Math.min(0.1, dustDur * 0.14)
      const dustHold = Math.min(0.12, dustDur * 0.15)
      kit.swell(
        dustGain.gain,
        dustStart,
        dustAtt,
        cfg.dustVol,
        dustHold,
        Math.max(0.1, dustDur - dustAtt - dustHold),
      )
      dustNoise.connect(dustHp)
      dustHp.connect(dustGain)
      kit.out(dustGain, v, 0.65, 0.5)
    },

    ricochetMonolith(v, t, k) {
      const cfg = soundDesignData.tricks.ricochetMonolith

      // Lead: crystal charge whine (rising sine + quieter fifth above over 0.25..0.4 s, slightly shimmering).
      const chargeDur = rndRange(v, cfg.chargeDur)
      const baseF0 = clampFreq(kit, kit.mtof(cfg.chargeNote) * k)
      const baseF1 = clampFreq(kit, baseF0 * rndRange(v, cfg.chargeRiseRatio))
      const chargeEnd = t + chargeDur

      const chargeEnv = kit.G(0)
      kit.swell(chargeEnv.gain, t, chargeDur * 0.72, cfg.chargeVol, chargeDur * 0.14, chargeDur * 0.14)
      const vib = kit.O('sine', rndRange(v, cfg.chargeVibHz), t, chargeEnd + 0.04)
      const vibGain = kit.G(baseF0 * cfg.chargeVibDepth)
      vib.connect(vibGain)

      for (const [ratio, amp] of [[1, 1], [1.5, cfg.chargeFifthVol]] as const) {
        const f0 = clampFreq(kit, baseF0 * ratio)
        const f1 = clampFreq(kit, baseF1 * ratio)
        const o = kit.O('sine', f0, t, chargeEnd + 0.04)
        o.frequency.setValueAtTime(f0, t)
        o.frequency.exponentialRampToValueAtTime(f1, chargeEnd)
        vibGain.connect(o.frequency)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(chargeEnv)
      }
      kit.out(chargeEnv, v, 0.7, 0.5)

      // Body: bolt zap + 2..4 alternating-pan crystal bounces (gaps 120..260 ms within ±0.7).
      const zapTime = chargeEnd - cfg.zapOverlap
      makeChirp(
        kit,
        v,
        zapTime,
        rndRange(v, cfg.zapF0) * k,
        rndRange(v, cfg.zapF1) * k,
        cfg.zapDur,
        cfg.zapVol,
        0,
        0.3,
      )
      kit.noiseBurst(
        v,
        zapTime,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.zapNoiseHz) * k),
        1.0,
        cfg.zapNoiseVol,
        cfg.zapNoiseDur,
        0.24,
      )

      const bounceCount = rndInt(v, cfg.bounceCount)
      const bounceMaxSpan = Math.max(bounceCount * cfg.bounceGap[0], cfg.maxBounceEnd - (zapTime - t))
      const bounceTimes = boundedGappedTimes(
        v,
        zapTime,
        bounceCount,
        cfg.bounceGap[0],
        cfg.bounceGap[1],
        bounceCount * cfg.bounceGap[0],
        bounceMaxSpan,
        true,
      )

      let side = v.rnd() < 0.5 ? -1 : 1
      let lastBouncePan = 0
      for (let i = 0; i < bounceTimes.length; i++) {
        const pan = clampPan(side * rndRange(v, cfg.bouncePan))
        const note = pickOne(v, cfg.bounceNotes)
        const bt = bounceTimes[i]
        kit.ping(v, bt, clampFreq(kit, kit.mtof(note) * k), cfg.bouncePingVol, pan, 0.36)
        makeChirp(
          kit,
          v,
          bt,
          rndRange(v, cfg.bounceZapF0) * k,
          rndRange(v, cfg.bounceZapF1) * k,
          cfg.bounceZapDur,
          cfg.bounceZapVol,
          pan,
          0.25,
        )
        lastBouncePan = pan
        side = -side
      }

      // Tail: crystal ring (high glassy bell with slightly uneven partials in D, 1..1.5 s).
      const lastBounceTime = bounceTimes[bounceTimes.length - 1] ?? zapTime
      const ringTime = lastBounceTime + cfg.ringDelay
      const maxRingDur = Math.max(cfg.ringDur[0], cfg.maxDryEnd - (ringTime - t))
      const ringDur = Math.min(maxRingDur, rndRange(v, cfg.ringDur))
      const ringNote = pickOne(v, cfg.ringNotes)
      makeInharmonicTone(
        kit,
        v,
        ringTime,
        kit.mtof(ringNote) * k,
        cfg.ringVol,
        ringDur,
        cfg.ringPartials,
        lastBouncePan * 0.35,
        cfg.ringWet,
        0.5,
      )
    },

    magneticFloor(v, t, k) {
      const cfg = soundDesignData.tricks.magneticFloor
      const baseHz = clampFreq(kit, rndRange(v, cfg.thrumHz) * k)

      // Lead: lodestone thrum (low sine 55..75 Hz with slow swell + quiet octave above).
      const leadDur = rndRange(v, cfg.leadSwellDur)
      const leadEnv = kit.G(0)
      kit.swell(leadEnv.gain, t, leadDur * 0.65, cfg.leadVol, leadDur * 0.15, leadDur * 0.25)
      for (const [mult, amp] of [[1, 1], [2, cfg.octaveVol]] as const) {
        const o = kit.O('sine', clampFreq(kit, baseHz * mult), t, t + leadDur + 0.06)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(leadEnv)
      }
      kit.out(leadEnv, v, 0.88, 0.3)

      // Body (0.7..1.1 s): smooth pulsing low hum (2..4 Hz) + 2..3 metal scrapes dragging inward.
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const bodyDur = rndRange(v, cfg.bodyDur)
      const snapTime = bodyStart + bodyDur
      const humFadeDur = rndRange(v, cfg.humFadeDur)
      const humEnd = snapTime + humFadeDur
      const humTotal = humEnd - bodyStart

      const humSum = kit.G(1)
      for (const [mult, amp] of [[1, 0.8], [cfg.humDetune, 0.35], [2, cfg.octaveVol]] as const) {
        const o = kit.O('sine', clampFreq(kit, baseHz * mult), bodyStart, humEnd + 0.05)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(humSum)
      }

      const pulseGain = kit.G(1 - cfg.pulseDepth)
      const pulseLfo = kit.O('sine', rndRange(v, cfg.pulseHz), bodyStart, humEnd + 0.05)
      const pulseDepth = kit.G(cfg.pulseDepth)
      pulseLfo.connect(pulseDepth)
      pulseDepth.connect(pulseGain.gain)

      const humEnv = kit.G(0)
      const humAtt = Math.min(0.14, bodyDur * 0.22)
      const humHold = Math.max(0, bodyDur - humAtt)
      kit.swell(humEnv.gain, bodyStart, humAtt, cfg.humVol, humHold, Math.max(0.1, humTotal - humAtt - humHold))
      humSum.connect(pulseGain)
      pulseGain.connect(humEnv)
      kit.out(humEnv, v, 0.88, 0.32)

      const scrapeCount = rndInt(v, cfg.scrapeCount)
      let scrapeSide = v.rnd() < 0.5 ? -1 : 1
      for (let i = 0; i < scrapeCount; i++) {
        const stagger = i * (0.06 + v.rnd() * 0.07)
        const sStart = bodyStart + 0.03 + stagger
        const sDur = Math.max(0.28, snapTime - sStart - 0.02)
        const pan0 = clampPan(scrapeSide * rndRange(v, cfg.scrapePan))

        kit.slide(
          v,
          sStart,
          sDur,
          cfg.scrapeSlideVol,
          clampFreq(kit, rndRange(v, cfg.scrapeSlideF0) * k),
          clampFreq(kit, rndRange(v, cfg.scrapeSlideF1) * k),
          pan0,
          { rough: cfg.scrapeSlideRough, panEnd: 0, wet: 0.28 },
        )

        const bandF0 = clampFreq(kit, rndRange(v, cfg.scrapeBandF0) * k)
        const bandF1 = clampFreq(kit, rndRange(v, cfg.scrapeBandF1) * k)
        const noise = kit.N(sStart, sStart + sDur + 0.05)
        const bp = kit.F('bandpass', bandF0, rndRange(v, cfg.scrapeBandQ))
        bp.frequency.setValueAtTime(bandF0, sStart)
        bp.frequency.exponentialRampToValueAtTime(bandF1, sStart + sDur)
        const panner = kit.ctx().createStereoPanner()
        panner.pan.setValueAtTime(pan0, sStart)
        panner.pan.linearRampToValueAtTime(0, sStart + sDur)
        const env = kit.G(0)
        const sAtt = Math.min(0.08, sDur * 0.25)
        const sRel = Math.min(0.12, sDur * 0.3)
        kit.swell(env.gain, sStart, sAtt, cfg.scrapeBandVol, Math.max(0, sDur - sAtt - sRel), sRel)
        noise.connect(bp)
        bp.connect(panner)
        panner.connect(env)
        kit.out(env, v, 0.72, 0.32)

        scrapeSide = -scrapeSide
      }

      // Tail: sharp metallic click as metal snaps to stone, then the hum dies away.
      kit.noiseBurst(
        v,
        snapTime,
        'highpass',
        clampFreq(kit, rndRange(v, cfg.snapTickHz) * k),
        1.0,
        cfg.snapTickVol,
        cfg.snapTickDur,
        0.2,
      )
      const snapNote = pickOne(v, cfg.snapPingNotes)
      kit.ping(v, snapTime, clampFreq(kit, kit.mtof(snapNote) * k), cfg.snapPingVol, 0, 0.28)
      makeStoneKnock(
        kit,
        v,
        snapTime,
        cfg.snapKnockF0 * k,
        cfg.snapKnockF1 * k,
        cfg.snapKnockDur,
        cfg.snapKnockVol,
        0,
        0,
        0,
        0.22,
      )
    },
  }
}
