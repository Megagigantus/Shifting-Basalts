import { describe, expect, it } from 'vitest'
import { FrameSampler, summarizeIntervals } from './frameStats'
import { samplerConfig, type SamplerConfig } from './perfConfig'

const TEST_CFG: SamplerConfig = {
  windowSec: 3,
  gapResetMs: 250,
  minFrames: 30,
}

describe('samplerConfig', () => {
  it('returns positive numbers from map-3d.json', () => {
    const cfg = samplerConfig()
    expect(cfg.windowSec).toBeGreaterThan(0)
    expect(cfg.gapResetMs).toBeGreaterThan(0)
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
    sampler.frame(t)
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
    const sampler = new FrameSampler({ windowSec: 3, gapResetMs: 250, minFrames: 2 })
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
})
