// Builds rooms with the app's own generators (src/rules in the Shifting Basalts repo),
// so the 3D scene draws exactly what the app would hand the battle map.
import { generateRoom, shapeOf, sizeOf, elevationOf, terrainOf, trickOf, lightingName, type Room } from '../../../src/rules/rooms'
import { placeMap, placeArena, startSquares, playerMap, type BattleMap } from '../../../src/rules/battleMap'
import { generateEncounter, creatureOf } from '../../../src/rules/encounters'

export function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type RoomKindPick = 'combat' | 'elite' | 'boss'

export interface Built {
  seed: number
  room: Room
  map: BattleMap
  party: { key: string; name: string; x: number; y: number }[]
}

const PARTY = ['Aria', 'Bram', 'Cass', 'Dov']

export function buildRoom(seed: number, floor: number, kind: RoomKindPick, overrides: Partial<Room> = {}): Built {
  const r = seeded(seed)
  if (kind === 'boss') {
    const room: Room = { ...generateRoom(floor, 5, 'boss', r), boss: { id: 'tessellated-warden', partySize: 4 }, ...overrides }
    const map = placeArena(room)!
    room.map = map
    return { seed, room, map, party: partyAt(map) }
  }
  const base = { ...generateRoom(floor, 2, kind, r), ...overrides }
  const room: Room = { ...base, encounter: generateEncounter(floor, kind === 'elite', [6, 6, 6, 6], 6, r) }
  const map = placeMap(room, r)!
  room.map = map
  return { seed, room, map, party: partyAt(map) }
}

function partyAt(map: BattleMap) {
  return startSquares(map, 4).map((q, i) => ({ key: `pc:${i}`, name: PARTY[i], x: q.x, y: q.y }))
}

export const names = {
  shape: (id: string) => shapeOf(id)?.name ?? id,
  size: (id: string) => sizeOf(id)?.name ?? id,
  elevation: (r: number) => elevationOf(r)?.name ?? String(r),
  terrain: (id: string) => terrainOf(id)?.name ?? id,
  trick: (id: string) => trickOf(id)?.name ?? id,
  lighting: (id: string) => lightingName(id),
  creature: (id: string) => creatureOf(id)?.name ?? id,
  creatureData: (id: string) => creatureOf(id),
}

export { playerMap }
