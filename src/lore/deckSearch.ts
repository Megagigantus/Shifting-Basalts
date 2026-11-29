// Keyword search helper for the DM's lore deck screen.
import type { LoreCard } from './types'

/**
 * True when every whitespace-separated word in `query` appears (case-insensitively)
 * in at least one of the card's title, readAloud, push, dmTruth, or trigger fields.
 * Blank queries match every card.
 */
export function cardMatches(card: LoreCard, query: string): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true

  const words = trimmed.split(/\s+/)
  const haystack = [
    card.title,
    card.readAloud,
    card.push,
    card.dmTruth,
    card.trigger.label,
    card.trigger.key,
  ].map((field) => field.toLowerCase())

  return words.every((word) => haystack.some((field) => field.includes(word)))
}
