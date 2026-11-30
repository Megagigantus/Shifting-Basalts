import { describe, expect, it } from 'vitest'
import { artUrl, phase2ArtId } from '../art'
import soundCuesData from '../data/sound-cues.json'
import { BOSSES } from '../rules/bosses'
import type { RoomView } from '../rules/rooms'
import { STOP_CUE } from '../rules/tableCue'
import { bossRevealFx } from './soundCues'
import { tableCueFx } from './useTableCue'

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
    ...overrides,
  }
}

describe('tableCueFx', () => {
  it('returns text-free effects for shift, trap, and conditionMet', () => {
    const room = makeRoomView({ condition: 7, tricks: ['pit'] })
    expect(tableCueFx('shift', room)).toEqual({ name: 'shift' })
    expect(tableCueFx('trap', room)).toEqual({ name: 'trap' })
    expect(tableCueFx('conditionMet', room)).toEqual({ name: 'conditionMet' })
  })

  it('returns vaultOpen with its configured label', () => {
    expect(tableCueFx('vaultOpen', null)).toEqual({
      name: 'vaultOpen',
      text: soundCuesData.labels.vaultOpen,
    })
  })

  it('builds bossReveal with the room boss and floor, falling back with no room', () => {
    const boss = BOSSES[0]!
    const room = makeRoomView({ floor: 2, room: 5, kind: 'boss', bossId: boss.id })
    expect(tableCueFx('bossReveal', room)).toEqual(bossRevealFx(boss.id, 2))
    expect(tableCueFx('bossReveal', room)?.text).toBe(boss.name)
    expect(tableCueFx('bossReveal', null)).toEqual({ name: 'bossReveal' })
    expect(tableCueFx('bossReveal', undefined)).toEqual({ name: 'bossReveal' })
    expect(tableCueFx('bossReveal', makeRoomView({ kind: 'boss', bossId: 'no-such-boss' }))).toEqual({
      name: 'bossReveal',
    })
  })

  it('builds bossPhase2 with the boss name and Bloodied subtitle, even when phase-2 art exists', () => {
    const boss = BOSSES[0]!
    const room = makeRoomView({ floor: boss.floor, room: 5, kind: 'boss', bossId: boss.id })
    expect(tableCueFx('bossPhase2', room)).toEqual({
      name: 'bossPhase2',
      text: boss.name,
      subtitle: soundCuesData.labels.bossPhase2Subtitle,
    })

    const withArt = BOSSES.find((b) => artUrl('bosses', phase2ArtId(b.id)) !== null)
    if (withArt) {
      const artRoom = makeRoomView({ floor: withArt.floor, room: 5, kind: 'boss', bossId: withArt.id })
      expect(tableCueFx('bossPhase2', artRoom)).toEqual({
        name: 'bossPhase2',
        text: withArt.name,
        subtitle: soundCuesData.labels.bossPhase2Subtitle,
      })
    }

    expect(tableCueFx('bossPhase2', null)).toEqual({
      name: 'bossPhase2',
      subtitle: soundCuesData.labels.bossPhase2Subtitle,
    })
    expect(tableCueFx('bossPhase2', makeRoomView({ kind: 'boss', bossId: 'no-such-boss' }))).toEqual({
      name: 'bossPhase2',
      subtitle: soundCuesData.labels.bossPhase2Subtitle,
    })
  })

  it('returns null for the stop cue and unknown keys', () => {
    const room = makeRoomView()
    expect(tableCueFx(STOP_CUE, room)).toBeNull()
    expect(tableCueFx('unknownCue', room)).toBeNull()
    expect(tableCueFx('', null)).toBeNull()
  })

  it('handles every cue listed in dmCues', () => {
    const room = makeRoomView({ floor: 1, room: 5, kind: 'boss', bossId: BOSSES[0]!.id })
    for (const cue of soundCuesData.dmCues) {
      expect(tableCueFx(cue.key, room), cue.key).not.toBeNull()
    }
  })
})
