// Tests for the pure adaptive-downgrade state machine in downgrade.ts.
import { describe, expect, it } from 'vitest'
import type { DowngradeConfig } from './perfConfig'
import type { FrameStats } from './frameStats'
import { DowngradeController } from './downgrade'

const DOWN: DowngradeConfig = {
  belowFps: { high: 50, medium: 30, low: 30 },
  sustainSec: 4,
  cooldownSec: 5,
}

function stats(avgFps: number): FrameStats {
  return { avgFps, medianFps: avgFps, low1Fps: avgFps, frames: 60, spanSec: 1 }
}

describe('DowngradeController', () => {
  it('never acts on steady 60 fps on high', () => {
    const c = new DowngradeController('high', 0, DOWN)
    for (let t = 0; t <= 60_000; t += 500) {
      expect(c.update(t, stats(60))).toEqual({ kind: 'none' })
    }
    expect(c.tier()).toBe('high')
  })

  it('does nothing for 45 fps on high until sustainSec elapses, then downgrades to medium once', () => {
    const c = new DowngradeController('high', 0, DOWN)
    // Cooldown first: the constructor's nowMs starts the cooldown baseline.
    expect(c.update(1_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('high')
    // Past the cooldown, a short slow streak alone does nothing.
    expect(c.update(5_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(8_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('high')
    // Sustained past sustainSec drops one tier and reports the new tier.
    expect(c.update(9_000, stats(45))).toEqual({ kind: 'downgrade', to: 'medium' })
    expect(c.tier()).toBe('medium')
    // The same streak does not fire again right away (hysteresis).
    expect(c.update(9_500, stats(45))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('medium')
  })

  it('waits through the cooldown, then drops to low after cooldown + sustain at 25 fps on medium', () => {
    const c = new DowngradeController('high', 0, DOWN)
    // Build a real downgrade on high first.
    expect(c.update(5_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(45))).toEqual({ kind: 'downgrade', to: 'medium' })
    // Slow stats inside the cooldown change nothing, even past sustainSec.
    expect(c.update(12_000, stats(25))).toEqual({ kind: 'none' })
    expect(c.update(14_000, stats(25))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('medium')
    // Past the cooldown the streak starts at 14000; sustained 25 fps on
    // medium drops to low at 18000 (14000 + sustainSec).
    expect(c.update(17_999, stats(25))).toEqual({ kind: 'none' })
    expect(c.update(18_000, stats(25))).toEqual({ kind: 'downgrade', to: 'low' })
    expect(c.tier()).toBe('low')
  })

  it('on low, sustained 20 fps falls back to 2D once, then none forever', () => {
    const c = new DowngradeController('low', 0, DOWN)
    expect(c.update(5_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(8_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(20))).toEqual({ kind: 'fallback2d' })
    expect(c.tier()).toBe('low')
    // Once done, no further actions ever.
    for (let t = 9_500; t <= 60_000; t += 500) {
      expect(c.update(t, stats(20))).toEqual({ kind: 'none' })
    }
    expect(c.tier()).toBe('low')
  })

  it('a single fast sample in the middle of a slow streak resets the streak (no flicker)', () => {
    const c = new DowngradeController('high', 0, DOWN)
    // Start the streak at 5000 without enough sustain.
    expect(c.update(5_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(8_000, stats(45))).toEqual({ kind: 'none' })
    // A fast sample clears the streak.
    expect(c.update(8_500, stats(60))).toEqual({ kind: 'none' })
    // Slow again: the streak restarts at the next slow sample (9000), so no
    // downgrade before 13000 (9000 + sustainSec).
    expect(c.update(9_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(12_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('high')
    expect(c.update(13_000, stats(45))).toEqual({ kind: 'downgrade', to: 'medium' })
  })

  it('null stats reset the slow streak', () => {
    const c = new DowngradeController('high', 0, DOWN)
    expect(c.update(5_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(8_000, stats(45))).toEqual({ kind: 'none' })
    // The sampler has too few frames: no data is not evidence of slowness.
    expect(c.update(8_500, null)).toEqual({ kind: 'none' })
    // Slow again: the streak restarts at 9000, so 13000 is the earliest drop.
    expect(c.update(9_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(12_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.tier()).toBe('high')
    expect(c.update(13_000, stats(45))).toEqual({ kind: 'downgrade', to: 'medium' })
  })

  it('restart clears done and the streak', () => {
    const c = new DowngradeController('low', 0, DOWN)
    expect(c.update(5_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(20))).toEqual({ kind: 'fallback2d' })
    expect(c.update(60_000, stats(20))).toEqual({ kind: 'none' })
    // Re-armed at high after a probe finishes: cooldown and streak reset.
    c.restart('high', 60_000)
    expect(c.tier()).toBe('high')
    // Past the cooldown, a full slow streak drops to medium again (done cleared).
    expect(c.update(66_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(69_999, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(70_000, stats(45))).toEqual({ kind: 'downgrade', to: 'medium' })
    expect(c.tier()).toBe('medium')
    // And a slow streak that never reached sustain before the restart is wiped.
    c.restart('high', 100_000)
    c.update(106_000, stats(45))
    c.restart('medium', 107_000)
    expect(c.tier()).toBe('medium')
    // Inside the new cooldown, slow stats only clear the streak.
    expect(c.update(110_000, stats(45))).toEqual({ kind: 'none' })
    expect(c.update(111_500, stats(25))).toEqual({ kind: 'none' })
    // Past the cooldown, a full streak on medium (below 30 fps) drops to low.
    expect(c.update(116_000, stats(25))).toEqual({ kind: 'none' })
    expect(c.update(120_000, stats(25))).toEqual({ kind: 'downgrade', to: 'low' })
  })

  it('on low with bodies, sustained slow frames give cardsOnly first, then fallback2d after a cooldown and another streak', () => {
    const c = new DowngradeController('low', 0, DOWN, () => true)
    expect(c.update(5_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(8_999, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(20))).toEqual({ kind: 'cardsOnly' })
    // The cooldown applies after cards-only: nothing, even with slow frames.
    for (let t = 9_500; t < 14_000; t += 500) {
      expect(c.update(t, stats(20))).toEqual({ kind: 'none' })
    }
    // Past the cooldown a fresh streak starts at 14000 and must be sustained.
    expect(c.update(14_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(17_999, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(18_000, stats(20))).toEqual({ kind: 'fallback2d' })
    // Cards-only is not repeated and nothing more follows fallback2d.
    for (let t = 18_500; t <= 60_000; t += 500) {
      expect(c.update(t, stats(20))).toEqual({ kind: 'none' })
    }
  })

  it('on low without bodies (false or omitted), goes straight to fallback2d', () => {
    for (const c of [new DowngradeController('low', 0, DOWN, () => false), new DowngradeController('low', 0, DOWN)]) {
      expect(c.update(5_000, stats(20))).toEqual({ kind: 'none' })
      expect(c.update(8_999, stats(20))).toEqual({ kind: 'none' })
      expect(c.update(9_000, stats(20))).toEqual({ kind: 'fallback2d' })
    }
  })

  it('cardsOnly is not used above low', () => {
    const c = new DowngradeController('medium', 0, DOWN, () => true)
    expect(c.update(5_000, stats(25))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(25))).toEqual({ kind: 'downgrade', to: 'low' })
  })

  it('restart re-arms the cards-only step', () => {
    const c = new DowngradeController('low', 0, DOWN, () => true)
    expect(c.update(5_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(20))).toEqual({ kind: 'cardsOnly' })
    expect(c.update(14_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(18_000, stats(20))).toEqual({ kind: 'fallback2d' })
    c.restart('low', 20_000, () => true)
    expect(c.update(25_000, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(28_999, stats(20))).toEqual({ kind: 'none' })
    expect(c.update(29_000, stats(20))).toEqual({ kind: 'cardsOnly' })
  })

  it('defaults to downgradeConfig() from map-3d.json', () => {
    const c = new DowngradeController('high', 0)
    // Data defaults: belowFps high = 50, sustainSec = 4, cooldownSec = 5.
    // 49 fps is slow on high by default; the streak starts after the cooldown.
    expect(c.update(4_000, stats(49))).toEqual({ kind: 'none' })
    expect(c.update(5_000, stats(49))).toEqual({ kind: 'none' })
    expect(c.update(8_999, stats(49))).toEqual({ kind: 'none' })
    expect(c.update(9_000, stats(49))).toEqual({ kind: 'downgrade', to: 'medium' })
  })
  it('judges by the median frame, so one-off hitches that drag the average down do not downgrade', () => {
    const c = new DowngradeController('high', 0, DOWN)
    const hitchy: FrameStats = { avgFps: 20, medianFps: 110, low1Fps: 4, frames: 200, spanSec: 3 }
    for (let t = 5_000; t <= 20_000; t += 500) {
      expect(c.update(t, hitchy)).toEqual({ kind: 'none' })
    }
    expect(c.tier()).toBe('high')
  })
})