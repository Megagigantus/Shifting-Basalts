import { describe, expect, it } from 'vitest'
import { cardMatches } from './deckSearch'
import type { LoreCard } from './types'

function makeCard(overrides: Partial<LoreCard> = {}): LoreCard {
  return {
    id: 'test-card',
    group: 'test-group',
    title: 'Bronze Compass',
    trigger: { key: 'enter_study', label: 'Enter the upper study' },
    repeat: 'once_campaign',
    tier: 'open',
    source: 'canon',
    readAloud: 'A dusty needle spins slowly on the desk.',
    push: 'Small notches mark twelve forgotten headings.',
    dmTruth: 'An archivist hid a key inside the base.',
    placeholders: [],
    imageUrl: null,
    ...overrides,
  }
}

describe('cardMatches', () => {
  it('matches an empty or whitespace-only query', () => {
    const card = makeCard()
    expect(cardMatches(card, '')).toBe(true)
    expect(cardMatches(card, '   \t  ')).toBe(true)
  })

  it('matches a single word in title, readAloud, push, dmTruth, trigger label, or trigger key', () => {
    const card = makeCard()
    expect(cardMatches(card, 'compass')).toBe(true)
    expect(cardMatches(card, 'needle')).toBe(true)
    expect(cardMatches(card, 'notches')).toBe(true)
    expect(cardMatches(card, 'archivist')).toBe(true)
    expect(cardMatches(card, 'study')).toBe(true)
    expect(cardMatches(card, 'enter_study')).toBe(true)
  })

  it('is case-insensitive', () => {
    const card = makeCard()
    expect(cardMatches(card, 'BRONZE')).toBe(true)
    expect(cardMatches(card, 'Archivist')).toBe(true)
    expect(cardMatches(card, 'uPpEr')).toBe(true)
  })

  it('requires every whitespace-separated word to match', () => {
    const card = makeCard()
    expect(cardMatches(card, 'bronze archivist')).toBe(true)
    expect(cardMatches(card, 'needle   notches   study')).toBe(true)
    expect(cardMatches(card, 'bronze volcano')).toBe(false)
    expect(cardMatches(card, 'unknown')).toBe(false)
  })
})
