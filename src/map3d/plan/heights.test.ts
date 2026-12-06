import heightsText from './heights.ts?raw'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import layoutsData from '../../data/room-layouts.json'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { cellTop, heightSeams, sizeLimit, type HeightCtx } from './heights'
import { makeCells } from './lattice'
import { makePlan, type Sq } from './layout'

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

describe('heights', () => {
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

  it('raises every wall-square cell at least 2 above the highest neighboring floor', () => {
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
        expect(cellTop(c, ctx)).toBeGreaterThanOrEqual(maxFloorH + 2)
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
        expect(cellTop(c, ctx)).toBe(map3dData.heights.holeDepth)
      } else if (key === raiseKey) {
        raiseChecked++
        const h = cellTop(c, ctx)
        expect(h).toBeGreaterThanOrEqual(s.h + raiseAmount)
        expect(h).toBeLessThanOrEqual(s.h + raiseAmount + map3dData.heights.raiseJitter + 1e-9)
      } else if (s.kind === 'void') {
        voidChecked++
        expect(cellTop(c, ctx)).toBeLessThanOrEqual(-10)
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

    let checked = 0
    for (const c of cells) {
      if (c.sx >= pit.x && c.sx < pit.x + pit.w && c.sy >= pit.y && c.sy < pit.y + pit.h) {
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

    for (const id of ids) {
      expect(heightsText).not.toContain(`'${id}'`)
      expect(heightsText).not.toContain(`"${id}"`)
    }
  })
})
