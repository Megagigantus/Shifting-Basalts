import { afterEach, describe, expect, it } from 'vitest'
import soundCues from '../../data/sound-cues.json'
import { SOUND_DESIGN, variantCount } from '../soundDesign'
import { SYNTH_KEYS } from '../synth'
import { boardRows, flavorsFromData } from './boardModel'

describe('boardRows', () => {
  const addedVariants: string[] = []

  afterEach(() => {
    for (const key of addedVariants.splice(0)) {
      delete SOUND_DESIGN.variants[key]
    }
  })

  it('groups dungeon keys and multi-variant keys into Dungeon and map, and flipNew into Moments and reveals', () => {
    addedVariants.push('multiCustomCue', 'singleCustomCue')
    SOUND_DESIGN.variants.multiCustomCue = 3
    SOUND_DESIGN.variants.singleCustomCue = 1

    const rows = boardRows(
      ['flipNew', 'shift', 'multiCustomCue', 'singleCustomCue', 'roomOpen', 'trap', 'ringAdvance'],
      soundCues.cues,
      {},
    )

    const byKey = new Map(rows.map((r) => [r.key, r]))
    expect(byKey.get('shift')?.group).toBe('Dungeon and map')
    expect(byKey.get('trap')?.group).toBe('Dungeon and map')
    expect(byKey.get('roomOpen')?.group).toBe('Dungeon and map')
    expect(byKey.get('ringAdvance')?.group).toBe('Dungeon and map')
    expect(byKey.get('multiCustomCue')?.group).toBe('Dungeon and map')
    expect(byKey.get('singleCustomCue')?.group).toBe('Moments and reveals')
    expect(byKey.get('flipNew')?.group).toBe('Moments and reveals')
  })

  it('uses routing from cues and falls back to moment when missing', () => {
    const rows = boardRows(['shift', 'lootCommon', 'relicWake', 'flipNew'], soundCues.cues, {})

    const byKey = new Map(rows.map((r) => [r.key, r]))
    expect(byKey.get('shift')?.routing).toBe('table')
    expect(byKey.get('lootCommon')?.routing).toBe('tableAndOwn')
    expect(byKey.get('relicWake')?.routing).toBe('own')
    expect(byKey.get('flipNew')?.routing).toBe('moment')
  })

  it('reads variant counts from sound-design data', () => {
    const rows = boardRows(['shift', 'columnRise', 'trap', 'flipNew'], soundCues.cues, {})

    const byKey = new Map(rows.map((r) => [r.key, r]))
    expect(byKey.get('shift')?.variants).toBe(variantCount('shift'))
    expect(byKey.get('columnRise')?.variants).toBe(variantCount('columnRise'))
    expect(byKey.get('trap')?.variants).toBe(variantCount('trap'))
    expect(byKey.get('flipNew')?.variants).toBe(1)
  })

  it('passes flavors through per key and defaults missing keys to an empty list', () => {
    const rows = boardRows(
      ['shift', 'trap'],
      soundCues.cues,
      { shift: ['sections', 'push', 'mirror'] },
    )

    const byKey = new Map(rows.map((r) => [r.key, r]))
    expect(byKey.get('shift')?.flavors).toEqual(['sections', 'push', 'mirror'])
    expect(byKey.get('trap')?.flavors).toEqual([])
  })

  it('places Dungeon and map before Moments and reveals and preserves key order within each group', () => {
    const rows = boardRows(
      ['deal', 'trap', 'flipNew', 'shift', 'columnRise', 'lootCommon', 'bossDefeated'],
      soundCues.cues,
      {},
    )

    expect(rows.map((r) => r.key)).toEqual([
      'trap',
      'shift',
      'columnRise',
      'bossDefeated',
      'deal',
      'flipNew',
      'lootCommon',
    ])
    expect(rows.slice(0, 4).every((r) => r.group === 'Dungeon and map')).toBe(true)
    expect(rows.slice(4).every((r) => r.group === 'Moments and reveals')).toBe(true)
  })

  it('covers every SYNTH_KEYS entry once when built from app data', () => {
    const flavors = flavorsFromData(SOUND_DESIGN as unknown as Record<string, unknown>)
    const rows = boardRows(SYNTH_KEYS, soundCues.cues, flavors)

    expect(rows).toHaveLength(SYNTH_KEYS.length)
    expect(new Set(rows.map((r) => r.key))).toEqual(new Set(SYNTH_KEYS))
    expect(flavors.shift).not.toContain('default')
    expect(flavors.shift).not.toContain('_note')
    expect(flavors.shift).toContain('sections')
  })
})

describe('flavorsFromData', () => {
  it('extracts any <key>Flavors map without default or _-prefixed doc fields', () => {
    const extracted = flavorsFromData({
      rooms: { small: {} },
      shiftFlavors: {
        _note: 'doc',
        default: { sweep: 'lr' },
        sections: { sweep: 'out' },
        mirror: { sweep: 'out' },
      },
      trapFlavors: {
        default: {},
        fire: {},
      },
      Flavors: { ignored: {} },
    })

    expect(extracted).toEqual({
      shift: ['sections', 'mirror'],
      trap: ['fire'],
    })
  })
})
