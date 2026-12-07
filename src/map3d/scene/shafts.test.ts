import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan, type Plan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { REVIEW_SHOTS } from '../review/shots'
import { LightShafts, SHAFTS, shaftLayout } from './shafts'
import shaftsText from './shafts.ts?raw'

const WALKABLE_KINDS = new Set(['floor', 'entry', 'door'])
const OBSTACLE_KINDS = new Set(['wall', 'block', 'void', 'drop'])

function minObstacleChebyshev(plan: Plan, gx: number, gy: number): number {
  let minDist = Infinity
  for (let y = 0; y < plan.n; y++) {
    for (let x = 0; x < plan.n; x++) {
      if (OBSTACLE_KINDS.has(plan.sq[y * plan.n + x].kind)) {
        minDist = Math.min(minDist, Math.max(Math.abs(gx - x), Math.abs(gy - y)))
      }
    }
  }
  return minDist
}

function makeTestPlan(
  n: number,
  cellAt: (x: number, y: number) => { kind: Plan['sq'][number]['kind']; h: number },
): Plan {
  const sq: Plan['sq'] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const { kind, h } = cellAt(x, y)
      sq.push({ kind, h, top: kind === 'wall' || kind === 'block' ? 5 : 0, arch: false })
    }
  }
  return {
    n,
    sq,
    doors: [],
    entry: [],
    entrySide: 'south',
    routes: {},
    unreachable: [],
    carved: 0,
    hanging: [],
  }
}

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

  it('keeps chosen squares at least wallClearance from obstacles in R3, R5, and tiered stairs, falling back when too few qualify', () => {
    const r3 = reviewLook({
      seed: 303,
      floor: 2,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const r5 = reviewLook({
      seed: 505,
      floor: 1,
      shape: 'hex-hall',
      size: 'large',
      elevation: 1,
      lighting: 'magical-darkness',
      terrain: ['shrine-to-thils'],
    })

    for (const look of [r3, r5]) {
      const plan = makePlan(look)
      const shaftsA = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      const shaftsB = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      expect(shaftsA).toEqual(shaftsB)
      expect(shaftsA.length).toBeGreaterThan(0)

      const half = plan.n / 2
      for (const s of shaftsA) {
        const gx = Math.round(s.x + half - 0.5)
        const gy = Math.round(s.z + half - 0.5)
        expect(minObstacleChebyshev(plan, gx, gy)).toBeGreaterThanOrEqual(SHAFTS.wallClearance)
      }
    }

    // Stair tiers with sharp height drops (> 1.05) still qualify when walkable and clear of walls.
    const stairPlan = makeTestPlan(8, (x, y) => {
      if (x === 0 || y === 0 || x === 7 || y === 7) return { kind: 'wall', h: 0 }
      return { kind: 'floor', h: y * 2 }
    })
    const stairShafts = shaftLayout(stairPlan, 17, 2)
    expect(stairShafts.length).toBeGreaterThan(0)
    for (const s of stairShafts) {
      const gx = Math.round(s.x + stairPlan.n / 2 - 0.5)
      const gy = Math.round(s.z + stairPlan.n / 2 - 0.5)
      expect(minObstacleChebyshev(stairPlan, gx, gy)).toBeGreaterThanOrEqual(SHAFTS.wallClearance)
    }

    // Narrow 4x4 walled room has zero squares meeting wallClearance >= 2, so it falls back to walkable squares.
    const narrowPlan = makeTestPlan(4, (x, y) => {
      if (x === 0 || y === 0 || x === 3 || y === 3) return { kind: 'wall', h: 0 }
      return { kind: 'floor', h: 0 }
    })
    const narrowShafts = shaftLayout(narrowPlan, 99, 1)
    expect(narrowShafts).toHaveLength(1)
  })

  it('biases the first shaft onto the upper half of the stair in tiered-stair rooms and leaves non-stair rooms unchanged', () => {
    const stairLook = reviewLook({
      seed: 303,
      floor: 2,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const stairPlan = makePlan(stairLook)
    const shafts = shaftLayout(stairPlan, stairLook.seed, 1)
    expect(shafts).toHaveLength(1)

    const half = stairPlan.n / 2
    const gx = Math.round(shafts[0].x + half - 0.5)
    const gy = Math.round(shafts[0].z + half - 0.5)
    const sq = stairPlan.sq[gy * stairPlan.n + gx]
    expect(sq.stair).toBe(true)

    let maxRise = -Infinity
    for (let y = 0; y < stairPlan.n; y++) {
      for (let x = 0; x < stairPlan.n; x++) {
        if (!stairPlan.sq[y * stairPlan.n + x].stair) continue
        const r = stairPlan.stairRise!(x - half + 0.5, y - half + 0.5)
        if (r !== null) maxRise = Math.max(maxRise, r)
      }
    }
    const chosenRise = stairPlan.stairRise!(shafts[0].x, shafts[0].z)!
    expect(chosenRise).toBeGreaterThanOrEqual(maxRise * 0.5)

    // Non-stair room output must match stairBias: false identically.
    const nonStairLook = reviewLook({
      seed: 101,
      floor: 1,
      shape: 'column-forest',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const nonStairPlan = makePlan(nonStairLook)
    expect(nonStairPlan.stairRise).toBeUndefined()
    expect(shaftLayout(nonStairPlan, nonStairLook.seed, SHAFTS.maxShafts)).toEqual(
      shaftLayout(nonStairPlan, nonStairLook.seed, SHAFTS.maxShafts, { ...SHAFTS, stairBias: false }),
    )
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

  it('tilts beam and dust axes by tiltDeg toward keyDir horizontal direction while keeping foot on the chosen square', () => {
    const layout = [{ x: -1.5, z: 2.5, floor: 2, radius: 0.5 }]
    const keyDir = new THREE.Vector3(-5, 18, -3.5).normalize()
    const shafts = new LightShafts(layout, keyDir, SHAFTS, { value: 0 }, 42)

    const beam = shafts.group.children[0] as THREE.Mesh
    const dust = shafts.group.children[2] as THREE.Points
    const up = new THREE.Vector3(0, 1, 0)
    const beamAxis = up.clone().applyQuaternion(beam.quaternion).normalize()
    const dustAxis = up.clone().applyQuaternion(dust.quaternion).normalize()

    expect(THREE.MathUtils.radToDeg(beamAxis.angleTo(up))).toBeCloseTo(SHAFTS.tiltDeg, 4)
    expect(dustAxis.distanceTo(beamAxis)).toBeLessThan(1e-6)

    const expectedHoriz = new THREE.Vector3(keyDir.x, 0, keyDir.z).normalize()
    const actualHoriz = new THREE.Vector3(beamAxis.x, 0, beamAxis.z).normalize()
    expect(actualHoriz.x).toBeCloseTo(expectedHoriz.x, 5)
    expect(actualHoriz.z).toBeCloseTo(expectedHoriz.z, 5)

    // Foot remains anchored at the chosen square coordinates and floor height.
    expect(beam.position.x).toBeCloseTo(layout[0].x, 6)
    expect(beam.position.y).toBeCloseTo(layout[0].floor, 6)
    expect(beam.position.z).toBeCloseTo(layout[0].z, 6)

    const beamMat = beam.material as THREE.ShaderMaterial
    expect(beamMat.uniforms.uFootFade.value).toBeCloseTo(SHAFTS.footFade, 6)

    // Purely vertical keyDir falls back to a deterministic seeded horizontal direction.
    const vertA = new LightShafts(layout, new THREE.Vector3(0, 1, 0), SHAFTS, { value: 0 }, 123)
    const vertB = new LightShafts(layout, new THREE.Vector3(0, 1, 0), SHAFTS, { value: 0 }, 123)
    const beamA = vertA.group.children[0] as THREE.Mesh
    const beamB = vertB.group.children[0] as THREE.Mesh
    const axisA = up.clone().applyQuaternion(beamA.quaternion).normalize()
    const axisB = up.clone().applyQuaternion(beamB.quaternion).normalize()
    expect(THREE.MathUtils.radToDeg(axisA.angleTo(up))).toBeCloseTo(SHAFTS.tiltDeg, 4)
    expect(axisA.distanceTo(axisB)).toBeLessThan(1e-6)

    shafts.dispose()
    vertA.dispose()
    vertB.dispose()
  })

  it('keeps dust positions inside their tilted beam volume', () => {
    const look = reviewLook({
      seed: 303,
      floor: 2,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const plan = makePlan(look)
    const layout = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
    const keyPos = map3dData.lighting.default.keyPosition
    const keyDir = new THREE.Vector3(keyPos[0], keyPos[1], keyPos[2]).normalize()
    const shafts = new LightShafts(layout, keyDir, SHAFTS, { value: 0 }, look.seed)

    const up = new THREE.Vector3(0, 1, 0)
    for (let i = 0; i < layout.length; i++) {
      const beam = shafts.group.children[i * 3] as THREE.Mesh
      const dust = shafts.group.children[i * 3 + 2] as THREE.Points
      const params = (beam.geometry as THREE.CylinderGeometry).parameters
      const beamAxis = up.clone().applyQuaternion(beam.quaternion).normalize()
      const posAttr = dust.geometry.getAttribute('position') as THREE.BufferAttribute

      expect(posAttr.count).toBe(SHAFTS.dust.perShaft)
      for (let v = 0; v < posAttr.count; v++) {
        const worldPt = new THREE.Vector3(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v))
          .applyQuaternion(dust.quaternion)
          .add(dust.position)
        const delta = worldPt.sub(beam.position)
        const along = delta.dot(beamAxis)
        const radial = delta.clone().addScaledVector(beamAxis, -along).length()
        const t = along / params.height
        const maxR = params.radiusBottom + (params.radiusTop - params.radiusBottom) * t

        expect(along).toBeGreaterThanOrEqual(-1e-5)
        expect(along).toBeLessThanOrEqual(params.height + 1e-5)
        expect(radial).toBeLessThanOrEqual(maxR + 1e-5)
      }
    }

    shafts.dispose()
  })
})
