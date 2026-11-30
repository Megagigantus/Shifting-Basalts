// Pure helpers for lore reveal payloads, archive notes, placeholder filling, and queue ordering.
// Browser-safe: no Firebase, React, or Node imports. Never logs card text or fills.
import type { LoreCard } from './types'

export type RevealStage = 'image' | 'text' | 'more' | 'closed'

export interface LoreRevealDoc {
  revealId: string
  stage: RevealStage
  title: string
  imageUrl: string | null
  push?: string
}

export interface LoreQueueItem {
  id: string
  cardId: string
  status: 'waiting' | 'live' | 'done' | 'skipped' | 'dismissed'
  manual: boolean
  ready?: boolean
  immediate?: boolean
  order: number
  createdAtMs: number
  revealId?: string
  stage?: 'image' | 'text' | 'more'
  audience?: string[]
  everyone?: boolean
  fills?: Record<string, string>
  targetEmails?: string[]
}

export interface RevealTarget {
  characterId: string
  playerEmail: string
}

export interface LoreNote {
  cardId: string
  group: string
  title: string
  imageUrl: string | null
  /** Full read-aloud text with fill-ins applied, for the player's Library only (never on live reveals). */
  readAloud?: string
  push?: string
  revealId: string
  counted: boolean
}

export interface ShownFlags {
  more: boolean
}

const PLACEHOLDER_PATTERN = /\{([^{}]+)\}/g

/** Replace each `{name}` with the trimmed fill when non-empty; leave `{name}` as-is when missing or blank. */
export function fillPlaceholders(text: string, fills: Record<string, string>): string {
  return text.replace(PLACEHOLDER_PATTERN, (match, name: string) => {
    if (!Object.hasOwn(fills, name)) return match
    const raw = fills[name]
    const trimmed = typeof raw === 'string' ? raw.trim() : ''
    return trimmed.length > 0 ? trimmed : match
  })
}

/** Replace filled placeholders via `fillPlaceholders`, strip braces from remaining `{name}` placeholders, and trim. */
export function readableText(text: string, fills: Record<string, string>): string {
  return fillPlaceholders(text, fills)
    .replace(PLACEHOLDER_PATTERN, (_match, name: string) => name)
    .trim()
}

/** Return unique placeholder names from `card.placeholders` without a non-blank fill value. */
export function missingFills(card: LoreCard, fills: Record<string, string>): string[] {
  const missing: string[] = []
  const seen = new Set<string>()
  for (const name of card.placeholders) {
    if (seen.has(name)) continue
    seen.add(name)
    const raw = Object.hasOwn(fills, name) ? fills[name] : undefined
    if (typeof raw !== 'string' || raw.trim().length === 0) {
      missing.push(name)
    }
  }
  return missing
}

/**
 * Build a player-safe reveal document for one stage.
 * Never includes `dmTruth`, `id`, `cardId`, or other DM-only card fields.
 */
export function buildRevealDoc(
  card: LoreCard,
  stage: RevealStage,
  revealId: string,
  imageUrl: string | null,
  _fills: Record<string, string>,
  shown: ShownFlags,
): LoreRevealDoc {
  const doc: LoreRevealDoc = {
    revealId,
    stage,
    title: card.title,
    imageUrl,
  }
  if ((stage === 'more' || stage === 'closed') && shown.more && card.push.trim().length > 0) {
    doc.push = card.push
  }
  return doc
}

/**
 * Build a player's Library note for a finished reveal.
 * Carries the full read-aloud text (fill-ins applied), plus `push` only if the DM showed it during the reveal
 * (the party pushed successfully). Never `dmTruth` or other DM-only card fields.
 */
export function buildNote(
  card: LoreCard,
  revealId: string,
  imageUrl: string | null,
  fills: Record<string, string>,
  shown: ShownFlags,
): LoreNote {
  const note: LoreNote = {
    cardId: card.id,
    group: card.group,
    title: card.title,
    imageUrl,
    revealId,
    counted: card.adHoc !== true,
  }
  const readAloud = readableText(card.readAloud, fills)
  if (readAloud.length > 0) {
    note.readAloud = readAloud
  }
  if (shown.more && card.push.trim().length > 0) {
    note.push = card.push
  }
  return note
}

function isEligibleWaiting(item: LoreQueueItem): boolean {
  return item.status === 'waiting' && (item.manual || Boolean(item.immediate) || Boolean(item.ready))
}

function compareOrder(a: LoreQueueItem, b: LoreQueueItem): number {
  if (a.order !== b.order) return a.order - b.order
  return a.createdAtMs - b.createdAtMs
}

function compareWaiting(a: LoreQueueItem, b: LoreQueueItem): number {
  if (a.manual !== b.manual) return a.manual ? -1 : 1
  const aImmediate = Boolean(a.immediate)
  const bImmediate = Boolean(b.immediate)
  if (aImmediate !== bImmediate) return aImmediate ? -1 : 1
  const aReady = Boolean(a.ready)
  const bReady = Boolean(b.ready)
  if (aReady !== bReady) return aReady ? -1 : 1
  return compareOrder(a, b)
}

/**
 * Return the current queue item: the `'live'` item if any, otherwise the highest-priority
 * eligible `'waiting'` item (`manual`, `immediate`, or `ready`; ordered manual first, then
 * immediate, then ready, then `order` ascending, then `createdAtMs` ascending).
 */
export function nextQueueItem(items: LoreQueueItem[]): LoreQueueItem | null {
  const live = items.find((item) => item.status === 'live')
  if (live) return live

  const waiting = items.filter(isEligibleWaiting)
  if (waiting.length === 0) return null

  waiting.sort(compareWaiting)
  return waiting[0]
}

/** Number of `'waiting'` items not returned by `nextQueueItem`. */
export function waitingCount(items: LoreQueueItem[]): number {
  const current = nextQueueItem(items)
  return items.filter((item) => item.status === 'waiting' && item !== current).length
}

/**
 * Every `'waiting'` item except the one returned by `nextQueueItem`, with eligible items first
 * (sorted by `compareWaiting`) followed by not-yet-eligible items (sorted by `order` then `createdAtMs`).
 */
export function waitingItems(
  items: LoreQueueItem[],
): Array<{ item: LoreQueueItem; eligible: boolean }> {
  const current = nextQueueItem(items)
  const eligible: LoreQueueItem[] = []
  const ineligible: LoreQueueItem[] = []

  for (const item of items) {
    if (item.status !== 'waiting' || item === current) continue
    if (isEligibleWaiting(item)) {
      eligible.push(item)
    } else {
      ineligible.push(item)
    }
  }

  eligible.sort(compareWaiting)
  ineligible.sort(compareOrder)

  return [
    ...eligible.map((item) => ({ item, eligible: true })),
    ...ineligible.map((item) => ({ item, eligible: false })),
  ]
}

/** One less than the smallest `order` among `'waiting'` items, or `0` when none are waiting. */
export function orderToMakeNext(items: LoreQueueItem[]): number {
  let minOrder: number | null = null
  for (const item of items) {
    if (item.status !== 'waiting') continue
    if (minOrder === null || item.order < minOrder) {
      minOrder = item.order
    }
  }
  return minOrder === null ? 0 : minOrder - 1
}
