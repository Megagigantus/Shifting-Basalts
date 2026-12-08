import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { SpellTemplate } from '../../rules/rooms'
import { LINE_WIDTH_FEET } from '../../rules/templates'
import type { Plan, Sq } from '../plan/layout'
import { pointUnderRay } from './picking'
import {
  buildColumnFillGeometry,
  columnIndexAt,
  columnTopAt,
  type ColumnSurface,
  drapeOutline,
  FILL_LIFT_FACTOR,
  surfaceHeightAt,
  TEMPLATE_STROKE_RENDER_ORDER,
  TEMPLATES,
  templateOutline,
  Templates,
} from './templates'

function makePlanGrid(n = 10, overrides?: Map<string, Partial<Sq>>): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, (_, idx) => {
    const x = idx % n
    const y = Math.floor(idx / n)
    const patch = overrides?.get(`${x},${y}`)
    return { kind: 'floor', h: 0, top: 0, arch: false, ...patch }
  })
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

/** Reference 2D SVG rotate(angle cx cy) math matching BattleBoard.tsx (y down, clockwise). */
function svgRotate(cx: number, cy: number, angleDeg: number, px: number, py: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180
  const dx = px - cx
  const dy = py - cy
  return [
    cx + dx * Math.cos(rad) - dy * Math.sin(rad),
    cy + dx * Math.sin(rad) + dy * Math.cos(rad),
  ]
}

function expectPointsClose(actual: readonly [number, number][], expected: readonly [number, number][]) {
  expect(actual).toHaveLength(expected.length)
  for (let i = 0; i < expected.length; i++) {
    expect(actual[i][0]).toBeCloseTo(expected[i][0], 6)
    expect(actual[i][1]).toBeCloseTo(expected[i][1], 6)
  }
}

describe('templateOutline', () => {
  const lineW = LINE_WIDTH_FEET / 5

  it('matches 2D circle geometry around (x, y) across angles', () => {
    for (const angle of [0, 90, 45]) {
      const tpl: SpellTemplate = { id: 'c1', shape: 'circle', size: 20, x: 4.5, y: 5.5, angle }
      const pts = templateOutline(tpl, lineW, 32)
      expect(pts).toHaveLength(33)
      expect(pts[0]).toEqual(pts[pts.length - 1])
      for (const [px, py] of pts) {
        expect(Math.hypot(px - tpl.x, py - tpl.y)).toBeCloseTo(4, 6)
      }
    }
  })

  it('matches 2D cube geometry at angles 0, 90, 45', () => {
    for (const angle of [0, 90, 45]) {
      const tpl: SpellTemplate = { id: 'q1', shape: 'cube', size: 15, x: 5, y: 4, angle }
      const len = 3
      const h = len / 2
      const expected: [number, number][] = [
        svgRotate(tpl.x, tpl.y, angle, tpl.x - h, tpl.y - h),
        svgRotate(tpl.x, tpl.y, angle, tpl.x + h, tpl.y - h),
        svgRotate(tpl.x, tpl.y, angle, tpl.x + h, tpl.y + h),
        svgRotate(tpl.x, tpl.y, angle, tpl.x - h, tpl.y + h),
      ]
      expected.push([...expected[0]] as [number, number])
      expectPointsClose(templateOutline(tpl, lineW, 32), expected)
    }
  })

  it('matches 2D line geometry at angles 0, 90, 45', () => {
    for (const angle of [0, 90, 45]) {
      const tpl: SpellTemplate = { id: 'l1', shape: 'line', size: 30, x: 2, y: 6, angle }
      const len = 6
      const hw = lineW / 2
      const expected: [number, number][] = [
        svgRotate(tpl.x, tpl.y, angle, tpl.x, tpl.y - hw),
        svgRotate(tpl.x, tpl.y, angle, tpl.x + len, tpl.y - hw),
        svgRotate(tpl.x, tpl.y, angle, tpl.x + len, tpl.y + hw),
        svgRotate(tpl.x, tpl.y, angle, tpl.x, tpl.y + hw),
      ]
      expected.push([...expected[0]] as [number, number])
      expectPointsClose(templateOutline(tpl, lineW, 32), expected)
    }
  })

  it('matches 2D cone geometry at angles 0, 90, 45', () => {
    for (const angle of [0, 90, 45]) {
      const tpl: SpellTemplate = { id: 'k1', shape: 'cone', size: 20, x: 3.5, y: 4.5, angle }
      const len = 4
      const expected: [number, number][] = [
        [tpl.x, tpl.y],
        svgRotate(tpl.x, tpl.y, angle, tpl.x + len, tpl.y - len / 2),
        svgRotate(tpl.x, tpl.y, angle, tpl.x + len, tpl.y + len / 2),
        [tpl.x, tpl.y],
      ]
      expectPointsClose(templateOutline(tpl, lineW, 32), expected)
    }
  })

  it('returns an empty outline for unknown shapes', () => {
    const tpl: SpellTemplate = { id: 'u1', shape: 'ellipse', size: 15, x: 5, y: 5, angle: 0 }
    expect(templateOutline(tpl, lineW, 32)).toEqual([])
  })
})

describe('drapeOutline', () => {
  it('resamples along segments, steps onto raised blocks, and keeps walls at base h', () => {
    const plan = makePlanGrid(
      10,
      new Map([
        ['4,4', { kind: 'block', h: 0, top: 2.5 }],
        ['5,4', { kind: 'wall', h: 1, top: 4.2 }],
      ]),
    )
    const outline = templateOutline({ id: 'l1', shape: 'line', size: 20, x: 2.5, y: 4.5, angle: 0 }, 0.5, 32)
    const draped = drapeOutline(outline, plan, 0.25)

    // Line of length 4 + width 0.5 (inside row 4) -> perimeter 9, sampled every 0.25 -> > 30 points.
    expect(draped.length).toBeGreaterThan(30)
    expect(draped[0]).toEqual(draped[draped.length - 1])

    // Points over floor (sx in [2.5, 4)): world x in [-2.5, -1)
    const floorPts = draped.filter(([wx]) => wx >= -2.5 && wx < -1.05)
    // Points over block (4,4) (sx in [4, 5)): world x in [-1, 0)
    const blockPts = draped.filter(([wx]) => wx >= -0.95 && wx < -0.05)
    // Points over wall (5,4) (sx in [5, 6)): world x in [0, 1)
    const wallPts = draped.filter(([wx]) => wx >= 0.05 && wx < 0.95)

    expect(floorPts.length).toBeGreaterThan(0)
    expect(blockPts.length).toBeGreaterThan(0)
    expect(wallPts.length).toBeGreaterThan(0)

    const lift = map3dData.templates.lift
    for (const [, wy] of floorPts) expect(wy).toBeCloseTo(lift, 6)
    for (const [, wy] of blockPts) expect(wy).toBeCloseTo(2.5 + lift, 6)
    for (const [, wy] of wallPts) expect(wy).toBeCloseTo(1 + lift, 6)
    for (const [, wy] of draped) expect(wy).toBeLessThanOrEqual(2.5 + lift + 1e-6)
  })

  it('uses custom heightAt callback when provided', () => {
    const plan = makePlanGrid(10)
    const outline = templateOutline({ id: 'c1', shape: 'cube', size: 10, x: 5, y: 5, angle: 0 }, 0.5, 32)
    const lift = 0.04
    const heightAt = (sx: number, sy: number) => sx * 0.5 + sy * 0.25
    const draped = drapeOutline(outline, plan, 0.5, lift, heightAt)

    expect(draped.length).toBeGreaterThan(4)
    const half = plan.n * 0.5
    for (const [wx, wy, wz] of draped) {
      expect(wy).toBeCloseTo(heightAt(wx + half, wz + half) + lift, 6)
    }
  })
})

describe('surfaceHeightAt', () => {
  it('uses base h for walls and void/drop, max(h, top) for blocks, and stairRise on stairs', () => {
    const plan: Plan = {
      ...makePlanGrid(
        10,
        new Map([
          ['1,1', { kind: 'wall', h: 0.5, top: 5.2 }],
          ['2,1', { kind: 'block', h: 0, top: 2.5 }],
          ['3,1', { kind: 'void', h: -12, top: -12 }],
          ['4,1', { kind: 'drop', h: -4, top: -4 }],
          ['5,1', { kind: 'floor', h: 1, top: 1, stair: true }],
        ]),
      ),
      stairRise: (wx) => (wx >= 0 && wx < 1 ? 1.4 : null),
    }

    expect(surfaceHeightAt(plan, 1.5, 1.5)).toBeCloseTo(0.5, 6)
    expect(surfaceHeightAt(plan, 2.5, 1.5)).toBeCloseTo(2.5, 6)
    expect(surfaceHeightAt(plan, 3.5, 1.5)).toBeCloseTo(-12, 6)
    expect(surfaceHeightAt(plan, 4.5, 1.5)).toBeCloseTo(-4, 6)
    expect(surfaceHeightAt(plan, 5.5, 1.5)).toBeCloseTo(1.4, 6)
  })
})

describe('Templates Three.js builder', () => {
  it('adds, preserves unchanged, updates moved, and removes templates by id', () => {
    const plan = makePlanGrid(10)
    const templates = new Templates()
    const t1: SpellTemplate = { id: 'tpl-1', shape: 'circle', size: 15, x: 3, y: 4, angle: 0 }
    const t2: SpellTemplate = { id: 'tpl-2', shape: 'cube', size: 10, x: 6, y: 6, angle: 45 }

    templates.setTemplates([t1, t2], 10, plan, true)
    expect(templates.group.children).toHaveLength(2)
    const g1Initial = templates.group.getObjectByName('template:tpl-1')
    const g2Initial = templates.group.getObjectByName('template:tpl-2')
    expect(g1Initial).toBeDefined()
    expect(g2Initial).toBeDefined()

    // Re-applying identical data must not rebuild either group.
    templates.setTemplates([{ ...t1 }, { ...t2 }], 10, plan, true)
    expect(templates.group.getObjectByName('template:tpl-1')).toBe(g1Initial)
    expect(templates.group.getObjectByName('template:tpl-2')).toBe(g2Initial)

    // Moving t1 and removing t2 + adding t3 keeps nothing stale and rebuilds only t1.
    const t1Moved: SpellTemplate = { ...t1, x: 3.5 }
    const t3: SpellTemplate = { id: 'tpl-3', shape: 'cone', size: 15, x: 2, y: 2, angle: 90 }
    templates.setTemplates([t1Moved, t3], 10, plan, true)
    expect(templates.group.children).toHaveLength(2)
    expect(templates.group.getObjectByName('template:tpl-1')).not.toBe(g1Initial)
    expect(templates.group.getObjectByName('template:tpl-2')).toBeUndefined()
    expect(templates.group.getObjectByName('template:tpl-3')).toBeDefined()

    templates.dispose()
  })

  it('draws and picks handles only when editable, and omits handles when not editable', () => {
    const plan = makePlanGrid(10)
    const templates = new Templates()
    const t1: SpellTemplate = { id: 'tpl-1', shape: 'circle', size: 20, x: 5, y: 5, angle: 0 }

    // Non-editable (player/table): no handle group and pickHandle returns null.
    templates.setTemplates([t1], 10, plan, false)
    const groupReadOnly = templates.group.getObjectByName('template:tpl-1')!
    expect(groupReadOnly.getObjectByName('template-handle:tpl-1')).toBeUndefined()

    const rayDown = new THREE.Raycaster(new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -1, 0))
    expect(templates.pickHandle(rayDown)).toBeNull()

    // Editable (DM): handle appears at origin (world 0, y, 0 for (5, 5) on 10x10) and is pickable.
    templates.setTemplates([t1], 10, plan, true)
    const handleGroup = groupReadOnly.getObjectByName('template-handle:tpl-1')!
    expect(handleGroup).toBeDefined()
    expect(handleGroup.position.x).toBeCloseTo(0, 6)
    expect(handleGroup.position.z).toBeCloseTo(0, 6)
    expect(handleGroup.position.y).toBeGreaterThanOrEqual(TEMPLATES.lift)
    expect(templates.pickHandle(rayDown)).toBe('tpl-1')

    // Ray missing the handle returns null.
    const rayMiss = new THREE.Raycaster(new THREE.Vector3(3, 10, 3), new THREE.Vector3(0, -1, 0))
    expect(templates.pickHandle(rayMiss)).toBeNull()

    // Toggling back to non-editable removes the handle cleanly.
    templates.setTemplates([t1], 10, plan, false)
    expect(groupReadOnly.getObjectByName('template-handle:tpl-1')).toBeUndefined()
    expect(templates.pickHandle(rayDown)).toBeNull()

    templates.dispose()
  })

  it('keeps wall crossings at base h in both fill and outline without spiking onto wall tops', () => {
    const plan = makePlanGrid(
      10,
      new Map([
        ['4,4', { kind: 'block', h: 0, top: 2.0 }],
        ['5,4', { kind: 'wall', h: 0, top: 5.5 }],
      ]),
    )
    const templates = new Templates()
    // Line spans sx in [2.5, 6.5] and sy in [3.75, 4.75], so its sy=4.75 edge and fill cross wall (5,4).
    const tpl: SpellTemplate = { id: 'wall-cross', shape: 'line', size: 20, x: 2.5, y: 4.25, angle: 0 }
    templates.setTemplates([tpl], 10, plan, false)

    const group = templates.group.getObjectByName('template:wall-cross')!
    const meshes = group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(2)

    const maxAllowedY = 2.0 + TEMPLATES.lift + 1e-6
    for (const mesh of meshes) {
      const pos = mesh.geometry.getAttribute('position')
      expect(pos.count).toBeGreaterThan(0)
      let sawWallSample = false
      for (let i = 0; i < pos.count; i++) {
        const wx = pos.getX(i)
        const wy = pos.getY(i)
        const wz = pos.getZ(i)
        expect(wy).toBeLessThanOrEqual(maxAllowedY)
        // Wall square (5,4) spans world x in [0, 1), z in [-1, 0).
        if (wx > 0.05 && wx < 0.95 && wz > -0.95 && wz < -0.05) {
          sawWallSample = true
          expect(wy).toBeLessThanOrEqual(TEMPLATES.lift + 1e-6)
        }
      }
      expect(sawWallSample).toBe(true)
    }

    templates.dispose()
  })

  it('follows a raised block in fill cells and keeps all fill cells inside the shape', () => {
    const plan = makePlanGrid(
      10,
      new Map([['5,5', { kind: 'block', h: 0, top: 2.5 }]]),
    )
    const templates = new Templates()
    const circleTpl: SpellTemplate = { id: 'fill-circle', shape: 'circle', size: 20, x: 5, y: 5, angle: 0 }
    const cubeTpl: SpellTemplate = { id: 'fill-cube', shape: 'cube', size: 15, x: 5, y: 5, angle: 35 }
    templates.setTemplates([circleTpl, cubeTpl], 10, plan, false)

    const circleGroup = templates.group.getObjectByName('template:fill-circle')!
    const circleFill = circleGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === 9,
    )!
    expect(circleFill).toBeDefined()
    const circlePos = circleFill.geometry.getAttribute('position')

    const blockYs: number[] = []
    const floorYs: number[] = []
    for (let i = 0; i < circlePos.count; i++) {
      const wx = circlePos.getX(i)
      const wy = circlePos.getY(i)
      const wz = circlePos.getZ(i)
      // Circle radius is 20 / 5 = 4 squares around world (0, 0).
      expect(Math.hypot(wx, wz)).toBeLessThanOrEqual(4 + 1e-5)
      if (wx > 0.05 && wx < 0.95 && wz > 0.05 && wz < 0.95) {
        blockYs.push(wy)
      } else if (wx < -0.05 || wx > 1.05 || wz < -0.05 || wz > 1.05) {
        floorYs.push(wy)
      }
    }
    expect(blockYs.length).toBeGreaterThan(0)
    expect(floorYs.length).toBeGreaterThan(0)
    const minBlockY = Math.min(...blockYs)
    const maxFloorY = Math.max(...floorYs)
    expect(minBlockY).toBeGreaterThan(maxFloorY + 2.0)

    const cubeGroup = templates.group.getObjectByName('template:fill-cube')!
    const cubeFill = cubeGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === 9,
    )!
    const cubePos = cubeFill.geometry.getAttribute('position')
    const rad = (-35 * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const cubeHalf = 15 / 5 / 2
    for (let i = 0; i < cubePos.count; i++) {
      const wx = cubePos.getX(i)
      const wz = cubePos.getZ(i)
      const lx = wx * cos - wz * sin
      const lz = wx * sin + wz * cos
      expect(Math.abs(lx)).toBeLessThanOrEqual(cubeHalf + 1e-5)
      expect(Math.abs(lz)).toBeLessThanOrEqual(cubeHalf + 1e-5)
    }

    templates.dispose()
  })
})

describe('pointUnderRay', () => {
  it('returns fractional square coords on floor and raised column tops', () => {
    const plan = makePlanGrid(10, new Map([['4,4', { kind: 'block', h: 0, top: 2.5 }]]))

    // Straight down onto (2.25, 3.75) -> world (-2.75, y, -1.25)
    const floorHit = pointUnderRay([-2.75, 10, -1.25], [0, -1, 0], plan)
    expect(floorHit).not.toBeNull()
    expect(floorHit!.x).toBeCloseTo(2.25, 5)
    expect(floorHit!.y).toBeCloseTo(3.75, 5)

    // Angled ray hitting top of block (4,4) at (4.25, 4.75) -> world (-0.75, 2.5, -0.25)
    const origin: [number, number, number] = [-0.75, 8, 5.5]
    const dir: [number, number, number] = [0, 2.5 - 8, -0.25 - 5.5]
    const blockHit = pointUnderRay(origin, dir, plan)
    expect(blockHit).not.toBeNull()
    expect(blockHit!.x).toBeCloseTo(4.25, 5)
    expect(blockHit!.y).toBeCloseTo(4.75, 5)

    // Upward ray returns null.
    expect(pointUnderRay([0, 5, 0], [0, 1, 0], plan)).toBeNull()
  })
})

function shrinkTowardCenter(poly: readonly [number, number][], cx: number, cz: number, inset: number): [number, number][] {
  return poly.map(([px, pz]) => {
    const dx = cx - px
    const dz = cz - pz
    const dist = Math.hypot(dx, dz)
    if (dist <= 1e-12) return [px, pz]
    const scale = Math.min(inset, dist) / dist
    return [px + dx * scale, pz + dz * scale]
  })
}

function pointInsideConvexPoly(px: number, pz: number, poly: readonly [number, number][], tol = 1e-6): boolean {
  let area2 = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area2 += a[0] * b[1] - b[0] * a[1]
  }
  const winding = area2 >= 0 ? 1 : -1
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0]
    const ez = b[1] - a[1]
    const len = Math.hypot(ex, ez)
    if (len < 1e-12) continue
    const nx = (-ez * winding) / len
    const nz = (ex * winding) / len
    if ((px - a[0]) * nx + (pz - a[1]) * nz < -tol) return false
  }
  return true
}

describe('columnTopAt', () => {
  it('returns the top of the nearest valid cell including near shared edges and ignores sx < 0', () => {
    const surface: ColumnSurface = {
      cells: [
        { x: -1, z: -1, sx: 0, poly: [[-2, -2], [0, -2], [0, 0], [-2, 0]] },
        { x: 1, z: -1, sx: 1, poly: [[0, -2], [2, -2], [2, 0], [0, 0]] },
        { x: -1, z: 1, sx: 0, poly: [[-2, 0], [0, 0], [0, 2], [-2, 2]] },
        { x: 1, z: 1, sx: 1, poly: [[0, 0], [2, 0], [2, 2], [0, 2]] },
        { x: 0, z: 0, sx: -1, poly: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
      ],
      tops: [0.5, 2.0, -1.0, 3.5, 99],
    }

    expect(columnTopAt(surface, -1, -1)).toBeCloseTo(0.5, 6)
    expect(columnTopAt(surface, 1, -1)).toBeCloseTo(2.0, 6)
    expect(columnTopAt(surface, -1, 1)).toBeCloseTo(-1.0, 6)
    expect(columnTopAt(surface, 1, 1)).toBeCloseTo(3.5, 6)

    // Near shared vertical edge x = 0 between (-1, -1) and (1, -1)
    expect(columnTopAt(surface, -0.02, -1)).toBeCloseTo(0.5, 6)
    expect(columnTopAt(surface, 0.02, -1)).toBeCloseTo(2.0, 6)

    // Near shared horizontal edge z = 0 between (1, -1) and (1, 1)
    expect(columnTopAt(surface, 1, -0.02)).toBeCloseTo(2.0, 6)
    expect(columnTopAt(surface, 1, 0.02)).toBeCloseTo(3.5, 6)

    // Empty and outside-only surfaces return 0
    expect(columnTopAt({ cells: [], tops: [] }, 0, 0)).toBe(0)
    expect(
      columnTopAt({ cells: [{ x: 0, z: 0, sx: -1, poly: [] }], tops: [4] }, 0, 0),
    ).toBe(0)
  })
})

describe('buildColumnFillGeometry', () => {
  it('places vertices at exact cell tops + lift inside both outline and inset cell polygons, ignoring outside cells', () => {
    const n = 10
    const radius = 2
    const outline = templateOutline({ id: 'c', shape: 'circle', size: radius * 5, x: 5, y: 5, angle: 0 }, 1, 48)
    const poly0: [number, number][] = [[-2, -1.5], [0, -1.5], [0, 1.5], [-2, 1.5]]
    const poly1: [number, number][] = [[0, -1.5], [2, -1.5], [2, 1.5], [0, 1.5]]
    const outsidePoly: [number, number][] = [[3.5, 3.5], [4.5, 3.5], [4.5, 4.5], [3.5, 4.5]]
    const ignoredPoly: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]]

    const surface: ColumnSurface = {
      cells: [
        { x: -1, z: 0, sx: 4, poly: poly0 },
        { x: 1, z: 0, sx: 5, poly: poly1 },
        { x: 4, z: 4, sx: 9, poly: outsidePoly },
        { x: 0, z: 0, sx: -1, poly: ignoredPoly },
      ],
      tops: [0, 2, 5, 9],
    }

    const lift = 0.05
    const inset = 0.03
    const geom = buildColumnFillGeometry(outline, n, surface, lift, inset)
    expect(geom).not.toBeNull()

    const expectedY0 = 0 + lift * FILL_LIFT_FACTOR
    const expectedY1 = 2 + lift * FILL_LIFT_FACTOR
    const inset0 = shrinkTowardCenter(poly0, -1, 0, inset)
    const inset1 = shrinkTowardCenter(poly1, 1, 0, inset)

    const pos = geom!.getAttribute('position')
    expect(pos.count).toBeGreaterThan(0)
    let saw0 = false
    let saw1 = false
    for (let i = 0; i < pos.count; i++) {
      const wx = pos.getX(i)
      const wy = pos.getY(i)
      const wz = pos.getZ(i)
      expect(Math.hypot(wx, wz)).toBeLessThanOrEqual(radius + 1e-6)
      if (Math.abs(wy - expectedY0) < 1e-6) {
        saw0 = true
        expect(pointInsideConvexPoly(wx, wz, inset0, 1e-6)).toBe(true)
      } else if (Math.abs(wy - expectedY1) < 1e-6) {
        saw1 = true
        expect(pointInsideConvexPoly(wx, wz, inset1, 1e-6)).toBe(true)
      } else {
        throw new Error(`Unexpected fill vertex height y=${wy}`)
      }
    }
    expect(saw0).toBe(true)
    expect(saw1).toBe(true)
    geom!.dispose()

    const outsideOnly: ColumnSurface = {
      cells: [{ x: 4, z: 4, sx: 9, poly: outsidePoly }],
      tops: [5],
    }
    expect(buildColumnFillGeometry(outline, n, outsideOnly, lift, inset)).toBeNull()
  })
})

describe('Templates with ColumnSurface', () => {
  it('rebuilds when surface identity changes and skips rebuilding when the same surface is passed', () => {
    const plan = makePlanGrid(10)
    const templates = new Templates()
    const tpl: SpellTemplate = { id: 'tpl-surf', shape: 'circle', size: 15, x: 5, y: 5, angle: 0 }
    const cells: ColumnSurface['cells'] = [
      { x: -0.5, z: 0, sx: 4, poly: [[-1.5, -1.5], [0, -1.5], [0, 1.5], [-1.5, 1.5]] },
      { x: 0.5, z: 0, sx: 5, poly: [[0, -1.5], [1.5, -1.5], [1.5, 1.5], [0, 1.5]] },
    ]
    const surfaceA: ColumnSurface = { cells, tops: [0, 1.5] }
    const surfaceB: ColumnSurface = { cells, tops: [0, 2.5] }

    templates.setTemplates([tpl], 10, plan, false, surfaceA)
    const initialGroup = templates.group.getObjectByName('template:tpl-surf')
    expect(initialGroup).toBeDefined()

    // Same surface identity does not rebuild.
    templates.setTemplates([{ ...tpl }], 10, plan, false, surfaceA)
    expect(templates.group.getObjectByName('template:tpl-surf')).toBe(initialGroup)

    // New surface identity triggers a rebuild.
    templates.setTemplates([{ ...tpl }], 10, plan, false, surfaceB)
    expect(templates.group.getObjectByName('template:tpl-surf')).not.toBe(initialGroup)

    templates.dispose()
  })

  it('attaches ride attributes on surface-built fill and stroke meshes and omits them without a surface', () => {
    const plan = makePlanGrid(10)
    const templates = new Templates()
    const tpl: SpellTemplate = { id: 'tpl-ride', shape: 'circle', size: 15, x: 5, y: 5, angle: 0 }
    const surface: ColumnSurface = {
      cells: [
        { i: 5, x: -0.5, z: 0, sx: 4, poly: [[-1.5, -1.5], [0, -1.5], [0, 1.5], [-1.5, 1.5]] },
        { i: 9, x: 0.5, z: 0, sx: 5, poly: [[0, -1.5], [1.5, -1.5], [1.5, 1.5], [0, 1.5]] },
      ],
      tops: [0.25, 1.75],
    }

    templates.setTemplates([tpl], 10, plan, false, surface)
    const rideGroup = templates.group.getObjectByName('template:tpl-ride')!
    const rideMeshes = rideGroup.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(rideMeshes).toHaveLength(2)
    for (const mesh of rideMeshes) {
      const pos = mesh.geometry.getAttribute('position')
      const rideCell = mesh.geometry.getAttribute('aRideCell')
      const rideBase = mesh.geometry.getAttribute('aRideBase')
      expect(rideCell).toBeDefined()
      expect(rideBase).toBeDefined()
      expect(rideCell.count).toBe(pos.count)
      expect(rideBase.count).toBe(pos.count)
      for (let i = 0; i < rideCell.count; i++) {
        const cellId = rideCell.getX(i)
        expect(cellId === 6 || cellId === 10).toBe(true)
        expect(rideBase.getX(i)).toBeCloseTo(cellId === 6 ? 0.25 : 1.75, 5)
      }
      expect((mesh.material as THREE.MeshBasicMaterial).customProgramCacheKey()).toContain('column-ride')
    }

    // Switching to square-based (no surface) leaves no ride attributes on the geometries.
    templates.setTemplates([tpl], 10, plan, false)
    const squareGroup = templates.group.getObjectByName('template:tpl-ride')!
    const squareMeshes = squareGroup.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(squareMeshes).toHaveLength(2)
    for (const mesh of squareMeshes) {
      expect(mesh.geometry.getAttribute('aRideCell')).toBeUndefined()
      expect(mesh.geometry.getAttribute('aRideBase')).toBeUndefined()
    }

    templates.dispose()
  })
})

describe('columnIndexAt', () => {
  it('returns the nearest valid cell index, ignores sx < 0, and returns -1 for empty surfaces', () => {
    const surface: ColumnSurface = {
      cells: [
        { i: 0, x: -1, z: -1, sx: 0, poly: [[-2, -2], [0, -2], [0, 0], [-2, 0]] },
        { i: 1, x: 1, z: -1, sx: 1, poly: [[0, -2], [2, -2], [2, 0], [0, 0]] },
        { i: 2, x: -1, z: 1, sx: 0, poly: [[-2, 0], [0, 0], [0, 2], [-2, 2]] },
        { i: 3, x: 1, z: 1, sx: 1, poly: [[0, 0], [2, 0], [2, 2], [0, 2]] },
        { i: 4, x: 0, z: 0, sx: -1, poly: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
      ],
      tops: [0.5, 2.0, -1.0, 3.5, 99],
    }

    expect(columnIndexAt(surface, -1, -1)).toBe(0)
    expect(columnIndexAt(surface, 1, -1)).toBe(1)
    expect(columnIndexAt(surface, -1, 1)).toBe(2)
    expect(columnIndexAt(surface, 1, 1)).toBe(3)
    expect(columnIndexAt(surface, 0.02, -1)).toBe(1)
    expect(columnIndexAt(surface, 1, 0.02)).toBe(3)

    expect(columnIndexAt({ cells: [], tops: [] }, 0, 0)).toBe(-1)
    expect(columnIndexAt({ cells: [{ i: 0, x: 0, z: 0, sx: -1, poly: [] }], tops: [4] }, 0, 0)).toBe(-1)
    expect(columnIndexAt(surface, Number.NaN, 0)).toBe(-1)
  })
})

describe('buildColumnFillGeometry ride attributes', () => {
  it('sets aRideCell = cell.i + 1 and aRideBase = top for every vertex of each cell', () => {
    const n = 10
    const outline = templateOutline({ id: 'c', shape: 'circle', size: 10, x: 5, y: 5, angle: 0 }, 1, 48)
    const surface: ColumnSurface = {
      cells: [
        { i: 12, x: -1, z: 0, sx: 4, poly: [[-2, -1.5], [0, -1.5], [0, 1.5], [-2, 1.5]] },
        { i: 27, x: 1, z: 0, sx: 5, poly: [[0, -1.5], [2, -1.5], [2, 1.5], [0, 1.5]] },
      ],
      tops: [0.4, 2.2],
    }

    const lift = 0.05
    const geom = buildColumnFillGeometry(outline, n, surface, lift, 0.02)
    expect(geom).not.toBeNull()

    const pos = geom!.getAttribute('position')
    const rideCell = geom!.getAttribute('aRideCell')
    const rideBase = geom!.getAttribute('aRideBase')
    expect(rideCell).toBeDefined()
    expect(rideBase).toBeDefined()
    expect(rideCell.count).toBe(pos.count)
    expect(rideBase.count).toBe(pos.count)

    const y0 = 0.4 + lift * FILL_LIFT_FACTOR
    const y1 = 2.2 + lift * FILL_LIFT_FACTOR
    let sawCell12 = false
    let sawCell27 = false
    for (let v = 0; v < pos.count; v++) {
      if (Math.abs(pos.getY(v) - y0) < 1e-5) {
        sawCell12 = true
        expect(rideCell.getX(v)).toBe(13)
        expect(rideBase.getX(v)).toBeCloseTo(0.4, 5)
      } else if (Math.abs(pos.getY(v) - y1) < 1e-5) {
        sawCell27 = true
        expect(rideCell.getX(v)).toBe(28)
        expect(rideBase.getX(v)).toBeCloseTo(2.2, 5)
      } else {
        throw new Error(`Unexpected vertex y=${pos.getY(v)}`)
      }
    }
    expect(sawCell12).toBe(true)
    expect(sawCell27).toBe(true)
    geom!.dispose()
  })
})

describe('skipWall outline draping', () => {
  it('ignores encroaching wall cells with skipWall and keeps template strokes near walls at floor height', () => {
    const plan = makePlanGrid(
      10,
      new Map(Array.from({ length: 10 }, (_, x) => [`${x},0`, { kind: 'wall', h: 0, top: 5.0 }])),
    )
    const wallTop = 5.0
    const floorTop = 0.1
    // Wall cell (0) sits in row 0 just north of the wall/floor boundary z = -4,
    // closer to floor point (0, -3.9) (dist 0.15) than floor cell (1) at (0, -3.4) (dist 0.5).
    const surface: ColumnSurface = {
      cells: [
        { i: 0, x: 0, z: -4.05, sx: 5, poly: [[-5, -5], [5, -5], [5, -3.9], [-5, -3.9]] },
        { i: 1, x: 0, z: -3.4, sx: 5, poly: [[-5, -3.9], [5, -3.9], [5, 5], [-5, 5]] },
      ],
      tops: [wallTop, floorTop],
      wall: [1, 0],
    }

    expect(columnTopAt(surface, 0, -3.9)).toBeCloseTo(wallTop, 6)
    expect(columnTopAt(surface, 0, -3.9, { skipWall: true })).toBeCloseTo(floorTop, 6)
    expect(columnIndexAt(surface, 0, -3.9)).toBe(0)
    expect(columnIndexAt(surface, 0, -3.9, { skipWall: true })).toBe(1)

    const wallOnly: ColumnSurface = {
      cells: [{ i: 0, x: 0, z: -4.05, sx: 5, poly: [[-1, -5], [1, -5], [1, -4], [-1, -4]] }],
      tops: [wallTop],
      wall: [1],
    }
    expect(columnIndexAt(wallOnly, 0, -3.9, { skipWall: true })).toBe(-1)
    expect(columnTopAt(wallOnly, 0, -3.9, { skipWall: true })).toBe(0)

    const templates = new Templates()
    // Circle radius 2 centered at (5, 3.1): north edge reaches (5, 1.1) -> world (0, -3.9) beside the north wall.
    const circleTpl: SpellTemplate = { id: 'near-wall', shape: 'circle', size: 10, x: 5, y: 3.1, angle: 0 }
    templates.setTemplates([circleTpl], 10, plan, false, surface)

    const group = templates.group.getObjectByName('template:near-wall')!
    const strokeMesh = group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === TEMPLATE_STROKE_RENDER_ORDER,
    )!
    expect(strokeMesh).toBeDefined()

    const pos = strokeMesh.geometry.getAttribute('position')
    const rideCell = strokeMesh.geometry.getAttribute('aRideCell')
    const rideBase = strokeMesh.geometry.getAttribute('aRideBase')
    expect(pos.count).toBeGreaterThan(0)
    for (let i = 0; i < pos.count; i++) {
      expect(pos.getY(i)).toBeLessThanOrEqual(floorTop + TEMPLATES.lift + 0.01)
      expect(rideCell.getX(i)).toBe(2)
      expect(rideBase.getX(i)).toBeCloseTo(floorTop, 6)
    }

    // Outline crossing directly onto wall row 0 uses surfaceHeightAt (0) and sets aRideCell = 0 on wall squares.
    const crossTpl: SpellTemplate = { id: 'on-wall', shape: 'cube', size: 10, x: 5, y: 1.5, angle: 0 }
    templates.setTemplates([crossTpl], 10, plan, false, surface)
    const crossGroup = templates.group.getObjectByName('template:on-wall')!
    const crossStroke = crossGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.renderOrder === TEMPLATE_STROKE_RENDER_ORDER,
    )!
    const crossPos = crossStroke.geometry.getAttribute('position')
    const crossRideCell = crossStroke.geometry.getAttribute('aRideCell')
    let sawWallRideZero = false
    let sawFloorRide = false
    for (let i = 0; i < crossPos.count; i++) {
      expect(crossPos.getY(i)).toBeLessThanOrEqual(floorTop + TEMPLATES.lift + 0.01)
      if (crossPos.getZ(i) < -4.2) {
        sawWallRideZero = true
        expect(crossRideCell.getX(i)).toBe(0)
      } else if (crossPos.getZ(i) > -3.8) {
        sawFloorRide = true
        expect(crossRideCell.getX(i)).toBe(2)
      }
    }
    expect(sawWallRideZero).toBe(true)
    expect(sawFloorRide).toBe(true)

    templates.dispose()
  })
})
