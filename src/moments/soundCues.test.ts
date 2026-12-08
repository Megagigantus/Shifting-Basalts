import { describe, expect, it } from 'vitest'
import { artUrl, phase2ArtId } from '../art'
import soundCuesData from '../data/sound-cues.json'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import type { Slot } from '../rules/boons'
import { BOSSES, bossOf } from '../rules/bosses'
import { relicOf, type LootItem, type LootPick } from '../rules/loot'
import { conditionOf, type RoomView } from '../rules/rooms'
import { newRunState } from '../rules/runFlow'
import {
  bossPhase2Fx,
  checkSoundCues,
  cuePlaysOn,
  cuesFromChange,
  SOUND_CUES,
  type CueScreens,
} from './soundCues'
import { THEME } from './theme'

const character = (id: string, overrides: Partial<Character> = {}): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
  ...overrides,
})

function makeState(runId = 'run-1'): RunState {
  return newRunState(
    runId,
    'ABCD',
    [character('a', { name: 'Aria' }), character('b', { name: 'Bram' })],
    [],
  )
}

function makeRoomView(overrides: Partial<RoomView> = {}): RoomView {
  return {
    floor: 1,
    room: 1,
    kind: 'combat',
    shape: 'square',
    size: 'medium',
    elevation: 1,
    lighting: 'dim',
    exits: 2,
    terrain: [],
    flavor: [0],
    trueExit: null,
    oddity: null,
    tricks: [],
    condition: null,
    shifts: [],
    shiftStamp: null,
    sprung: [],
    ...overrides,
  }
}

function makeItem(uid: string, rarity: LootItem['rarity'] = null): LootItem {
  return {
    uid,
    kind: 'trinket',
    ref: '0',
    rarity,
    floor: 1,
    room: 1,
    source: 'room',
  }
}

function withLootShare(state: RunState, picks: LootPick[]): RunState {
  return {
    ...state,
    run: {
      ...state.run,
      lootShare: {
        keptPercent: 50,
        keptValue: 100,
        itemsValue: 50,
        creditsPayout: 50,
        picks,
      },
    },
  }
}

function withPlayerSlots(state: RunState, characterId: string, slots: Slot[]): RunState {
  return {
    ...state,
    players: state.players.map((p) => (p.characterId === characterId ? { ...p, slots } : p)),
  }
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value)
    for (const child of Object.values(value)) {
      deepFreeze(child)
    }
  }
  return value
}

describe('SOUND_CUES', () => {
  it('loads the cues map from sound-cues.json without _note', () => {
    expect(SOUND_CUES.roomOpen).toBe('table')
    expect(SOUND_CUES.lootCommon).toBe('tableAndOwn')
    expect(SOUND_CUES.lootLegendary).toBe('tableAndOwn')
    expect(SOUND_CUES.vaultOpen).toBe('table')
    expect(SOUND_CUES.relicClaimed).toBe('tableAndOwn')
    expect(SOUND_CUES.relicWake).toBe('own')
    expect(SOUND_CUES.spendBasalts).toBe('own')
    expect('_note' in SOUND_CUES).toBe(false)
  })
})

describe('cuesFromChange', () => {
  it('returns [] when prev is null or run id differs (3a)', () => {
    const next: RunState = {
      ...makeState('run-2'),
      run: { ...makeState('run-2').run, roomView: makeRoomView() },
    }
    expect(cuesFromChange(null, next)).toEqual([])

    const prevDifferent = makeState('run-1')
    expect(cuesFromChange(prevDifferent, next)).toEqual([])
  })

  it('emits roomOpen or bossReveal when a room opens, and skips shift and trap on that change (3b)', () => {
    const base = makeState()

    const openedFromNull: RunState = {
      ...base,
      run: {
        ...base.run,
        roomView: makeRoomView({
          floor: 1,
          room: 1,
          kind: 'combat',
          shifts: ['boss-1'],
          tricks: ['pit'],
          condition: 7,
        }),
      },
    }
    expect(cuesFromChange(base, openedFromNull)).toEqual([
      { key: 'roomOpen', characterId: null, fx: { name: 'roomOpen' } },
    ])

    const openedRoom2: RunState = {
      ...openedFromNull,
      run: {
        ...openedFromNull.run,
        roomView: makeRoomView({
          floor: 1,
          room: 2,
          kind: 'elite',
          shifts: ['boss-1', 'boss-2'],
          tricks: ['pit', 'darts'],
          condition: 12,
        }),
      },
    }
    expect(cuesFromChange(openedFromNull, openedRoom2)).toEqual([
      { key: 'roomOpen', characterId: null, fx: { name: 'roomOpen' } },
    ])

    const openedBossFloor2: RunState = {
      ...openedRoom2,
      run: {
        ...openedRoom2.run,
        roomView: makeRoomView({
          floor: 2,
          room: 2,
          kind: 'boss',
          shifts: ['boss-1', 'boss-2', 'boss-3'],
        }),
      },
    }
    expect(cuesFromChange(openedRoom2, openedBossFloor2)).toEqual([
      { key: 'bossReveal', characterId: null, fx: { name: 'bossReveal' } },
    ])

    const clearedRoomView: RunState = {
      ...openedBossFloor2,
      run: { ...openedBossFloor2.run, roomView: null },
    }
    expect(cuesFromChange(openedBossFloor2, clearedRoomView)).toEqual([])
  })

  it('emits shift in the same room only when roomView.shifts grows (3c)', () => {
    const prev: RunState = {
      ...makeState(),
      run: { ...makeState().run, roomView: makeRoomView({ shifts: undefined }) },
    }
    const afterFirstShift: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ shifts: ['boss-1'] }) },
    }
    expect(cuesFromChange(prev, afterFirstShift)).toEqual([
      { key: 'shift', characterId: null, fx: { name: 'shift' } },
    ])

    const unchanged: RunState = {
      ...afterFirstShift,
      run: { ...afterFirstShift.run, roomView: makeRoomView({ shifts: ['boss-1'] }) },
    }
    expect(cuesFromChange(afterFirstShift, unchanged)).toEqual([])

    const afterSecondShift: RunState = {
      ...afterFirstShift,
      run: { ...afterFirstShift.run, roomView: makeRoomView({ shifts: ['boss-1', 'boss-2'] }) },
    }
    expect(cuesFromChange(afterFirstShift, afterSecondShift)).toEqual([
      { key: 'shift', characterId: null, fx: { name: 'shift' } },
    ])
  })

  it('emits at most one trap in the same room for new tricks or revealed condition (3d)', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      run: { ...base.run, roomView: makeRoomView({ tricks: ['pit'], condition: null }) },
    }

    const withNewTrick: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({
          tricks: ['pit', 'darts'],
          sprung: [{ id: 'darts', count: 1 }],
          condition: null,
        }),
      },
    }
    expect(cuesFromChange(prev, withNewTrick)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'trap' } },
    ])

    const withConditionFromUndefined: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ tricks: ['pit'], condition: undefined as unknown as null }) },
    }
    const revealedZero: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ tricks: ['pit'], condition: 0 }) },
    }
    expect(cuesFromChange(withConditionFromUndefined, revealedZero)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'condition' } },
    ])

    const stillNumber: RunState = {
      ...revealedZero,
      run: { ...revealedZero.run, roomView: makeRoomView({ tricks: ['pit'], condition: 12 }) },
    }
    expect(cuesFromChange(revealedZero, stillNumber)).toEqual([])

    const multipleTrapsAtOnce: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({ tricks: ['pit', 'darts', 'blades'], condition: 15 }),
      },
    }
    expect(cuesFromChange(prev, multipleTrapsAtOnce)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'condition', text: conditionOf(15).condition } },
    ])
  })

  it('emits shared loot when loot.items.length increases, treating missing as 0 (3e)', () => {
    const prev = makeState()
    const nextOne: RunState = {
      ...prev,
      run: {
        ...prev.run,
        loot: { items: [makeItem('L1')], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    }
    expect(cuesFromChange(prev, nextOne)).toEqual([
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
    ])

    const nextSame: RunState = {
      ...nextOne,
      run: {
        ...nextOne.run,
        loot: { ...nextOne.run.loot!, credits: 25 },
      },
    }
    expect(cuesFromChange(nextOne, nextSame)).toEqual([])

    const nextMore: RunState = {
      ...nextOne,
      run: {
        ...nextOne.run,
        loot: {
          ...nextOne.run.loot!,
          items: [makeItem('L1'), makeItem('L2'), makeItem('L3')],
          nextUid: 4,
        },
      },
    }
    expect(cuesFromChange(nextOne, nextMore)).toEqual([
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
    ])
  })

  it('emits loot per character for new lootShare picks, once per character (3f)', () => {
    const prev = makeState()
    const next = withLootShare(prev, [
      { uid: 'L1', characterId: 'a' },
      { uid: 'L2', characterId: 'a' },
      { uid: 'L3', characterId: 'b' },
    ])
    expect(cuesFromChange(prev, next)).toEqual([
      { key: 'lootCommon', characterId: 'a', fx: { name: 'loot', rarity: 'common' } },
      { key: 'lootCommon', characterId: 'b', fx: { name: 'loot', rarity: 'common' } },
    ])

    const reassigned = withLootShare(next, [
      { uid: 'L1', characterId: 'a' },
      { uid: 'L2', characterId: 'b' },
      { uid: 'L3', characterId: 'b' },
    ])
    expect(cuesFromChange(next, reassigned)).toEqual([
      { key: 'lootCommon', characterId: 'b', fx: { name: 'loot', rarity: 'common' } },
    ])
  })

  it('emits fusionDone and evolutionDone for existing players only (3g)', () => {
    const base = makeState()
    const prev = withPlayerSlots(base, 'a', [
      { kind: 'boon', boonId: 'hardy', level: 3 },
      { kind: 'evolution', evolutionId: 'existing-evo' },
      null,
    ])

    const nextWithNewPlayer: RunState = {
      ...withPlayerSlots(
        withPlayerSlots(prev, 'a', [
          { kind: 'evolution', evolutionId: 'ball-of-yarn' },
          { kind: 'evolution', evolutionId: 'existing-evo', suppressed: true },
          { kind: 'combination', combinationId: 'super-normal' },
        ]),
        'b',
        [{ kind: 'boon', boonId: 'hardy', level: 2 }],
      ),
      players: [
        ...withPlayerSlots(prev, 'a', [
          { kind: 'evolution', evolutionId: 'ball-of-yarn' },
          { kind: 'evolution', evolutionId: 'existing-evo', suppressed: true },
          { kind: 'combination', combinationId: 'super-normal' },
        ]).players,
        {
          ...prev.players[0]!,
          characterId: 'c',
          name: 'Cael',
          slots: [
            { kind: 'evolution', evolutionId: 'new-joiner-evo' },
            { kind: 'combination', combinationId: 'new-joiner-combo' },
          ],
        },
      ],
    }

    expect(cuesFromChange(prev, nextWithNewPlayer)).toEqual([
      { key: 'evolutionDone', characterId: 'a', fx: { name: 'evolutionDone' } },
      { key: 'fusionDone', characterId: 'a', fx: { name: 'fusionDone' } },
    ])
  })

  it('deduplicates events with the same key and characterId while preserving distinct ones (3h)', () => {
    const prev = makeState()
    const withLootAndSlots: RunState = {
      ...withLootShare(
        withPlayerSlots(prev, 'a', [
          { kind: 'evolution', evolutionId: 'evo-1' },
          { kind: 'evolution', evolutionId: 'evo-2' },
          { kind: 'combination', combinationId: 'combo-1' },
          { kind: 'combination', combinationId: 'combo-2' },
        ]),
        [{ uid: 'L1', characterId: 'a' }],
      ),
      run: {
        ...withLootShare(prev, [{ uid: 'L1', characterId: 'a' }]).run,
        loot: { items: [makeItem('L1')], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    }

    expect(cuesFromChange(prev, withLootAndSlots)).toEqual([
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
      { key: 'lootCommon', characterId: 'a', fx: { name: 'loot', rarity: 'common' } },
      { key: 'evolutionDone', characterId: 'a', fx: { name: 'evolutionDone' } },
      { key: 'fusionDone', characterId: 'a', fx: { name: 'fusionDone' } },
    ])
  })

  it('never mutates its input snapshots (3i)', () => {
    const prev = deepFreeze({
      ...makeState(),
      run: { ...makeState().run, roomView: makeRoomView() },
    })
    const next = deepFreeze({
      ...withPlayerSlots(makeState(), 'a', [{ kind: 'evolution', evolutionId: 'ball-of-yarn' }]),
      run: {
        ...makeState().run,
        roomView: makeRoomView({ shifts: ['boss-1'], tricks: ['pit'], sprung: [{ id: 'pit', count: 1 }] }),
        loot: { items: [makeItem('L1')], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    })

    const cues = cuesFromChange(prev, next)
    expect(cues).toEqual([
      { key: 'shift', characterId: null, fx: { name: 'shift' } },
      { key: 'trap', characterId: null, fx: { name: 'trap' } },
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
      { key: 'evolutionDone', characterId: 'a', fx: { name: 'evolutionDone' } },
    ])
  })

  it('never reads state.dm', () => {
    const prev = makeState()
    const next: RunState = {
      ...withPlayerSlots(makeState(), 'a', [{ kind: 'combination', combinationId: 'super-normal' }]),
      run: {
        ...makeState().run,
        roomView: makeRoomView({ floor: 1, room: 1, kind: 'combat' }),
        loot: { items: [makeItem('L1')], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    }
    Object.defineProperty(prev, 'dm', {
      configurable: true,
      get() {
        throw new Error('prev.dm must not be read')
      },
    })
    Object.defineProperty(next, 'dm', {
      configurable: true,
      get() {
        throw new Error('next.dm must not be read')
      },
    })

    expect(cuesFromChange(prev, next)).toEqual([
      { key: 'roomOpen', characterId: null, fx: { name: 'roomOpen' } },
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
      { key: 'fusionDone', characterId: 'a', fx: { name: 'fusionDone' } },
    ])
  })

  it('emits the best rarity among newly added items and treats rarity null as common', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      run: {
        ...base.run,
        loot: { items: [makeItem('L0', 'legendary')], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    }
    const nextMixed: RunState = {
      ...prev,
      run: {
        ...prev.run,
        loot: {
          items: [makeItem('L0', 'legendary'), makeItem('L1', 'common'), makeItem('L2', 'rare')],
          credits: 0,
          nextUid: 4,
          log: [],
          searched: [],
        },
      },
    }
    expect(cuesFromChange(prev, nextMixed)).toEqual([
      { key: 'lootRare', characterId: null, fx: { name: 'loot', rarity: 'rare' } },
    ])

    const nextNullRarity: RunState = {
      ...base,
      run: {
        ...base.run,
        loot: { items: [makeItem('L3', null)], credits: 0, nextUid: 2, log: [], searched: [] },
      },
    }
    expect(cuesFromChange(base, nextNullRarity)).toEqual([
      { key: 'lootCommon', characterId: null, fx: { name: 'loot', rarity: 'common' } },
    ])
  })

  it('emits each lootShare pick using the picked item rarity and characterId', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      run: {
        ...base.run,
        loot: {
          items: [
            makeItem('L1', 'rare'),
            makeItem('L2', 'very-rare'),
            makeItem('L3', null),
          ],
          credits: 0,
          nextUid: 4,
          log: [],
          searched: [],
        },
      },
    }
    const next = withLootShare(prev, [
      { uid: 'L1', characterId: 'a' },
      { uid: 'L2', characterId: 'b' },
      { uid: 'L3', characterId: 'b' },
    ])
    expect(cuesFromChange(prev, next)).toEqual([
      { key: 'lootRare', characterId: 'a', fx: { name: 'loot', rarity: 'rare' } },
      { key: 'lootVeryRare', characterId: 'b', fx: { name: 'loot', rarity: 'very-rare' } },
      { key: 'lootCommon', characterId: 'b', fx: { name: 'loot', rarity: 'common' } },
    ])
  })

  it('emits vaultOpen once when vaultOpen becomes true, and nothing while staying true', () => {
    const prev: RunState = {
      ...makeState(),
      run: { ...makeState().run, vaultOpen: false },
    }
    const opened: RunState = {
      ...prev,
      run: { ...prev.run, vaultOpen: true },
    }
    expect(cuesFromChange(prev, opened)).toEqual([
      { key: 'vaultOpen', characterId: null, fx: { name: 'vaultOpen', text: soundCuesData.labels.vaultOpen } },
    ])

    const stayedOpen: RunState = {
      ...opened,
      run: { ...opened.run, vaultOpen: true },
    }
    expect(cuesFromChange(opened, stayedOpen)).toEqual([])
  })

  it('emits relicClaimed with the relic name when a player vaultRelic becomes set, and skips unknown relics', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      players: base.players.map((p) => ({ ...p, vaultRelic: null })),
    }
    const relicId = 'travert-tuning-gauntlet'
    const claimed: RunState = {
      ...prev,
      players: prev.players.map((p) => (p.characterId === 'a' ? { ...p, vaultRelic: relicId } : p)),
    }
    expect(cuesFromChange(prev, claimed)).toEqual([
      {
        key: 'relicClaimed',
        characterId: 'a',
        fx: { name: 'relicClaimed', text: relicOf(relicId).name },
      },
    ])

    expect(cuesFromChange(claimed, claimed)).toEqual([])

    const unknownRelic: RunState = {
      ...prev,
      players: prev.players.map((p) => (p.characterId === 'b' ? { ...p, vaultRelic: 'no-such-relic' } : p)),
    }
    expect(cuesFromChange(prev, unknownRelic)).toEqual([])
  })

  it('populates bossReveal fx with boss name, its data subtitle, and boss art', () => {
    const prev = makeState()
    const bossId = 'tessellated-warden'
    const boss = bossOf(bossId)
    const next: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({ floor: 1, room: 5, kind: 'boss', bossId }),
      },
    }
    expect(boss.subtitle).toBeTruthy()
    expect(cuesFromChange(prev, next)).toEqual([
      {
        key: 'bossReveal',
        characterId: null,
        fx: {
          name: 'bossReveal',
          text: boss.name,
          subtitle: boss.subtitle,
          image: artUrl('bosses', bossId),
        },
      },
    ])
  })

  it('falls back to a Floor N Guardian subtitle when a boss has none', () => {
    const prev = makeState()
    const bossId = 'tessellated-warden'
    const boss = bossOf(bossId) as { subtitle?: string }
    const saved = boss.subtitle
    // Every boss has a subtitle in the data now, so remove one for this test.
    delete boss.subtitle
    try {
      const next: RunState = {
        ...prev,
        run: { ...prev.run, roomView: makeRoomView({ floor: 1, room: 5, kind: 'boss', bossId }) },
      }
      expect(cuesFromChange(prev, next)[0].fx?.subtitle).toBe('Floor 1 Guardian')
    } finally {
      boss.subtitle = saved
    }
  })

  it('gives every boss in the data a non-empty subtitle', () => {
    for (const boss of BOSSES) expect(boss.subtitle, boss.id).toBeTruthy()
  })

  it('emits trap key with fx name condition and text on condition reveal, and fx name trap on new trick', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      run: { ...base.run, roomView: makeRoomView({ tricks: ['pit'], condition: null }) },
    }
    const conditionRevealed: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ tricks: ['pit'], condition: 7 }) },
    }
    expect(cuesFromChange(prev, conditionRevealed)).toEqual([
      {
        key: 'trap',
        characterId: null,
        fx: { name: 'condition', text: conditionOf(7).condition },
      },
    ])

    const trickAdded: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({
          tricks: ['pit', 'darts'],
          sprung: [{ id: 'darts', count: 1 }],
          condition: null,
        }),
      },
    }
    expect(cuesFromChange(prev, trickAdded)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'trap' } },
    ])
  })

  it('emits shift once for shiftStamp growth (even with shifts growth), and trap on sprung count growth only', () => {
    const base = makeState()
    const prev: RunState = {
      ...base,
      run: {
        ...base.run,
        roomView: makeRoomView({
          shifts: [],
          shiftStamp: undefined as unknown as null,
          sprung: undefined as unknown as [],
        }),
      },
    }

    // shiftStamp n increase emits one shift even when shifts also grows in the same update.
    const stampedAndRevealed: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({
          shifts: ['tessellated-warden'],
          shiftStamp: { n: 1, bossId: 'tessellated-warden', kind: 'sections', which: 'shift' },
        }),
      },
    }
    expect(cuesFromChange(prev, stampedAndRevealed)).toEqual([
      { key: 'shift', characterId: null, fx: { name: 'shift' } },
    ])

    // Repeat shift (same shifts list, shiftStamp.n increases to 2) emits one shift.
    const repeatStamp: RunState = {
      ...stampedAndRevealed,
      run: {
        ...stampedAndRevealed.run,
        roomView: makeRoomView({
          shifts: ['tessellated-warden'],
          shiftStamp: { n: 2, bossId: 'tessellated-warden', kind: 'sections', which: 'shift' },
        }),
      },
    }
    expect(cuesFromChange(stampedAndRevealed, repeatStamp)).toEqual([
      { key: 'shift', characterId: null, fx: { name: 'shift' } },
    ])

    // Show (new id in tricks, no sprung change) emits no trap.
    const shownOnly: RunState = {
      ...prev,
      run: {
        ...prev.run,
        roomView: makeRoomView({ tricks: ['snap-pillar'], sprung: [] }),
      },
    }
    expect(cuesFromChange(prev, shownOnly)).toEqual([])

    // Sprung count 0 -> 1 and 1 -> 2 each emit trap.
    const sprung1: RunState = {
      ...shownOnly,
      run: {
        ...shownOnly.run,
        roomView: makeRoomView({ tricks: ['snap-pillar'], sprung: [{ id: 'snap-pillar', count: 1 }] }),
      },
    }
    expect(cuesFromChange(shownOnly, sprung1)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'trap' } },
    ])

    const sprung2: RunState = {
      ...sprung1,
      run: {
        ...sprung1.run,
        roomView: makeRoomView({ tricks: ['snap-pillar'], sprung: [{ id: 'snap-pillar', count: 2 }] }),
      },
    }
    expect(cuesFromChange(sprung1, sprung2)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'trap' } },
    ])

    // Newly met condition wins over sprung count increase.
    const conditionAndSprung: RunState = {
      ...sprung2,
      run: {
        ...sprung2.run,
        roomView: makeRoomView({
          tricks: ['snap-pillar'],
          sprung: [{ id: 'snap-pillar', count: 3 }],
          condition: 7,
        }),
      },
    }
    expect(cuesFromChange(sprung2, conditionAndSprung)).toEqual([
      { key: 'trap', characterId: null, fx: { name: 'condition', text: conditionOf(7).condition } },
    ])
  })

  it('attaches fx to reprieve and ringAdvance', () => {
    const prev: RunState = {
      ...makeState(),
      run: { ...makeState().run, roomView: makeRoomView({ room: 1, ring: { round: 1, width: 1 } }) },
    }
    const nextReprieve: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ room: 2, kind: 'reprieve' }) },
    }
    expect(cuesFromChange(prev, nextReprieve)).toEqual([
      { key: 'reprieve', characterId: null, fx: { name: 'reprieve', text: soundCuesData.labels.reprieve } },
    ])

    const nextRing: RunState = {
      ...prev,
      run: { ...prev.run, roomView: makeRoomView({ room: 1, ring: { round: 2, width: 2 } }) },
    }
    expect(cuesFromChange(prev, nextRing)).toEqual([
      { key: 'ringAdvance', characterId: null, fx: { name: 'ringAdvance' } },
    ])
  })

  it('attaches bossDefeated fx with boss name from BOSSES and subtitle, falling back when no boss is found', () => {
    const boss = BOSSES[0]!
    const prevWithBoss: RunState = {
      ...makeState(),
      run: {
        ...makeState().run,
        lastBossFloor: 0,
        roomView: makeRoomView({ floor: 1, room: 5, kind: 'boss', bossId: boss.id }),
      },
    }
    const defeatedInRoom: RunState = {
      ...prevWithBoss,
      run: { ...prevWithBoss.run, lastBossFloor: 1 },
    }
    expect(cuesFromChange(prevWithBoss, defeatedInRoom)).toEqual([
      {
        key: 'bossDefeated',
        characterId: null,
        fx: {
          name: 'bossDefeated',
          text: boss.name,
          subtitle: soundCuesData.labels.bossDefeatedSubtitle,
        },
      },
    ])

    const defeatedRoomCleared: RunState = {
      ...prevWithBoss,
      run: { ...prevWithBoss.run, lastBossFloor: 1, roomView: null },
    }
    expect(cuesFromChange(prevWithBoss, defeatedRoomCleared)).toEqual([
      {
        key: 'bossDefeated',
        characterId: null,
        fx: {
          name: 'bossDefeated',
          text: boss.name,
          subtitle: soundCuesData.labels.bossDefeatedSubtitle,
        },
      },
    ])

    const prevNoBoss = makeState()
    const defeatedNoBoss: RunState = {
      ...prevNoBoss,
      run: { ...prevNoBoss.run, lastBossFloor: 1, roomView: null },
    }
    expect(cuesFromChange(prevNoBoss, defeatedNoBoss)).toEqual([
      {
        key: 'bossDefeated',
        characterId: null,
        fx: {
          name: 'bossDefeated',
          subtitle: soundCuesData.labels.bossDefeatedSubtitle,
        },
      },
    ])

    const prevUnknownBoss: RunState = {
      ...prevNoBoss,
      run: {
        ...prevNoBoss.run,
        roomView: makeRoomView({ floor: 1, room: 5, kind: 'boss', bossId: 'no-such-boss' }),
      },
    }
    const defeatedUnknownBoss: RunState = {
      ...prevUnknownBoss,
      run: { ...prevUnknownBoss.run, lastBossFloor: 1 },
    }
    expect(cuesFromChange(prevUnknownBoss, defeatedUnknownBoss)).toEqual([
      {
        key: 'bossDefeated',
        characterId: null,
        fx: {
          name: 'bossDefeated',
          subtitle: soundCuesData.labels.bossDefeatedSubtitle,
        },
      },
    ])
  })

  it('attaches playerDown, playerVanished, fortuneDie, fusionDone, and evolutionDone fx', () => {
    const base = makeState()
    const downState: RunState = {
      ...base,
      players: base.players.map((p, i) => (i === 0 ? { ...p, alive: false } : p)),
    }
    expect(cuesFromChange(base, downState)).toEqual([
      {
        key: 'playerDown',
        characterId: null,
        fx: {
          name: 'playerDown',
          text: soundCuesData.labels.playerDown.replace('{name}', base.players[0]!.name),
        },
      },
    ])

    const vanishedState: RunState = {
      ...base,
      players: base.players.map((p, i) => (i === 1 ? { ...p, vanished: 'nextRoom' } : p)),
    }
    expect(cuesFromChange(base, vanishedState)).toEqual([
      {
        key: 'playerVanished',
        characterId: null,
        fx: {
          name: 'playerVanished',
          text: soundCuesData.labels.playerVanished.replace('{name}', base.players[1]!.name),
        },
      },
    ])

    const withDice: RunState = {
      ...base,
      players: base.players.map((p) => ({ ...p, fortuneDice: 2 })),
    }
    const spentDice: RunState = {
      ...withDice,
      players: withDice.players.map((p, i) => (i === 0 ? { ...p, fortuneDice: 1 } : p)),
    }
    expect(cuesFromChange(withDice, spentDice)).toEqual([
      { key: 'fortuneDie', characterId: 'a', fx: { name: 'fortuneDie' } },
    ])

    const withSlots = withPlayerSlots(base, 'a', [
      { kind: 'combination', combinationId: 'super-normal' },
      { kind: 'evolution', evolutionId: 'ball-of-yarn' },
    ])
    const slotCues = cuesFromChange(base, withSlots)
    expect(slotCues).toEqual([
      { key: 'fusionDone', characterId: 'a', fx: { name: 'fusionDone' } },
      { key: 'evolutionDone', characterId: 'a', fx: { name: 'evolutionDone' } },
    ])
    expect(slotCues[0]!.fx?.text).toBeUndefined()
    expect(slotCues[1]!.fx?.text).toBeUndefined()
  })
})

describe('cuePlaysOn', () => {
  it('returns false for unknown keys', () => {
    expect(cuePlaysOn({ key: 'doesNotExist', characterId: null }, { kind: 'table' })).toBe(false)
    expect(cuePlaysOn({ key: 'toString', characterId: 'a' }, { kind: 'player', characterIds: ['a'] })).toBe(false)
  })

  it('always returns false for the dm viewer', () => {
    expect(cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'dm' })).toBe(false)
    expect(cuePlaysOn({ key: 'lootCommon', characterId: 'a' }, { kind: 'dm' })).toBe(false)
    expect(cuePlaysOn({ key: 'spendBasalts', characterId: 'a' }, { kind: 'dm' })).toBe(false)
  })

  it('plays table and tableAndOwn cues on the table viewer, and skips own cues', () => {
    expect(cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'table' })).toBe(true)
    expect(cuePlaysOn({ key: 'lootCommon', characterId: null }, { kind: 'table' })).toBe(true)
    expect(cuePlaysOn({ key: 'lootCommon', characterId: 'a' }, { kind: 'table' })).toBe(true)
    expect(cuePlaysOn({ key: 'vaultOpen', characterId: null }, { kind: 'table' })).toBe(true)
    expect(cuePlaysOn({ key: 'relicClaimed', characterId: 'a' }, { kind: 'table' })).toBe(true)
    expect(cuePlaysOn({ key: 'spendBasalts', characterId: 'a' }, { kind: 'table' })).toBe(false)
  })

  it('plays tableAndOwn cues on a player viewer only when characterId matches viewer.characterIds', () => {
    expect(
      cuePlaysOn({ key: 'fusionDone', characterId: 'a' }, { kind: 'player', characterIds: ['a', 'b'] }),
    ).toBe(true)
    expect(
      cuePlaysOn({ key: 'fusionDone', characterId: 'c' }, { kind: 'player', characterIds: ['a', 'b'] }),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'lootCommon', characterId: null }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'relicClaimed', characterId: 'a' }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(true)
    expect(
      cuePlaysOn({ key: 'vaultOpen', characterId: null }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'roomOpen', characterId: 'a' }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
  })

  it('returns false for own cues on every viewer', () => {
    const custom: Record<string, CueScreens> = { tapOnly: 'own' }
    expect(cuePlaysOn({ key: 'tapOnly', characterId: null }, { kind: 'dm' }, custom)).toBe(false)
    expect(cuePlaysOn({ key: 'tapOnly', characterId: null }, { kind: 'table' }, custom)).toBe(false)
    expect(
      cuePlaysOn({ key: 'tapOnly', characterId: 'a' }, { kind: 'player', characterIds: ['a'] }, custom),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'spendDevotions', characterId: 'a' }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
  })

  it('plays table and tableAndOwn cues on every player when noTv is true, while keeping own cues and dm silent', () => {
    expect(
      cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'player', characterIds: ['a'] }, SOUND_CUES, true),
    ).toBe(true)
    expect(
      cuePlaysOn({ key: 'lootCommon', characterId: 'a' }, { kind: 'player', characterIds: ['b'] }, SOUND_CUES, true),
    ).toBe(true)
    expect(
      cuePlaysOn({ key: 'spendBasalts', characterId: 'a' }, { kind: 'player', characterIds: ['a'] }, SOUND_CUES, true),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'doesNotExist', characterId: null }, { kind: 'player', characterIds: ['a'] }, SOUND_CUES, true),
    ).toBe(false)
    expect(cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'dm' }, SOUND_CUES, true)).toBe(false)
    expect(
      cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'player', characterIds: ['a'] }, SOUND_CUES, false),
    ).toBe(false)
    expect(
      cuePlaysOn({ key: 'roomOpen', characterId: null }, { kind: 'player', characterIds: ['a'] }),
    ).toBe(false)
  })
})

describe('checkSoundCues', () => {
  it('returns [] for the bundled SOUND_CUES and THEME.sounds', () => {
    expect(checkSoundCues(SOUND_CUES, THEME.sounds)).toEqual([])
    expect(checkSoundCues(soundCuesData.cues, THEME.sounds)).toEqual([])
  })

  it('reports missing sound keys and invalid screens values', () => {
    const problems = checkSoundCues(
      {
        goodCue: 'table',
        missingSound: 'tableAndOwn',
        badScreens: 'dmOnly',
        bothBad: 'invalid',
      },
      {
        goodCue: '/sounds/good.mp3',
        badScreens: '/sounds/bad.mp3',
      },
    )
    expect(problems).toHaveLength(4)
    expect(problems.some((p) => p.includes('missingSound'))).toBe(true)
    expect(problems.some((p) => p.includes('badScreens'))).toBe(true)
    expect(problems.filter((p) => p.includes('bothBad'))).toHaveLength(2)
  })
})

describe('boss phase 2 cue', () => {
  const bossView = (bloodied: boolean) => makeRoomView({ kind: 'boss', bossId: 'gatewright', bossBloodied: bloodied })
  const withView = (view: RoomView): RunState => ({ ...makeState(), run: { ...makeState().run, roomView: view } })

  it('plays once when the boss turns Bloodied in the same room', () => {
    const before = withView(bossView(false))
    const after = withView(bossView(true))
    expect(cuesFromChange(before, after).map((c) => c.key)).toEqual(['bossPhase2'])
    expect(cuesFromChange(after, withView(bossView(true))).map((c) => c.key)).toEqual([])
  })

  it('stays quiet when the boss stops being Bloodied, and routes to the table', () => {
    expect(cuesFromChange(withView(bossView(true)), withView(bossView(false)))).toEqual([])
    expect(SOUND_CUES.bossPhase2).toBe('table')
  })

  it('attaches bossPhase2Fx to the bossPhase2 event when the boss has no phase-2 art, and omits fx when it does', () => {
    const withArt = BOSSES.find((b) => artUrl('bosses', phase2ArtId(b.id)) !== null)
    const withoutArt = BOSSES.find((b) => artUrl('bosses', phase2ArtId(b.id)) === null)
    if (withArt) {
      const before = withView(makeRoomView({ kind: 'boss', bossId: withArt.id, bossBloodied: false }))
      const after = withView(makeRoomView({ kind: 'boss', bossId: withArt.id, bossBloodied: true }))
      expect(cuesFromChange(before, after)).toEqual([{ key: 'bossPhase2', characterId: null }])
    }
    expect(withoutArt).toBeDefined()
    if (withoutArt) {
      const before = withView(makeRoomView({ kind: 'boss', bossId: withoutArt.id, bossBloodied: false }))
      const after = withView(makeRoomView({ kind: 'boss', bossId: withoutArt.id, bossBloodied: true }))
      expect(cuesFromChange(before, after)).toEqual([
        {
          key: 'bossPhase2',
          characterId: null,
          fx: {
            name: 'bossPhase2',
            text: withoutArt.name,
            subtitle: soundCuesData.labels.bossPhase2Subtitle,
          },
        },
      ])
    }
  })
})

describe('bossPhase2Fx', () => {
  it('returns undefined when the boss has phase-2 art, and a bloodied effect with the boss name otherwise', () => {
    const withArt = BOSSES.find((b) => artUrl('bosses', phase2ArtId(b.id)) !== null)
    const withoutArt = BOSSES.find((b) => artUrl('bosses', phase2ArtId(b.id)) === null)
    if (withArt) {
      expect(bossPhase2Fx(withArt.id)).toBeUndefined()
    }
    expect(withoutArt).toBeDefined()
    if (withoutArt) {
      expect(bossPhase2Fx(withoutArt.id)).toEqual({
        name: 'bossPhase2',
        text: withoutArt.name,
        subtitle: soundCuesData.labels.bossPhase2Subtitle,
      })
    }
    expect(bossPhase2Fx(null)).toEqual({
      name: 'bossPhase2',
      subtitle: soundCuesData.labels.bossPhase2Subtitle,
    })
    expect(bossPhase2Fx('no-such-boss')).toEqual({
      name: 'bossPhase2',
      subtitle: soundCuesData.labels.bossPhase2Subtitle,
    })
  })
})

describe('Phase 5 dungeon and party cues', () => {
  const keys = (prev: RunState, next: RunState) => cuesFromChange(prev, next).map((c) => c.key)
  const withView = (s: RunState, view: RoomView): RunState => ({ ...s, run: { ...s.run, roomView: view } })
  const withPlayers = (s: RunState, change: (p: RunState['players'][number], i: number) => RunState['players'][number]): RunState => ({
    ...s,
    players: s.players.map(change),
  })

  it('a Reprieve room plays the Reprieve chime instead of the room sound', () => {
    const base = withView(makeState(), makeRoomView({ room: 1 }))
    expect(keys(base, withView(base, makeRoomView({ room: 2, kind: 'reprieve' })))).toEqual(['reprieve'])
    expect(keys(base, withView(base, makeRoomView({ room: 2 })))).toEqual(['roomOpen'])
  })

  it('the Closing Ring growing plays once, and not when it is pulled back', () => {
    const base = withView(makeState(), makeRoomView({ ring: { round: 2, width: 1 } }))
    const grown = withView(base, makeRoomView({ ring: { round: 3, width: 2 } }))
    expect(keys(base, grown)).toEqual(['ringAdvance'])
    expect(keys(grown, base)).toEqual([])
  })

  it('a boss beaten plays boss defeated', () => {
    const base = makeState()
    expect(keys(base, { ...base, run: { ...base.run, lastBossFloor: 1 } })).toEqual(['bossDefeated'])
  })

  it('a player going down plays the toll, but the last one standing falling plays nothing here (the wipe listener does)', () => {
    const base = makeState()
    const oneDown = withPlayers(base, (p, i) => (i === 0 ? { ...p, alive: false } : p))
    expect(keys(base, oneDown)).toEqual(['playerDown'])
    expect(keys(oneDown, withPlayers(oneDown, (p) => ({ ...p, alive: false })))).toEqual([])
  })

  it('a player vanishing plays the shimmer', () => {
    const base = makeState()
    expect(keys(base, withPlayers(base, (p, i) => (i === 1 ? { ...p, vanished: 'nextRoom' } : p)))).toEqual(['playerVanished'])
  })

  it('a Fortune Die spent plays for that player (Table and their own phone)', () => {
    const base = withPlayers(makeState(), (p) => ({ ...p, fortuneDice: 2 }))
    const spent = withPlayers(base, (p, i) => (i === 0 ? { ...p, fortuneDice: 1 } : p))
    expect(cuesFromChange(base, spent)).toEqual([
      { key: 'fortuneDie', characterId: base.players[0].characterId, fx: { name: 'fortuneDie' } },
    ])
    expect(SOUND_CUES.fortuneDie).toBe('tableAndOwn')
  })

  it('every new cue has a theme sound entry and a synth recipe', () => {
    for (const key of ['bossDefeated', 'playerDown', 'playerVanished', 'partyWipe', 'extractSuccess', 'fullClear', 'reprieve', 'ringAdvance', 'fortuneDie']) {
      expect(Object.hasOwn(THEME.sounds, key), key).toBe(true)
      expect(Object.hasOwn(SOUND_CUES, key), key).toBe(true)
    }
  })
})
