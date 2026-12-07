import { describe, expect, it } from 'vitest'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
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
})
