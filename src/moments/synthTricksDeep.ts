// Floor 3 and 4 room-trick cue recipes (gateShear, strideVent, gravityInversionTile, unseenAperture, loopingCorridor, memoryDrain).
// Receives SynthKit from synth.ts to avoid circular runtime imports.
import soundDesignData from '../data/sound-design.json'
import type { Recipe, SynthKit } from './synth'
import {
  boundedGappedTimes,
  clampFreq,
  clampPan,
  makeChirp,
  makeInharmonicTone,
  makeStoneKnock,
  makeSubThump,
  pickOne,
  rndInt,
  rndRange,
  spacedTimes,
} from './synthTricks'

export type DeepTrickKey =
  | 'gateShear'
  | 'strideVent'
  | 'gravityInversionTile'
  | 'unseenAperture'
  | 'loopingCorridor'
  | 'memoryDrain'

/** Ring times in seconds for each deep trick cue, covering the shared hall reverb tail. */
export const DEEP_TRICK_LENGTH: Record<DeepTrickKey, number> = {
  gateShear: soundDesignData.tricks.lengths.gateShear,
  strideVent: soundDesignData.tricks.lengths.strideVent,
  gravityInversionTile: soundDesignData.tricks.lengths.gravityInversionTile,
  unseenAperture: soundDesignData.tricks.lengths.unseenAperture,
  loopingCorridor: soundDesignData.tricks.lengths.loopingCorridor,
  memoryDrain: soundDesignData.tricks.lengths.memoryDrain,
}

/**
 * Per-recipe level trims. Starts at 1 for each key; the loudness task will
 * measure and tune them.
 */
export const DEEP_TRICK_TRIM: Record<DeepTrickKey, number> = {
  // Rough starting levels: loudest 300 ms raised toward about -15 dB, capped so peaks stay under 0.9
  // (Memory Drain kept a little softer). The loudness task replaces these with measured values.
  gateShear: 1.1,
  strideVent: 1,
  gravityInversionTile: 4.2,
  unseenAperture: 1.7,
  loopingCorridor: 2.7,
  memoryDrain: 5,
}

/** Build the six floor 3 and 4 room-trick recipes from a SynthKit without importing synth.ts at runtime. */
export function deepTrickRecipes(kit: SynthKit): Record<DeepTrickKey, Recipe> {
  return {
    gateShear(v, t, k) {
      const cfg = soundDesignData.tricks.gateShear

      // Lead: tearing shear (short harsh stone slide + downward bright noise rip, 0.15..0.3 s).
      const shearDir = v.rnd() < 0.5 ? -1 : 1
      const panLead = clampPan(shearDir * rndRange(v, cfg.shearPan))
      const leadDur = rndRange(v, cfg.leadDur)
      kit.slide(
        v,
        t,
        leadDur,
        cfg.shearSlideVol,
        clampFreq(kit, rndRange(v, cfg.shearSlideF0) * k),
        clampFreq(kit, rndRange(v, cfg.shearSlideF1) * k),
        panLead,
        { rough: rndRange(v, cfg.shearRough), panEnd: panLead * 0.25, wet: 0.24 },
      )

      const ripEnd = t + leadDur
      const ripF0 = clampFreq(kit, rndRange(v, cfg.ripF0) * k)
      const ripF1 = clampFreq(kit, rndRange(v, cfg.ripF1) * k)
      const ripNoise = kit.N(t, ripEnd + 0.05)
      const ripBp = kit.F('bandpass', ripF0, cfg.ripQ)
      ripBp.frequency.setValueAtTime(ripF0, t)
      ripBp.frequency.exponentialRampToValueAtTime(ripF1, ripEnd)
      const ripEnv = kit.G(0)
      const ripAtt = 0.01
      const ripHold = leadDur * 0.2
      kit.swell(ripEnv.gain, t, ripAtt, cfg.ripVol, ripHold, Math.max(0.04, leadDur - ripAtt - ripHold))
      ripNoise.connect(ripBp)
      ripBp.connect(ripEnv)
      kit.out(ripEnv, v, 0.85, 0.25, panLead * 0.5)

      // Body (0.6..1.0 s): mid-band stride-energy roar + two detuned rising low D tones + quiet shimmer.
      const bodyStart = ripEnd - cfg.bodyOverlap
      const bodyDur = rndRange(v, cfg.bodyDur)
      const bodyEnd = bodyStart + bodyDur

      const bedF0 = clampFreq(kit, rndRange(v, cfg.roarBandF0) * k)
      const bedF1 = clampFreq(kit, rndRange(v, cfg.roarBandF1) * k)
      const bedNoise = kit.N(bodyStart, bodyEnd + 0.05)
      const bedBp = kit.F('bandpass', bedF0, cfg.roarBandQ)
      bedBp.frequency.setValueAtTime(bedF0, bodyStart)
      bedBp.frequency.exponentialRampToValueAtTime(bedF1, bodyEnd)
      const bedEnv = kit.G(0)
      kit.swell(bedEnv.gain, bodyStart, bodyDur * 0.32, cfg.roarBedVol, bodyDur * 0.28, bodyDur * 0.4)
      bedNoise.connect(bedBp)
      bedBp.connect(bedEnv)
      kit.out(bedEnv, v, 0.78, 0.38)

      const roarNote = pickOne(v, cfg.roarNotes)
      const roarBase = clampFreq(kit, kit.mtof(roarNote) * k)
      const roarGlide = rndRange(v, cfg.roarGlideRatio)
      const roarDetune = rndRange(v, cfg.roarDetune)
      const roarLp = kit.F('lowpass', clampFreq(kit, cfg.roarToneLpHz * k), 0.7)
      const roarEnv = kit.G(0)
      kit.swell(roarEnv.gain, bodyStart, bodyDur * 0.25, cfg.roarToneVol, bodyDur * 0.3, bodyDur * 0.45)
      for (const [type, mult, amp] of [
        ['triangle', 1, 0.6],
        ['sine', roarDetune, 0.55],
      ] as const) {
        const f0 = clampFreq(kit, roarBase * mult)
        const f1 = clampFreq(kit, f0 * roarGlide)
        const o = kit.O(type, f0, bodyStart, bodyEnd + 0.05)
        o.frequency.setValueAtTime(f0, bodyStart)
        o.frequency.exponentialRampToValueAtTime(f1, bodyEnd)
        const og = kit.G(amp)
        o.connect(og)
        og.connect(roarLp)
      }
      roarLp.connect(roarEnv)
      kit.out(roarEnv, v, 0.88, 0.28)

      const shimIdxA = Math.floor(v.rnd() * cfg.shimmerNotes.length)
      const shimIdxB =
        (shimIdxA + 1 + Math.floor(v.rnd() * (cfg.shimmerNotes.length - 1))) % cfg.shimmerNotes.length
      const lfoHz = rndRange(v, cfg.shimmerLfoHz)
      const shimLfo = kit.O('sine', lfoHz, bodyStart, bodyEnd + 0.05)
      const shimEnv = kit.G(0)
      kit.swell(shimEnv.gain, bodyStart, bodyDur * 0.35, cfg.shimmerVol, bodyDur * 0.25, bodyDur * 0.4)
      for (const [idx, pan] of [
        [shimIdxA, -0.35],
        [shimIdxB, 0.35],
      ] as const) {
        const f = clampFreq(kit, kit.mtof(cfg.shimmerNotes[idx]) * k)
        const o = kit.O('sine', f, bodyStart, bodyEnd + 0.05)
        const depth = kit.G(f * cfg.shimmerLfoDepth)
        shimLfo.connect(depth)
        depth.connect(o.frequency)
        const p = kit.ctx().createStereoPanner()
        p.pan.value = pan
        const og = kit.G(0.6)
        o.connect(og)
        og.connect(p)
        p.connect(shimEnv)
      }
      kit.out(shimEnv, v, 0.35, 0.78)

      // Tail (0.8..1.2 s): shimmering hiss traveling along a stereo line across the chasm.
      const tailStart = bodyEnd - cfg.tailOverlap
      const tailDur = rndRange(v, cfg.tailDur)
      const tailEnd = tailStart + tailDur
      const tailDir = v.rnd() < 0.5 ? -1 : 1
      const panEdge = rndRange(v, cfg.tailPanEdge)
      const pan0 = clampPan(tailDir * panEdge)
      const pan1 = clampPan(-tailDir * panEdge)

      const travelPan = kit.ctx().createStereoPanner()
      travelPan.pan.setValueAtTime(pan0, tailStart)
      travelPan.pan.linearRampToValueAtTime(pan1, tailEnd)

      const hissNoise = kit.N(tailStart, tailEnd + 0.06)
      const hissHp = kit.F('highpass', clampFreq(kit, rndRange(v, cfg.tailHpHz) * k), 0.75)
      const hissF0 = clampFreq(kit, rndRange(v, cfg.tailBandF0) * k)
      const hissF1 = clampFreq(kit, rndRange(v, cfg.tailBandF1) * k)
      const hissBp = kit.F('bandpass', hissF0, cfg.tailBandQ)
      hissBp.frequency.setValueAtTime(hissF0, tailStart)
      hissBp.frequency.exponentialRampToValueAtTime(hissF1, tailEnd)
      const hissEnv = kit.G(0)
      kit.swell(hissEnv.gain, tailStart, 0.08, cfg.tailHissVol, 0.05, Math.max(0.15, tailDur - 0.13))
      hissNoise.connect(hissHp)
      hissHp.connect(hissBp)
      hissBp.connect(hissEnv)
      hissEnv.connect(travelPan)

      const tailNoteA = pickOne(v, cfg.tailShimmerNotes)
      const tailNoteB =
        cfg.tailShimmerNotes[(cfg.tailShimmerNotes.indexOf(tailNoteA) + 1) % cfg.tailShimmerNotes.length]
      const tailShimEnv = kit.G(0)
      kit.swell(tailShimEnv.gain, tailStart, 0.1, cfg.tailShimmerVol, 0.05, Math.max(0.15, tailDur - 0.15))
      for (const note of [tailNoteA, tailNoteB]) {
        const o = kit.O('sine', clampFreq(kit, kit.mtof(note) * k), tailStart, tailEnd + 0.05)
        const og = kit.G(0.6)
        o.connect(og)
        og.connect(tailShimEnv)
      }
      tailShimEnv.connect(travelPan)
      kit.out(travelPan, v, 0.55, 0.65)
    },

    strideVent(v, t, k) {
      const cfg = soundDesignData.tricks.strideVent

      // Lead: pressure build (rising filtered noise + rising low tone over 0.3..0.5 s).
      const buildDur = rndRange(v, cfg.buildDur)
      const buildEnd = t + buildDur
      const burstTime = buildEnd - cfg.burstOverlap

      const buildNoise = kit.N(t, buildEnd + 0.03)
      const bnF0 = clampFreq(kit, rndRange(v, cfg.buildNoiseF0) * k)
      const bnF1 = clampFreq(kit, rndRange(v, cfg.buildNoiseF1) * k)
      const buildBp = kit.F('bandpass', bnF0, cfg.buildNoiseQ)
      buildBp.frequency.setValueAtTime(bnF0, t)
      buildBp.frequency.exponentialRampToValueAtTime(bnF1, buildEnd)
      const buildNoiseG = kit.G(0)
      buildNoiseG.gain.setValueAtTime(0.0001, t)
      buildNoiseG.gain.exponentialRampToValueAtTime(cfg.buildNoiseVol, buildEnd)
      buildNoiseG.gain.linearRampToValueAtTime(0, buildEnd + 0.02)
      buildNoise.connect(buildBp)
      buildBp.connect(buildNoiseG)
      kit.out(buildNoiseG, v, 0.8, 0.32)

      const btF0 = clampFreq(kit, rndRange(v, cfg.buildToneF0) * k)
      const btF1 = clampFreq(kit, rndRange(v, cfg.buildToneF1) * k)
      const buildOsc = kit.O('triangle', btF0, t, buildEnd + 0.03)
      buildOsc.frequency.setValueAtTime(btF0, t)
      buildOsc.frequency.exponentialRampToValueAtTime(btF1, buildEnd)
      const buildLp = kit.F('lowpass', clampFreq(kit, cfg.buildToneLpHz * k), 0.7)
      const buildToneG = kit.G(0)
      buildToneG.gain.setValueAtTime(0.0001, t)
      buildToneG.gain.exponentialRampToValueAtTime(cfg.buildToneVol, buildEnd)
      buildToneG.gain.linearRampToValueAtTime(0, buildEnd + 0.02)
      buildOsc.connect(buildLp)
      buildLp.connect(buildToneG)
      kit.out(buildToneG, v, 0.88, 0.24)

      // Body: blinding burst (wide bright noise blast + short low thump, then falling force whump).
      const blastDur = rndRange(v, cfg.blastDur)
      const blastBaseHz = rndRange(v, cfg.blastHpHz) * k
      for (const [side, skew] of [
        [-1, 0.94],
        [1, 1.06],
      ] as const) {
        kit.noiseBurst(
          v,
          burstTime,
          'highpass',
          clampFreq(kit, blastBaseHz * skew),
          0.75,
          cfg.blastVol,
          blastDur,
          0.34,
          clampPan(side * cfg.blastPanSpread),
        )
      }

      makeSubThump(
        kit,
        v,
        burstTime,
        rndRange(v, cfg.thumpF0) * k,
        rndRange(v, cfg.thumpF1) * k,
        cfg.thumpDur,
        cfg.thumpVol,
        0,
        0.26,
      )

      const whumpTime = burstTime + cfg.whumpDelay
      const whumpDur = rndRange(v, cfg.whumpDur)
      const whumpF0 = clampFreq(kit, rndRange(v, cfg.whumpF0) * k)
      const whumpF1 = clampFreq(kit, rndRange(v, cfg.whumpF1) * k)
      const whumpOsc = kit.O('sine', whumpF0, whumpTime, whumpTime + whumpDur + 0.05)
      whumpOsc.frequency.setValueAtTime(whumpF0, whumpTime)
      whumpOsc.frequency.exponentialRampToValueAtTime(whumpF1, whumpTime + whumpDur * 0.78)
      const whumpG = kit.G(0)
      kit.swell(whumpG.gain, whumpTime, 0.012, cfg.whumpVol, 0.02, Math.max(0.05, whumpDur - 0.032))
      whumpOsc.connect(whumpG)
      kit.out(whumpG, v, 0.9, 0.32)

      // Tail: high ear-ringing sine (2.5..4 kHz) over a dull after-rumble (> 300 Hz LP, no flutter).
      const tailStart = burstTime + cfg.tailDelay
      const ringDur = rndRange(v, cfg.ringDur)
      const ringHz = clampFreq(kit, rndRange(v, cfg.ringHz) * k)
      const ringOsc = kit.O('sine', ringHz, tailStart, tailStart + ringDur + 0.05)
      const ringG = kit.G(0)
      const ringAtt = 0.06
      const ringHold = ringDur * 0.14
      kit.swell(ringG.gain, tailStart, ringAtt, cfg.ringVol, ringHold, Math.max(0.2, ringDur - ringAtt - ringHold))
      ringOsc.connect(ringG)
      kit.out(ringG, v, 0.85, 0.25)

      const rumbleDur = Math.min(ringDur * 0.85, rndRange(v, cfg.rumbleDur))
      const rumbleLpHz = clampFreq(kit, Math.max(310, rndRange(v, cfg.rumbleLpHz) * k))
      const rumbleNoise = kit.N(tailStart, tailStart + rumbleDur + 0.05)
      const rumbleLp = kit.F('lowpass', rumbleLpHz, 0.7)
      const rumbleG = kit.G(0)
      kit.swell(rumbleG.gain, tailStart, 0.04, cfg.rumbleVol, 0.04, Math.max(0.1, rumbleDur - 0.08))
      rumbleNoise.connect(rumbleLp)
      rumbleLp.connect(rumbleG)
      kit.out(rumbleG, v, 0.65, 0.55)

      const rSubF0 = clampFreq(kit, rndRange(v, cfg.rumbleSubF0) * k)
      const rSubF1 = clampFreq(kit, rndRange(v, cfg.rumbleSubF1) * k)
      const rSubOsc = kit.O('sine', rSubF0, tailStart, tailStart + rumbleDur + 0.05)
      rSubOsc.frequency.setValueAtTime(rSubF0, tailStart)
      rSubOsc.frequency.exponentialRampToValueAtTime(rSubF1, tailStart + rumbleDur)
      const rSubG = kit.G(0)
      kit.swell(rSubG.gain, tailStart, 0.05, cfg.rumbleSubVol, 0.05, Math.max(0.1, rumbleDur - 0.1))
      rSubOsc.connect(rSubG)
      kit.out(rSubG, v, 0.85, 0.4)
    },

    gravityInversionTile(v, t, k) {
      const cfg = soundDesignData.tricks.gravityInversionTile

      // Lead: rune chime (soft bell with uneven partials in D, ~0.4 s before the body).
      const chimeNote = pickOne(v, cfg.chimeNotes)
      makeInharmonicTone(
        kit,
        v,
        t,
        kit.mtof(chimeNote) * k,
        cfg.chimeVol,
        rndRange(v, cfg.chimeDur),
        cfg.chimePartials,
        0,
        cfg.chimeWet,
        0.45,
      )

      // Body (0.4..0.6 s): reversed whoosh (rising filter & swell cutting off sharply, wide stereo).
      const bodyStart = t + rndRange(v, cfg.bodyDelay)
      const whooshDur = rndRange(v, cfg.whooshDur)
      const whooshEnd = bodyStart + whooshDur
      const panEdge = rndRange(v, cfg.whooshPan)
      const wF0 = rndRange(v, cfg.whooshF0) * k
      const wF1 = rndRange(v, cfg.whooshF1) * k
      for (const [side, skew] of [
        [-1, 0.94],
        [1, 1.06],
      ] as const) {
        const n = kit.N(bodyStart, whooshEnd + 0.02)
        const fStart = clampFreq(kit, wF0 * skew)
        const fEnd = clampFreq(kit, wF1 * skew)
        const bp = kit.F('bandpass', fStart, cfg.whooshQ)
        bp.frequency.setValueAtTime(fStart, bodyStart)
        bp.frequency.exponentialRampToValueAtTime(fEnd, whooshEnd - 0.008)
        const g = kit.G(0)
        g.gain.setValueAtTime(0.0001, bodyStart)
        g.gain.exponentialRampToValueAtTime(cfg.whooshVol, whooshEnd - 0.008)
        g.gain.linearRampToValueAtTime(0, whooshEnd)
        n.connect(bp)
        bp.connect(g)
        kit.out(g, v, 0.78, 0.35, clampPan(side * panEdge))
      }

      // Tail: soft distant thud from above (more wet than dry) + 2..3 tiny pebbles (>= 110 ms gaps).
      const thudTime = whooshEnd + rndRange(v, cfg.thudDelay)
      const thudF0 = clampFreq(kit, rndRange(v, cfg.thudF0) * k)
      const thudF1 = clampFreq(kit, rndRange(v, cfg.thudF1) * k)
      const thudPan = clampPan(rndRange(v, cfg.thudPan))
      const thudOsc = kit.O('sine', thudF0, thudTime, thudTime + cfg.thudDur + 0.05)
      thudOsc.frequency.setValueAtTime(thudF0, thudTime)
      thudOsc.frequency.exponentialRampToValueAtTime(thudF1, thudTime + cfg.thudDur * 0.45)
      const thudG = kit.G(0)
      kit.perc(thudG.gain, thudTime, cfg.thudVol, cfg.thudDur, 0.008)
      thudOsc.connect(thudG)
      kit.out(thudG, v, cfg.thudDry, cfg.thudWet, thudPan)

      kit.noiseBurst(
        v,
        thudTime,
        'lowpass',
        clampFreq(kit, Math.max(310, cfg.thudPuffHz * k)),
        0.7,
        cfg.thudPuffVol,
        cfg.thudPuffDur,
        cfg.thudWet,
        thudPan,
      )

      const pebbleCount = rndInt(v, cfg.pebbleCount)
      const pebbleStart = thudTime + rndRange(v, cfg.pebbleDelay)
      const pebbleTimes = boundedGappedTimes(
        v,
        pebbleStart,
        pebbleCount,
        cfg.pebbleGap[0],
        cfg.pebbleGap[1],
        (pebbleCount - 1) * cfg.pebbleGap[0],
        cfg.pebbleMaxSpan,
      )
      for (const pt of pebbleTimes) {
        const pPan = clampPan((v.rnd() * 2 - 1) * cfg.pebblePanSpread)
        makeStoneKnock(
          kit,
          v,
          pt,
          rndRange(v, cfg.pebbleF0) * k,
          rndRange(v, cfg.pebbleF1) * k,
          cfg.pebbleDur,
          cfg.pebbleVol,
          rndRange(v, cfg.pebbleTickHz) * k,
          cfg.pebbleTickVol,
          pPan,
          0.65,
          0.45,
        )
      }
    },

    unseenAperture(v, t, k) {
      const cfg = soundDesignData.tricks.unseenAperture

      // Lead: wet low-mid click from nowhere, panned hard to a random side.
      const leadSide = v.rnd() < 0.5 ? -1 : 1
      const leadPan = clampPan(leadSide * rndRange(v, cfg.leadPanEdge))
      const clickHz = clampFreq(kit, rndRange(v, cfg.clickNoiseHz) * k)
      const clickEnd = t + cfg.clickDur
      const clickNoise = kit.N(t, clickEnd + 0.04)
      const clickBp = kit.F('bandpass', clickHz, rndRange(v, cfg.clickQ))
      clickBp.frequency.setValueAtTime(clickHz, t)
      clickBp.frequency.exponentialRampToValueAtTime(clampFreq(kit, clickHz * 0.55), clickEnd)
      const clickG = kit.G(0)
      kit.perc(clickG.gain, t, cfg.clickNoiseVol, cfg.clickDur, 0.002)
      clickNoise.connect(clickBp)
      clickBp.connect(clickG)
      kit.out(clickG, v, 0.85, 0.22, leadPan)

      makeChirp(
        kit,
        v,
        t,
        rndRange(v, cfg.clickToneF0) * k,
        rndRange(v, cfg.clickToneF1) * k,
        cfg.clickToneDur,
        cfg.clickToneVol,
        leadPan,
        0.22,
        0.85,
      )

      // Body: jaw snap (two fast stone hits 10..30 ms apart + short low bite thump, centred).
      const snapTime = t + rndRange(v, cfg.bodyDelay)
      const snapGap = rndRange(v, cfg.snapGap)
      const jawTick = rndRange(v, cfg.jawTickHz) * k

      makeStoneKnock(
        kit,
        v,
        snapTime,
        rndRange(v, cfg.jaw1F0) * k,
        rndRange(v, cfg.jaw1F1) * k,
        cfg.jawDur,
        cfg.jaw1Vol,
        jawTick,
        cfg.jawTickVol,
        0,
        0.26,
      )
      makeStoneKnock(
        kit,
        v,
        snapTime + snapGap,
        rndRange(v, cfg.jaw2F0) * k,
        rndRange(v, cfg.jaw2F1) * k,
        cfg.jawDur * 1.15,
        cfg.jaw2Vol,
        jawTick * 0.82,
        cfg.jawTickVol * 0.8,
        0,
        0.28,
      )
      makeSubThump(
        kit,
        v,
        snapTime + snapGap * 0.5,
        rndRange(v, cfg.biteSubF0) * k,
        rndRange(v, cfg.biteSubF1) * k,
        cfg.biteSubDur,
        cfg.biteSubVol,
        0,
        0.26,
      )

      // Tail: stone grinding shut over 0.5..0.9 s ending in one soft seat knock.
      const slideStart = snapTime + snapGap + rndRange(v, cfg.tailDelay)
      const slideDur = rndRange(v, cfg.slideDur)
      kit.slide(
        v,
        slideStart,
        slideDur,
        cfg.slideVol,
        clampFreq(kit, rndRange(v, cfg.slideF0) * k),
        clampFreq(kit, rndRange(v, cfg.slideF1) * k),
        0,
        { rough: rndRange(v, cfg.slideRough), dark: cfg.slideDarkHz, wet: 0.34 },
      )

      const seatTime = slideStart + slideDur - cfg.seatOverlap
      makeStoneKnock(
        kit,
        v,
        seatTime,
        rndRange(v, cfg.seatF0) * k,
        rndRange(v, cfg.seatF1) * k,
        cfg.seatDur,
        cfg.seatVol,
        rndRange(v, cfg.seatTickHz) * k,
        cfg.seatTickVol,
        0,
        0.35,
        0.8,
      )
    },

    loopingCorridor(v, t, k) {
      const cfg = soundDesignData.tricks.loopingCorridor
      const startSide = v.rnd() < 0.5 ? -1 : 1
      const edge = rndRange(v, cfg.panEdge)
      const startPan = clampPan(startSide * edge)
      const endPan = clampPan(-startSide * edge)

      // Lead: wall ripple shimmer (soft high shimmer with slow pitch wobble at start side).
      const leadDur = rndRange(v, cfg.leadDur)
      const leadEnd = t + leadDur
      const leadEnv = kit.G(0)
      kit.swell(leadEnv.gain, t, leadDur * 0.35, cfg.leadVol, leadDur * 0.2, leadDur * 0.45)

      const wobble = kit.O('sine', rndRange(v, cfg.wobbleHz), t, leadEnd + 0.05)
      const noteIdxA = Math.floor(v.rnd() * cfg.leadNotes.length)
      const noteIdxB = (noteIdxA + 1 + Math.floor(v.rnd() * (cfg.leadNotes.length - 1))) % cfg.leadNotes.length
      for (const idx of [noteIdxA, noteIdxB]) {
        const f = clampFreq(kit, kit.mtof(cfg.leadNotes[idx]) * k)
        const o = kit.O('sine', f, t, leadEnd + 0.05)
        const wg = kit.G(f * cfg.wobbleDepth)
        wobble.connect(wg)
        wg.connect(o.frequency)
        const og = kit.G(0.6)
        o.connect(og)
        og.connect(leadEnv)
      }
      kit.out(leadEnv, v, 0.6, 0.65, startPan)

      // Body (0.4..0.7 s): jet-like allpass phase sweep panning from start side toward far side.
      const bodyStart = leadEnd - cfg.bodyOverlap
      const bodyDur = rndRange(v, cfg.bodyDur)
      const bodyEnd = bodyStart + bodyDur

      const phaseSrc = kit.G(1)
      const pNoise = kit.N(bodyStart, bodyEnd + 0.05)
      const pNoiseBp = kit.F('bandpass', clampFreq(kit, cfg.phaseNoiseHz * k), cfg.phaseNoiseQ)
      const pNoiseG = kit.G(cfg.phaseNoiseVol)
      pNoise.connect(pNoiseBp)
      pNoiseBp.connect(pNoiseG)
      pNoiseG.connect(phaseSrc)

      const toneLp = kit.F('lowpass', clampFreq(kit, cfg.phaseToneLpHz * k), 0.7)
      const toneG = kit.G(cfg.phaseToneVol)
      for (const note of cfg.phaseNotes) {
        const o = kit.O('triangle', clampFreq(kit, kit.mtof(note) * k), bodyStart, bodyEnd + 0.05)
        o.connect(toneLp)
      }
      toneLp.connect(toneG)
      toneG.connect(phaseSrc)

      const apF0 = clampFreq(kit, rndRange(v, cfg.phaseF0) * k)
      const apF1 = clampFreq(kit, rndRange(v, cfg.phaseF1) * k)
      let wetChain: AudioNode = phaseSrc
      for (let i = 0; i < 3; i++) {
        const ap = kit.F('allpass', apF0, cfg.phaseQ)
        ap.frequency.setValueAtTime(apF0, bodyStart)
        ap.frequency.exponentialRampToValueAtTime(apF1, bodyEnd)
        wetChain.connect(ap)
        wetChain = ap
      }

      const phaseEnv = kit.G(0)
      kit.swell(phaseEnv.gain, bodyStart, bodyDur * 0.28, cfg.phaseVol, bodyDur * 0.22, bodyDur * 0.5)
      phaseSrc.connect(phaseEnv)
      wetChain.connect(phaseEnv)

      const panner = kit.ctx().createStereoPanner()
      panner.pan.setValueAtTime(startPan, bodyStart)
      panner.pan.linearRampToValueAtTime(endPan, bodyEnd)
      phaseEnv.connect(panner)
      kit.out(panner, v, 0.78, 0.42)

      // Tail: reappearance pop on the far side with a short wet echo.
      const popTime = bodyEnd + rndRange(v, cfg.tailDelay)
      const popF0 = rndRange(v, cfg.popF0) * k
      const popF1 = rndRange(v, cfg.popF1) * k
      makeChirp(kit, v, popTime, popF0, popF1, cfg.popDur, cfg.popVol, endPan, 0.45, 0.85)
      kit.noiseBurst(
        v,
        popTime,
        'bandpass',
        clampFreq(kit, rndRange(v, cfg.popTickHz) * k),
        1.8,
        cfg.popTickVol,
        cfg.popTickDur,
        0.35,
        endPan,
      )

      const echoTime = popTime + rndRange(v, cfg.echoDelay)
      makeChirp(
        kit,
        v,
        echoTime,
        popF0 * 0.94,
        popF1 * 0.92,
        cfg.echoDur,
        cfg.popVol * cfg.echoVolScale,
        clampPan(endPan * 0.85),
        0.85,
        0.22,
      )
    },

    memoryDrain(v, t, k) {
      const cfg = soundDesignData.tricks.memoryDrain

      // Lead: faint stone creak (slow quiet slide + narrow high bandpass, 0.3..0.5 s).
      const creakDur = rndRange(v, cfg.creakDur)
      const creakPan = clampPan(rndRange(v, cfg.creakPan))
      kit.slide(
        v,
        t,
        creakDur,
        cfg.creakSlideVol,
        clampFreq(kit, rndRange(v, cfg.creakSlideF0) * k),
        clampFreq(kit, rndRange(v, cfg.creakSlideF1) * k),
        creakPan,
        { rough: rndRange(v, cfg.creakRough), wet: 0.45 },
      )

      const creakEnd = t + creakDur
      const creakF0 = clampFreq(kit, rndRange(v, cfg.creakBandF0) * k)
      const creakF1 = clampFreq(kit, rndRange(v, cfg.creakBandF1) * k)
      const creakNoise = kit.N(t, creakEnd + 0.05)
      const creakBp = kit.F('bandpass', creakF0, cfg.creakBandQ)
      creakBp.frequency.setValueAtTime(creakF0, t)
      creakBp.frequency.exponentialRampToValueAtTime(creakF1, creakEnd)
      const creakG = kit.G(0)
      kit.swell(creakG.gain, t, creakDur * 0.28, cfg.creakBandVol, creakDur * 0.24, creakDur * 0.48)
      creakNoise.connect(creakBp)
      creakBp.connect(creakG)
      kit.out(creakG, v, 0.72, 0.45, creakPan)

      // Body (0.6..1.0 s): weeping trickle (4..7 water-like drips >= 120 ms apart over soft breath).
      const bodyStart = creakEnd - cfg.bodyOverlap
      const bodyDur = rndRange(v, cfg.bodyDur)
      const bodyEnd = bodyStart + bodyDur

      const breathF0 = clampFreq(kit, rndRange(v, cfg.breathF0) * k)
      const breathF1 = clampFreq(kit, rndRange(v, cfg.breathF1) * k)
      const breathNoise = kit.N(bodyStart, bodyEnd + 0.05)
      const breathBp = kit.F('bandpass', breathF0, cfg.breathQ)
      breathBp.frequency.setValueAtTime(breathF0, bodyStart)
      breathBp.frequency.exponentialRampToValueAtTime(breathF1, bodyEnd)
      const breathG = kit.G(0)
      kit.swell(breathG.gain, bodyStart, bodyDur * 0.3, cfg.breathVol, bodyDur * 0.25, bodyDur * 0.45)
      breathNoise.connect(breathBp)
      breathBp.connect(breathG)
      kit.out(breathG, v, 0.45, 0.75)

      const dripCount = rndInt(v, cfg.dripCount)
      const dripSpan = Math.max((dripCount - 1) * cfg.dripMinGap, bodyDur - cfg.dripPad * 2)
      const dripTimes = spacedTimes(v, bodyStart + cfg.dripPad, dripSpan, dripCount, cfg.dripMinGap)
      for (const dt of dripTimes) {
        const dF0 = rndRange(v, cfg.dripF0) * k
        const dF1 = dF0 * rndRange(v, cfg.dripRiseRatio)
        const dPan = clampPan((v.rnd() * 2 - 1) * cfg.dripPanSpread)
        makeChirp(
          kit,
          v,
          dt,
          dF0,
          dF1,
          rndRange(v, cfg.dripDur),
          rndRange(v, cfg.dripVol),
          dPan,
          cfg.dripWet,
          0.4,
        )
      }

      // Tail (1.0..1.6 s): sighing, fading D-minor choir-like synth tone with gentle downward pitch sag.
      const tailStart = bodyStart + bodyDur * cfg.tailStartShare
      const maxChoirDur = Math.max(cfg.choirDur[0], cfg.maxDryEnd - (tailStart - t))
      const choirDur = Math.min(maxChoirDur, rndRange(v, cfg.choirDur))
      const choirEnd = tailStart + choirDur
      const voiceCount = rndInt(v, cfg.choirVoiceCount)
      const notes = cfg.choirNotes.slice(0, voiceCount)
      const detune = rndRange(v, cfg.choirDetune)
      const sagStart = tailStart + choirDur * cfg.choirSagShare
      const sagRatio = rndRange(v, cfg.choirSagRatio)

      const choirSum = kit.G(1)
      for (const note of notes) {
        const baseHz = clampFreq(kit, kit.mtof(note) * k)
        for (const [type, mult, amp] of [
          ['sine', 1, 0.7],
          ['triangle', detune, 0.35],
        ] as const) {
          const f0 = clampFreq(kit, baseHz * mult)
          const fSag = clampFreq(kit, f0 * sagRatio)
          const o = kit.O(type, f0, tailStart, choirEnd + 0.06)
          o.frequency.setValueAtTime(f0, sagStart)
          o.frequency.exponentialRampToValueAtTime(fSag, choirEnd)
          const og = kit.G(amp / notes.length)
          o.connect(og)
          og.connect(choirSum)
        }
      }

      const choirLp = kit.F('lowpass', clampFreq(kit, cfg.choirLpHz * k), 0.7)
      const choirEnv = kit.G(0)
      const choirAtt = choirDur * 0.3
      const choirHold = choirDur * 0.08
      const choirRel = Math.max(0.2, choirDur - choirAtt - choirHold)
      kit.swell(choirEnv.gain, tailStart, choirAtt, cfg.choirVol, choirHold, choirRel)
      choirSum.connect(choirLp)
      choirLp.connect(choirEnv)
      kit.out(choirEnv, v, 0.45, cfg.choirWet, -0.2)
      kit.out(choirEnv, v, 0.45, cfg.choirWet * 0.7, 0.2)
    },
  }
}
