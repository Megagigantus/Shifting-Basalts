import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { reviewLook } from '../review/room'
import { applyAreaHeights } from './areaHeights'
import { buildStone } from './build'
import { sizeLimit } from './heights'
import { makePlan } from './layout'

function smallFlatLook(seed = 1): RoomLook {
  return reviewLook({
    seed,
    floor: 1,
    shape: 'switchback',
    size: 'small',
    elevation: 1,
    lighting: 'dim-seam-light',
    terrain: [],
  })
}

describe('applyAreaHeights', () => {
  it('leaves the plan unchanged and returns no holes when there are no areas', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)

    const holes = applyAreaHeights(plan, [])
    expect(holes.size).toBe(0)
    expect(plan).toEqual(fresh)
  })

  it('raises a 2x2 raised area by 3 on floor squares only', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)
    const n = plan.n

    const holes = applyAreaHeights(plan, [{ kind: 'raised', x: 1, y: 1, w: 2, h: 2 }])
    expect(holes.size).toBe(0)

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x
        const inArea = x >= 1 && x < 3 && y >= 1 && y < 3
        if (inArea) {
          expect(plan.sq[i].kind).toBe('floor')
          expect(plan.sq[i].h).toBe(fresh.sq[i].h + 3)
          expect(plan.sq[i].top).toBe(fresh.sq[i].top)
        } else {
          expect(plan.sq[i]).toEqual(fresh.sq[i])
        }
      }
    }
  })

  it('turns a 2x2 pit area into drop squares 2 below the floor', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)
    const n = plan.n

    const holes = applyAreaHeights(plan, [{ kind: 'pit', x: 1, y: 1, w: 2, h: 2 }])
    expect(holes.size).toBe(0)

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x
        const inArea = x >= 1 && x < 3 && y >= 1 && y < 3
        if (inArea) {
          expect(plan.sq[i].h).toBe(fresh.sq[i].h - 2)
          expect(plan.sq[i].kind).toBe('drop')
          expect(plan.sq[i].top).toBe(plan.sq[i].h)
        } else {
          expect(plan.sq[i]).toEqual(fresh.sq[i])
        }
      }
    }
  })

  it('returns chasm keys as holes and leaves square heights unchanged', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)

    const holes = applyAreaHeights(plan, [{ kind: 'chasm', x: 1, y: 1, w: 2, h: 2 }])
    expect(holes).toEqual(new Set(['1,1', '2,1', '1,2', '2,2']))
    expect(plan).toEqual(fresh)
  })

  it('never alters wall or block squares', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)
    const n = plan.n

    expect(plan.sq[0].kind).toBe('wall')
    const blockIdx = plan.sq.findIndex((s) => s.kind === 'block')
    expect(blockIdx).toBeGreaterThan(-1)
    const bx = blockIdx % n
    const by = Math.floor(blockIdx / n)

    const holes = applyAreaHeights(plan, [
      { kind: 'raised', x: 0, y: 0, w: 1, h: 1 },
      { kind: 'chasm', x: 0, y: 0, w: 1, h: 1 },
      { kind: 'raised', x: bx, y: by, w: 1, h: 1 },
      { kind: 'chasm', x: bx, y: by, w: 1, h: 1 },
    ])

    expect(holes.size).toBe(0)
    expect(plan).toEqual(fresh)
  })

  it('raises a ledge area by 2 (10 ft) on floor squares only', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)
    const n = plan.n

    const holes = applyAreaHeights(plan, [{ kind: 'ledge', x: 1, y: 1, w: 2, h: 2 }])
    expect(holes.size).toBe(0)

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x
        const inArea = x >= 1 && x < 3 && y >= 1 && y < 3
        if (inArea && fresh.sq[i].kind === 'floor' && !fresh.sq[i].stair) {
          expect(plan.sq[i].h).toBe(fresh.sq[i].h + 2)
        } else {
          expect(plan.sq[i]).toEqual(fresh.sq[i])
        }
      }
    }
  })

  it('applies areas whatever their former phase field says (the look is already the current phase)', () => {
    const look = smallFlatLook()
    const plan = makePlan(look)
    const fresh = makePlan(look)
    const n = plan.n

    const holes = applyAreaHeights(plan, [
      { kind: 'raised', x: 1, y: 1, w: 1, h: 1, phase: 1 },
      { kind: 'chasm', x: 3, y: 3, w: 1, h: 1, phase: 2 },
    ])

    expect(holes).toEqual(new Set(['3,3']))
    expect(plan.sq[1 * n + 1].h).toBe(fresh.sq[1 * n + 1].h + 3)
  })
})

describe('buildStone with area heights', () => {
  it('populates stone.holes for chasm areas and drops those columns below the floor', () => {
    const base = smallFlatLook()
    const look: RoomLook = {
      ...base,
      areas: [{ kind: 'chasm', x: 1, y: 1, w: 2, h: 2 }],
    }
    const stone = buildStone(look)
    const expectedHoles = new Set(['1,1', '2,1', '1,2', '2,2'])
    expect(stone.holes).toEqual(expectedHoles)

    const holeDepth = map3dData.heights.holeDepth
    const drops = map3dData.void.rim.drops
    const minRimDrop = drops[0][0]
    const maxRimDrop = drops[drops.length - 1][1]

    const chasmTops: number[] = []
    for (let i = 0; i < stone.cells.length; i++) {
      const c = stone.cells[i]
      if (expectedHoles.has(`${c.sx},${c.sy}`)) {
        const top = stone.tops[i]
        chasmTops.push(top)
        const isHoleDepth = Math.abs(top - holeDepth) < 1e-6
        const isRimLedge = top <= -minRimDrop + 1e-6 && top >= -maxRimDrop - 1e-6
        expect(isHoleDepth || isRimLedge).toBe(true)
      }
    }
    expect(chasmTops.length).toBeGreaterThan(0)
  })

  it('keeps the columns of a raised section as small as the floor ones, and only for raised areas', () => {
    const look = reviewLook({ seed: 1, floor: 1, shape: 'switchback', size: 'large', elevation: 1, lighting: 'dim-seam-light', terrain: [] })
    const raised = makePlan(look)
    const ledge = makePlan(look)
    const n = raised.n
    // Open the whole room up as plain floor so a 3 x 3 area sits well away from anything else.
    for (const plan of [raised, ledge]) {
      for (let i = 0; i < plan.sq.length; i++) {
        const gx = i % n
        const gy = Math.floor(i / n)
        if (gx > 0 && gy > 0 && gx < n - 1 && gy < n - 1) plan.sq[i] = { kind: 'floor', h: 0, top: 0, arch: false }
      }
    }
    const x = 4
    const y = 4
    applyAreaHeights(raised, [{ kind: 'raised', x, y, w: 3, h: 3 }])
    applyAreaHeights(ledge, [{ kind: 'ledge', x, y, w: 3, h: 3 }])
    const centre = (plan: typeof raised) => sizeLimit(plan)(x + 1.5 - n / 2, y + 1.5 - n / 2)
    expect(raised.sq[(y + 1) * n + x + 1].raised).toBe(true)
    expect(centre(raised)).toBeLessThanOrEqual(map3dData.heights.raisedLimit)
    expect(ledge.sq[(y + 1) * n + x + 1].raised).toBeUndefined()
    expect(centre(ledge)).toBe(map3dData.heights.noLimit)
  })
})
