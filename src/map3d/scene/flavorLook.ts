// Resolves a RoomLook's rolled flavor indexes against map-3d.json's flavor table.
// Pure and deterministic: reads only the public RoomLook and static data.
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'

export interface FlavorDraw {
  kind: string
  index: number
}

interface FlavorEntry {
  detail: string
  draw: string | null
  lighting?: string
}

const FLAVOR_FLOORS = map3dData.flavor.floors as unknown as Record<string, FlavorEntry[]>

function resolvedEntries(look: Pick<RoomLook, 'flavorFloor' | 'flavor'>): { index: number; entry: FlavorEntry }[] {
  const entries = FLAVOR_FLOORS[String(look.flavorFloor)]
  if (!entries) return []
  const indices = [...look.flavor].sort((a, b) => a - b)
  const out: { index: number; entry: FlavorEntry }[] = []
  for (const index of indices) {
    const entry = entries[index]
    if (entry) out.push({ index, entry })
  }
  return out
}

/** Return the non-null 3D prop draw kinds for the room's rolled flavor, in index order. */
export function flavorDraws(look: Pick<RoomLook, 'flavorFloor' | 'flavor'>): FlavorDraw[] {
  const out: FlavorDraw[] = []
  for (const { index, entry } of resolvedEntries(look)) {
    if (entry.draw !== null) {
      out.push({ kind: entry.draw, index })
    }
  }
  return out
}

/** Return the first lighting override from the room's rolled flavor entries, or null. */
export function flavorLighting(look: Pick<RoomLook, 'flavorFloor' | 'flavor'>): string | null {
  for (const { entry } of resolvedEntries(look)) {
    if (entry.lighting) return entry.lighting
  }
  return null
}
