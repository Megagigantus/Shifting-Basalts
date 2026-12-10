import { describe, expect, it } from 'vitest'
import { stoneStepTargets, type BattleMap, type MapPiece } from '../rules/battleMap'
import { freeStepTargets } from './stoneStepTargets'

const piece = (p: Partial<MapPiece> & Pick<MapPiece, 'key' | 'kind' | 'id' | 'x' | 'y'>): MapPiece => ({ size: 1, ...p })

/** A 10 x 10 map with a Hexling (Medium) at C3 and a Maze Warden (Large) at G7. */
function mapWith(extra: MapPiece[] = []): BattleMap {
  return {
    squares: 10,
    entrance: 'south',
    pieces: [
      piece({ key: 'enemy:0:0', kind: 'enemy', id: 'hexling', x: 2, y: 2 }),
      piece({ key: 'enemy:1:0', kind: 'enemy', id: 'maze-warden', x: 6, y: 6, size: 2 }),
      ...extra,
    ],
  }
}

const token = (kind: 'player' | 'summon', x: number, y: number, size = 1) => ({ kind, x, y, size })

describe('freeStepTargets', () => {
  it('equals the rules targets when no player or summon tokens are on the map', () => {
    const map = mapWith()
    expect(freeStepTargets(map, 'enemy:0:0', [])).toEqual(stoneStepTargets(map, 'enemy:0:0'))
  })

  it('drops the square under a player token and a summon token', () => {
    const map = mapWith()
    const all = stoneStepTargets(map, 'enemy:0:0')
    expect(all).toContainEqual({ x: 3, y: 3 })
    expect(all).toContainEqual({ x: 4, y: 2 })
    const free = freeStepTargets(map, 'enemy:0:0', [token('player', 3, 3), token('summon', 4, 2)])
    expect(free).not.toContainEqual({ x: 3, y: 3 })
    expect(free).not.toContainEqual({ x: 4, y: 2 })
    expect(free).toHaveLength(all.length - 2)
  })

  it('drops a Large Wardstone target whose 2 x 2 footprint would cover a token', () => {
    const map = mapWith()
    const all = stoneStepTargets(map, 'enemy:1:0')
    // A token at (5, 5): the Large footprints at (4,4), (5,4), (4,5) and (5,5) all cover it.
    const free = freeStepTargets(map, 'enemy:1:0', [token('player', 5, 5)])
    for (const t of [{ x: 4, y: 4 }, { x: 5, y: 4 }, { x: 4, y: 5 }, { x: 5, y: 5 }]) {
      expect(all).toContainEqual(t)
      expect(free).not.toContainEqual(t)
    }
    expect(free).toHaveLength(all.length - 4)
    expect(free).toContainEqual({ x: 3, y: 3 })
  })

  it('accounts for a Large token covering several squares', () => {
    const map = mapWith()
    const free = freeStepTargets(map, 'enemy:0:0', [token('summon', 3, 3, 2)])
    for (const t of [{ x: 3, y: 3 }, { x: 4, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 4 }]) expect(free).not.toContainEqual(t)
  })

  it('keeps the rules restrictions and ignores non-token pieces', () => {
    const map = mapWith([piece({ key: 'object:1', kind: 'object', id: 'wall', x: 3, y: 2, w: 2, h: 1 })])
    const free = freeStepTargets(map, 'enemy:0:0', [{ kind: 'enemy', x: 5, y: 5, size: 1 }])
    expect(free).toEqual(stoneStepTargets(map, 'enemy:0:0'))
    expect(free).not.toContainEqual({ x: 3, y: 2 })
    expect(free).toContainEqual({ x: 5, y: 5 })
  })

  it('returns nothing for an unknown piece', () => {
    expect(freeStepTargets(mapWith(), 'nope', [])).toEqual([])
  })
})
