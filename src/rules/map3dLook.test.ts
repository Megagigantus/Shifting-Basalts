import { describe, expect, it } from 'vitest'
import { arenaOf, mirrorMap, placeArena, placeMap, type PlayerMap } from './battleMap'
import { generateEncounter } from './encounters'
import { falseWallSquare, roomLook, roomSeed } from './map3dLook'
import { generateRoom, playerView, TERRAIN, TRICKS, type Room, type RoomView } from './rooms'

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

const hiddenTerrainIds = TERRAIN.filter((t) => t.hidden).map((t) => t.id)

function buildCombatRoom(seed: number): Room {
  const rng = seeded(seed)
  const floor = 1 + (seed % 4)
  const roomNumber = 1 + (seed % 4)
  const base = generateRoom(floor, roomNumber, 'combat', rng)
  const terrain = [...base.terrain]
  for (const id of hiddenTerrainIds) {
    if (!terrain.includes(id)) terrain.push(id)
  }
  const tricks = base.tricks.length > 0 ? base.tricks : [{ id: TRICKS[0].id, revealed: false }]
  const withHidden: Room = {
    ...base,
    terrain,
    tricks,
    encounter: generateEncounter(floor, false, [5, 5, 5, 5], 5, rng),
  }
  return { ...withHidden, map: placeMap(withHidden, rng) }
}

describe('roomSeed', () => {
  it('is stable for equal inputs and differs across at least 50 room numbers', () => {
    const a = roomSeed('run-alpha', 2, 3)
    const b = roomSeed('run-alpha', 2, 3)
    expect(a).toBe(b)
    expect(Number.isInteger(a)).toBe(true)
    expect(a).toBeGreaterThanOrEqual(0)
    expect(a).toBeLessThanOrEqual(0xffffffff)

    const seeds = Array.from({ length: 60 }, (_, i) => roomSeed('run-alpha', 1, i + 1))
    expect(new Set(seeds).size).toBe(60)
    expect(roomSeed('run-alpha', 1, 1)).not.toBe(roomSeed('run-alpha', 2, 1))
    expect(roomSeed('run-alpha', 1, 1)).not.toBe(roomSeed('run-beta', 1, 1))
  })
})

describe('roomLook', () => {
  it('returns null when the view has no map', () => {
    const reprieve = generateRoom(1, 2, 'reprieve', seeded(1))
    expect(roomLook(playerView(reprieve), 'run-1')).toBeNull()

    const combat = buildCombatRoom(2)
    const view = playerView(combat)
    expect(roomLook({ ...view, map: null }, 'run-1')).toBeNull()
    expect(roomLook({ ...view, map: undefined }, 'run-1')).toBeNull()
  })

  it('never carries trick ids, hidden terrain ids, enemy creature ids, or trueExit across 30+ combat rooms', () => {
    expect(hiddenTerrainIds.length).toBeGreaterThan(0)
    for (let seed = 1; seed <= 36; seed++) {
      const room = buildCombatRoom(seed)
      const look = roomLook(playerView(room), 'run-secret-check')
      expect(look).not.toBeNull()
      const json = JSON.stringify(look)

      for (const trick of room.tricks) {
        expect(json).not.toContain(trick.id)
      }
      for (const hiddenId of hiddenTerrainIds) {
        expect(json).not.toContain(hiddenId)
      }
      for (const group of room.encounter!.groups) {
        expect(json).not.toContain(group.creatureId)
      }
      expect('trueExit' in look!).toBe(false)
      expect(json).not.toContain('trueExit')
      expect(look!.exits).toHaveLength(room.exits)
      expect(look!.exits.map((e) => e.exit)).toEqual(
        [...look!.exits.map((e) => e.exit)].sort((a, b) => a - b),
      )
    }
  })

  it('produces the identical look before and after revealing tricks, false wall, true exit, oddity, condition, and enemies', () => {
    const room = buildCombatRoom(17)
    const before = roomLook(playerView(room), 'run-stable')

    const revealedRoom: Room = {
      ...room,
      tricks: room.tricks.map((t) => ({ ...t, revealed: true })),
      revealed: {
        ...room.revealed,
        falseWall: true,
        trueExit: true,
        oddity: true,
        condition: true,
      },
      encounter: {
        ...room.encounter!,
        groups: room.encounter!.groups.map((g) => ({ ...g, revealed: true })),
      },
    }
    const after = roomLook(playerView(revealedRoom), 'run-stable')

    expect(after).toEqual(before)
    expect(after!.flavor).toEqual(before!.flavor)
    expect(after!.flavorFloor).toBe(before!.flavorFloor)
  })

  it('copies a sorted copy of flavor and clamps flavorFloor to 4 for floor 5 rooms', () => {
    const room = buildCombatRoom(17)
    const view = playerView(room)
    const customView: RoomView = { ...view, floor: 2, flavor: [4, 1] }
    const look = roomLook(customView, 'run-flavor')!

    expect(look.floor).toBe(2)
    expect(look.flavorFloor).toBe(2)
    expect(look.flavor).toEqual([1, 4])

    customView.flavor.push(0)
    expect(look.flavor).toEqual([1, 4])

    for (let floor = 1; floor <= 5; floor++) {
      const floorLook = roomLook({ ...view, floor, flavor: [5, 0] }, 'run-flavor')!
      expect(floorLook.floor).toBe(floor)
      expect(floorLook.flavorFloor).toBe(Math.min(floor, 4))
      expect(floorLook.flavor).toEqual([0, 5])
    }

    const floor5Boss = generateRoom(5, 1, 'boss', seeded(50))
    floor5Boss.boss = { id: 'general-vane', partySize: 4 }
    floor5Boss.map = placeArena(floor5Boss)
    const bossLook = roomLook(playerView(floor5Boss), 'run-flavor')!
    expect(bossLook.floor).toBe(5)
    expect(bossLook.flavorFloor).toBe(4)
    expect(bossLook.flavor).toEqual([...floor5Boss.flavor].sort((a, b) => a - b))
  })

  it('keeps structure and exits deterministic regardless of piece input order and computes w/h fallback', () => {
    const room = buildCombatRoom(9)
    const view = playerView(room)
    const lookA = roomLook(view, 'run-order')

    const customMap: PlayerMap = {
      ...view.map!,
      pieces: [
        ...view.map!.pieces.slice().reverse(),
        { key: 'obj:rect', kind: 'object', id: 'wall', x: 1, y: 2, size: 1, w: 3, h: 1, state: null },
        { key: 'obj:tiny', kind: 'object', id: 'shard', x: 4, y: 5, size: 0.5, state: null },
        { key: 'obj:large', kind: 'object', id: 'pillar', x: 2, y: 3, size: 2, state: null },
      ],
    }
    const lookB = roomLook({ ...view, map: customMap }, 'run-order')

    const rect = lookB!.structure.find((s) => s.id === 'wall')
    const tiny = lookB!.structure.find((s) => s.id === 'shard')
    const large = lookB!.structure.find((s) => s.id === 'pillar')
    expect(rect).toEqual({ kind: 'object', id: 'wall', x: 1, y: 2, w: 3, h: 1 })
    expect(tiny).toEqual({ kind: 'object', id: 'shard', x: 4, y: 5, w: 1, h: 1 })
    expect(large).toEqual({ kind: 'object', id: 'pillar', x: 2, y: 3, w: 2, h: 2 })

    const lookReversed = roomLook(
      { ...view, map: { ...customMap, pieces: [...customMap.pieces].reverse() } },
      'run-order',
    )
    expect(lookReversed).toEqual(lookB)
    expect(lookA!.exits).toEqual(lookB!.exits)
  })

  it('keeps arena, door, and non-secret areas without name or key, and drops secret areas', () => {
    const base = generateRoom(4, 4, 'boss', seeded(101))

    const herdRoom: Room = { ...base, boss: { id: 'gilded-excavation-herd', partySize: 4 } }
    herdRoom.map = placeArena(herdRoom)
    const herdLook = roomLook(playerView(herdRoom), 'run-boss')!
    expect(herdLook.arena).toBe('gilded-excavation-herd')
    expect(herdLook.door).toEqual(arenaOf('gilded-excavation-herd')!.entrance)
    expect(herdLook.areas.length).toBeGreaterThan(0)
    for (const area of herdLook.areas) {
      expect('name' in area).toBe(false)
      expect('key' in area).toBe(false)
      expect('secret' in area).toBe(false)
    }

    const vaneRoom: Room = { ...base, boss: { id: 'general-vane', partySize: 4 } }
    vaneRoom.map = placeArena(vaneRoom)
    const vaneLook = roomLook(playerView(vaneRoom), 'run-boss')!
    expect(vaneLook.arena).toBe('general-vane')
    expect(vaneLook.door).toEqual(arenaOf('general-vane')!.entrance)
    expect(vaneLook.areas).toEqual([])

    const flippedVane: Room = { ...vaneRoom, map: mirrorMap(vaneRoom.map!) }
    expect(roomLook(playerView(flippedVane), 'run-boss')!.flipped).toBe(true)

    const viewWithSecretArea: RoomView = {
      ...playerView(herdRoom),
      map: {
        ...playerView(herdRoom).map!,
        areas: [
          { key: 'area:0', kind: 'tracks', name: 'Hidden Name', x: 1, y: 2, w: 3, h: 4 },
          { key: 'area:1', kind: 'columns', name: 'Secret Spot', x: 5, y: 6, w: 2, h: 2, secret: true },
        ],
      },
    }
    const filteredLook = roomLook(viewWithSecretArea, 'run-boss')!
    expect(filteredLook.areas).toEqual([{ kind: 'tracks', x: 1, y: 2, w: 3, h: 4 }])
  })

  it('follows the boss phase: phase 1 pieces until Bloodied, phase 2 pieces after, never a phase field', () => {
    const base = generateRoom(2, 3, 'boss', seeded(202))
    const bossRoom = (id: string, bloodied: boolean): Room => {
      const room: Room = {
        ...base,
        boss: { id, partySize: 4 },
        ...(bloodied ? { hpShown: { enemyBloodied: {}, boss: true } } : {}),
      }
      room.map = placeArena(room)
      return room
    }
    const arenaPieces = (id: string) => arenaOf(id)!
    const husk = arenaPieces('sun-eaters-husk')
    const braziers = husk.objects.filter((o) => o.art === 'brazier' && o.phase === 1)
    expect(braziers.length).toBeGreaterThan(0)
    const phase2Objects = husk.objects.filter((o) => o.phase === 2)

    const calm = roomLook(playerView(bossRoom('sun-eaters-husk', false)), 'run-phase')!
    expect(calm.phase).toBeUndefined()
    expect(calm.structure.filter((p) => p.id === 'brazier')).toHaveLength(braziers.length)
    expect(calm.structure.length).toBe(husk.objects.filter((o) => o.phase !== 2).length)
    expect(calm.areas.length).toBe(husk.areas.filter((a) => a.phase !== 2 && !a.secret).length)

    const hurt = roomLook(playerView(bossRoom('sun-eaters-husk', true)), 'run-phase')!
    expect(hurt.phase).toBe(2)
    expect(hurt.structure.some((p) => p.id === 'brazier')).toBe(false)
    expect(hurt.structure).toHaveLength(phase2Objects.length)
    expect(hurt.areas.length).toBe(husk.areas.filter((a) => a.phase !== 1 && !a.secret).length)

    const gate = arenaPieces('gatewright')
    const portals = gate.areas.filter((a) => a.kind === 'portal' && a.phase === 2)
    expect(portals.length).toBeGreaterThan(0)
    const gateCalm = roomLook(playerView(bossRoom('gatewright', false)), 'run-phase')!
    const gateHurt = roomLook(playerView(bossRoom('gatewright', true)), 'run-phase')!
    expect(gateCalm.areas.some((a) => a.kind === 'portal')).toBe(false)
    expect(gateHurt.areas.filter((a) => a.kind === 'portal')).toHaveLength(portals.length)
    expect(gateHurt.phase).toBe(2)
    expect(gateCalm.structure.some((p) => p.id === 'gate-core')).toBe(true)
    expect(gateHurt.structure.some((p) => p.id === 'gate-core')).toBe(false)

    for (const look of [calm, hurt, gateCalm, gateHurt]) {
      expect(look.areas.some((a) => 'phase' in a)).toBe(false)
      expect(JSON.stringify(look)).not.toContain('"phase":1')
      expect(look.structure.some((p) => 'phase' in p)).toBe(false)
    }
  })

  it('leaves non-boss rooms without a phase', () => {
    const look = roomLook(playerView(buildCombatRoom(23)), 'run-1')!
    expect('phase' in look).toBe(false)
  })
})

describe('falseWallSquare', () => {
  it('returns null before reveal without leaking false-wall, and returns its square after reveal', () => {
    const room = buildCombatRoom(17)
    expect(room.terrain).toContain('false-wall')
    const piece = room.map!.pieces.find((p) => p.kind === 'terrain' && p.id === 'false-wall')!
    expect(piece).toBeDefined()
    const n = room.map!.squares
    expect(piece.x === 0 || piece.y === 0 || piece.x === n - 1 || piece.y === n - 1).toBe(true)

    const hiddenView = playerView(room)
    expect(falseWallSquare(hiddenView)).toBeNull()
    expect(JSON.stringify(hiddenView)).not.toContain('false-wall')

    const revealedRoom: Room = {
      ...room,
      revealed: { ...room.revealed, falseWall: true },
    }
    expect(falseWallSquare(playerView(revealedRoom))).toEqual({ x: piece.x, y: piece.y })
  })

  it('returns null when the room has no false wall or no map', () => {
    const base = buildCombatRoom(18)
    const noFalseWall: Room = {
      ...base,
      terrain: base.terrain.filter((id) => id !== 'false-wall'),
      map: {
        ...base.map!,
        pieces: base.map!.pieces.filter((p) => !(p.kind === 'terrain' && p.id === 'false-wall')),
      },
    }

    expect(falseWallSquare(playerView(noFalseWall))).toBeNull()
    expect(falseWallSquare(playerView({ ...noFalseWall, revealed: { ...noFalseWall.revealed, falseWall: true } }))).toBeNull()
    expect(falseWallSquare({ ...playerView(base), map: null })).toBeNull()
  })
})
