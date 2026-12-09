import { useSyncExternalStore } from 'react'
import { Howl, Howler } from 'howler'
import soundCues from '../data/sound-cues.json'
import soundDesignData from '../data/sound-design.json'
import { getDeviceSettings, subscribeDeviceSettings } from './device'
import {
  createSoundBank,
  type BankConfig,
  type BankContext,
  type BankStats,
  type SoundBank,
} from './soundBank'
import { isPhoneDevice, pickVariant } from './soundDesign'
import { THEME, type MomentTheme } from './theme'
import { playSynth, playSynthStems, renderSynthStems, stopSynth, type SoundGroup, type SynthOptions } from './synth'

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

const bankConfig = soundDesignData.bank as BankConfig
let soundBank: SoundBank<AudioBuffer> | null = null
let bankStarted = false
let bankDelayDone = false
let lastBankBossId: string | null | undefined = undefined

function getSoundBank(): SoundBank<AudioBuffer> | null {
  if (soundBank) return soundBank
  if (bankConfig.enabled === false) return null
  if (typeof OfflineAudioContext !== 'function') return null
  let ctx: AudioContext | null = null
  try {
    ctx = Howler.ctx ?? null
  } catch {
    return null
  }
  if (!ctx) return null

  const maxMB = isPhoneDevice() ? (bankConfig.maxMBPhone ?? 0) : (bankConfig.maxMB ?? 0)
  soundBank = createSoundBank<AudioBuffer>({
    render: (job) => {
      const sampleRate = Howler.ctx?.sampleRate ?? ctx.sampleRate
      return renderSynthStems(job.key, { variant: job.variant, flavor: job.flavor }, sampleRate)
    },
    budgetBytes: maxMB * 1024 * 1024,
    schedule: scheduleBankJob,
  })
  return soundBank
}

// While anything holds the bank (the 3D map building a room), new bank jobs wait instead of
// starting, so they cannot take main-thread time from the room's first frame.
let bankHolds = 0
let heldBankJobs: (() => void)[] = []

function scheduleBankJob(fn: () => void): void {
  if (bankHolds > 0) {
    heldBankJobs.push(fn)
    return
  }
  setTimeout(fn, 0)
}

/**
 * Pause (`true`) or resume (`false`) starting new background bank jobs. Holds are counted, so each
 * `true` needs one matching `false`; extra releases are ignored. A job already rendering is not
 * interrupted. Jobs that waited resume once the last hold is released.
 */
export function holdSoundBank(on: boolean): void {
  if (on) {
    bankHolds += 1
    return
  }
  if (bankHolds === 0) return
  bankHolds -= 1
  if (bankHolds === 0 && heldBankJobs.length > 0) {
    const jobs = heldBankJobs
    heldBankJobs = []
    for (const job of jobs) setTimeout(job, 0)
  }
}

function runWhenIdle(fn: () => void): void {
  try {
    if (typeof globalThis.requestIdleCallback === 'function') {
      globalThis.requestIdleCallback(() => fn())
      return
    }
  } catch {
    // Fall back to setTimeout.
  }
  setTimeout(fn, 0)
}

/**
 * Start the background sound bank after `startDelayMs` and browser idle on the
 * first call, then re-prepare immediately whenever `context.bossId` changes.
 * Safe to call before audio is unlocked; never throws.
 */
export function startSoundBank(context: BankContext = {}): void {
  try {
    if (bankConfig.enabled === false) return
    const bossId = context?.bossId ?? null
    if (!bankStarted) {
      bankStarted = true
      lastBankBossId = bossId
      const delayMs =
        typeof bankConfig.startDelayMs === 'number' && Number.isFinite(bankConfig.startDelayMs)
          ? Math.max(0, bankConfig.startDelayMs)
          : 0
      setTimeout(() => {
        runWhenIdle(() => {
          bankDelayDone = true
          try {
            getSoundBank()?.prepare({ bossId: lastBankBossId ?? null })
          } catch {
            // Never throw from background bank startup.
          }
        })
      }, delayMs)
      return
    }
    if (bossId === lastBankBossId) return
    lastBankBossId = bossId
    if (!bankDelayDone) return
    getSoundBank()?.prepare({ bossId })
  } catch {
    // Never throw from background bank startup.
  }
}

/** Current background sound bank metrics, or null when the bank has not been created. */
export function soundBankStats(): BankStats | null {
  try {
    return soundBank?.stats() ?? null
  } catch {
    return null
  }
}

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
  if (bankDelayDone && !soundBank) {
    try {
      getSoundBank()?.prepare({ bossId: lastBankBossId ?? null })
    } catch {
      // Never throw on unlock.
    }
  }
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
  const synthOpts: SynthOptions = {
    ...opts,
    variant,
    phone,
    group,
    duck: opts.duck ?? duckKeys.has(key),
    duckDb: opts.duckDb ?? soundCues.duck.db,
  }
  const stemBuffer = getSoundBank()?.get(key, variant, opts.flavor) ?? null
  if (stemBuffer && playSynthStems(stemBuffer, key, synthOpts)) {
    return
  }
  playSynth(key, synthOpts)
}

/** Unlock browser audio from a user gesture and play the room-open cue to test device output. */
export function playTestSound(): void {
  unlockAudio()
  playSound('roomOpen')
}

/**
 * iPhones mute Web Audio (every synth cue) when the ring/silent switch is on,
 * while video still plays. Safari's audio session "playback" type makes Web
 * Audio behave like media, so cues play like the reveal videos do.
 */
function preferMediaPlayback(): void {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session && session.type !== 'playback') session.type = 'playback'
  } catch {
    // Not Safari, or the setting is unavailable.
  }
}
preferMediaPlayback()

/**
 * Howler puts the audio context to sleep after 30 s of silence and only wakes
 * it for its own MP3s. Synth cues that arrive from another device (no touch on
 * this one) cannot wake it on iPhones, so keep it awake, and wake it on the
 * next touch if the phone suspended it (screen lock, app switch).
 */
try {
  Howler.autoSuspend = false
} catch {
  // Ignore environments without Howler's global.
}
function wakeOnTouch(): void {
  try {
    const ctx = Howler.ctx
    if (unlocked && ctx && ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch {
    // Ignore environments without Web Audio.
  }
}
if (typeof window !== 'undefined') {
  for (const type of ['pointerdown', 'touchend', 'keydown']) {
    window.addEventListener(type, wakeOnTouch, { capture: true, passive: true })
  }
}

/** Unlock browser audio from a user gesture and notify subscribers. */
export function unlockAudio(): void {
  preferMediaPlayback()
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
