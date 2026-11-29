import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character, type OwnedLoot } from '../model/character'
import { dormantRelicKeys, newlyWokenRelics, wokenRelicKeys } from './useRelicWakeCue'

const character = (id: string, loot: OwnedLoot[] = []): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
  loot,
})

const relic = (uid: string, relicState: OwnedLoot['relicState']): OwnedLoot => ({
  uid,
  kind: 'relic',
  ref: 'travert-tuning-gauntlet',
  rarity: 'rare',
  floor: 3,
  room: 2,
  source: 'vault',
  runId: 'run-1',
  relicState,
})

const trinket = (uid: string): OwnedLoot => ({
  uid,
  kind: 'trinket',
  ref: '0',
  rarity: 'common',
  floor: 1,
  room: 1,
  source: 'room',
  runId: 'run-1',
})

describe('wokenRelicKeys', () => {
  it('collects keys only for relics with relicState woken', () => {
    const chars = [
      character('c1', [relic('r1', 'dormant'), relic('r2', 'woken'), trinket('t1')]),
      character('c2', [relic('r3', 'woken')]),
    ]
    expect(wokenRelicKeys(chars)).toEqual(new Set(['c1:r2', 'c2:r3']))
  })
})

describe('newlyWokenRelics', () => {
  it('returns [] on first load even if relics are already woken', () => {
    const chars = [character('c1', [relic('r1', 'woken')])]
    expect(newlyWokenRelics(null, chars)).toEqual([])
  })

  it('returns [] when characters is null or undefined', () => {
    const prev = new Set(['c1:r1'])
    expect(newlyWokenRelics(prev, null)).toEqual([])
    expect(newlyWokenRelics(prev, undefined)).toEqual([])
  })

  it('returns the woken key when a relic changes from dormant to woken', () => {
    const before = [character('c1', [relic('r1', 'dormant')])]
    const after = [character('c1', [relic('r1', 'woken')])]
    const prev = dormantRelicKeys(before)

    expect(newlyWokenRelics(prev, after)).toEqual(['c1:r1'])
  })

  it('returns [] for relics that were already woken', () => {
    const chars = [character('c1', [relic('r1', 'woken'), relic('r2', 'dormant')])]
    const prev = dormantRelicKeys(chars)

    expect(newlyWokenRelics(prev, chars)).toEqual([])
  })

  it('returns all keys when multiple relics wake in one update', () => {
    const before = [
      character('c1', [relic('r1', 'dormant')]),
      character('c2', [relic('r2', 'dormant')]),
    ]
    const after = [
      character('c1', [relic('r1', 'woken')]),
      character('c2', [relic('r2', 'woken')]),
    ]
    expect(newlyWokenRelics(dormantRelicKeys(before), after)).toEqual(['c1:r1', 'c2:r2'])
  })
})

describe('vault relics', () => {
  it('returns [] when a relic arrives already Awoken at the end of a run', () => {
    const before = [character('c1', [])]
    const after = [character('c1', [relic('vault-1', 'woken')])]
    expect(newlyWokenRelics(dormantRelicKeys(before), after)).toEqual([])
  })

  it('dormantRelicKeys collects only Dormant relics', () => {
    const chars = [character('c1', [relic('r1', 'dormant'), relic('r2', 'woken'), trinket('t1')])]
    expect(dormantRelicKeys(chars)).toEqual(new Set(['c1:r1']))
  })
})
