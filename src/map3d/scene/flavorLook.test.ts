import { describe, expect, it } from 'vitest'
import roomFlavor from '../../data/room-flavor.json'
import { reviewLook } from '../review/room'
import { flavorDraws, flavorLighting } from './flavorLook'
import flavorLookText from './flavorLook.ts?raw'
import { lightingFor } from './stage'

function baseReviewOpts(floor: number, flavor?: number[]) {
  return {
    seed: 42,
    floor,
    shape: 'hex-hall',
    size: 'medium',
    elevation: 1,
    lighting: 'dim-seam-light',
    terrain: [],
    ...(flavor !== undefined ? { flavor } : {}),
  }
}

describe('flavorDraws', () => {
  it('returns non-null draw kinds in index order and skips null entries across all floors', () => {
    expect(flavorDraws({ flavorFloor: 1, flavor: [5, 2, 1, 0, 3, 4] })).toEqual([
      { kind: 'wax-flowers', index: 0 },
      { kind: 'chalk-arrows', index: 2 },
      { kind: 'swallowed-placard', index: 4 },
    ])

    expect(flavorDraws({ flavorFloor: 2, flavor: [4, 0] })).toEqual([
      { kind: 'survey-beacon', index: 0 },
    ])

    expect(flavorDraws({ flavorFloor: 3, flavor: [5, 1, 2] })).toEqual([
      { kind: 'hanging-glass', index: 2 },
      { kind: 'static-sparks', index: 5 },
    ])

    expect(flavorDraws({ flavorFloor: 4, flavor: [0, 1, 2, 3, 4, 5] })).toEqual([
      { kind: 'folding-flowers', index: 1 },
      { kind: 'ceiling-grass', index: 4 },
      { kind: 'peeling-meadow', index: 5 },
    ])

    expect(flavorDraws({ flavorFloor: 1, flavor: [1, 3, 5] })).toEqual([])
    expect(flavorDraws({ flavorFloor: 4, flavor: [0, 2, 3] })).toEqual([])
    expect(flavorDraws({ flavorFloor: 4, flavor: [] })).toEqual([])
  })

  it('uses floor 4 flavor draws for a floor 5 room', () => {
    const look = reviewLook(baseReviewOpts(5, [4, 1]))
    expect(look.floor).toBe(5)
    expect(look.flavorFloor).toBe(4)
    expect(flavorDraws(look)).toEqual([
      { kind: 'folding-flowers', index: 1 },
      { kind: 'ceiling-grass', index: 4 },
    ])
  })

  it('never uses Math.random', () => {
    expect(flavorLookText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('flavorLighting', () => {
  it('returns golden-light only when floor 4 index 0 is rolled', () => {
    expect(flavorLighting({ flavorFloor: 4, flavor: [0, 2] })).toBe('golden-light')
    expect(flavorLighting({ flavorFloor: 4, flavor: [5, 0] })).toBe('golden-light')
    expect(flavorLighting({ flavorFloor: 4, flavor: [0] })).toBe('golden-light')

    expect(flavorLighting({ flavorFloor: 4, flavor: [1, 2] })).toBeNull()
    expect(flavorLighting({ flavorFloor: 4, flavor: [2, 3] })).toBeNull()
    expect(flavorLighting({ flavorFloor: 4, flavor: [4, 5] })).toBeNull()
    expect(flavorLighting({ flavorFloor: 4, flavor: [] })).toBeNull()

    for (const flavorFloor of [1, 2, 3]) {
      expect(flavorLighting({ flavorFloor, flavor: [0, 1, 2, 3, 4, 5] })).toBeNull()
    }
  })

  it('resolves a floor 4 review room with flavor [0, 2] to golden-light-from-below lighting', () => {
    const look = reviewLook({ ...baseReviewOpts(4, [0, 2]), lighting: 'bright-rune-light' })
    const effectiveId = flavorLighting(look) ?? look.lighting
    expect(effectiveId).toBe('golden-light')
    expect(lightingFor(effectiveId, look.floor)).toEqual(lightingFor('golden-light', 4))
  })
})

describe('reviewLook flavor option', () => {
  it('honours the flavor option in sorted order', () => {
    const look = reviewLook(baseReviewOpts(4, [4, 0]))
    expect(look.flavor).toEqual([0, 4])
    expect(look.flavorFloor).toBe(4)

    const empty = reviewLook(baseReviewOpts(2, []))
    expect(empty.flavor).toEqual([])
  })

  it('rejects out-of-range or non-integer flavor indexes', () => {
    const detailCount = roomFlavor.floors[0].details.length
    for (const badIndex of [-1, detailCount, detailCount + 3, 1.5, Number.NaN]) {
      expect(() => reviewLook(baseReviewOpts(1, [badIndex]))).toThrow()
    }
    expect(() => reviewLook(baseReviewOpts(4, [0, 6]))).toThrow()
    expect(() => reviewLook(baseReviewOpts(5, [-1]))).toThrow()
  })
})
