import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState, TableCue } from '../model/run'
import { THEME } from '../moments/theme'
import { newRunState } from './runFlow'
import { cueIdOf, DM_CUES, newCueToPlay, sendTableCue, STOP_CUE } from './tableCue'

const char = (id: string): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
})

const makeState = (tableCue?: RunState['run']['tableCue']): RunState => {
  const state = newRunState('r1', 'ABCD', [char('a')], [])
  return tableCue === undefined
    ? state
    : { ...state, run: { ...state.run, tableCue } }
}

describe('sendTableCue', () => {
  it('increments id from 0 and from an existing id while keeping other run fields', () => {
    const initial = makeState()
    const snapshot = structuredClone(initial)

    const first = sendTableCue(initial, 'shift')
    expect(first.run.tableCue).toEqual({ id: 1, key: 'shift' })
    expect(first.run).toEqual({ ...initial.run, tableCue: { id: 1, key: 'shift' } })
    expect(first.players).toEqual(initial.players)
    expect(initial).toEqual(snapshot)

    const second = sendTableCue(first, 'bossReveal')
    expect(second.run.tableCue).toEqual({ id: 2, key: 'bossReveal' })
    expect(second.run).toEqual({ ...first.run, tableCue: { id: 2, key: 'bossReveal' } })

    const fromNull = sendTableCue(makeState(null), 'trap')
    expect(fromNull.run.tableCue).toEqual({ id: 1, key: 'trap' })
  })

  it('accepts stop and throws on an unknown key', () => {
    const stopped = sendTableCue(makeState({ id: 4, key: 'vaultOpen' }), STOP_CUE)
    expect(stopped.run.tableCue).toEqual({ id: 5, key: 'stop' })

    expect(() => sendTableCue(makeState(), 'unknownCue')).toThrow('Unknown cue.')
    expect(() => sendTableCue(makeState(), '')).toThrow('Unknown cue.')
  })
})

describe('newCueToPlay', () => {
  it('plays the first cue of a run even when the TV saw no cue before', () => {
    expect(cueIdOf(undefined)).toBe(0)
    expect(newCueToPlay(cueIdOf(null), { id: 1, key: 'shift' })).toBe('shift')
  })

  it('never replays the cue a TV found when it opened, and plays each new one', () => {
    const cue1: TableCue = { id: 1, key: 'shift' }
    const cue2: TableCue = { id: 2, key: 'bossPhase2' }
    expect(newCueToPlay(cueIdOf(cue1), cue1)).toBeNull()
    expect(newCueToPlay(cueIdOf(cue1), cue2)).toBe('bossPhase2')
    expect(newCueToPlay(1, undefined)).toBeNull()
    expect(newCueToPlay(1, null)).toBeNull()
  })
})

describe('DM_CUES', () => {
  it('only lists sounds that exist, with a label each', () => {
    expect(DM_CUES.length).toBeGreaterThan(0)
    for (const cue of DM_CUES) {
      expect(Object.hasOwn(THEME.sounds, cue.key), cue.key).toBe(true)
      expect(cue.label.trim().length).toBeGreaterThan(0)
    }
  })
})
