// Player HP rules (design bible: App requirements > Characters, Stat tracks,
// Boon catalogue > Core boons). A deliberate, narrow exception to the app's
// "no full character stats" rule: HP only.
import type { Character } from '../model/character'
import type { RunPlayer } from '../model/run'
import { boon } from './boons'
import { rankProgress, STAT_TRACKS } from './statTracks'

export type HpStatus = 'ok' | 'bloodied' | 'down'

export interface MaxHpParts {
  base: number | null
  track: number
  boons: { boonId: string; name: string; amount: number }[]
  total: number | null
}

/**
 * Break down a character's max HP into their saved base plus dungeon modifiers
 * (Max HP stat tracks and active max-HP boons like Hardy). Total is null when
 * no base max HP has been saved yet.
 */
export function maxHpParts(
  c: Pick<Character, 'baseMaxHp' | 'trackDevotions' | 'level'>,
  p?: Pick<RunPlayer, 'slots' | 'level'> | null,
): MaxHpParts {
  const base = typeof c.baseMaxHp === 'number' && Number.isFinite(c.baseMaxHp) && c.baseMaxHp > 0 ? c.baseMaxHp : null

  let track = 0
  for (const t of STAT_TRACKS) {
    if (t.effect.unit !== 'max HP') continue
    const invested = c.trackDevotions[t.id] ?? 0
    const { rank } = rankProgress(invested)
    track += Math.floor(rank / t.effect.every) * t.effect.amount
  }

  const level = p?.level ?? c.level
  const boons: { boonId: string; name: string; amount: number }[] = []
  for (const slot of p?.slots ?? []) {
    if (!slot || slot.kind !== 'boon' || slot.suppressed) continue
    const data = boon(slot.boonId)
    const perLevel = data.maxHpPerCharacterLevel?.[slot.level - 1]
    if (!perLevel) continue
    boons.push({ boonId: data.id, name: data.name, amount: perLevel * level })
  }

  const boonTotal = boons.reduce((sum, b) => sum + b.amount, 0)
  const total = base === null ? null : base + track + boonTotal

  return { base, track, boons, total }
}

/** 2024 rules: Down at 0 HP or below, Bloodied at half max HP or fewer. */
export function hpStatus(current: number, max: number): HpStatus {
  if (current <= 0) return 'down'
  if (current * 2 <= max) return 'bloodied'
  return 'ok'
}

/** Apply damage, healing, or a direct HP set, clamped to 0..max. */
export function applyHpChange(
  current: number,
  max: number,
  change: { kind: 'damage' | 'heal' | 'set'; amount: number },
): number {
  if (change.amount < 0) throw new Error('HP change amount cannot be negative.')
  const amount = Math.floor(change.amount)
  if (change.kind === 'damage') return Math.max(0, current - amount)
  if (change.kind === 'heal') return Math.min(max, current + amount)
  return Math.min(max, Math.max(0, amount))
}

/** Effective current HP: missing stored HP means full; values above max clamp down. */
export function currentHp(stored: number | undefined | null, max: number): number {
  if (stored === undefined || stored === null) return max
  return Math.max(0, Math.min(max, stored))
}

/** Combined party HP percentage across entries with a known max, rounded to 1 decimal. */
export function partyHpPercent(entries: { current: number | null | undefined; max: number | null }[]): number | null {
  let totalCurrent = 0
  let totalMax = 0
  for (const entry of entries) {
    if (entry.max === null || entry.max <= 0) continue
    totalCurrent += currentHp(entry.current, entry.max)
    totalMax += entry.max
  }
  if (totalMax === 0) return null
  return Math.round((totalCurrent / totalMax) * 1000) / 10
}
