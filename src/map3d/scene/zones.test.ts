import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { applyAreaHeights } from '../plan/areaHeights'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { ZONES, zoneLayout, Zones } from './zones'
import zonesText from './zones.ts?raw'

function makeFlatLook(seed = 1, size: 'small' | 'medium' = 'small'): RoomLook {
  return reviewLook({
    seed,
    floor: 1,
    shape: 'switchback',
    size,
    elevation: 1,
    lighting: 'dim-seam-light',
    terrain: [],
  })
}

describe('zoneLayout', () => {
  it('builds one spec with 4 fill squares and a rectangle outline for a 2x2 mirror area', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [{ kind: 'mirror', x: 1, y: 1, w: 2, h: 2 }])

    expect(specs).toHaveLength(1)
    const spec = specs[0]
    expect(spec.kind).toBe('mirror')
    expect(spec.box).toEqual({ x: 1, y: 1, w: 2, h: 2 })
    expect(spec.style.outline).toEqual(map3dData.zones.kinds.mirror.outline)
    expect(spec.style.outlineOpacity).toBe(map3dData.zones.kinds.mirror.outlineOpacity)
    expect(spec.style.fill).toEqual(map3dData.zones.kinds.mirror.fill)
    expect(spec.style.fillOpacity).toBe(map3dData.zones.kinds.mirror.fillOpacity)
    expect(spec.fillSquares).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
    ])
    expect(spec.outline).toEqual([
      [1, 1],
      [3, 1],
      [3, 3],
      [1, 3],
    ])
  })

  it('uses the default style (outline, no fill squares) for an unknown kind', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [{ kind: 'puddle', x: 1, y: 1, w: 2, h: 2 }])

    expect(specs).toHaveLength(1)
    const spec = specs[0]
    expect(spec.style.outline).toEqual(map3dData.zones.default.outline)
    expect(spec.style.outlineOpacity).toBe(map3dData.zones.default.outlineOpacity)
    expect(spec.style.fill).toBeUndefined()
    expect(spec.fillSquares).toEqual([])
    expect(spec.outline).toHaveLength(4)
  })

  it('skips phase-tagged areas', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [
      { kind: 'mirror', x: 1, y: 1, w: 2, h: 2, phase: 1 },
      { kind: 'portal', x: 2, y: 2, w: 2, h: 2, phase: 2 },
    ])
    expect(specs).toEqual([])
  })

  it('fills only in-bounds walkable squares outside the box for umbra on a 10-square map', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    expect(plan.n).toBe(10)

    const box = { x: 3, y: 3, w: 4, h: 4 }
    const specs = zoneLayout(plan, new Set(), [{ kind: 'umbra', ...box }])
    expect(specs).toHaveLength(1)

    const spec = specs[0]
    expect(spec.style.outside).toBe(true)
    expect(spec.fillSquares.length).toBeGreaterThan(0)

    const got = new Set(spec.fillSquares.map((s) => `${s.x},${s.y}`))
    for (let y = 0; y < plan.n; y++) {
      for (let x = 0; x < plan.n; x++) {
        const inside = x >= box.x && x < box.x + box.w && y >= box.y && y < box.y + box.h
        const walkable = ['floor', 'door', 'entry'].includes(plan.sq[y * plan.n + x].kind)
        expect(got.has(`${x},${y}`)).toBe(!inside && walkable)
      }
    }
  })

  it('resolves art and soft true with no outline for a meadow area', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [{ kind: 'meadow', x: 1, y: 1, w: 2, h: 2 }])

    expect(specs).toHaveLength(1)
    expect(specs[0].style.art).toBe(true)
    expect(specs[0].style.soft).toBe(true)
    expect(specs[0].outline).toEqual([])
    expect(specs[0].fillSquares).toHaveLength(4)
  })

  it('never includes squares in holes as fill squares', () => {
    const plan = makePlan(makeFlatLook())
    const holes = new Set(['1,1', '2,2'])
    const specs = zoneLayout(plan, holes, [{ kind: 'mirror', x: 1, y: 1, w: 2, h: 2 }])

    expect(specs).toHaveLength(1)
    expect(specs[0].fillSquares).toEqual([
      { x: 2, y: 1 },
      { x: 1, y: 2 },
    ])
  })

  it('clamps areas that extend partly off the map', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [
      { kind: 'mirror', x: -1, y: 1, w: 3, h: 2 },
      { kind: 'zenith', x: 4, y: 4, w: 5, h: 5 },
    ])

    expect(specs).toHaveLength(2)
    expect(specs[0].box).toEqual({ x: 0, y: 1, w: 2, h: 2 })
    expect(specs[0].outline).toEqual([
      [0, 1],
      [2, 1],
      [2, 3],
      [0, 3],
    ])
    // x = 0 is the west wall ring and must be skipped from fillSquares.
    expect(specs[0].fillSquares).toEqual([
      { x: 1, y: 1 },
      { x: 1, y: 2 },
    ])

    expect(specs[1].box).toEqual({ x: 4, y: 4, w: 2, h: 2 })
    expect(specs[1].outline).toEqual([
      [4, 4],
      [6, 4],
      [6, 6],
      [4, 6],
    ])
  })

  it('samples ellipse outlines at 32 points for portal areas', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [{ kind: 'portal', x: 1, y: 1, w: 2, h: 2 }])

    expect(specs).toHaveLength(1)
    expect(specs[0].outline).toHaveLength(32)
    for (const [px, py] of specs[0].outline) {
      expect(Math.hypot(px - 2, py - 2)).toBeCloseTo(1, 6)
    }
  })

  it('never uses Math.random', () => {
    expect(zonesText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('Zones', () => {
  it('builds without a DOM, places raised fill above plain floor fill, and disposes cleanly', () => {
    const plan = makePlan(makeFlatLook())
    let plainSq: { x: number; y: number } | null = null
    for (let y = 0; y < plan.n && !plainSq; y++) {
      for (let x = 0; x < plan.n && !plainSq; x++) {
        if (x >= 1 && x < 3 && y >= 1 && y < 3) continue
        if (plan.sq[y * plan.n + x].kind === 'floor') {
          plainSq = { x, y }
        }
      }
    }
    expect(plainSq).not.toBeNull()

    const areas: RoomLook['areas'] = [
      { kind: 'raised', x: 1, y: 1, w: 2, h: 2 },
      { kind: 'mirror', x: plainSq!.x, y: plainSq!.y, w: 1, h: 1 },
    ]
    const holes = applyAreaHeights(plan, areas)
    const specs = zoneLayout(plan, holes, areas)
    const zones = new Zones(specs, plan, {})

    const meshes = zones.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    // 2 fill meshes + 2 outline meshes
    expect(meshes).toHaveLength(4)
    for (const mesh of meshes) {
      expect(mesh.userData.noGBuffer).toBe(true)
      expect(mesh.renderOrder).toBeLessThan(9)
      const mat = mesh.material as THREE.MeshBasicMaterial
      expect(mat.transparent).toBe(true)
      expect(mat.depthWrite).toBe(false)
      expect(mat.toneMapped).toBe(false)
    }

    const fillMeshes = meshes.filter((m) => m.renderOrder === ZONES.renderOrder)
    expect(fillMeshes).toHaveLength(2)
    const raisedPos = fillMeshes[0].geometry.getAttribute('position')
    const plainPos = fillMeshes[1].geometry.getAttribute('position')

    let raisedMinY = Infinity
    for (let i = 0; i < raisedPos.count; i++) {
      raisedMinY = Math.min(raisedMinY, raisedPos.getY(i))
    }
    let plainMaxY = -Infinity
    for (let i = 0; i < plainPos.count; i++) {
      plainMaxY = Math.max(plainMaxY, plainPos.getY(i))
    }

    expect(raisedMinY).toBeCloseTo(3 + ZONES.lift, 6)
    expect(plainMaxY).toBeCloseTo(ZONES.lift, 6)
    expect(raisedMinY).toBeGreaterThan(plainMaxY)

    zones.setOpacity(0.5)
    expect((fillMeshes[0].material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(
      map3dData.zones.kinds.raised.fillOpacity * 0.5,
      6,
    )
    expect(zones.group.visible).toBe(true)

    zones.setOpacity(0)
    expect(zones.group.visible).toBe(false)

    expect(() => zones.dispose()).not.toThrow()
    expect(zones.group.children).toHaveLength(0)
  })
})
