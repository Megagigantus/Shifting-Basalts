import { useSyncExternalStore } from 'react'
import { Howl, Howler } from 'howler'
import soundCues from '../data/sound-cues.json'
import { getDeviceSettings, subscribeDeviceSettings } from './device'
import { isPhoneDevice, pickVariant } from './soundDesign'
import { THEME, type MomentTheme } from './theme'
import { playSynth, stopSynth, type SoundGroup, type SynthOptions } from './synth'

export type { SoundGroup }

const groupMap = new Map<string, SoundGroup>()
for (const [group, keys] of Object.entries(soundCues.groups) as [SoundGroup, string[]][]) {
  for (const key of keys) {
    groupMap.set(key, group)
  }
}
const duckKeys = new Set<string>(soundCues.duck.keys)

/** Return the mixer group for a sound key (`'cinematic'`, `'ui'`, or `'dungeon'` by default). */
export function soundGroup(key: string): SoundGroup {
  return groupMap.get(key) ?? 'dungeon'
}

interface HowlEntry {
  howl: Howl
  settled: boolean
  settledPromise: Promise<void>
}

const howlCache = new Map<string, HowlEntry>()
const lastVariant = new Map<string, number>()
const unlockListeners = new Set<() => void>()
let unlocked = false

function syncHowlerVolume(): void {
  const { soundOn, volume } = getDeviceSettings()
  try {
    Howler.volume(soundOn ? volume : 0)
  } catch {
    // Ignore environments without audio support.
  }
}

syncHowlerVolume()
subscribeDeviceSettings(syncHowlerVolume)

function markUnlocked(): void {
  if (unlocked) return
  unlocked = true
  for (const listener of unlockListeners) {
    listener()
  }
}

function subscribeAudioUnlocked(listener: () => void): () => void {
  unlockListeners.add(listener)
  return () => {
    unlockListeners.delete(listener)
  }
}

/** Look up a sound URL for a key in the moment theme's sound map. */
export function soundUrl(key: string, theme: MomentTheme = THEME): string | null {
  if (!Object.hasOwn(theme.sounds, key)) return null
  const url = theme.sounds[key]
  return typeof url === 'string' && url.length > 0 ? url : null
}

function getOrCreateHowl(key: string): HowlEntry | null {
  const existing = howlCache.get(key)
  if (existing) return existing

  const url = soundUrl(key)
  if (!url) return null

  try {
    let settled = false
    let resolveSettled!: () => void
    const settledPromise = new Promise<void>((resolve) => {
      resolveSettled = resolve
    })
    let entry: HowlEntry | undefined
    const markSettled = () => {
      if (settled) return
      settled = true
      if (entry) entry.settled = true
      resolveSettled()
    }

    const howl = new Howl({
      src: [url],
      preload: true,
      html5: false,
      onload: markSettled,
      onloaderror: markSettled,
      onunlock: markUnlocked,
    })

    const alreadyLoaded = settled || howl.state() === 'loaded'
    entry = {
      howl,
      settled: alreadyLoaded,
      settledPromise,
    }
    if (alreadyLoaded) {
      resolveSettled()
    }
    howlCache.set(key, entry)
    return entry
  } catch {
    return null
  }
}

/** Preload known sound keys, resolving when all load/error or when the timeout elapses. Never rejects. */
export function preloadSounds(
  keys: string[],
  timeoutMs: number = THEME.playback.preloadTimeoutMs,
): Promise<void> {
  const pending: Promise<void>[] = []
  for (const key of new Set(keys)) {
    const entry = getOrCreateHowl(key)
    if (!entry) continue
    if (entry.howl.state() === 'loaded') {
      entry.settled = true
      continue
    }
    if (!entry.settled) {
      pending.push(entry.settledPromise)
    }
  }

  if (pending.length === 0) {
    return Promise.resolve()
  }

  const waitMs = Math.max(0, timeoutMs)
  return new Promise<void>((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(finish, waitMs)
    Promise.all(pending).then(finish, finish)
  })
}

/**
 * Play a sound by theme key when sound and its category are enabled and audio
 * is unlocked. Plays the MP3 when it has loaded; otherwise (no file, failed to
 * load, or still loading) plays the synthesized version from synth.ts. Silent
 * on errors.
 */
export function playSound(key: string, opts: SynthOptions = {}): void {
  const settings = getDeviceSettings()
  if (!settings.soundOn || !isAudioUnlocked()) return

  const group = opts.group ?? soundGroup(key)
  if (group === 'ui' ? !settings.uiOn : !settings.dungeonOn) return

  const entry = getOrCreateHowl(key)
  try {
    Howler.volume(settings.volume)
    if (entry && entry.howl.state() === 'loaded') {
      const play = () => {
        const id = entry.howl.play()
        if (opts.volume != null) entry.howl.volume(opts.volume, id)
      }
      if (opts.delay) setTimeout(play, opts.delay * 1000)
      else play()
      return
    }
  } catch {
    // Fall through to the synth.
  }
  let variant = opts.variant
  if (variant === undefined) {
    variant = pickVariant(key, lastVariant.get(key))
    lastVariant.set(key, variant)
  }
  const phone = opts.phone ?? isPhoneDevice()
  playSynth(key, {
    ...opts,
    variant,
    phone,
    group,
    duck: opts.duck ?? duckKeys.has(key),
    duckDb: opts.duckDb ?? soundCues.duck.db,
  })
}

/** Unlock browser audio from a user gesture and play the room-open cue to test device output. */
export function playTestSound(): void {
  unlockAudio()
  playSound('roomOpen')
}

/** Unlock browser audio from a user gesture and notify subscribers. */
export function unlockAudio(): void {
  try {
    const ctx = Howler.ctx
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {})
    }
  } catch {
    // Ignore environments without Web Audio.
  }
  markUnlocked()
}

/** Whether browser audio has been unlocked (or the Web Audio context is already running). */
export function isAudioUnlocked(): boolean {
  if (unlocked) return true
  try {
    if (Howler.ctx?.state === 'running') {
      unlocked = true
      return true
    }
  } catch {
    // Ignore environments without Web Audio.
  }
  return false
}

/** React hook tracking whether browser audio is currently unlocked. */
export function useAudioUnlocked(): boolean {
  return useSyncExternalStore(subscribeAudioUnlocked, isAudioUnlocked, () => false)
}

/** Stop all currently playing sounds in one mixer group. */
export function stopSounds(group: SoundGroup): void {
  for (const [key, entry] of howlCache) {
    if (soundGroup(key) !== group) continue
    try {
      entry.howl.stop()
    } catch {
      // Ignore environments without audio support.
    }
  }
  stopSynth(group)
}

/** Stop every currently playing sound. */
export function stopAllSounds(): void {
  try {
    Howler.stop()
  } catch {
    // Ignore environments without audio support.
  }
  stopSynth()
}

/** Whether a sound key currently resolves to a loaded audio file, a loading file, or the synth fallback. */
export function soundSource(key: string): 'file' | 'synth' | 'loading' {
  const entry = howlCache.get(key)
  if (!entry) return 'synth'
  try {
    const state = entry.howl.state()
    if (state === 'loaded') return 'file'
    if (state === 'loading') return 'loading'
  } catch {
    // Ignore environments without audio support.
  }
  return 'synth'
}
