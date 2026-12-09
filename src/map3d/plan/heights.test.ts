import heightsText from './heights.ts?raw'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import layoutsData from '../../data/room-layouts.json'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { reviewLook } from '../review/room'
import { REVIEW_SHOTS, shotLook } from '../review/shots'
import { buildStone } from './build'
import { cellTop, heightSeams, sizeLimit, wallFaceDepth, type HeightCtx } from './heights'
import { makeCells } from './lattice'
import { makePlan, type Plan, type Sq } from './layout'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildCombatRoom(seed: number, floor: number, overrides: Partial<Room> = {}, roomNumber = seed): Room {
  const rng = seeded(seed)
  const base = { ...generateRoom(floor, roomNumber, 'combat', rng), ...overrides }
  const room: Room = {
    ...base,
    encounter: generateEncounter(floor, false, [6, 6, 6, 6], 6, rng),
  }
  return { ...room, map: placeMap(room, rng) }
}

const effHeight = (s: Sq) => (s.kind === 'wall' || s.kind === 'block' ? s.top : s.h)

function floorAroundSq(plan: Plan, x: number, y: number): number {
  const n = plan.n
  let best = 0
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nx = x + dx
    const ny = y + dy
    if (nx <= 0 || ny <= 0 || nx >= n - 1 || ny >= n - 1) continue
    const s = plan.sq[ny * n + nx]
    best = Math.max(best, s.kind === 'void' ? 0 : s.h)
  }
  return best
}

function nearestWalkable(
  plan: Plan,
  x: number,
  z: number,
  sx: number,
  sy: number,
  holes: Set<string>,
): { dist: number; h: number } {
  const n = plan.n
  const half = n / 2
  let best = Infinity
  let bestH = 0
  for (let dy = -2; dy <= 2; dy++) {
    const ny = sy + dy
    if (ny < 0 || ny >= n) continue
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue
      const nx = sx + dx
      if (nx < 0 || nx >= n) continue
      if (holes.has(`${nx},${ny}`)) continue
      const nb = plan.sq[ny * n + nx]
      if (nb.kind !== 'floor' && nb.kind !== 'door' && nb.kind !== 'entry' && nb.kind !== 'drop') continue
      const rx = nx - half
      const rz = ny - half
      const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
      const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
      const d = Math.sqrt(cx * cx + cz * cz)
      if (d < best) {
        best = d
        bestH = nb.h
      }
    }
  }
  return { dist: best, h: bestH }
}

function isDoorNear(plan: Plan, sx: number, sy: number): boolean {
  return (
    plan.doors.some((d) => Math.abs(d.x - sx) + Math.abs(d.y - sy) === 1) ||
    plan.entry.some(
      (q) =>
        Math.abs(q.x - sx) + Math.abs(q.y - sy) === 1 &&
        plan.sq[q.y * plan.n + q.x].kind !== 'floor',
    )
  )
}

function isPilasterWallSq(plan: Plan, sx: number, sy: number): boolean {
  const n = plan.n
  if (plan.sq[sy * n + sx].kind !== 'wall') return false
  const onNS = sy === 0 || sy === n - 1
  const onWE = sx === 0 || sx === n - 1
  if (onNS === onWE) return false
  const along = onNS ? sx : sy
  const spacing = map3dData.walls.pilasterSpacing
  return along % spacing === Math.floor(spacing / 2)
}

describe('heights', () => {
  it('levels plain-block cluster tops on clusterSteps and steps them up smoothly toward cluster middles across 10 seeded rooms', () => {
    const clusterSteps = map3dData.heights.clusterSteps
    const isPlainBlock = (s: Sq) => s.kind === 'block' && !s.wallish && !s.feature

    const clusterEdgeDist = (plan: Plan, x: number, z: number, sx: number, sy: number): number => {
      const n = plan.n
      const half = n / 2
      let best = Infinity
      for (let dy = -2; dy <= 2; dy++) {
        const ny = sy + dy
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = sx + dx
          if (nx >= 0 && ny >= 0 && nx < n && ny < n && isPlainBlock(plan.sq[ny * n + nx])) continue
          const rx = nx - half
          const rz = ny - half
          const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
          const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
          const d = Math.sqrt(cx * cx + cz * cz)
          if (d < best) best = d
        }
      }
      return best === Infinity ? 2.5 : best
    }

    let plainBlockCells = 0
    let totalPairs = 0
    let smoothPairs = 0
    const edgeTops: number[] = []
    const midTops: number[] = []

    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(
        600 + i,
        floor,
        { shape: 'column-forest', size: i % 2 === 0 ? 'medium' : 'large', elevation: 1 },
        600 + i,
      )
      const look = roomLook(playerView(room), 'run-test')!
      const { plan, cells, tops } = buildStone(look)
      const n = plan.n

      const wideClusterSquares = new Set<number>()
      for (let y = 0; y < n - 1; y++) {
        for (let x = 0; x < n - 1; x++) {
          const i00 = y * n + x
          const i10 = y * n + (x + 1)
          const i01 = (y + 1) * n + x
          const i11 = (y + 1) * n + (x + 1)
          if (
            isPlainBlock(plan.sq[i00]) &&
            isPlainBlock(plan.sq[i10]) &&
            isPlainBlock(plan.sq[i01]) &&
            isPlainBlock(plan.sq[i11])
          ) {
            wideClusterSquares.add(i00)
            wideClusterSquares.add(i10)
            wideClusterSquares.add(i01)
            wideClusterSquares.add(i11)
          }
        }
      }

      const stepByCell = new Map<number, number>()
      for (let idx = 0; idx < cells.length; idx++) {
        const c = cells[idx]
        if (c.sx < 0) continue
        const sqIdx = c.sy * n + c.sx
        const s = plan.sq[sqIdx]
        if (!isPlainBlock(s)) continue

        plainBlockCells++
        const top = tops[idx]
        const stepIdx = clusterSteps.findIndex((step) => Math.abs(top - (s.h + (s.top - s.h) * step)) < 1e-6)
        expect(stepIdx, `room=${i} cell=${idx} top=${top} h=${s.h} sqTop=${s.top}`).toBeGreaterThanOrEqual(0)
        stepByCell.set(idx, stepIdx)

        if (wideClusterSquares.has(sqIdx)) {
          const d = clusterEdgeDist(plan, c.x, c.z, c.sx, c.sy)
          if (d <= 0.2) edgeTops.push(top)
          else if (d >= 0.6) midTops.push(top)
        }
      }

      for (const [idx, stepA] of stepByCell) {
        for (const j of cells[idx].nb) {
          if (j <= idx) continue
          const stepB = stepByCell.get(j)
          if (stepB === undefined) continue
          totalPairs++
          if (Math.abs(stepA - stepB) <= 1) smoothPairs++
        }
      }
    }

    expect(plainBlockCells).toBeGreaterThan(0)
    expect(totalPairs).toBeGreaterThan(0)
    expect(smoothPairs / totalPairs).toBeGreaterThanOrEqual(0.9)
    expect(edgeTops.length).toBeGreaterThan(0)
    expect(midTops.length).toBeGreaterThan(0)
    const avgEdge = edgeTops.reduce((a, b) => a + b, 0) / edgeTops.length
    const avgMid = midTops.reduce((a, b) => a + b, 0) / midTops.length
    expect(avgMid).toBeGreaterThan(avgEdge)
  })

  it('is deterministic across 10 rooms when building cells with sizeLimit and computing cellTop', () => {
    const shapes = layoutsData.shapes.map((s) => s.id)
    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(10 + i, floor, { shape: shapes[i % shapes.length] }, 10 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }

      const cellsA = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })
      const heightsA = cellsA.map((c) => cellTop(c, ctx))
      const cellsB = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })
      const heightsB = cellsB.map((c) => cellTop(c, ctx))

      expect(cellsA).toEqual(cellsB)
      expect(heightsA).toEqual(heightsB)
    }
  })

  it('keeps plain walkable floor cells readable within 0.1 of s.h', () => {
    let checked = 0
    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(40 + i, floor, {}, 40 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

      for (const c of cells) {
        if (c.sx < 0) continue
        const s = plan.sq[c.sy * plan.n + c.sx]
        const key = `${c.sx},${c.sy}`
        if (
          s.kind !== 'floor' ||
          s.feature ||
          s.stair ||
          s.jump ||
          ctx.holes.has(key) ||
          ctx.raise.has(key)
        ) {
          continue
        }
        checked++
        expect(Math.abs(cellTop(c, ctx) - s.h)).toBeLessThanOrEqual(0.1)
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('keeps wall steps above the floor and wall bodies at least 2 above the highest neighboring floor', () => {
    const { stepWidth, steps } = map3dData.walls
    const bodyDepth = steps.length * stepWidth
    let checked = 0
    let bodyChecked = 0
    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(80 + i, floor, {}, 80 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

      for (const c of cells) {
        if (c.sx < 0) continue
        const s = plan.sq[c.sy * plan.n + c.sx]
        if (s.kind !== 'wall') continue

        let maxFloorH = -Infinity
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = c.sx + dx
          const ny = c.sy + dy
          if (nx < 0 || ny < 0 || nx >= plan.n || ny >= plan.n) continue
          const nb = plan.sq[ny * plan.n + nx]
          if (nb.kind === 'floor') maxFloorH = Math.max(maxFloorH, nb.h)
        }
        if (maxFloorH === -Infinity) continue

        checked++
        const h = cellTop(c, ctx)
        // Broken stepped base: a step column never sinks below half the first step.
        expect(h).toBeGreaterThanOrEqual(maxFloorH + steps[0] * 0.5 - 1e-9)
        if (wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) >= bodyDepth) {
          bodyChecked++
          expect(h).toBeGreaterThanOrEqual(maxFloorH + 2)
        }
      }
    }
    expect(checked).toBeGreaterThan(0)
    expect(bodyChecked).toBeGreaterThan(0)
  })

  it('places wall cells within stepWidth of a floor face within 0.05 of floor + steps[0]', () => {
    const { stepWidth, steps } = map3dData.walls
    let checked = 0
    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(80 + i, floor, {}, 80 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

      for (const c of cells) {
        if (c.sx < 0) continue
        const s = plan.sq[c.sy * plan.n + c.sx]
        if (s.kind !== 'wall') continue
        const besideOpening =
          plan.doors.some((d) => Math.abs(d.x - c.sx) + Math.abs(d.y - c.sy) === 1) ||
          plan.entry.some((q) => Math.abs(q.x - c.sx) + Math.abs(q.y - c.sy) === 1)
        if (besideOpening) continue
        // Pilaster shafts come down over the stepped base (engaged columns), so they have no steps.
        const onNS = c.sy === 0 || c.sy === plan.n - 1
        const onWE = c.sx === 0 || c.sx === plan.n - 1
        const along = onNS ? c.sx : c.sy
        const half = plan.n / 2
        const alongDist = onNS ? Math.abs(c.x - (c.sx - half + 0.5)) : Math.abs(c.z - (c.sy - half + 0.5))
        const { pilasterSpacing, pilasterWidth } = map3dData.walls
        const pilasterShaft =
          onNS !== onWE &&
          along % pilasterSpacing === Math.floor(pilasterSpacing / 2) &&
          alongDist < pilasterWidth / 2
        if (pilasterShaft) continue

        let maxFloorH = -Infinity
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const nx = c.sx + dx
          const ny = c.sy + dy
          if (nx < 0 || ny < 0 || nx >= plan.n || ny >= plan.n) continue
          const nb = plan.sq[ny * plan.n + nx]
          if (nb.kind === 'floor') maxFloorH = Math.max(maxFloorH, nb.h)
        }
        if (maxFloorH === -Infinity) continue

        if (wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) < stepWidth) {
          checked++
          const { stepJitter, stepSkipChance } = map3dData.walls
          const h = cellTop(c, ctx)
          if (c.r3 >= stepSkipChance) {
            // A first-step column, spread by stepJitter.
            expect(Math.abs(h - (maxFloorH + steps[0]))).toBeLessThanOrEqual(stepJitter / 2 + 1e-9)
          } else {
            // A skipped step rises with the wall body.
            expect(h).toBeGreaterThan(maxFloorH + steps[0])
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('raises pilaster body cells above neighbouring non-pilaster, non-broken wall body cells on the same wall', () => {
    const { stepWidth, steps, pilasterWidth } = map3dData.walls
    const bodyDepth = steps.length * stepWidth
    let pilasterRooms = 0
    let pairsChecked = 0
    let pilasterSum = 0
    let pilasterCount = 0
    let neighborSum = 0
    let neighborCount = 0

    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(80 + i, floor, { elevation: 1 }, 80 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })
      const n = plan.n
      const half = n / 2

      const bodyBySq = new Map<string, { h: number; alongDist: number }[]>()
      for (const c of cells) {
        if (c.sx < 0) continue
        if (plan.sq[c.sy * n + c.sx].kind !== 'wall') continue
        if (wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) < bodyDepth) continue
        const onNS = c.sy === 0 || c.sy === n - 1
        const alongDist = onNS ? Math.abs(c.x - (c.sx - half + 0.5)) : Math.abs(c.z - (c.sy - half + 0.5))
        const key = `${c.sx},${c.sy}`
        const list = bodyBySq.get(key)
        if (list) list.push({ h: cellTop(c, ctx), alongDist })
        else bodyBySq.set(key, [{ h: cellTop(c, ctx), alongDist }])
      }

      let roomHasPilaster = false
      for (let sy = 0; sy < n; sy++) {
        for (let sx = 0; sx < n; sx++) {
          if (!isPilasterWallSq(plan, sx, sy) || isDoorNear(plan, sx, sy)) continue
          const pilasterCells = (bodyBySq.get(`${sx},${sy}`) ?? []).filter((e) => e.alongDist < pilasterWidth / 2)
          if (pilasterCells.length === 0) continue
          roomHasPilaster = true

          const pSq = plan.sq[sy * n + sx]
          const pBase = floorAroundSq(plan, sx, sy)
          const onNS = sy === 0 || sy === n - 1
          const stepDirs = onNS
            ? [
                [-1, 0],
                [1, 0],
              ]
            : [
                [0, -1],
                [0, 1],
              ]

          for (const [dx, dy] of stepDirs) {
            const nx = sx + dx
            const ny = sy + dy
            if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue
            if ((nx === 0 || nx === n - 1) && (ny === 0 || ny === n - 1)) continue
            if (plan.sq[ny * n + nx].kind !== 'wall') continue
            if (isPilasterWallSq(plan, nx, ny) || isDoorNear(plan, nx, ny)) continue
            const nbCells = bodyBySq.get(`${nx},${ny}`) ?? []
            if (nbCells.length === 0) continue

            const nSq = plan.sq[ny * n + nx]
            const nBase = floorAroundSq(plan, nx, ny)
            const expectedNb = nBase + nSq.top
            if (nbCells[0].h < expectedNb - 0.35) continue

            pairsChecked++
            const minPilasterRel = Math.min(...pilasterCells.map((e) => e.h - pBase - pSq.top))
            const maxNbRel = Math.max(...nbCells.map((e) => e.h - nBase - nSq.top))
            expect(minPilasterRel).toBeGreaterThan(maxNbRel)

            for (const e of pilasterCells) {
              pilasterSum += e.h
              pilasterCount++
            }
            for (const e of nbCells) {
              neighborSum += e.h
              neighborCount++
            }
          }
        }
      }
      if (roomHasPilaster) pilasterRooms++
    }

    expect(pilasterRooms).toBeGreaterThanOrEqual(1)
    expect(pairsChecked).toBeGreaterThan(0)
    expect(pilasterSum / pilasterCount).toBeGreaterThan(neighborSum / neighborCount)
  })

  it('breaks between 5% and 40% of wall squares across 20 rooms', () => {
    const { stepWidth, steps } = map3dData.walls
    const bodyDepth = steps.length * stepWidth
    let totalWallSquares = 0
    let brokenWallSquares = 0

    for (let i = 0; i < 20; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(400 + i, floor, {}, 400 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

      const bodyHeightsBySq = new Map<string, number[]>()
      for (const c of cells) {
        if (c.sx < 0) continue
        if (plan.sq[c.sy * plan.n + c.sx].kind !== 'wall') continue
        if (wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) < bodyDepth) continue
        const key = `${c.sx},${c.sy}`
        const list = bodyHeightsBySq.get(key)
        if (list) list.push(cellTop(c, ctx))
        else bodyHeightsBySq.set(key, [cellTop(c, ctx)])
      }

      for (let sy = 0; sy < plan.n; sy++) {
        for (let sx = 0; sx < plan.n; sx++) {
          const s = plan.sq[sy * plan.n + sx]
          if (s.kind !== 'wall') continue
          const bodyHeights = bodyHeightsBySq.get(`${sx},${sy}`)
          if (!bodyHeights || bodyHeights.length === 0) continue
          totalWallSquares++
          const expected =
            floorAroundSq(plan, sx, sy) + s.top + (isDoorNear(plan, sx, sy) ? map3dData.heights.doorSideRaise : 0)
          const mean = bodyHeights.reduce((a, b) => a + b, 0) / bodyHeights.length
          if (mean < expected - 0.35) brokenWallSquares++
        }
      }
    }

    expect(totalWallSquares).toBeGreaterThan(0)
    const fraction = brokenWallSquares / totalWallSquares
    expect(fraction).toBeGreaterThanOrEqual(0.05)
    expect(fraction).toBeLessThanOrEqual(0.4)
  })

  it('keeps body top spread inside a single non-broken, non-pilaster wall square within bodyJitter plus crown spread', () => {
    const { stepWidth, steps, bodyJitter, crown } = map3dData.walls
    // Crown offsets can hide a broken drop from the skip check below, so broken jitter is allowed too.
    const crownSpread = Math.max(...crown.steps) - Math.min(...crown.steps) + crown.jitter + map3dData.walls.brokenJitter
    const bodyDepth = steps.length * stepWidth
    let checked = 0

    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(80 + i, floor, {}, 80 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

      const bodyHeightsBySq = new Map<string, number[]>()
      for (const c of cells) {
        if (c.sx < 0) continue
        if (plan.sq[c.sy * plan.n + c.sx].kind !== 'wall') continue
        if (wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) < bodyDepth) continue
        const key = `${c.sx},${c.sy}`
        const list = bodyHeightsBySq.get(key)
        if (list) list.push(cellTop(c, ctx))
        else bodyHeightsBySq.set(key, [cellTop(c, ctx)])
      }

      for (let sy = 0; sy < plan.n; sy++) {
        for (let sx = 0; sx < plan.n; sx++) {
          const s = plan.sq[sy * plan.n + sx]
          if (s.kind !== 'wall' || isPilasterWallSq(plan, sx, sy)) continue
          const bodyHeights = bodyHeightsBySq.get(`${sx},${sy}`)
          if (!bodyHeights || bodyHeights.length < 2) continue
          const expected =
            floorAroundSq(plan, sx, sy) + s.top + (isDoorNear(plan, sx, sy) ? map3dData.heights.doorSideRaise : 0)
          if (bodyHeights[0] < expected - 0.35) continue

          checked++
          const spread = Math.max(...bodyHeights) - Math.min(...bodyHeights)
          expect(spread).toBeLessThanOrEqual(bodyJitter + crownSpread + 0.01)
        }
      }
    }

    expect(checked).toBeGreaterThan(0)
  })

  it('applies void depth, hole depth, and raise overrides', () => {
    const splitRoom = buildCombatRoom(120, 2, { shape: 'split-chamber', size: 'medium', terrain: [] })
    const splitLook = roomLook(playerView(splitRoom), 'run-test')!
    const splitPlan = makePlan(splitLook)
    const splitCells = makeCells(splitLook.squares, splitLook.seed, { limit: sizeLimit(splitPlan) })

    const floorCells = splitCells.filter((c) => {
      if (c.sx < 0) return false
      const s = splitPlan.sq[c.sy * splitPlan.n + c.sx]
      return s.kind === 'floor' && !s.feature && !s.stair
    })
    expect(floorCells.length).toBeGreaterThanOrEqual(2)

    const holeCell = floorCells[0]
    const holeKey = `${holeCell.sx},${holeCell.sy}`
    const raiseCell = floorCells.find((c) => `${c.sx},${c.sy}` !== holeKey)!
    const raiseKey = `${raiseCell.sx},${raiseCell.sy}`
    const raiseAmount = 2.5

    const ctx: HeightCtx = {
      plan: splitPlan,
      raise: new Map([[raiseKey, raiseAmount]]),
      holes: new Set([holeKey]),
    }

    let voidChecked = 0
    let holeChecked = 0
    let raiseChecked = 0
    for (const c of splitCells) {
      if (c.sx < 0) continue
      const s = splitPlan.sq[c.sy * splitPlan.n + c.sx]
      const key = `${c.sx},${c.sy}`
      if (key === holeKey) {
        holeChecked++
        const top = cellTop(c, ctx)
        const near = nearestWalkable(splitPlan, c.x, c.z, c.sx, c.sy, ctx.holes)
        if (near.dist >= map3dData.void.rim.width) {
          expect(top).toBe(map3dData.heights.holeDepth)
        } else {
          const isLedge = top >= near.h - 1.9 - 1e-9 && top <= near.h - 0.45 + 1e-9
          expect(isLedge || top === map3dData.heights.holeDepth).toBe(true)
        }
      } else if (key === raiseKey) {
        raiseChecked++
        const h = cellTop(c, ctx)
        expect(h).toBeGreaterThanOrEqual(s.h + raiseAmount)
        expect(h).toBeLessThanOrEqual(s.h + raiseAmount + map3dData.heights.raiseJitter + 1e-9)
      } else if (s.kind === 'void') {
        voidChecked++
        const top = cellTop(c, ctx)
        const near = nearestWalkable(splitPlan, c.x, c.z, c.sx, c.sy, ctx.holes)
        const cw = map3dData.void.chasmWall
        const minTop = near.h - cw.bottomDrop - cw.jitter - 1e-9
        const maxTop = near.h - cw.topDrop + 1e-9
        if (near.dist >= cw.width) {
          expect(top).toBe(map3dData.heights.voidDepth)
        } else {
          expect(top).toBeGreaterThanOrEqual(minTop)
          expect(top).toBeLessThanOrEqual(maxTop)
        }
      }
    }
    expect(voidChecked).toBeGreaterThan(0)
    expect(holeChecked).toBeGreaterThan(0)
    expect(raiseChecked).toBeGreaterThan(0)
  })

  it('places elevation 4 pit cells within 0.2 of minus pitDepth', () => {
    const pitRoom = buildCombatRoom(200, 3, { shape: 'hex-hall', size: 'medium', elevation: 4, terrain: [] })
    const look = roomLook(playerView(pitRoom), 'run-test')!
    const plan = makePlan(look)
    expect(plan.pit).toBeDefined()

    const pit = plan.pit!
    const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
    const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan) })

    // Columns within void.dropWall.width of the pit edge form the rim and wall band; the rest is the pit floor.
    const half = plan.n / 2
    const rimW = map3dData.void.dropWall.width
    let checked = 0
    for (const c of cells) {
      if (c.sx >= pit.x && c.sx < pit.x + pit.w && c.sy >= pit.y && c.sy < pit.y + pit.h) {
        const inX = Math.min(c.x - (pit.x - half), pit.x + pit.w - half - c.x)
        const inZ = Math.min(c.z - (pit.y - half), pit.y + pit.h - half - c.z)
        if (Math.min(inX, inZ) < rimW) continue
        checked++
        expect(Math.abs(cellTop(c, ctx) - -map3dData.pitDepth)).toBeLessThanOrEqual(0.2)
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('prevents columns from straddling height boundaries across 20 mixed rooms', () => {
    const shapes = layoutsData.shapes.map((s) => s.id)
    const profiles = map3dData.profiles as Record<string, unknown>
    const { edgeTolerance } = map3dData.heights

    for (let i = 0; i < 20; i++) {
      const floor = 1 + (i % 4)
      const shape = shapes[i % shapes.length]
      const elevation = 1 + (i % 4)
      const room = buildCombatRoom(300 + i, floor, { shape, elevation }, 300 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan), seams: heightSeams(plan) })
      const half = plan.n / 2

      for (const c of cells) {
        if (c.sx < 0) continue
        const cellSq = plan.sq[c.sy * plan.n + c.sx]
        if (cellSq.feature && cellSq.feature in profiles) continue

        // Squares the column touches, by index. Only edge-adjacent pairs must match:
        // seams sit on square edges, and a gentle slope may add up across a corner.
        const sqs: Sq[] = [cellSq]
        const idx: number[] = [c.sy * plan.n + c.sx]
        for (const [vx, vz] of c.poly) {
          const px = vx + (c.x - vx) * 0.02
          const pz = vz + (c.z - vz) * 0.02
          const vsx = Math.floor(px + half)
          const vsy = Math.floor(pz + half)
          if (vsx < 0 || vsy < 0 || vsx >= plan.n || vsy >= plan.n) continue
          const vs = plan.sq[vsy * plan.n + vsx]
          if (!sqs.includes(vs)) {
            sqs.push(vs)
            idx.push(vsy * plan.n + vsx)
          }
        }
        if (sqs.length < 2) continue

        for (let a = 0; a < sqs.length; a++) {
          for (let b = a + 1; b < sqs.length; b++) {
            const sa = sqs[a]
            const sb = sqs[b]
            const ax = idx[a] % plan.n
            const ay = Math.floor(idx[a] / plan.n)
            const bx = idx[b] % plan.n
            const by = Math.floor(idx[b] / plan.n)
            if (Math.abs(ax - bx) + Math.abs(ay - by) !== 1) continue
            if (sa.stair && sb.stair) continue
            // A plain obstacle cluster is one hex lattice; each column takes its own cluster height.
            const plainBlock = (s: Sq) => s.kind === 'block' && !s.wallish && !s.feature
            if (plainBlock(sa) && plainBlock(sb)) continue
            if (cellSq.stair && sa !== cellSq && sb !== cellSq && (sa.stair || sb.stair)) continue
            const diff = Math.abs(effHeight(sa) - effHeight(sb))
            expect(
              diff,
              `room=${i} shape=${shape} elev=${elevation} cell=(${c.sx},${c.sy}) across=${c.across}`,
            ).toBeLessThanOrEqual(edgeTolerance)
          }
        }
      }
    }
  })

  it('gives split-chamber chasm edges a steep falling wall band', () => {
    const look = reviewLook({
      seed: 120,
      floor: 1,
      shape: 'split-chamber',
      size: 'large',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const stone = buildStone(look)
    const { plan, cells, tops } = stone

    let lowestFloor = Infinity
    for (const sq of plan.sq) {
      if (sq.kind === 'floor' || sq.kind === 'door' || sq.kind === 'entry' || sq.kind === 'drop') {
        if (sq.h < lowestFloor) lowestFloor = sq.h
      }
    }
    expect(lowestFloor).toBeLessThan(Infinity)

    const emptyHoles = new Set<string>()
    const cw = map3dData.void.chasmWall
    const bandCells: { d: number; top: number }[] = []
    let atVoidDepth = 0
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.sx < 0) continue
      const sq = plan.sq[c.sy * plan.n + c.sx]
      if (sq.kind !== 'void') continue
      const top = tops[i]
      const near = nearestWalkable(plan, c.x, c.z, c.sx, c.sy, emptyHoles)
      const inBand = near.dist < cw.width
      if (!inBand) {
        expect(top).toBe(map3dData.heights.voidDepth)
        atVoidDepth++
        // Void cells inside the band fall from lowestFloor - topDrop.
      } else {
        const maxTop = lowestFloor - cw.topDrop + 1e-9
        expect(top).toBeLessThanOrEqual(maxTop)
        expect(top).toBeGreaterThanOrEqual(near.h - cw.bottomDrop - cw.jitter - 1e-9)
        expect(top).toBeLessThanOrEqual(near.h - cw.topDrop + 1e-9)
        bandCells.push({ d: near.dist, top })
      }
    }

    expect(bandCells.length).toBeGreaterThan(0)
    expect(atVoidDepth).toBeGreaterThan(0)
    bandCells.sort((a, b) => a.d - b.d)
    for (let i = 0; i < bandCells.length; i++) {
      for (let j = i + 1; j < bandCells.length; j++) {
        if (bandCells[j].d - bandCells[i].d > 0.1) {
          expect(bandCells[i].top).toBeGreaterThanOrEqual(bandCells[j].top - cw.jitter - 1e-6)
        }
      }
    }
  })

  it('gives R2 split-chamber a dense chasm wall band without pulling floor or bridge cells down', () => {
    const r2 = REVIEW_SHOTS.find((s) => s.id === 'r2')!
    const { plan, cells, tops } = buildStone(shotLook(r2))
    const cw = map3dData.void.chasmWall
    const emptyHoles = new Set<string>()
    let bandCount = 0

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.sx < 0) continue
      const sq = plan.sq[c.sy * plan.n + c.sx]
      const top = tops[i]
      if (sq.kind === 'void') {
        // P1g review round 3: the band is narrow, so the chasm reads as a clean trench.
        // The row of chasm-side half pavers along each edge must all sit below the floor.
        const near = nearestWalkable(plan, c.x, c.z, c.sx, c.sy, emptyHoles)
        if (near.dist < 0.5) {
          bandCount++
          expect(top).toBeLessThanOrEqual(near.h - cw.topDrop + 1e-6)
        }
      } else if (sq.kind === 'floor' || sq.kind === 'door' || sq.kind === 'entry') {
        expect(top).toBeGreaterThanOrEqual(sq.h - 0.1)
      }
    }

    expect(bandCount).toBeGreaterThanOrEqual(20)
  })

  it('gives a pit hole broken ledge columns near its edge and keeps holeDepth in the middle', () => {
    const look = reviewLook({
      seed: 240,
      floor: 1,
      shape: 'hex-hall',
      size: 'large',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const probePlan = makePlan(look)
    const holes = new Set<string>()
    for (let y = 1; y <= probePlan.n - 4 && holes.size === 0; y++) {
      for (let x = 1; x <= probePlan.n - 4 && holes.size === 0; x++) {
        let allFloor = true
        for (let dy = 0; dy < 3 && allFloor; dy++) {
          for (let dx = 0; dx < 3 && allFloor; dx++) {
            const sq = probePlan.sq[(y + dy) * probePlan.n + (x + dx)]
            if (sq.kind !== 'floor' || sq.feature || sq.stair) allFloor = false
          }
        }
        if (allFloor) {
          for (let dy = 0; dy < 3; dy++) {
            for (let dx = 0; dx < 3; dx++) holes.add(`${x + dx},${y + dy}`)
          }
        }
      }
    }
    expect(holes.size).toBe(9)

    const stone = buildStone(look, { holes })
    const { plan, cells, tops } = stone
    let edgeLedges = 0
    let middleDepths = 0

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.sx < 0 || !holes.has(`${c.sx},${c.sy}`)) continue
      const top = tops[i]
      const near = nearestWalkable(plan, c.x, c.z, c.sx, c.sy, holes)
      if (near.dist >= map3dData.void.rim.width) {
        middleDepths++
        expect(top).toBe(map3dData.heights.holeDepth)
      } else if (top !== map3dData.heights.holeDepth) {
        edgeLedges++
        expect(top).toBeGreaterThanOrEqual(near.h - 1.9 - 1e-9)
        expect(top).toBeLessThanOrEqual(near.h - 0.45 + 1e-9)
      }
    }

    expect(edgeLedges).toBeGreaterThan(0)
    expect(middleDepths).toBeGreaterThan(0)
  })

  it('builds a deterministic walled bridge in R2 with full deck, void-edge parapets, and four corner posts', () => {
    const r2Opts = {
      seed: 202,
      floor: 1,
      shape: 'split-chamber',
      size: 'medium',
      elevation: 1,
      lighting: 'bright-rune-light',
      terrain: [] as string[],
    }
    const stoneA = buildStone(reviewLook(r2Opts))
    const stoneB = buildStone(reviewLook(r2Opts))
    expect(stoneA.cells).toEqual(stoneB.cells)
    expect(Array.from(stoneA.tops)).toEqual(Array.from(stoneB.tops))

    const { plan, cells, tops } = stoneA
    const n = plan.n
    const half = n / 2
    const bridgeFeature = map3dData.shapes['split-chamber'].bridgeFeature
    const cfg = map3dData.profiles.bridge
    const maxEdgeDist = Math.max(cfg.parapetWidth, cfg.postSize)

    let minCol = Infinity
    let maxCol = -Infinity
    let minRow = Infinity
    let maxRow = -Infinity
    for (let k = 0; k < plan.sq.length; k++) {
      const q = plan.sq[k]
      if (q.feature === bridgeFeature && q.kind !== 'void') {
        const col = k % n
        const row = (k / n) | 0
        if (col < minCol) minCol = col
        if (col > maxCol) maxCol = col
        if (row < minRow) minRow = row
        if (row > maxRow) maxRow = row
      }
    }
    expect(minCol).toBeLessThanOrEqual(maxCol)
    const minX = minCol - half
    const maxX = maxCol + 1 - half
    const minZ = minRow - half
    const maxZ = maxRow + 1 - half

    const bridgeCells = cells
      .map((c, i) => ({ c, top: tops[i], sq: c.sx >= 0 ? plan.sq[c.sy * n + c.sx] : null }))
      .filter((e): e is { c: (typeof cells)[number]; top: number; sq: Sq } =>
        e.sq !== null && e.sq.feature === bridgeFeature && e.sq.kind !== 'void',
      )
    expect(bridgeCells.length).toBeGreaterThan(0)

    const deckCols: typeof bridgeCells = []
    const parapetCols: typeof bridgeCells = []
    const postCols: typeof bridgeCells = []
    for (const entry of bridgeCells) {
      const { c, top, sq } = entry
      expect(top).toBeGreaterThan(map3dData.heights.voidDepth + 1)

      const deck = sq.h + cfg.raise
      const parapet = deck + cfg.parapetHeight
      const post = deck + cfg.postHeight
      const inPost =
        (c.x - minX < cfg.postSize || maxX - c.x < cfg.postSize) &&
        (c.z - minZ < cfg.postSize || maxZ - c.z < cfg.postSize)
      const inParapet = c.z - minZ < cfg.parapetWidth || maxZ - c.z < cfg.parapetWidth

      if (inPost) {
        postCols.push(entry)
        expect(top).toBeGreaterThanOrEqual(post - 1e-6)
        expect(top).toBeLessThanOrEqual(post + 0.04)
      } else if (inParapet) {
        parapetCols.push(entry)
        expect(top).toBeGreaterThanOrEqual(parapet - 1e-6)
        expect(top).toBeLessThanOrEqual(parapet + 0.04)
      } else {
        deckCols.push(entry)
        expect(top).toBeGreaterThanOrEqual(deck - 1e-6)
        expect(top).toBeLessThanOrEqual(deck + 0.04)
      }
    }

    expect(deckCols.length).toBeGreaterThan(0)
    expect(parapetCols.some((e) => e.c.z - minZ < cfg.parapetWidth)).toBe(true)
    expect(parapetCols.some((e) => maxZ - e.c.z < cfg.parapetWidth)).toBe(true)

    const corners = [
      { name: 'NW', hit: (x: number, z: number) => x - minX < cfg.postSize && z - minZ < cfg.postSize },
      { name: 'NE', hit: (x: number, z: number) => maxX - x < cfg.postSize && z - minZ < cfg.postSize },
      { name: 'SW', hit: (x: number, z: number) => x - minX < cfg.postSize && maxZ - z < cfg.postSize },
      { name: 'SE', hit: (x: number, z: number) => maxX - x < cfg.postSize && maxZ - z < cfg.postSize },
    ]
    for (const corner of corners) {
      expect(postCols.some((e) => corner.hit(e.c.x, e.c.z)), `corner ${corner.name}`).toBe(true)
    }

    for (const { c } of [...parapetCols, ...postCols]) {
      const edgeDist = Math.min(c.x - minX, maxX - c.x, c.z - minZ, maxZ - c.z)
      expect(edgeDist).toBeLessThanOrEqual(maxEdgeDist + 1e-6)
    }
  })

  it('orients walled bridge parapets and posts along x-void edges when the chasm runs east-west', () => {
    const n = 10
    const half = n / 2
    const bridgeFeature = map3dData.shapes['split-chamber'].bridgeFeature
    const cfg = map3dData.profiles.bridge
    const sq: Sq[] = Array.from({ length: n * n }, (_, k) => {
      const x = k % n
      const y = (k / n) | 0
      if (x === 0 || y === 0 || x === n - 1 || y === n - 1) {
        return { kind: 'wall', h: 0, top: 5, arch: false }
      }
      if (y === 4 || y === 5) {
        if (x === 4 || x === 5) return { kind: 'floor', h: 0, top: 0, arch: false, feature: bridgeFeature }
        return { kind: 'void', h: -12, top: -12, arch: false }
      }
      return { kind: 'floor', h: 0, top: 0, arch: false }
    })
    sq[4].kind = 'door'
    sq[9 * n + 4].kind = 'entry'

    const plan: Plan = {
      n,
      sq,
      doors: [{ x: 4, y: 0, side: 'north', exit: 1 }],
      entry: [{ x: 4, y: 9 }],
      entrySide: 'south',
      routes: {},
      unreachable: [],
      carved: 0,
      hanging: [],
    }
    const ctx: HeightCtx = { plan, raise: new Map(), holes: new Set() }
    const cells = makeCells(n, 202, { limit: sizeLimit(plan), seams: heightSeams(plan) })

    const minX = 4 - half
    const maxX = 6 - half
    const minZ = 4 - half
    const maxZ = 6 - half

    let deckCount = 0
    let minXParapet = 0
    let maxXParapet = 0
    const postHits = [0, 0, 0, 0]

    for (const c of cells) {
      if (c.sx < 0) continue
      const s = plan.sq[c.sy * n + c.sx]
      if (s.feature !== bridgeFeature || s.kind === 'void') continue
      const top = cellTop(c, ctx)
      const deck = s.h + cfg.raise
      const parapet = deck + cfg.parapetHeight
      const post = deck + cfg.postHeight

      const inLeft = c.x - minX < cfg.postSize
      const inRight = maxX - c.x < cfg.postSize
      const inTop = c.z - minZ < cfg.postSize
      const inBot = maxZ - c.z < cfg.postSize
      if ((inLeft || inRight) && (inTop || inBot)) {
        expect(top).toBeGreaterThanOrEqual(post - 1e-6)
        expect(top).toBeLessThanOrEqual(post + 0.04)
        if (inLeft && inTop) postHits[0]++
        if (inRight && inTop) postHits[1]++
        if (inLeft && inBot) postHits[2]++
        if (inRight && inBot) postHits[3]++
      } else if (c.x - minX < cfg.parapetWidth) {
        expect(top).toBeGreaterThanOrEqual(parapet - 1e-6)
        expect(top).toBeLessThanOrEqual(parapet + 0.04)
        minXParapet++
      } else if (maxX - c.x < cfg.parapetWidth) {
        expect(top).toBeGreaterThanOrEqual(parapet - 1e-6)
        expect(top).toBeLessThanOrEqual(parapet + 0.04)
        maxXParapet++
      } else {
        expect(top).toBeGreaterThanOrEqual(deck - 1e-6)
        expect(top).toBeLessThanOrEqual(deck + 0.04)
        deckCount++
      }
    }

    expect(deckCount).toBeGreaterThan(0)
    expect(minXParapet).toBeGreaterThan(0)
    expect(maxXParapet).toBeGreaterThan(0)
    for (const count of postHits) expect(count).toBeGreaterThan(0)
  })

  it('contains no banned Math calls, rendering imports, or hardcoded terrain/tag id literals', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(heightsText).not.toMatch(bannedMath)
    expect(heightsText).not.toMatch(/concepts\/|['"]three['"]|['"]react['"]|['"]react-dom['"]/)

    const ids = new Set<string>([
      ...layoutsData.terrain.map((t) => t.id),
      ...Object.keys(map3dData.features),
      ...Object.keys(map3dData.profiles),
      map3dData.shapes['split-chamber'].bridgeFeature,
      map3dData.shapes.ring.daisFeature,
      map3dData.features.fissure.runFeature,
      map3dData.features['narrow-catwalk'].dropFeature,
    ])

    // Profile type names (such as 'pillar') are code literals even when a feature shares the name.
    const profileTypes = new Set(
      Object.values(map3dData.profiles as Record<string, unknown>)
        .map((v) => (v && typeof v === 'object' ? (v as { profile?: unknown }).profile : undefined))
        .filter((v): v is string => typeof v === 'string'),
    )
    for (const id of ids) {
      if (profileTypes.has(id)) continue
      expect(heightsText).not.toContain(`'${id}'`)
      expect(heightsText).not.toContain(`"${id}"`)
    }
  })

  it('gives R4 elevation drop pit a steep wall band, a broken hex rim and a chipped floor lip', () => {
    const look = reviewLook({
      seed: 404,
      floor: 1,
      shape: 'column-forest',
      size: 'large',
      elevation: 4,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const { plan, cells, tops } = buildStone(look)
    expect(plan.pit).toBeDefined()

    const n = plan.n
    const half = n / 2
    const dropWall = map3dData.void.dropWall
    const dropRim = map3dData.void.dropRim
    const { dropJitter, floorJitter } = map3dData.heights

    const nearestMatch = (
      x: number,
      z: number,
      sx: number,
      sy: number,
      match: (nb: Sq) => boolean,
    ): { dist: number; h: number } => {
      let best = Infinity
      let bestH = 0
      for (let dy = -1; dy <= 1; dy++) {
        const ny = sy + dy
        if (ny < 0 || ny >= n) continue
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const nx = sx + dx
          if (nx < 0 || nx >= n) continue
          const nb = plan.sq[ny * n + nx]
          if (!match(nb)) continue
          const rx = nx - half
          const rz = ny - half
          const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
          const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
          const d = Math.sqrt(cx * cx + cz * cz)
          if (d < best) {
            best = d
            bestH = nb.h
          }
        }
      }
      return { dist: best, h: bestH }
    }

    const bandCells: { d: number; top: number }[] = []
    const centreCellBySq = new Map<number, { idx: number; dist2: number }>()
    let rimPieces = 0
    let pitFloorCount = 0
    let chippedCount = 0
    let farFloorCount = 0

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.sx < 0) continue
      const sqIdx = c.sy * n + c.sx
      const sq = plan.sq[sqIdx]
      const top = tops[i]

      if (sq.kind === 'drop') {
        const lx = c.x - (c.sx - half + 0.5)
        const lz = c.z - (c.sy - half + 0.5)
        const dist2 = lx * lx + lz * lz
        const prev = centreCellBySq.get(sqIdx)
        if (!prev || dist2 < prev.dist2) centreCellBySq.set(sqIdx, { idx: i, dist2 })
        const near = nearestMatch(
          c.x,
          c.z,
          c.sx,
          c.sy,
          (nb) => (nb.kind === 'floor' || nb.kind === 'door' || nb.kind === 'entry') && nb.h > sq.h,
        )

        if (near.dist >= dropWall.width) {
          pitFloorCount++
          expect(Math.abs(top - sq.h)).toBeLessThanOrEqual(dropJitter / 2 + 1e-6)
        } else if (near.h - top <= dropWall.rimDrop[1] + 1e-6) {
          rimPieces++
          expect(top).toBeLessThanOrEqual(near.h - dropWall.rimDrop[0] + 1e-6)
          expect(near.dist).toBeLessThan(dropWall.rimWidth)
        } else {
          expect(top).toBeGreaterThanOrEqual(sq.h - 1e-9)
          expect(top).toBeLessThanOrEqual(near.h - dropWall.topDrop + 1e-9)
          bandCells.push({ d: near.dist, top })
        }
      } else if ((sq.kind === 'floor' || sq.kind === 'door' || sq.kind === 'entry') && !sq.feature && !sq.stair) {
        const nearDrop = nearestMatch(c.x, c.z, c.sx, c.sy, (nb) => nb.kind === 'drop' && nb.h < sq.h)
        if (nearDrop.dist < dropRim.lipWidth) {
          if (top < sq.h - 1e-5) {
            chippedCount++
            expect(sq.h - top).toBeLessThanOrEqual(dropRim.lipDrop[1] + 1e-5)
          } else {
            expect(top).toBeGreaterThanOrEqual(sq.h - 1e-6)
            expect(top).toBeLessThanOrEqual(sq.h + floorJitter + 1e-6)
          }
        } else {
          farFloorCount++
          expect(top).toBeGreaterThanOrEqual(sq.h - 1e-6)
          expect(top).toBeLessThanOrEqual(sq.h + floorJitter + 1e-6)
        }
      }
    }

    expect(pitFloorCount).toBeGreaterThan(0)
    expect(rimPieces).toBeGreaterThanOrEqual(8)
    expect(bandCells.length).toBeGreaterThan(0)
    bandCells.sort((a, b) => a.d - b.d)
    for (let i = 0; i < bandCells.length; i++) {
      for (let j = i + 1; j < bandCells.length; j++) {
        if (bandCells[j].d - bandCells[i].d > 0.08) {
          expect(bandCells[i].top).toBeGreaterThanOrEqual(bandCells[j].top - dropWall.jitter - 1e-6)
        }
      }
    }

    let dropSquareCount = 0
    for (let k = 0; k < plan.sq.length; k++) {
      if (plan.sq[k].kind !== 'drop') continue
      dropSquareCount++
      const centre = centreCellBySq.get(k)
      expect(centre).toBeDefined()
      expect(Math.abs(tops[centre!.idx] - plan.sq[k].h)).toBeLessThanOrEqual(dropJitter / 2 + 1e-6)
    }
    expect(dropSquareCount).toBeGreaterThan(0)

    expect(chippedCount).toBeGreaterThan(0)
    expect(farFloorCount).toBeGreaterThan(0)
  })

  it('keeps tiered-stair treads on clean rounded steps without partial jagged neighbours', () => {
    const look = reviewLook({
      seed: 303,
      floor: 2,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const { plan, cells, tops } = buildStone(look)
    expect(plan.stairRise).toBeDefined()

    const { stairTread, stairJitter } = map3dData.heights
    let stairCells = 0
    let stairNbPairs = 0

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      if (c.sx < 0) continue
      const sq = plan.sq[c.sy * plan.n + c.sx]
      if (!sq.stair) continue

      stairCells++
      const top = tops[i]
      const nearestMultiple = Math.round(top / stairTread) * stairTread
      expect(Math.abs(top - nearestMultiple)).toBeLessThanOrEqual(stairJitter + 1e-6)

      const cellBin = Math.round(plan.stairRise!(c.x, c.z)! / stairTread)
      for (const [vx, vz] of c.poly) {
        const px = vx + (c.x - vx) * 0.02
        const pz = vz + (c.z - vz) * 0.02
        expect(Math.round(plan.stairRise!(px, pz)! / stairTread)).toBe(cellBin)
      }

      for (const j of c.nb) {
        const nb = cells[j]
        if (nb.sx < 0) continue
        const nbSq = plan.sq[nb.sy * plan.n + nb.sx]
        if (!nbSq.stair) continue

        stairNbPairs++
        const diff = Math.abs(top - tops[j])
        const sameTread = diff <= 2 * stairJitter + 1e-6
        const fullStep = diff >= stairTread - 2 * stairJitter - 1e-6
        expect(sameTread || fullStep).toBe(true)
      }
    }

    expect(stairCells).toBeGreaterThan(0)
    expect(stairNbPairs).toBeGreaterThan(0)
  })

  it('adds no interior-square seams for non-stair, non-causeway rooms like hex-hall', () => {
    const look = reviewLook({
      seed: 240,
      floor: 1,
      shape: 'hex-hall',
      size: 'large',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const plan = makePlan(look)
    expect(plan.stairRise).toBeUndefined()

    const seams = heightSeams(plan)
    expect(seams.length).toBeGreaterThan(0)
    const half = plan.n / 2
    for (const s of seams) {
      for (const v of [s.x0, s.z0, s.x1, s.z1]) {
        expect(Math.abs(v + half - Math.round(v + half))).toBeLessThanOrEqual(1e-9)
      }
    }
  })

  it('orients tread seams across the climb axis and handles clamped ends accurately', () => {
    const n = 4
    const makeStairPlan = (
      entrySide: Plan['entrySide'],
      stairAt: (x: number, y: number) => boolean,
      stairRise: Plan['stairRise'],
    ): Plan => ({
      n,
      sq: Array.from({ length: n * n }, (_, k) => ({
        kind: 'floor',
        h: 0,
        top: 0,
        arch: false,
        stair: stairAt(k % n, (k / n) | 0),
      })),
      doors: [],
      entry: [],
      entrySide,
      routes: {},
      unreachable: [],
      carved: 0,
      hanging: [],
      stairRise,
    })

    const nsPlan = makeStairPlan(
      'north',
      (x, y) => (x === 1 || x === 2) && y >= 0,
      (_wx, wz) => Math.max(0, Math.min(2, wz + 0.5)),
    )
    const nsInterior = heightSeams(nsPlan).filter((s) => Math.abs(s.z0 + 2 - Math.round(s.z0 + 2)) > 1e-9)
    expect(nsInterior.length).toBe(5)
    for (const s of nsInterior) {
      expect(s.z0).toBe(s.z1)
      expect(s.x0).toBe(-1)
      expect(s.x1).toBe(1)
    }
    expect(nsInterior.map((s) => Number(s.z0.toFixed(6)))).toEqual([-0.3, 0.1, 0.5, 0.9, 1.3])

    const ewPlan = makeStairPlan(
      'east',
      (x, y) => x === 1 && (y === 1 || y === 2),
      (wx) => Math.max(0, Math.min(2, 0.5 - wx)),
    )
    const ewInterior = heightSeams(ewPlan).filter((s) => Math.abs(s.x0 + 2 - Math.round(s.x0 + 2)) > 1e-9)
    expect(ewInterior.length).toBe(3)
    for (const s of ewInterior) {
      expect(s.x0).toBe(s.x1)
      expect(s.z0).toBe(-1)
      expect(s.z1).toBe(1)
    }
    expect(ewInterior.map((s) => Number(s.x0.toFixed(6))).sort((a, b) => a - b)).toEqual([-0.9, -0.5, -0.1])
  })

  it('gives wall body cells mixed widths and stepped crown groups across 10 seeded rooms', () => {
    const { stepWidth, steps } = map3dData.walls
    const bodyDepth = steps.length * stepWidth
    const isWallSq = (s: Sq) => s.kind === 'wall' || !!s.wallish
    const hasFloorNeighbor = (plan: Plan, sx: number, sy: number) => {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = sx + dx
        const ny = sy + dy
        if (nx < 0 || ny < 0 || nx >= plan.n || ny >= plan.n) continue
        if (plan.sq[ny * plan.n + nx].kind === 'floor') return true
      }
      return false
    }

    for (let i = 0; i < 10; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(500 + i, floor, {}, 500 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const { plan, cells, tops } = buildStone(look)

      let minAcross = Infinity
      let maxAcross = -Infinity
      let floorFaceCount = 0
      let minTop = Infinity
      let maxTop = -Infinity
      const isWallBody = cells.map((c) => {
        if (c.sx < 0) return false
        const s = plan.sq[c.sy * plan.n + c.sx]
        if (!isWallSq(s)) return false
        return wallFaceDepth(plan, c.x, c.z, c.sx, c.sy) >= bodyDepth
      })

      for (let idx = 0; idx < cells.length; idx++) {
        if (!isWallBody[idx]) continue
        const c = cells[idx]
        const top = tops[idx]
        if (top < minTop) minTop = top
        if (top > maxTop) maxTop = top

        if (hasFloorNeighbor(plan, c.sx, c.sy)) {
          floorFaceCount++
          if (c.across < minAcross) minAcross = c.across
          if (c.across > maxAcross) maxAcross = c.across
        }
      }

      expect(floorFaceCount, `room i=${i} wall body cells adjacent to floor`).toBeGreaterThan(0)
      expect(maxAcross / minAcross, `room i=${i} width spread`).toBeGreaterThanOrEqual(1.8)
      expect(maxTop - minTop, `room i=${i} wall body top span`).toBeGreaterThanOrEqual(0.8)

      let pairCount = 0
      let sharedCount = 0
      for (let idx = 0; idx < cells.length; idx++) {
        if (!isWallBody[idx]) continue
        for (const j of cells[idx].nb) {
          if (j <= idx || !isWallBody[j]) continue
          pairCount++
          if (Math.abs(tops[idx] - tops[j]) <= 0.2) sharedCount++
        }
      }
      expect(pairCount, `room i=${i} wall body neighbor pairs`).toBeGreaterThan(0)
      expect(sharedCount / pairCount, `room i=${i} shared crown fraction`).toBeGreaterThanOrEqual(0.3)
    }
  })
})
