import layoutText from './layout.ts?raw'
import seededText from './seeded.ts?raw'
import { describe, expect, it } from 'vitest'
import arenasData from '../../data/arenas.json'
import map3dData from '../../data/map-3d.json'
import layoutsData from '../../data/room-layouts.json'
import { placeArena, placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, TERRAIN, TRICKS, type Room } from '../../rules/rooms'
import { makePlan } from './layout'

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

const hiddenTerrainIds = TERRAIN.filter((t) => t.hidden).map((t) => t.id)
const bossIds = Object.keys(arenasData.arenas)

describe('makePlan', () => {
  it('reaches every exit across 400 seeded rooms, 20 per shape, and 20 elevation-4 rooms', () => {
    let bossIdx = 0
    for (let seed = 1; seed <= 400; seed++) {
      const floor = 1 + (seed % 4)
      let room: Room
      if (seed % 7 === 0) {
        const bossId = bossIds[bossIdx++ % bossIds.length]
        const base = generateRoom(floor, seed, 'boss', seeded(seed))
        room = { ...base, boss: { id: bossId, partySize: 4 } }
        room.map = placeArena(room)
      } else {
        room = buildCombatRoom(seed, floor)
      }
      const look = roomLook(playerView(room), 'run-test')!
      expect(look).not.toBeNull()
      const plan = makePlan(look)
      expect(plan.unreachable, `seed=${seed} shape=${look.shape} arena=${look.arena ?? ''}`).toEqual([])
      for (const exit of look.exits) {
        expect(plan.routes[exit.exit]?.length).toBeGreaterThan(0)
      }
    }

    for (const shape of layoutsData.shapes) {
      for (let i = 0; i < 20; i++) {
        const floor = 1 + (i % 4)
        const room = buildCombatRoom(1000 + i, floor, { shape: shape.id }, 1000 + i)
        const look = roomLook(playerView(room), 'run-test')!
        const plan = makePlan(look)
        expect(plan.unreachable, `shape=${shape.id} i=${i}`).toEqual([])
      }
    }

    for (let i = 0; i < 20; i++) {
      const floor = 1 + (i % 4)
      const room = buildCombatRoom(2000 + i, floor, { elevation: 4 }, 2000 + i)
      const look = roomLook(playerView(room), 'run-test')!
      const plan = makePlan(look)
      expect(plan.unreachable, `elevation=4 i=${i}`).toEqual([])
    }
  })

  it('produces identical plans for the same RoomLook', () => {
    const rooms = [
      buildCombatRoom(11, 2),
      buildCombatRoom(23, 3, { shape: 'tiered-stair', size: 'medium' }),
      buildCombatRoom(37, 4, { elevation: 3 }),
    ]
    for (const room of rooms) {
      const look = roomLook(playerView(room), 'run-test')!
      const a = makePlan(look)
      const b = makePlan(look)
      expect(JSON.stringify(a)).toBe(JSON.stringify(b))
      if (a.stairRise) {
        expect(b.stairRise).toBeTypeOf('function')
        for (const [wx, wz] of [
          [-4, -4],
          [0, 0],
          [2.5, 1.5],
          [4, 4],
        ]) {
          expect(a.stairRise(wx, wz)).toBe(b.stairRise!(wx, wz))
        }
      }
    }
  })

  it('produces identical plans before and after revealing tricks, false wall, true exit, and enemies', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const floor = 1 + (seed % 4)
      const rng = seeded(seed + 500)
      const base = generateRoom(floor, seed, 'combat', rng)
      const terrain = [...base.terrain]
      for (const id of hiddenTerrainIds) {
        if (!terrain.includes(id)) terrain.push(id)
      }
      const tricks = base.tricks.length > 0 ? base.tricks : [{ id: TRICKS[0].id, revealed: false }]
      const withHidden: Room = {
        ...base,
        terrain,
        tricks,
        encounter: generateEncounter(floor, false, [6, 6, 6, 6], 6, rng),
      }
      const room: Room = { ...withHidden, map: placeMap(withHidden, rng) }
      const before = makePlan(roomLook(playerView(room), 'run-test')!)

      const revealedRoom: Room = {
        ...room,
        tricks: room.tricks.map((t) => ({ ...t, revealed: true })),
        revealed: { ...room.revealed, falseWall: true, trueExit: true },
        encounter: {
          ...room.encounter!,
          groups: room.encounter!.groups.map((g) => ({ ...g, revealed: true })),
        },
      }
      const after = makePlan(roomLook(playerView(revealedRoom), 'run-test')!)
      expect(JSON.stringify(after)).toBe(JSON.stringify(before))
    }
  })

  it('contains no non-deterministic Math calls, banned imports, or hardcoded shape/feature ids', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(layoutText).not.toMatch(bannedMath)
    expect(seededText).not.toMatch(bannedMath)
    expect(layoutText).not.toMatch(/concepts\/|['"]three['"]|['"]react['"]/)

    const ids = [
      ...layoutsData.shapes.map((s) => s.id),
      ...layoutsData.terrain.map((t) => t.id),
      ...Object.keys(map3dData.features),
    ]
    for (const id of ids) {
      expect(layoutText).not.toContain(`'${id}'`)
      expect(layoutText).not.toContain(`"${id}"`)
    }
  })

  it('applies expected heights for tiered-stair, elevation 4 pit, and split-chamber void', () => {
    const smallStair = buildCombatRoom(301, 1, { shape: 'tiered-stair', size: 'small', terrain: [] })
    const smallPlan = makePlan(roomLook(playerView(smallStair), 'run-test')!)
    const smallTop = Math.max(...smallPlan.sq.filter((s) => s.kind === 'floor' && !s.stair).map((s) => s.h))
    expect(smallTop).toBe((map3dData.shapes['tiered-stair'].tiersSmall - 1) * map3dData.tierHeight)

    const medStair = buildCombatRoom(302, 2, { shape: 'tiered-stair', size: 'medium', terrain: [] })
    const medPlan = makePlan(roomLook(playerView(medStair), 'run-test')!)
    const medTop = Math.max(...medPlan.sq.filter((s) => s.kind === 'floor' && !s.stair).map((s) => s.h))
    expect(medTop).toBe((map3dData.shapes['tiered-stair'].tiersLarge - 1) * map3dData.tierHeight)

    const pitRoom = buildCombatRoom(303, 2, { shape: 'hex-hall', size: 'medium', elevation: 4, terrain: [] })
    const pitPlan = makePlan(roomLook(playerView(pitRoom), 'run-test')!)
    expect(pitPlan.pit).toBeDefined()
    for (let dy = 0; dy < pitPlan.pit!.h; dy++) {
      for (let dx = 0; dx < pitPlan.pit!.w; dx++) {
        const s = pitPlan.sq[(pitPlan.pit!.y + dy) * pitPlan.n + (pitPlan.pit!.x + dx)]
        expect(s.kind).toBe('drop')
        expect(s.h).toBe(-map3dData.pitDepth)
        expect(s.top).toBe(-map3dData.pitDepth)
      }
    }

    const splitRoom = buildCombatRoom(304, 2, { shape: 'split-chamber', size: 'medium' })
    const splitPlan = makePlan(roomLook(playerView(splitRoom), 'run-test')!)
    expect(splitPlan.sq.some((s) => s.kind === 'void')).toBe(true)
  })
})
