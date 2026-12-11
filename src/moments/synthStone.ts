// Stone and dungeon-motion cue recipes (shift, columnRise, columnSink, stoneStep, trap).
// Receives SynthKit from synth.ts to avoid circular runtime imports.
import soundDesignData from '../data/sound-design.json'
import type { Recipe, SlideStutter, SynthKit, Voice } from './synth'

export type StoneKey = 'shift' | 'columnRise' | 'columnSink' | 'stoneStep' | 'trap'

type ShiftSweep = 'lr' | 'rl' | 'out' | 'in' | 'circle' | 'none'
type ShiftExtra =
  | 'none'
  | 'sub'
  | 'glass'
  | 'shimmer'
  | 'reverse'
  | 'tip'
  | 'stomp'
  | 'roll'
  | 'dark'
  | 'implode'
  | 'fire'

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
  rough?: number
  stutters?: readonly SlideStutter[]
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
  stoneStep: soundDesignData.stone.lengths.stoneStep,
  trap: soundDesignData.stone.lengths.trap,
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

function playSlideAlongPath(
  kit: SynthKit,
  v: Voice,
  t: number,
  dur: number,
  vol: number,
  f0: number,
  f1: number,
  panPoints: readonly [number, number][],
  opts: {
    rough?: number
    dark?: number
    wet?: number
    stutters?: readonly SlideStutter[]
  },
): void {
  const fStart = Math.max(40, f0)
  const fEnd = Math.max(40, f1)
  const rough = opts.rough ?? 0.5
  const wet = opts.wet ?? 0.3

  if (panPoints.length <= 1) {
    kit.slide(v, t, dur, vol, fStart, fEnd, clampPan(panPoints[0]?.[1] ?? 0), {
      rough,
      dark: opts.dark,
      wet,
      stutters: opts.stutters,
    })
  } else if (panPoints.length === 2) {
    kit.slide(v, t, dur, vol, fStart, fEnd, clampPan(panPoints[0][1]), {
      rough,
      dark: opts.dark,
      panEnd: clampPan(panPoints[1][1]),
      wet,
      stutters: opts.stutters,
    })
  } else {
    for (let i = 0; i < panPoints.length - 1; i++) {
      const p0 = panPoints[i][0]
      const p1 = panPoints[i + 1][0]
      const segStart = t + p0 * dur - (i > 0 ? 0.06 : 0)
      const segEnd = t + p1 * dur + (i < panPoints.length - 2 ? 0.06 : 0)
      const segDur = Math.max(0.15, segEnd - segStart)
      const sf0 = fStart * Math.pow(fEnd / fStart, p0)
      const sf1 = fStart * Math.pow(fEnd / fStart, p1)
      kit.slide(v, segStart, segDur, vol, sf0, sf1, clampPan(panPoints[i][1]), {
        rough,
        dark: opts.dark,
        panEnd: clampPan(panPoints[i + 1][1]),
        wet,
      })
    }
  }
}

/** Stone slide voice using kit.slide (no periodic chop), keeping pan path and low rumble. */
function makeStoneGrind(kit: SynthKit, v: Voice, opts: GrindOptions): void {
  const { t, dur, vol, panPoints } = opts
  const wet = opts.wet ?? 0.3

  playSlideAlongPath(kit, v, t, dur, vol, opts.f0, opts.f1, panPoints, {
    rough: opts.rough,
    dark: opts.darkCutoffHz,
    wet,
    stutters: opts.stutters,
  })

  // Low basalt drone supporting the slide (a steady tone, not low-passed noise, which flutters).
  const end = t + dur + 0.1
  const att = Math.min(0.15, dur * 0.25)
  const rel = Math.min(0.26, dur * 0.35)
  const hold = Math.max(0, dur - att - rel)
  const n2 = kit.O('triangle', (opts.rumbleHz ?? 170) * 0.45, t, end)
  const lp = kit.F('lowpass', opts.rumbleHz ?? 170, 0.8)
  const g2 = kit.G(0)
  kit.swell(g2.gain, t, att, vol * 0.06, hold, rel)
  n2.connect(lp)
  lp.connect(g2)

  const panner = kit.ctx().createStereoPanner()
  if (panPoints.length <= 1) {
    panner.pan.value = clampPan(panPoints[0]?.[1] ?? 0)
  } else {
    panner.pan.setValueAtTime(clampPan(panPoints[0][1]), t)
    for (let i = 1; i < panPoints.length; i++) {
      panner.pan.linearRampToValueAtTime(clampPan(panPoints[i][1]), t + panPoints[i][0] * dur)
    }
  }
  g2.connect(panner)
  kit.out(panner, v, opts.dry ?? 0.85, wet)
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
  baseF0: number,
  baseF1: number,
  leadPan: number,
  k: number,
): number | undefined {
  const cfg = soundDesignData.stone.shift
  const pitch = flavor.pitch
  if (flavor.extra === 'sub') {
    kit.boom(v, t + 0.02, 0.44, 1.25, k, 56)
    return undefined
  }
  if (flavor.extra === 'glass') {
    const count = rndInt(v, cfg.glassCount)
    for (let i = 0; i < count; i++) {
      const tt = bodyStart + bodyDur * (0.2 + (i / count) * 0.75 + v.rnd() * 0.1)
      const freq = (1550 + v.rnd() * 1700) * pitch * k
      kit.ping(v, tt, freq, 0.055 + v.rnd() * 0.03, (v.rnd() - 0.5) * 1.4, 0.45)
    }
    return undefined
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
    return undefined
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
    return undefined
  }
  if (flavor.extra === 'tip') {
    const tipDur = bodyDur * cfg.tipDurShare
    const tipEnd = bodyStart + tipDur
    const tipPanPoints = sweepPanPoints(flavor.sweep, 0, 1, v).map(([pos, pan]): [number, number] => [
      pos,
      clampPan(pan * 0.5),
    ])
    playSlideAlongPath(
      kit,
      v,
      bodyStart,
      tipDur,
      cfg.tipSlideVol,
      rndRange(v, cfg.tipSlideF0) * pitch * k,
      rndRange(v, cfg.tipSlideF1) * pitch * k,
      tipPanPoints,
      { rough: cfg.tipRough, wet: 0.28 },
    )

    const g0 = Math.max(45, cfg.tipGroanHz[0] * pitch * k)
    const g1 = Math.max(40, cfg.tipGroanHz[1] * pitch * k)
    // A gliding low tone, not low-passed noise (which flutters like a drum roll).
    const groanN = kit.O('sawtooth', g0 * 0.32, bodyStart, tipEnd + 0.05)
    groanN.frequency.setValueAtTime(g0 * 0.32, bodyStart)
    groanN.frequency.exponentialRampToValueAtTime(g1 * 0.45, tipEnd)
    const groanLp = kit.F('lowpass', g0, 1.0)
    groanLp.frequency.setValueAtTime(g0, bodyStart)
    groanLp.frequency.exponentialRampToValueAtTime(g1, tipEnd)
    const groanG = kit.G(0)
    const gAtt = tipDur * 0.3
    const gRel = tipDur * 0.45
    const gHold = Math.max(0, tipDur - gAtt - gRel)
    kit.swell(groanG.gain, bodyStart, gAtt, cfg.tipGroanVol * 0.25, gHold, gRel)
    groanN.connect(groanLp)
    groanLp.connect(groanG)
    kit.out(groanG, v, 0.82, 0.28, clampPan(leadPan * 0.4))

    kit.thud(
      v,
      tipEnd,
      cfg.tipThudHz[0] * pitch * k,
      cfg.tipThudHz[1] * pitch * k,
      cfg.tipThudVol,
      cfg.tipThudDur,
    )
    return tipEnd
  }
  if (flavor.extra === 'stomp') {
    const stompCount = rndInt(v, cfg.stompCount)
    let stompTime = Math.max(t + 0.2, bodyStart + 0.09 + v.rnd() * 0.06)
    let lastStompTime = stompTime
    for (let i = 0; i < stompCount; i++) {
      const weightScale = 0.88 + v.rnd() * 0.24
      const f0 = rndRange(v, cfg.stompF0) * pitch * k * (0.94 + v.rnd() * 0.12)
      const f1 = rndRange(v, cfg.stompF1) * pitch * k * (0.94 + v.rnd() * 0.12)
      const vol = Math.min(0.5, rndRange(v, cfg.stompVol) * weightScale)
      const dur = rndRange(v, cfg.stompDur)
      kit.thud(v, stompTime, f0, f1, vol, dur)
      const dustPan = clampPan((i % 2 === 0 ? -1 : 1) * (0.2 + v.rnd() * 0.2))
      makeStoneDust(kit, v, stompTime + 0.025, 0.16, cfg.stompDustVol, cfg.stompDustCount, dustPan, 0.3)
      lastStompTime = stompTime
      stompTime += rndRange(v, cfg.stompGap)
    }
    return lastStompTime
  }
  if (flavor.extra === 'roll') {
    const rollPanPoints = sweepPanPoints(flavor.sweep, 0, 1, v).map(([pos, pan]): [number, number] => [
      pos,
      clampPan(pan * cfg.rollPanScale),
    ])
    playSlideAlongPath(
      kit,
      v,
      bodyStart,
      bodyDur,
      cfg.rollVol,
      baseF0 * cfg.rollOctave,
      baseF1 * cfg.rollOctave,
      rollPanPoints,
      { rough: cfg.rollRough, wet: 0.28 },
    )
    return undefined
  }
  if (flavor.extra === 'implode') {
    const meetTime = bodyStart + bodyDur
    const subMid = (cfg.implodeSubHz[0] + cfg.implodeSubHz[1]) * 0.5
    const subStart = rndRange(v, [subMid, cfg.implodeSubHz[1]]) * k
    const subEnd = cfg.implodeSubHz[0] * k
    const sub = kit.O('sine', subStart, bodyStart, meetTime + 0.08)
    sub.frequency.setValueAtTime(subStart, bodyStart)
    sub.frequency.exponentialRampToValueAtTime(Math.max(25, subEnd), meetTime)
    const subG = kit.G(0)
    subG.gain.setValueAtTime(0.0001, bodyStart)
    subG.gain.linearRampToValueAtTime(0.11, bodyStart + bodyDur * 0.45)
    subG.gain.exponentialRampToValueAtTime(0.4, meetTime)
    subG.gain.linearRampToValueAtTime(0, meetTime + 0.05)
    sub.connect(subG)
    kit.out(subG, v, 0.9, 0.25)

    const lowNoise = kit.O('triangle', cfg.implodeNoiseHz * 0.35, bodyStart, meetTime + 0.06) // a low tone, not low-passed noise, which flutters
    const lowLp = kit.F('lowpass', cfg.implodeNoiseHz, 0.9)
    const lowG = kit.G(0)
    lowG.gain.setValueAtTime(0.0001, bodyStart)
    lowG.gain.linearRampToValueAtTime(0.025, bodyStart + bodyDur * 0.45)
    lowG.gain.exponentialRampToValueAtTime(0.09, meetTime)
    lowG.gain.linearRampToValueAtTime(0, meetTime + 0.04)
    lowNoise.connect(lowLp)
    lowLp.connect(lowG)
    kit.out(lowG, v, 0.85, 0.3)

    const revDur = Math.min(0.42, bodyDur * 0.42)
    makeReverseSwell(
      kit,
      v,
      bodyStart,
      meetTime,
      revDur,
      0.22,
      170 * pitch * k,
      1500 * pitch * k,
      0,
    )
    const boomTime = Math.max(t + 0.1, meetTime - 0.02)
    kit.boom(v, boomTime, cfg.implodeBoomVol, 1.3, k, 56)
    return boomTime
  }
  if (flavor.extra === 'fire') {
    const fireDur = Math.max(0.4, bodyDur * 0.92)
    const fireEnd = bodyStart + fireDur
    const bandLow = cfg.fireBandHz[0]
    const bandHigh = cfg.fireBandHz[1]
    const bandStart = bandLow + v.rnd() * (bandHigh - bandLow) * 0.35
    const bandPeak = bandLow + (bandHigh - bandLow) * (0.65 + v.rnd() * 0.35)

    const roarN = kit.N(bodyStart, fireEnd + 0.06)
    const roarBp = kit.F('bandpass', bandStart, 0.9)
    roarBp.frequency.setValueAtTime(bandStart, bodyStart)
    roarBp.frequency.exponentialRampToValueAtTime(bandPeak, bodyStart + fireDur * 0.38)
    roarBp.frequency.exponentialRampToValueAtTime(Math.max(180, bandLow * 0.65), fireEnd)
    const roarG = kit.G(0.85)
    roarN.connect(roarBp)
    roarBp.connect(roarG)

    const rumbleN = kit.N(bodyStart, fireEnd + 0.06)
    const rumbleLp = kit.F('lowpass', cfg.fireRumbleHz, 0.8)
    const rumbleG = kit.G(0.55)
    rumbleN.connect(rumbleLp)
    rumbleLp.connect(rumbleG)

    // Slow irregular flicker via random-valued gain steps (no oscillator).
    const flicker = kit.G(1)
    flicker.gain.setValueAtTime(0.85, bodyStart)
    let cursor = bodyStart
    while (cursor < fireEnd) {
      cursor = Math.min(fireEnd, cursor + 0.055 + v.rnd() * 0.095)
      flicker.gain.linearRampToValueAtTime(0.55 + v.rnd() * 0.65, cursor)
    }
    roarG.connect(flicker)
    rumbleG.connect(flicker)

    const fireEnv = kit.G(0)
    const fireAtt = Math.min(0.22, fireDur * 0.22)
    fireEnv.gain.setValueAtTime(0, bodyStart)
    fireEnv.gain.linearRampToValueAtTime(0.26, bodyStart + fireAtt)
    fireEnv.gain.setValueAtTime(0.24, bodyStart + fireDur * 0.62)
    fireEnv.gain.linearRampToValueAtTime(0.06, bodyStart + fireDur * 0.82)
    fireEnv.gain.linearRampToValueAtTime(0, fireEnd)
    flicker.connect(fireEnv)
    kit.out(fireEnv, v, 0.8, 0.35)

    const crackleCount = rndInt(v, cfg.fireCrackleCount)
    for (let i = 0; i < crackleCount; i++) {
      const progress = (i + v.rnd() * 0.8) / crackleCount
      const tt = bodyStart + 0.04 + progress * (fireDur - 0.06)
      const fade = progress > 0.7 ? 1 - ((progress - 0.7) / 0.3) * 0.7 : 1
      const freq = rndRange(v, cfg.fireCrackleHz) * k
      const amp = (0.08 + v.rnd() * 0.16) * fade
      const burstDur = 0.006 + v.rnd() * 0.016
      const pan = clampPan((v.rnd() * 2 - 1) * 0.85)
      kit.noiseBurst(v, tt, 'highpass', freq, 0.9, amp, burstDur, 0.22, pan)
    }
  }
  return undefined
}

function playColumnMotion(kit: SynthKit, v: Voice, t: number, k: number, rising: boolean): void {
  const cfg = soundDesignData.stone.column
  const sizeNames = ['short', 'medium', 'tall'] as const
  const sizeIdx =
    v.variant === 0
      ? 1
      : v.variant === 1
        ? (rising ? 0 : 2)
        : v.variant === 2
          ? (rising ? 2 : 0)
          : Math.floor(v.rnd() * 3)
  const sizeCfg = cfg.sizes[sizeNames[sizeIdx]]
  const bodyDur = rndRange(v, sizeCfg.bodyDur)
  const sizePitch = rndRange(v, sizeCfg.pitch)
  const weight = sizeCfg.weight
  const durScale = 0.8 + weight * 0.2

  const roughIdx = Math.floor(v.rnd() * cfg.surfaceRough.length)
  const rough = cfg.surfaceRough[roughIdx]

  // Start scrape: short high scrape (0), low groan (1), or single break-free knock (2).
  const scrapeKind = Math.floor(v.rnd() * 3)
  let bodyStart = t + 0.045 + v.rnd() * 0.02
  if (scrapeKind === 0) {
    const scrapeDur = rndRange(v, cfg.scrapeDur)
    const scrapeFrom = (rising ? 780 + v.rnd() * 240 : 1280 + v.rnd() * 260) * sizePitch * k
    const scrapeTo = (rising ? 1320 + v.rnd() * 280 : 620 + v.rnd() * 200) * sizePitch * k
    const sn = kit.N(t, t + scrapeDur + 0.04)
    const sbp = kit.F('bandpass', scrapeFrom, 2.2)
    sbp.frequency.setValueAtTime(scrapeFrom, t)
    sbp.frequency.exponentialRampToValueAtTime(scrapeTo, t + scrapeDur)
    const sg = kit.G(0)
    kit.swell(sg.gain, t, 0.01, 0.26, Math.max(0, scrapeDur - 0.045), scrapeDur * 0.55)
    sn.connect(sbp)
    sbp.connect(sg)
    kit.out(sg, v, 0.85, 0.22)
    kit.noiseBurst(v, t, 'bandpass', scrapeFrom * 1.3, 2.0, 0.14, 0.025, 0.15)
  } else if (scrapeKind === 1) {
    const groanDur = rndRange(v, cfg.groanDur)
    const g0 = (rising ? 115 + v.rnd() * 35 : 220 + v.rnd() * 50) * sizePitch * k
    const g1 = (rising ? 200 + v.rnd() * 45 : 100 + v.rnd() * 30) * sizePitch * k
    const gn = kit.N(t, t + groanDur + 0.05)
    const gbp = kit.F('bandpass', g0, 1.8)
    gbp.frequency.setValueAtTime(g0, t)
    gbp.frequency.exponentialRampToValueAtTime(g1, t + groanDur)
    const gg = kit.G(0)
    kit.swell(gg.gain, t, 0.025, 0.28 * weight, Math.max(0, groanDur - 0.065), groanDur * 0.45)
    gn.connect(gbp)
    gbp.connect(gg)
    kit.out(gg, v, 0.85, 0.24)

    const tone0 = (rising ? 74 + v.rnd() * 14 : 118 + v.rnd() * 18) * sizePitch * k
    const tone1 = (rising ? 114 + v.rnd() * 18 : 62 + v.rnd() * 14) * sizePitch * k
    const go = kit.O('triangle', tone0, t, t + groanDur + 0.04)
    go.frequency.setValueAtTime(tone0, t)
    go.frequency.exponentialRampToValueAtTime(tone1, t + groanDur)
    const glp = kit.F('lowpass', 240, 0.8)
    const gog = kit.G(0)
    kit.swell(gog.gain, t, 0.02, 0.12 * weight, Math.max(0, groanDur - 0.06), groanDur * 0.45)
    go.connect(glp)
    glp.connect(gog)
    kit.out(gog, v, 0.85, 0.2)
    bodyStart = t + 0.06 + v.rnd() * 0.025
  } else {
    makeStoneKnock(
      kit,
      v,
      t,
      155 * sizePitch * k,
      64 * sizePitch * k,
      0.06 * durScale,
      Math.min(0.32, 0.25 * weight),
      1650 * sizePitch * k,
      0.13 * weight,
      (v.rnd() - 0.5) * 0.2,
      0.16,
    )
    kit.noiseBurst(v, t, 'bandpass', (rising ? 950 : 1200) * sizePitch * k, 1.8, 0.14, 0.035, 0.15)
    bodyStart = t + 0.055 + v.rnd() * 0.02
  }

  // 0 to 2 catch stutters partway through the slide, spaced at least 140 ms from start, each other, and seat.
  const seatTime = bodyStart + bodyDur - 0.02
  const minKnockGap = cfg.minStutterGap
  const earliestStutter = Math.max(bodyStart + 0.08, t + minKnockGap)
  const latestStutter = seatTime - minKnockGap
  const stutterWindow = latestStutter - earliestStutter
  const rawStutterCount =
    bodyDur < 0.52 ? Math.min(1, rndInt(v, cfg.stutterCount)) : rndInt(v, cfg.stutterCount)
  const stutterCount =
    stutterWindow < 0.01
      ? 0
      : rawStutterCount >= 2 && stutterWindow < minKnockGap + 0.04
        ? 1
        : rawStutterCount
  const stutters: SlideStutter[] = []
  let prevCatchTime = t
  for (let i = 0; i < stutterCount; i++) {
    const low = i === 0 ? earliestStutter : Math.max(earliestStutter, prevCatchTime + minKnockGap)
    const high =
      stutterCount === 2 && i === 0
        ? Math.min(latestStutter - minKnockGap, earliestStutter + (stutterWindow - minKnockGap) * 0.5)
        : latestStutter
    if (high < low) continue
    const catchTime = low + v.rnd() * (high - low)
    const at = (catchTime - bodyStart) / bodyDur
    const sDur = Math.min(bodyDur * 0.2, rndRange(v, cfg.stutterDur))
    if (sDur < 0.025) continue
    stutters.push({ at, dur: sDur, dip: cfg.stutterDip })
    prevCatchTime = catchTime
    makeStoneKnock(
      kit,
      v,
      catchTime,
      (135 + v.rnd() * 35) * sizePitch * k,
      (52 + v.rnd() * 16) * sizePitch * k,
      0.055 * durScale,
      Math.min(0.28, 0.18 * weight),
      (1450 + v.rnd() * 450) * sizePitch * k,
      0.11 * weight,
      (v.rnd() - 0.5) * 0.24,
      0.15,
    )
  }

  const f0 = rndRange(v, rising ? cfg.riseF0 : cfg.sinkF0) * sizePitch * k
  const f1 = rndRange(v, rising ? cfg.riseF1 : cfg.sinkF1) * sizePitch * k
  const bodyVol = 0.27 * (0.85 + weight * 0.15)

  for (const [det, pan] of [[0.95, -0.18], [1.05, 0.18]] as const) {
    makeStoneGrind(kit, v, {
      t: bodyStart,
      dur: bodyDur,
      vol: bodyVol,
      f0: f0 * det,
      f1: f1 * det,
      panPoints: [[0, pan]],
      rough,
      stutters,
      rumbleHz: (rising ? 165 : 140) * Math.min(1.15, sizePitch),
      wet: 0.26,
    })
  }

  // Subtle filtered basalt core resonance reinforcing the pitch contour and weight.
  const core0 = (rising ? 66 + v.rnd() * 8 : 104 + v.rnd() * 10) * sizePitch * k
  const core1 = (rising ? 106 + v.rnd() * 10 : 54 + v.rnd() * 8) * sizePitch * k
  const core = kit.O('triangle', core0, bodyStart, bodyStart + bodyDur + 0.06)
  core.frequency.setValueAtTime(core0, bodyStart)
  core.frequency.exponentialRampToValueAtTime(core1, bodyStart + bodyDur)
  const clp = kit.F('lowpass', 250, 0.8)
  const cg = kit.G(0)
  const coreAtt = Math.min(0.08, bodyDur * 0.22)
  const coreRel = Math.min(0.14, bodyDur * 0.35)
  kit.swell(cg.gain, bodyStart, coreAtt, 0.085 * weight, Math.max(0, bodyDur - coreAtt - coreRel), coreRel)
  core.connect(clp)
  clp.connect(cg)
  kit.out(cg, v, 0.85, 0.2)

  if (rising) {
    makeStoneKnock(
      kit,
      v,
      seatTime,
      155 * sizePitch * k,
      58 * sizePitch * k,
      0.18 * durScale,
      Math.min(0.55, 0.38 * weight),
      2100 * sizePitch * k,
      0.22 * weight,
      0,
      0.24,
    )
    makeStoneDust(kit, v, seatTime + 0.02, 0.26 * durScale, 0.05 * weight, Math.max(4, Math.round(5 * weight)), 0, 0.35)
    const overshootTime = seatTime + Math.max(0.08, rndRange(v, cfg.overshootDelay))
    const overshootPan = (v.rnd() - 0.5) * 0.2
    makeStoneKnock(
      kit,
      v,
      overshootTime,
      195 * sizePitch * k,
      78 * sizePitch * k,
      0.095 * durScale,
      Math.min(0.2, 0.14 * weight),
      1850 * sizePitch * k,
      0.08 * weight,
      overshootPan,
      0.2,
    )
  } else {
    makeStoneKnock(
      kit,
      v,
      seatTime,
      112 * sizePitch * k,
      39 * sizePitch * k,
      0.27 * durScale,
      Math.min(0.62, 0.5 * weight),
      1150 * sizePitch * k,
      0.25 * weight,
      0,
      0.28,
    )
    kit.noiseBurst(
      v,
      seatTime,
      'lowpass',
      650 * Math.min(1.15, sizePitch),
      0.8,
      Math.min(0.42, 0.32 * weight),
      0.08 * durScale,
      0.22,
    )
    makeStoneDust(kit, v, seatTime + 0.02, 0.3 * durScale, 0.06 * weight, Math.max(5, Math.round(7 * weight)), 0, 0.4)
  }
}

/**
 * A Wardstone stone step: it sinks into its own column (falling scrape and grind, seat thud),
 * travels as a hollow rumble under the floor, then rises out of the target column (rising
 * grind, seat clack, small overshoot knock) with a little dust hiss.
 */
function playStoneStep(kit: SynthKit, v: Voice, t: number, k: number): void {
  const cfg = soundDesignData.stone.stoneStep
  // Variant 0 is the middle pitch; the others sit a little higher or lower.
  const pitch = (v.variant === 1 ? 1.12 : v.variant === 2 ? 0.88 : 1) * (0.97 + v.rnd() * 0.06)
  const rough = soundDesignData.stone.column.surfaceRough[Math.floor(v.rnd() * 3)]
  const sinkDur = rndRange(v, cfg.sinkDur)
  const rumbleDur = rndRange(v, cfg.rumbleDur)
  const riseDur = rndRange(v, cfg.riseDur)
  const spread = cfg.panSpread

  // Lead: short falling stone scrape plus a low breaking-free knock as the Wardstone starts to sink.
  const scrapeDur = 0.07
  const scrapeFrom = (1250 + v.rnd() * 250) * pitch * k
  const scrapeTo = (600 + v.rnd() * 160) * pitch * k
  const sn = kit.N(t, t + scrapeDur + 0.04)
  const sbp = kit.F('bandpass', scrapeFrom, 2.2)
  sbp.frequency.setValueAtTime(scrapeFrom, t)
  sbp.frequency.exponentialRampToValueAtTime(scrapeTo, t + scrapeDur)
  const sg = kit.G(0)
  kit.swell(sg.gain, t, 0.01, 0.24, Math.max(0, scrapeDur - 0.04), scrapeDur * 0.55)
  sn.connect(sbp)
  sbp.connect(sg)
  kit.out(sg, v, 0.85, 0.22, -spread)
  makeStoneKnock(kit, v, t, 150 * pitch * k, 62 * pitch * k, 0.06, 0.22, 1600 * pitch * k, 0.11, -spread, 0.16)

  // Sinking grind falling in pitch, then a heavy seat thud as it drops out of sight.
  const sinkStart = t + 0.05 + v.rnd() * 0.02
  makeStoneGrind(kit, v, {
    t: sinkStart,
    dur: sinkDur,
    vol: cfg.grindVol,
    f0: rndRange(v, cfg.sinkF0) * pitch * k,
    f1: rndRange(v, cfg.sinkF1) * pitch * k,
    panPoints: [[0, -spread]],
    rough,
    rumbleHz: 140 * Math.min(1.15, pitch),
    wet: 0.26,
  })
  const sinkEnd = sinkStart + sinkDur
  makeStoneKnock(kit, v, sinkEnd - 0.02, 112 * pitch * k, 39 * pitch * k, 0.22, 0.42, 1150 * pitch * k, 0.2, -spread, 0.28)

  // Middle: a brief hollow rumble travelling under the floor from the sink side to the rise side.
  const rumbleStart = sinkEnd
  const rumbleEnd = rumbleStart + rumbleDur
  const hz0 = cfg.rumbleHz[0] * pitch * k
  const hz1 = cfg.rumbleHz[1] * pitch * k
  const ro = kit.O('triangle', hz0, rumbleStart, rumbleEnd + 0.08)
  ro.frequency.setValueAtTime(hz0, rumbleStart)
  ro.frequency.exponentialRampToValueAtTime(Math.max(25, hz1), rumbleEnd)
  const rlp = kit.F('lowpass', 200, 0.8)
  const rg = kit.G(0)
  const rAtt = rumbleDur * 0.3
  const rRel = rumbleDur * 0.45
  kit.swell(rg.gain, rumbleStart, rAtt, cfg.rumbleVol, Math.max(0, rumbleDur - rAtt - rRel), rRel)
  const rpan = kit.ctx().createStereoPanner()
  rpan.pan.setValueAtTime(-spread, rumbleStart)
  rpan.pan.linearRampToValueAtTime(spread, rumbleEnd)
  ro.connect(rlp)
  rlp.connect(rg)
  rg.connect(rpan)
  kit.out(rpan, v, 0.8, 0.3)
  kit.breath(v, rumbleStart, rumbleDur, 0.05, 260, 140, 0.35, 0.9, 0)

  // Rise: a pitch-rising grind out of the target column, a seat clack, a small overshoot knock and dust.
  const riseStart = rumbleEnd - 0.04
  makeStoneGrind(kit, v, {
    t: riseStart,
    dur: riseDur,
    vol: cfg.grindVol,
    f0: rndRange(v, cfg.riseF0) * pitch * k,
    f1: rndRange(v, cfg.riseF1) * pitch * k,
    panPoints: [[0, spread]],
    rough,
    rumbleHz: 165 * Math.min(1.15, pitch),
    wet: 0.26,
  })
  const seatTime = riseStart + riseDur - 0.02
  makeStoneKnock(kit, v, seatTime, 155 * pitch * k, 58 * pitch * k, 0.18, 0.38, 2100 * pitch * k, 0.22, spread, 0.24)
  const overshootTime = seatTime + Math.max(0.08, rndRange(v, cfg.overshootDelay))
  makeStoneKnock(
    kit,
    v,
    overshootTime,
    195 * pitch * k,
    78 * pitch * k,
    0.095,
    0.14,
    1850 * pitch * k,
    0.08,
    spread + (v.rnd() - 0.5) * 0.1,
    0.2,
  )
  makeStoneDust(kit, v, seatTime + 0.02, 0.26, 0.05, cfg.dustCount, spread, 0.35)
  kit.breath(v, seatTime + 0.02, 0.4, 0.05, 1400, 320, 0.35, 1.0, spread)
}

/** Build the production stone recipes from a SynthKit without importing synth.ts at runtime. */
export function stoneRecipes(kit: SynthKit): Record<StoneKey, Recipe> {
  return {
    shift(v, t, k) {
      const cfg = soundDesignData.stone.shift
      const flavor = resolveShiftFlavor(v.flavor)
      const pitch = flavor.pitch
      const isDark = flavor.extra === 'dark' || flavor.extra === 'fire'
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

      const lastExtraImpact = playShiftExtra(
        kit,
        v,
        flavor,
        t,
        bodyStart,
        bodyDur,
        baseF0,
        baseF1,
        leadPan,
        k,
      )

      // Tail: 2 or 3 well-spaced lock clacks (4 only when seconds > 1.3), dust hiss, and optional gold chime.
      const maxLocks = flavor.seconds > 1.3 ? cfg.lockCount[1] + 1 : cfg.lockCount[1]
      const lockCount = rndInt(v, [cfg.lockCount[0], maxLocks])
      let clackTime =
        lastExtraImpact !== undefined
          ? Math.max(bodyStart + bodyDur * 0.72, lastExtraImpact + rndRange(v, cfg.lockGap))
          : bodyStart + bodyDur * 0.72
      let lastClackTime = clackTime
      for (let i = 0; i < lockCount; i++) {
        const isSettle = i === lockCount - 1
        const progress = lockCount > 1 ? i / (lockCount - 1) : 1
        const pan = clackPanForSweep(flavor.sweep, progress, i, v)
        const tickScale = isDark ? 0.55 : 1
        const stepPitch = isSettle
          ? 0.76 + v.rnd() * 0.12
          : 1.0 + (lockCount - 1 - i) * 0.09 + (v.rnd() - 0.5) * 0.14
        makeStoneKnock(
          kit,
          v,
          clackTime,
          (165 + v.rnd() * 40) * stepPitch * pitch * k,
          (54 + v.rnd() * 16) * stepPitch * pitch * k,
          isSettle ? 0.145 + v.rnd() * 0.03 : 0.075 + v.rnd() * 0.025,
          isSettle ? 0.4 + v.rnd() * 0.06 : 0.19 + progress * 0.06 + v.rnd() * 0.04,
          (isSettle ? 1500 + v.rnd() * 600 : 2100 + v.rnd() * 1300) * tickScale * k,
          isSettle ? 0.2 + v.rnd() * 0.04 : 0.1 + v.rnd() * 0.05,
          pan,
          isSettle ? 0.26 : 0.22,
        )
        lastClackTime = clackTime
        clackTime += rndRange(v, cfg.lockGap)
      }

      const dustStart = Math.max(bodyStart + bodyDur * 0.78, lastClackTime + 0.015)
      const dustPan = clackPanForSweep(flavor.sweep, 0.8, 0, v)
      makeStoneDust(kit, v, dustStart, 0.52, 0.055, 7, dustPan, 0.55)
      kit.breath(v, dustStart, 0.46, 0.06, isDark ? 650 : 1400, 320, 0.35, 1.0, 0)

      if (flavor.chime !== null) {
        const chimeNote = isDark ? flavor.chime - 12 : flavor.chime
        const settleTime = Math.max(bodyStart + bodyDur * 0.92, lastClackTime - 0.02)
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

    stoneStep(v, t, k) {
      playStoneStep(kit, v, t, k)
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

      // Body: one heavy tile jolt (short low slide lurch + single tile thunk), then a falling rush with sub drop.
      const joltStart = t + 0.06 + v.rnd() * 0.02
      const joltDur = rndRange(v, cfg.joltDur)
      const joltPan0 = (v.rnd() - 0.5) * 0.28
      kit.slide(
        v,
        joltStart,
        joltDur,
        cfg.joltVol,
        rndRange(v, cfg.joltF0) * k,
        rndRange(v, cfg.joltF1) * k,
        joltPan0,
        {
          rough: cfg.joltRough,
          dark: cfg.joltDarkHz,
          panEnd: -joltPan0 * 0.5,
          wet: 0.22,
        },
      )

      const thunkTime = Math.max(t + cfg.thunkMinDelay, joltStart + joltDur - 0.01)
      makeStoneKnock(
        kit,
        v,
        thunkTime,
        rndRange(v, cfg.thunkF0) * k,
        rndRange(v, cfg.thunkF1) * k,
        cfg.thunkDur,
        cfg.thunkVol,
        cfg.thunkTickHz * k,
        cfg.thunkTickVol,
        -joltPan0 * 0.5,
        0.2,
      )

      const rushStart = thunkTime + 0.02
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

      // Tail: 6..10 far-away debris ticks at uneven random gaps, getting quieter, darker, and wetter to silence.
      const tickCount = rndInt(v, cfg.trickleCount)
      const trickleStart = rushStart + rushDur * 0.55
      const trickleSpan = rndRange(v, cfg.trickleSpan)
      const startHz = rndRange(v, cfg.trickleStartHz) * k
      const endHz = rndRange(v, cfg.trickleEndHz) * k
      const gapCount = Math.max(0, tickCount - 1)
      const minGap = cfg.trickleMinGap
      const slack = Math.max(0, trickleSpan - gapCount * minGap)
      const weights: number[] = []
      let weightSum = 0
      for (let i = 0; i < gapCount; i++) {
        const w = 0.12 + Math.pow(v.rnd(), 1.35) * 1.8
        weights.push(w)
        weightSum += w
      }
      let tickTime = trickleStart
      for (let i = 0; i < tickCount; i++) {
        const p = Math.min(1, (tickTime - trickleStart) / Math.max(0.01, trickleSpan))
        const freq = startHz * Math.pow(endHz / startHz, p)
        const vol = 0.2 * Math.pow(1 - p * 0.88, 1.6)
        const dry = 0.55 * (1 - p * 0.85)
        const wet = 0.35 + p * 0.6
        const pan = clampPan((v.rnd() - 0.5) * 0.85)
        makeFilteredTick(kit, v, tickTime, freq, vol, 0.012 + v.rnd() * 0.012, dry, wet, pan)
        if (i < gapCount) {
          const share = weightSum > 0 ? weights[i] / weightSum : 1 / gapCount
          tickTime += minGap + slack * share
        }
      }
    },
  }
}
