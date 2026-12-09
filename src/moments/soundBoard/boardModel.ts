import { variantCount } from '../soundDesign'

export type BoardGroup = 'Dungeon and map' | 'Moments and reveals'

export interface BoardRow {
  key: string
  group: BoardGroup
  routing: string
  variants: number
  flavors: string[]
}

const DUNGEON_KEYS = new Set([
  'shift',
  'trap',
  'roomOpen',
  'bossReveal',
  'bossPhase2',
  'bossDefeated',
  'ringAdvance',
])

/** Extract `<key>Flavors` maps from sound-design data, omitting `"default"` and `_`-prefixed doc keys. */
export function flavorsFromData(data: Record<string, unknown>): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  for (const [prop, value] of Object.entries(data)) {
    if (!prop.endsWith('Flavors') || prop.length <= 'Flavors'.length) continue
    if (typeof value !== 'object' || value === null || Array.isArray(value)) continue
    const key = prop.slice(0, -'Flavors'.length)
    result[key] = Object.keys(value).filter((name) => name !== 'default' && !name.startsWith('_'))
  }
  return result
}

/** Group and enrich synthesized cue keys for the dev sound board, keeping key order within each group. */
export function boardRows(
  keys: readonly string[],
  cues: Record<string, string>,
  flavors: Record<string, string[]> = {},
): BoardRow[] {
  const dungeonRows: BoardRow[] = []
  const momentRows: BoardRow[] = []

  for (const key of keys) {
    const variants = variantCount(key)
    const group: BoardGroup =
      DUNGEON_KEYS.has(key) || variants > 1 ? 'Dungeon and map' : 'Moments and reveals'
    const routing = Object.hasOwn(cues, key) ? cues[key] : 'moment'
    const rowFlavors = Object.hasOwn(flavors, key) ? [...flavors[key]] : []
    const row: BoardRow = {
      key,
      group,
      routing,
      variants,
      flavors: rowFlavors,
    }
    if (group === 'Dungeon and map') {
      dungeonRows.push(row)
    } else {
      momentRows.push(row)
    }
  }

  return [...dungeonRows, ...momentRows]
}
