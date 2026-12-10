import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import { newRunState } from './runFlow'
import { canStoneStep, rerollEncounter, startFloor, stoneStep } from './roomFlow'
import { doorSquares, dims, isWardstone, moveDistanceFeet, STONE_STEP_RANGE_FEET, stoneStepTargets, type BattleMap, type MapPiece } from './battleMap'
import { playerView, type Room } from './rooms'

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

const piece = (p: Partial<MapPiece> & Pick<MapPiece, 'key' | 'kind' | 'id' | 'x' | 'y'>): MapPiece => ({ size: 1, ...p })

/** A 10 x 10 map, entrance on the south edge (doorway squares x 4-5, y 8-9). */
function testMap(pieces: MapPiece[]): BattleMap {
  return { squares: 10, entrance: 'south', pieces }
}

/**
 * Group 0 is one Hexling (revealed), group 1 is one Lost-Thing Mimic (a
 * non-Wardstone, hidden). The map has an object, terrain, the mimic and a boss
 * token to block squares.
 */
function fightRoom(base: Room, hexlingRevealed = true): Room {
  return {
    ...base,
    kind: 'combat',
    encounter: {
      family: 'wardstones',
      splashFamily: null,
      elite: null,
      budget: 0,
      xp: 0,
      maxCr: 1,
      groups: [
        { creatureId: 'hexling', cr: 1, count: 1, revealed: hexlingRevealed },
        { creatureId: 'lost-thing-mimic', cr: 2, count: 1, revealed: false },
      ],
    },
    map: testMap([
      piece({ key: 'enemy:0:0', kind: 'enemy', id: 'hexling', x: 2, y: 2 }),
      piece({ key: 'enemy:1:0', kind: 'enemy', id: 'lost-thing-mimic', x: 1, y: 1 }),
      piece({ key: 'object:1', kind: 'object', id: 'wall', x: 3, y: 2, w: 2, h: 1, size: 1 }),
      piece({ key: 'terrain:1', kind: 'terrain', id: 'fissure', x: 2, y: 3 }),
      piece({ key: 'boss:1', kind: 'boss', id: 'bosses:test', x: 5, y: 5, size: 2 }),
    ]),
  }
}

function startWith(room: Room): RunState {
  const state = startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41))
  return { ...state, run: { ...state.run, roomView: playerView(room) }, dm: { ...state.dm!, room } }
}

const baseRoom = (): Room => startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41)).dm!.room!

const key = 'enemy:0:0'

describe('which pieces are Wardstones', () => {
  it('is true for a Hexling, false for another enemy and for a boss token', () => {
    const map = fightRoom(baseRoom()).map!
    expect(isWardstone(map.pieces.find((p) => p.key === 'enemy:0:0')!)).toBe(true)
    expect(isWardstone(map.pieces.find((p) => p.key === 'enemy:1:0')!)).toBe(false)
    expect(isWardstone(map.pieces.find((p) => p.key === 'boss:1')!)).toBe(false)
    expect(isWardstone(map.pieces.find((p) => p.key === 'object:1')!)).toBe(false)
  })
})

describe('where a Wardstone can step', () => {
  it('stays within 30 ft and skips its own square, other creatures, objects, terrain and doorways', () => {
    const map = fightRoom(baseRoom()).map!
    const targets = stoneStepTargets(map, key)
    const has = (x: number, y: number) => targets.some((t) => t.x === x && t.y === y)
    expect(STONE_STEP_RANGE_FEET).toBe(30)
    expect(targets.length).toBeGreaterThan(0)
    for (const t of targets) expect(moveDistanceFeet({ x: 2, y: 2 }, t)).toBeLessThanOrEqual(30)
    expect(has(2, 2)).toBe(false) // its own square
    expect(has(1, 1)).toBe(false) // the mimic
    expect(has(3, 2)).toBe(false) // the object
    expect(has(4, 2)).toBe(false) // the object's other square
    expect(has(2, 3)).toBe(false) // terrain
    expect(has(5, 5)).toBe(false) // the boss token
    expect(has(6, 6)).toBe(false) // the boss token's far corner
    const door = { x: 4, y: 8 }
    expect(doorSquares(map)).toContainEqual(door)
    expect(moveDistanceFeet({ x: 2, y: 2 }, door)).toBeLessThanOrEqual(30)
    expect(has(door.x, door.y)).toBe(false) // a doorway square, in range
    expect(has(0, 0)).toBe(true)
    expect(has(7, 2)).toBe(true)
    expect(has(8, 2)).toBe(true) // exactly 30 ft away
    expect(has(9, 2)).toBe(false) // 35 ft away
    expect(has(2, 8)).toBe(true)
    expect(has(2, 9)).toBe(false)
  })

  it('needs the whole Large footprint to fit and be clear', () => {
    const warden = piece({ key: 'enemy:0:0', kind: 'enemy', id: 'maze-warden', x: 0, y: 0, size: 2 })
    const map = testMap([warden, piece({ key: 'object:1', kind: 'object', id: 'pillar', x: 4, y: 0 })])
    const targets = stoneStepTargets(map, 'enemy:0:0')
    const has = (x: number, y: number) => targets.some((t) => t.x === x && t.y === y)
    expect(dims(warden)).toEqual({ w: 2, h: 2 })
    for (const t of targets) {
      expect(t.x).toBeLessThanOrEqual(8)
      expect(t.y).toBeLessThanOrEqual(8)
    }
    expect(has(2, 0)).toBe(true) // covers x 2-3, clear of the object at x 4
    expect(has(3, 0)).toBe(false) // would cover the object at (4, 0)
    expect(has(3, 1)).toBe(true) // covers x 3-4, y 1-2, just below the object
    expect(has(4, 1)).toBe(true)
    expect(has(8, 8)).toBe(false) // 40 ft away
    expect(has(6, 6)).toBe(true) // exactly 30 ft
    // A 2 x 2 footprint can't overlap the doorway squares at x 4-5, y 8-9.
    expect(has(4, 7)).toBe(false)
    expect(has(3, 6)).toBe(true)
  })

  it('gives nothing for an unknown piece', () => {
    expect(stoneStepTargets(fightRoom(baseRoom()).map!, 'nope')).toEqual([])
  })
})

describe('taking a stone step', () => {
  it('moves the Wardstone, records it and stamps the step', () => {
    const state = startWith(fightRoom(baseRoom()))
    expect(canStoneStep(state.dm!.room!, key)).toBe(true)
    const next = stoneStep(state, key, 7, 2)
    const room = next.dm!.room!
    const moved = room.map!.pieces.find((p) => p.key === key)!
    expect({ x: moved.x, y: moved.y }).toEqual({ x: 7, y: 2 })
    expect(room.stoneStepped).toEqual([key])
    expect(room.stepStamp).toEqual({ n: 1, key, fromX: 2, fromY: 2, x: 7, y: 2 })
    expect(next.run.roomView!.stepStamp).toEqual({ n: 1, key, fromX: 2, fromY: 2, x: 7, y: 2 })
    expect(canStoneStep(room, key)).toBe(false)
  })

  it('refuses a second step by the same Wardstone, but the stamp counter keeps growing for others', () => {
    const base = fightRoom(baseRoom())
    const second = piece({ key: 'enemy:0:1', kind: 'enemy', id: 'hexling', x: 8, y: 8 })
    const room: Room = {
      ...base,
      map: { ...base.map!, pieces: [...base.map!.pieces, second] },
      encounter: { ...base.encounter!, groups: [{ ...base.encounter!.groups[0], count: 2 }, base.encounter!.groups[1]] },
    }
    let state = startWith(room)
    state = stoneStep(state, key, 7, 2)
    expect(() => stoneStep(state, key, 6, 2)).toThrow('already stepped')
    state = stoneStep(state, 'enemy:0:1', 8, 6)
    expect(state.dm!.room!.stepStamp!.n).toBe(2)
    expect(state.dm!.room!.stoneStepped).toEqual([key, 'enemy:0:1'])
  })

  it('refuses a square 35 ft away, an occupied square, a non-Wardstone and a missing map', () => {
    const state = startWith(fightRoom(baseRoom()))
    expect(() => stoneStep(state, key, 9, 2)).toThrow()
    expect(() => stoneStep(state, key, 3, 2)).toThrow()
    expect(() => stoneStep(state, 'enemy:1:0', 1, 3)).toThrow()
    expect(() => stoneStep(state, 'nope', 1, 3)).toThrow()
    const noMap = startWith({ ...fightRoom(baseRoom()), map: null })
    expect(() => stoneStep(noMap, key, 7, 2)).toThrow('no battle map')
    expect(canStoneStep(noMap.dm!.room!, key)).toBe(false)
    expect(canStoneStep(state.dm!.room!, 'enemy:1:0')).toBe(false)
  })
})

describe('what players see of a stone step', () => {
  it('shows the stamp for a revealed Wardstone', () => {
    const next = stoneStep(startWith(fightRoom(baseRoom(), true)), key, 7, 2)
    expect(playerView(next.dm!.room!).stepStamp?.key).toBe(key)
  })

  it('hides the stamp while the Wardstone\'s group is unrevealed, and never exposes the stepped list', () => {
    const next = stoneStep(startWith(fightRoom(baseRoom(), false)), key, 7, 2)
    const view = playerView(next.dm!.room!)
    expect(view.stepStamp).toBeNull()
    expect(next.run.roomView!.stepStamp).toBeNull()
    expect(JSON.stringify(view)).not.toContain('stoneStepped')
  })
})

describe('a new fight', () => {
  it('starts with no step stamp and nobody stepped', () => {
    const stepped = stoneStep(startWith(fightRoom(baseRoom())), key, 7, 2)
    expect(stepped.dm!.room!.stepStamp).toBeTruthy()
    const again = rerollEncounter(stepped, seeded(5))
    expect(again.dm!.room!.stepStamp).toBeUndefined()
    expect(again.dm!.room!.stoneStepped).toBeUndefined()
    expect(again.run.roomView!.stepStamp).toBeNull()
  })
})
