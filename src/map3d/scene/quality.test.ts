import { describe, expect, it } from 'vitest'
import {
  QUALITY_LEVELS,
  defaultQuality,
  isQualityLevel,
  qualityTier,
  type QualitySettings,
} from './quality'

describe('quality', () => {
  it('returns settings matching QualitySettings for every tier', () => {
    for (const level of QUALITY_LEVELS) {
      const s: QualitySettings = qualityTier(level)
      expect(typeof s.pixelRatio).toBe('number')
      expect(s.pixelRatio).toBeGreaterThan(0)
      expect(typeof s.antialias).toBe('boolean')
      expect(typeof s.shadows).toBe('boolean')
      expect(typeof s.shadowMapSize).toBe('number')
      expect(s.shadowMapSize).toBeGreaterThanOrEqual(256)
      expect(['gtao', 'baked']).toContain(s.ao)
      expect(typeof s.aoRadius).toBe('number')
      expect(s.aoRadius).toBeGreaterThanOrEqual(0)
      expect(typeof s.aoIntensity).toBe('number')
      expect(s.aoIntensity).toBeGreaterThanOrEqual(0)

      expect(typeof s.bloom.enabled).toBe('boolean')
      expect(typeof s.bloom.strength).toBe('number')
      expect(typeof s.bloom.radius).toBe('number')
      expect(typeof s.bloom.threshold).toBe('number')

      expect(typeof s.detail.surface).toBe('boolean')
      expect(typeof s.detail.chips).toBe('boolean')
      expect(typeof s.detail.grout).toBe('boolean')
      expect(typeof s.detail.gold).toBe('boolean')
      expect(Number.isInteger(s.detail.maxDrums)).toBe(true)
      expect(s.detail.maxDrums).toBeGreaterThanOrEqual(0)
      expect(s.detail.maxDrums).toBeLessThanOrEqual(8)
    }
  })

  it('uses gtao on high and baked AO on low', () => {
    expect(qualityTier('high').ao).toBe('gtao')
    expect(qualityTier('low').ao).toBe('baked')
  })

  it('validates quality levels with isQualityLevel', () => {
    for (const level of QUALITY_LEVELS) {
      expect(isQualityLevel(level)).toBe(true)
    }
    expect(isQualityLevel('ultra')).toBe(false)
    expect(isQualityLevel(3)).toBe(false)
    expect(isQualityLevel(null)).toBe(false)
    expect(isQualityLevel(undefined)).toBe(false)
    expect(isQualityLevel('')).toBe(false)
  })

  it('provides a valid default quality and ordered pixel ratios', () => {
    expect(isQualityLevel(defaultQuality())).toBe(true)
    expect(qualityTier('low').pixelRatio).toBeLessThanOrEqual(qualityTier('high').pixelRatio)
  })
})
