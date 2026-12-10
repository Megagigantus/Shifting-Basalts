import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import arenaData from '../../data/arenas.json'
import map3dData from '../../data/map-3d.json'
import { arenaOf } from '../../rules/battleMap'
import { makePlan, type Plan } from '../plan/layout'
import { reviewArena, reviewLook } from '../review/room'
import { REVIEW_SHOTS, shotLook } from '../review/shots'
import { LightShafts, SHAFTS, bossShaftPlacement, shaftLayout, shaftLayoutFor } from './shafts'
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
      const look = shotLook(shot)
      const plan = makePlan(look)
      const a = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      const b = shaftLayout(plan, look.seed, SHAFTS.maxShafts)
      expect(a).toEqual(b)
    }
  })

  it('returns at most min(count, maxShafts) shafts and [] for count 0', () => {
    for (const shot of REVIEW_SHOTS) {
      const look = shotLook(shot)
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
      const look = shotLook(shot)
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
    const look = shotLook(shot)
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

  it('fills dust top-view uniforms from data and makes the fade a no-op when topView is missing', () => {
    const layout = [
      { x: 0, z: 0, floor: 0, radius: 0.6, hard: true, roomHalf: 6 },
      { x: 3, z: 3, floor: 0, radius: 0.5 },
    ]
    const keyDir = new THREE.Vector3(-5, 18, -3.5).normalize()
    const shafts = new LightShafts(layout, keyDir, SHAFTS, { value: 0 }, 7)
    const dustPoints = shafts.group.children.filter((c): c is THREE.Points => c instanceof THREE.Points)
    expect(dustPoints).toHaveLength(2)

    const bossDustMat = dustPoints[0].material as THREE.ShaderMaterial
    expect(bossDustMat.uniforms.uTopFadeDeg.value.x).toBe(SHAFTS.boss.dust.topView!.fadeDeg[0])
    expect(bossDustMat.uniforms.uTopFadeDeg.value.y).toBe(SHAFTS.boss.dust.topView!.fadeDeg[1])
    expect(bossDustMat.uniforms.uTopKeep.value).toBe(SHAFTS.boss.dust.topView!.keep)
    expect(bossDustMat.vertexShader).toContain('uTopFadeDeg')
    expect(bossDustMat.vertexShader).toContain('uTopKeep')
    expect(bossDustMat.vertexShader).toContain('viewMatrix')

    const ordDustMat = dustPoints[1].material as THREE.ShaderMaterial
    expect(ordDustMat.uniforms.uTopFadeDeg.value.x).toBe(SHAFTS.dust.topView!.fadeDeg[0])
    expect(ordDustMat.uniforms.uTopFadeDeg.value.y).toBe(SHAFTS.dust.topView!.fadeDeg[1])
    expect(ordDustMat.uniforms.uTopKeep.value).toBe(SHAFTS.dust.topView!.keep)
    shafts.dispose()

    const noTopView = {
      ...SHAFTS,
      dust: {
        perShaft: SHAFTS.dust.perShaft,
        size: SHAFTS.dust.size,
        brightness: SHAFTS.dust.brightness,
        drift: SHAFTS.dust.drift,
        sway: SHAFTS.dust.sway,
      },
      boss: {
        ...SHAFTS.boss,
        dust: {
          perShaft: SHAFTS.boss.dust.perShaft,
          size: SHAFTS.boss.dust.size,
          brightness: SHAFTS.boss.dust.brightness,
          drift: SHAFTS.boss.dust.drift,
          sway: SHAFTS.boss.dust.sway,
        },
      },
    }
    const noFade = new LightShafts(layout, keyDir, noTopView, { value: 0 }, 7)
    for (const child of noFade.group.children) {
      if (!(child instanceof THREE.Points)) continue
      const mat = child.material as THREE.ShaderMaterial
      expect(mat.uniforms.uTopKeep.value).toBe(1)
    }
    noFade.dispose()
  })
})

describe('boss arena hard shaft', () => {
  const bossIds = Object.keys(arenaData.arenas)

  it('gives every boss arena at least one shaft, even when the room lighting rolls none', () => {
    for (const bossId of bossIds) {
      const { look } = reviewArena({ bossId, seed: 5 })
      const plan = makePlan(look)
      const layout = shaftLayoutFor(plan, look, look.seed, 0)
      expect(layout.length, bossId).toBeGreaterThanOrEqual(1)
      expect(layout[0].hard, bossId).toBe(true)
      // An ordinary room with the same count has none.
      expect(shaftLayoutFor(plan, { arena: undefined, structure: [] }, look.seed, 0), bossId).toEqual([])
    }
  })

  it('lands on open floor in front of the boss, clear of the boss, objects and walls', () => {
    for (const bossId of bossIds) {
      const { look } = reviewArena({ bossId, seed: 5 })
      const plan = makePlan(look)
      const hard = bossShaftPlacement(plan, look, look.seed)!
      expect(hard, bossId).not.toBeNull()
      const gx = Math.floor(hard.x + plan.n / 2)
      const gy = Math.floor(hard.z + plan.n / 2)
      expect(WALKABLE_KINDS.has(plan.sq[gy * plan.n + gx].kind), bossId).toBe(true)
      expect(minObstacleChebyshev(plan, gx, gy), bossId).toBeGreaterThanOrEqual(SHAFTS.wallClearance)
      const boss = arenaOf(bossId)!.tokens[0]
      const size = Math.max(1, Math.ceil(boss.size))
      const onBoss = gx >= boss.x && gx < boss.x + size && gy >= boss.y && gy < boss.y + size
      expect(onBoss, bossId).toBe(false)
      for (const o of look.structure) {
        expect(gx >= o.x && gx < o.x + o.w && gy >= o.y && gy < o.y + o.h, `${bossId} ${o.id}`).toBe(false)
      }
    }
  })

  it('puts the Husk shaft on the floor south of the Husk, toward the middle of the room', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const hard = bossShaftPlacement(plan, look, look.seed)!
    const gx = Math.floor(hard.x + plan.n / 2)
    const gy = Math.floor(hard.z + plan.n / 2)
    // The Husk is the 4 x 4 token at (5, 0): the shaft is in front of it, near its middle column.
    expect(gy).toBeGreaterThanOrEqual(4 + Math.floor(SHAFTS.boss.frontDistance) - 1)
    expect(Math.abs(gx - 7)).toBeLessThanOrEqual(2)
    expect(hard.radius).toBeGreaterThanOrEqual(SHAFTS.boss.radius[0])
    expect(hard.radius).toBeLessThanOrEqual(SHAFTS.boss.radius[1])
  })

  it('is deterministic and keeps ordinary shafts away from it', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const a = shaftLayoutFor(plan, look, look.seed, 3)
    expect(shaftLayoutFor(plan, look, look.seed, 3)).toEqual(a)
    expect(a[0].hard).toBe(true)
    for (const s of a.slice(1)) {
      expect(s.hard).toBeUndefined()
      expect(Math.max(Math.abs(s.x - a[0].x), Math.abs(s.z - a[0].z))).toBeGreaterThanOrEqual(SHAFTS.minSpacing)
    }
    expect(a.length).toBeLessThanOrEqual(SHAFTS.maxShafts + 1)
  })

  it('draws the hard shaft sharper and brighter than an ordinary one, with more dust, slanted', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const layout = shaftLayoutFor(plan, look, look.seed, 1)
    expect(layout.length).toBeGreaterThanOrEqual(1)
    const shafts = new LightShafts(layout, new THREE.Vector3(-5, 18, -3.5).normalize(), SHAFTS, { value: 0 }, look.seed)
    const beams = shafts.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)
    expect(beams).toHaveLength(layout.length)
    const hardBeam = beams[0]
    const mat = hardBeam.material as THREE.ShaderMaterial
    expect(mat.uniforms.uOpacity.value).toBe(SHAFTS.boss.opacity)
    expect(mat.uniforms.uEdgeSoftness.value).toBe(SHAFTS.boss.edgeSoftness)
    expect(SHAFTS.boss.opacity).toBeGreaterThan(SHAFTS.opacity)
    expect(SHAFTS.boss.edgeSoftness).toBeLessThan(SHAFTS.edgeSoftness)
    const params = (hardBeam.geometry as THREE.CylinderGeometry).parameters
    expect(params.height).toBe(SHAFTS.boss.length)
    // Slanted: its axis leans off vertical by about boss.tiltDeg.
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(hardBeam.quaternion)
    expect((Math.acos(axis.y) * 180) / Math.PI).toBeCloseTo(SHAFTS.boss.tiltDeg, 3)
    const dust = shafts.group.children.find((c): c is THREE.Points => c instanceof THREE.Points)!
    expect(dust.geometry.getAttribute('position').count).toBe(SHAFTS.boss.dust.perShaft)
    // The ordinary shaft (if any) keeps the ordinary look.
    if (beams.length > 1) {
      expect((beams[1].material as THREE.ShaderMaterial).uniforms.uOpacity.value).toBe(SHAFTS.opacity)
    }
    shafts.dispose()
  })

  it('fades the hard shaft out before the wall faces, is brighter at the floor, and carries more dust', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const layout = shaftLayoutFor(plan, look, look.seed, 2)
    const hard = layout[0]
    // The edge the fade works from is the inner face of the wall ring.
    expect(hard.hard).toBe(true)
    expect(hard.roomHalf).toBe(plan.n / 2 - 1)
    expect(layout.slice(1).every((sh) => sh.roomHalf === undefined)).toBe(true)

    const shafts = new LightShafts(layout, new THREE.Vector3(-5, 18, -3.5).normalize(), SHAFTS, { value: 0 }, look.seed)
    const beams = shafts.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)
    const hardMat = beams[0].material as THREE.ShaderMaterial
    expect(hardMat.uniforms.uWallFade.value).toBe(SHAFTS.boss.wallFade)
    expect(hardMat.uniforms.uWallFade.value).toBeGreaterThan(0)
    expect(hardMat.uniforms.uRoomHalf.value).toBe(plan.n / 2 - 1)
    expect(hardMat.uniforms.uFloorBoost.value).toBe(SHAFTS.boss.floorBoost)
    expect(hardMat.uniforms.uFloorBoost.value).toBeGreaterThan(0)
    expect(hardMat.uniforms.uFootFade.value).toBe(SHAFTS.boss.footFade)
    expect(hardMat.fragmentShader).toContain('uWallFade')
    expect(hardMat.fragmentShader).toContain('uFloorBoost')
    // The dust fades before the wall too.
    const dust = shafts.group.children.find((c): c is THREE.Points => c instanceof THREE.Points)!
    const dustMat = dust.material as THREE.ShaderMaterial
    expect(dustMat.uniforms.uWallFade.value).toBe(SHAFTS.boss.wallFade)
    expect(dustMat.vertexShader).toContain('uWallFade')
    // More motes than the ordinary shaft's, and ordinary shafts keep no wall fade and an even beam.
    expect(SHAFTS.boss.dust.perShaft).toBeGreaterThan(SHAFTS.dust.perShaft * 3)
    if (beams.length > 1) {
      const ordinary = beams[1].material as THREE.ShaderMaterial
      expect(ordinary.uniforms.uWallFade.value).toBe(0)
      expect(ordinary.uniforms.uFloorBoost.value).toBe(0)
    }
    // The foot of the beam stays fully lit: the shaft starts clear of the wall, so its foot is not already faded out.
    expect(plan.n / 2 - 1 - Math.max(Math.abs(hard.x), Math.abs(hard.z))).toBeGreaterThanOrEqual(SHAFTS.boss.wallFade * 0.8)
    shafts.dispose()
  })

  it('is a soft see-through beam with no hard disc: height fade, a pool fading to zero, a faint warm tint, all from data', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const layout = shaftLayoutFor(plan, look, look.seed, 1)
    const shafts = new LightShafts(layout, new THREE.Vector3(-5, 18, -3.5).normalize(), SHAFTS, { value: 0 }, look.seed)
    const meshes = shafts.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    const hardBeam = meshes.find((m) => m.geometry instanceof THREE.CylinderGeometry)!
    const beamMat = hardBeam.material as THREE.ShaderMaterial
    // The beam melts into the floor by world height, and its opacity comes from data and stays low.
    expect(beamMat.uniforms.uFloorFade.value).toBe(SHAFTS.boss.floorFade)
    expect(SHAFTS.boss.floorFade).toBeGreaterThan(0)
    expect(beamMat.fragmentShader).toContain('uFloorFade')
    expect(beamMat.uniforms.uOpacity.value).toBe(SHAFTS.boss.opacity)
    expect(SHAFTS.boss.opacity).toBeLessThanOrEqual(0.3)
    // The foot pool is the only floor mesh: an ellipse longer along the lean, falling smoothly to zero at its rim.
    const pool = meshes.find((m) => m.geometry instanceof THREE.CircleGeometry)!
    const poolMat = pool.material as THREE.ShaderMaterial
    expect(poolMat.uniforms.uFalloff.value).toBe(SHAFTS.boss.poolFalloff)
    expect(poolMat.fragmentShader).toContain('pow(1.0 - smoothstep(0.0, 1.0, vRadial)')
    expect(pool.scale.x).toBeCloseTo(pool.scale.y * SHAFTS.boss.poolStretch, 9)
    expect(SHAFTS.boss.floorPool).toBeLessThanOrEqual(0.2)
    // A faint warm gold tint: red >= green >= blue, blue well below red, but not a saturated colour.
    const [r, g, b] = SHAFTS.boss.color
    expect(r).toBeGreaterThanOrEqual(g)
    expect(g).toBeGreaterThan(b)
    expect(r - b).toBeGreaterThan(0.1)
    expect(r - b).toBeLessThan(0.45)
    // Feathered edges, and more visible motes inside the beam.
    expect(SHAFTS.boss.edgeSoftness).toBeGreaterThanOrEqual(1)
    expect(SHAFTS.boss.dust.perShaft).toBeGreaterThanOrEqual(200)
    // Ordinary shafts keep a round pool and the original falloff (no extra softening).
    const ordinary = new LightShafts([{ x: 0, z: 0, floor: 0, radius: 0.5 }], new THREE.Vector3(-5, 18, -3.5).normalize(), SHAFTS, { value: 0 }, 1)
    const ordPool = ordinary.group.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CircleGeometry)!
    expect(ordPool.scale.x).toBeCloseTo(ordPool.scale.y, 9)
    expect((ordPool.material as THREE.ShaderMaterial).uniforms.uFalloff.value).toBe(2)
    expect(((ordinary.group.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry) as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.uFloorFade.value).toBe(0)
    ordinary.dispose()
    shafts.dispose()
  })

  it('can be switched off in data', () => {
    const { look } = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 })
    const plan = makePlan(look)
    const off = { ...SHAFTS, boss: { ...SHAFTS.boss, enabled: false } }
    expect(bossShaftPlacement(plan, look, look.seed, off)).toBeNull()
    expect(shaftLayoutFor(plan, look, look.seed, 0, off)).toEqual([])
  })
})
