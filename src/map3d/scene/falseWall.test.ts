import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan, type Plan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { falseWallLayout } from './falseWall'
import falseWallText from './falseWall.ts?raw'
import { TerrainProps, type PropSpec } from './props'

function makeTestPlan(seed = 1, overrides: Partial<{ shape: string; elevation: number }> = {}): Plan {
  const look = reviewLook({
    seed,
    floor: 1,
    shape: overrides.shape ?? 'column-forest',
    size: 'medium',
    elevation: overrides.elevation ?? 2,
    lighting: 'dim-seam-light',
    terrain: [],
  })
  return makePlan(look)
}

function findFloorEdgeSquare(plan: Plan, side: 'north' | 'south' | 'east' | 'west'): { x: number; y: number } {
  const n = plan.n
  for (let a = 1; a < n - 1; a++) {
    const x = side === 'west' ? 0 : side === 'east' ? n - 1 : a
    const y = side === 'north' ? 0 : side === 'south' ? n - 1 : a
    const nx = side === 'west' ? 1 : side === 'east' ? n - 2 : a
    const ny = side === 'north' ? 1 : side === 'south' ? n - 2 : a
    if (plan.sq[y * n + x].kind === 'wall' && plan.sq[ny * n + nx].kind === 'floor') {
      return { x, y }
    }
  }
  // This seed has no wall square with an open floor square inside it on this side: open one in the middle (the test owns the plan).
  const a = Math.floor(n / 2)
  const x = side === 'west' ? 0 : side === 'east' ? n - 1 : a
  const y = side === 'north' ? 0 : side === 'south' ? n - 1 : a
  const nx = side === 'west' ? 1 : side === 'east' ? n - 2 : a
  const ny = side === 'north' ? 1 : side === 'south' ? n - 2 : a
  Object.assign(plan.sq[y * n + x], { kind: 'wall', top: Math.max(plan.sq[y * n + x].top, 3) })
  Object.assign(plan.sq[ny * n + nx], { kind: 'floor' })
  return { x, y }
}

function boxHalfExtentsXZ(spec: PropSpec): [number, number] {
  const cosY = Math.abs(Math.cos(spec.rotation[1]))
  const sinY = Math.abs(Math.sin(spec.rotation[1]))
  return [
    0.5 * (spec.size[0] * cosY + spec.size[2] * sinY),
    0.5 * (spec.size[0] * sinY + spec.size[2] * cosY),
  ]
}

describe('falseWallLayout', () => {
  it('returns [] for null, non-edge squares, and squares without an inward floor neighbour', () => {
    const plan = makeTestPlan(10)
    const n = plan.n

    expect(falseWallLayout(plan, null)).toEqual([])
    expect(falseWallLayout(plan, { x: 2, y: 2 })).toEqual([])
    expect(falseWallLayout(plan, { x: Math.floor(n / 2), y: Math.floor(n / 2) })).toEqual([])
    expect(falseWallLayout(plan, { x: -1, y: 2 })).toEqual([])
    expect(falseWallLayout(plan, { x: n, y: 2 })).toEqual([])

    // Corner squares in a standard plan only border outer wall squares.
    expect(falseWallLayout(plan, { x: 0, y: 0 })).toEqual([])

    // Edge square whose inward neighbour is a block has no inward floor neighbour.
    const blockedPlan: Plan = {
      ...plan,
      sq: plan.sq.map((s) => ({ ...s })),
    }
    const edge = findFloorEdgeSquare(blockedPlan, 'west')
    blockedPlan.sq[edge.y * n + 1].kind = 'block'
    expect(falseWallLayout(blockedPlan, edge)).toEqual([])
  })

  it('places the opening centre on the inner face line for each of the four sides', () => {
    const plan = makeTestPlan(20)
    const n = plan.n
    const half = n / 2

    const sides = [
      { side: 'west' as const, axis: 'x' as const, line: -half + 1, nx: 1, ny: 0 },
      { side: 'east' as const, axis: 'x' as const, line: half - 1, nx: -1, ny: 0 },
      { side: 'north' as const, axis: 'z' as const, line: -half + 1, nx: 0, ny: 1 },
      { side: 'south' as const, axis: 'z' as const, line: half - 1, nx: 0, ny: -1 },
    ]

    for (const entry of sides) {
      const sq = findFloorEdgeSquare(plan, entry.side)
      const specs = falseWallLayout(plan, sq)
      expect(specs.length).toBeGreaterThan(0)

      const opening = specs.find((s) => s.part === 'opening')!
      expect(opening).toBeDefined()
      expect(opening.material).toBe('opening')
      expect(opening.shape).toBe('box')
      if (entry.axis === 'x') {
        expect(opening.centre[0]).toBeCloseTo(entry.line, 6)
        expect(opening.centre[2]).toBeCloseTo(sq.y - half + 0.5, 6)
        expect(opening.size[0]).toBeCloseTo(map3dData.falseWall.openingDepth, 6)
        expect(opening.size[2]).toBeCloseTo(map3dData.falseWall.openingWidth, 6)
      } else {
        expect(opening.centre[2]).toBeCloseTo(entry.line, 6)
        expect(opening.centre[0]).toBeCloseTo(sq.x - half + 0.5, 6)
        expect(opening.size[2]).toBeCloseTo(map3dData.falseWall.openingDepth, 6)
        expect(opening.size[0]).toBeCloseTo(map3dData.falseWall.openingWidth, 6)
      }

      // Jambs and lintel remain within the wall square's width along the wall.
      const jambs = specs.filter((s) => s.part === 'jamb')
      const lintel = specs.find((s) => s.part === 'lintel')!
      expect(jambs).toHaveLength(2)
      expect(lintel).toBeDefined()
      const alongCenter = entry.axis === 'x' ? sq.y - half + 0.5 : sq.x - half + 0.5
      for (const piece of [...jambs, lintel]) {
        const c = entry.axis === 'x' ? piece.centre[2] : piece.centre[0]
        const halfSpan = entry.axis === 'x' ? piece.size[2] * 0.5 : piece.size[0] * 0.5
        expect(Math.abs(c - alongCenter) + halfSpan).toBeLessThanOrEqual(0.5 + 1e-6)
      }
    }
  })

  it('picks a side other than entrySide for a corner square with floor neighbours', () => {
    const base = makeTestPlan(25)
    const n = base.n
    const half = n / 2
    const plan: Plan = {
      ...base,
      entrySide: 'north',
      sq: base.sq.map((s) => ({ ...s })),
    }
    plan.sq[1].kind = 'floor'
    plan.sq[1 * n + 0].kind = 'floor'

    const specs = falseWallLayout(plan, { x: 0, y: 0 })
    const opening = specs.find((s) => s.part === 'opening')!
    expect(opening).toBeDefined()
    // Should choose west (inner face x = -half + 1), not north (entrySide).
    expect(opening.centre[0]).toBeCloseTo(-half + 1, 6)
  })

  it('keeps every fallen stone under 0.3 above the neighbour floor, within 0.25 of the face, and inside the neighbour square', () => {
    const plan = makeTestPlan(30, { elevation: 2 })
    const n = plan.n
    const half = n / 2

    for (const side of ['west', 'east', 'north', 'south'] as const) {
      const sq = findFloorEdgeSquare(plan, side)
      const specs = falseWallLayout(plan, sq)
      const stones = specs.filter((s) => s.part === 'fallen-stone')
      const [minCount, maxCount] = map3dData.falseWall.fallenStones
      expect(stones.length).toBeGreaterThanOrEqual(minCount)
      expect(stones.length).toBeLessThanOrEqual(maxCount)

      const nx = side === 'west' ? 1 : side === 'east' ? n - 2 : sq.x
      const ny = side === 'north' ? 1 : side === 'south' ? n - 2 : sq.y
      const ncx = nx - half + 0.5
      const ncz = ny - half + 0.5
      const floorY = plan.sq[ny * n + nx].h
      const faceLine =
        side === 'west' || side === 'north' ? -half + 1 : half - 1
      const normSign = side === 'west' || side === 'north' ? 1 : -1

      for (const stone of stones) {
        expect(stone.square).toEqual([nx, ny])
        expect(stone.material).toBe('basalt')

        const bottomY = stone.centre[1] - stone.size[1] * 0.5
        const topY = stone.centre[1] + stone.size[1] * 0.5
        expect(bottomY).toBeGreaterThanOrEqual(floorY - 1e-6)
        expect(topY - floorY).toBeLessThan(0.3)

        const [hx, hz] = boxHalfExtentsXZ(stone)
        expect(Math.abs(stone.centre[0] - ncx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(Math.abs(stone.centre[2] - ncz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)

        const distFromFace =
          side === 'west' || side === 'east'
            ? (stone.centre[0] - faceLine) * normSign + hx
            : (stone.centre[2] - faceLine) * normSign + hz
        expect(distFromFace).toBeLessThanOrEqual(0.25 + 1e-6)
      }
    }
  })

  it('is deterministic and never uses Math.random', () => {
    const plan = makeTestPlan(42)
    const sq = findFloorEdgeSquare(plan, 'east')
    const a = falseWallLayout(plan, sq)
    const b = falseWallLayout(plan, sq)
    expect(a).toEqual(b)
    expect(falseWallText).not.toMatch(/\bMath\.random\b/)
  })

  it('clamps the opening height so its top never exceeds the wall square top', () => {
    const base = makeTestPlan(50)
    const n = base.n
    const lowWallPlan: Plan = {
      ...base,
      sq: base.sq.map((s) => ({ ...s })),
    }
    const sq = findFloorEdgeSquare(lowWallPlan, 'north')
    const floorY = lowWallPlan.sq[1 * n + sq.x].h
    const lowTop = floorY + 0.75
    lowWallPlan.sq[sq.y * n + sq.x].top = lowTop

    const specs = falseWallLayout(lowWallPlan, sq)
    const opening = specs.find((s) => s.part === 'opening')!
    expect(opening).toBeDefined()
    expect(opening.centre[1] + opening.size[1] * 0.5).toBeLessThanOrEqual(lowTop + 1e-6)
    expect(opening.size[1]).toBeCloseTo(0.75, 6)
  })

  it('builds opening with unlit fogged MeshBasicMaterial, no shadows, and noGBuffer via TerrainProps', () => {
    const plan = makeTestPlan(60)
    const sq = findFloorEdgeSquare(plan, 'west')
    const specs = falseWallLayout(plan, sq)
    const props = new TerrainProps(specs)

    expect(props.group.children).toHaveLength(specs.length)
    for (let i = 0; i < specs.length; i++) {
      const mesh = props.group.children[i] as THREE.Mesh
      if (specs[i].material === 'opening') {
        const mat = mesh.material as THREE.MeshBasicMaterial
        expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
        expect(mat.fog).toBe(true)
        expect(mesh.userData.noGBuffer).toBe(true)
        expect(mesh.castShadow).toBe(false)
      } else {
        expect(mesh.material).toBeInstanceOf(THREE.MeshStandardMaterial)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.userData.noGBuffer).not.toBe(true)
      }
    }

    props.dispose()
    expect(props.group.children).toHaveLength(0)
  })
})
