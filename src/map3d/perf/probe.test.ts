// Tests for the pure first-visit quality probe logic in probe.ts.
import { describe, expect, it } from 'vitest'
import type { DowngradeConfig, ProbeConfig } from './perfConfig'
import { capFromHints, lowerTier, minTier, pickStartTier } from './probe'

const PROBE: ProbeConfig = {
  warmupMs: 2500,
  settleMs: 600,
  phoneMaxShortSidePx: 600,
  phoneCap: 'medium',
  lowMemoryGb: 4,
  lowMemoryCap: 'low',
}

const DOWN: DowngradeConfig = {
  belowFps: { high: 50, medium: 30, low: 30 },
  sustainSec: 4,
  cooldownSec: 5,
}

describe('lowerTier', () => {
  it('steps high down to medium and medium down to low', () => {
    expect(lowerTier('high')).toBe('medium')
    expect(lowerTier('medium')).toBe('low')
  })

  it('keeps low at low', () => {
    expect(lowerTier('low')).toBe('low')
  })
})

describe('minTier', () => {
  it('returns the lower of two different tiers', () => {
    expect(minTier('high', 'medium')).toBe('medium')
    expect(minTier('medium', 'high')).toBe('medium')
    expect(minTier('high', 'low')).toBe('low')
    expect(minTier('low', 'high')).toBe('low')
  })

  it('returns the same tier when both are equal', () => {
    expect(minTier('medium', 'medium')).toBe('medium')
  })
})

describe('capFromHints', () => {
  it('returns high for a desktop screen with no memory hint', () => {
    expect(capFromHints({ screenW: 1920, screenH: 1080, deviceMemoryGb: null }, PROBE)).toBe('high')
  })

  it('caps phone-sized screens at phoneCap', () => {
    expect(capFromHints({ screenW: 390, screenH: 844, deviceMemoryGb: null }, PROBE)).toBe('medium')
  })

  it('caps a desktop reporting 4 GB memory at lowMemoryCap', () => {
    expect(capFromHints({ screenW: 1920, screenH: 1080, deviceMemoryGb: 4 }, PROBE)).toBe('low')
  })

  it('returns the lowest cap when a phone also reports low memory', () => {
    expect(capFromHints({ screenW: 390, screenH: 844, deviceMemoryGb: 2 }, PROBE)).toBe('low')
  })

  it('ignores a 0x0 screen and returns high with no memory hint', () => {
    expect(capFromHints({ screenW: 0, screenH: 0, deviceMemoryGb: null }, PROBE)).toBe('high')
  })

  it('ignores a null device memory hint', () => {
    expect(capFromHints({ screenW: 1920, screenH: 1080, deviceMemoryGb: null }, PROBE)).toBe('high')
  })

  it('uses probeConfig() from map-3d.json by default', () => {
    expect(capFromHints({ screenW: 390, screenH: 844, deviceMemoryGb: null })).toBe('medium')
  })
})

describe('pickStartTier', () => {
  it('keeps the tried tier when fps is at or above the threshold', () => {
    expect(pickStartTier({ tried: 'high', avgFps: 58 }, DOWN)).toBe('high')
    expect(pickStartTier({ tried: 'high', avgFps: 50 }, DOWN)).toBe('high')
  })

  it('drops one tier when fps is below the threshold', () => {
    expect(pickStartTier({ tried: 'high', avgFps: 45 }, DOWN)).toBe('medium')
    expect(pickStartTier({ tried: 'medium', avgFps: 29 }, DOWN)).toBe('low')
  })

  it('keeps low at low when fps is below the threshold', () => {
    expect(pickStartTier({ tried: 'low', avgFps: 10 }, DOWN)).toBe('low')
  })

  it('returns the tried tier when there is no measurement', () => {
    expect(pickStartTier({ tried: 'high', avgFps: null }, DOWN)).toBe('high')
    expect(pickStartTier({ tried: 'low', avgFps: null }, DOWN)).toBe('low')
  })

  it('uses downgradeConfig() from map-3d.json by default', () => {
    expect(pickStartTier({ tried: 'high', avgFps: 45 })).toBe('medium')
  })
})
