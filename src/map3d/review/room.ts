// Deterministic room-look builder for the 3D battle map review harness.
// Always passes through playerView and roomLook so review scenes see only public state.
import { artUrl } from '../../art'
import flavorData from '../../data/room-flavor.json'
import layouts from '../../data/room-layouts.json'
import { arenaOf, mapPhase, PALETTE, placeArena, placeMap, shiftEffectOf, sizeSquares, swapForm, type MapPiece } from '../../rules/battleMap'
import { BOSSES } from '../../rules/bosses'
import { CREATURES, generateEncounter } from '../../rules/encounters'
import { roomLook, type RoomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, SHAPES, TERRAIN, type Room } from '../../rules/rooms'
import { planShift } from '../../rules/shiftEffects'
import type { BoardPiece } from '../../screens/BattleBoard'
import { roomPieces } from '../../screens/mapPieces'
import { seeded } from '../plan/seeded'

/** Options for building a deterministic review RoomLook from overrides. */
export interface ReviewRoomOpts {
  seed: number
  floor: number
  shape: string
  size: string
  elevation: number
  lighting: string
  terrain?: string[]
  flavor?: number[]
  objects?: { art: string; x: number; y: number; w?: number; h?: number }[]
}

/** Options for building a deterministic review RoomLook and board pieces for a boss arena. */
export interface ReviewArenaOpts {
  bossId: string
  seed?: number
  bloodied?: boolean
  form?: 'swap'
  shift?: boolean
  enemies?: { id: string; x: number; y: number }[]
}

const VALID_SHAPES = new Set(SHAPES.map((s) => s.id))
const VALID_SIZES = new Set(layouts.sizes.map((s) => s.id))
const VALID_LIGHTING = new Set([...layouts.lighting.map((l) => l.id), layouts.floor4GoldenLight.id])
const VALID_TERRAIN = new Set(TERRAIN.filter((t) => !t.rollTwice).map((t) => t.id))
const VALID_OBJECTS = new Set(PALETTE.map((p) => p.art))

/** Build a deterministic public RoomLook for the review page from room overrides. */
export function reviewLook(o: ReviewRoomOpts): RoomLook {
  if (!VALID_SHAPES.has(o.shape)) {
    throw new Error(`Unknown room shape: "${o.shape}"`)
  }
  if (!VALID_SIZES.has(o.size)) {
    throw new Error(`Unknown room size: "${o.size}"`)
  }
  if (!Number.isInteger(o.elevation) || o.elevation < 1 || o.elevation > 4) {
    throw new Error(`Invalid elevation ${o.elevation}: must be an integer from 1 to 4`)
  }
  if (!VALID_LIGHTING.has(o.lighting)) {
    throw new Error(`Unknown lighting id: "${o.lighting}"`)
  }
  if (o.terrain !== undefined) {
    for (const id of o.terrain) {
      if (!VALID_TERRAIN.has(id)) {
        throw new Error(`Unknown terrain id: "${id}"`)
      }
    }
  }
  if (o.flavor !== undefined) {
    const flavorFloor = flavorData.floors.find((f) => f.floor === Math.min(o.floor, 4)) ?? flavorData.floors[0]
    const detailCount = flavorFloor.details.length
    for (const idx of o.flavor) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= detailCount) {
        throw new Error(`Invalid flavor index ${idx} for floor ${o.floor}: must be an integer from 0 to ${detailCount - 1}`)
      }
    }
  }
  if (o.objects !== undefined) {
    for (const obj of o.objects) {
      if (!VALID_OBJECTS.has(obj.art)) {
        throw new Error(`Unknown object art: "${obj.art}"`)
      }
    }
  }

  const r = seeded(o.seed)
  const base = generateRoom(o.floor, o.seed, 'combat', r)
  const room: Room = {
    ...base,
    shape: o.shape,
    size: o.size,
    elevation: o.elevation,
    lighting: o.lighting,
    ...(o.terrain !== undefined ? { terrain: [...o.terrain] } : {}),
    ...(o.flavor !== undefined ? { flavor: [...o.flavor] } : {}),
    encounter: generateEncounter(o.floor, false, [6, 6, 6, 6], 6, r),
  }

  const map = placeMap(room, r)
  if (!map) {
    throw new Error('Failed to build battle map for review room')
  }

  if (o.objects?.length) {
    const extra: MapPiece[] = o.objects.map((obj, i) => ({
      key: `object:review:${i}`,
      kind: 'object',
      id: obj.art,
      x: obj.x,
      y: obj.y,
      size: 1,
      w: obj.w ?? 1,
      h: obj.h ?? 1,
    }))
    map.pieces = [...map.pieces, ...extra]
  }

  room.map = map
  const look = roomLook(playerView(room), 'review')
  if (!look) {
    throw new Error('Failed to build RoomLook for review room')
  }
  return look
}

/** Build a deterministic public RoomLook and board pieces for a boss arena on the review page. */
export function reviewArena(o: ReviewArenaOpts): { look: RoomLook; pieces: BoardPiece[] } {
  const arena = arenaOf(o.bossId)
  const boss = BOSSES.find((b) => b.id === o.bossId)
  if (!arena || !boss) {
    throw new Error(`Unknown boss arena id: "${o.bossId}"`)
  }
  if (o.form !== undefined && o.form !== 'swap') {
    throw new Error(`Invalid form option: "${String(o.form)}"`)
  }

  const enemies = (o.enemies ?? []).map((entry, i) => {
    const creature = CREATURES.find((c) => c.id === entry.id)
    if (!creature) {
      throw new Error(`Unknown enemy id: "${entry.id}"`)
    }
    return { entry, creature, index: i }
  })

  const seed = o.seed ?? 0
  const r = seeded(seed)
  const base = generateRoom(boss.floor, seed, 'boss', r)
  const room: Room = {
    ...base,
    encounter: null,
    boss: { id: o.bossId, partySize: 4 },
    shifts: [{ bossId: o.bossId, revealed: false }],
    round: 1,
    // A Bloodied boss is public (view.bossBloodied), so the look shows the phase 2 arena.
    ...(o.bloodied ? { hpShown: { enemyBloodied: {}, boss: true } } : {}),
  }

  let map = placeArena(room)
  if (!map) {
    throw new Error(`Failed to build battle map for boss arena "${o.bossId}"`)
  }

  const bloodied = Boolean(o.bloodied)
  const phase = mapPhase(map, bloodied)

  if (o.form === 'swap') {
    map = swapForm(map)
  }

  if (o.shift) {
    const effect = shiftEffectOf(o.bossId)
    if (!effect) {
      throw new Error(`Boss "${o.bossId}" has no shift effect`)
    }
    map = planShift(map, effect, [], { phase, random: seeded(seed) }).map
  }

  room.map = map
  const look = roomLook(playerView(room), 'review')
  if (!look) {
    throw new Error(`Failed to build RoomLook for boss arena "${o.bossId}"`)
  }

  const bossPieces = roomPieces(map.pieces, {
    trueExit: null,
    groupCounts: [],
    movable: false,
    phase,
    bloodied,
  })
    .filter((p) => p.kind === 'boss')
    .map((p) => (bloodied ? { ...p, state: 'bloodied' as const } : p))

  const enemyPieces: BoardPiece[] = enemies.map(({ entry, creature, index }) => ({
    key: `enemy:review:${index}`,
    kind: 'enemy',
    x: entry.x,
    y: entry.y,
    size: sizeSquares(creature.size),
    art: artUrl('creatures', entry.id),
    label: creature.name,
    fallback: creature.name.slice(0, 2),
    creature: entry.id,
    family: creature.family,
    state: null,
    movable: false,
  }))

  return { look, pieces: [...bossPieces, ...enemyPieces] }
}
