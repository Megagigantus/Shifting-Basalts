import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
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
      const sprite = standees.group.children.find((c): c is THREE.Sprite => c instanceof THREE.Sprite)!
      // The card's pivot sits on the base top; cardAnchor of it hangs below so it overlaps the base.
      expect(sprite.position.y).toBeCloseTo(spec.floor + cfg.baseHeight, 6)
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

  it('never uses Math.random', () => {
    expect(standeesText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('Standees', () => {
  it('builds floor decals, hex bases, and upright sprites with proper G-buffer, shadow, and tone-mapping settings and disposes cleanly', () => {
    const { look, plan } = makeStandeesRoom(50, [
      { art: 'pit', x: 2, y: 2, w: 2, h: 2 },
      { art: 'brazier', x: 5, y: 5, w: 1, h: 1 },
      { art: 'wall-segment', x: 6, y: 6, w: 2, h: 1 },
    ])
    const specs = standeeLayout(plan, look)
    expect(specs).toHaveLength(3)

    const standees = new Standees(specs)
    // 1 floor mesh + 2 * (1 base mesh + 1 sprite) = 5 children
    expect(standees.group.children).toHaveLength(5)

    const floorMesh = standees.group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    expect(floorMesh).toBeDefined()
    expect(floorMesh.userData.noGBuffer).toBe(true)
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
      expect((base.geometry as THREE.CylinderGeometry).parameters.radialSegments).toBe(6)
      expect(base.castShadow).toBe(true)
      expect(base.receiveShadow).toBe(true)
      expect(base.userData.noGBuffer).not.toBe(true)
    }

    const sprites = standees.group.children.filter((c): c is THREE.Sprite => c instanceof THREE.Sprite)
    expect(sprites).toHaveLength(2)
    for (const sprite of sprites) {
      expect(sprite.center.x).toBeCloseTo(0.5, 6)
      expect(sprite.center.y).toBeCloseTo(map3dData.standees.cardAnchor, 6)
      expect(sprite.userData.noGBuffer).toBe(true)
      const mat = sprite.material as THREE.SpriteMaterial
      expect(mat.transparent).toBe(true)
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
})
