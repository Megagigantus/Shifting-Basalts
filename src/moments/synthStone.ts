// Stone and dungeon-motion cue recipes (shift, columnRise, columnSink, trap).
// Receives SynthKit from synth.ts to avoid circular runtime imports.
import soundDesignData from '../data/sound-design.json'
import type { Recipe, SynthKit, Voice } from './synth'

export type StoneKey = 'shift' | 'columnRise' | 'columnSink' | 'trap'

type ShiftSweep = 'lr' | 'rl' | 'out' | 'in' | 'circle' | 'none'
type ShiftExtra = 'none' | 'sub' | 'glass' | 'shimmer' | 'reverse' | 'rattle' | 'dark'

interface ShiftFlavor {
  sweep: ShiftSweep
  seconds: number
  pitch: number
  chime: number | null
  extra: ShiftExtra
}

interface GrindOptions {
  t: number
  dur: number
  vol: number
  f0: number
  f1: number
  panPoints: [number, number][]
  rumbleHz?: number
  darkCutoffHz?: number
  dry?: number
  wet?: number
}

/** Ring times in seconds for each stone cue, covering the shared hall reverb tail. */
export const STONE_LENGTH: Record<StoneKey, number> = {
  shift: soundDesignData.stone.lengths.shift,
  columnRise: soundDesignData.stone.lengths.columnRise,
  columnSink: soundDesignData.stone.lengths.columnSink,
  trap: soundDesignData.stone.lengths.trap,
}

/**
 * Per-recipe level trims. Starts at 1 for each key; the loudness task will
 * measure and tune them.
 */
export const STONE_TRIM: Record<StoneKey, number> = {
  // Rough starting levels (loudest 300 ms): shift about -14 dB, columns about -17, trap about -14.
  // The loudness task replaces these with measured values.
  shift: 2.37,
  columnRise: 1.58,
  columnSink: 1.32,
  trap: 0.75,
}

function clampPan(pan: number): number {
  return Math.max(-1, Math.min(1, pan))
}

function rndRange(v: Voice, range: readonly number[]): number {
  return range[0] + v.rnd() * (range[1] - range[0])
}

function rndInt(v: Voice, range: readonly number[]): number {
  return Math.min(range[1], Math.floor(range[0] + v.rnd() * (range[1] - range[0] + 1)))
}

function resolveShiftFlavor(flavor: string | undefined): ShiftFlavor {
  const flavors = soundDesignData.shiftFlavors as Record<string, unknown>
  const raw =
    flavor && !flavor.startsWith('_') && Object.hasOwn(flavors, flavor)
      ? flavors[flavor]
      : flavors.default
  return raw as ShiftFlavor
}

function sweepStartPan(sweep: ShiftSweep): number {
  if (sweep === 'lr') return -0.65
  if (sweep === 'rl') return 0.65
  if (sweep === 'circle') return -0.55
  return 0
}

function sweepPanPoints(
  sweep: ShiftSweep,
  layerIdx: number,
  layerCount: number,
  v: Voice,
): [number, number][] {
  const spread = (layerIdx - (layerCount - 1) / 2) * 0.14
  if (sweep === 'lr') return [[0, clampPan(-0.78 + spread)], [1, clampPan(0.78 + spread)]]
  if (sweep === 'rl') return [[0, clampPan(0.78 + spread)], [1, clampPan(-0.78 + spread)]]
  if (sweep === 'circle') {
    return [
      [0, clampPan(-0.7 + spread)],
      [0.48, clampPan(0.75 - spread)],
      [1, clampPan(-0.68 + spread)],
    ]
  }
  if (sweep === 'out') {
    const endPan = layerIdx === 0 ? -0.82 : layerIdx === 1 ? 0.82 : v.rnd() < 0.5 ? -0.38 : 0.38
    return [[0, 0], [1, endPan]]
  }
  if (sweep === 'in') {
    const startPan = layerIdx === 0 ? -0.82 : layerIdx === 1 ? 0.82 : v.rnd() < 0.5 ? -0.38 : 0.38
    return [[0, startPan], [1, 0]]
  }
  return [[0, clampPan(spread * 1.4)]]
}

function clackPanForSweep(sweep: ShiftSweep, progress: number, index: number, v: Voice): number {
  if (sweep === 'lr') return clampPan(0.3 + progress * 0.55 + (v.rnd() - 0.5) * 0.18)
  if (sweep === 'rl') return clampPan(-0.3 - progress * 0.55 + (v.rnd() - 0.5) * 0.18)
  if (sweep === 'circle') return clampPan(-0.75 + progress * 0.5 + (v.rnd() - 0.5) * 0.24)
  if (sweep === 'out') return clampPan((index % 2 === 0 ? -1 : 1) * (0.45 + v.rnd() * 0.4))
  if (sweep === 'in') return clampPan((v.rnd() - 0.5) * 0.45)
  return clampPan((v.rnd() - 0.5) * 0.6)
}

/** Stone grind voice with seeded chatter rate, optional dark lowpass, and animated stereo pan. */
function makeStoneGrind(kit: SynthKit, v: Voice, opts: GrindOptions): void {
  const { t, dur, vol, panPoints } = opts
  const end = t + dur + 0.1
  const fStart = Math.max(40, opts.f0)
  const fEnd = Math.max(40, opts.f1)

  const n = kit.N(t, end)
  const bp = kit.F('bandpass', fStart, 1.6)
  bp.frequency.setValueAtTime(fStart, t)
  bp.frequency.exponentialRampToValueAtTime(fEnd, t + dur)

  const chatter = kit.G(0.55)
  const lfo = kit.O('sawtooth', 15 + v.rnd() * 9, t, end)
  const lg = kit.G(0.45)
  lfo.connect(lg)
  lg.connect(chatter.gain)

  const att = Math.min(0.12, dur * 0.22)
  const rel = Math.min(0.26, dur * 0.35)
  const hold = Math.max(0, dur - att - rel)
  const g = kit.G(0)
  kit.swell(g.gain, t, att, vol, hold, rel)

  n.connect(bp)
  bp.connect(chatter)
  if (opts.darkCutoffHz) {
    const dark = kit.F('lowpass', opts.darkCutoffHz, 0.8)
    chatter.connect(dark)
    dark.connect(g)
  } else {
    chatter.connect(g)
  }

  const n2 = kit.N(t, end)
  const lp = kit.F('lowpass', opts.rumbleHz ?? 170, 0.8)
  const g2 = kit.G(0)
  kit.swell(g2.gain, t, Math.min(0.15, dur * 0.25), vol * 0.8, hold, rel)
  n2.connect(lp)
  lp.connect(g2)

  const sum = kit.G(1)
  g.connect(sum)
  g2.connect(sum)

  const panner = kit.ctx().createStereoPanner()
  if (panPoints.length <= 1) {
    panner.pan.value = clampPan(panPoints[0]?.[1] ?? 0)
  } else {
    panner.pan.setValueAtTime(clampPan(panPoints[0][1]), t)
    for (let i = 1; i < panPoints.length; i++) {
      panner.pan.linearRampToValueAtTime(clampPan(panPoints[i][1]), t + panPoints[i][0] * dur)
    }
  }
  sum.connect(panner)
  kit.out(panner, v, opts.dry ?? 0.85, opts.wet ?? 0.3)
}

/** Short low-mid stone knock paired with a crisp noise tick. */
function makeStoneKnock(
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
  const safeF0 = Math.max(25, f0)
  const safeF1 = Math.max(25, f1)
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
      Math.max(200, tickHz),
      1.4,
      tickVol,
      Math.min(0.032, dur * 0.35),
      wet * 0.65,
      pan,
    )
  }
}

/** Seeded falling grit grains after stone settles. */
function makeStoneDust(
  kit: SynthKit,
  v: Voice,
  t: number,
  dur: number,
  vol: number,
  count: number,
  panCenter = 0,
  panSpread = 0.6,
): void {
  for (let i = 0; i < count; i++) {
    const tt = t + v.rnd() * dur
    const f = 1500 + v.rnd() * 2500
    const amp = vol * (0.4 + v.rnd() * 0.6)
    const d = 0.01 + v.rnd() * 0.02
    const pan = clampPan(panCenter + (v.rnd() * 2 - 1) * panSpread)
    kit.noiseBurst(v, tt, 'bandpass', f, 3, amp, d, 0.4, pan)
  }
}

/** Filtered noise tick with explicit dry/wet balance for receding void debris. */
function makeFilteredTick(
  kit: SynthKit,
  v: Voice,
  t: number,
  freq: number,
  vol: number,
  dur: number,
  dry: number,
  wet: number,
  pan: number,
): void {
  const n = kit.N(t, t + dur + 0.04)
  const fl = kit.F('bandpass', Math.max(180, freq), 1.8)
  const g = kit.G(0)
  kit.perc(g.gain, t, vol, dur, 0.002)
  n.connect(fl)
  fl.connect(g)
  kit.out(g, v, dry, wet, pan)
}

/** Reversed-feeling noise swell rising into the start of the shift body. */
function makeReverseSwell(
  kit: SynthKit,
  v: Voice,
  tMin: number,
  tEnd: number,
  dur: number,
  vol: number,
  f0: number,
  f1: number,
  pan: number,
): void {
  const t0 = Math.max(tMin, tEnd - dur)
  const n = kit.N(t0, tEnd + 0.04)
  const bp = kit.F('bandpass', Math.max(60, f0), 1.4)
  bp.frequency.setValueAtTime(Math.max(60, f0), t0)
  bp.frequency.exponentialRampToValueAtTime(Math.max(80, f1), tEnd)
  const g = kit.G(0)
  g.gain.setValueAtTime(0.0001, t0)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), tEnd)
  g.gain.linearRampToValueAtTime(0, tEnd + 0.015)
  n.connect(bp)
  bp.connect(g)
  kit.out(g, v, 0.75, 0.55, pan)
}

/** Seeded cloud of high D-scale bell glints. */
function makeStoneShimmer(
  kit: SynthKit,
  v: Voice,
  t: number,
  dur: number,
  vol: number,
  k: number,
  count: number,
  notes: readonly number[],
): void {
  for (let i = 0; i < count; i++) {
    const tt = t + v.rnd() * dur
    const note = notes[Math.floor(v.rnd() * notes.length)]
    const d = 0.2 + v.rnd() * 0.25
    const o = kit.O('sine', kit.mtof(note) * k, tt, tt + d + 0.06)
    const g = kit.G(0)
    const amp = vol * (0.4 + v.rnd() * 0.6) * (1 - (tt - t) / (dur * 1.3))
    kit.perc(g.gain, tt, Math.max(0.001, amp), d)
    o.connect(g)
    kit.out(g, v, 0.25, 0.85, (v.rnd() * 2 - 1) * 0.85)
  }
}

function playShiftExtra(
  kit: SynthKit,
  v: Voice,
  flavor: ShiftFlavor,
  t: number,
  bodyStart: number,
  bodyDur: number,
  leadPan: number,
  k: number,
): void {
  const cfg = soundDesignData.stone.shift
  const pitch = flavor.pitch
  if (flavor.extra === 'sub') {
    kit.boom(v, t + 0.02, 0.44, 1.25, k, 56)
    return
  }
  if (flavor.extra === 'glass') {
    const count = rndInt(v, cfg.glassCount)
    for (let i = 0; i < count; i++) {
      const tt = bodyStart + bodyDur * (0.2 + (i / count) * 0.75 + v.rnd() * 0.1)
      const freq = (1550 + v.rnd() * 1700) * pitch * k
      kit.ping(v, tt, freq, 0.055 + v.rnd() * 0.03, (v.rnd() - 0.5) * 1.4, 0.45)
    }
    return
  }
  if (flavor.extra === 'shimmer') {
    makeStoneShimmer(
      kit,
      v,
      bodyStart + bodyDur * 0.35,
      0.72,
      0.028,
      k,
      cfg.shimmerCount,
      cfg.shimmerNotes,
    )
    return
  }
  if (flavor.extra === 'reverse') {
    const dur = Math.min(0.46, bodyDur * 0.45 + 0.06)
    makeReverseSwell(
      kit,
      v,
      t + 0.02,
      bodyStart + dur * 0.9,
      dur,
      0.24,
      240 * pitch * k,
      2100 * pitch * k,
      leadPan,
    )
    return
  }
  if (flavor.extra === 'rattle') {
    const count = rndInt(v, cfg.rattleCount)
    const span = Math.max(0.2, bodyDur - 0.14)
    for (let i = 0; i < count; i++) {
      const tt = bodyStart + 0.07 + ((i + v.rnd() * 0.45) / count) * span
      const pan = (v.rnd() - 0.5) * 1.2
      makeStoneKnock(
        kit,
        v,
        tt,
        (170 + v.rnd() * 70) * pitch * k,
        (65 + v.rnd() * 25) * pitch * k,
        0.065,
        0.2 + v.rnd() * 0.08,
        (1700 + v.rnd() * 1100) * k,
        0.13,
        pan,
        0.18,
      )
    }
  }
}

function playColumnMotion(kit: SynthKit, v: Voice, t: number, k: number, rising: boolean): void {
  const cfg = soundDesignData.stone.column
  const scrapeDur = rndRange(v, cfg.scrapeDur)
  const scrapeFrom = (rising ? 780 + v.rnd() * 240 : 1280 + v.rnd() * 260) * k
  const scrapeTo = (rising ? 1320 + v.rnd() * 280 : 620 + v.rnd() * 200) * k

  const sn = kit.N(t, t + scrapeDur + 0.04)
  const sbp = kit.F('bandpass', scrapeFrom, 2.2)
  sbp.frequency.setValueAtTime(scrapeFrom, t)
  sbp.frequency.exponentialRampToValueAtTime(scrapeTo, t + scrapeDur)
  const sg = kit.G(0)
  kit.swell(sg.gain, t, 0.01, 0.28, Math.max(0, scrapeDur - 0.045), scrapeDur * 0.55)
  sn.connect(sbp)
  sbp.connect(sg)
  kit.out(sg, v, 0.85, 0.22)
  kit.noiseBurst(v, t, 'bandpass', scrapeFrom * 1.3, 2.0, 0.14, 0.025, 0.15)

  const bodyStart = t + 0.04 + v.rnd() * 0.02
  const bodyDur = rndRange(v, cfg.bodyDur)
  const f0 = rndRange(v, rising ? cfg.riseF0 : cfg.sinkF0) * k
  const f1 = rndRange(v, rising ? cfg.riseF1 : cfg.sinkF1) * k

  for (const [det, pan] of [[0.95, -0.18], [1.05, 0.18]] as const) {
    makeStoneGrind(kit, v, {
      t: bodyStart,
      dur: bodyDur,
      vol: 0.28,
      f0: f0 * det,
      f1: f1 * det,
      panPoints: [[0, pan]],
      rumbleHz: rising ? 165 : 140,
      wet: 0.26,
    })
  }

  // Subtle filtered basalt core resonance to reinforce the pitch contour.
  const core0 = (rising ? 66 + v.rnd() * 8 : 104 + v.rnd() * 10) * k
  const core1 = (rising ? 106 + v.rnd() * 10 : 54 + v.rnd() * 8) * k
  const core = kit.O('triangle', core0, bodyStart, bodyStart + bodyDur + 0.06)
  core.frequency.setValueAtTime(core0, bodyStart)
  core.frequency.exponentialRampToValueAtTime(core1, bodyStart + bodyDur)
  const clp = kit.F('lowpass', 250, 0.8)
  const cg = kit.G(0)
  kit.swell(cg.gain, bodyStart, 0.08, 0.085, Math.max(0, bodyDur - 0.22), 0.14)
  core.connect(clp)
  clp.connect(cg)
  kit.out(cg, v, 0.85, 0.2)

  const seatTime = bodyStart + bodyDur - 0.02
  if (rising) {
    makeStoneKnock(kit, v, seatTime, 155 * k, 58 * k, 0.18, 0.42, 2100 * k, 0.24, 0, 0.24)
    makeStoneDust(kit, v, seatTime + 0.02, 0.26, 0.05, 5, 0, 0.35)
    const overshootTime = seatTime + rndRange(v, cfg.overshootDelay)
    makeStoneKnock(
      kit,
      v,
      overshootTime,
      185 * k,
      74 * k,
      0.11,
      0.2,
      1850 * k,
      0.11,
      (v.rnd() - 0.5) * 0.2,
      0.2,
    )
  } else {
    makeStoneKnock(kit, v, seatTime, 112 * k, 39 * k, 0.27, 0.62, 1150 * k, 0.26, 0, 0.28)
    kit.noiseBurst(v, seatTime, 'lowpass', 650, 0.8, 0.34, 0.08, 0.22)
    makeStoneDust(kit, v, seatTime + 0.02, 0.3, 0.06, 7, 0, 0.4)
  }
}

/** Build the four production stone recipes from a SynthKit without importing synth.ts at runtime. */
export function stoneRecipes(kit: SynthKit): Record<StoneKey, Recipe> {
  return {
    shift(v, t, k) {
      const cfg = soundDesignData.stone.shift
      const flavor = resolveShiftFlavor(v.flavor)
      const pitch = flavor.pitch
      const isDark = flavor.extra === 'dark'
      const leadPan = sweepStartPan(flavor.sweep)

      // Lead: deep sub thud as the first column breaks free, plus a short low stone crack.
      const leadF0 = rndRange(v, cfg.leadStartHz) * k
      const leadF1 = rndRange(v, cfg.leadEndHz) * k
      const leadDur = rndRange(v, cfg.leadDur)
      const leadOsc = kit.O('sine', leadF0, t, t + leadDur + 0.06)
      leadOsc.frequency.setValueAtTime(leadF0, t)
      leadOsc.frequency.exponentialRampToValueAtTime(leadF1, t + leadDur * 0.45)
      const leadGain = kit.G(0)
      kit.perc(leadGain.gain, t, 0.58, leadDur, 0.005)
      leadOsc.connect(leadGain)
      kit.out(leadGain, v, 0.9, 0.25, leadPan)

      kit.noiseBurst(v, t, 'lowpass', (820 + v.rnd() * 340) * pitch * k, 0.9, 0.36, 0.055, 0.18, leadPan)
      kit.noiseBurst(v, t, 'bandpass', (520 + v.rnd() * 240) * pitch * k, 1.4, 0.28, 0.035, 0.15, leadPan)

      // Body: 2 or 3 detuned grind layers travelling along the flavor's stereo sweep.
      const bodyStart = t + 0.09 + v.rnd() * 0.04
      const bodyDur = Math.max(0.55, Math.min(1.65, flavor.seconds * (0.94 + v.rnd() * 0.12)))
      const layerCount = flavor.sweep === 'out' || flavor.sweep === 'in' ? 3 : 2 + Math.floor(v.rnd() * 2)
      const baseF0 = rndRange(v, cfg.bodyF0) * pitch * k
      const baseF1 = rndRange(v, cfg.bodyF1) * pitch * k
      const layerVol = 0.42 / Math.sqrt(layerCount)

      for (let i = 0; i < layerCount; i++) {
        const det = 1 + (i - (layerCount - 1) / 2) * 0.09 + (v.rnd() - 0.5) * 0.04
        makeStoneGrind(kit, v, {
          t: bodyStart,
          dur: bodyDur,
          vol: layerVol,
          f0: baseF0 * det,
          f1: baseF1 * det,
          panPoints: sweepPanPoints(flavor.sweep, i, layerCount, v),
          rumbleHz: isDark ? 115 : 175,
          darkCutoffHz: isDark ? cfg.darkCutoffHz : undefined,
        })
      }

      playShiftExtra(kit, v, flavor, t, bodyStart, bodyDur, leadPan, k)

      // Tail: staggered lock clacks, dust hiss, and an optional low gold chime on settle.
      const clackCount = rndInt(v, cfg.clackCount)
      let clackTime = bodyStart + bodyDur * 0.72
      for (let i = 0; i < clackCount; i++) {
        const progress = clackCount > 1 ? i / (clackCount - 1) : 1
        const pan = clackPanForSweep(flavor.sweep, progress, i, v)
        const tickScale = isDark ? 0.55 : 1
        makeStoneKnock(
          kit,
          v,
          clackTime,
          (165 + v.rnd() * 75) * pitch * k,
          (52 + v.rnd() * 28) * pitch * k,
          0.095 + v.rnd() * 0.04,
          0.32 + v.rnd() * 0.12,
          (2200 + v.rnd() * 1400) * tickScale * k,
          0.18 + v.rnd() * 0.08,
          pan,
          0.24,
        )
        clackTime = Math.min(t + 1.82, clackTime + rndRange(v, cfg.clackStep))
      }

      const dustStart = bodyStart + bodyDur * 0.78
      const dustPan = clackPanForSweep(flavor.sweep, 0.8, 0, v)
      makeStoneDust(kit, v, dustStart, 0.52, 0.065, 8, dustPan, 0.55)
      kit.breath(v, dustStart, 0.46, 0.06, isDark ? 650 : 1400, 320, 0.35, 1.0, 0)

      if (flavor.chime !== null) {
        const chimeNote = isDark ? flavor.chime - 12 : flavor.chime
        const settleTime = Math.min(t + 1.72, Math.max(bodyStart + bodyDur * 0.92, clackTime - 0.02))
        const chimeDur = rndRange(v, cfg.chimeDur)
        const chimeRatio = rndRange(v, cfg.chimeRatio)
        kit.bell(v, settleTime, chimeNote, 0.068, chimeDur, 0.85, k, 0, 0.32, chimeRatio)
      }
    },

    columnRise(v, t, k) {
      playColumnMotion(kit, v, t, k, true)
    },

    columnSink(v, t, k) {
      playColumnMotion(kit, v, t, k, false)
    },

    trap(v, t, k) {
      const cfg = soundDesignData.stone.trap

      // Lead: immediate sharp crack so "something snapped" always reads clearly.
      kit.noiseBurst(v, t, 'highpass', (2900 + v.rnd() * 900) * k, 0.75, 0.46, 0.028, 0.1, 0)
      const click = kit.O('square', (1750 + v.rnd() * 450) * k, t, t + 0.045)
      const clickLp = kit.F('lowpass', 3600)
      const clickGain = kit.G(0)
      kit.perc(clickGain.gain, t, 0.1, 0.026, 0.002)
      click.connect(clickLp)
      clickLp.connect(clickGain)
      kit.out(clickGain, v, 0.9, 0.12)
      makeStoneKnock(kit, v, t, (200 + v.rnd() * 40) * k, 65 * k, 0.11, 0.36, 1900 * k, 0.22, 0, 0.15)

      // Body: quick tile shudder (3..5 knocks), then a falling rush with sub drop.
      const knockCount = rndInt(v, cfg.knockCount)
      let knockTime = t + 0.075 + v.rnd() * 0.02
      for (let i = 0; i < knockCount; i++) {
        const pan = (i % 2 === 0 ? -1 : 1) * (0.18 + v.rnd() * 0.25)
        makeStoneKnock(
          kit,
          v,
          knockTime,
          (145 + v.rnd() * 55) * k,
          (55 + v.rnd() * 20) * k,
          0.085,
          0.28 + v.rnd() * 0.1,
          (1200 + v.rnd() * 650) * k,
          0.16,
          pan,
          0.18,
        )
        knockTime += rndRange(v, cfg.knockStep)
      }

      const rushStart = knockTime + 0.02
      const rushDur = rndRange(v, cfg.rushDur)
      const rushF0 = rndRange(v, cfg.rushF0) * k
      const rushF1 = rndRange(v, cfg.rushF1) * k
      const rushNoise = kit.N(rushStart, rushStart + rushDur + 0.06)
      const rushBp = kit.F('bandpass', rushF0, 1.0)
      rushBp.frequency.setValueAtTime(rushF0, rushStart)
      rushBp.frequency.exponentialRampToValueAtTime(rushF1, rushStart + rushDur)
      const rushGain = kit.G(0)
      kit.swell(rushGain.gain, rushStart, 0.07, 0.26, rushDur * 0.2, rushDur * 0.65)
      rushNoise.connect(rushBp)
      rushBp.connect(rushGain)
      kit.out(rushGain, v, 0.65, 0.55)

      const subF0 = rndRange(v, cfg.subF0) * k
      const subF1 = rndRange(v, cfg.subF1) * k
      const sub = kit.O('sine', subF0, rushStart, rushStart + rushDur + 0.06)
      sub.frequency.setValueAtTime(subF0, rushStart)
      sub.frequency.exponentialRampToValueAtTime(subF1, rushStart + rushDur)
      const subGain = kit.G(0)
      kit.swell(subGain.gain, rushStart, 0.04, 0.42, rushDur * 0.18, rushDur * 0.72)
      sub.connect(subGain)
      kit.out(subGain, v, 0.9, 0.25)

      // Tail: 6..10 far-away debris ticks getting quieter, darker, and wetter to silence.
      const tickCount = rndInt(v, cfg.trickleCount)
      const trickleStart = rushStart + rushDur * 0.55
      const trickleSpan = rndRange(v, cfg.trickleSpan)
      const startHz = rndRange(v, cfg.trickleStartHz) * k
      const endHz = rndRange(v, cfg.trickleEndHz) * k
      for (let i = 0; i < tickCount; i++) {
        const p = tickCount > 1 ? i / (tickCount - 1) : 1
        const tt = Math.max(rushStart + 0.1, trickleStart + p * trickleSpan + (v.rnd() - 0.5) * 0.035)
        const freq = startHz * Math.pow(endHz / startHz, p)
        const vol = 0.2 * Math.pow(1 - p * 0.88, 1.6)
        const dry = 0.55 * (1 - p * 0.85)
        const wet = 0.35 + p * 0.6
        const pan = clampPan((v.rnd() - 0.5) * 0.85)
        makeFilteredTick(kit, v, tt, freq, vol, 0.012 + v.rnd() * 0.012, dry, wet, pan)
      }
    },
  }
}
