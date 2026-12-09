import { afterEach, describe, expect, it } from 'vitest'
import {
  ROOM_SIZES,
  SOUND_DESIGN,
  clampVariantCount,
  cueSeed,
  isPhoneDevice,
  pickVariant,
  placementFor,
  roomSizeOf,
  seededRandom,
  variantCount,
} from './soundDesign'

describe('roomSizeOf', () => {
  it('returns arena for boss views regardless of size', () => {
    expect(roomSizeOf({ kind: 'boss' })).toBe('arena')
    expect(roomSizeOf({ kind: 'boss', size: 'small' })).toBe('arena')
  })

  it('returns small, medium, and large when given directly', () => {
    expect(roomSizeOf({ kind: 'room', size: 'small' })).toBe('small')
    expect(roomSizeOf({ kind: 'room', size: 'medium' })).toBe('medium')
    expect(roomSizeOf({ kind: 'room', size: 'large' })).toBe('large')
  })

  it('falls back to defaultRoom for unknown sizes and nullish views', () => {
    expect(ROOM_SIZES).toEqual(['small', 'medium', 'large', 'arena'])
    expect(roomSizeOf({ size: 'huge' })).toBe(SOUND_DESIGN.defaultRoom)
    expect(roomSizeOf({ size: 'arena' })).toBe(SOUND_DESIGN.defaultRoom)
    expect(roomSizeOf({})).toBe(SOUND_DESIGN.defaultRoom)
    expect(roomSizeOf(null)).toBe(SOUND_DESIGN.defaultRoom)
    expect(roomSizeOf(undefined)).toBe(SOUND_DESIGN.defaultRoom)
  })
})

describe('variantCount and clampVariantCount', () => {
  const addedKeys: string[] = []

  afterEach(() => {
    for (const key of addedKeys.splice(0)) {
      delete SOUND_DESIGN.variants[key]
    }
  })

  it('defaults unlisted keys to 1 and reads listed counts', () => {
    expect(variantCount('unlistedCue')).toBe(1)

    addedKeys.push('testListed', 'testTooLow', 'testTooHigh', 'testFrac')
    SOUND_DESIGN.variants.testListed = 4
    SOUND_DESIGN.variants.testTooLow = 0
    SOUND_DESIGN.variants.testTooHigh = 15
    SOUND_DESIGN.variants.testFrac = 3.7

    expect(variantCount('testListed')).toBe(4)
    expect(variantCount('testTooLow')).toBe(1)
    expect(variantCount('testTooHigh')).toBe(8)
    expect(variantCount('testFrac')).toBe(3)
  })

  it('clamps raw values to integers in 1..8', () => {
    expect(clampVariantCount(undefined)).toBe(1)
    expect(clampVariantCount(Number.NaN)).toBe(1)
    expect(clampVariantCount(-3)).toBe(1)
    expect(clampVariantCount(0)).toBe(1)
    expect(clampVariantCount(1)).toBe(1)
    expect(clampVariantCount(5)).toBe(5)
    expect(clampVariantCount(5.9)).toBe(5)
    expect(clampVariantCount(8)).toBe(8)
    expect(clampVariantCount(20)).toBe(8)
  })
})

describe('pickVariant', () => {
  const addedKeys: string[] = []

  afterEach(() => {
    for (const key of addedKeys.splice(0)) {
      delete SOUND_DESIGN.variants[key]
    }
  })

  it('returns 0 when count is 1', () => {
    expect(pickVariant('singleVariantCue', undefined)).toBe(0)
    expect(pickVariant('singleVariantCue', 0)).toBe(0)
  })

  it('never repeats last over 200 draws when count is 3', () => {
    addedKeys.push('triCue')
    SOUND_DESIGN.variants.triCue = 3

    const rng = seededRandom(42)
    let last: number | undefined
    const seen = new Set<number>()
    for (let i = 0; i < 200; i++) {
      const next = pickVariant('triCue', last, rng)
      expect(next).toBeGreaterThanOrEqual(0)
      expect(next).toBeLessThan(3)
      if (last !== undefined) {
        expect(next).not.toBe(last)
      }
      seen.add(next)
      last = next
    }
    expect(seen).toEqual(new Set([0, 1, 2]))
  })
})

describe('seededRandom and cueSeed', () => {
  it('produces identical sequences for the same seed and distinct sequences for different seeds', () => {
    const a1 = seededRandom(12345)
    const a2 = seededRandom(12345)
    const b = seededRandom(12346)

    const seqA1 = Array.from({ length: 10 }, () => a1())
    const seqA2 = Array.from({ length: 10 }, () => a2())
    const seqB = Array.from({ length: 10 }, () => b())

    expect(seqA1).toEqual(seqA2)
    expect(seqA1).not.toEqual(seqB)
    for (const v of seqA1) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })

  it('produces stable 32-bit seeds that differ across variants and keys', () => {
    const s0 = cueSeed('shift', 0)
    const s1 = cueSeed('shift', 1)
    const s2 = cueSeed('shift', 2)
    const otherKey = cueSeed('trap', 0)

    expect(cueSeed('shift', 0)).toBe(s0)
    expect(Number.isInteger(s0)).toBe(true)
    expect(s0).toBeGreaterThanOrEqual(0)
    expect(s0).not.toBe(s1)
    expect(s1).not.toBe(s2)
    expect(s0).not.toBe(s2)
    expect(s0).not.toBe(otherKey)
  })
})

describe('placementFor', () => {
  it('returns pan near 0 and gainDb 0 at the board centre', () => {
    const centre = placementFor(2, 2, 5)
    expect(centre.pan).toBeCloseTo(0, 6)
    expect(centre.gainDb).toBe(0)
  })

  it('pans negative on the left edge and positive on the right edge', () => {
    const left = placementFor(0, 4, 9)
    const right = placementFor(8, 4, 9)
    expect(left.pan).toBeLessThan(0)
    expect(right.pan).toBeGreaterThan(0)
    expect(left.pan).toBeCloseTo(-right.pan, 6)
  })

  it('attenuates corners by about -falloffDb', () => {
    const corner = placementFor(0, 0, 20)
    expect(corner.gainDb).toBeCloseTo(-SOUND_DESIGN.placement.falloffDb, 0)
    expect(corner.gainDb).toBeGreaterThanOrEqual(-SOUND_DESIGN.placement.falloffDb)
    expect(corner.gainDb).toBeLessThan(0)
  })

  it('returns zeros for invalid inputs', () => {
    expect(placementFor(0, 0, 0)).toEqual({ pan: 0, gainDb: 0 })
    expect(placementFor(0, 0, -4)).toEqual({ pan: 0, gainDb: 0 })
    expect(placementFor(Number.NaN, 2, 8)).toEqual({ pan: 0, gainDb: 0 })
    expect(placementFor(2, Number.NaN, 8)).toEqual({ pan: 0, gainDb: 0 })
    expect(placementFor(2, 2, Number.NaN)).toEqual({ pan: 0, gainDb: 0 })
  })
})

describe('isPhoneDevice', () => {
  const fakeMatchMedia = (coarse: boolean) =>
    (query: string) => ({ matches: query === '(pointer: coarse)' && coarse }) as MediaQueryList

  it('returns true for coarse pointer and shorter screen side under 820 px', () => {
    const win = {
      matchMedia: fakeMatchMedia(true),
      screen: { width: 390, height: 844 } as Screen,
    }
    expect(isPhoneDevice(win)).toBe(true)

    const landscape = {
      matchMedia: fakeMatchMedia(true),
      screen: { width: 844, height: 390 } as Screen,
    }
    expect(isPhoneDevice(landscape)).toBe(true)
  })

  it('returns false for fine pointers, large coarse screens, and missing matchMedia', () => {
    expect(
      isPhoneDevice({
        matchMedia: fakeMatchMedia(false),
        screen: { width: 390, height: 844 } as Screen,
      }),
    ).toBe(false)

    expect(
      isPhoneDevice({
        matchMedia: fakeMatchMedia(true),
        screen: { width: 1024, height: 1366 } as Screen,
      }),
    ).toBe(false)

    expect(
      isPhoneDevice({
        screen: { width: 390, height: 844 } as Screen,
      } as unknown as Pick<Window, 'matchMedia' | 'screen'>),
    ).toBe(false)

    expect(isPhoneDevice(undefined)).toBe(false)
  })
})
