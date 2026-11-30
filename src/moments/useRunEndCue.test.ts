import { describe, expect, it } from 'vitest'
import soundCuesData from '../data/sound-cues.json'
import { LAST_FLOOR } from '../rules/run'
import { endCueFor, endFxFor } from './useRunEndCue'

describe('endCueFor', () => {
  it('returns partyWipe on active -> wiped', () => {
    expect(endCueFor('active', { status: 'wiped', lastBossFloor: 2 })).toBe('partyWipe')
  })

  it('returns extractSuccess on active -> extracted below the final floor', () => {
    expect(endCueFor('active', { status: 'extracted', lastBossFloor: 3 })).toBe('extractSuccess')
    expect(endCueFor('active', { status: 'extracted', lastBossFloor: 0 })).toBe('extractSuccess')
  })

  it('returns fullClear on active -> extracted after beating the floor 5 legendary boss', () => {
    expect(endCueFor('active', { status: 'extracted', lastBossFloor: LAST_FLOOR })).toBe('fullClear')
    expect(endCueFor('active', { status: 'extracted', lastBossFloor: 5 })).toBe('fullClear')
  })

  it('returns null when opening on an already-ended run (null -> extracted / wiped)', () => {
    expect(endCueFor(null, { status: 'extracted', lastBossFloor: 3 })).toBeNull()
    expect(endCueFor(null, { status: 'extracted', lastBossFloor: 5 })).toBeNull()
    expect(endCueFor(null, { status: 'wiped', lastBossFloor: 2 })).toBeNull()
  })

  it('returns null when status remains ended (extracted -> extracted / wiped -> wiped)', () => {
    expect(endCueFor('extracted', { status: 'extracted', lastBossFloor: 3 })).toBeNull()
    expect(endCueFor('extracted', { status: 'extracted', lastBossFloor: 5 })).toBeNull()
    expect(endCueFor('wiped', { status: 'wiped', lastBossFloor: 2 })).toBeNull()
  })

  it('returns null while the run stays active (active -> active or null -> active)', () => {
    expect(endCueFor('active', { status: 'active', lastBossFloor: 3 })).toBeNull()
    expect(endCueFor(null, { status: 'active', lastBossFloor: 0 })).toBeNull()
  })
})

describe('endFxFor', () => {
  it('returns extractSuccess fx with label from sound-cues.json', () => {
    expect(endFxFor('extractSuccess')).toEqual({
      name: 'extractSuccess',
      text: soundCuesData.labels.extractSuccess,
    })
  })

  it('returns fullClear fx with title and subtitle from sound-cues.json', () => {
    expect(endFxFor('fullClear')).toEqual({
      name: 'fullClear',
      text: soundCuesData.labels.fullClear,
      subtitle: soundCuesData.labels.fullClearSubtitle,
    })
  })

  it('returns partyWipe fx with label from sound-cues.json', () => {
    expect(endFxFor('partyWipe')).toEqual({
      name: 'partyWipe',
      text: soundCuesData.labels.partyWipe,
    })
  })
})
