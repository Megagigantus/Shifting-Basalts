import { describe, expect, it } from 'vitest'
import itemData from '../data/loot-items.json'
import relicData from '../data/relics.json'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import {
  fixNumber,
  fixTrackDevotions,
  fixUpgradeRank,
  grantLoot,
  grantOptions,
  removeLoot,
  setRelicState,
} from './dmFix'
import type { ItemKind } from './loot'
import { LAST_FLOOR } from './run'
import { devotionsForRank, MAX_RANK, STAT_TRACKS } from './statTracks'
import { UPGRADES } from './upgrades'

function makeCharacter(over: Partial<Character> = {}): Character {
  return {
    ...emptyProfile(),
    ...emptyDungeonLayer(),
    id: 'char-1',
    name: 'Test Strider',
    ...over,
  }
}

describe('fixNumber', () => {
  it('rounds whole numbers and clamps negatives to 0', () => {
    expect(fixNumber('bankedQuantumBasalts', -5)).toEqual({ bankedQuantumBasalts: 0 })
    expect(fixNumber('bankedDevotions', -0.4)).toEqual({ bankedDevotions: 0 })
    expect(fixNumber('lockoutDays', 2.6)).toEqual({ lockoutDays: 3 })
    expect(fixNumber('bankedQuantumBasalts', 42)).toEqual({ bankedQuantumBasalts: 42 })
  })

  it('clamps deepestFloor between 0 and LAST_FLOOR', () => {
    expect(fixNumber('deepestFloor', -2)).toEqual({ deepestFloor: 0 })
    expect(fixNumber('deepestFloor', 2.6)).toEqual({ deepestFloor: 3 })
    expect(fixNumber('deepestFloor', 9)).toEqual({ deepestFloor: LAST_FLOOR })
  })

  it('throws on non-finite input', () => {
    expect(() => fixNumber('bankedQuantumBasalts', Number.NaN)).toThrow('Enter a number.')
    expect(() => fixNumber('lockoutDays', Number.POSITIVE_INFINITY)).toThrow('Enter a number.')
    expect(() => fixNumber('deepestFloor', Number.NEGATIVE_INFINITY)).toThrow('Enter a number.')
  })
})

describe('fixTrackDevotions', () => {
  it('rounds and clamps invested Devotions, and removes key at 0', () => {
    const trackId = STAT_TRACKS[0].id
    const otherId = STAT_TRACKS[1].id
    const c = makeCharacter({ trackDevotions: { [trackId]: 10, [otherId]: 5 } })
    const before = structuredClone(c)
    const maxDevotions = devotionsForRank(MAX_RANK)

    expect(fixTrackDevotions(c, trackId, 2.6)).toEqual({
      trackDevotions: { [trackId]: 3, [otherId]: 5 },
    })
    expect(fixTrackDevotions(c, trackId, maxDevotions + 50)).toEqual({
      trackDevotions: { [trackId]: maxDevotions, [otherId]: 5 },
    })
    expect(fixTrackDevotions(c, trackId, 0)).toEqual({
      trackDevotions: { [otherId]: 5 },
    })
    expect(fixTrackDevotions(c, trackId, -4)).toEqual({
      trackDevotions: { [otherId]: 5 },
    })
    expect(c).toEqual(before)
  })

  it('throws on unknown track or non-finite value', () => {
    const c = makeCharacter()
    expect(() => fixTrackDevotions(c, 'nonexistent-track', 5)).toThrow('Unknown stat track.')
    expect(() => fixTrackDevotions(c, STAT_TRACKS[0].id, Number.NaN)).toThrow('Enter a number.')
  })
})

describe('fixUpgradeRank', () => {
  it('clamps to upgrade max ranks from data and removes key at 0', () => {
    const multi = UPGRADES.find((u) => u.costs.length > 1)!
    const other = UPGRADES.find((u) => u.id !== multi.id)!
    const c = makeCharacter({ upgrades: { [multi.id]: 1, [other.id]: 1 } })
    const before = structuredClone(c)

    expect(fixUpgradeRank(c, multi.id, 99)).toEqual({
      upgrades: { [multi.id]: multi.costs.length, [other.id]: 1 },
    })
    expect(fixUpgradeRank(c, multi.id, 1.6)).toEqual({
      upgrades: { [multi.id]: 2, [other.id]: 1 },
    })
    expect(fixUpgradeRank(c, multi.id, 0)).toEqual({
      upgrades: { [other.id]: 1 },
    })
    expect(fixUpgradeRank(c, multi.id, -3)).toEqual({
      upgrades: { [other.id]: 1 },
    })
    expect(c).toEqual(before)
  })

  it('throws on unknown upgrade or non-finite rank', () => {
    const c = makeCharacter()
    expect(() => fixUpgradeRank(c, 'no-such-upgrade', 1)).toThrow('Unknown upgrade.')
    expect(() => fixUpgradeRank(c, UPGRADES[0].id, Number.POSITIVE_INFINITY)).toThrow('Enter a number.')
  })
})

describe('grantOptions', () => {
  const kinds: ItemKind[] = ['trinket', 'consumable', 'gear', 'wondrous', 'trophy', 'relic']

  it('returns non-empty sorted lists from data for every kind', () => {
    for (const kind of kinds) {
      const options = grantOptions(kind)
      expect(options.length).toBeGreaterThan(0)
      const names = options.map((o) => o.name)
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
    }
  })

  it('sets rarity and needsRarity flags per kind using data names', () => {
    const trinkets = grantOptions('trinket')
    const firstTrinket = trinkets.find((o) => o.ref === '0')!
    expect(firstTrinket).toEqual({
      kind: 'trinket',
      ref: '0',
      name: `Trinket: ${itemData.trinkets[0].slice(0, 40)}`,
      rarity: null,
      needsRarity: false,
    })

    const consumables = grantOptions('consumable')
    expect(consumables.some((o) => o.ref === itemData.consumables[0].id && o.name === itemData.consumables[0].name)).toBe(true)
    expect(consumables.every((o) => o.rarity === null && o.needsRarity)).toBe(true)

    const gear = grantOptions('gear')
    expect(gear.some((o) => o.ref === itemData.gear[0].id && o.name === itemData.gear[0].name)).toBe(true)
    expect(gear.every((o) => o.rarity === null && o.needsRarity)).toBe(true)

    const wondrous = grantOptions('wondrous')
    const sampleRare = itemData.wondrous.rare[0]
    expect(wondrous.find((o) => o.ref === sampleRare.id)).toEqual({
      kind: 'wondrous',
      ref: sampleRare.id,
      name: sampleRare.name,
      rarity: 'rare',
      needsRarity: false,
    })

    const trophies = grantOptions('trophy')
    const sampleTrophy = itemData.trophies[0]
    expect(trophies.find((o) => o.ref === sampleTrophy.id)).toEqual({
      kind: 'trophy',
      ref: sampleTrophy.id,
      name: sampleTrophy.name,
      rarity: sampleTrophy.rarity,
      needsRarity: false,
    })

    const relics = grantOptions('relic')
    const sampleRelic = relicData.relics[0]
    expect(relics.find((o) => o.ref === sampleRelic.id)).toEqual({
      kind: 'relic',
      ref: sampleRelic.id,
      name: sampleRelic.name,
      rarity: null,
      needsRarity: false,
    })
  })
})

describe('grantLoot, removeLoot and setRelicState', () => {
  it('requires a rarity when granting gear or consumables', () => {
    const c = makeCharacter()
    expect(() => grantLoot(c, { kind: 'gear', ref: itemData.gear[0].id })).toThrow('Pick a rarity.')
    expect(() => grantLoot(c, { kind: 'consumable', ref: itemData.consumables[0].id }, { rarity: null })).toThrow(
      'Pick a rarity.',
    )
  })

  it('throws when granting an unknown item', () => {
    const c = makeCharacter()
    expect(() => grantLoot(c, { kind: 'wondrous', ref: 'not-a-real-item' })).toThrow('Unknown item.')
  })

  it('grants non-relic items without a relicState key and preserves immutability', () => {
    const c = makeCharacter()
    const before = structuredClone(c)
    const gearId = itemData.gear[0].id
    const fix = grantLoot(c, { kind: 'gear', ref: gearId }, { rarity: 'rare', uid: 'dm-gear-1' })

    expect(fix.loot).toEqual([
      {
        uid: 'dm-gear-1',
        kind: 'gear',
        ref: gearId,
        rarity: 'rare',
        floor: 0,
        room: 0,
        source: 'dm',
        runId: 'dm-fix',
      },
    ])
    expect('relicState' in fix.loot![0]).toBe(false)
    expect(c).toEqual(before)

    const generated = grantLoot(c, { kind: 'trinket', ref: '0' })
    expect(generated.loot![0].uid).toMatch(/^dm-/)
    expect(generated.loot![0].rarity).toBeNull()
    expect('relicState' in generated.loot![0]).toBe(false)
  })

  it('grants relics dormant by default, supports woken, and rejects duplicates', () => {
    const relicId = relicData.relics[0].id
    const secondRelicId = relicData.relics[1].id
    const c = makeCharacter()
    const before = structuredClone(c)

    const dormantFix = grantLoot(c, { kind: 'relic', ref: relicId }, { uid: 'rel-1' })
    expect(dormantFix.loot![0]).toEqual({
      uid: 'rel-1',
      kind: 'relic',
      ref: relicId,
      rarity: null,
      floor: 0,
      room: 0,
      source: 'dm',
      runId: 'dm-fix',
      relicState: 'dormant',
    })
    expect(c).toEqual(before)

    const withRelic = makeCharacter({ loot: dormantFix.loot })
    expect(() => grantLoot(withRelic, { kind: 'relic', ref: relicId })).toThrow('Already carries that relic.')

    const wokenFix = grantLoot(withRelic, { kind: 'relic', ref: secondRelicId }, { relicState: 'woken', uid: 'rel-2' })
    expect(wokenFix.loot![1].relicState).toBe('woken')
  })

  it('removes loot by uid and throws when missing', () => {
    const gearId = itemData.gear[0].id
    const c = makeCharacter({
      loot: [
        { uid: 'u1', kind: 'gear', ref: gearId, rarity: 'common', floor: 0, room: 0, source: 'dm', runId: 'dm-fix' },
        { uid: 'u2', kind: 'trinket', ref: '0', rarity: null, floor: 0, room: 0, source: 'dm', runId: 'dm-fix' },
      ],
    })
    const before = structuredClone(c)

    expect(removeLoot(c, 'u1')).toEqual({ loot: [c.loot![1]] })
    expect(() => removeLoot(c, 'missing')).toThrow('No such item.')
    expect(c).toEqual(before)
  })

  it('switches a relic between dormant and woken and throws for non-relics or missing uids', () => {
    const relicId = relicData.relics[0].id
    const c = makeCharacter({
      loot: [
        {
          uid: 'r1',
          kind: 'relic',
          ref: relicId,
          rarity: null,
          floor: 0,
          room: 0,
          source: 'dm',
          runId: 'dm-fix',
          relicState: 'dormant',
        },
        { uid: 't1', kind: 'trinket', ref: '0', rarity: null, floor: 0, room: 0, source: 'dm', runId: 'dm-fix' },
      ],
    })
    const before = structuredClone(c)

    const woken = setRelicState(c, 'r1', 'woken')
    expect(woken.loot![0].relicState).toBe('woken')
    expect(setRelicState(makeCharacter({ loot: woken.loot }), 'r1', 'dormant').loot![0].relicState).toBe('dormant')
    expect(() => setRelicState(c, 't1', 'woken')).toThrow('No such relic.')
    expect(() => setRelicState(c, 'missing', 'woken')).toThrow('No such relic.')
    expect(c).toEqual(before)
  })
})
