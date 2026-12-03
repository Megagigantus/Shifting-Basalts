import { describe, expect, it } from 'vitest'
import { emptySlots, setSuppressed, takeBoon } from './boons'
import { applyHpChange, currentHp, hpStatus, maxHpParts, partyHpPercent } from './playerHp'
import { devotionsForRank, STAT_TRACKS } from './statTracks'

const maxHpTrack = () => STAT_TRACKS.find((t) => t.effect.unit === 'max HP')!

describe('maxHpParts', () => {
  it('returns base HP only when there are no dungeon modifiers', () => {
    expect(maxHpParts({ baseMaxHp: 45, trackDevotions: {}, level: 6 })).toEqual({
      base: 45,
      track: 0,
      boons: [],
      total: 45,
    })
  })

  it('adds the Max HP stat track bonus (+6 at rank 3)', () => {
    const track = maxHpTrack()
    const parts = maxHpParts({
      baseMaxHp: 40,
      trackDevotions: { [track.id]: devotionsForRank(3) },
      level: 8,
    })
    expect(parts.track).toBe(6)
    expect(parts.total).toBe(46)
  })

  it('adds Hardy Level 2 at character level 10 (+20)', () => {
    const slots = takeBoon(takeBoon(emptySlots(3), 'hardy'), 'hardy')
    const parts = maxHpParts(
      { baseMaxHp: 80, trackDevotions: {}, level: 8 },
      { slots, level: 10 },
    )
    expect(parts.boons).toEqual([{ boonId: 'hardy', name: 'Hardy', amount: 20 }])
    expect(parts.total).toBe(100)
  })

  it('adds 0 when Hardy is suppressed', () => {
    const slots = setSuppressed(takeBoon(takeBoon(emptySlots(3), 'hardy'), 'hardy'), 0, true)
    const parts = maxHpParts(
      { baseMaxHp: 80, trackDevotions: {}, level: 10 },
      { slots, level: 10 },
    )
    expect(parts.boons).toEqual([])
    expect(parts.total).toBe(80)
  })

  it('returns total null when base is missing, while still listing track and boon parts', () => {
    const track = maxHpTrack()
    const slots = takeBoon(emptySlots(3), 'hardy')
    const parts = maxHpParts(
      { trackDevotions: { [track.id]: devotionsForRank(3) }, level: 5 },
      { slots },
    )
    expect(parts).toEqual({
      base: null,
      track: 6,
      boons: [{ boonId: 'hardy', name: 'Hardy', amount: 5 }],
      total: null,
    })
  })
})

describe('hpStatus', () => {
  it('classifies full, just above half, exactly half, and 0 HP', () => {
    expect(hpStatus(50, 50)).toBe('ok')
    expect(hpStatus(26, 50)).toBe('ok')
    expect(hpStatus(25, 50)).toBe('bloodied')
    expect(hpStatus(0, 50)).toBe('down')
  })
})

describe('applyHpChange', () => {
  it('clamps damage at 0, healing at max, and set to 0..max', () => {
    expect(applyHpChange(10, 50, { kind: 'damage', amount: 25 })).toBe(0)
    expect(applyHpChange(40, 50, { kind: 'heal', amount: 25 })).toBe(50)
    expect(applyHpChange(30, 50, { kind: 'set', amount: 75 })).toBe(50)
    expect(applyHpChange(30, 50, { kind: 'set', amount: 0 })).toBe(0)
  })

  it('rounds fractional amounts down to whole numbers', () => {
    expect(applyHpChange(20, 50, { kind: 'damage', amount: 4.9 })).toBe(16)
    expect(applyHpChange(20, 50, { kind: 'heal', amount: 3.7 })).toBe(23)
  })

  it('throws on a negative amount', () => {
    expect(() => applyHpChange(20, 50, { kind: 'damage', amount: -1 })).toThrow()
    expect(() => applyHpChange(20, 50, { kind: 'heal', amount: -5 })).toThrow()
    expect(() => applyHpChange(20, 50, { kind: 'set', amount: -2 })).toThrow()
  })
})

describe('currentHp', () => {
  it('treats missing stored HP as full and clamps over-max values', () => {
    expect(currentHp(undefined, 50)).toBe(50)
    expect(currentHp(null, 50)).toBe(50)
    expect(currentHp(65, 50)).toBe(50)
    expect(currentHp(30, 50)).toBe(30)
  })
})

describe('partyHpPercent', () => {
  it('averages over entries with a known max and skips unknown ones', () => {
    const percent = partyHpPercent([
      { current: 25, max: 50 },
      { current: undefined, max: 50 },
      { current: 10, max: null },
      { current: 50, max: 100 },
    ])
    // (25 + 50 + 50) / (50 + 50 + 100) = 125 / 200 = 62.5%
    expect(percent).toBe(62.5)
  })

  it('returns null when no entry has a known max', () => {
    expect(partyHpPercent([{ current: 10, max: null }, { current: undefined, max: null }])).toBeNull()
    expect(partyHpPercent([])).toBeNull()
  })
})
