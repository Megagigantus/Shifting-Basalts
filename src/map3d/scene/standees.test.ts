import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { OBJECT_ICON_IDS, standeeLayout, Standees } from './standees'
import standeesText from './standees.ts?raw'

const cfg = map3dData.standees

function makeStandeesRoom(
  seed: number,
  objects: { art: string; x: number; y: number; w?: number; h?: number }[],
  overrides: Partial<{ shape: string; elevation: number; terrain: string[] }> = {},
) {
  const look = reviewLook({
    seed,
    floor: 1,
    shape: overrides.shape ?? 'hex-hall',
    size: 'large',
    elevation: overrides.elevation ?? 2,
    lighting: 'dim-seam-light',
    terrain: overrides.terrain ?? ['shrine-to-thils', 'fissure'],
    objects,
  })
  return { look, plan: makePlan(look) }
}

describe('standeeLayout', () => {
  it('is deterministic for the same plan and look', () => {
    const objects = [
      { art: 'pit', x: 3, y: 3, w: 2, h: 2 },
      { art: 'portal', x: 7, y: 4, w: 2, h: 2 },
      { art: 'brazier', x: 5, y: 5, w: 1, h: 1 },
      { art: 'wall-segment', x: 2, y: 7, w: 2, h: 1 },
      { art: 'statue', x: 8, y: 8, w: 1, h: 1 },
    ]
    for (let seed = 1; seed <= 5; seed++) {
      const { look, plan } = makeStandeesRoom(seed, objects, { elevation: 1 + (seed % 4) })
      const a = standeeLayout(plan, look)
      const b = standeeLayout(plan, look)
      expect(a).toEqual(b)
      expect(a).toHaveLength(objects.length)
    }
  })

  it('skips darkness, tall-column, terrain pieces, and unknown ids', () => {
    const { look, plan } = makeStandeesRoom(10, [
      { art: 'darkness', x: 2, y: 2, w: 2, h: 2 },
      { art: 'tall-column', x: 5, y: 5, w: 1, h: 1 },
    ])
    const withUnknown: RoomLook = {
      ...look,
      structure: [
        ...look.structure,
        { kind: 'object', id: 'nonexistent-standee-art', x: 4, y: 4, w: 1, h: 1 },
      ],
    }

    expect(look.structure.some((p) => p.kind === 'terrain')).toBe(true)
    expect(OBJECT_ICON_IDS.has('nonexistent-standee-art')).toBe(false)
    expect(standeeLayout(plan, withUnknown)).toEqual([])
  })

  it('places a floor object (pit 2x2) flat inside its footprint at or above every footprint square height', () => {
    const obj = { art: 'pit', x: 3, y: 4, w: 2, h: 2 }
    const { look, plan } = makeStandeesRoom(20, [obj], { elevation: 3 })
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(1)

    const spec = specs[0]
    const half = plan.n / 2
    const minX = obj.x - half
    const maxX = obj.x + obj.w - half
    const minZ = obj.y - half
    const maxZ = obj.y + obj.h - half

    expect(spec.id).toBe('pit')
    expect(spec.mode).toBe('floor')
    expect(spec.footprint).toEqual([2, 2])
    expect(spec.centre[0]).toBeCloseTo(obj.x + obj.w / 2 - half, 6)
    expect(spec.centre[2]).toBeCloseTo(obj.y + obj.h / 2 - half, 6)

    const halfQuadW = (obj.w - cfg.floorInset * 2) * 0.5
    const halfQuadH = (obj.h - cfg.floorInset * 2) * 0.5
    expect(spec.centre[0] - halfQuadW).toBeGreaterThan(minX)
    expect(spec.centre[0] + halfQuadW).toBeLessThan(maxX)
    expect(spec.centre[2] - halfQuadH).toBeGreaterThan(minZ)
    expect(spec.centre[2] + halfQuadH).toBeLessThan(maxZ)

    let maxSqH = -Infinity
    for (let dy = 0; dy < obj.h; dy++) {
      for (let dx = 0; dx < obj.w; dx++) {
        const sq = plan.sq[(obj.y + dy) * plan.n + (obj.x + dx)]
        maxSqH = Math.max(maxSqH, sq.h)
        expect(spec.centre[1]).toBeGreaterThanOrEqual(sq.h)
      }
    }
    expect(spec.floor).toBeCloseTo(maxSqH, 6)
    expect(spec.centre[1]).toBeCloseTo(maxSqH + map3dData.heights.floorJitter + cfg.floorLift, 6)
  })

  it('ignores out-of-grid squares when computing floor height and skips completely out-of-grid objects', () => {
    const { plan } = makeStandeesRoom(25, [])
    const edgeLook: Pick<RoomLook, 'structure'> = {
      structure: [
        { kind: 'object', id: 'pit', x: plan.n - 1, y: plan.n - 1, w: 2, h: 2 },
        { kind: 'object', id: 'brazier', x: plan.n, y: plan.n, w: 1, h: 1 },
      ],
    }
    const specs = standeeLayout(plan, edgeLook)
    expect(specs).toHaveLength(1)
    expect(specs[0].id).toBe('pit')
    expect(specs[0].floor).toBeCloseTo(plan.sq[(plan.n - 1) * plan.n + (plan.n - 1)].h, 6)
  })

  it('places non-floor objects (brazier, wall-segment 2x1) upright with a base inside footprint and card on base top', () => {
    const brazier = { art: 'brazier', x: 4, y: 4, w: 1, h: 1 }
    const wall = { art: 'wall-segment', x: 6, y: 5, w: 2, h: 1 }
    const { look, plan } = makeStandeesRoom(30, [brazier, wall], { elevation: 2 })
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(2)

    for (const obj of [brazier, wall]) {
      const spec = specs.find((s) => s.id === obj.art)!
      expect(spec).toBeDefined()
      expect(spec.mode).toBe('upright')
      expect(spec.footprint).toEqual([obj.w, obj.h])
      expect(spec.baseRadius).toBeCloseTo(cfg.baseRadius * Math.min(obj.w, obj.h), 6)
      expect(spec.baseRadius! * 2).toBeLessThanOrEqual(Math.min(obj.w, obj.h))
      expect(spec.baseHeight).toBeCloseTo(cfg.baseHeight, 6)
      expect(spec.cardSize).toBeCloseTo(cfg.cardHeight * Math.max(obj.w, obj.h), 6)

      const standees = new Standees([spec])
      const card = standees.group.children.find(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
      )!
      expect(card).toBeDefined()
      // The card's bottom-edge pivot sits cardSink below the base top so it stands in the base.
      expect(card.position.y).toBeCloseTo(spec.floor + cfg.baseHeight - cfg.cardSink, 6)
      standees.dispose()
    }
  })

  it('keeps every spec centre strictly inside its footprint', () => {
    const objects = [
      { art: 'pit', x: 2, y: 2, w: 2, h: 2 },
      { art: 'portal', x: 6, y: 2, w: 2, h: 2 },
      { art: 'brazier', x: 3, y: 6, w: 1, h: 1 },
      { art: 'wall-segment', x: 5, y: 6, w: 2, h: 1 },
      { art: 'statue', x: 8, y: 7, w: 1, h: 1 },
      { art: 'stride-pool', x: 4, y: 8, w: 1, h: 1 },
    ]
    const { look, plan } = makeStandeesRoom(40, objects, { shape: 'split-chamber', elevation: 3 })
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(objects.length)

    const half = plan.n / 2
    for (const piece of look.structure) {
      if (piece.kind !== 'object') continue
      const spec = specs.find(
        (s) =>
          s.id === piece.id &&
          Math.abs(s.centre[0] - (piece.x + piece.w * 0.5 - half)) < 1e-6 &&
          Math.abs(s.centre[2] - (piece.y + piece.h * 0.5 - half)) < 1e-6,
      )
      expect(spec).toBeDefined()
      const minX = piece.x - half
      const maxX = piece.x + piece.w - half
      const minZ = piece.y - half
      const maxZ = piece.y + piece.h - half
      expect(spec!.centre[0]).toBeGreaterThan(minX)
      expect(spec!.centre[0]).toBeLessThan(maxX)
      expect(spec!.centre[2]).toBeGreaterThan(minZ)
      expect(spec!.centre[2]).toBeLessThan(maxZ)
    }
  })

  it('stands a statue and a tether pillar as upright cards about 1.4 squares tall on a basalt base', () => {
    const { look, plan } = makeStandeesRoom(45, [
      { art: 'statue', x: 4, y: 4, w: 1, h: 1 },
      { art: 'tether-pillar', x: 7, y: 6, w: 1, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    expect(specs.map((sp) => sp.id).sort()).toEqual(['statue', 'tether-pillar'])
    for (const spec of specs) {
      expect(spec.mode).toBe('upright')
      expect(spec.cardSize).toBeGreaterThanOrEqual(1.3)
      expect(spec.cardSize).toBeLessThanOrEqual(1.5)
      expect(spec.baseRadius).toBeGreaterThan(0)
      expect(spec.baseHeight).toBeGreaterThan(0)
    }
    // The unlit card is at least as bright as the art itself (tokens are brightened too).
    expect(cfg.cardTint).toBeGreaterThanOrEqual(1)

    const standees = new Standees(specs)
    const cards = standees.group.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )
    expect(cards).toHaveLength(2)
    for (const card of cards) expect(card.scale.y).toBeCloseTo(cfg.cardHeight, 6)
    expect(
      standees.group.children.filter((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry),
    ).toHaveLength(2)
    standees.dispose()
  })

  it('makes no standee for low-column or pillar (drawn as 3D stone)', () => {
    const { look, plan } = makeStandeesRoom(46, [
      { art: 'low-column', x: 4, y: 4, w: 1, h: 1 },
      { art: 'pillar', x: 7, y: 6, w: 1, h: 1 },
    ])
    expect(look.structure.filter((p) => p.kind === 'object')).toHaveLength(2)
    expect(map3dData.standees.skip).toContain('low-column')
    expect(standeeLayout(plan, look)).toEqual([])
  })

  it('never uses Math.random', () => {
    expect(standeesText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('Standees', () => {
  it('builds floor decals, bevelled hex bases, and upright card meshes with proper G-buffer, shadow, and tone-mapping settings and disposes cleanly', () => {
    const { look, plan } = makeStandeesRoom(50, [
      { art: 'pit', x: 2, y: 2, w: 2, h: 2 },
      { art: 'brazier', x: 5, y: 5, w: 1, h: 1 },
      { art: 'wall-segment', x: 6, y: 6, w: 2, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(3)

    const standees = new Standees(specs)
    // 1 floor mesh + 2 * (1 base mesh + 1 card mesh) + the brazier's glow pool and flame sprite = 7 children
    expect(standees.group.children).toHaveLength(7)

    const floorMesh = standees.group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    expect(floorMesh).toBeDefined()
    expect(floorMesh.userData.noGBuffer).not.toBe(true)
    expect(floorMesh.castShadow).toBe(false)
    expect(floorMesh.receiveShadow).toBe(true)
    const floorMat = floorMesh.material as THREE.MeshStandardMaterial
    expect(floorMat.transparent).toBe(false)
    expect(floorMat.depthWrite).toBe(false)
    expect(floorMat.polygonOffset).toBe(true)
    expect(floorMat.polygonOffsetFactor).toBe(-2)
    expect(floorMat.polygonOffsetUnits).toBe(-2)
    expect(floorMat.toneMapped).toBe(true)
    expect(floorMat.map).toBe(floorMat.emissiveMap)
    expect(floorMat.emissive.r).toBeLessThanOrEqual(cfg.floorEmissive + 1e-6)

    const baseMeshes = standees.group.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )
    expect(baseMeshes).toHaveLength(2)
    for (const base of baseMeshes) {
      const geom = base.geometry as THREE.CylinderGeometry
      expect(geom.parameters.radialSegments).toBe(6)
      expect(geom.parameters.radiusTop).toBeCloseTo(cfg.baseBevel, 6)
      expect(geom.parameters.radiusBottom).toBeCloseTo(1, 6)
      expect(base.castShadow).toBe(true)
      expect(base.receiveShadow).toBe(true)
      expect(base.userData.noGBuffer).not.toBe(true)
      const baseMat = base.material as THREE.MeshStandardMaterial
      const stone = map3dData.propMaterials.stone as [number, number, number]
      const expectedColor = new THREE.Color().setRGB(...stone, THREE.SRGBColorSpace).multiplyScalar(cfg.baseTone)
      expect(baseMat.color.r).toBeCloseTo(expectedColor.r, 6)
      expect(baseMat.color.g).toBeCloseTo(expectedColor.g, 6)
      expect(baseMat.color.b).toBeCloseTo(expectedColor.b, 6)
    }

    // Only the brazier glows: one flame sprite, no other sprites.
    const sprites = standees.group.children.filter((c): c is THREE.Sprite => c instanceof THREE.Sprite)
    expect(sprites).toHaveLength(1)

    const cards = standees.group.children.filter(
      (c): c is THREE.Mesh =>
        c instanceof THREE.Mesh &&
        c.geometry instanceof THREE.PlaneGeometry &&
        c !== floorMesh &&
        c.name !== 'standee-glow-pool',
    )
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(card.userData.noGBuffer).toBe(true)
      const mat = card.material as THREE.MeshBasicMaterial
      expect(mat.transparent).toBe(false)
      expect(mat.alphaTest).toBeGreaterThan(0)
      expect(mat.side).toBe(THREE.DoubleSide)
      expect(mat.fog).toBe(true)
      expect(mat.toneMapped).toBe(true)
    }

    standees.dispose()
    standees.dispose()
    expect(standees.group.children).toHaveLength(0)

    const empty = new Standees([])
    expect(empty.group.children).toHaveLength(0)
    empty.dispose()
  })

  it('turns upright cards horizontally toward a play-like camera with <= 15 deg lean and bottom edge over the base', () => {
    const { look, plan } = makeStandeesRoom(60, [
      { art: 'brazier', x: 3, y: 4, w: 1, h: 1 },
      { art: 'wall-segment', x: 6, y: 5, w: 2, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    const standees = new Standees(specs)
    const cards = standees.group.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )
    expect(cards).toHaveLength(2)

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
    camera.position.set(8, 13, 9)
    camera.lookAt(0, 0.4, 0)
    standees.faceCamera(camera)
    standees.group.updateMatrixWorld(true)

    const camDir = new THREE.Vector3()
    camera.getWorldDirection(camDir)
    const expectedHoriz = new THREE.Vector2(-camDir.x, -camDir.z).normalize()
    const worldNormal = new THREE.Vector3()
    const worldUp = new THREE.Vector3()
    const bottomEdge = new THREE.Vector3()

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]
      const spec = specs[i]
      worldNormal.set(0, 0, 1).transformDirection(card.matrixWorld)
      const cardHoriz = new THREE.Vector2(worldNormal.x, worldNormal.z).normalize()
      expect(cardHoriz.dot(expectedHoriz)).toBeCloseTo(1, 5)

      worldUp.set(0, 1, 0).transformDirection(card.matrixWorld)
      const leanDeg = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, worldUp.y))))
      expect(leanDeg).toBeLessThanOrEqual(15)
      expect(leanDeg).toBeCloseTo(cfg.cardLean, 4)
      // The card leans straight back, away from the camera, not sideways.
      const leanHoriz = new THREE.Vector2(worldUp.x, worldUp.z).normalize()
      expect(leanHoriz.dot(expectedHoriz)).toBeCloseTo(-1, 4)

      bottomEdge.set(0, 0, 0).applyMatrix4(card.matrixWorld)
      const horizDist = Math.hypot(bottomEdge.x - spec.centre[0], bottomEdge.z - spec.centre[2])
      expect(horizDist).toBeLessThanOrEqual(spec.baseRadius!)
    }

    standees.dispose()
  })

  it('lays upright cards nearly flat (>= 45 deg lean) under a top-down camera while keeping the bottom edge within the base radius', () => {
    const { look, plan } = makeStandeesRoom(70, [
      { art: 'brazier', x: 4, y: 4, w: 1, h: 1 },
      { art: 'statue', x: 7, y: 6, w: 1, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    const standees = new Standees(specs)
    const cards = standees.group.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )
    expect(cards).toHaveLength(2)

    const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200)
    const worldUp = new THREE.Vector3()
    const bottomEdge = new THREE.Vector3()

    for (const pos of [
      new THREE.Vector3(0, 28, 0.02),
      new THREE.Vector3(0, 28, 0),
    ]) {
      camera.position.copy(pos)
      camera.lookAt(0, 0, 0)
      standees.faceCamera(camera)
      standees.group.updateMatrixWorld(true)

      for (let i = 0; i < cards.length; i++) {
        const card = cards[i]
        const spec = specs[i]
        worldUp.set(0, 1, 0).transformDirection(card.matrixWorld)
        const leanDeg = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, worldUp.y))))
        expect(leanDeg).toBeGreaterThanOrEqual(45)
        expect(leanDeg).toBeCloseTo(cfg.flatLean, 4)

        bottomEdge.set(0, 0, 0).applyMatrix4(card.matrixWorld)
        const horizDist = Math.hypot(bottomEdge.x - spec.centre[0], bottomEdge.z - spec.centre[2])
        expect(horizDist).toBeLessThanOrEqual(spec.baseRadius!)
      }
    }

    standees.dispose()
  })
})

describe('Standees floating shards (standees.lift)', () => {
  const objects = [
    { art: 'floating-shard', x: 3, y: 3 },
    { art: 'floating-shard', x: 9, y: 3 },
    { art: 'statue', x: 6, y: 8 },
  ]
  const cardsOf = (s: Standees) =>
    s.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry)
  const cylindersOf = (s: Standees) =>
    s.group.children.filter((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)
  const cardAt = (s: Standees, spec: { centre: number[] }) =>
    cardsOf(s).find((c) => Math.abs(c.position.x - spec.centre[0]) < 1e-6 && Math.abs(c.position.z - spec.centre[2]) < 1e-6)!

  it('lists the floating shard lift (0.8) in data and puts it on the shard specs only', () => {
    expect(cfg.lift).toEqual({ 'floating-shard': 0.8 })
    const { look, plan } = makeStandeesRoom(80, objects)
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(3)
    expect(specs.filter((s) => s.id === 'floating-shard').every((s) => s.lift === 0.8)).toBe(true)
    expect(specs.find((s) => s.id === 'statue')!.lift).toBeUndefined()
  })

  it('floats a shard card 0.8 above the floor with no basalt base and a soft floor shadow, and leaves a statue unchanged', () => {
    const { look, plan } = makeStandeesRoom(80, objects)
    const specs = standeeLayout(plan, look)
    const standees = new Standees(specs)

    // Only the statue has a stone base.
    expect(cylindersOf(standees)).toHaveLength(1)
    const shadows = standees.group.children.filter((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CircleGeometry)
    expect(shadows).toHaveLength(2)
    for (const shadow of shadows as THREE.Mesh[]) {
      const owner = specs.find(
        (s) => Math.abs(s.centre[0] - shadow.position.x) < 1e-6 && Math.abs(s.centre[2] - shadow.position.z) < 1e-6,
      )!
      expect(owner.id).toBe('floating-shard')
      // Lies flat on the floor under the shard, not up with the card.
      expect(shadow.position.y).toBeGreaterThan(owner.floor)
      expect(shadow.position.y - owner.floor).toBeLessThan(0.2)
      expect((shadow.material as THREE.MeshBasicMaterial).transparent).toBe(true)
    }

    for (const spec of specs) {
      const card = cardAt(standees, spec)
      if (spec.id === 'floating-shard') {
        expect(card.position.y - spec.floor).toBeCloseTo(0.8, 6)
      } else {
        expect(card.position.y).toBeCloseTo(spec.floor + cfg.baseHeight - cfg.cardSink, 6)
      }
    }
    standees.dispose()
  })

  it('bobs shards slowly and out of step, and never moves a statue', () => {
    const { look, plan } = makeStandeesRoom(80, objects)
    const specs = standeeLayout(plan, look)
    const standees = new Standees(specs)
    const shardSpecs = specs.filter((s) => s.id === 'floating-shard')
    const statue = specs.find((s) => s.id === 'statue')!
    const statueY = cardAt(standees, statue).position.y

    const offsets = (t: number) => {
      expect(standees.update(t)).toBe(true)
      return shardSpecs.map((s) => cardAt(standees, s).position.y - s.floor - 0.8)
    }
    const a = offsets(0.7)
    const b = offsets(1.9)
    for (const v of [...a, ...b]) expect(Math.abs(v)).toBeLessThanOrEqual(cfg.liftBob + 1e-9)
    expect(Math.abs(a[0] - a[1])).toBeGreaterThan(1e-4)
    expect(Math.abs(b[0] - b[1])).toBeGreaterThan(1e-4)
    expect(Math.abs(a[0] - b[0])).toBeGreaterThan(1e-4)
    expect(cardAt(standees, statue).position.y).toBe(statueY)

    // A room with no floating objects has nothing to animate.
    const still = new Standees(specs.filter((s) => s.id === 'statue'))
    expect(still.update(1)).toBe(false)
    still.dispose()
    standees.dispose()
  })

  it('fades a standee that left the room out and sinks it instead of vanishing at once, and hides the ones that stayed', () => {
    const { look, plan } = makeStandeesRoom(81, [
      { art: 'brazier', x: 3, y: 4 },
      { art: 'statue', x: 8, y: 6 },
    ])
    const specs = standeeLayout(plan, look)
    const brazier = specs.find((s) => s.id === 'brazier')!
    const statue = specs.find((s) => s.id === 'statue')!
    const old = new Standees(specs)
    const next = new Standees([statue])
    const startY = cardAt(old, brazier).position.y

    old.fadeOut(0, next.keys())
    expect(old.hasActiveFades()).toBe(true)
    // The statue stays in the new room, so the old copy is hidden at once; the brazier is still shown.
    expect(cardAt(old, statue).visible).toBe(false)
    expect(cardAt(old, brazier).visible).toBe(true)

    expect(old.update(cfg.fadeSeconds * 0.5)).toBe(true)
    const card = cardAt(old, brazier)
    const mat = card.material as THREE.MeshBasicMaterial
    expect(card.visible).toBe(true)
    expect(mat.transparent).toBe(true)
    expect(mat.opacity).toBeGreaterThan(0)
    expect(mat.opacity).toBeLessThan(1)
    expect(card.position.y).toBeLessThan(startY)

    expect(old.update(cfg.fadeSeconds + 0.01)).toBe(false)
    expect(card.visible).toBe(false)
    expect(old.hasActiveFades()).toBe(false)
    old.dispose()
    next.dispose()
  })

  it('fades a new standee in and lets it rise, leaving the ones that were already there untouched', () => {
    const { look, plan } = makeStandeesRoom(81, [
      { art: 'brazier', x: 3, y: 4 },
      { art: 'statue', x: 8, y: 6 },
    ])
    const specs = standeeLayout(plan, look)
    const brazier = specs.find((s) => s.id === 'brazier')!
    const statue = specs.find((s) => s.id === 'statue')!
    const standees = new Standees(specs)
    const brazierCard = cardAt(standees, brazier)
    const statueCard = cardAt(standees, statue)
    const restY = brazierCard.position.y
    const originalMat = brazierCard.material

    standees.fadeIn(0, new Set([`${statue.id}@${statue.centre[0].toFixed(3)},${statue.centre[2].toFixed(3)}`]))
    expect(standees.update(0)).toBe(true)
    expect((brazierCard.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0, 6)
    expect(brazierCard.position.y).toBeLessThan(restY)
    expect((statueCard.material as THREE.MeshBasicMaterial).transparent).toBe(false)

    expect(standees.update(cfg.fadeSeconds * 0.5)).toBe(true)
    const midOpacity = (brazierCard.material as THREE.MeshBasicMaterial).opacity
    expect(midOpacity).toBeGreaterThan(0)
    expect(midOpacity).toBeLessThan(1)

    expect(standees.update(cfg.fadeSeconds + 0.01)).toBe(false)
    expect(brazierCard.material).toBe(originalMat)
    expect(brazierCard.position.y).toBeCloseTo(restY, 6)
    standees.dispose()
  })

  it('skips fades under reduced motion', () => {
    const { look, plan } = makeStandeesRoom(81, [{ art: 'brazier', x: 3, y: 4 }])
    const specs = standeeLayout(plan, look)
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const old = new Standees(specs)
      old.fadeOut(0, new Set())
      expect(old.hasActiveFades()).toBe(false)
      expect(cardsOf(old)[0].visible).toBe(false)
      const next = new Standees(specs)
      next.fadeIn(0, new Set())
      expect(next.hasActiveFades()).toBe(false)
      old.dispose()
      next.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Standees glow (braziers)', () => {
  const glow = cfg.glow.brazier

  it('reads a gold glow for the brazier from data, never ember orange', () => {
    expect(Object.keys(cfg.glow)).toEqual(['brazier'])
    // Gold of the palette: strong red, green well above orange's, blue lowest.
    expect(glow.color[0]).toBeGreaterThan(0.9)
    expect(glow.color[1]).toBeGreaterThan(0.75)
    expect(glow.color[2]).toBeLessThan(glow.color[1])
    // A small, faint accent with a soft falloff, so the gold veins stay the loudest warm.
    expect(glow.poolRadius).toBeGreaterThan(1)
    expect(glow.poolRadius).toBeLessThanOrEqual(1.5)
    expect(glow.poolOpacity).toBeGreaterThan(0)
    expect(glow.poolOpacity).toBeLessThanOrEqual(0.2)
    expect(glow.flameOpacity).toBeGreaterThan(0)
  })

  it('gives each brazier a warm floor pool round its base and a gold flame sprite, and no real light', () => {
    const { look, plan } = makeStandeesRoom(60, [
      { art: 'brazier', x: 5, y: 5, w: 1, h: 1 },
      { art: 'statue', x: 8, y: 8, w: 1, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    const brazier = specs.find((s) => s.id === 'brazier')!
    const standees = new Standees(specs)
    const pools = standees.group.children.filter((c): c is THREE.Mesh => c.name === 'standee-glow-pool')
    const flames = standees.group.children.filter((c): c is THREE.Sprite => c.name === 'standee-glow-flame')
    // Only the brazier glows; the statue does not.
    expect(pools).toHaveLength(1)
    expect(flames).toHaveLength(1)
    const pool = pools[0]
    expect(pool.position.x).toBeCloseTo(brazier.centre[0], 6)
    expect(pool.position.z).toBeCloseTo(brazier.centre[2], 6)
    // Lies on the floor, wider than the base, additive and look-only.
    expect(pool.position.y).toBeGreaterThan(brazier.floor)
    expect(pool.position.y).toBeLessThan(brazier.floor + 0.2)
    expect(pool.scale.x).toBeCloseTo(glow.poolRadius, 6)
    expect(pool.scale.x).toBeGreaterThan(brazier.baseRadius!)
    const poolMat = pool.material as THREE.MeshBasicMaterial
    expect(poolMat.blending).toBe(THREE.AdditiveBlending)
    expect(poolMat.depthWrite).toBe(false)
    expect(poolMat.opacity).toBeCloseTo(glow.poolOpacity, 6)
    expect(poolMat.color.r).toBeGreaterThan(poolMat.color.g)
    expect(poolMat.color.g).toBeGreaterThan(poolMat.color.b)
    const flameMat = flames[0].material as THREE.SpriteMaterial
    expect(flameMat.blending).toBe(THREE.AdditiveBlending)
    expect(flames[0].scale.x).toBeCloseTo(glow.flameSize, 6)
    // The flame sits over the card, above the floor.
    expect(flames[0].position.y).toBeGreaterThan(brazier.floor + brazier.baseHeight!)
    // Nothing in the glow answers a ray, and no real light is added.
    standees.group.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(new THREE.Vector3(brazier.centre[0], 10, brazier.centre[2]), new THREE.Vector3(0, -1, 0))
    const hits = ray.intersectObjects([pool, flames[0]], false)
    expect(hits).toHaveLength(0)
    standees.group.traverse((o) => expect(o instanceof THREE.Light).toBe(false))
    standees.dispose()
  })

  it('fades the glow with its brazier at a phase change without ever exceeding its own opacity', () => {
    const { look, plan } = makeStandeesRoom(61, [{ art: 'brazier', x: 5, y: 5, w: 1, h: 1 }])
    const standees = new Standees(standeeLayout(plan, look))
    standees.fadeOut(0, new Set())
    standees.update(cfg.fadeSeconds * 0.5)
    const pool = standees.group.children.find((c) => c.name === 'standee-glow-pool') as THREE.Mesh
    const flame = standees.group.children.find((c) => c.name === 'standee-glow-flame') as THREE.Sprite
    expect((pool.material as THREE.MeshBasicMaterial).opacity).toBeLessThan(glow.poolOpacity)
    expect((pool.material as THREE.MeshBasicMaterial).opacity).toBeGreaterThan(0)
    expect((flame.material as THREE.SpriteMaterial).opacity).toBeLessThan(glow.flameOpacity)
    standees.update(cfg.fadeSeconds + 0.1)
    expect(pool.visible).toBe(false)
    expect(flame.visible).toBe(false)
    standees.dispose()
  })

  it('frees the glow textures, geometries and materials on dispose', () => {
    const { look, plan } = makeStandeesRoom(62, [
      { art: 'brazier', x: 4, y: 4, w: 1, h: 1 },
      { art: 'brazier', x: 7, y: 4, w: 1, h: 1 },
    ])
    const standees = new Standees(standeeLayout(plan, look))
    const pools = standees.group.children.filter((c): c is THREE.Mesh => c.name === 'standee-glow-pool')
    expect(pools).toHaveLength(2)
    // Both braziers share one pool geometry and material.
    expect(pools[0].geometry).toBe(pools[1].geometry)
    expect(pools[0].material).toBe(pools[1].material)
    let disposed = 0
    pools[0].geometry.addEventListener('dispose', () => disposed++)
    ;(pools[0].material as THREE.Material).addEventListener('dispose', () => disposed++)
    standees.dispose()
    expect(disposed).toBe(2)
  })
})
