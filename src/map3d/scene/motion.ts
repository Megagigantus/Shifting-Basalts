// Pure timing and easing math for column waves, pit drops, and shudders (no three.js).
import map3dData from '../../data/map-3d.json'

export interface MotionConfig {
  wave: {
    speed: number
    jitter: number
    duration: number
    durationJitter: number
    overshoot: number
    ripple: number
    flare: number
  }
  drop: {
    shudder: number
    spread: number
    jitter: number
    gravity: number
    floor: number
  }
  shake: {
    seconds: number
  }
}

export interface ColumnSegment {
  from: number
  to: number
  t0: number
  dur: number
  ripple: number
  falling: boolean
  fallFrom: number
}

export const MOTION = map3dData.motion as unknown as MotionConfig

/** Cubic back-out easing on [0, 1] that overshoots 1 for rising stone columns. */
export function backOut(k: number, s = MOTION.wave.overshoot): number {
  if (k <= 0) return 0
  if (k >= 1) return 1
  const t = k - 1
  return 1 + (s + 1) * t * t * t + s * t * t
}

/** Smooth cubic ease-in-out on [0, 1] for sinking stone columns. */
export function inOut(k: number): number {
  if (k <= 0) return 0
  if (k >= 1) return 1
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}

/** Start timestamp (seconds) for a column at `dist` squares from wave origin. */
export function waveStart(dist: number, r2: number, now: number): number {
  return now + dist * MOTION.wave.speed + r2 * MOTION.wave.jitter
}

/** Travel duration (seconds) for one column in a wave. */
export function waveDuration(r1: number): number {
  return MOTION.wave.duration + r1 * MOTION.wave.durationJitter
}

/** Start timestamp (seconds) when a dropping column begins falling after shuddering. */
export function dropStart(dist: number, r1: number, now: number): number {
  return now + MOTION.drop.shudder + dist * MOTION.drop.spread + r1 * MOTION.drop.jitter
}

/** Fall duration (seconds) from `fallFrom` to `MOTION.drop.floor` under constant gravity. */
export function dropDuration(fallFrom: number): number {
  const dist = fallFrom - MOTION.drop.floor
  return dist > 0 ? Math.sqrt(dist / MOTION.drop.gravity) : 0
}

/** True once a column segment has reached its end height. */
export function segmentDone(seg: ColumnSegment, now: number): boolean {
  if (seg.falling) return now >= seg.t0 + dropDuration(seg.fallFrom)
  return now >= seg.t0 + Math.max(0, seg.dur)
}

/** Current animated height of a column segment at `now` seconds. */
export function columnHeight(seg: ColumnSegment, now: number): number {
  if (seg.falling) {
    if (now <= seg.t0) return seg.fallFrom
    if (segmentDone(seg, now)) return MOTION.drop.floor
    const dt = now - seg.t0
    return Math.max(MOTION.drop.floor, seg.fallFrom - MOTION.drop.gravity * dt * dt)
  }
  if (now <= seg.t0) return seg.from
  if (seg.dur <= 0 || now >= seg.t0 + seg.dur) return seg.to
  const k = (now - seg.t0) / seg.dur
  if (seg.from === seg.to && seg.ripple !== 0) {
    return seg.to + Math.sin(Math.PI * k) * seg.ripple
  }
  const e = seg.to > seg.from ? backOut(k) : inOut(k)
  return seg.from + (seg.to - seg.from) * e
}

/** Gold vein flare strength while a non-falling, height-changing column moves. */
export function flareAt(seg: ColumnSegment, now: number): number {
  if (seg.falling || seg.from === seg.to || seg.dur <= 0) return 0
  if (now <= seg.t0 || now >= seg.t0 + seg.dur) return 0
  const k = (now - seg.t0) / seg.dur
  return MOTION.wave.flare * Math.sin(Math.PI * k)
}
