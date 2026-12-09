import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import roomLayouts from '../../data/room-layouts.json'
import { makePlan } from '../plan/layout'
import { shotById, shotLook } from '../review/shots'
import { flickerMultiplier, lightingFor, stairFillLayout } from './stage'

describe('lightingFor', () => {
  it('returns the default lighting for an unknown id', () => {
    const def = map3dData.lighting.default
    expect(lightingFor('unknown-lighting-id')).toEqual(def)
    expect(lightingFor('toString')).toEqual(def)
  })

  it('gives each lighting roll the look the art bible describes', () => {
    const def = lightingFor('unknown')
    expect(def.keyColor).toEqual([1, 0.89, 0.753])
    expect(def.keyIntensity).toBe(2.2)
    expect(def.keyPosition).toEqual([-5, 18, -3.5])
    expect(def.hemiSky).toEqual([0.588, 0.635, 0.706])
    expect(def.hemiGround).toEqual([0.12, 0.14, 0.2])
    expect(def.hemiIntensity).toBe(0.9)
    expect(def.rimColor).toEqual([0.498, 0.576, 0.722])
    expect(def.rimIntensity).toBe(0.35)
    expect(def.seam).toBe(1)
    expect(def.exposure).toBe(0.88)
    expect(def.flicker).toBeUndefined()

    // Dim seam-light: key light low, the gold veins become the main light.
    const dim = lightingFor('dim-seam-light')
    expect(dim.keyIntensity).toBeLessThan(def.keyIntensity)
    expect(dim.seam).toBeGreaterThan(def.seam)
    expect(dim.hemiGround).toEqual(def.hemiGround)

    // Bright rune-light: the clearest rooms to read.
    const bright = lightingFor('bright-rune-light')
    expect(bright.keyIntensity).toBeGreaterThanOrEqual(def.keyIntensity)
    expect(bright.hemiIntensity).toBeGreaterThan(def.hemiIntensity)

    // Golden light from below: the light source flips, so the key from above is the weakest of all.
    const golden = lightingFor('golden-light')
    expect(golden.keyIntensity).toBeLessThan(dim.keyIntensity)
    expect(golden.hemiGround).not.toEqual(def.hemiGround)
    expect(golden.seam).toBeGreaterThan(def.seam)

    const darkness = lightingFor('magical-darkness')
    expect(darkness.keyIntensity).toBeLessThan(def.keyIntensity)

    const flickering = lightingFor('flickering')
    expect(flickering.keyIntensity).toBe(def.keyIntensity)
    expect(flickering.hemiIntensity).toBe(def.hemiIntensity)
    expect(flickering.seam).toBe(def.seam)
    // Flickering alternates dim and dark: dark rounds are darker, but never pitch black.
    expect(flickering.flicker!.dark).toBeLessThan(flickering.flicker!.dim)
    expect(flickering.flicker!.dark).toBeGreaterThan(0)
    expect(flickering.flicker!.swellSeconds).toBeGreaterThan(0)
  })

  it('has an entry or clean fallback for every lighting id in room-layouts.json', () => {
    const layoutIds = [
      ...roomLayouts.lighting.map((l) => l.id),
      roomLayouts.floor4GoldenLight.id,
    ]
    const rooms = map3dData.lighting.rooms as Record<string, unknown>

    for (const id of layoutIds) {
      expect(Object.hasOwn(rooms, id)).toBe(true)
      const cfg = lightingFor(id)
      expect(cfg.keyIntensity).toBeGreaterThanOrEqual(0)
      expect(cfg.hemiIntensity).toBeGreaterThanOrEqual(0)
      expect(cfg.rimIntensity).toBeGreaterThanOrEqual(0)
      expect(cfg.seam).toBeGreaterThanOrEqual(0)
      expect(cfg.exposure).toBeGreaterThanOrEqual(0)
      expect(cfg.keyPosition).toHaveLength(3)
    }
  })

  it('resolves uplight defaults and golden-light override for every lighting preset', () => {
    const def = lightingFor('unknown')
    expect(def.uplight).toBe(0)

    const golden = lightingFor('golden-light')
    expect(golden.uplight).toBeGreaterThan(0)
    expect(golden.uplightColor).toHaveLength(3)
    expect(golden.uplightHeight).toBe(def.uplightHeight)

    const allIds = [
      'unknown',
      ...Object.keys(map3dData.lighting.rooms),
      ...roomLayouts.lighting.map((l) => l.id),
      roomLayouts.floor4GoldenLight.id,
    ]
    for (const id of allIds) {
      const cfg = lightingFor(id)
      expect(typeof cfg.uplight).toBe('number')
      expect(cfg.uplight).toBeGreaterThanOrEqual(0)
      expect(cfg.uplightColor).toHaveLength(3)
      expect(cfg.uplightHeight).toBeGreaterThan(0)
    }
  })

  it('gives every lighting preset valid shaft values, none for golden light, fainter for dim than bright', () => {
    // Golden light comes from below, so it never gets shafts from above.
    expect(lightingFor('golden-light').shaftCount).toBe(0)
    // Dim rooms get fainter shafts than bright rooms.
    expect(lightingFor('dim-seam-light').shaftStrength).toBeLessThan(lightingFor('bright-rune-light').shaftStrength)

    const allIds = [
      'unknown',
      ...Object.keys(map3dData.lighting.rooms),
      ...roomLayouts.lighting.map((l) => l.id),
      roomLayouts.floor4GoldenLight.id,
    ]
    for (const id of allIds) {
      const cfg = lightingFor(id)
      expect(typeof cfg.shaftCount).toBe('number')
      expect(Number.isInteger(cfg.shaftCount)).toBe(true)
      expect(cfg.shaftCount).toBeGreaterThanOrEqual(0)
      expect(typeof cfg.shaftStrength).toBe('number')
      expect(cfg.shaftStrength).toBeGreaterThanOrEqual(0)
    }
  })

  it('applies floor tone overrides without clobbering the room lighting roll', () => {
    const dimNoFloor = lightingFor('dim-seam-light')
    const dimFloor3 = lightingFor('dim-seam-light', 3)
    expect(dimFloor3.rimColor).not.toEqual(dimNoFloor.rimColor)
    expect(dimFloor3.keyIntensity).toBe(dimNoFloor.keyIntensity)
  })

  it('lets a room lighting override beat a floor override', () => {
    expect(lightingFor('golden-light', 4).hemiGround).toEqual(
      map3dData.lighting.rooms['golden-light'].hemiGround,
    )
  })

  it('skips the floor layer for missing or unknown floors', () => {
    const allIds = ['unknown', ...Object.keys(map3dData.lighting.rooms)]
    for (const id of allIds) {
      const base = lightingFor(id)
      expect(lightingFor(id, 99)).toEqual(base)
      expect(lightingFor(id, null)).toEqual(base)
      expect(lightingFor(id, undefined)).toEqual(base)
    }
  })

  it('never merges _note from lighting.floors into the resolved config', () => {
    for (const id of ['unknown', ...Object.keys(map3dData.lighting.rooms)]) {
      for (const floor of [1, 2, 3, 4, 5, 99, null]) {
        const cfg = lightingFor(id, floor) as unknown as Record<string, unknown>
        expect(Object.hasOwn(cfg, '_note')).toBe(false)
      }
    }
  })

  it('preserves uplight and shaftCount across all floors for every lighting id', () => {
    const allIds = [
      'unknown',
      ...Object.keys(map3dData.lighting.rooms),
      ...roomLayouts.lighting.map((l) => l.id),
      roomLayouts.floor4GoldenLight.id,
    ]
    for (const id of allIds) {
      const base = lightingFor(id)
      for (const floor of [1, 2, 3, 4, 5]) {
        const cfg = lightingFor(id, floor)
        expect(cfg.uplight).toBe(base.uplight)
        expect(cfg.shaftCount).toBe(base.shaftCount)
      }
    }
  })

  it('resolves stairFill, stairFillColor, and stairFillElevation from data for every lighting roll', () => {
    const rooms = map3dData.lighting.rooms as Record<string, { stairFill?: number }>
    const def = map3dData.lighting.default
    const allIds = [
      'unknown',
      ...Object.keys(rooms),
      ...roomLayouts.lighting.map((l) => l.id),
      roomLayouts.floor4GoldenLight.id,
    ]
    for (const id of allIds) {
      const cfg = lightingFor(id)
      const expectedFill = rooms[id]?.stairFill ?? def.stairFill
      expect(Number.isFinite(cfg.stairFill)).toBe(true)
      expect(cfg.stairFill).toBeGreaterThanOrEqual(0)
      expect(cfg.stairFill).toBe(expectedFill)
      expect(cfg.stairFillColor).toEqual(def.stairFillColor)
      expect(cfg.stairFillElevation).toBe(def.stairFillElevation)
    }
  })
})

describe('topShadowIntensity', () => {
  it('softens the key light shadows from the top camera only, by a default every lighting roll shares', () => {
    const def = map3dData.lighting.default as { topShadowIntensity: number }
    expect(def.topShadowIntensity).toBeGreaterThan(0)
    expect(def.topShadowIntensity).toBeLessThan(1)
    const rooms = map3dData.lighting.rooms as Record<string, { topShadowIntensity?: number }>
    for (const id of ['unknown', ...Object.keys(rooms)]) {
      const cfg = lightingFor(id)
      expect(cfg.topShadowIntensity).toBe(rooms[id]?.topShadowIntensity ?? def.topShadowIntensity)
    }
  })
})

describe('flickerMultiplier', () => {
  it('alternates dim on odd rounds and dark on even rounds for flickering, with null as round 1', () => {
    const flickering = lightingFor('flickering')
    const { dim, dark } = flickering.flicker!

    expect(flickerMultiplier(flickering, 1)).toBe(dim)
    expect(flickerMultiplier(flickering, 2)).toBe(dark)
    expect(flickerMultiplier(flickering, 3)).toBe(dim)
    expect(flickerMultiplier(flickering, 4)).toBe(dark)
    expect(flickerMultiplier(flickering, null)).toBe(dim)
    expect(flickerMultiplier(flickering)).toBe(dim)
  })

  it('returns 1 for any round on non-flicker lighting presets', () => {
    for (const id of ['dim-seam-light', 'bright-rune-light', 'golden-light', 'magical-darkness', 'unknown']) {
      const cfg = lightingFor(id)
      for (const round of [null, 1, 2, 3, 4]) {
        expect(flickerMultiplier(cfg, round)).toBe(1)
      }
    }
  })
})

describe('stairFillLayout', () => {
  it('returns null for a room plan without stairs', () => {
    const r1Plan = makePlan(shotLook(shotById('r1')!))
    expect(stairFillLayout(r1Plan)).toBeNull()
  })

  it('returns a target centre and unit downhill direction for the R3 stair plan', () => {
    const r3Plan = makePlan(shotLook(shotById('r3')!))
    const layout = stairFillLayout(r3Plan)
    expect(layout).not.toBeNull()
    expect(layout!.target).toHaveLength(3)
    for (const v of layout!.target) {
      expect(Number.isFinite(v)).toBe(true)
    }
    const len = Math.hypot(layout!.from[0], layout!.from[1])
    expect(len).toBeCloseTo(1, 5)
  })
})
