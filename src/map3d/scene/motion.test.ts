import { describe, expect, it } from 'vitest'
import {
  backOut,
  columnHeight,
  dropDuration,
  dropStart,
  flareAt,
  inOut,
  MOTION,
  segmentDone,
  waveDuration,
  waveStart,
  type ColumnSegment,
} from './motion'

describe('column motion math', () => {
  it('evaluates backOut and inOut endpoints accurately and peaks backOut above 1', () => {
    expect(backOut(0)).toBe(0)
    expect(backOut(1)).toBe(1)
    expect(inOut(0)).toBe(0)
    expect(inOut(1)).toBe(1)

    let peak = 0
    for (let i = 1; i < 20; i++) {
      const k = i / 20
      peak = Math.max(peak, backOut(k))
    }
    expect(peak).toBeGreaterThan(1)
    expect(inOut(0.5)).toBeCloseTo(0.5, 6)
  })

  it('computes wave and drop timings that grow with distance', () => {
    const near = waveStart(1, 0.4, 10)
    const far = waveStart(5, 0.4, 10)
    expect(far).toBeGreaterThan(near)
    expect(near).toBeCloseTo(10 + MOTION.wave.speed + 0.4 * MOTION.wave.jitter, 6)

    expect(waveDuration(0)).toBe(MOTION.wave.duration)
    expect(waveDuration(1)).toBeCloseTo(MOTION.wave.duration + MOTION.wave.durationJitter, 6)

    const dropNear = dropStart(0.5, 0.2, 5)
    const dropFar = dropStart(3.0, 0.2, 5)
    expect(dropFar).toBeGreaterThan(dropNear)
    expect(dropNear).toBeCloseTo(5 + MOTION.drop.shudder + 0.5 * MOTION.drop.spread + 0.2 * MOTION.drop.jitter, 6)
  })

  it('computes rising, sinking, ripple, and falling heights over a segment lifecycle', () => {
    const rise: ColumnSegment = { from: 0, to: 2, t0: 1, dur: 2, ripple: 0, falling: false, fallFrom: 0 }
    expect(columnHeight(rise, 0.5)).toBe(0)
    expect(columnHeight(rise, 1)).toBe(0)
    // Mid-way up: backOut is above the straight line (1.0)
    expect(columnHeight(rise, 2)).toBeGreaterThan(1)
    expect(columnHeight(rise, 3)).toBe(2)
    expect(columnHeight(rise, 4)).toBe(2)
    expect(segmentDone(rise, 2.99)).toBe(false)
    expect(segmentDone(rise, 3)).toBe(true)

    const sink: ColumnSegment = { from: 2, to: 0, t0: 1, dur: 2, ripple: 0, falling: false, fallFrom: 2 }
    expect(columnHeight(sink, 0.5)).toBe(2)
    expect(columnHeight(sink, 2)).toBeCloseTo(1, 6)
    expect(columnHeight(sink, 1.5)).toBeGreaterThan(1.5)
    expect(columnHeight(sink, 2.5)).toBeLessThan(0.5)
    expect(columnHeight(sink, 3)).toBe(0)
    expect(columnHeight(sink, 4)).toBe(0)

    const ripple: ColumnSegment = { from: 1, to: 1, t0: 2, dur: 1, ripple: 0.2, falling: false, fallFrom: 1 }
    expect(columnHeight(ripple, 1.5)).toBe(1)
    expect(columnHeight(ripple, 2.5)).toBeCloseTo(1.2, 6)
    expect(columnHeight(ripple, 3)).toBe(1)
    expect(columnHeight(ripple, 3.5)).toBe(1)

    const fall: ColumnSegment = { from: 0, to: MOTION.drop.floor, t0: 1, dur: 0, ripple: 0, falling: true, fallFrom: 0 }
    expect(columnHeight(fall, 0.5)).toBe(0)
    expect(columnHeight(fall, 1)).toBe(0)
    expect(columnHeight(fall, 1.5)).toBeCloseTo(-MOTION.drop.gravity * 0.25, 6)
    const fDur = dropDuration(0)
    expect(segmentDone(fall, 1 + fDur * 0.5)).toBe(false)
    expect(segmentDone(fall, 1 + fDur)).toBe(true)
    expect(columnHeight(fall, 1 + fDur)).toBe(MOTION.drop.floor)
    expect(columnHeight(fall, 10)).toBe(MOTION.drop.floor)
  })

  it('computes gold vein flare only while a non-falling height-changing column moves', () => {
    const move: ColumnSegment = { from: 0, to: 2, t0: 1, dur: 2, ripple: 0, falling: false, fallFrom: 0 }
    expect(flareAt(move, 0.5)).toBe(0)
    expect(flareAt(move, 1)).toBe(0)
    expect(flareAt(move, 2)).toBeCloseTo(MOTION.wave.flare, 6)
    expect(flareAt(move, 3)).toBe(0)
    expect(flareAt(move, 4)).toBe(0)

    const ripple: ColumnSegment = { from: 0, to: 0, t0: 1, dur: 2, ripple: 0.2, falling: false, fallFrom: 0 }
    expect(flareAt(ripple, 2)).toBe(0)

    const fall: ColumnSegment = { from: 0, to: MOTION.drop.floor, t0: 1, dur: 1, ripple: 0, falling: true, fallFrom: 0 }
    expect(flareAt(fall, 1.5)).toBe(0)
  })

  it('animates a negative ripple below the resting height and returns to it', () => {
    const negRipple: ColumnSegment = { from: 1, to: 1, t0: 2, dur: 1, ripple: -0.4, falling: false, fallFrom: 1 }
    expect(columnHeight(negRipple, 1.5)).toBe(1)
    expect(columnHeight(negRipple, 2.5)).toBeCloseTo(0.6, 6)
    expect(columnHeight(negRipple, 2.5)).toBeLessThan(1)
    expect(columnHeight(negRipple, 3)).toBe(1)
    expect(columnHeight(negRipple, 3.5)).toBe(1)
    expect(flareAt(negRipple, 2.5)).toBe(0)
  })
})
