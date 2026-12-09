import { describe, expect, it } from 'vitest'
import { FrameSampler, summarizeIntervals } from './frameStats'
import { samplerConfig, type SamplerConfig } from './perfConfig'

const TEST_CFG: SamplerConfig = {
  windowSec: 3,
  maxFrameMs: 250,
  minFrames: 30,
}

describe('samplerConfig', () => {
  it('returns positive numbers from map-3d.json', () => {
    const cfg = samplerConfig()
    expect(cfg.windowSec).toBeGreaterThan(0)
    expect(cfg.maxFrameMs).toBeGreaterThan(0)
    expect(cfg.minFrames).toBeGreaterThan(0)
  })
})

describe('summarizeIntervals', () => {
  it('returns null for an empty list or zero total', () => {
    expect(summarizeIntervals([])).toBeNull()
    expect(summarizeIntervals([0])).toBeNull()
    expect(summarizeIntervals([0, 0])).toBeNull()
  })

  it('computes avgFps and 1% low fps for 99 x 10 ms + 1 x 100 ms frames', () => {
    const intervals = [...Array<number>(99).fill(10), 100]
    const stats = summarizeIntervals(intervals)
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(100)
    expect(stats!.spanSec).toBeCloseTo(1.09, 6)
    expect(stats!.avgFps).toBeCloseTo(100 / 1.09, 4)
    expect(stats!.low1Fps).toBeCloseTo(10, 6)
  })
})

describe('summarizeIntervals median', () => {
  it('keeps the median at the typical frame when a few long hitches drag the average down', () => {
    // 90 frames of 10 ms plus 10 hitches of 400 ms: average about 20.4 fps, median 100 fps.
    const intervals = [...Array(90).fill(10), ...Array(10).fill(400)]
    const s = summarizeIntervals(intervals)!
    expect(s.avgFps).toBeCloseTo(100 / 4.9, 3)
    expect(s.medianFps).toBeCloseTo(100, 6)
  })

  it('drops the median when most frames are slow', () => {
    const s = summarizeIntervals([...Array(70).fill(50), ...Array(30).fill(10)])!
    expect(s.medianFps).toBeCloseTo(20, 6)
  })
})

describe('FrameSampler', () => {
  it('reports about 60 avgFps and 60 low1Fps for steady 16.667 ms frames over 3 s', () => {
    const sampler = new FrameSampler(TEST_CFG)
    let t = 1000
    sampler.frame(t)
    for (let i = 0; i < 180; i++) {
      t += 16.667
      sampler.frame(t)
    }

    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(180)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
    expect(stats!.low1Fps).toBeCloseTo(60, 1)
    expect(stats!.spanSec).toBeCloseTo(3, 2)
  })

  it('does not let a 2 s idle gap between two bursts lower avgFps', () => {
    const sampler = new FrameSampler(TEST_CFG)
    let t = 0
    sampler.frame(t)
    for (let i = 0; i < 30; i++) {
      t += 16.667
      sampler.frame(t)
    }

    t += 2000
    sampler.frame(t, false)
    for (let i = 0; i < 30; i++) {
      t += 16.667
      sampler.frame(t)
    }

    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(60)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
    expect(stats!.low1Fps).toBeCloseTo(60, 1)
  })

  it('drops frames older than windowSec', () => {
    const sampler = new FrameSampler(TEST_CFG)
    let t = 0
    sampler.frame(t)
    for (let i = 0; i < 60; i++) {
      t += 50
      sampler.frame(t)
    }
    expect(sampler.stats()?.avgFps).toBeCloseTo(20, 1)

    for (let i = 0; i < 180; i++) {
      t += 16.667
      sampler.frame(t)
    }

    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(180)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
    expect(stats!.low1Fps).toBeCloseTo(60, 1)
  })

  it('returns null below minFrames and after reset()', () => {
    const sampler = new FrameSampler(TEST_CFG)
    let t = 0
    sampler.frame(t)
    expect(sampler.stats()).toBeNull()

    for (let i = 0; i < TEST_CFG.minFrames - 1; i++) {
      t += 16.667
      sampler.frame(t)
      expect(sampler.stats()).toBeNull()
    }

    t += 16.667
    sampler.frame(t)
    expect(sampler.stats()).not.toBeNull()

    sampler.reset()
    expect(sampler.stats()).toBeNull()

    // First frame after reset only establishes the baseline timestamp.
    sampler.frame(t + 10)
    expect(sampler.stats()).toBeNull()
  })

  it('ignores non-finite and non-positive intervals', () => {
    const sampler = new FrameSampler({ windowSec: 3, maxFrameMs: 250, minFrames: 2 })
    sampler.frame(Number.NaN)
    sampler.frame(100)
    sampler.frame(100)
    sampler.frame(90)
    sampler.frame(116.667)
    expect(sampler.stats()).toBeNull()

    sampler.frame(133.334)
    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(2)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
  })

  it('does not record non-consecutive frames, so a 2 s idle pause does not lower avgFps', () => {
    const sampler = new FrameSampler(TEST_CFG)
    let t = 0
    sampler.frame(t)
    for (let i = 0; i < 30; i++) {
      t += 16.667
      sampler.frame(t)
    }

    // A 2 s pause ended by a non-consecutive frame: timestamp refreshes, nothing is recorded.
    t += 2000
    sampler.frame(t, false)
    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(30)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
    expect(stats!.low1Fps).toBeCloseTo(60, 1)

    // The next consecutive frame measures only the short interval since the pause frame.
    t += 16.667
    sampler.frame(t)
    const stats2 = sampler.stats()
    expect(stats2).not.toBeNull()
    expect(stats2!.frames).toBe(31)
    expect(stats2!.avgFps).toBeGreaterThan(59)
    expect(stats2!.avgFps).toBeLessThan(61)
  })

  it('reports about 1 avgFps for steady 1000 ms consecutive frames at 1 fps past windowSec', () => {
    const sampler = new FrameSampler({ windowSec: 3, maxFrameMs: 2000, minFrames: 20 })
    let t = 0
    sampler.frame(t)
    for (let i = 0; i < 24; i++) {
      t += 1000
      sampler.frame(t)
    }

    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    // 24 intervals, all older than the 3 s window except the newest few, so the window keeps the newest minFrames (20).
    expect(stats!.frames).toBe(20)
    expect(stats!.avgFps).toBeCloseTo(1, 6)
    expect(stats!.low1Fps).toBeCloseTo(1, 6)
    expect(stats!.spanSec).toBeCloseTo(20, 6)
  })

  it('drops consecutive intervals above maxFrameMs as stalls', () => {
    const sampler = new FrameSampler({ windowSec: 30, maxFrameMs: 2000, minFrames: 2 })
    let t = 0
    sampler.frame(t)
    t += 5000
    sampler.frame(t)
    t += 16.667
    sampler.frame(t)
    t += 16.667
    sampler.frame(t)

    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    expect(stats!.frames).toBe(2)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
  })

  it('drops intervals older than windowSec once more than minFrames newer ones exist', () => {
    const sampler = new FrameSampler({ windowSec: 1, maxFrameMs: 250, minFrames: 2 })
    let t = 0
    sampler.frame(t)
    for (let i = 0; i < 5; i++) {
      t += 200
      sampler.frame(t)
    }
    expect(sampler.stats()!.frames).toBe(5)

    for (let i = 0; i < 70; i++) {
      t += 16.667
      sampler.frame(t)
    }

    // The slow early frames are outside the 1 s window with more than minFrames newer
    // frames on record, so they are pruned even though the window would otherwise stretch.
    const stats = sampler.stats()
    expect(stats).not.toBeNull()
    // 70 fast frames span about 1.17 s, so the 200 ms frames and the oldest fast ones fall outside the 1 s window.
    expect(stats!.frames).toBeLessThanOrEqual(61)
    expect(stats!.frames).toBeGreaterThanOrEqual(59)
    expect(stats!.avgFps).toBeCloseTo(60, 1)
    expect(stats!.low1Fps).toBeCloseTo(60, 1)
  })
})