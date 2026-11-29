// Pure "DM fix-it" helpers for between-run character corrections.
// Values are validated and clamped, skipping run spending rules.
import itemData from '../data/loot-items.json'
import rollData from '../data/loot-rolls.json'
import relicData from '../data/relics.json'
import type { Character, OwnedLoot } from '../model/character'
import type { ItemKind, Rarity } from './loot'
import { LAST_FLOOR } from './run'
import { devotionsForRank, MAX_RANK, STAT_TRACKS } from './statTracks'
import { UPGRADES } from './upgrades'

export type DmFix = Partial<
  Pick<
    Character,
    'bankedQuantumBasalts' | 'bankedDevotions' | 'lockoutDays' | 'deepestFloor' | 'trackDevotions' | 'upgrades' | 'loot'
  >
>

export type DmNumberField = 'bankedQuantumBasalts' | 'bankedDevotions' | 'lockoutDays' | 'deepestFloor'

export interface GrantOption {
  kind: ItemKind
  ref: string
  name: string
  rarity: Rarity | null
  needsRarity: boolean
}

const VALID_RARITIES = new Set<string>(rollData.rarities.map((r) => r.id))

function wholeInRange(value: number, min: number, max = Infinity): number {
  if (!Number.isFinite(value)) throw new Error('Enter a number.')
  const clamped = Math.min(max, Math.max(min, Math.round(value)))
  return clamped === 0 ? 0 : clamped
}

/** Validate, round and clamp a numeric dungeon-layer field (`deepestFloor` caps at `LAST_FLOOR`). */
export function fixNumber(field: DmNumberField, value: number): DmFix {
  const max = field === 'deepestFloor' ? LAST_FLOOR : Infinity
  return { [field]: wholeInRange(value, 0, max) }
}

/** Set invested Devotions on a stat track, clamping to `0 .. devotionsForRank(MAX_RANK)` and clearing 0. */
export function fixTrackDevotions(c: Character, trackId: string, invested: number): DmFix {
  if (!STAT_TRACKS.some((t) => t.id === trackId)) throw new Error('Unknown stat track.')
  const value = wholeInRange(invested, 0, devotionsForRank(MAX_RANK))
  const next = { ...c.trackDevotions }
  if (value === 0) delete next[trackId]
  else next[trackId] = value
  return { trackDevotions: next }
}

/** Set an upgrade's owned rank, clamping to `0 .. upgrade.costs.length` and clearing 0. */
export function fixUpgradeRank(c: Character, upgradeId: string, rank: number): DmFix {
  const upgrade = UPGRADES.find((u) => u.id === upgradeId)
  if (!upgrade) throw new Error('Unknown upgrade.')
  const value = wholeInRange(rank, 0, upgrade.costs.length)
  const next = { ...c.upgrades }
  if (value === 0) delete next[upgradeId]
  else next[upgradeId] = value
  return { upgrades: next }
}

/** Grantable items for a given loot kind, built from data files and sorted by name. */
export function grantOptions(kind: ItemKind): GrantOption[] {
  let options: GrantOption[]
  switch (kind) {
    case 'trinket':
      options = itemData.trinkets.map((text, index) => ({
        kind: 'trinket',
        ref: String(index),
        name: `Trinket: ${text.slice(0, 40)}`,
        rarity: null,
        needsRarity: false,
      }))
      break
    case 'consumable':
      options = itemData.consumables.map((c) => ({
        kind: 'consumable',
        ref: c.id,
        name: c.name,
        rarity: null,
        needsRarity: true,
      }))
      break
    case 'gear':
      options = itemData.gear.map((g) => ({
        kind: 'gear',
        ref: g.id,
        name: g.name,
        rarity: null,
        needsRarity: true,
      }))
      break
    case 'wondrous':
      options = Object.entries(itemData.wondrous).flatMap(([rarity, items]) =>
        items.map((w) => ({
          kind: 'wondrous' as const,
          ref: w.id,
          name: w.name,
          rarity: rarity as Rarity,
          needsRarity: false,
        })),
      )
      break
    case 'trophy':
      options = itemData.trophies.map((t) => ({
        kind: 'trophy',
        ref: t.id,
        name: t.name,
        rarity: t.rarity as Rarity,
        needsRarity: false,
      }))
      break
    case 'relic':
      options = relicData.relics.map((r) => ({
        kind: 'relic',
        ref: r.id,
        name: r.name,
        rarity: null,
        needsRarity: false,
      }))
      break
  }
  return options.sort((a, b) => a.name.localeCompare(b.name))
}

function makeDmUid(): string {
  const suffix = Math.random().toString(36).slice(2, 8) || '0'
  return `dm-${Date.now().toString(36)}-${suffix}`
}

/** Grant a validated item (or relic) to a character without charging costs. */
export function grantLoot(
  c: Character,
  option: { kind: ItemKind; ref: string },
  opts: { rarity?: Rarity | null; relicState?: 'dormant' | 'woken'; uid?: string } = {},
): DmFix {
  const found = grantOptions(option.kind).find((o) => o.ref === option.ref)
  if (!found) throw new Error('Unknown item.')
  if (found.needsRarity && (!opts.rarity || !VALID_RARITIES.has(opts.rarity))) {
    throw new Error('Pick a rarity.')
  }
  const existing = c.loot ?? []
  if (found.kind === 'relic' && existing.some((i) => i.kind === 'relic' && i.ref === found.ref)) {
    throw new Error('Already carries that relic.')
  }
  const item: OwnedLoot = {
    uid: opts.uid ?? makeDmUid(),
    kind: found.kind,
    ref: found.ref,
    rarity: found.needsRarity ? opts.rarity! : found.rarity,
    floor: 0,
    room: 0,
    source: 'dm',
    runId: 'dm-fix',
    ...(found.kind === 'relic' ? { relicState: opts.relicState ?? 'dormant' } : {}),
  }
  return { loot: [...existing, item] }
}

/** Remove an owned loot item by uid. */
export function removeLoot(c: Character, uid: string): DmFix {
  const existing = c.loot ?? []
  if (!existing.some((i) => i.uid === uid)) throw new Error('No such item.')
  return { loot: existing.filter((i) => i.uid !== uid) }
}

/** Switch an owned relic between Dormant and Awoken (`'woken'`). */
export function setRelicState(c: Character, uid: string, state: 'dormant' | 'woken'): DmFix {
  const existing = c.loot ?? []
  const target = existing.find((i) => i.uid === uid)
  if (!target || target.kind !== 'relic') throw new Error('No such relic.')
  return {
    loot: existing.map((i) => (i.uid === uid ? { ...i, relicState: state } : i)),
  }
}
