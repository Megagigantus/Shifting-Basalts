import { describe, expect, it } from 'vitest'
import {
  bannedTermsIn,
  buildCustomCard,
  customCardProblems,
  newCustomCardId,
} from './customCard'
import { EMBEDDED_LORE_DECK, LORE_BANNED_TERMS } from './deck'
import { validateDeckFile } from './deckFile'
import { loreImageUrlForCard } from './loreArt'

describe('newCustomCardId', () => {
  it('formats whisper-adhoc- followed by 8 lowercase letters or digits', () => {
    expect(newCustomCardId()).toMatch(/^whisper-adhoc-[a-z0-9]{8}$/)
    expect(newCustomCardId(() => 0)).toBe('whisper-adhoc-aaaaaaaa')

    const values = [0, 0.25, 0.5, 0.75, 0.99, 0.1, 0.4, 0.8]
    let i = 0
    const generated = newCustomCardId(() => {
      const value = values[i % values.length]
      i += 1
      return value
    })
    expect(generated).toMatch(/^whisper-adhoc-[a-z0-9]{8}$/)
    expect(generated).toBe('whisper-adhoc-ajs19do2')
  })
})

describe('customCardProblems', () => {
  it('requires a non-blank title and readAloud text', () => {
    expect(
      customCardProblems({ title: '   ', readAloud: '\t\n', push: '', artCardId: null }),
    ).toEqual(['Add a title.', 'Add the text to read aloud.'])

    expect(
      customCardProblems({ title: '   ', readAloud: 'Stone hums.', push: '', artCardId: null }),
    ).toEqual(['Add a title.'])

    expect(
      customCardProblems({ title: 'A tremor', readAloud: '   ', push: '', artCardId: null }),
    ).toEqual(['Add the text to read aloud.'])
  })

  it('rejects titles over 80 characters and allows up to 80 characters', () => {
    expect(
      customCardProblems({
        title: 'a'.repeat(80),
        readAloud: 'Dust drifts down.',
        push: '',
        artCardId: null,
      }),
    ).toEqual([])

    expect(
      customCardProblems({
        title: 'a'.repeat(81),
        readAloud: 'Dust drifts down.',
        push: '',
        artCardId: null,
      }),
    ).toEqual(['Keep the title under 80 characters.'])
  })
})

describe('buildCustomCard', () => {
  it('sets fixed whisper fields, trims text, sets adHoc, and uses the whisper group from the deck', () => {
    expect(EMBEDDED_LORE_DECK.groups.some((group) => group.id === 'whisper')).toBe(true)

    const card = buildCustomCard(
      {
        title: '  Faint Hum  ',
        readAloud: '  The basalt pillar vibrates under your palm.  ',
        push: '  A hairline crack glows for a heartbeat.  ',
        artCardId: null,
      },
      'whisper-adhoc-ab12cd34',
    )

    expect(card).toEqual({
      id: 'whisper-adhoc-ab12cd34',
      group: 'whisper',
      title: 'Faint Hum',
      trigger: { key: 'whisper', label: 'Whisper from the DM' },
      repeat: 'repeatable',
      tier: 'open',
      source: 'loremaster',
      readAloud: 'The basalt pillar vibrates under your palm.',
      push: 'A hairline crack glows for a heartbeat.',
      dmTruth: '',
      placeholders: [],
      imageUrl: null,
      adHoc: true,
    })

    const validation = validateDeckFile(
      {
        schemaVersion: 1,
        deck: 'test',
        settings: EMBEDDED_LORE_DECK.settings,
        groups: EMBEDDED_LORE_DECK.groups,
        cards: [card],
      },
      LORE_BANNED_TERMS,
    )
    expect(validation.ok).toBe(true)
  })

  it('reuses art from an existing deck card when artCardId matches, or null when missing', () => {
    const expectedArt = loreImageUrlForCard('arr-welcome', null)
    const withArt = buildCustomCard(
      {
        title: 'Echoed Stair',
        readAloud: 'Someone counted the steps in chalk.',
        push: '',
        artCardId: 'arr-welcome',
      },
      'whisper-adhoc-11111111',
    )
    expect(withArt.imageUrl).toBe(expectedArt)

    const missingArt = buildCustomCard(
      {
        title: 'Blank Slate',
        readAloud: 'The corridor is silent.',
        push: '',
        artCardId: 'no-such-card',
      },
      'whisper-adhoc-22222222',
    )
    expect(missingArt.imageUrl).toBeNull()
  })
})

describe('bannedTermsIn', () => {
  it.skipIf(LORE_BANNED_TERMS.length === 0)(
    'finds a banned term placed in readAloud',
    () => {
      const term = LORE_BANNED_TERMS[0]
      const card = buildCustomCard(
        {
          title: 'A quiet echo',
          readAloud: `A voice murmurs ${term} in the dark.`,
          push: '',
          artCardId: null,
        },
        'whisper-adhoc-12345678',
      )

      const hits = bannedTermsIn(card)
      expect(hits.some((hit) => hit.path === 'readAloud' && hit.term === term)).toBe(true)
    },
  )

  it('finds no banned terms in plain text', () => {
    const card = buildCustomCard(
      {
        title: 'A quiet echo',
        readAloud: 'Dust settles along the carved basalt step.',
        push: 'The stone feels faintly warm.',
        artCardId: null,
      },
      'whisper-adhoc-87654321',
    )

    expect(bannedTermsIn(card)).toEqual([])
  })
})
