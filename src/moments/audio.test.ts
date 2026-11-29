import { describe, expect, it } from 'vitest'
import { preloadSounds, soundUrl } from './audio'
import { THEME, type MomentTheme } from './theme'

describe('soundUrl', () => {
  const theme = { ...THEME, sounds: { synthOnly: null, withFile: '/sounds/cues/trap.mp3', empty: '' } } as MomentTheme

  it('returns null for keys set to null so the synth plays without a network request', () => {
    expect(soundUrl('synthOnly', theme)).toBeNull()
  })

  it('returns the path when an MP3 is configured', () => {
    expect(soundUrl('withFile', theme)).toBe('/sounds/cues/trap.mp3')
  })

  it('returns null for empty or unknown keys', () => {
    expect(soundUrl('empty', theme)).toBeNull()
    expect(soundUrl('missing', theme)).toBeNull()
  })
})

const publicSounds = import.meta.glob('/public/sounds/**/*.mp3')

describe('bundled sounds', () => {
  it('only lists MP3 paths for files that exist in public/, so nothing 404s', () => {
    for (const [key, url] of Object.entries(THEME.sounds)) {
      if (url === null) continue
      expect(Object.hasOwn(publicSounds, `/public${url}`), `${key}: ${url}`).toBe(true)
    }
  })

  it('preloadSounds resolves at once for keys that use the synth', async () => {
    const synthKeys = Object.keys(THEME.sounds).filter((key) => THEME.sounds[key] === null)
    const start = Date.now()
    await preloadSounds(synthKeys, 1500)
    expect(Date.now() - start).toBeLessThan(200)
  })
})
