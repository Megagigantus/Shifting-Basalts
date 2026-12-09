// Applies public map area floor height overrides (raised sections, pits,
// chasms) onto a room plan before column cells and tops are generated.
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan, Sq } from './layout'

export interface AreaHeightEntry {
  raise?: number
  hole?: boolean
  /** Turn the squares into a sunken pit (plan kind "drop"), drawn with the broken rim and steep column walls of a pit edge. */
  drop?: boolean
}

const rawAreaHeights = map3dData.areaHeights as unknown as Record<string, unknown>

const isFloorLike = (s: Sq): boolean =>
  (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') && !s.stair

function entryFor(kind: string): AreaHeightEntry | null {
  if (kind === '_note' || !Object.hasOwn(rawAreaHeights, kind)) return null
  const val = rawAreaHeights[kind]
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null
  return val as AreaHeightEntry
}

/** Mutate `plan` floor heights for the areas of the look (already the current phase) and return hole keys ("x,y"). */
export function applyAreaHeights(
  plan: Plan,
  areas: readonly RoomLook['areas'][number][],
): Set<string> {
  const holes = new Set<string>()
  const { n, sq } = plan

  for (const area of areas) {
    const entry = entryFor(area.kind)
    if (!entry) continue

    for (let dy = 0; dy < area.h; dy++) {
      const gy = area.y + dy
      if (gy < 0 || gy >= n) continue
      for (let dx = 0; dx < area.w; dx++) {
        const gx = area.x + dx
        if (gx < 0 || gx >= n) continue
        const s = sq[gy * n + gx]
        if (!isFloorLike(s)) continue
        if (entry.hole) {
          holes.add(`${gx},${gy}`)
        } else if (entry.raise !== undefined) {
          s.h += entry.raise
          if (area.kind === 'raised') s.raised = true
          if (entry.drop) {
            s.kind = 'drop'
            s.top = s.h
          }
        }
      }
    }
  }

  return holes
}
