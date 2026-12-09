import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { applyAreaHeights } from '../plan/areaHeights'
import { buildStone } from '../plan/build'
import type { Plan, Sq } from '../plan/layout'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { columnTopAt, type ColumnSurface } from './templates'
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

  it('lays out every area in the look, whatever its former phase field (the look is already the current phase)', () => {
    const plan = makePlan(makeFlatLook())
    const specs = zoneLayout(plan, new Set(), [
      { kind: 'mirror', x: 1, y: 1, w: 2, h: 2, phase: 1 },
      { kind: 'portal', x: 2, y: 2, w: 2, h: 2, phase: 2 },
    ])
    expect(specs).toHaveLength(2)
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

  it('merges five 1x1 chasm areas in a row into one closed 5x1 outline path', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const areas: RoomLook['areas'] = [
      { kind: 'chasm', x: 2, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 3, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 4, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 5, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 6, y: 4, w: 1, h: 1 },
    ]
    const specs = zoneLayout(plan, new Set(), areas)

    expect(specs).toHaveLength(5)
    expect(specs[0].outlinePaths).toEqual([
      {
        points: [
          [2, 4],
          [7, 4],
          [7, 5],
          [2, 5],
        ],
        closed: true,
      },
    ])
    for (let i = 1; i < 5; i++) {
      expect(specs[i].outlinePaths).toEqual([])
    }
  })

  it('merges two crossing chasm areas into a plus-shaped outline with no edges between hole squares', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const areas: RoomLook['areas'] = [
      { kind: 'chasm', x: 4, y: 2, w: 1, h: 4 },
      { kind: 'chasm', x: 2, y: 3, w: 4, h: 1 },
    ]
    const holes = new Set([
      '4,2',
      '4,3',
      '4,4',
      '4,5',
      '2,3',
      '3,3',
      '5,3',
    ])
    const specs = zoneLayout(plan, holes, areas)

    expect(specs).toHaveLength(2)
    expect(specs[1].outlinePaths).toEqual([])
    expect(specs[0].outlinePaths).toHaveLength(1)
    const path = specs[0].outlinePaths[0]
    expect(path.closed).toBe(true)
    expect(path.points).toEqual([
      [4, 2],
      [5, 2],
      [5, 3],
      [6, 3],
      [6, 4],
      [5, 4],
      [5, 6],
      [4, 6],
      [4, 4],
      [2, 4],
      [2, 3],
      [4, 3],
    ])

    // Verify no unit sub-segment lies between two hole squares.
    for (let i = 0; i < path.points.length; i++) {
      const [ax, ay] = path.points[i]
      const [bx, by] = path.points[(i + 1) % path.points.length]
      const dx = Math.sign(bx - ax)
      const dy = Math.sign(by - ay)
      const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay))
      for (let s = 0; s < steps; s++) {
        const ux = ax + dx * s
        const uy = ay + dy * s
        // Unit square to the right of directed edge (dx, dy) and to the left.
        const rightX = dx === 1 ? ux : dx === -1 ? ux - 1 : dy === 1 ? ux - 1 : ux
        const rightY = dx === 1 ? uy : dx === -1 ? uy - 1 : dy === 1 ? uy : uy - 1
        const leftX = dx === 1 ? ux : dx === -1 ? ux - 1 : dy === 1 ? ux : ux - 1
        const leftY = dx === 1 ? uy - 1 : dx === -1 ? uy : dy === 1 ? uy : uy - 1
        expect(holes.has(`${rightX},${rightY}`) && holes.has(`${leftX},${leftY}`)).toBe(false)
      }
    }
  })

  it('breaks a zone outline into open paths where it crosses a chasm trench of hole squares', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const areas: RoomLook['areas'] = [
      { kind: 'mirror', x: 2, y: 3, w: 3, h: 1 },
    ]
    const holes = new Set(['3,2', '3,3', '3,4'])
    const specs = zoneLayout(plan, holes, areas)

    expect(specs).toHaveLength(1)
    expect(specs[0].outlinePaths).toEqual([
      {
        points: [
          [4, 3],
          [5, 3],
          [5, 4],
          [4, 4],
        ],
        closed: false,
      },
      {
        points: [
          [3, 4],
          [2, 4],
          [2, 3],
          [3, 3],
        ],
        closed: false,
      },
    ])
  })

  it('keeps an overlapping non-hole area of a different kind as its own full rectangle', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const areas: RoomLook['areas'] = [
      { kind: 'chasm', x: 3, y: 3, w: 1, h: 1 },
      { kind: 'mirror', x: 2, y: 3, w: 3, h: 1 },
    ]
    const specs = zoneLayout(plan, new Set(['3,3']), areas)

    expect(specs).toHaveLength(2)
    expect(specs[0].outlinePaths).toEqual([
      {
        points: [
          [3, 3],
          [4, 3],
          [4, 4],
          [3, 4],
        ],
        closed: true,
      },
    ])
    expect(specs[1].outlinePaths).toEqual([
      {
        points: [
          [2, 3],
          [5, 3],
          [5, 4],
          [2, 4],
        ],
        closed: true,
      },
    ])
  })

  it('keeps a 32-point closed path for an ellipse and a 4-point closed path for a fractional rectangle', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const specs = zoneLayout(plan, new Set(), [
      { kind: 'portal', x: 1, y: 1, w: 2, h: 2 },
      { kind: 'mirror', x: 3.5, y: 2.5, w: 2, h: 2 },
    ])

    expect(specs).toHaveLength(2)
    expect(specs[0].outlinePaths).toHaveLength(1)
    expect(specs[0].outlinePaths[0].closed).toBe(true)
    expect(specs[0].outlinePaths[0].points).toHaveLength(32)
    expect(specs[0].outlinePaths[0].points).toEqual(specs[0].outline)

    expect(specs[1].outlinePaths).toEqual([
      {
        points: [
          [3.5, 2.5],
          [5.5, 2.5],
          [5.5, 4.5],
          [3.5, 4.5],
        ],
        closed: true,
      },
    ])
  })

  it('produces identical outlinePaths for repeated calls with the same input', () => {
    const plan = makePlan(makeFlatLook(1, 'medium'))
    const areas: RoomLook['areas'] = [
      { kind: 'chasm', x: 2, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 3, y: 4, w: 1, h: 1 },
      { kind: 'chasm', x: 3, y: 3, w: 1, h: 3 },
      { kind: 'mirror', x: 1, y: 4, w: 4, h: 1 },
    ]
    const holes = new Set(['2,4', '3,4', '3,3', '3,5'])
    const first = zoneLayout(plan, holes, areas)
    const second = zoneLayout(plan, holes, areas)

    expect(first.map((s) => s.outlinePaths)).toEqual(second.map((s) => s.outlinePaths))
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
    // 2 fill meshes + 2 outline meshes + the raised section's soft base shadow + its additive edge glow (round 4)
    expect(meshes).toHaveLength(6)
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

  it('builds one outline mesh per outlinePath on merged and split zones', () => {
    const plan = makePlan(makeFlatLook())
    const areas: RoomLook['areas'] = [
      { kind: 'chasm', x: 2, y: 1, w: 1, h: 1 },
      { kind: 'chasm', x: 2, y: 2, w: 1, h: 1 },
      { kind: 'chasm', x: 2, y: 3, w: 1, h: 1 },
      { kind: 'mirror', x: 1, y: 2, w: 3, h: 1 },
    ]
    const holes = new Set(['2,1', '2,2', '2,3'])
    const specs = zoneLayout(plan, holes, areas)
    const zones = new Zones(specs, plan, {})

    const meshes = zones.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    const fillMeshes = meshes.filter((m) => m.renderOrder === ZONES.renderOrder)
    const outlineMeshes = meshes.filter((m) => m.renderOrder === ZONES.renderOrder + 1)

    // 1 mirror fill mesh + 1 merged chasm outline mesh + 2 open mirror outline meshes.
    expect(fillMeshes).toHaveLength(1)
    expect(outlineMeshes).toHaveLength(3)
    expect(meshes).toHaveLength(4)

    // Open mirror outline segments do not wrap last-to-first: each 3-unit U-bend has 12 sampled
    // segments -> 13 vertex pairs (26 vertices) and 12 quads (72 indices).
    for (const openMesh of outlineMeshes.slice(1)) {
      const pos = openMesh.geometry.getAttribute('position')
      const idx = openMesh.geometry.getIndex()
      expect(pos.count).toBe(26)
      expect(idx?.count).toBe(72)
    }

    zones.dispose()
    expect(zones.group.children).toHaveLength(0)
  })

  it('adds ride attributes, patches materials, and keeps outlines above column tops when a surface is provided', () => {
    const look = makeFlatLook(1, 'medium')
    const areas: RoomLook['areas'] = [
      { kind: 'raised', x: 2, y: 2, w: 2, h: 2 },
      { kind: 'mirror', x: 5, y: 5, w: 2, h: 2 },
      { kind: 'meadow', x: 5, y: 2, w: 2, h: 2 },
    ]
    const lookWithAreas: RoomLook = { ...look, areas }
    const stone = buildStone(lookWithAreas)
    const surface: ColumnSurface = { cells: stone.cells, tops: stone.tops }
    const specs = zoneLayout(stone.plan, stone.holes, areas)

    const zonesWithSurface = new Zones(specs, stone.plan, {}, surface)
    const surfaceMeshes = zonesWithSurface.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(surfaceMeshes.length).toBeGreaterThan(0)

    const outlineMeshes = surfaceMeshes.filter((m) => m.renderOrder === ZONES.renderOrder + 1)
    expect(outlineMeshes.length).toBeGreaterThan(0)

    for (const mesh of surfaceMeshes) {
      const pos = mesh.geometry.getAttribute('position')
      const rideCell = mesh.geometry.getAttribute('aRideCell')
      const rideBase = mesh.geometry.getAttribute('aRideBase')
      expect(rideCell).toBeDefined()
      expect(rideBase).toBeDefined()
      expect(rideCell.count).toBe(pos.count)
      expect(rideBase.count).toBe(pos.count)
      for (let i = 0; i < rideCell.count; i++) {
        expect(rideCell.getX(i)).toBeGreaterThan(0)
      }
      expect((mesh.material as THREE.MeshBasicMaterial).customProgramCacheKey()).toContain('column-ride')
    }

    // On a floor plan with varying column tops (including a column standing above its square at 0.2),
    // every outline vertex y stays >= the nearest column top and carries positive ride attributes.
    const n = 10
    const sq: Sq[] = Array.from({ length: n * n }, () => ({
      kind: 'floor' as const,
      h: 0,
      top: 0,
      arch: false,
    }))
    const floorPlan: Plan = {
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
    const floorCells: ColumnSurface['cells'][number][] = []
    const floorTops: number[] = []
    let cellId = 0
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const cx = gx - n * 0.5 + 0.5
        const cz = gy - n * 0.5 + 0.5
        floorCells.push({
          i: cellId,
          x: cx,
          z: cz,
          sx: gx,
          poly: [
            [cx - 0.5, cz - 0.5],
            [cx + 0.5, cz - 0.5],
            [cx + 0.5, cz + 0.5],
            [cx - 0.5, cz + 0.5],
          ],
        })
        floorTops.push(gx === 5 && gy === 5 ? 0.2 : ((gx + gy) % 3) * 0.015)
        cellId++
      }
    }
    const bumpSurface: ColumnSurface = { cells: floorCells, tops: floorTops }
    const bumpSpecs = zoneLayout(floorPlan, new Set(), [{ kind: 'mirror', x: 4, y: 4, w: 2, h: 2 }])
    const bumpZones = new Zones(bumpSpecs, floorPlan, {}, bumpSurface)
    const bumpMeshes = bumpZones.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    const bumpOutlines = bumpMeshes.filter((m) => m.renderOrder === ZONES.renderOrder + 1)
    expect(bumpOutlines).toHaveLength(1)
    const bumpPos = bumpOutlines[0].geometry.getAttribute('position')
    const bumpRideCell = bumpOutlines[0].geometry.getAttribute('aRideCell')
    let sawElevated = false
    for (let i = 0; i < bumpPos.count; i++) {
      const vx = bumpPos.getX(i)
      const vy = bumpPos.getY(i)
      const vz = bumpPos.getZ(i)
      const colTop = columnTopAt(bumpSurface, vx, vz)
      expect(vy).toBeGreaterThanOrEqual(colTop - 1e-6)
      expect(bumpRideCell.getX(i)).toBeGreaterThan(0)
      if (colTop >= 0.19) {
        sawElevated = true
        expect(vy).toBeGreaterThanOrEqual(0.2 + 0.005 + ZONES.lift * 1.5 - 1e-6)
      }
    }
    expect(sawElevated).toBe(true)

    // Without a surface, zone meshes carry no aRideCell / aRideBase attributes.
    const zonesNoSurface = new Zones(specs, stone.plan, {})
    const plainMeshes = zonesNoSurface.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(plainMeshes.length).toBe(surfaceMeshes.length)
    for (const mesh of plainMeshes) {
      expect(mesh.geometry.getAttribute('aRideCell')).toBeUndefined()
      expect(mesh.geometry.getAttribute('aRideBase')).toBeUndefined()
    }

    zonesWithSurface.dispose()
    bumpZones.dispose()
    zonesNoSurface.dispose()
  })

  it('does not spike zone outlines onto encroaching wall columns near walls and drops ride on wall squares', () => {
    const n = 10
    const sq: Sq[] = Array.from({ length: n * n }, (_, idx) => {
      const y = Math.floor(idx / n)
      return y === 0
        ? { kind: 'wall' as const, h: 0, top: 5.0, arch: false }
        : { kind: 'floor' as const, h: 0, top: 0, arch: false }
    })
    const plan: Plan = {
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
    const wallTop = 5.0
    const floorTop = 0.05
    // Wall cell (0) sits in row 0 just north of z = -4, nearer to floor outline z = -3.9
    // than floor cell (1) at z = -3.4.
    const surface: ColumnSurface = {
      cells: [
        { i: 0, x: 0, z: -4.05, sx: 5, poly: [[-5, -5], [5, -5], [5, -3.9], [-5, -3.9]] },
        { i: 1, x: 0, z: -3.4, sx: 5, poly: [[-5, -3.9], [5, -3.9], [5, 5], [-5, 5]] },
      ],
      tops: [wallTop, floorTop],
      wall: [1, 0],
    }

    // Zone beside the north wall: outline at y = 1.1 (z = -3.9) stays at floor height, not wall top.
    const specs = zoneLayout(plan, new Set(), [{ kind: 'mirror', x: 4, y: 1.1, w: 2, h: 2 }])
    const zones = new Zones(specs, plan, {}, surface)
    const meshes = zones.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    const outlineMeshes = meshes.filter((m) => m.renderOrder === ZONES.renderOrder + 1)
    expect(outlineMeshes).toHaveLength(1)

    const pos = outlineMeshes[0].geometry.getAttribute('position')
    const rideCell = outlineMeshes[0].geometry.getAttribute('aRideCell')
    const rideBase = outlineMeshes[0].geometry.getAttribute('aRideBase')
    const maxFloorOutlineY = floorTop + 0.005 + ZONES.lift * 1.5 + 1e-6
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeLessThanOrEqual(maxFloorOutlineY)
      expect(rideCell.getX(i)).toBe(2)
      expect(rideBase.getX(i)).toBeCloseTo(floorTop, 6)
    }

    // Zone crossing onto wall row 0 keeps wall-square vertices at square height with aRideCell = 0.
    const wallSpecs = zoneLayout(plan, new Set(), [{ kind: 'mirror', x: 4, y: 0.5, w: 2, h: 2 }])
    const wallZones = new Zones(wallSpecs, plan, {}, surface)
    const wallOutlines = wallZones.group.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === ZONES.renderOrder + 1,
    )
    expect(wallOutlines).toHaveLength(1)
    const wallPos = wallOutlines[0].geometry.getAttribute('position')
    const wallRide = wallOutlines[0].geometry.getAttribute('aRideCell')
    let sawWallZero = false
    let sawFloorRide = false
    for (let i = 0; i < wallPos.count; i++) {
      expect(wallPos.getY(i)).toBeLessThanOrEqual(maxFloorOutlineY)
      if (wallPos.getZ(i) < -4.2) {
        sawWallZero = true
        expect(wallRide.getX(i)).toBe(0)
      } else if (wallPos.getZ(i) > -3.8) {
        sawFloorRide = true
        expect(wallRide.getX(i)).toBe(2)
      }
    }
    expect(sawWallZero).toBe(true)
    expect(sawFloorRide).toBe(true)

    zones.dispose()
    wallZones.dispose()
  })
})

describe('Zones raised sections and pits read from above', () => {
  const raised = map3dData.zones.kinds.raised as {
    outline: number[]
    outlineOpacity: number
    fill?: number[]
    fillOpacity?: number
    baseShadow?: { width: number; opacity: number; color: number[]; bias?: { dir: number[]; boost: number; fade: number } }
    edgeGlow?: { width: number; opacity: number; color: number[] }
  }
  const pit = map3dData.zones.kinds.pit as { outlineOpacity: number; fill: number[]; fillOpacity: number; sunk?: boolean }

  it('keeps only a faint cool wash and a gold outline on raised sections, with no heavy tan fill', () => {
    // The old fill was gold at 0.18, which blends to a flat tan in linear light.
    expect(raised.fillOpacity ?? 0).toBeLessThanOrEqual(0.06)
    if (raised.fill) {
      // Cool and pale, not the warm gold of the outline.
      expect(raised.fill[2]).toBeGreaterThanOrEqual(raised.fill[0])
    }
    // The outline stays the gold of the palette.
    expect(raised.outline[0]).toBeGreaterThan(raised.outline[2])
    expect(raised.outlineOpacity).toBeGreaterThan(0.5)
  })

  it('adds a soft dark contact shadow on the floor round a raised section, darkest at its foot', () => {
    const look: RoomLook = { ...makeFlatLook(3, 'medium'), areas: [{ kind: 'raised', x: 4, y: 4, w: 2, h: 2 }] }
    const stone = buildStone(look)
    const specs = zoneLayout(stone.plan, stone.holes, look.areas)
    const zones = new Zones(specs, stone.plan, {})
    const shadow = zones.group.children.find((c): c is THREE.Mesh => c.name === 'zone-base-shadow')!
    expect(shadow).toBeDefined()
    // Drawn under the fill and outline, never picked.
    expect(shadow.renderOrder).toBeLessThan(ZONES.renderOrder)
    expect(shadow.raycast).not.toBe(THREE.Mesh.prototype.raycast)
    const pos = shadow.geometry.getAttribute('position')
    const col = shadow.geometry.getAttribute('color')
    expect(col.itemSize).toBe(4)
    const half = stone.plan.n / 2
    const area = { x0: 4 - half, x1: 6 - half, z0: 4 - half, z1: 6 - half }
    let dark = 0
    let clear = 0
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      // On the floor beside the section, not up on its top (height 3).
      expect(pos.getY(i)).toBeLessThan(1)
      const outside = x <= area.x0 + 1e-4 || x >= area.x1 - 1e-4 || z <= area.z0 + 1e-4 || z >= area.z1 - 1e-4
      expect(outside).toBe(true)
      if (col.getW(i) > 0) dark++
      else clear++
    }
    expect(dark).toBeGreaterThan(0)
    expect(clear).toBe(dark)
    // Foot opacity is as in data; the colour is near black, never warm.
    let maxAlpha = 0
    for (let i = 0; i < col.count; i++) maxAlpha = Math.max(maxAlpha, col.getW(i))
    expect(maxAlpha).toBeCloseTo(raised.baseShadow!.opacity, 6)
    expect(col.getX(0)).toBeLessThan(0.05)
    // The strip stays within its width of the area.
    for (let i = 0; i < pos.count; i++) {
      const dx = Math.max(area.x0 - pos.getX(i), 0, pos.getX(i) - area.x1)
      const dz = Math.max(area.z0 - pos.getZ(i), 0, pos.getZ(i) - area.z1)
      expect(Math.hypot(dx, dz)).toBeLessThanOrEqual(raised.baseShadow!.width * (1 + (raised.baseShadow!.bias?.boost ?? 0)) * 1.5 + 1e-6)
    }
    zones.dispose()
    expect(zones.group.children).toHaveLength(0)
  })

  it('round 4: the shadow is wider and darker on the south and east sides than on the north and west, all from data', () => {
    const bias = raised.baseShadow!.bias!
    expect(bias).toBeDefined()
    expect(bias.dir[0]).toBeGreaterThan(0)
    expect(bias.dir[1]).toBeGreaterThan(0)
    const look: RoomLook = { ...makeFlatLook(3, 'medium'), areas: [{ kind: 'raised', x: 4, y: 4, w: 2, h: 2 }] }
    const stone = buildStone(look)
    const zones = new Zones(zoneLayout(stone.plan, stone.holes, look.areas), stone.plan, {})
    const shadow = zones.group.children.find((c): c is THREE.Mesh => c.name === 'zone-base-shadow')!
    const pos = shadow.geometry.getAttribute('position')
    const col = shadow.geometry.getAttribute('color')
    const half = stone.plan.n / 2
    const cx = 5 - half
    const cz = 5 - half
    // The strip is made of vertex pairs: a foot vertex (carrying the alpha) then its clear outer vertex.
    const reach = (pick: (x: number, z: number) => boolean): { out: number; alpha: number } => {
      let out = 0
      let alpha = 0
      for (let i = 0; i + 1 < pos.count; i += 2) {
        const x = pos.getX(i + 1)
        const z = pos.getZ(i + 1)
        if (!pick(x, z)) continue
        out = Math.max(out, Math.hypot(x - pos.getX(i), z - pos.getZ(i)))
        alpha = Math.max(alpha, col.getW(i))
      }
      return { out, alpha }
    }
    const east = reach((x, z) => x > cx + 1 && Math.abs(z - cz) < 0.5)
    const south = reach((x, z) => z > cz + 1 && Math.abs(x - cx) < 0.5)
    const west = reach((x, z) => x < cx - 1 && Math.abs(z - cz) < 0.5)
    const north = reach((x, z) => z < cz - 1 && Math.abs(x - cx) < 0.5)
    for (const lit of [west, north]) {
      expect(east.out).toBeGreaterThan(lit.out)
      expect(south.out).toBeGreaterThan(lit.out)
      expect(east.alpha).toBeGreaterThan(lit.alpha)
      expect(south.alpha).toBeGreaterThan(lit.alpha)
    }
    zones.dispose()
  })

  it('round 4: a raised section gets a soft additive gold glow just inside its outline, on its top', () => {
    const glow = raised.edgeGlow!
    expect(glow).toBeDefined()
    expect(glow.color[0]).toBeGreaterThan(glow.color[2])
    const look: RoomLook = { ...makeFlatLook(3, 'medium'), areas: [{ kind: 'raised', x: 4, y: 4, w: 2, h: 2 }] }
    const stone = buildStone(look)
    const zones = new Zones(zoneLayout(stone.plan, stone.holes, look.areas), stone.plan, {})
    const mesh = zones.group.children.find((c): c is THREE.Mesh => c.name === 'zone-edge-glow')!
    expect(mesh).toBeDefined()
    const mat = mesh.material as THREE.MeshBasicMaterial
    expect(mat.blending).toBe(THREE.AdditiveBlending)
    expect(mat.depthWrite).toBe(false)
    expect(mesh.raycast).not.toBe(THREE.Mesh.prototype.raycast)
    const pos = mesh.geometry.getAttribute('position')
    const col = mesh.geometry.getAttribute('color')
    const half = stone.plan.n / 2
    const area = { x0: 4 - half, x1: 6 - half, z0: 4 - half, z1: 6 - half }
    let maxAlpha = 0
    for (let i = 0; i < pos.count; i++) {
      // On the raised top (height 3), within the section's footprint.
      expect(pos.getY(i)).toBeGreaterThan(2.9)
      expect(pos.getX(i)).toBeGreaterThanOrEqual(area.x0 - 1e-4)
      expect(pos.getX(i)).toBeLessThanOrEqual(area.x1 + 1e-4)
      expect(pos.getZ(i)).toBeGreaterThanOrEqual(area.z0 - 1e-4)
      expect(pos.getZ(i)).toBeLessThanOrEqual(area.z1 + 1e-4)
      maxAlpha = Math.max(maxAlpha, col.getW(i))
    }
    expect(maxAlpha).toBeCloseTo(glow.opacity, 6)
    expect(glow.opacity).toBeLessThanOrEqual(0.6)
    zones.dispose()
  })

  it('draws a raised section outline as a thin gold line, thinner than the default ribbon, and keeps other kinds at the default width', () => {
    const thin = (map3dData.zones.kinds.raised as { outlineWidth?: number }).outlineWidth!
    expect(thin).toBeGreaterThan(0)
    expect(thin).toBeLessThan(ZONES.outlineWidth)
    const ribbonWidth = (kind: string): number => {
      const look: RoomLook = { ...makeFlatLook(3, 'medium'), areas: [{ kind, x: 4, y: 4, w: 2, h: 2 }] }
      const stone = buildStone(look)
      const zones = new Zones(zoneLayout(stone.plan, stone.holes, look.areas), stone.plan, {})
      const outline = zones.group.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === ZONES.renderOrder + 1)!
      const pos = outline.geometry.getAttribute('position')
      // Vertices come in pairs either side of the line: the narrowest pair is the ribbon width.
      let min = Infinity
      for (let i = 0; i + 1 < pos.count; i += 2) {
        min = Math.min(min, Math.hypot(pos.getX(i) - pos.getX(i + 1), pos.getZ(i) - pos.getZ(i + 1)))
      }
      zones.dispose()
      return min
    }
    expect(ribbonWidth('raised')).toBeCloseTo(thin, 4)
    expect(ribbonWidth('pit')).toBeCloseTo(ZONES.outlineWidth, 4)
  })

  it('paints the dropped squares of a pit with a dark fill at their lowered height, and softens its outline', () => {
    expect(pit.sunk).toBe(true)
    expect(pit.outlineOpacity).toBeLessThanOrEqual(0.5)
    const look: RoomLook = { ...makeFlatLook(3, 'medium'), areas: [{ kind: 'pit', x: 4, y: 4, w: 2, h: 2 }] }
    const stone = buildStone(look)
    const dropped = stone.plan.sq.filter((s) => s.kind === 'drop')
    expect(dropped).toHaveLength(4)
    const specs = zoneLayout(stone.plan, stone.holes, look.areas)
    expect(specs[0].fillSquares).toHaveLength(4)
    const zones = new Zones(specs, stone.plan, {})
    const fill = zones.group.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === ZONES.renderOrder)!
    expect(fill).toBeDefined()
    const pos = fill.geometry.getAttribute('position')
    const floorH = dropped[0].h
    expect(floorH).toBeLessThan(0)
    for (let i = 0; i < pos.count; i++) expect(pos.getY(i)).toBeCloseTo(floorH + ZONES.lift, 6)
    const mat = fill.material as THREE.MeshBasicMaterial
    expect(mat.opacity).toBeCloseTo(pit.fillOpacity, 6)
    // Dark: every channel of the fill is near black.
    expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThan(0.05)
    zones.dispose()
  })

  it('leaves other zones without a base shadow, and non-sunk zones off dropped squares', () => {
    expect(Object.entries(map3dData.zones.kinds).filter(([, v]) => 'baseShadow' in v).map(([k]) => k)).toEqual(['raised'])
    expect(Object.entries(map3dData.zones.kinds).filter(([, v]) => 'sunk' in v).map(([k]) => k)).toEqual(['pit'])
  })
})
