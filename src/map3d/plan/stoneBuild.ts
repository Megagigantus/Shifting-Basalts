// Everything a shifted room needs that is slow and pure: the stone layout, the gold vein field and the
// merged column geometry. The Stage asks a Web Worker for this on a shift (see stoneWorker.ts) so the
// main thread does not freeze; the same function also runs synchronously for tests and as the fallback.
// It calls exactly what ColumnField calls when it builds these itself, so the result is identical.
import type { RoomLook } from '../../rules/map3dLook'
import {
  buildGeometry,
  drumKind,
  geometryToArrays,
  isPlayableCell,
  stairDownDir,
  type PrebuiltParts,
} from '../scene/field'
import { buildStone, type Stone } from './build'
import { columnFaces, FACES } from './faces'
import { goldConfigFor, groutGold, veinDistanceField, veinNetwork } from './veins'

export { arraysToGeometry, geometryToArrays, type GeometryArrays } from '../scene/field'

/** The detail switches that change what gets built (a subset of the quality tier's detail). */
export interface StoneDetail {
  maxDrums: number
  gold: boolean
  chips: boolean
}

export interface RoomParts extends PrebuiltParts {
  stone: Stone
}

export interface StoneWorkerRequest {
  id: number
  look: RoomLook
  detail: StoneDetail
}

export type StoneWorkerReply =
  | {
      id: number
      parts: RoomParts
      /** True when the plan had a stair function (stairRise), which a worker cannot send: the receiver rebuilds the stone itself. */
      stairs: boolean
    }
  | { id: number; error: string }

/** Build the stone, vein field and column geometry for a look, in the same order and with the same arguments as ColumnField. */
export function buildRoomParts(look: RoomLook, detail: StoneDetail): RoomParts {
  const stone = buildStone(look)
  const gold = goldConfigFor(stone)
  const veinField = detail.gold ? veinDistanceField(veinNetwork(stone, gold), stone.plan.n, gold) : null
  const faces = columnFaces(
    stone.cells,
    (c) => isPlayableCell(c, stone.plan),
    FACES,
    detail.chips,
    (c) => drumKind(c, stone.plan),
    (c) => stairDownDir(c, stone.plan),
  )
  const groutEdges = detail.gold ? groutGold(stone, gold) : undefined
  const g = buildGeometry(stone.cells, faces, detail.maxDrums, groutEdges)
  const geometry = geometryToArrays(g)
  g.dispose()
  return { stone, veinField, geometry }
}

/** A copy of the parts safe to post: functions cannot be cloned, so a stair plan's stairRise is dropped (and flagged). */
export function partsForPost(parts: RoomParts): { parts: RoomParts; stairs: boolean } {
  const stairs = typeof parts.stone.plan.stairRise === 'function'
  if (!stairs) return { parts, stairs }
  const plan = { ...parts.stone.plan }
  delete plan.stairRise
  return { parts: { ...parts, stone: { ...parts.stone, plan } }, stairs }
}

/** Every typed array buffer in the parts, once each, for a postMessage transfer list. */
export function partsTransferables(parts: RoomParts): ArrayBuffer[] {
  const seen = new Set<ArrayBuffer>()
  const add = (a: Float32Array | Uint8Array | Uint16Array | Uint32Array | null) => {
    if (a) seen.add(a.buffer as ArrayBuffer)
  }
  for (const name of Object.keys(parts.geometry.attributes)) add(parts.geometry.attributes[name].array)
  add(parts.geometry.index)
  add(parts.veinField?.data ?? null)
  add(parts.stone.tops)
  return [...seen]
}

/**
 * Tracks which shift request is the newest, so an older worker reply (or one that lands after the
 * stage is gone) is ignored. One tracker per Stage.
 */
export class StoneRequestTracker {
  private latest = 0
  private closed = false

  /** Start a new request and return its id (older ids are stale from now on). */
  next(): number {
    return ++this.latest
  }

  /** Make every outstanding request stale (a newer synchronous setRoom, or a room change). */
  invalidate(): void {
    this.latest++
  }

  /** Stop accepting replies for good (the stage was disposed). */
  close(): void {
    this.closed = true
  }

  /** True only for the newest request while open. */
  isCurrent(id: number): boolean {
    return !this.closed && id === this.latest
  }
}
