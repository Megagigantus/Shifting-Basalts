import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Howler } from 'howler'
import soundCues from '../data/sound-cues.json'
import soundDesignData from '../data/sound-design.json'
import { playSound, preloadSounds, soundGroup, soundUrl, stopAllSounds, stopSounds, unlockAudio, type SoundGroup } from './audio'
import type { BankBuffer, SoundBank, SoundBankOptions } from './soundBank'
import { isPhoneDevice } from './soundDesign'
import { currentSynthRoom, playSynthStems, stopSynth, synthLength, type SynthOptions } from './synth'
import { THEME, type MomentTheme } from './theme'

const synthMock = vi.hoisted(() => ({
  spy: null as ((key: string, opts?: SynthOptions) => boolean) | null,
  stemsSpy: null as ((buffer: AudioBuffer, key: string, opts?: SynthOptions) => boolean) | null,
}))

const soundBankMock = vi.hoisted(() => ({
  createSpy: null as ((options: SoundBankOptions<AudioBuffer>) => SoundBank<AudioBuffer>) | null,
}))

const howlerMock = vi.hoisted(() => ({
  howlFactory: null as ((opts: unknown) => {
    state: () => string
    play: () => number
    volume: (v?: number, id?: number) => void
    stop: () => void
  }) | null,
}))

vi.mock('./synth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./synth')>()
  return {
    ...actual,
    playSynth: (key: string, opts?: SynthOptions) => {
      if (synthMock.spy) {
        return synthMock.spy(key, opts)
      }
      return actual.playSynth(key, opts)
    },
    playSynthStems: (buffer: AudioBuffer, key: string, opts?: SynthOptions) => {
      if (synthMock.stemsSpy) {
        return synthMock.stemsSpy(buffer, key, opts)
      }
      return actual.playSynthStems(buffer, key, opts)
    },
  }
})

vi.mock('./soundBank', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./soundBank')>()
  return {
    ...actual,
    createSoundBank: <T extends BankBuffer = BankBuffer>(options: SoundBankOptions<T>) => {
      if (soundBankMock.createSpy) {
        return soundBankMock.createSpy(
          options as unknown as SoundBankOptions<AudioBuffer>,
        ) as unknown as SoundBank<T>
      }
      return actual.createSoundBank(options)
    },
  }
})

vi.mock('howler', async (importOriginal) => {
  const actual = await importOriginal<typeof import('howler')>()
  function MockHowl(opts: ConstructorParameters<typeof actual.Howl>[0]) {
    if (howlerMock.howlFactory) {
      return howlerMock.howlFactory(opts)
    }
    return new actual.Howl(opts)
  }
  return {
    ...actual,
    Howl: MockHowl as unknown as typeof actual.Howl,
  }
})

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

describe('soundGroup and sound-cues groups', () => {
  it('maps cinematic, ui, dungeon, and unknown keys to the expected group', () => {
    expect(soundGroup('bossReveal')).toBe('cinematic')
    expect(soundGroup('flipNew')).toBe('cinematic')
    expect(soundGroup('claimed')).toBe('ui')
    expect(soundGroup('spendBasalts')).toBe('ui')
    expect(soundGroup('lootCommon')).toBe('dungeon')
    expect(soundGroup('nonexistentSoundKey')).toBe('dungeon')
  })

  it('references only keys that exist in THEME.sounds', () => {
    for (const [group, keys] of Object.entries(soundCues.groups)) {
      for (const key of keys) {
        expect(Object.hasOwn(THEME.sounds, key), `${group}: ${key}`).toBe(true)
      }
    }
    for (const key of soundCues.duck.keys) {
      expect(Object.hasOwn(THEME.sounds, key), `duck: ${key}`).toBe(true)
    }
  })

  it('never places the same key in two groups', () => {
    const seen = new Map<string, string>()
    for (const [group, keys] of Object.entries(soundCues.groups)) {
      for (const key of keys) {
        expect(seen.has(key), `${key} in both ${seen.get(key)} and ${group}`).toBe(false)
        seen.set(key, group)
      }
    }
  })
})

interface ParamEvent {
  type: 'set' | 'linear' | 'exp' | 'cancel'
  value?: number
  time: number
}

interface FakeParam {
  value: number
  events: ParamEvent[]
  setValueAtTime: (value: number, time: number) => void
  linearRampToValueAtTime: (value: number, time: number) => void
  exponentialRampToValueAtTime: (value: number, time: number) => void
  cancelScheduledValues: (time: number) => void
}

interface FakeGainNode {
  gain: FakeParam
  context: { readonly currentTime: number }
  targets: unknown[]
  connect: (dest: unknown) => unknown
  disconnect: ReturnType<typeof vi.fn>
}

function makeParam(initial = 0): FakeParam {
  const events: ParamEvent[] = []
  return {
    value: initial,
    events,
    setValueAtTime(value: number, time: number) {
      events.push({ type: 'set', value, time })
    },
    linearRampToValueAtTime(value: number, time: number) {
      events.push({ type: 'linear', value, time })
    },
    exponentialRampToValueAtTime(value: number, time: number) {
      events.push({ type: 'exp', value, time })
    },
    cancelScheduledValues(time: number) {
      events.push({ type: 'cancel', time })
      for (let i = events.length - 2; i >= 0; i--) {
        if (events[i].type !== 'cancel' && events[i].time >= time) {
          events.splice(i, 1)
        }
      }
    },
  }
}

function makeFakeAudioContext() {
  let currentTime = 0
  const gains: FakeGainNode[] = []
  const bufferSources: Array<{
    buffer: unknown
    loop: boolean
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    connect: (dest: unknown) => unknown
    disconnect: ReturnType<typeof vi.fn>
  }> = []
  let convNode: object | null = null
  let compNode: object | null = null

  const connect = (targets?: unknown[]) => (dest: unknown) => {
    targets?.push(dest)
    return dest
  }

  const ctx: {
    sampleRate: number
    state: AudioContextState
    readonly currentTime: number
    destination: AudioNode
    resume: () => Promise<void>
    createDynamicsCompressor: () => object
    createConvolver: () => object
    createGain: () => FakeGainNode
    createBuffer: (channels: number, length: number) => {
      numberOfChannels: number
      getChannelData: () => Float32Array
    }
    createOscillator: () => object
    createBufferSource: () => object
    createBiquadFilter: () => object
    createWaveShaper: () => object
    createStereoPanner: () => object
    createChannelSplitter: (outputs?: number) => object
    createChannelMerger: (inputs?: number) => object
  } = {
    sampleRate: 44100,
    state: 'running',
    get currentTime() {
      return currentTime
    },
    destination: {} as AudioNode,
    resume: () => Promise.resolve(),
    createDynamicsCompressor() {
      compNode = {
        threshold: makeParam(-24),
        knee: makeParam(30),
        ratio: makeParam(12),
        attack: makeParam(0.003),
        release: makeParam(0.25),
        connect: connect(),
      }
      return compNode
    },
    createConvolver() {
      convNode = { buffer: null, connect: connect() }
      return convNode
    },
    createGain() {
      const targets: unknown[] = []
      const node: FakeGainNode = {
        gain: makeParam(1),
        context: ctx,
        targets,
        connect: connect(targets),
        disconnect: vi.fn(),
      }
      gains.push(node)
      return node
    },
    createBuffer(channels: number, length: number) {
      return { numberOfChannels: channels, getChannelData: () => new Float32Array(length) }
    },
    createOscillator() {
      return {
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        start: vi.fn(),
        stop: vi.fn(),
        connect: connect(),
      }
    },
    createBufferSource() {
      const src = {
        buffer: null,
        loop: false,
        start: vi.fn(),
        stop: vi.fn(),
        connect: connect(),
        disconnect: vi.fn(),
      }
      bufferSources.push(src)
      return src
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(350),
        Q: makeParam(1),
        gain: makeParam(0),
        connect: connect(),
        disconnect: vi.fn(),
      }
    },
    createWaveShaper() {
      return { curve: null, connect: connect() }
    },
    createStereoPanner() {
      return { pan: makeParam(0), connect: connect() }
    },
    createChannelSplitter(outputs = 6) {
      return {
        numberOfOutputs: outputs,
        channelCount: outputs,
        channelCountMode: 'explicit',
        channelInterpretation: 'discrete',
        connect: connect(),
        disconnect: vi.fn(),
      }
    },
    createChannelMerger(inputs = 6) {
      return {
        numberOfInputs: inputs,
        connect: connect(),
        disconnect: vi.fn(),
      }
    },
  }

  const groupIndex: Record<SoundGroup, number> = { cinematic: 0, dungeon: 1, ui: 2 }

  function groupNodes(group: SoundGroup) {
    const busSfx = gains.find((g) => g.targets.includes(compNode) && g.gain.value === 1)
    const busRev = gains.find((g) => g.targets.includes(convNode))
    const sfxGroups = gains.filter((g) => g.targets.includes(busSfx))
    const revGroups = gains.filter((g) => g.targets.includes(busRev))
    const idx = groupIndex[group]
    return { sfx: sfxGroups[idx], rev: revGroups[idx] }
  }

  function voicesFor(group: SoundGroup) {
    const { sfx } = groupNodes(group)
    return gains.filter((g) => g.targets.includes(sfx))
  }

  return {
    ctx,
    dest: {} as AudioNode,
    setTime(t: number) {
      currentTime = t
    },
    groupNodes,
    voicesFor,
    bufferSources,
  }
}

describe('group stopping and ducking', () => {
  let fake: ReturnType<typeof makeFakeAudioContext>
  let origCtx: AudioContext
  let origMaster: GainNode

  beforeEach(() => {
    vi.useFakeTimers()
    origCtx = Howler.ctx
    origMaster = Howler.masterGain
    fake = makeFakeAudioContext()
    Howler.ctx = fake.ctx as unknown as AudioContext
    Howler.masterGain = fake.dest as unknown as GainNode
    vi.spyOn(Howler, 'stop').mockImplementation(() => Howler)
  })

  afterEach(() => {
    stopAllSounds()
    vi.runAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    Howler.ctx = origCtx
    Howler.masterGain = origMaster
  })

  it('ducks other groups by 6 dB while bossReveal plays and restores afterwards', () => {
    playSound('lootCommon')
    playSound('bossReveal')

    const expectedLevel = Math.pow(10, soundCues.duck.db / 20)
    const holdEnd = 0.15 + synthLength('bossReveal')

    for (const group of ['dungeon', 'ui'] as const) {
      const nodes = fake.groupNodes(group)
      for (const node of [nodes.sfx, nodes.rev]) {
        const ramps = node.gain.events.filter((e) => e.type === 'linear')
        expect(ramps[0].time).toBeCloseTo(0.15)
        expect(ramps[0].value).toBeCloseTo(expectedLevel, 5)
        expect(ramps[1].time).toBeCloseTo(holdEnd + 0.6)
        expect(ramps[1].value).toBe(1)
      }
    }

    const cinematic = fake.groupNodes('cinematic')
    expect(cinematic.sfx.gain.events).toHaveLength(0)
    expect(cinematic.rev.gain.events).toHaveLength(0)
  })

  it('keeps other groups ducked across overlapping ducks until the longest finishes', () => {
    fake.setTime(0)
    playSound('bossReveal') // holdEnd = 3.75

    fake.setTime(1)
    playSound('vaultOpen') // holdEnd = 1 + 0.15 + 6 = 7.15

    fake.setTime(1.5)
    playSound('flipEvolved') // holdEnd = 1.5 + 0.15 + 2.6 = 4.25 (< 7.15)

    const { sfx } = fake.groupNodes('dungeon')
    const restores = sfx.gain.events.filter((e) => e.type === 'linear' && e.value === 1)
    expect(restores).toHaveLength(1)
    expect(restores[0].time).toBeCloseTo(7.15 + 0.6)
  })

  it('stopSounds(cinematic) stops cinematic voices while leaving loot playing, and stopAllSounds stops all', () => {
    playSound('lootCommon')
    playSound('flipNew')

    const lootVoice = fake.voicesFor('dungeon')[0]
    const flipVoice = fake.voicesFor('cinematic')[0]

    stopSounds('cinematic')
    expect(Howler.stop).not.toHaveBeenCalled()
    expect(flipVoice.gain.events).toContainEqual({ type: 'linear', value: 0, time: 0.06 })
    expect(lootVoice.gain.events.some((e) => e.type === 'linear' && e.value === 0)).toBe(false)

    stopAllSounds()
    expect(Howler.stop).toHaveBeenCalledTimes(1)
    expect(lootVoice.gain.events).toContainEqual({ type: 'linear', value: 0, time: 0.06 })
  })

  it('releases ducking early if the ducking group is stopped', () => {
    playSound('lootCommon')
    playSound('bossReveal')

    fake.setTime(0.5)
    stopSounds('cinematic')

    const { sfx } = fake.groupNodes('dungeon')
    const last = sfx.gain.events.at(-1)
    expect(last).toEqual({ type: 'linear', value: 1, time: 0.5 + 0.6 })
  })
})

describe('playSound variant rotation and phone profile', () => {
  let spy: ReturnType<typeof vi.fn<(key: string, opts?: SynthOptions) => boolean>>

  beforeEach(() => {
    unlockAudio()
    spy = vi.fn((_key: string, _opts?: SynthOptions) => true)
    synthMock.spy = (key, opts) => {
      spy(key, opts)
      return true
    }
  })

  afterEach(() => {
    synthMock.spy = null
    vi.restoreAllMocks()
  })

  it('rotates variants on repeated playSound calls without repeating the previous variant', () => {
    const variants: number[] = []
    for (let i = 0; i < 24; i++) {
      playSound('shift')
      const opts = spy.mock.calls[i]?.[1] as SynthOptions | undefined
      expect(typeof opts?.variant).toBe('number')
      variants.push(opts!.variant!)
    }

    for (let i = 1; i < variants.length; i++) {
      expect(variants[i]).not.toBe(variants[i - 1])
    }
    expect(new Set(variants).size).toBeGreaterThan(1)
  })

  it('passes an explicit variant through unchanged and sets phone from isPhoneDevice() unless overridden', () => {
    playSound('shift', { variant: 2 })
    playSound('shift', { variant: 2 })
    playSound('shift', { variant: 0, phone: true })

    expect(spy).toHaveBeenCalledTimes(3)
    expect(spy.mock.calls[0]?.[1]?.variant).toBe(2)
    expect(spy.mock.calls[0]?.[1]?.phone).toBe(isPhoneDevice())
    expect(spy.mock.calls[1]?.[1]?.variant).toBe(2)
    expect(spy.mock.calls[2]?.[1]?.variant).toBe(0)
    expect(spy.mock.calls[2]?.[1]?.phone).toBe(true)
  })
})

describe('playSynthStems', () => {
  let fake: ReturnType<typeof makeFakeAudioContext>
  let origCtx: AudioContext
  let origMaster: GainNode

  beforeEach(() => {
    vi.useFakeTimers()
    origCtx = Howler.ctx
    origMaster = Howler.masterGain
    fake = makeFakeAudioContext()
    Howler.ctx = fake.ctx as unknown as AudioContext
    Howler.masterGain = fake.dest as unknown as GainNode
  })

  afterEach(() => {
    stopSynth()
    vi.runAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
    Howler.ctx = origCtx
    Howler.masterGain = origMaster
  })

  it('switches room, applies delay, ducks other groups, and stops the source on stopSynth', () => {
    const fakeStem = {
      duration: 1.5,
      length: 66150,
      numberOfChannels: 4,
      sampleRate: 44100,
    } as unknown as AudioBuffer

    const ok = playSynthStems(fakeStem, 'bossReveal', {
      group: 'cinematic',
      room: 'large',
      delay: 0.2,
      duck: true,
      pan: 0.5,
      phone: true,
    })

    expect(ok).toBe(true)
    expect(currentSynthRoom()).toBe('large')
    expect(fake.bufferSources).toHaveLength(1)
    expect(fake.bufferSources[0].start).toHaveBeenCalledWith(0.2)

    const dungeonNodes = fake.groupNodes('dungeon')
    expect(dungeonNodes.sfx.gain.events.some((e) => e.type === 'linear')).toBe(true)

    stopSynth('cinematic')
    expect(fake.bufferSources[0].stop).toHaveBeenCalledWith(0.07)
    vi.advanceTimersByTime(100)
    expect(fake.bufferSources[0].disconnect).toHaveBeenCalled()
  })
})

describe('sound bank playback in playSound', () => {
  let origOffline: typeof globalThis.OfflineAudioContext | undefined
  let origCtx: AudioContext
  let origMaster: GainNode
  let audioMod: typeof import('./audio')
  let themeMod: typeof import('./theme')
  let howlerInMod: typeof Howler
  let getSpy: ReturnType<typeof vi.fn<(key: string, variant: number, flavor?: string) => AudioBuffer | null>>
  let stemsSpy: ReturnType<typeof vi.fn<(buffer: AudioBuffer, key: string, opts?: SynthOptions) => boolean>>
  let synthSpy: ReturnType<typeof vi.fn<(key: string, opts?: SynthOptions) => boolean>>

  const fakeStem = {
    duration: 1.2,
    length: 57600,
    numberOfChannels: 4,
    sampleRate: 48000,
  } as unknown as AudioBuffer

  beforeEach(async () => {
    vi.resetModules()
    origOffline = globalThis.OfflineAudioContext
    globalThis.OfflineAudioContext = vi.fn() as unknown as typeof OfflineAudioContext

    getSpy = vi.fn(() => null)
    soundBankMock.createSpy = () => ({
      prepare: vi.fn(),
      get: getSpy,
      stats: vi.fn(() => ({ entries: 0, bytes: 0, pending: 0, done: true })),
      clear: vi.fn(),
    })

    stemsSpy = vi.fn(() => true)
    synthSpy = vi.fn(() => true)
    synthMock.stemsSpy = (buffer, key, opts) => stemsSpy(buffer, key, opts)
    synthMock.spy = (key, opts) => synthSpy(key, opts)

    const howlerPkg = await import('howler')
    howlerInMod = howlerPkg.Howler
    origCtx = howlerInMod.ctx
    origMaster = howlerInMod.masterGain
    howlerInMod.ctx = {
      sampleRate: 48000,
      state: 'running',
      resume: () => Promise.resolve(),
    } as unknown as AudioContext
    howlerInMod.masterGain = {} as GainNode

    themeMod = await import('./theme')
    audioMod = await import('./audio')
    audioMod.unlockAudio()
  })

  afterEach(() => {
    synthMock.stemsSpy = null
    synthMock.spy = null
    soundBankMock.createSpy = null
    howlerMock.howlFactory = null
    howlerInMod.ctx = origCtx
    howlerInMod.masterGain = origMaster
    if (origOffline === undefined) {
      delete (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext
    } else {
      globalThis.OfflineAudioContext = origOffline
    }
    vi.restoreAllMocks()
  })

  it('uses playSynthStems with the chosen variant and flavor when the bank has that buffer', () => {
    getSpy.mockImplementation((key, _variant, flavor) =>
      key === 'shift' && flavor === 'tilt' ? fakeStem : null,
    )

    audioMod.playSound('shift', { flavor: 'tilt', pan: 0.4, gainDb: -1.5, room: 'arena', delay: 0.1 })

    expect(getSpy).toHaveBeenCalledWith('shift', expect.any(Number), 'tilt')
    const chosenVariant = getSpy.mock.calls[0]?.[1]
    expect(stemsSpy).toHaveBeenCalledTimes(1)
    expect(stemsSpy).toHaveBeenCalledWith(
      fakeStem,
      'shift',
      expect.objectContaining({
        variant: chosenVariant,
        flavor: 'tilt',
        pan: 0.4,
        gainDb: -1.5,
        room: 'arena',
        delay: 0.1,
        phone: isPhoneDevice(),
      }),
    )
    expect(synthSpy).not.toHaveBeenCalled()
  })

  it('falls back to playSynth when the bank has no buffer', () => {
    getSpy.mockReturnValue(null)

    audioMod.playSound('shift', { variant: 1, flavor: 'tilt' })

    expect(stemsSpy).not.toHaveBeenCalled()
    expect(synthSpy).toHaveBeenCalledTimes(1)
    expect(synthSpy).toHaveBeenCalledWith(
      'shift',
      expect.objectContaining({
        variant: 1,
        flavor: 'tilt',
        phone: isPhoneDevice(),
      }),
    )
  })

  it('falls back to playSynth when playSynthStems returns false', () => {
    getSpy.mockReturnValue(fakeStem)
    stemsSpy.mockReturnValue(false)

    audioMod.playSound('shift', { variant: 2, flavor: 'tilt' })

    expect(stemsSpy).toHaveBeenCalledTimes(1)
    expect(synthSpy).toHaveBeenCalledTimes(1)
    expect(synthSpy).toHaveBeenCalledWith(
      'shift',
      expect.objectContaining({
        variant: 2,
        flavor: 'tilt',
        phone: isPhoneDevice(),
      }),
    )
  })

  it('still prefers a loaded MP3 over banked stems and live synth', () => {
    const prevSound = themeMod.THEME.sounds.shift
    themeMod.THEME.sounds.shift = '/sounds/cues/shift-test.mp3'
    const howlPlay = vi.fn(() => 1)
    howlerMock.howlFactory = () => ({
      state: () => 'loaded',
      play: howlPlay,
      volume: vi.fn(),
      stop: vi.fn(),
    })
    getSpy.mockReturnValue(fakeStem)

    try {
      audioMod.playSound('shift', { variant: 0, flavor: 'tilt' })
    } finally {
      themeMod.THEME.sounds.shift = prevSound
    }

    expect(howlPlay).toHaveBeenCalledTimes(1)
    expect(stemsSpy).not.toHaveBeenCalled()
    expect(synthSpy).not.toHaveBeenCalled()
  })
})

describe('startSoundBank', () => {
  let origOffline: typeof globalThis.OfflineAudioContext | undefined
  let origRic: typeof globalThis.requestIdleCallback | undefined
  let origCtx: AudioContext
  let howlerInMod: typeof Howler
  let audioMod: typeof import('./audio')
  let prepareSpy: ReturnType<typeof vi.fn<(ctx: { bossId?: string | null }) => void>>
  let capturedOptions: SoundBankOptions<AudioBuffer> | null

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.resetModules()
    origOffline = globalThis.OfflineAudioContext
    origRic = globalThis.requestIdleCallback
    globalThis.OfflineAudioContext = vi.fn() as unknown as typeof OfflineAudioContext
    delete (globalThis as { requestIdleCallback?: typeof globalThis.requestIdleCallback }).requestIdleCallback

    capturedOptions = null
    prepareSpy = vi.fn()
    soundBankMock.createSpy = (options) => {
      capturedOptions = options
      return {
        prepare: prepareSpy,
        get: vi.fn(() => null),
        stats: vi.fn(() => ({ entries: 3, bytes: 4096, pending: 2, done: false })),
        clear: vi.fn(),
      }
    }

    const howlerPkg = await import('howler')
    howlerInMod = howlerPkg.Howler
    origCtx = howlerInMod.ctx
    howlerInMod.ctx = {
      sampleRate: 48000,
      state: 'suspended',
      resume: () => Promise.resolve(),
    } as unknown as AudioContext

    audioMod = await import('./audio')
  })

  afterEach(() => {
    vi.useRealTimers()
    soundBankMock.createSpy = null
    howlerInMod.ctx = origCtx
    if (origOffline === undefined) {
      delete (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext
    } else {
      globalThis.OfflineAudioContext = origOffline
    }
    if (origRic === undefined) {
      delete (globalThis as { requestIdleCallback?: typeof globalThis.requestIdleCallback }).requestIdleCallback
    } else {
      globalThis.requestIdleCallback = origRic
    }
    vi.restoreAllMocks()
  })

  it('waits startDelayMs before the first prepare, re-prepares at once for a new bossId, and ignores the same bossId', () => {
    expect(audioMod.soundBankStats()).toBeNull()

    audioMod.startSoundBank({ bossId: null })
    expect(prepareSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(soundDesignData.bank.startDelayMs - 1)
    expect(prepareSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)
    vi.runOnlyPendingTimers()
    expect(prepareSpy).toHaveBeenCalledTimes(1)
    expect(prepareSpy).toHaveBeenLastCalledWith({ bossId: null })
    expect(audioMod.soundBankStats()).toEqual({ entries: 3, bytes: 4096, pending: 2, done: false })

    const expectedMB = isPhoneDevice() ? soundDesignData.bank.maxMBPhone : soundDesignData.bank.maxMB
    expect(capturedOptions?.budgetBytes).toBe(expectedMB * 1024 * 1024)

    // Same bossId does nothing.
    audioMod.startSoundBank({ bossId: null })
    audioMod.startSoundBank({})
    expect(prepareSpy).toHaveBeenCalledTimes(1)

    // Different bossId re-prepares right away with no delay.
    audioMod.startSoundBank({ bossId: 'tessellated-warden' })
    expect(prepareSpy).toHaveBeenCalledTimes(2)
    expect(prepareSpy).toHaveBeenLastCalledWith({ bossId: 'tessellated-warden' })

    // Same bossId again does nothing.
    audioMod.startSoundBank({ bossId: 'tessellated-warden' })
    expect(prepareSpy).toHaveBeenCalledTimes(2)
  })

  it('uses requestIdleCallback when available after startDelayMs', () => {
    const ricSpy = vi.fn((cb: IdleRequestCallback) => {
      cb({ didTimeout: false, timeRemaining: () => 50 })
      return 1
    })
    globalThis.requestIdleCallback = ricSpy

    audioMod.startSoundBank({ bossId: 'stride-core' })
    expect(ricSpy).not.toHaveBeenCalled()
    expect(prepareSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(soundDesignData.bank.startDelayMs)
    expect(ricSpy).toHaveBeenCalledTimes(1)
    expect(prepareSpy).toHaveBeenCalledTimes(1)
    expect(prepareSpy).toHaveBeenLastCalledWith({ bossId: 'stride-core' })
  })

  it('is safe when Howler.ctx is missing and initializes when unlocked later', () => {
    howlerInMod.ctx = null as unknown as AudioContext

    expect(() => audioMod.startSoundBank({ bossId: null })).not.toThrow()
    vi.advanceTimersByTime(soundDesignData.bank.startDelayMs)
    vi.runOnlyPendingTimers()
    expect(prepareSpy).not.toHaveBeenCalled()
    expect(audioMod.soundBankStats()).toBeNull()

    howlerInMod.ctx = {
      sampleRate: 48000,
      state: 'running',
      resume: () => Promise.resolve(),
    } as unknown as AudioContext
    audioMod.unlockAudio()
    expect(prepareSpy).toHaveBeenCalledTimes(1)
    expect(prepareSpy).toHaveBeenLastCalledWith({ bossId: null })
  })
})
