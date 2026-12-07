import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { REVIEW_SHOTS } from '../review/shots'
import { LightShafts, SHAFTS, shaftLayout } from './shafts'
import shaftsText from './shafts.ts?raw'

const WALKABLE_KINDS = new Set(['floor', 'entry', 'door'])

describe('shaftLayout', () => {
  it('is deterministic for the same plan, seed, and count across all review rooms', () => {
    for (const shot of REVIEW_SHOTS) {
      const look = reviewLook(shot.room)
      const plan = makePlan(look)
      const a = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      const b = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      expect(a).toEqual(b)
    }
  })

  it('returns at most min(count, maxShafts) shafts and [] for count 0', () => {
    for (const shot of REVIEW_SHOTS) {
      const look = reviewLook(shot.room)
      const plan = makePlan(look)
      expect(shaftLayout(plan, look.seed, 0)).toEqual([])
      for (const count of [1, 2, SHAFTS.maxShafts, SHAFTS.maxShafts + 5]) {
        const result = shaftLayout(plan, look.seed, count)
        expect(result.length).toBeLessThanOrEqual(Math.min(count, SHAFTS.maxShafts))
      }
    }
  })

  it('places every shaft on a walkable square at that square height, spaced by minSpacing, with radius in range', () => {
    const [rMin, rMax] = map3dData.shafts.radius
    const minSpacing = map3dData.shafts.minSpacing

    for (const shot of REVIEW_SHOTS) {
      const look = reviewLook(shot.room)
      const plan = makePlan(look)
      const shafts = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      expect(shafts.length).toBeGreaterThan(0)

      const half = plan.n / 2
      const gridCoords: { gx: number; gy: number }[] = []

      for (const s of shafts) {
        const gx = Math.round(s.x + half - 0.5)
        const gy = Math.round(s.z + half - 0.5)
        expect(s.x).toBeCloseTo(gx - half + 0.5, 6)
        expect(s.z).toBeCloseTo(gy - half + 0.5, 6)
        expect(gx).toBeGreaterThanOrEqual(0)
        expect(gx).toBeLessThan(plan.n)
        expect(gy).toBeGreaterThanOrEqual(0)
        expect(gy).toBeLessThan(plan.n)

        const sq = plan.sq[gy * plan.n + gx]
        expect(WALKABLE_KINDS.has(sq.kind)).toBe(true)
        expect(s.floor).toBe(sq.h)
        expect(s.radius).toBeGreaterThanOrEqual(rMin)
        expect(s.radius).toBeLessThanOrEqual(rMax)

        for (const prev of gridCoords) {
          const chebyshev = Math.max(Math.abs(gx - prev.gx), Math.abs(gy - prev.gy))
          expect(chebyshev).toBeGreaterThanOrEqual(minSpacing)
        }
        gridCoords.push({ gx, gy })
      }
    }
  })

  it('never uses Math.random', () => {
    expect(shaftsText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('LightShafts', () => {
  it('builds beam, floor pool, and dust skipped by the G-buffer, updates strength, and disposes cleanly', () => {
    const shot = REVIEW_SHOTS[0]
    const look = reviewLook(shot.room)
    const plan = makePlan(look)
    const layout = shaftLayout(plan, look.seed, 2)
    expect(layout.length).toBeGreaterThan(0)

    const keyPos = map3dData.lighting.default.keyPosition
    const keyDir = new THREE.Vector3(keyPos[0], keyPos[1], keyPos[2]).normalize()
    const uTime = { value: 0 }
    const shafts = new LightShafts(layout, keyDir, SHAFTS, uTime, look.seed)

    // Each shaft adds a beam mesh, a floor pool mesh, and a dust Points object.
    expect(shafts.group.children).toHaveLength(layout.length * 3)
    for (const child of shafts.group.children) {
      expect(child.userData.noGBuffer).toBe(true)
      expect(child.renderOrder).toBeGreaterThan(0)
    }

    shafts.setStrength(0.42)
    const beam = shafts.group.children[0] as THREE.Mesh
    const beamMat = beam.material as THREE.ShaderMaterial
    expect(beamMat.uniforms.uStrength.value).toBeCloseTo(0.42, 6)
    expect(beamMat.blending).toBe(THREE.AdditiveBlending)
    expect(beamMat.depthWrite).toBe(false)
    expect(beamMat.fog).toBe(false)

    const dust = shafts.group.children[2] as THREE.Points
    expect(dust).toBeInstanceOf(THREE.Points)
    const dustMat = dust.material as THREE.ShaderMaterial
    expect(dustMat.uniforms.uTime).toBe(uTime)
    expect(dustMat.uniforms.uStrength.value).toBeCloseTo(0.42, 6)

    shafts.dispose()
    expect(shafts.group.children).toHaveLength(0)
  })
})
