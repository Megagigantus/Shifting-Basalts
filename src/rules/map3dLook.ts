// Public "room look" builder for the 3D battle map.
// The DM side calls `roomLook(playerView(room), runId)` so the DM and every
// player get the identical look by construction, with no hidden information.
import { inPhase, mapPhase, type Side } from './battleMap'
import { TERRAIN, type RoomView } from './rooms'

export interface RoomLook {
  seed: number
  floor: number
  flavorFloor: number
  room: number
  kind: RoomView['kind']
  shape: string
  size: string
  elevation: number
  lighting: string
  squares: number
  entrance: Side
  door?: { x: number; y: number; w: number; h: number }
  arena?: string
  flipped?: boolean
  exits: { exit: number; x: number; y: number }[]
  structure: { kind: 'terrain' | 'object'; id: string; x: number; y: number; w: number; h: number }[]
  /** Only the areas of the current arena phase; `phase` is never set by roomLook (kept optional so old looks still type-check). */
  areas: { kind: string; x: number; y: number; w: number; h: number; phase?: number }[]
  flavor: number[]
  /** Set to 2 only when a boss arena is in its second phase (Bloodied); absent in phase 1. */
  phase?: 2
}

const HIDDEN_TERRAIN = new Set(TERRAIN.filter((t) => t.hidden).map((t) => t.id))

const compareStrings = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** 32-bit unsigned FNV-1a hash of `${runId}:${floor}:${room}`. */
export function roomSeed(runId: string, floor: number, room: number): number {
  const input = `${runId}:${floor}:${room}`
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Build the public 3D room look from a player-safe RoomView, or null if there is no map. */
export function roomLook(view: RoomView, runId: string): RoomLook | null {
  const map = view.map
  if (!map) return null

  // Boss arenas switch pieces at Bloodied (public); other rooms have no arena, so this is 1.
  const phase = mapPhase(map, Boolean(view.bossBloodied))

  const exits = map.pieces
    .filter((p) => p.kind === 'exit')
    .map((p) => ({ exit: Number(p.id), x: p.x, y: p.y }))
    .sort((a, b) => a.exit - b.exit)

  const structure = map.pieces
    .filter((p) => (p.kind === 'terrain' && !HIDDEN_TERRAIN.has(p.id)) || p.kind === 'object')
    .filter((p) => inPhase(p, phase))
    .map((p) => {
      const span = Math.max(1, Math.ceil(p.size))
      return {
        kind: p.kind as 'terrain' | 'object',
        id: p.id,
        x: p.x,
        y: p.y,
        w: p.w ?? span,
        h: p.h ?? span,
      }
    })
    .sort(
      (a, b) =>
        compareStrings(a.kind, b.kind) ||
        compareStrings(a.id, b.id) ||
        a.y - b.y ||
        a.x - b.x,
    )

  const areas = (map.areas ?? [])
    .filter((a) => !a.secret && inPhase(a, phase))
    .map((a) => ({ kind: a.kind, x: a.x, y: a.y, w: a.w, h: a.h }))

  const look: RoomLook = {
    seed: roomSeed(runId, view.floor, view.room),
    floor: view.floor,
    flavorFloor: Math.min(view.floor, 4),
    room: view.room,
    kind: view.kind,
    shape: view.shape,
    size: view.size,
    elevation: view.elevation,
    lighting: view.lighting,
    squares: map.squares,
    entrance: map.entrance,
    exits,
    structure,
    areas,
    flavor: [...view.flavor].sort((a, b) => a - b),
  }

  if (map.door) look.door = { x: map.door.x, y: map.door.y, w: map.door.w, h: map.door.h }
  if (map.arena) look.arena = map.arena
  if (map.flipped) look.flipped = true
  if (phase === 2) look.phase = 2

  return look
}

/** Return the square of the revealed false wall from a player-safe RoomView, or null if absent or unrevealed. */
export function falseWallSquare(view: RoomView): { x: number; y: number } | null {
  if (!view.map || !view.terrain.includes('false-wall')) return null
  const piece = view.map.pieces.find((p) => p.kind === 'terrain' && p.id === 'false-wall')
  return piece ? { x: piece.x, y: piece.y } : null
}
