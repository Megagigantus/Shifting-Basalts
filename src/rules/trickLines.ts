// Pure helpers for tricks that split the map along a straight line (e.g. Gate Shear).
import trickData from '../data/room-tricks.json'
import type { MapArea } from './battleMap'

export const TRICK_LINE_DIRS = ['ns', 'ew', 'nesw', 'nwse'] as const
export type TrickLineDir = (typeof TRICK_LINE_DIRS)[number]

type TrickEntry = (typeof trickData.tricks)[number] & { springLine?: boolean }

/** True when springing this trick opens a wall-to-wall line on the battle map. */
export function hasSpringLine(trickId: string): boolean {
  const trick = (trickData.tricks as TrickEntry[]).find((t) => t.id === trickId)
  return trick?.springLine === true
}

/**
 * Every in-bounds square (0..n-1) on the straight wall-to-wall line through
 * (x, y) in the given direction, sorted by y then x.
 */
export function trickLineSquares(n: number, x: number, y: number, dir: TrickLineDir): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = []
  for (let cy = 0; cy < n; cy++) {
    if (dir === 'ns') {
      if (x >= 0 && x < n) out.push({ x, y: cy })
    } else if (dir === 'ew') {
      if (cy === y) {
        for (let cx = 0; cx < n; cx++) out.push({ x: cx, y: cy })
      }
    } else if (dir === 'nesw') {
      const cx = x + y - cy
      if (cx >= 0 && cx < n) out.push({ x: cx, y: cy })
    } else {
      const cx = x - y + cy
      if (cx >= 0 && cx < n) out.push({ x: cx, y: cy })
    }
  }
  return out
}

/** Build 1x1 chasm map areas for a trick line. */
export function trickLineAreas(squares: { x: number; y: number }[], name: string): MapArea[] {
  return squares.map(({ x, y }) => ({
    key: `shear:${x}:${y}`,
    kind: 'chasm',
    name,
    x,
    y,
    w: 1,
    h: 1,
  }))
}

/** Infer the direction of an existing `shear:` line on the map, or null if unclear. */
export function detectTrickLineDir(areas: MapArea[] | undefined): TrickLineDir | null {
  const shear = (areas ?? []).filter((a) => a.key.startsWith('shear:'))
  if (shear.length < 2) return null
  const [a, b] = shear
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy !== 0) return 'ns'
  if (dy === 0 && dx !== 0) return 'ew'
  if (dx + dy === 0) return 'nesw'
  if (dx - dy === 0) return 'nwse'
  return null
}
