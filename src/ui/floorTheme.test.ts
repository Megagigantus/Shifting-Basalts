import { describe, expect, it } from 'vitest'
import themes from '../data/floor-themes.json'
import type { RoomKind } from '../model/run'
import type { RoomView } from '../rules/rooms'
import { accentFor, sceneOf, washFor } from './floorTheme'

function roomView(kind: RoomKind): RoomView {
  return {
    floor: 1,
    room: 1,
    kind,
    shape: 'square',
    size: 'medium',
    elevation: 1,
    lighting: 'dim',
    exits: 2,
    terrain: [],
    flavor: [],
    trueExit: null,
    oddity: null,
    tricks: [],
    condition: null,
  }
}

describe('sceneOf', () => {
  it('prioritizes vaultOpen over awaitingChoice and roomView', () => {
    expect(
      sceneOf({
        vaultOpen: true,
        awaitingChoice: true,
        roomView: roomView('boss'),
      }),
    ).toBe('vault')
  })

  it('prioritizes awaitingChoice over roomView', () => {
    expect(
      sceneOf({
        vaultOpen: false,
        awaitingChoice: true,
        roomView: roomView('reprieve'),
      }),
    ).toBe('postBoss')
  })

  it('detects reprieve and boss rooms', () => {
    expect(sceneOf({ awaitingChoice: false, roomView: roomView('reprieve') })).toBe('reprieve')
    expect(sceneOf({ awaitingChoice: false, roomView: roomView('boss') })).toBe('boss')
  })

  it('returns null for combat, elite, or missing roomView', () => {
    expect(sceneOf({ awaitingChoice: false, roomView: roomView('combat') })).toBeNull()
    expect(sceneOf({ awaitingChoice: false, roomView: roomView('elite') })).toBeNull()
    expect(sceneOf({ awaitingChoice: false, roomView: null })).toBeNull()
    expect(sceneOf({ awaitingChoice: false })).toBeNull()
  })
})

describe('washFor', () => {
  it('gives every floor 1-5 a wash', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      const wash = washFor(floor, null)
      expect(wash).toBeTruthy()
      expect(wash).toBe(themes.floors[String(floor) as keyof typeof themes.floors].wash)
    }
  })

  it('prefers the scene wash over the floor wash', () => {
    expect(washFor(1, 'vault')).toBe(themes.scenes.vault.wash)
    expect(washFor(2, 'postBoss')).toBe(themes.scenes.postBoss.wash)
    expect(washFor(4, 'reprieve')).toBe(themes.scenes.reprieve.wash)
    expect(washFor(5, 'boss')).toBe(themes.scenes.boss.wash)
    expect(washFor(null, 'vault')).toBe(themes.scenes.vault.wash)
  })

  it('returns null for an unknown or missing floor without a scene', () => {
    expect(washFor(null, null)).toBeNull()
    expect(washFor(0, null)).toBeNull()
    expect(washFor(6, null)).toBeNull()
  })
})

describe('accentFor', () => {
  it('gives every floor 1-5 a non-empty accent', () => {
    for (const floor of [1, 2, 3, 4, 5]) {
      const accent = accentFor(floor, null)
      expect(typeof accent).toBe('string')
      expect(accent).toBeTruthy()
      expect(accent).toBe(themes.floors[String(floor) as keyof typeof themes.floors].accent)
    }
  })

  it('prefers the scene accent over the floor accent', () => {
    expect(accentFor(2, 'vault')).toBe(themes.scenes.vault.accent)
    expect(accentFor(1, 'postBoss')).toBe(themes.scenes.postBoss.accent)
    expect(accentFor(4, 'reprieve')).toBe(themes.scenes.reprieve.accent)
    expect(accentFor(5, 'boss')).toBe(themes.scenes.boss.accent)
    expect(accentFor(null, 'vault')).toBe(themes.scenes.vault.accent)
  })

  it('returns null for an unknown or missing floor without a scene', () => {
    expect(accentFor(null, null)).toBeNull()
    expect(accentFor(0, null)).toBeNull()
    expect(accentFor(9, null)).toBeNull()
  })
})
