// Pure helpers for DM custom "whisper / vision" lore cards and banned-term warnings.
// Browser-safe: no Firebase, React, or Node imports. Never logs card text or banned terms.
import { findBannedInCard, type BannedTermHit } from './bannedTerms'
import { LORE_BANNED_TERMS } from './deck'
import { loreImageUrlForCard } from './loreArt'
import type { LoreCard } from './types'

export interface CustomCardFields {
  title: string
  readAloud: string
  push: string
  artCardId: string | null
}

const CUSTOM_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const CUSTOM_ID_LENGTH = 8
const TITLE_MAX_CHARS = 80

/** Generate a custom whisper card id of the form `whisper-adhoc-` + 8 lowercase letters/digits. */
export function newCustomCardId(random: () => number = Math.random): string {
  let suffix = ''
  for (let i = 0; i < CUSTOM_ID_LENGTH; i += 1) {
    const rawIndex = Math.floor(random() * CUSTOM_ID_ALPHABET.length)
    const index = Math.min(CUSTOM_ID_ALPHABET.length - 1, Math.max(0, rawIndex))
    suffix += CUSTOM_ID_ALPHABET[index]
  }
  return `whisper-adhoc-${suffix}`
}

/** Return human-readable problems with custom card fields, or an empty list when ready to build. */
export function customCardProblems(fields: CustomCardFields): string[] {
  const problems: string[] = []
  const trimmedTitle = fields.title.trim()

  if (trimmedTitle.length === 0) {
    problems.push('Add a title.')
  } else if (trimmedTitle.length > TITLE_MAX_CHARS) {
    problems.push('Keep the title under 80 characters.')
  }

  if (fields.readAloud.trim().length === 0) {
    problems.push('Add the text to read aloud.')
  }

  return problems
}

/** Build an ad-hoc whisper/vision card that never counts toward the full-collection laurel. */
export function buildCustomCard(fields: CustomCardFields, id: string): LoreCard {
  const imageUrl = fields.artCardId ? loreImageUrlForCard(fields.artCardId, null) : null

  return {
    id,
    group: 'whisper',
    title: fields.title.trim(),
    trigger: { key: 'whisper', label: 'Whisper from the DM' },
    repeat: 'repeatable',
    tier: 'open',
    source: 'loremaster',
    readAloud: fields.readAloud.trim(),
    push: fields.push.trim(),
    dmTruth: '',
    placeholders: [],
    imageUrl,
    adHoc: true,
  }
}

/** Return any banned terms found anywhere on a custom card. */
export function bannedTermsIn(card: LoreCard): BannedTermHit[] {
  return findBannedInCard(card, LORE_BANNED_TERMS)
}
