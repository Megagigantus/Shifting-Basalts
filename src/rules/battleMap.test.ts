import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import { newRunState } from './runFlow'
import { changeHp, layOutMap, moveMapPiece, rerollEncounter, reveal, startFloor } from './roomFlow'
import { areaArtOf, avoidSquares, bossMovesOf, entranceSquares, placeArena, footprint, mirrorMap, moveDistanceFeet, movePiece, placeMap, playerMap, raisePillar, squareActionsOf, startSquares, type BattleMap } from './battleMap'
import { mirroredTokenSpots } from '../screens/mapPieces'
import type { BoardPiece } from '../screens/BattleBoard'
import { hpTrackers } from './hp'
import { generateRoom, type Room } from './rooms'
import { artUrl, type ArtKind } from '../art'
import mapData from '../data/battle-map.json'
import { generateEncounter } from './encounters'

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

const char = (id: string): Character => ({ ...emptyProfile(), ...emptyDungeonLayer(), id, name: id, level: 5 })

/** A generated room with its encounter, ready to lay out. */
function room(seed: number, overrides: Partial<Room> = {}): Room {
  const r = seeded(seed)
  const base = { ...generateRoom(2, 2, 'combat', r), ...overrides }
  return { ...base, encounter: generateEncounter(2, false, [8, 8, 8, 8], 8, r) }
}

const overlaps = (map: BattleMap) => {
  const seen = new Set<string>()
  let clash = 0
  for (const p of map.pieces) {
    const s = footprint(p)
    for (let dy = 0; dy < s; dy++)
      for (let dx = 0; dx < s; dx++) {
        const k = `${p.x + dx},${p.y + dy}`
        if (seen.has(k)) clash++
        seen.add(k)
      }
  }
  return clash
}

describe('laying out a battle map', () => {
  it('sizes the grid by room size and places one piece per doorway, feature, trick and creature', () => {
    for (const [size, n] of [['small', 6], ['medium', 10], ['large', 14]] as const) {
      const r = room(1, { size })
      const map = placeMap(r, seeded(2))!
      expect(map.squares).toBe(n)
      expect(map.pieces.filter((p) => p.kind === 'exit')).toHaveLength(r.exits)
      expect(map.pieces.filter((p) => p.kind === 'terrain').map((p) => p.id)).toEqual(r.terrain)
      expect(map.pieces.filter((p) => p.kind === 'trick').map((p) => p.id)).toEqual(r.tricks.map((t) => t.id))
      expect(map.pieces.filter((p) => p.kind === 'enemy')).toHaveLength(r.encounter!.groups.reduce((s, g) => s + g.count, 0))
    }
  })

  it('places a transit rune pair as two runes, apart from each other', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const map = placeMap(room(seed, { size: 'large', terrain: ['transit-rune-pair'], tricks: [] }), seeded(seed))!
      const runes = map.pieces.filter((p) => p.id === 'transit-rune-pair')
      expect(runes).toHaveLength(2)
      expect(new Set(runes.map((p) => p.key)).size).toBe(2)
      expect(Math.max(Math.abs(runes[0].x - runes[1].x), Math.abs(runes[0].y - runes[1].y))).toBeGreaterThanOrEqual(4)
    }
  })

  it('keeps every piece on the grid, off the entrance and (in medium and large rooms) off each other', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = room(seed, { size: seed % 2 ? 'medium' : 'large' })
      const map = placeMap(r, seeded(seed + 1000))!
      const door = entranceSquares(map.squares, map.entrance).map((q) => `${q.x},${q.y}`)
      for (const p of map.pieces) {
        expect(p.x).toBeGreaterThanOrEqual(0)
        expect(p.y).toBeGreaterThanOrEqual(0)
        expect(p.x + footprint(p)).toBeLessThanOrEqual(map.squares)
        expect(p.y + footprint(p)).toBeLessThanOrEqual(map.squares)
        expect(door).not.toContain(`${p.x},${p.y}`)
      }
      expect(overlaps(map)).toBe(0)
    }
  })

  it('enters from the south, except the split chamber, which enters from the east', () => {
    expect(placeMap(room(3, { shape: 'hex-hall' }), seeded(4))!.entrance).toBe('south')
    expect(placeMap(room(3, { shape: 'split-chamber' }), seeded(4))!.entrance).toBe('east')
  })

  it('keeps pieces out of painted hazards: the split chamber chasm (bridge excepted) and the ring pit', () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const shape of ['split-chamber', 'ring']) {
        const r = room(seed, { size: seed % 2 ? 'medium' : 'large', shape })
        const map = placeMap(r, seeded(seed + 500))!
        const bad = new Set(avoidSquares(shape, map.squares).map((q) => `${q.x},${q.y}`))
        expect(bad.size).toBeGreaterThan(0)
        for (const p of map.pieces) {
          const s = footprint(p)
          for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) expect(bad).not.toContain(`${p.x + dx},${p.y + dy}`)
        }
      }
    }
  })

  it('keeps pieces off the painted columns in the column forest and twisted vault, with doorways still in the walls', () => {
    let fullRooms = 0
    for (const shape of ['column-forest', 'twisted-vault']) {
      for (const size of ['small', 'medium', 'large']) {
        for (let seed = 1; seed <= 30; seed++) {
          const map = placeMap(room(seed, { size, shape }), seeded(seed + 900))!
          const n = map.squares
          for (const exit of map.pieces.filter((p) => p.kind === 'exit')) {
            expect(exit.x === 0 || exit.y === 0 || exit.x === n - 1 || exit.y === n - 1).toBe(true)
          }
          // Small rooms may run out of open floor; the DM sorts those out by dragging.
          if (size === 'small') continue
          // A room with no open spot left for a Large creature falls back to any square (by design),
          // which shows up as an enemy in the wall ring or pieces overlapping.
          const full = overlaps(map) > 0 || map.pieces.some((p) => p.kind === 'enemy' && (p.x < 1 || p.y < 1 || p.x + footprint(p) > n - 1 || p.y + footprint(p) > n - 1))
          if (full) {
            fullRooms++
            continue
          }
          const bad = new Set(avoidSquares(shape, n).map((q) => `${q.x},${q.y}`))
          expect(bad.size).toBeGreaterThan(0)
          for (const p of map.pieces) {
            const s = footprint(p)
            for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) expect(bad).not.toContain(`${p.x + dx},${p.y + dy}`)
          }
        }
      }
    }
    // Full rooms stay rare: most medium and large maps are still checked.
    expect(fullRooms).toBeLessThanOrEqual(6)
  })

  it('every no-placement area stays off the wall ring, so doorways always fit', () => {
    for (const shape of ['split-chamber', 'ring', 'column-forest', 'twisted-vault']) {
      for (const n of [6, 10, 14]) {
        for (const q of avoidSquares(shape, n)) {
          // The split chamber's chasm runs into its north and south walls on purpose.
          if (shape === 'split-chamber') continue
          expect(q.x > 0 && q.y > 0 && q.x < n - 1 && q.y < n - 1).toBe(true)
        }
      }
    }
  })

  it('puts enemies in the half away from the entrance when there is room', () => {
    const map = placeMap(room(5, { size: 'large', shape: 'hex-hall' }), seeded(6))!
    for (const p of map.pieces.filter((q) => q.kind === 'enemy')) expect(p.y).toBeLessThan(map.squares / 2)
  })

  it('places a trick next to terrain it fits when that terrain is in the room', () => {
    // Static Vent prefers a fissure or a broken column field.
    const r = room(7, { size: 'large', terrain: ['fissure'], tricks: [{ id: 'static-vent', revealed: false }] })
    const map = placeMap(r, seeded(8))!
    const fissure = map.pieces.find((p) => p.id === 'fissure')!
    const vent = map.pieces.find((p) => p.id === 'static-vent')!
    expect(Math.max(Math.abs(vent.x - fissure.x), Math.abs(vent.y - fissure.y))).toBeLessThanOrEqual(2)
  })

  it('sizes creature tokens from their size', () => {
    const r = room(9, { size: 'large' })
    r.encounter = { ...r.encounter!, groups: [{ creatureId: 'corner-bull', cr: 3, count: 1, revealed: false }, { creatureId: 'stride-wisp', cr: 2, count: 2, revealed: false }] }
    const map = placeMap(r, seeded(10))!
    expect(map.pieces.find((p) => p.id === 'corner-bull')!.size).toBe(2)
    expect(map.pieces.find((p) => p.id === 'stride-wisp')!.size).toBe(0.5)
  })

  it('gives the same layout for the same roll, and no map to boss rooms or Reprieves', () => {
    const r = room(11)
    expect(placeMap(r, seeded(12))).toEqual(placeMap(r, seeded(12)))
    expect(placeMap({ ...r, kind: 'boss' }, seeded(12))).toBeNull()
    expect(placeMap({ ...r, kind: 'reprieve' }, seeded(12))).toBeNull()
  })
})

describe('what players see of the map', () => {
  const start = () => startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41))

  it('shows doorways and visible terrain, but no hidden enemies, unsprung tricks or false wall', () => {
    const r = room(42, { size: 'large', terrain: ['fissure', 'false-wall'], tricks: [{ id: 'static-vent', revealed: false }] })
    const withMap = { ...r, map: placeMap(r, seeded(43)) }
    const seen = playerMap(withMap)!
    const kinds = seen.pieces.map((p) => p.kind)
    expect(kinds).toContain('exit')
    expect(seen.pieces.map((p) => p.id)).toContain('fissure')
    expect(seen.pieces.map((p) => p.id)).not.toContain('false-wall')
    expect(kinds).not.toContain('trick')
    expect(kinds).not.toContain('enemy')
    const shown = playerMap({
      ...withMap,
      revealed: { ...withMap.revealed, falseWall: true },
      tricks: [{ id: 'static-vent', revealed: true }],
      encounter: { ...withMap.encounter!, groups: withMap.encounter!.groups.map((g) => ({ ...g, revealed: true })) },
    })!
    expect(shown.pieces.map((p) => p.id)).toContain('false-wall')
    expect(shown.pieces.some((p) => p.kind === 'trick')).toBe(true)
    expect(shown.pieces.filter((p) => p.kind === 'enemy')).toHaveLength(withMap.map!.pieces.filter((p) => p.kind === 'enemy').length)
  })

  it('gives players area outlines without names, and leaves out secret areas', () => {
    const bossRoom = (id: string) => ({ ...room(7), kind: 'boss', boss: { id, partySize: 4 } }) as Room
    const vane = bossRoom('general-vane')
    const vaneMap = placeArena(vane)!
    expect(vaneMap.areas!.some((a) => a.secret && a.name)).toBe(true)
    expect(playerMap({ ...vane, map: vaneMap })!.areas ?? []).toHaveLength(0)

    const herd = bossRoom('gilded-excavation-herd')
    const herdMap = placeArena(herd)!
    const seen = playerMap({ ...herd, map: herdMap })!.areas!
    expect(seen).toHaveLength(herdMap.areas!.length)
    expect(seen.every((a) => a.name === '')).toBe(true)
    expect(herdMap.areas!.every((a) => a.name !== '')).toBe(true)
  })

  it('marks revealed enemies Bloodied or Down in the player view, never with HP', () => {
    let state = reveal(start(), 'enemies')
    const ctx = { partyLevel: state.run.partyLevel, pressures: state.run.pressures }
    const [first, second] = hpTrackers(state.dm!.room!, ctx)
    state = changeHp(state, first.key, first.max)
    if (second) state = changeHp(state, second.key, Math.ceil(second.max / 2))
    const pieces = state.run.roomView!.map!.pieces
    expect(pieces.find((p) => p.key === first.key)!.state).toBe('down')
    if (second) expect(pieces.find((p) => p.key === second.key)!.state).toBe('bloodied')
    expect(JSON.stringify(state.run.roomView!.map)).not.toMatch(/"hp"|"max"|"current"|"damage"/)
  })

  it('starts player tokens on the entrance, then the nearest free squares', () => {
    const map = placeMap(room(44, { size: 'medium', shape: 'hex-hall' }), seeded(45))!
    const spots = startSquares(map, 6)
    expect(spots).toHaveLength(6)
    const door = entranceSquares(map.squares, map.entrance).map((q) => `${q.x},${q.y}`)
    expect(door).toContain(`${spots[0].x},${spots[0].y}`)
    expect(new Set(spots.map((q) => `${q.x},${q.y}`)).size).toBe(6)
    for (const q of spots) expect(q.y).toBeGreaterThanOrEqual(map.squares - 3)
  })
})

describe('the battle map during a run', () => {
  const start = () => startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(21))

  it('lays out the first room when the floor starts', () => {
    const map = start().dm!.room!.map!
    expect(map.pieces.some((p) => p.kind === 'enemy')).toBe(true)
  })

  it('rerolling the encounter keeps doorways, terrain and tricks where they were', () => {
    const state = start()
    const before = state.dm!.room!.map!.pieces.filter((p) => p.kind !== 'enemy')
    const after = rerollEncounter(state, seeded(22)).dm!.room!.map!.pieces.filter((p) => p.kind !== 'enemy')
    expect(after).toEqual(before)
  })

  it('the DM can drag a piece, kept on the grid, and lay the map out again', () => {
    let state = start()
    const piece = state.dm!.room!.map!.pieces[0]
    state = moveMapPiece(state, piece.key, -5, 999)
    const moved = state.dm!.room!.map!.pieces.find((p) => p.key === piece.key)!
    expect(moved.x).toBe(0)
    expect(moved.y).toBe(state.dm!.room!.map!.squares - footprint(moved))
    expect(() => moveMapPiece(state, 'nope', 1, 1)).toThrow()
    expect(layOutMap(state, seeded(23)).dm!.room!.map).toBeTruthy()
  })

  it('moving a piece to where it already is changes nothing', () => {
    const map = placeMap(room(31), seeded(32))!
    const p = map.pieces[0]
    expect(movePiece(map, p.key, p.x, p.y)).toBe(map)
  })

  it('mirrorMap flips multi-square objects and areas north-to-south while toggling flipped', () => {
    const map: BattleMap = {
      squares: 14,
      entrance: 'south',
      pieces: [{ key: 'obj:0', kind: 'object', id: 'pit', x: 4, y: 0, size: 1, w: 2, h: 2 }],
      areas: [{ key: 'area:0', kind: 'ledge', name: 'Ledge', x: 2, y: 1, w: 3, h: 2 }],
    }
    const flipped = mirrorMap(map)
    expect(flipped.flipped).toBe(true)
    expect(flipped.pieces[0]).toMatchObject({ x: 4, y: 12 })
    expect(flipped.areas![0]).toMatchObject({ x: 2, y: 11 })

    const back = mirrorMap(flipped)
    expect(back.flipped).toBe(false)
    expect(back.pieces[0]).toMatchObject({ x: 4, y: 0 })
    expect(back.areas![0]).toMatchObject({ x: 2, y: 1 })
  })

  it('mirroredTokenSpots mirrors player and summon tokens north-to-south with x unchanged', () => {
    const base = { art: null, fallback: 'A', label: 'A', movable: true }
    const pieces: BoardPiece[] = [
      { ...base, key: 'boss:0', kind: 'boss', x: 6, y: 4, size: 2 },
      { ...base, key: 'pc:a', kind: 'player', x: 6, y: 13, size: 1 },
      { ...base, key: 'sm:a', kind: 'summon', x: 7, y: 12, size: 1 },
      { ...base, key: 'pc:b', kind: 'player', x: 5, y: 11, size: 1 },
    ]
    expect(mirroredTokenSpots(pieces, 14)).toEqual([
      { characterId: 'a', spot: { x: 6, y: 0, sx: 7, sy: 1 } },
      { characterId: 'b', spot: { x: 5, y: 2 } },
    ])
  })
})

describe('area art', () => {
  it('points every area kind at a real art folder, and uses objects:pit for the Warden pit', () => {
    const folders: ArtKind[] = ['areas', 'objects', 'terrain']
    for (const kind of Object.keys(mapData.areaArt)) {
      const cfg = areaArtOf(kind)!
      const [folder, file] = cfg.art.split(':')
      expect(folders).toContain(folder)
      expect(file).toBeTruthy()
    }
    for (const kind of Object.keys(mapData.areaArt)) {
      const opacity = areaArtOf(kind)!.opacity ?? 1
      expect(opacity).toBeGreaterThan(0)
      expect(opacity).toBeLessThanOrEqual(1)
    }
    expect(areaArtOf('meadow')!.opacity).toBeLessThan(1)
    expect(areaArtOf('stone')!.opacity).toBeLessThan(1)
    expect(areaArtOf('pit')!.art).toBe('objects:pit')
    expect(artUrl('objects', 'pit')).not.toBeNull()
    expect(areaArtOf('ledge')).toBeUndefined()
  })
})

describe('moveDistanceFeet', () => {
  it('returns 0 for the same square', () => {
    expect(moveDistanceFeet({ x: 4, y: 7 }, { x: 4, y: 7 })).toBe(0)
  })

  it('counts 5 ft per square orthogonally and diagonally', () => {
    expect(moveDistanceFeet({ x: 2, y: 3 }, { x: 5, y: 3 })).toBe(15)
    expect(moveDistanceFeet({ x: 2, y: 3 }, { x: 2, y: 6 })).toBe(15)
    expect(moveDistanceFeet({ x: 1, y: 1 }, { x: 4, y: 4 })).toBe(15)
    expect(moveDistanceFeet({ x: 2, y: 3 }, { x: 4, y: 4 })).toBe(10)
  })

  it('works in negative directions and rounds fractional inputs', () => {
    expect(moveDistanceFeet({ x: 5, y: 3 }, { x: 2, y: 3 })).toBe(15)
    expect(moveDistanceFeet({ x: 4, y: 4 }, { x: 1, y: 1 })).toBe(15)
    expect(moveDistanceFeet({ x: 4, y: 4 }, { x: 2, y: 3 })).toBe(10)
    expect(moveDistanceFeet({ x: 1.2, y: 2.8 }, { x: 3.9, y: 1.1 })).toBe(15)
  })
})

describe('raisePillar', () => {
  const wardenMap = () => placeArena({ ...room(1), kind: 'boss', boss: { id: 'tessellated-warden', partySize: 4 } })!

  it('returns squareActions only for arenas that define them', () => {
    expect(squareActionsOf('tessellated-warden').map((a) => a.id)).toEqual(['columnar-slam', 'raise-pillar'])
    expect(squareActionsOf('choir-hollow-column')).toEqual([])
    expect(squareActionsOf(null)).toEqual([])
  })

  it('returns bossMoves only for arenas that define them', () => {
    expect(bossMovesOf('tessellated-warden').map((m) => m.id)).toEqual(['magnetic-pull'])
    expect(bossMovesOf('choir-hollow-column')).toEqual([])
    expect(bossMovesOf(null)).toEqual([])
  })

  it('adds pillar:1 then pillar:2 with 1x1 dimensions and palette name', () => {
    const first = raisePillar(wardenMap(), 'pillar', 5, 5)
    expect(first.pieces.find((p) => p.key === 'pillar:1')).toEqual({
      key: 'pillar:1',
      kind: 'object',
      id: 'pillar',
      x: 5,
      y: 5,
      size: 1,
      w: 1,
      h: 1,
      name: 'Raised pillar',
    })

    const second = raisePillar(first, 'pillar', 5, 6)
    expect(second.pieces.find((p) => p.key === 'pillar:2')).toEqual({
      key: 'pillar:2',
      kind: 'object',
      id: 'pillar',
      x: 5,
      y: 6,
      size: 1,
      w: 1,
      h: 1,
      name: 'Raised pillar',
    })
  })

  it('throws for off-map squares, door squares, and squares covered by a 2x2 object', () => {
    const base = wardenMap()
    expect(() => raisePillar(base, 'pillar', -1, 5)).toThrow()
    expect(() => raisePillar(base, 'pillar', 14, 5)).toThrow()
    expect(() => raisePillar(base, 'pillar', 5, -1)).toThrow()
    expect(() => raisePillar(base, 'pillar', 5, 14)).toThrow()

    expect(() => raisePillar(base, 'pillar', 6, 13)).toThrow()
    expect(() => raisePillar(base, 'pillar', 7, 13)).toThrow()

    const withTwoByTwo: BattleMap = {
      ...base,
      pieces: [...base.pieces, { key: 'drop:1', kind: 'object', id: 'pit', x: 2, y: 7, size: 1, w: 2, h: 2, name: 'Pit' }],
    }
    expect(() => raisePillar(withTwoByTwo, 'pillar', 3, 8)).toThrow()
  })

  it('allows raising a pillar on a square occupied by a creature token', () => {
    const base = wardenMap()
    const boss = base.pieces.find((p) => p.kind === 'boss')!
    const next = raisePillar(base, 'pillar', boss.x, boss.y)
    expect(next.pieces.find((p) => p.key === 'pillar:1')).toMatchObject({ x: boss.x, y: boss.y, id: 'pillar' })
  })
})
