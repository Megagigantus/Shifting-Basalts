import { describe, expect, it } from 'vitest'
import { placeArena, placeMap, raisePillar } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { standeeLayout } from '../scene/standees'
import { buildStone } from './build'
import { seeded } from './seeded'

function look(seed: number) {
  const r = seeded(seed)
  const base = generateRoom(2, seed, 'combat', r)
  const room: Room = { ...base, encounter: generateEncounter(2, false, [6, 6, 6, 6], 6, r) }
  room.map = placeMap(room, r)
  return roomLook(playerView(room), 'run-build')!
}

describe('buildStone', () => {
  it('builds the identical stone twice from the same look', () => {
    const l = look(5)
    const a = buildStone(l)
    const b = buildStone(l)
    expect(a.cells.length).toBe(b.cells.length)
    expect(Array.from(a.tops)).toEqual(Array.from(b.tops))
  })

  it('gives every column a finite height and covers every square of the grid', () => {
    const s = buildStone(look(9))
    expect(s.tops.length).toBe(s.cells.length)
    for (const t of s.tops) expect(Number.isFinite(t)).toBe(true)
    const covered = new Set(s.cells.filter((c) => c.sx >= 0).map((c) => `${c.sx},${c.sy}`))
    expect(covered.size).toBe(s.plan.n * s.plan.n)
  })

  it('drops columns in holes to the hole depth', () => {
    const l = look(12)
    const holes = new Set(['3,3'])
    const s = buildStone(l, { holes })
    const inHole = s.cells.map((c, i) => ({ c, t: s.tops[i] })).filter(({ c }) => c.sx === 3 && c.sy === 3)
    expect(inHole.length).toBeGreaterThan(0)
    const base = buildStone(l)
    for (const { c, t } of inHole) expect(t).toBeLessThan(base.tops[c.i])
  })

  it('covers every plain block square with at least one cell and stays deterministic', () => {
    const l = { ...look(5), shape: 'column-forest', squares: 10 }
    const a = buildStone(l)
    const b = buildStone(l)
    expect(a.cells).toEqual(b.cells)
    expect(Array.from(a.tops)).toEqual(Array.from(b.tops))

    const plainBlocks: { sx: number; sy: number }[] = []
    for (let sy = 0; sy < a.plan.n; sy++) {
      for (let sx = 0; sx < a.plan.n; sx++) {
        const sq = a.plan.sq[sy * a.plan.n + sx]
        if (sq.kind === 'block' && !sq.wallish && !sq.feature) {
          plainBlocks.push({ sx, sy })
        }
      }
    }
    expect(plainBlocks.length).toBeGreaterThan(0)
    for (const { sx, sy } of plainBlocks) {
      expect(a.cells.some((c) => c.sx === sx && c.sy === sy)).toBe(true)
    }
  })

  it('raises a Warden arena pillar square above the floor, skips standee, and keeps every exit reachable', () => {
    const r = seeded(77)
    const base = generateRoom(1, 5, 'boss', r)
    const room: Room = { ...base, boss: { id: 'tessellated-warden', partySize: 4 } }
    room.map = raisePillar(placeArena(room)!, 'pillar', 5, 5)
    const wardenLook = roomLook(playerView(room), 'run-warden')!
    const stone = buildStone(wardenLook)

    expect(stone.plan.unreachable).toEqual([])
    const sq = stone.plan.sq[5 * stone.plan.n + 5]
    expect(sq.kind).toBe('block')
    expect(sq.feature).toBe('pillar')

    const pillarTops = stone.cells
      .map((c, i) => ({ c, top: stone.tops[i] }))
      .filter(({ c }) => c.sx === 5 && c.sy === 5)
      .map(({ top }) => top)
    expect(pillarTops.length).toBeGreaterThan(0)
    expect(Math.max(...pillarTops)).toBeGreaterThanOrEqual(sq.h + 2)
    expect(standeeLayout(stone.plan, wardenLook).some((s) => s.id === 'pillar')).toBe(false)

    // With an explicit exit on the grid, every exit remains reachable around the pillar.
    const withExit = buildStone({ ...wardenLook, exits: [{ exit: 1, x: 6, y: 0 }] })
    expect(withExit.plan.unreachable).toEqual([])
    expect(withExit.plan.routes[1]?.length).toBeGreaterThan(0)
  })

  function arenaStone(bossId: string, seed: number) {
    const r = seeded(seed)
    const base = generateRoom(2, seed, 'boss', r)
    const room: Room = { ...base, boss: { id: bossId, partySize: 4 } }
    room.map = placeArena(room)
    const arenaLook = roomLook(playerView(room), 'run-arena')!
    return { arenaLook, stone: buildStone(arenaLook), withExit: buildStone({ ...arenaLook, exits: [{ exit: 1, x: 6, y: 0 }] }) }
  }

  it("raises Kaelen and Vyr's ledges 10 ft and builds its low columns as short stone columns, exits reachable", () => {
    const { arenaLook, stone, withExit } = arenaStone('kaelen-and-vyr', 31)
    const n = stone.plan.n
    const ledges = arenaLook.areas.filter((a) => a.kind === 'ledge')
    expect(ledges).toHaveLength(2)
    const reference = buildStone({ ...arenaLook, areas: [] })
    for (const area of ledges) {
      for (let dy = 0; dy < area.h; dy++) {
        for (let dx = 0; dx < area.w; dx++) {
          const i = (area.y + dy) * n + (area.x + dx)
          expect(stone.plan.sq[i].h).toBeCloseTo(reference.plan.sq[i].h + 2, 6)
        }
      }
    }

    for (const [x, y] of [[4, 8], [9, 8]]) {
      const sq = stone.plan.sq[y * n + x]
      expect(sq.kind).toBe('block')
      expect(sq.feature).toBe('low-column')
      expect(sq.top - sq.h).toBeGreaterThanOrEqual(0.65)
      expect(sq.top - sq.h).toBeLessThanOrEqual(0.75)
    }
    expect(standeeLayout(stone.plan, arenaLook).some((sp) => sp.id === 'low-column')).toBe(false)

    expect(stone.plan.unreachable).toEqual([])
    expect(withExit.plan.unreachable).toEqual([])
    expect(withExit.plan.routes[1]?.length).toBeGreaterThan(0)
  })

  it("builds General Vane's low columns as short stone columns, exits reachable", () => {
    const { arenaLook, stone, withExit } = arenaStone('general-vane', 32)
    const n = stone.plan.n
    expect(arenaLook.structure.filter((p) => p.id === 'low-column')).toHaveLength(4)
    for (const [x, y] of [[4, 9], [6, 9], [8, 9], [9, 9]]) {
      const sq = stone.plan.sq[y * n + x]
      expect(sq.kind).toBe('block')
      expect(sq.feature).toBe('low-column')
      expect(sq.top - sq.h).toBeGreaterThanOrEqual(0.65)
      expect(sq.top - sq.h).toBeLessThanOrEqual(0.75)
    }
    expect(stone.plan.unreachable).toEqual([])
    expect(withExit.plan.unreachable).toEqual([])
    expect(withExit.plan.routes[1]?.length).toBeGreaterThan(0)
  })

  it("builds each of the Warden's four 1 x 1 tall columns as one hexagonal column inside its own square", () => {
    const { arenaLook, stone } = arenaStone('tessellated-warden', 707)
    const n = stone.plan.n
    const columns = arenaLook.structure.filter((p) => p.id === 'tall-column')
    expect(columns.map((p) => [p.x, p.y, p.w, p.h])).toEqual([
      [3, 3, 1, 1],
      [10, 3, 1, 1],
      [3, 9, 1, 1],
      [10, 9, 1, 1],
    ])
    for (const p of columns) {
      // The column occupies exactly one square of the plan.
      const blocks = stone.plan.sq.filter((s) => s.kind === 'block' && s.feature === 'tall-column')
      expect(blocks).toHaveLength(4)
      const sq = stone.plan.sq[p.y * n + p.x]
      expect(sq.kind).toBe('block')
      const inSquare = stone.cells
        .map((c, i) => ({ c, top: stone.tops[i] }))
        .filter(({ c }) => c.sx === p.x && c.sy === p.y)
      // One raised cell, not a pad of four cubes; anything else in the square is a sliver at floor level.
      const raised = inSquare.filter(({ top }) => top > sq.h + 1)
      expect(raised, `column at ${p.x},${p.y}`).toHaveLength(1)
      for (const { top } of inSquare) if (!raised.some((r) => r.top === top)) expect(top).toBeLessThan(sq.h + 0.5)
      const { c, top } = raised[0]
      expect(top).toBeGreaterThan(sq.h + 2)
      // A six-sided cell that stays inside its square.
      const x0 = p.x - n / 2
      const z0 = p.y - n / 2
      for (const [x, z] of c.poly) {
        expect(x).toBeGreaterThanOrEqual(x0 - 0.02)
        expect(x).toBeLessThanOrEqual(x0 + 1.02)
        expect(z).toBeGreaterThanOrEqual(z0 - 0.02)
        expect(z).toBeLessThanOrEqual(z0 + 1.02)
      }
      const area = Math.abs(c.poly.reduce((a, [x, z], i) => a + x * c.poly[(i + 1) % c.poly.length][1] - c.poly[(i + 1) % c.poly.length][0] * z, 0)) / 2
      expect(area).toBeGreaterThan(0.45)
      expect(area).toBeLessThan(0.75)
    }
  })
})
