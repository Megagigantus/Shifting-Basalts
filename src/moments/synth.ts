// Synthesized sounds for every moment and dungeon cue, built live with the Web
// Audio API on Howler's own audio context, so the device volume, mute and the
// "Tap to enable sound" unlock all apply. audio.ts plays an MP3 when one exists
// and falls back to these recipes otherwise.
//
// Sound world: everything plays in one dark stone hall (shared reverb). Glass
// bells mean boons, coins and gold mean loot, a warm choir means Thils, and a
// low hum means Quantum Basalts and runes. Higher tiers get longer tails, more
// layers and a wider stereo spread. Music is in D (D major for triumph, D minor
// for dread), so cues that overlap never clash.
import { Howler } from 'howler'
import soundLevelsData from '../data/sound-levels.json'
import {
  SOUND_DESIGN,
  cueSeed,
  seededRandom,
  type RoomSize,
} from './soundDesign'
import { STONE_LENGTH, stoneRecipes } from './synthStone'
import { TRICK_LENGTH, trickRecipes } from './synthTricks'
import { DEEP_TRICK_LENGTH, deepTrickRecipes } from './synthTricksDeep'
import { MAP_LENGTH, mapRecipes } from './synthMap'

export type { RoomSize }

/** Every sound key with a synthesized recipe. */
export const SYNTH_KEYS = [
  'deal', 'dim', 'flipNew', 'flipDeepened', 'flipHidden', 'fuseLead', 'flipFused', 'evolveLead', 'flipEvolved',
  'accentThils', 'claimed', 'conditionMet',
  'roomOpen', 'bossReveal', 'bossPhase2', 'bossDefeated', 'shift', 'columnRise', 'columnSink', 'stoneStep', 'trap',
  'snapPillar', 'staticVent', 'shatterStep', 'crushingColumns', 'ricochetMonolith', 'magneticFloor',
  'gateShear', 'strideVent', 'gravityInversionTile', 'unseenAperture', 'loopingCorridor', 'memoryDrain',
  'wardenPiston', 'wardenSlam', 'wardenBloodied', 'doorReveal', 'enemyReveal', 'tokenStep',
  'playerDown', 'playerVanished', 'partyWipe', 'loot',
  'lootCommon', 'lootUncommon', 'lootRare', 'lootVeryRare', 'lootLegendary',
  'fusionDone', 'evolutionDone', 'lore', 'spendBasalts', 'spendDevotions',
  'vaultOpen', 'relicClaimed', 'relicWake',
  'extractSuccess', 'fullClear', 'reprieve', 'ringAdvance', 'fortuneDie',
] as const

export type SynthKey = (typeof SYNTH_KEYS)[number]

export type SoundGroup = 'cinematic' | 'dungeon' | 'ui'

const GROUPS: readonly SoundGroup[] = ['cinematic', 'dungeon', 'ui']
const DUCK_ATTACK = 0.15
const DUCK_RELEASE = 0.6

export interface SynthOptions {
  /** 0..1 for this play (default 1). */
  volume?: number
  /** Seconds from now. */
  delay?: number
  /** False turns off the small random pitch variation. */
  vary?: boolean
  /** Lead-in sounds: seconds from start until the impact they build to (the card flip). */
  span?: number
  /** Mixer group for independent stopping and ducking (default 'dungeon'). */
  group?: SoundGroup
  /** Duck the other mixer groups while this sound rings (live contexts only). */
  duck?: boolean
  /** Duck attenuation in dB (default -6). */
  duckDb?: number
  /** Variant index for cues with multiple seeded variations (default 0). */
  variant?: number
  /** Stereo pan position in -1..1 (default 0). */
  pan?: number
  /** Placement/distance gain offset in dB (default 0). */
  gainDb?: number
  /** Room size for the shared hall echo. */
  room?: RoomSize
  /** True on phone devices to trade deep sub-bass for low-mid punch. */
  phone?: boolean
  /** Optional recipe flavor hint (e.g. 'fire', 'stone'). */
  flavor?: string
  /** Overrides the data trim for this play; used by the measuring script. */
  trim?: number
}

interface SoundLevels {
  trims: Record<string, number>
  flavorTrims: Record<string, Record<string, number>>
}

const SOUND_LEVELS = soundLevelsData as SoundLevels

interface ContextBuffers {
  noise: AudioBuffer
  grit: AudioBuffer
  sat: Float32Array<ArrayBuffer>
}

interface Bus {
  sfx: GainNode
  rev: GainNode
  comp: DynamicsCompressorNode
  conv: ConvolverNode
  revOut: GainNode
  room: RoomSize
  irs: Partial<Record<RoomSize, AudioBuffer>>
  groupSfx: Record<SoundGroup, GainNode>
  groupRev: Record<SoundGroup, GainNode>
  duckUntil: Record<SoundGroup, number>
  duckLevel: Record<SoundGroup, number>
  noise: AudioBuffer
  grit: AudioBuffer
  sat: Float32Array<ArrayBuffer>
}

/** One play: its own dry and reverb gains, so per-play volume works. */
export interface Voice {
  sfx: GainNode
  rev: GainNode
  group: SoundGroup
  ctx: BaseAudioContext
  rnd: () => number
  variant: number
  flavor?: string
  duckUntil?: number
  nodes: AudioNode[]
  onStop?: (when: number) => void
}

export type Recipe = (v: Voice, t: number, k: number, span: number) => void

const buses = new WeakMap<BaseAudioContext, Bus>()
const contextBuffers = new WeakMap<BaseAudioContext, ContextBuffers>()
const broken = new Set<string>()
const liveVoices = new Set<Voice>()
let liveRoom: RoomSize = SOUND_DESIGN.defaultRoom
let ac: BaseAudioContext

const STEM_TRIM_THRESHOLD = Math.pow(10, -80 / 20)
const STEM_TRIM_PAD_SECONDS = 0.02

const mtof = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
const rand = (a: number, b: number) => a + Math.random() * (b - a)

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/** Effective level trim for `key` (and optional `flavor`) from sound-levels data. */
export function trimFor(key: string, flavor?: string): number {
  const base = Object.hasOwn(SOUND_LEVELS.trims, key) ? SOUND_LEVELS.trims[key] : 1
  const byFlavor = Object.hasOwn(SOUND_LEVELS.flavorTrims, key)
    ? SOUND_LEVELS.flavorTrims[key]
    : undefined
  const mult =
    flavor && byFlavor && Object.hasOwn(byFlavor, flavor) ? byFlavor[flavor] : 1
  return base * mult
}

/** True when `key` has a synthesized recipe. */
export function hasSynth(key: string): boolean {
  return Object.hasOwn(RECIPES, key)
}

/** Room size currently used for Howler's live shared hall. */
export function currentSynthRoom(): RoomSize {
  try {
    const ctx = Howler.ctx ?? null
    if (ctx) {
      const bus = buses.get(ctx)
      if (bus) return bus.room
    }
  } catch {
    // Ignore environments without audio support.
  }
  return liveRoom
}

/** Switch Howler's live shared hall reverb to `room`, crossfading smoothly. */
export function setSynthRoom(room: RoomSize): void {
  if (!Object.hasOwn(SOUND_DESIGN.rooms, room)) return
  liveRoom = room
  try {
    const ctx = Howler.ctx ?? null
    if (!ctx) return
    const bus = buses.get(ctx)
    if (bus && bus.room !== room) {
      switchBusRoom(ctx, bus, room)
    }
  } catch {
    // Ignore environments without audio support.
  }
}

/** Play a synthesized sound through Howler's audio context. Returns true if something was scheduled. */
export function playSynth(key: string, opts: SynthOptions = {}): boolean {
  let ctx: AudioContext | null = null
  let dest: AudioNode | null = null
  try {
    ctx = Howler.ctx ?? null
    dest = Howler.masterGain ?? ctx?.destination ?? null
  } catch {
    return false
  }
  if (!ctx || !dest) return false
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return scheduleSynth(ctx, dest, key, opts)
}

/**
 * Schedule a recipe on any audio context (Howler's live one, or an
 * OfflineAudioContext for measuring loudness). Never throws.
 */
export function scheduleSynth(
  ctx: BaseAudioContext,
  dest: AudioNode,
  key: string,
  opts: SynthOptions = {},
): boolean {
  return scheduleRecipe(ctx, dest, key, opts, false)
}

function scheduleRecipe(
  ctx: BaseAudioContext,
  dest: AudioNode,
  key: string,
  opts: SynthOptions = {},
  stems = false,
): boolean {
  if (!hasSynth(key) || broken.has(key)) return false
  const recipe = RECIPES[key as SynthKey]
  try {
    ac = ctx
    const live = !stems && isLiveContext(ctx)
    const requestedRoom =
      !stems && opts.room && Object.hasOwn(SOUND_DESIGN.rooms, opts.room) ? opts.room : undefined
    const bus = stems
      ? null
      : busFor(ctx, dest, requestedRoom ?? (live ? liveRoom : SOUND_DESIGN.defaultRoom))
    if (bus && requestedRoom && bus.room !== requestedRoom) {
      switchBusRoom(ctx, bus, requestedRoom)
    }
    if (live && requestedRoom) {
      liveRoom = requestedRoom
    }
    if (stems) {
      buffersFor(ctx)
    }
    const group: SoundGroup = opts.group ?? 'dungeon'
    const vary = !stems && opts.vary !== false
    const delay = stems ? 0 : Math.max(0, opts.delay ?? 0)
    const timeJitter = vary ? Math.random() * (SOUND_DESIGN.jitter.timeMs / 1000) : 0
    const t = ctx.currentTime + 0.01 + delay + timeJitter
    const trim =
      typeof opts.trim === 'number' && Number.isFinite(opts.trim)
        ? opts.trim
        : trimFor(key, opts.flavor)
    const vol = stems ? trim : Math.max(0, Math.min(1, opts.volume ?? 1)) * trim
    const span = Math.max(0.3, opts.span ?? 1.2)
    const isLead = key === 'fuseLead' || key === 'evolveLead'
    const recipeLen = LENGTH[key as SynthKey] ?? 4
    const life = delay + timeJitter + recipeLen + (isLead ? span : 0) + 3
    const voiceOpts: SynthOptions = stems
      ? { variant: opts.variant, flavor: opts.flavor }
      : opts
    const v = makeVoice(bus, group, vol, live ? life : 0, key, voiceOpts, stems ? dest : undefined)
    const pitchJitter = SOUND_DESIGN.jitter.pitch
    recipe(v, t, vary ? rand(1 - pitchJitter, 1 + pitchJitter) : 1, span)
    if (live && bus && opts.duck) {
      v.duckUntil = duckOthers(ctx, bus, group, delay + recipeLen, opts.duckDb ?? -6)
    }
    return true
  } catch (err) {
    broken.add(key)
    console.warn(`[synth] "${key}" failed and is now off`, err)
    return false
  }
}

/**
 * Render a cue offline into 4-channel stems (`[dryL, dryR, revL, revR]`),
 * trimmed after the last active sample above -80 dBFS plus 20 ms. Returns null
 * if offline rendering is unavailable, the key has no recipe, or rendering fails.
 */
export async function renderSynthStems(
  key: string,
  opts: { variant?: number; flavor?: string } = {},
  sampleRate = 48000,
): Promise<AudioBuffer | null> {
  if (typeof OfflineAudioContext !== 'function') return null
  if (!hasSynth(key) || broken.has(key)) return null
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return null
  const length = Math.ceil(synthLength(key) * sampleRate)
  if (!Number.isFinite(length) || length <= 0) return null

  try {
    const ctx = new OfflineAudioContext(4, length, sampleRate)
    ctx.destination.channelCount = 4
    ctx.destination.channelInterpretation = 'discrete'
    if (!scheduleRecipe(ctx, ctx.destination, key, opts, true)) return null
    const rendered = await ctx.startRendering()

    let lastActive = -1
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const data = rendered.getChannelData(ch)
      for (let i = data.length - 1; i > lastActive; i--) {
        if (Math.abs(data[i]) > STEM_TRIM_THRESHOLD) {
          lastActive = i
          break
        }
      }
    }

    const padSamples = Math.ceil(STEM_TRIM_PAD_SECONDS * rendered.sampleRate)
    const trimmedLength =
      lastActive < 0 ? 1 : Math.min(rendered.length, lastActive + 1 + padSamples)
    if (trimmedLength >= rendered.length) return rendered

    const out = ctx.createBuffer(rendered.numberOfChannels, trimmedLength, rendered.sampleRate)
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      out.getChannelData(ch).set(rendered.getChannelData(ch).subarray(0, trimmedLength))
    }
    return out
  } catch {
    return null
  }
}

/**
 * Play pre-rendered 4-channel stems (`[dryL, dryR, revL, revR]`) through
 * Howler's live mixer, matching live room, pan, gainDb, phone, delay and ducking.
 * Never throws; returns false on failure.
 */
export function playSynthStems(
  buffer: AudioBuffer,
  key: string,
  opts: SynthOptions = {},
): boolean {
  if (!buffer) return false
  let ctx: AudioContext | null = null
  let dest: AudioNode | null = null
  try {
    ctx = Howler.ctx ?? null
    dest = Howler.masterGain ?? ctx?.destination ?? null
  } catch {
    return false
  }
  if (!ctx || !dest) return false
  try {
    const live = isLiveContext(ctx)
    if (live && ctx.state === 'suspended') void ctx.resume().catch(() => {})
    ac = ctx
    const requestedRoom =
      opts.room && Object.hasOwn(SOUND_DESIGN.rooms, opts.room) ? opts.room : undefined
    const bus = busFor(ctx, dest, requestedRoom ?? (live ? liveRoom : SOUND_DESIGN.defaultRoom))
    if (requestedRoom && bus.room !== requestedRoom) {
      switchBusRoom(ctx, bus, requestedRoom)
    }
    if (live && requestedRoom) {
      liveRoom = requestedRoom
    }

    const group: SoundGroup = opts.group ?? 'dungeon'
    const delay = Math.max(0, opts.delay ?? 0)
    const vol = Math.max(0, Math.min(1, opts.volume ?? 1))
    const duration =
      typeof buffer.duration === 'number' && Number.isFinite(buffer.duration)
        ? Math.max(0, buffer.duration)
        : buffer.sampleRate > 0 && buffer.length > 0
          ? buffer.length / buffer.sampleRate
          : 0
    const life = delay + duration + 3
    const v = makeVoice(bus, group, vol, live ? life : 0, key, opts)

    const src = ctx.createBufferSource()
    src.buffer = buffer
    const split = ctx.createChannelSplitter(4)
    const sfxMerge = ctx.createChannelMerger(2)
    const revMerge = ctx.createChannelMerger(2)

    src.connect(split)
    split.connect(sfxMerge, 0, 0)
    split.connect(sfxMerge, 1, 1)
    split.connect(revMerge, 2, 0)
    split.connect(revMerge, 3, 1)
    sfxMerge.connect(v.sfx)
    revMerge.connect(v.rev)

    v.nodes.push(src, split, sfxMerge, revMerge)
    v.onStop = (when: number) => {
      try { src.stop(when) } catch { /* already stopped */ }
    }

    src.start(ctx.currentTime + delay)

    if (live && opts.duck) {
      const recipeLen = LENGTH[key as SynthKey] ?? 4
      v.duckUntil = duckOthers(ctx, bus, group, delay + recipeLen, opts.duckDb ?? -6)
    }
    return true
  } catch {
    return false
  }
}

/** Seconds each recipe rings for (used to size offline renders and clean up nodes). */
export function synthLength(key: string): number {
  return LENGTH[key as SynthKey] ?? 4
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

function isLiveContext(ctx: BaseAudioContext): boolean {
  return !(typeof OfflineAudioContext === 'function' && ctx instanceof OfflineAudioContext)
}

function buffersFor(ctx: BaseAudioContext): ContextBuffers {
  const known = contextBuffers.get(ctx)
  if (known) return known
  const len = Math.floor(ctx.sampleRate * 2)
  const noise = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = noise.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  const grit = buildGritBuffer(ctx)
  const sat = new Float32Array(1024)
  for (let i = 0; i < 1024; i++) sat[i] = Math.tanh((i / 511.5 - 1) * 2.2) / Math.tanh(2.2)
  const buffers: ContextBuffers = { noise, grit, sat }
  contextBuffers.set(ctx, buffers)
  return buffers
}

function busFor(ctx: BaseAudioContext, dest: AudioNode, initialRoom: RoomSize): Bus {
  const known = buses.get(ctx)
  if (known) return known
  // Everything -> compressor -> Howler's master gain, plus one shared stone hall.
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 4
  comp.attack.value = 0.004; comp.release.value = 0.25
  const out = ctx.createGain(); out.gain.value = 0.85
  comp.connect(out); out.connect(dest)
  const sfx = ctx.createGain()
  sfx.connect(comp)

  const roomCfg = SOUND_DESIGN.rooms[initialRoom]
  const irs: Partial<Record<RoomSize, AudioBuffer>> = {}
  const ir = hallIR(ctx, roomCfg.seconds)
  irs[initialRoom] = ir
  const rev = ctx.createGain()
  const conv = ctx.createConvolver()
  conv.buffer = ir
  const revOut = ctx.createGain(); revOut.gain.value = roomCfg.wet
  rev.connect(conv); conv.connect(revOut); revOut.connect(comp)

  const groupSfx = {} as Record<SoundGroup, GainNode>
  const groupRev = {} as Record<SoundGroup, GainNode>
  for (const g of GROUPS) {
    const gs = ctx.createGain()
    gs.connect(sfx)
    groupSfx[g] = gs
    const gr = ctx.createGain()
    gr.connect(rev)
    groupRev[g] = gr
  }
  const duckUntil: Record<SoundGroup, number> = { cinematic: 0, dungeon: 0, ui: 0 }
  const duckLevel: Record<SoundGroup, number> = { cinematic: 1, dungeon: 1, ui: 1 }

  const { noise, grit, sat } = buffersFor(ctx)

  const bus: Bus = {
    sfx, rev, comp, conv, revOut, room: initialRoom, irs,
    groupSfx, groupRev, duckUntil, duckLevel, noise, grit, sat,
  }
  buses.set(ctx, bus)
  return bus
}

function buildGritBuffer(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate
  const len = Math.floor(sr * 2)
  const buf = ctx.createBuffer(1, len, sr)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    data[i] = (Math.random() * 2 - 1) * 0.12
  }
  let pos = Math.floor(rand(0.002, 0.018) * sr)
  while (pos < len) {
    const attSamples = Math.max(1, Math.round(rand(0.0003, 0.001) * sr))
    const decSamples = Math.max(1, Math.round(rand(0.003, 0.015) * sr))
    const grainLen = attSamples + decSamples
    const amp = Math.random() < 1 / 60 ? rand(1.0, 1.25) : rand(0.3, 0.8)
    for (let j = 0; j < grainLen; j++) {
      const env =
        j < attSamples
          ? (j + 1) / attSamples
          : Math.pow(1 - (j - attSamples) / decSamples, 1.8)
      data[(pos + j) % len] += (Math.random() * 2 - 1) * amp * env
    }
    const gapSec = Math.min(0.01, 0.0008 + -0.0018 * Math.log(Math.max(1e-6, Math.random())))
    pos += Math.max(1, Math.round(gapSec * sr))
  }
  let peak = 0
  for (let i = 0; i < len; i++) {
    const a = Math.abs(data[i])
    if (a > peak) peak = a
  }
  if (peak > 0) {
    const scale = 0.9 / peak
    for (let i = 0; i < len; i++) data[i] *= scale
  }
  return buf
}

function switchBusRoom(ctx: BaseAudioContext, bus: Bus, room: RoomSize): void {
  if (bus.room === room) return
  const oldConv = bus.conv
  const oldRevOut = bus.revOut
  const oldRoom = bus.room
  const roomCfg = SOUND_DESIGN.rooms[room]

  let ir = bus.irs[room]
  if (!ir) {
    ir = hallIR(ctx, roomCfg.seconds)
    bus.irs[room] = ir
  }
  const newConv = ctx.createConvolver()
  newConv.buffer = ir
  const newRevOut = ctx.createGain()
  newRevOut.gain.value = roomCfg.wet

  try { bus.rev.disconnect(oldConv) } catch { /* already gone */ }
  bus.rev.connect(newConv)
  newConv.connect(newRevOut)
  newRevOut.connect(bus.comp)

  const now = ctx.currentTime
  oldRevOut.gain.cancelScheduledValues(now)
  oldRevOut.gain.setValueAtTime(oldRevOut.gain.value, now)
  oldRevOut.gain.linearRampToValueAtTime(0, now + 0.3)

  bus.conv = newConv
  bus.revOut = newRevOut
  bus.room = room

  if (isLiveContext(ctx)) {
    const tailMs = (SOUND_DESIGN.rooms[oldRoom].seconds + 0.5) * 1000
    setTimeout(() => {
      try { oldConv.disconnect() } catch { /* already gone */ }
      try { oldRevOut.disconnect() } catch { /* already gone */ }
    }, tailMs)
  }
}

function hallIR(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  // Decaying noise that darkens as it fades: a cheap stone hall, slightly
  // different per side so wide sounds stay wide.
  const sr = ctx.sampleRate, len = Math.floor(sr * seconds)
  const b = ctx.createBuffer(2, len, sr)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    let smooth = 0
    for (let i = 0; i < len; i++) {
      const x = i / len
      smooth += (0.5 - 0.44 * x) * ((Math.random() * 2 - 1) - smooth)
      d[i] = smooth * Math.pow(1 - x, 2.4) * Math.min(1, i / (sr * 0.012))
    }
  }
  return b
}

/** `life` > 0 disconnects the voice after that many seconds (live playback only). */
function makeVoice(
  bus: Bus | null,
  group: SoundGroup,
  vol: number,
  life: number,
  key: string,
  opts: SynthOptions,
  stemsDest?: AudioNode,
): Voice {
  const variant =
    typeof opts.variant === 'number' && Number.isFinite(opts.variant)
      ? Math.max(0, Math.floor(opts.variant))
      : 0
  const gainDb =
    !stemsDest && typeof opts.gainDb === 'number' && Number.isFinite(opts.gainDb) ? opts.gainDb : 0
  const voiceVol = gainDb === 0 ? vol : vol * Math.pow(10, gainDb / 20)
  const pan =
    !stemsDest && typeof opts.pan === 'number' && Number.isFinite(opts.pan)
      ? Math.max(-1, Math.min(1, opts.pan))
      : 0
  const phone = !stemsDest && opts.phone === true

  const sfx = ac.createGain(); sfx.gain.value = voiceVol
  const rev = ac.createGain(); rev.gain.value = voiceVol
  const nodes: AudioNode[] = [sfx, rev]

  if (stemsDest) {
    const merger = ac.createChannelMerger(4)
    const sfxSplit = ac.createChannelSplitter(2)
    const revSplit = ac.createChannelSplitter(2)
    for (const node of [sfx, rev]) {
      node.channelCount = 2
      node.channelCountMode = 'explicit'
      node.channelInterpretation = 'speakers'
    }
    sfx.connect(sfxSplit)
    sfxSplit.connect(merger, 0, 0)
    sfxSplit.connect(merger, 1, 1)
    rev.connect(revSplit)
    revSplit.connect(merger, 0, 2)
    revSplit.connect(merger, 1, 3)
    merger.connect(stemsDest)
    nodes.push(sfxSplit, revSplit, merger)
  } else if (bus) {
    let dryTail: AudioNode = sfx
    if (pan !== 0) {
      const p = ac.createStereoPanner(); p.pan.value = pan
      dryTail.connect(p); dryTail = p; nodes.push(p)
    }
    if (phone) {
      const hp = F('highpass', SOUND_DESIGN.phone.lowCutHz, 0.7)
      const peak = F('peaking', SOUND_DESIGN.phone.punchHz, SOUND_DESIGN.phone.punchQ)
      peak.gain.value = SOUND_DESIGN.phone.punchDb
      dryTail.connect(hp); hp.connect(peak); dryTail = peak; nodes.push(hp, peak)
    }
    dryTail.connect(bus.groupSfx[group])

    let wetTail: AudioNode = rev
    if (pan !== 0 && SOUND_DESIGN.placement.width !== 0 && SOUND_DESIGN.placement.wetWidth !== 0) {
      const wetPan = Math.max(
        -1,
        Math.min(1, (pan * SOUND_DESIGN.placement.wetWidth) / SOUND_DESIGN.placement.width),
      )
      if (wetPan !== 0) {
        const wp = ac.createStereoPanner(); wp.pan.value = wetPan
        wetTail.connect(wp); wetTail = wp; nodes.push(wp)
      }
    }
    wetTail.connect(bus.groupRev[group])
  }

  const v: Voice = {
    sfx,
    rev,
    group,
    ctx: ac,
    rnd: seededRandom(cueSeed(key, variant)),
    variant,
    flavor: opts.flavor,
    nodes,
  }
  if (life > 0 && !stemsDest) {
    liveVoices.add(v)
    setTimeout(() => {
      liveVoices.delete(v)
      for (const n of nodes) {
        try { n.disconnect() } catch { /* already gone */ }
      }
    }, life * 1000)
  }
  return v
}

function duckOthers(
  ctx: BaseAudioContext,
  bus: Bus,
  sourceGroup: SoundGroup,
  holdFor: number,
  db: number,
): number {
  const now = ctx.currentTime
  const level = Math.pow(10, db / 20)
  const holdEnd = now + DUCK_ATTACK + holdFor

  for (const g of GROUPS) {
    if (g === sourceGroup) continue
    const oldUntil = bus.duckUntil[g]
    const oldLevel = bus.duckLevel[g]
    const params = [bus.groupSfx[g].gain, bus.groupRev[g].gain]

    if (now >= oldUntil) {
      bus.duckUntil[g] = holdEnd
      bus.duckLevel[g] = level
      for (const p of params) {
        p.cancelScheduledValues(now)
        p.setValueAtTime(p.value, now)
        p.linearRampToValueAtTime(level, now + DUCK_ATTACK)
        p.setValueAtTime(level, holdEnd)
        p.linearRampToValueAtTime(1, holdEnd + DUCK_RELEASE)
      }
    } else if (level < oldLevel) {
      const nextUntil = Math.max(oldUntil, holdEnd)
      bus.duckUntil[g] = nextUntil
      bus.duckLevel[g] = level
      for (const p of params) {
        p.cancelScheduledValues(now)
        p.setValueAtTime(p.value, now)
        p.linearRampToValueAtTime(level, now + DUCK_ATTACK)
        p.setValueAtTime(level, nextUntil)
        p.linearRampToValueAtTime(1, nextUntil + DUCK_RELEASE)
      }
    } else if (holdEnd > oldUntil) {
      bus.duckUntil[g] = holdEnd
      for (const p of params) {
        p.cancelScheduledValues(oldUntil)
        p.setValueAtTime(oldLevel, holdEnd)
        p.linearRampToValueAtTime(1, holdEnd + DUCK_RELEASE)
      }
    }
  }
  return holdEnd
}

function syncDuckAfterStop(ctx: BaseAudioContext): void {
  const bus = buses.get(ctx)
  if (!bus) return
  try {
    const now = ctx.currentTime
    for (const tg of GROUPS) {
      const oldUntil = bus.duckUntil[tg]
      if (oldUntil <= now) continue
      let nextUntil = 0
      for (const v of liveVoices) {
        if (v.ctx === ctx && v.group !== tg && v.duckUntil !== undefined && v.duckUntil > nextUntil) {
          nextUntil = v.duckUntil
        }
      }
      const params = [bus.groupSfx[tg].gain, bus.groupRev[tg].gain]
      if (nextUntil <= now) {
        bus.duckUntil[tg] = 0
        bus.duckLevel[tg] = 1
        for (const p of params) {
          p.cancelScheduledValues(now)
          p.setValueAtTime(p.value, now)
          p.linearRampToValueAtTime(1, now + DUCK_RELEASE)
        }
      } else if (nextUntil < oldUntil) {
        bus.duckUntil[tg] = nextUntil
        for (const p of params) {
          p.cancelScheduledValues(oldUntil)
          p.setValueAtTime(bus.duckLevel[tg], nextUntil)
          p.linearRampToValueAtTime(1, nextUntil + DUCK_RELEASE)
        }
      }
    }
  } catch { /* context gone */ }
}

/** Fade out and cut ringing synthesized sounds (all, or only one mixer group). */
export function stopSynth(group?: SoundGroup): void {
  const affectedContexts = new Set<BaseAudioContext>()
  for (const v of liveVoices) {
    if (group !== undefined && v.group !== group) continue
    liveVoices.delete(v)
    if (v.duckUntil !== undefined) {
      affectedContexts.add(v.ctx)
    }
    try {
      const now = v.sfx.context.currentTime
      for (const g of [v.sfx.gain, v.rev.gain]) {
        g.cancelScheduledValues(now)
        g.setValueAtTime(g.value, now)
        g.linearRampToValueAtTime(0, now + 0.06)
      }
      v.onStop?.(now + 0.07)
      setTimeout(() => {
        for (const n of v.nodes) {
          try { n.disconnect() } catch { /* already gone */ }
        }
      }, 100)
    } catch { /* context gone */ }
  }
  for (const ctx of affectedContexts) {
    syncDuckAfterStop(ctx)
  }
}

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

function G(v: number): GainNode { const g = ac.createGain(); g.gain.value = v; return g }

function O(type: OscillatorType, f: number, t0: number, t1: number): OscillatorNode {
  const o = ac.createOscillator()
  o.type = type; o.frequency.value = f
  o.start(t0); o.stop(t1)
  return o
}

function N(t0: number, t1: number): AudioBufferSourceNode {
  const s = ac.createBufferSource()
  s.buffer = buffersFor(ac).noise; s.loop = true
  s.start(t0, Math.random() * 1.5); s.stop(t1)
  return s
}

function F(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
  const b = ac.createBiquadFilter()
  b.type = type; b.frequency.value = f; b.Q.value = q
  return b
}

/** Fast attack, exponential decay. */
function perc(p: AudioParam, t: number, peak: number, decay: number, attack = 0.004): void {
  p.setValueAtTime(0.0001, t)
  p.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack)
  p.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, decay))
}

/** Attack, hold, release. */
function swell(p: AudioParam, t: number, att: number, peak: number, hold: number, rel: number): void {
  p.setValueAtTime(0, t)
  p.linearRampToValueAtTime(peak, t + att)
  p.setValueAtTime(peak, t + att + hold)
  p.linearRampToValueAtTime(0, t + att + hold + rel)
}

/** Send a node to the voice: `dry` straight, `wet` into the hall, `pan` -1..1. */
function out(node: AudioNode, v: Voice, dry: number, wet: number, pan = 0): void {
  let src: AudioNode = node
  if (pan) {
    const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan))
    node.connect(p); src = p
  }
  if (dry > 0) { const g = G(dry); src.connect(g); g.connect(v.sfx) }
  if (wet > 0) { const g = G(wet); src.connect(g); g.connect(v.rev) }
}

/** FM bell: a second sine bends the first one's pitch, and the bending fades. */
function bell(v: Voice, t: number, note: number, vol: number, dur: number, wet: number, k = 1, pan = 0, dry = 0.6, ratio?: number): void {
  const f = mtof(note) * k, r = ratio ?? (f > 1800 ? 1.4 : 3.01), end = t + dur + 0.1
  const car = O('sine', f, t, end), mod = O('sine', f * r, t, end)
  const depth = G(0)
  depth.gain.setValueAtTime(f * 2, t)
  depth.gain.exponentialRampToValueAtTime(f * 0.05 + 0.01, t + dur * 0.5)
  mod.connect(depth); depth.connect(car.frequency)
  const g = G(0); perc(g.gain, t, vol, dur); car.connect(g)
  out(g, v, dry, wet, pan)
}

/** A glass tick or a coin: a few inharmonic partials, very short. */
function ping(v: Voice, t: number, f: number, vol: number, pan = 0, wet = 0.25): void {
  const mix = G(1)
  for (const [r, a, d] of [[1, 1, 0.18], [1.53, 0.5, 0.12], [2.41, 0.3, 0.08]]) {
    const o = O('sine', f * r, t, t + d + 0.05), g = G(0)
    perc(g.gain, t, vol * a, d); o.connect(g); g.connect(mix)
  }
  out(mix, v, 0.8, wet, pan)
  noiseBurst(v, t, 'highpass', 6000, 0.7, vol * 0.4, 0.015, wet * 0.2, pan)
}

function noiseBurst(v: Voice, t: number, type: BiquadFilterType, f: number, q: number, vol: number, dur: number, wet: number, pan = 0): void {
  const n = N(t, t + dur + 0.05), fl = F(type, f, q), g = G(0)
  perc(g.gain, t, vol, dur)
  n.connect(fl); fl.connect(g)
  out(g, v, 0.8, wet, pan)
}

/** A filtered breath of air that swells and fades; `from` -> `to` sweeps its colour. */
function breath(v: Voice, t: number, dur: number, vol: number, from: number, to: number, wet: number, q = 1.2, pan = 0): void {
  const end = t + dur + 0.05
  const n = N(t, end), bp = F('bandpass', from, q)
  bp.frequency.setValueAtTime(from, t)
  bp.frequency.exponentialRampToValueAtTime(to, t + dur)
  const g = G(0); swell(g.gain, t, dur * 0.55, vol, 0, dur * 0.45)
  n.connect(bp); bp.connect(g)
  out(g, v, 0.7, wet, pan)
}

function thud(v: Voice, t: number, f0: number, f1: number, vol: number, dur: number): void {
  const o = O('sine', f0, t, t + dur + 0.05)
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.4)
  const g = G(0); perc(g.gain, t, vol, dur); o.connect(g)
  out(g, v, 0.9, 0.25)
  noiseBurst(v, t, 'lowpass', 900, 0.7, vol * 0.35, 0.06, 0.15)
}

export interface SlideStutter {
  at: number
  dur: number
  dip: number
}

export interface SlideOptions {
  rough?: number
  dark?: number
  panEnd?: number
  wet?: number
  stutters?: readonly SlideStutter[]
}

/** Stone dragging on stone: stick-slip grit through parallel bandpasses plus low body. */
function slide(
  v: Voice,
  t: number,
  dur: number,
  vol: number,
  f0: number,
  f1: number,
  pan = 0,
  opts?: SlideOptions,
): void {
  const end = t + dur + 0.1
  const nyq = ac.sampleRate * 0.45
  const safeF0 = Math.max(40, Math.min(nyq, f0))
  const safeF1 = Math.max(40, Math.min(nyq, f1))
  const rough = Math.max(0, Math.min(1, opts?.rough ?? 0.5))

  const gritSrc = ac.createBufferSource()
  gritSrc.buffer = buffersFor(ac).grit
  gritSrc.loop = true
  gritSrc.start(t, v.rnd() * 1.8)
  gritSrc.stop(end)

  // Gentle peak expansion so higher `rough` brings out stick-slip catches.
  const curve = new Float32Array(257)
  const norm = 1 + 0.25 * rough
  for (let i = 0; i < 257; i++) {
    const x = i / 128 - 1
    curve[i] = ((1 - 0.3 * rough) * x + 0.55 * rough * x * Math.abs(x)) / norm
  }
  const gritShape = ac.createWaveShaper()
  gritShape.curve = curve
  gritSrc.connect(gritShape)

  const bp1 = F('bandpass', safeF0, 1.4)
  bp1.frequency.setValueAtTime(safeF0, t)
  bp1.frequency.exponentialRampToValueAtTime(safeF1, t + dur)

  const f2Start = Math.min(nyq, safeF0 * 2.3)
  const f2End = Math.min(nyq, safeF1 * 2.3)
  const bp2 = F('bandpass', f2Start, 1.1)
  bp2.frequency.setValueAtTime(f2Start, t)
  bp2.frequency.exponentialRampToValueAtTime(f2End, t + dur)

  const hp = F('highpass', Math.min(nyq, 2500), 0.7)

  const gritScale = 0.55 + rough * 0.9
  const gBp1 = G(2.7 * gritScale)
  const gBp2 = G(1.45 * gritScale)
  const gHp = G(0.08 + rough * 0.34)
  gritShape.connect(bp1); bp1.connect(gBp1)
  gritShape.connect(bp2); bp2.connect(gBp2)
  gritShape.connect(hp); hp.connect(gHp)

  // Low body: a smooth stone groan (two slightly detuned low tones gliding with
  // the slide) instead of low-passed noise, which wobbles like a drum roll.
  const gBody = G(1)
  const lowA = Math.max(40, Math.min(120, safeF0 * 0.18))
  const lowB = Math.max(36, Math.min(120, safeF1 * 0.18))
  for (const det of [1, 1.017]) {
    const o = O('triangle', lowA * det, t, end)
    o.frequency.setValueAtTime(lowA * det, t)
    o.frequency.exponentialRampToValueAtTime(lowB * det, t + dur)
    const og = G(0.05); o.connect(og); og.connect(gBody)
  }
  const bodyNoise = N(t, end)
  const lp = F('lowpass', Math.min(nyq, 450), 0.6)
  const gNoise = G(0.3)
  bodyNoise.connect(lp); lp.connect(gNoise); gNoise.connect(gBody)

  const mix = G(1)
  gBp1.connect(mix)
  gBp2.connect(mix)
  gHp.connect(mix)
  gBody.connect(mix)

  const att = Math.min(0.06 + v.rnd() * 0.04, dur * 0.35)
  const rel = Math.min(0.15 + v.rnd() * 0.1, dur * 0.45)
  const hold = Math.max(0, dur - att - rel)
  const env = G(0)
  swell(env.gain, t, att, vol, hold, rel)

  let shaped: AudioNode = mix
  if (opts?.dark && opts.dark > 0) {
    const darkLp = F('lowpass', Math.min(nyq, opts.dark), 0.8)
    mix.connect(darkLp)
    shaped = darkLp
  }
  shaped.connect(env)

  const move = G(1)
  move.gain.setValueAtTime(1, t)
  let cursor = t
  while (cursor < t + dur) {
    cursor = Math.min(t + dur, cursor + 0.18 + v.rnd() * 0.24)
    move.gain.linearRampToValueAtTime(0.85 + v.rnd() * 0.3, cursor)
  }
  env.connect(move)

  let tail: AudioNode = move
  if (opts?.stutters?.length) {
    const stutterGain = G(1)
    stutterGain.gain.setValueAtTime(1, t)
    let prevEnd = t
    for (const s of opts.stutters) {
      const st = Math.max(prevEnd + 0.005, t + s.at * dur)
      const sEnd = Math.min(t + dur, st + s.dur)
      if (sEnd <= st + 0.015) continue
      const ramp = Math.min(0.01, (sEnd - st) * 0.25)
      const dip = Math.max(0.05, s.dip)
      stutterGain.gain.setValueAtTime(1, st)
      stutterGain.gain.linearRampToValueAtTime(dip, st + ramp)
      stutterGain.gain.setValueAtTime(dip, sEnd - ramp)
      stutterGain.gain.linearRampToValueAtTime(1, sEnd)
      prevEnd = sEnd
    }
    move.connect(stutterGain)
    tail = stutterGain
  }

  const wet = opts?.wet ?? 0.3
  if (opts?.panEnd !== undefined && opts.panEnd !== pan) {
    const p = ac.createStereoPanner()
    p.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t)
    p.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, opts.panEnd)), t + dur)
    tail.connect(p)
    out(p, v, 0.85, wet)
  } else {
    out(tail, v, 0.85, wet, pan)
  }
}

/** Stone on stone: delegates to `slide` at default roughness. */
function grind(v: Voice, t: number, dur: number, vol: number, f0: number, f1: number, pan = 0): void {
  slide(v, t, dur, vol, f0, f1, pan, { rough: 0.5 })
}

/** Sparse grains of falling grit after stone moves. */
function dust(v: Voice, t: number, dur: number, vol: number): void {
  for (let i = 0; i < 9; i++) {
    const tt = t + Math.random() * dur
    noiseBurst(v, tt, 'bandpass', rand(1500, 4000), 3, vol * rand(0.4, 1), rand(0.01, 0.03), 0.4, rand(-0.6, 0.6))
  }
}

/** Deep cinematic boom: a falling sine and a closing noise wash, saturated together. */
function boom(v: Voice, t: number, vol: number, dur: number, k: number, f0 = 72): void {
  const end = t + dur + 0.1
  const o = O('sine', f0 * k, t, end)
  o.frequency.setValueAtTime(f0 * k, t)
  o.frequency.exponentialRampToValueAtTime(22, t + 1.6)
  const g = G(0); perc(g.gain, t, vol, dur); o.connect(g)
  const n = N(t, end), lp = F('lowpass', 1800, 0.8)
  lp.frequency.setValueAtTime(1800, t)
  lp.frequency.exponentialRampToValueAtTime(260, t + 1.8) // ending higher avoids a fluttering low tail
  const g2 = G(0); perc(g2.gain, t, vol * 0.8, dur * 0.8); n.connect(lp); lp.connect(g2)
  const sh = ac.createWaveShaper(); sh.curve = buffersFor(ac).sat
  const m = G(1); g.connect(m); g2.connect(m); m.connect(sh)
  out(sh, v, 0.9, 0.6)
}

/** A rising saw and noise sweep that builds tension into an impact. */
function riser(v: Voice, t: number, dur: number, vol: number, f0: number, f1: number): void {
  const end = t + dur + 0.1
  const o = O('sawtooth', f0, t, end)
  o.frequency.setValueAtTime(f0, t)
  o.frequency.exponentialRampToValueAtTime(f1, t + dur)
  const lp = F('lowpass', 400, 1)
  lp.frequency.setValueAtTime(400, t)
  lp.frequency.exponentialRampToValueAtTime(6000, t + dur)
  const n = N(t, end), bp = F('bandpass', 800, 0.9)
  bp.frequency.setValueAtTime(800, t)
  bp.frequency.exponentialRampToValueAtTime(9000, t + dur)
  const g = G(0)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + dur)
  g.gain.linearRampToValueAtTime(0, t + dur + 0.08)
  const og = G(0.5)
  o.connect(lp); lp.connect(og); og.connect(g)
  n.connect(bp); bp.connect(g)
  out(g, v, 0.7, 0.5)
}

/** Electric crackle: a cluster of tiny bright snaps spread across the stereo field. */
function crackle(v: Voice, t: number, dur: number, vol: number, count = 14): void {
  for (let i = 0; i < count; i++) {
    const tt = t + Math.pow(Math.random(), 1.6) * dur
    noiseBurst(v, tt, 'highpass', rand(3500, 8000), 0.8, vol * rand(0.4, 1), rand(0.004, 0.018), 0.2, rand(-0.8, 0.8))
  }
}

/** A cloud of high glints in the hall: the tail of anything magical. */
function shimmer(v: Voice, t: number, dur: number, vol: number, k = 1, count = 18): void {
  const scale = [86, 88, 90, 93, 95, 98, 100, 102]
  for (let i = 0; i < count; i++) {
    const tt = t + Math.random() * dur
    const n = scale[Math.floor(Math.random() * scale.length)]
    const o = O('sine', mtof(n) * k, tt, tt + 0.5), g = G(0)
    perc(g.gain, tt, vol * rand(0.4, 1) * (1 - (tt - t) / (dur * 1.3)), rand(0.2, 0.45))
    o.connect(g)
    out(g, v, 0.25, 0.9, rand(-0.9, 0.9))
  }
}

/** Low basalt hum: a buzzing saw pair under a lowpass that trembles. */
function hum(v: Voice, t: number, dur: number, f: number, vol: number, open = 220, trem = 9): void {
  const end = t + dur + 0.1
  const sum = G(0.5), env = G(0)
  swell(env.gain, t, Math.min(0.15, dur * 0.2), vol, dur * 0.35, dur * 0.45)
  for (const m of [1, 1.006, 2]) O('sawtooth', f * m, t, end).connect(sum)
  const lp = F('lowpass', open, 1.5)
  const lfo = O('sine', trem, t, end), lg = G(open * 0.5)
  lfo.connect(lg); lg.connect(lp.frequency)
  sum.connect(lp); lp.connect(env)
  out(env, v, 0.8, 0.3)
}

/**
 * Choir pad: detuned saws per note, shaped by two vowel formants ("ah") with
 * a slow vibrato. This is the voice of Thils.
 */
function choir(v: Voice, t: number, notes: number[], att: number, hold: number, rel: number, vol: number, k = 1, wet = 0.9): void {
  const end = t + att + hold + rel + 0.1
  const src = G(1)
  const vib = O('sine', 5.1, t, end), vg = G(5)
  vib.connect(vg)
  notes.forEach((n, i) => {
    for (const det of [-7, 0, 7]) {
      const o = O('sawtooth', mtof(n) * k, t, end)
      o.detune.value = det + (i % 2 ? 3 : -3)
      vg.connect(o.detune)
      const g = G(0.18 / notes.length); o.connect(g); g.connect(src)
    }
  })
  const env = G(0); swell(env.gain, t, att, vol, hold, rel)
  const f1 = F('bandpass', 750, 4), f2 = F('bandpass', 1150, 5), f3 = F('lowpass', 2600, 0.7)
  const fg1 = G(1), fg2 = G(0.7)
  src.connect(f1); f1.connect(fg1); fg1.connect(env)
  src.connect(f2); f2.connect(fg2); fg2.connect(env)
  src.connect(f3); f3.connect(G(0.15)).connect(env)
  out(env, v, 0.45, wet, -0.25)
  out(env, v, 0.45, wet * 0.5, 0.25)
}

/** Brass-like chord: saw stacks whose lowpass opens on the attack, like a swell of horns. */
function brass(v: Voice, t: number, notes: number[], dur: number, vol: number, k = 1, att = 0.08): void {
  const end = t + dur + 0.1
  const sum = G(1)
  for (const n of notes) {
    for (const det of [-5, 5]) {
      const o = O('sawtooth', mtof(n) * k, t, end); o.detune.value = det
      const g = G(0.22 / notes.length); o.connect(g); g.connect(sum)
    }
  }
  const lp = F('lowpass', 300, 2)
  lp.frequency.setValueAtTime(300, t)
  lp.frequency.exponentialRampToValueAtTime(2800, t + att + 0.08)
  lp.frequency.exponentialRampToValueAtTime(1100, t + dur)
  const env = G(0); swell(env.gain, t, att, vol, Math.max(0, dur - att - 0.3), 0.3)
  sum.connect(lp); lp.connect(env)
  out(env, v, 0.7, 0.55, -0.15)
  out(env, v, 0.3, 0.2, 0.2)
}

/** One timpani hit: pitch-dropping sine body plus a soft mallet thump. */
function timpani(v: Voice, t: number, note: number, vol: number, k = 1): void {
  const f = mtof(note) * k
  const o = O('sine', f * 1.5, t, t + 1.3)
  o.frequency.setValueAtTime(f * 1.5, t)
  o.frequency.exponentialRampToValueAtTime(f, t + 0.06)
  const g = G(0); perc(g.gain, t, vol, 1.2); o.connect(g)
  const o2 = O('sine', f * 1.51, t, t + 0.6), g2 = G(0); perc(g2.gain, t, vol * 0.3, 0.5); o2.connect(g2)
  out(g, v, 0.85, 0.4); out(g2, v, 0.6, 0.3)
  noiseBurst(v, t, 'lowpass', 600, 0.8, vol * 0.5, 0.07, 0.2)
}

/** Warm low prayer bell: a stack of partials that ring long. */
function prayerBell(v: Voice, t: number, note: number, vol: number, k = 1, wet = 0.6): void {
  const f = mtof(note) * k, mix = G(1)
  for (const [r, a, d] of [[1, 1, 2.4], [2.0, 0.5, 1.7], [2.76, 0.35, 1.3], [5.4, 0.12, 0.6], [0.5, 0.4, 2.2]]) {
    const o = O('sine', f * r, t, t + d + 0.1), g = G(0)
    perc(g.gain, t, vol * a, d); o.connect(g); g.connect(mix)
  }
  noiseBurst(v, t, 'lowpass', 900, 0.7, vol * 0.35, 0.05, 0.2)
  out(mix, v, 0.6, wet)
}

/** Two tones sliding together into one: the sound of fusing. */
function converge(v: Voice, t: number, note: number, glide: number, dur: number, vol: number, k = 1): void {
  const f = mtof(note) * k, end = t + dur + 0.1
  const env = G(0); swell(env.gain, t, 0.05, vol, dur * 0.45, dur * 0.5)
  for (const [start, pan] of [[0.89, -0.6], [1.12, 0.6]]) {
    const o = O('triangle', f * start, t, end)
    o.frequency.setValueAtTime(f * start, t)
    o.frequency.exponentialRampToValueAtTime(f, t + glide)
    const p = ac.createStereoPanner()
    p.pan.setValueAtTime(pan, t); p.pan.linearRampToValueAtTime(0, t + glide)
    o.connect(p); p.connect(env)
  }
  out(env, v, 0.7, 0.6)
}

/** Coins spilling: quick clinks with slightly accelerating gaps. */
function coins(v: Voice, t: number, count: number, vol: number, k = 1, spread = 0.5): number {
  let tt = t
  for (let i = 0; i < count; i++) {
    ping(v, tt, rand(2600, 4800) * k, vol * rand(0.6, 1), rand(-spread, spread))
    tt += rand(0.035, 0.075)
  }
  return tt
}

/** Thunder: a crack, then a long low roll. */
function thunder(v: Voice, t: number, vol: number): void {
  crackle(v, t, 0.08, vol * 0.8, 8)
  const n = N(t, t + 2.4), lp = F('lowpass', 1400, 0.6)
  lp.frequency.setValueAtTime(1400, t)
  lp.frequency.exponentialRampToValueAtTime(120, t + 1.6)
  const g = G(0)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(vol, t + 0.03)
  g.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.5)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3)
  n.connect(lp); lp.connect(g)
  out(g, v, 0.8, 0.7)
}

const KIT = {
  G, O, N, F, perc, swell, out, bell, ping, noiseBurst, breath, thud, grind, slide,
  dust, boom, riser, crackle, shimmer, hum, mtof, ctx: () => ac,
}

export type SynthKit = typeof KIT

/* ------------------------------------------------------------------ */
/* Recipes (v = voice, t = start time, k = small random pitch factor) */
/* ------------------------------------------------------------------ */

const D_MAJ = [62, 66, 69, 74]

const RECIPES: Record<SynthKey, Recipe> = {
  ...stoneRecipes(KIT),
  ...trickRecipes(KIT),
  ...deepTrickRecipes(KIT),
  ...mapRecipes(KIT),

  // ---- Boon reveal ----

  // Cards sliding out across stone, one after another
  deal(v, t, k) {
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.12, pan = (i - 1) * 0.5
      breath(v, tt, 0.16, 0.16, 1100 * k, 2600 * k, 0.15, 1.4, pan)
      ping(v, tt + 0.13, 1900 * k, 0.025, pan, 0.1)
    }
  },

  // The room holding its breath as the screen dims
  dim(v, t, k) {
    breath(v, t, 0.8, 0.12, 900 * k, 260 * k, 0.5, 0.9)
    const o = O('sine', 55 * k, t, t + 1), g = G(0)
    swell(g.gain, t, 0.3, 0.12, 0.2, 0.45); o.connect(g)
    out(g, v, 0.9, 0.3)
  },

  // New: a glass tick and one small bell
  flipNew(v, t, k) {
    ping(v, t, 2400 * k, 0.05, 0, 0.15)
    bell(v, t + 0.01, 86, 0.09, 0.7, 0.3, k)
  },

  // Deepened (teal): two bells rising a fifth, a hint of shimmer
  flipDeepened(v, t, k) {
    ping(v, t, 2400 * k, 0.05, 0, 0.15)
    bell(v, t + 0.01, 81, 0.09, 0.8, 0.4, k, -0.2)
    bell(v, t + 0.09, 88, 0.08, 1.0, 0.45, k, 0.2)
    shimmer(v, t + 0.1, 0.4, 0.02, k, 5)
  },

  // Hidden (indigo): a veil drawn back, two low minor bells far away
  flipHidden(v, t, k) {
    breath(v, t, 0.7, 0.14, 2400 * k, 500 * k, 0.8, 1.6)
    bell(v, t, 74, 0.11, 1.8, 1.0, k, -0.25, 0.35)
    bell(v, t + 0.11, 77, 0.09, 2.0, 1.0, k, 0.25, 0.35)
    const o = O('sine', 73.4 * k, t, t + 1.4), g = G(0)
    swell(g.gain, t, 0.2, 0.12, 0.3, 0.8); o.connect(g)
    out(g, v, 0.8, 0.5)
  },

  // Fusion lead-in, timed to the two mini source cards (fuseTimeline.addFuseMerge):
  // each boon arrives with its own tone, left and right, they hover apart while
  // the cards drift, then both slide into one pitch as the cards rush together.
  fuseLead(v, t, k, span) {
    const S = span
    const compressed = S < 0.65
    const enter = compressed ? S * 0.3 / 0.65 : 0.3
    const rush = compressed ? S * 0.35 / 0.65 : 0.35
    const rushStart = t + S - rush, end = t + S
    const target = mtof(74) * k // the tone they become: D5
    const voices: [number, number, number][] = [[71, -0.7, 0], [78, 0.7, 0.05]] // B4 left, F#5 right
    for (const [note, pan, lag] of voices) {
      const t0 = t + Math.min(lag, enter * 0.5)
      const f = mtof(note) * k
      const p = ac.createStereoPanner()
      p.pan.setValueAtTime(pan, t0)
      p.pan.setValueAtTime(pan, rushStart)
      p.pan.linearRampToValueAtTime(0, end)
      const env = G(0)
      env.gain.setValueAtTime(0, t0)
      env.gain.linearRampToValueAtTime(0.5, t0 + enter)
      env.gain.setValueAtTime(0.5, rushStart)
      env.gain.exponentialRampToValueAtTime(1, end)
      env.gain.linearRampToValueAtTime(0, end + 0.07)
      const vib = O('sine', 5.2 + lag * 8, t0, end + 0.1), vg = G(f * 0.004)
      vib.connect(vg)
      for (const [type, mult, amp] of [['sine', 1, 0.07], ['triangle', 2, 0.025]] as const) {
        const o = O(type, f * mult, t0, end + 0.1)
        o.frequency.setValueAtTime(f * mult, rushStart)
        o.frequency.exponentialRampToValueAtTime(target * mult, end)
        vg.connect(o.frequency)
        const g = G(amp); o.connect(g); g.connect(env)
      }
      env.connect(p)
      out(p, v, 0.75, 0.45)
      // A small chime as each card appears
      bell(v, t0, note + 12, 0.035, 0.6, 0.5, k, pan, 0.5)
    }
    // Air rushing in as the cards collide
    breath(v, rushStart, rush, 0.1, 500 * k, 3200 * k, 0.4, 1)
  },

  // Fusion impact (blue), at the merge flash: the two tones are now one,
  // blooming into a full chord with a beating "atom" hum underneath
  flipFused(v, t, k) {
    const f = mtof(74) * k
    const env = G(0)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.linearRampToValueAtTime(0.14, t + 0.02)
    env.gain.setValueAtTime(0.14, t + 0.5)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 2.0)
    // The fused tone plus the chord it opens into (root below, fifth and octave above)
    for (const [mult, amp, delay] of [[1, 1, 0], [1.003, 0.6, 0], [0.5, 0.5, 0.05], [1.5, 0.35, 0.09], [2, 0.25, 0.13]]) {
      const o = O(mult === 1.5 ? 'triangle' : 'sine', f * mult, t + delay, t + 2.1), g = G(0)
      g.gain.setValueAtTime(0, t + delay)
      g.gain.linearRampToValueAtTime(amp, t + delay + 0.08)
      o.connect(g); g.connect(env)
    }
    out(env, v, 0.7, 0.7)
    thud(v, t, 150 * k, 45 * k, 0.35, 0.5)
    breath(v, t, 0.6, 0.12, 4200 * k, 500 * k, 0.6, 0.9) // the shockwave ring
    ;[86, 90, 93].forEach((n, i) => bell(v, t + 0.02 + i * 0.03, n, 0.05, 1.5, 0.7, k, (i - 1) * 0.5))
    shimmer(v, t + 0.15, 0.8, 0.025, k, 9)
  },

  // Evolution lead-in, timed to the charge-up (BoonRevealPlayer tremble,
  // evolveTimeline.addEvolveCharge cracks, the lightning bolt): a hum rises and
  // rattles faster as the card trembles, crackles spread with the cracks, and a
  // zap tears down the screen in the last 0.12 s as the bolt draws.
  evolveLead(v, t, k, span) {
    const S = span, end = t + S, strike = end - Math.min(0.12, S * 0.2)
    // Rising, rattling hum
    const sum = G(0.5)
    for (const m of [1, 1.008, 2]) {
      const o = O('sawtooth', 55 * m * k, t, end + 0.05)
      o.frequency.setValueAtTime(55 * m * k, t)
      o.frequency.exponentialRampToValueAtTime(116 * m * k, end)
      o.connect(sum)
    }
    const lp = F('lowpass', 140, 2.5)
    lp.frequency.setValueAtTime(140, t)
    lp.frequency.exponentialRampToValueAtTime(2200, end)
    const trem = G(1)
    const rattle = O('square', 20, t, end + 0.05), depth = G(0)
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(0.55, end)
    rattle.frequency.setValueAtTime(9, t)
    rattle.frequency.linearRampToValueAtTime(20, end)
    rattle.connect(depth); depth.connect(trem.gain)
    const env = G(0)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(0.3, strike)
    env.gain.linearRampToValueAtTime(0, end + 0.03)
    sum.connect(lp); lp.connect(trem); trem.connect(env)
    out(env, v, 0.8, 0.3)
    // Cracks: crackle that starts a quarter in and thickens toward the strike
    const crackStart = t + S * 0.25, crackSpan = strike - crackStart
    for (let i = 0; i < 26; i++) {
      const tt = crackStart + Math.sqrt(Math.random()) * crackSpan
      const grow = (tt - crackStart) / Math.max(0.01, crackSpan)
      noiseBurst(v, tt, 'highpass', rand(3000, 7000), 0.8, 0.05 + 0.12 * grow, rand(0.004, 0.015), 0.15, rand(-0.7, 0.7))
    }
    // The bolt: a tearing zap falling in pitch, with three snaps, landing on the flip
    const zap = N(strike, end + 0.04), bp = F('bandpass', 9000, 1.4)
    bp.frequency.setValueAtTime(9000, strike)
    bp.frequency.exponentialRampToValueAtTime(1400, end)
    const zg = G(0)
    zg.gain.setValueAtTime(0.0001, strike)
    zg.gain.exponentialRampToValueAtTime(0.45, end)
    zg.gain.linearRampToValueAtTime(0, end + 0.03)
    zap.connect(bp); bp.connect(zg)
    out(zg, v, 0.85, 0.3)
    const buzz = O('sawtooth', 140 * k, strike, end), bz = G(0)
    perc(bz.gain, strike, 0.06, end - strike)
    buzz.connect(bz); out(bz, v, 0.7, 0.2)
    for (const d of [0, 0.45, 0.8]) noiseBurst(v, strike + (end - strike) * d, 'highpass', 2500, 0.7, 0.3, 0.012, 0.1)
  },

  // Evolution impact (purple), when the bolt lands: a thunderclap, then a bell
  // cascade climbing out of it, with the card's electricity still fizzing
  flipEvolved(v, t, k) {
    noiseBurst(v, t, 'highpass', 1200, 0.6, 0.6, 0.07, 0.3)
    crackle(v, t, 0.1, 0.35, 18)
    boom(v, t, 0.55, 1.6, k, 64)
    thunder(v, t + 0.06, 0.32)
    ;[74, 78, 81, 86].forEach((n, i) => bell(v, t + 0.05, n, 0.05, 1.6, 0.6, k, (i - 1.5) * 0.3))
    ;[81, 83, 86, 88, 90, 93].forEach((n, i) => bell(v, t + 0.12 + i * 0.05, n, 0.05, 1.2, 0.7, k, (i / 5 - 0.5) * 1.4))
    crackle(v, t + 0.3, 0.9, 0.06, 10) // electric linger
    shimmer(v, t + 0.35, 1.1, 0.03, k, 14)
  },

  // Thils's touch, layered on any tier: a golden choir and a deep prayer bell
  accentThils(v, t, k) {
    choir(v, t, D_MAJ, 0.25, 0.55, 1.4, 0.32, k)
    prayerBell(v, t + 0.02, 50, 0.16, k, 0.8)
    bell(v, t + 0.3, 93, 0.035, 1.4, 1.0, k, 0.4, 0.2)
  },

  // Boon claimed: a short bright confirmation
  claimed(v, t, k) {
    bell(v, t, 86, 0.08, 0.5, 0.3, k, -0.15)
    bell(v, t + 0.07, 93, 0.07, 0.7, 0.35, k, 0.15)
  },

  // A hidden offer's condition met: rune hum and a chime
  conditionMet(v, t, k) {
    hum(v, t, 0.9, 73.4 * k, 0.16, 260, 7)
    bell(v, t + 0.05, 81, 0.08, 1.2, 0.6, k, -0.2)
    bell(v, t + 0.14, 86, 0.07, 1.3, 0.6, k, 0.2)
  },

  // ---- Dungeon ----

  // Stone columns grinding apart, a doorway opening, grit falling
  roomOpen(v, t, k) {
    grind(v, t, 1.3, 0.5, 260 * k, 420 * k, -0.2)
    grind(v, t + 0.05, 1.25, 0.25, 300 * k, 470 * k, 0.3)
    const o = O('sine', 48 * k, t, t + 1.7), g = G(0)
    swell(g.gain, t, 0.2, 0.35, 0.8, 0.5); o.connect(g)
    out(g, v, 0.9, 0.2)
    thud(v, t + 1.2, 110 * k, 45 * k, 0.5, 0.5)
    dust(v, t + 1.25, 0.7, 0.07)
  },

  // Boom, a thunder crack with the lightning, rising dread and a dark horn stab
  bossReveal(v, t, k) {
    boom(v, t, 1.0, 2.6, k)
    thunder(v, t + 0.45, 0.4)
    const end = t + 3.4, sum = G(0.3)
    for (const f of [36.7, 37.0, 55]) O('sawtooth', f * k, t, end).connect(sum)
    const lp = F('lowpass', 90, 1.2)
    lp.frequency.setValueAtTime(90, t)
    lp.frequency.exponentialRampToValueAtTime(900, t + 2.6)
    const g = G(0); swell(g.gain, t + 0.2, 2.3, 0.45, 0.1, 0.6)
    sum.connect(lp); lp.connect(g)
    out(g, v, 0.8, 0.4)
    // The name lands: a D minor horn stab with a tritone edge
    brass(v, t + 0.75, [38, 50, 53, 56], 1.6, 0.3, k, 0.05)
    timpani(v, t + 0.75, 38, 0.5, k)
  },

  // Deep sub drop, shattering glass/stone crack, and a slow ominous D minor swell
  bossPhase2(v, t, k) {
    // Deep sub drop
    const sub = O('sine', 55 * k, t, t + 1.85)
    sub.frequency.setValueAtTime(55 * k, t)
    sub.frequency.exponentialRampToValueAtTime(30 * k, t + 1.4)
    const subG = G(0); swell(subG.gain, t, 0.06, 0.65, 0.35, 1.35)
    sub.connect(subG)
    out(subG, v, 0.95, 0.2)

    // Sharp shattering crack: bright noise bursts, scattered detuned glass/bell hits, stone tail
    const crack = t + 0.15
    noiseBurst(v, crack, 'highpass', 3200, 0.7, 0.55, 0.06, 0.35)
    noiseBurst(v, crack + 0.025, 'highpass', 4800, 0.8, 0.35, 0.045, 0.3, -0.55)
    noiseBurst(v, crack + 0.06, 'highpass', 5600, 0.8, 0.28, 0.04, 0.3, 0.6)
    const shards = [
      [0, 93, 0.97, 0.055, 0.32, -0.75, 1.43],
      [0.03, 98, 1.03, 0.05, 0.28, 0.65, 1.71],
      [0.065, 89, 0.96, 0.045, 0.36, -0.35, 1.57],
      [0.1, 101, 1.04, 0.04, 0.26, 0.8, 1.41],
    ] as const
    for (const [dt, note, det, vol, dur, pan, ratio] of shards) {
      bell(v, crack + dt, note, vol, dur, 0.55, k * det, pan, 0.6, ratio)
    }
    thud(v, crack, 125 * k, 42 * k, 0.55, 0.45)
    dust(v, crack + 0.08, 0.75, 0.07)

    // Ominous D minor chord swell with a G# tritone edge, opening slowly
    const chordStart = t + 0.3, chordEnd = t + 3.0, sum = G(1)
    const notes = [38, 50, 53, 56, 57]
    for (const n of notes) {
      for (const det of [-6, 6]) {
        const o = O('sawtooth', mtof(n) * k, chordStart, chordEnd)
        o.detune.value = det
        const g = G(0.24 / notes.length); o.connect(g); g.connect(sum)
      }
    }
    const lp = F('lowpass', 140, 1.8)
    lp.frequency.setValueAtTime(140, chordStart)
    lp.frequency.exponentialRampToValueAtTime(1350, t + 1.7)
    lp.frequency.exponentialRampToValueAtTime(600, t + 2.9)
    const cg = G(0); swell(cg.gain, chordStart, 1.0, 0.38, 0.5, 1.1)
    sum.connect(lp); lp.connect(cg)
    out(cg, v, 0.7, 0.55, -0.15)
    out(cg, v, 0.3, 0.2, 0.2)

    timpani(v, t + 0.5, 38, 0.55, k)
  },

  // Resonant D major triumph chord with a timpani hit, then an echoing stone settle
  bossDefeated(v, t, k) {
    timpani(v, t, 38, 0.6, k)
    brass(v, t, [38, 50, 57, 62, 66, 69], 2.0, 0.32, k, 0.05)
    choir(v, t + 0.08, D_MAJ, 0.25, 0.9, 1.5, 0.26, k)
    thud(v, t + 1.35, 95 * k, 36 * k, 0.45, 0.55)
    grind(v, t + 1.45, 1.1, 0.22, 240 * k, 140 * k, -0.25)
    dust(v, t + 1.85, 0.9, 0.05)
  },

  // Low, hollow bell toll with a soft dark hum underneath
  playerDown(v, t, k) {
    prayerBell(v, t, 50, 0.15, k, 0.85)
    hum(v, t + 0.05, 2.4, 73.4 * k, 0.09, 150, 3.5)
  },

  // Eerie winding-maze shimmer: rising-then-falling detuned swirl and breathy noise fading away
  playerVanished(v, t, k) {
    breath(v, t, 1.3, 0.11, 550 * k, 2200 * k, 0.85, 1.5, -0.25)
    breath(v, t + 0.7, 1.6, 0.08, 2000 * k, 340 * k, 0.9, 1.4, 0.25)
    converge(v, t + 0.05, 62, 0.85, 1.7, 0.09, k)
    for (const [note, peakMult, endMult, pan0, pan1] of [[74, 1.12, 0.84, -0.65, 0.55], [77, 1.09, 0.79, 0.65, -0.55]] as const) {
      const f = mtof(note) * k
      const o = O('sine', f, t, t + 2.2)
      o.frequency.setValueAtTime(f, t)
      o.frequency.exponentialRampToValueAtTime(f * peakMult, t + 0.75)
      o.frequency.exponentialRampToValueAtTime(f * endMult, t + 2.15)
      const p = ac.createStereoPanner()
      p.pan.setValueAtTime(pan0, t)
      p.pan.linearRampToValueAtTime(pan1, t + 2.15)
      const g = G(0); swell(g.gain, t, 0.35, 0.045, 0.4, 1.4)
      o.connect(p); p.connect(g)
      out(g, v, 0.35, 0.95)
    }
    shimmer(v, t + 0.25, 1.6, 0.022, k, 12)
  },

  // Heavy descending basalt rumble fading to silence, ending on a quiet low D minor drone
  partyWipe(v, t, k) {
    boom(v, t, 0.75, 2.4, k, 68)
    const sub = O('sine', 62 * k, t, t + 3.2)
    sub.frequency.setValueAtTime(62 * k, t)
    sub.frequency.exponentialRampToValueAtTime(24 * k, t + 2.8)
    const subG = G(0); swell(subG.gain, t, 0.08, 0.5, 0.7, 2.3)
    sub.connect(subG)
    out(subG, v, 0.9, 0.3)
    grind(v, t + 0.08, 2.8, 0.38, 360 * k, 110 * k, -0.3)
    grind(v, t + 0.16, 2.7, 0.25, 390 * k, 120 * k, 0.3)
    thud(v, t + 0.25, 115 * k, 38 * k, 0.48, 0.5)
    thud(v, t + 0.95, 95 * k, 34 * k, 0.38, 0.5)
    thud(v, t + 1.85, 82 * k, 30 * k, 0.28, 0.45)
    dust(v, t + 1.1, 1.5, 0.05)

    const droneStart = t + 1.4, droneEnd = t + 4.35, sum = G(1)
    const notes = [38, 45, 50, 53]
    for (const n of notes) {
      for (const det of [-5, 5]) {
        const o = O('sawtooth', mtof(n) * k, droneStart, droneEnd)
        o.detune.value = det
        const g = G(0.2 / notes.length); o.connect(g); g.connect(sum)
      }
    }
    const lp = F('lowpass', 420, 1.0)
    lp.frequency.setValueAtTime(420, droneStart)
    lp.frequency.exponentialRampToValueAtTime(110, droneEnd - 0.05)
    const dg = G(0); swell(dg.gain, droneStart, 0.7, 0.12, 0.5, 1.7)
    sum.connect(lp); lp.connect(dg)
    out(dg, v, 0.5, 0.75, -0.15)
    out(dg, v, 0.3, 0.55, 0.15)
  },

  // ---- Loot, by the best item in the drop ----

  // Generic loot (no rarity known)
  loot(v, t, k, span) { RECIPES.lootUncommon(v, t, k, span) },

  // Common or trinket: a couple of coins
  lootCommon(v, t, k) {
    coins(v, t, 3, 0.08, k, 0.3)
  },

  // Uncommon: coins clatter and one chime
  lootUncommon(v, t, k) {
    const end = coins(v, t, 6, 0.09, k, 0.5)
    bell(v, end + 0.02, 86, 0.1, 1.0, 0.4, k)
  },

  // Rare: clatter, a rising two-bell arpeggio, sparkle
  lootRare(v, t, k) {
    const end = coins(v, t, 7, 0.1, k, 0.6)
    bell(v, end, 81, 0.11, 1.1, 0.45, k, -0.2)
    bell(v, end + 0.09, 88, 0.1, 1.3, 0.5, k, 0.2)
    shimmer(v, end + 0.1, 0.7, 0.03, k, 9)
  },

  // Very rare: horns swell under an octave bell run, a shimmering tail
  lootVeryRare(v, t, k) {
    const end = coins(v, t, 8, 0.1, k, 0.7)
    brass(v, end - 0.1, [50, 57, 62, 66], 1.4, 0.22, k, 0.25)
    ;[81, 86, 90, 93].forEach((n, i) => bell(v, end + i * 0.07, n, 0.09, 1.3, 0.55, k, (i / 3 - 0.5) * 1.2))
    shimmer(v, end + 0.2, 1.1, 0.035, k, 14)
  },

  // Legendary: a timpani roll into a resolving horn fanfare, choir and gold everywhere
  lootLegendary(v, t, k) {
    for (let i = 0; i < 9; i++) timpani(v, t + i * 0.07, 38, 0.12 + i * 0.04, k)
    const hit = t + 0.66
    timpani(v, hit, 38, 0.7, k)
    brass(v, hit, [45, 57, 61, 64, 69], 0.42, 0.32, k, 0.04)
    brass(v, hit + 0.42, [38, 50, 62, 66, 69, 74], 1.7, 0.36, k, 0.05)
    timpani(v, hit + 0.42, 38, 0.6, k)
    choir(v, hit + 0.42, [62, 66, 69, 74, 78], 0.3, 0.9, 1.4, 0.26, k)
    coins(v, hit + 0.42, 14, 0.09, k, 0.9)
    ;[74, 78, 81, 86, 90, 93, 98].forEach((n, i) => bell(v, hit + 0.5 + i * 0.06, n, 0.07, 1.6, 0.6, k, (i / 6 - 0.5) * 1.6))
    shimmer(v, hit + 0.6, 1.8, 0.04, k, 24)
  },

  // ---- Boons confirmed ----

  // Fusion finisher: two tones merge, beat against each other, then resolve to a chord
  fusionDone(v, t, k) {
    converge(v, t, 64, 0.7, 2.0, 0.2, k)
    const f = mtof(64) * k
    const beat = O('sine', f * 1.004, t + 0.6, t + 2.2), bg = G(0)
    swell(bg.gain, t + 0.6, 0.15, 0.1, 0.6, 0.8); beat.connect(bg)
    out(bg, v, 0.7, 0.6)
    const sub = O('sine', f / 2, t + 0.55, t + 2.2), sg = G(0)
    swell(sg.gain, t + 0.55, 0.2, 0.18, 0.6, 0.8); sub.connect(sg)
    out(sg, v, 0.9, 0.3)
    ;[76, 80, 83, 88].forEach((n, i) => bell(v, t + 0.7 + i * 0.04, n, 0.06, 1.6, 0.7, k, (i / 3 - 0.5) * 1.2))
    shimmer(v, t + 0.75, 0.9, 0.025, k, 10)
  },

  // Evolution finisher: power gathers, then blooms into a crystalline chord
  evolutionDone(v, t, k) {
    riser(v, t, 0.7, 0.18, 220 * k, 1760 * k)
    const hit = t + 0.68
    thud(v, hit, 110 * k, 38 * k, 0.55, 0.7)
    crackle(v, hit, 0.4, 0.2, 18)
    ;[79, 83, 86, 91, 95, 98].forEach((n, i) => bell(v, hit + i * 0.055, n, 0.07, 1.3, 0.65, k, (i / 5 - 0.5) * 1.6))
    const env = G(0)
    swell(env.gain, hit, 0.04, 0.05, 0.5, 1.0)
    for (const n of [67, 74, 79, 86]) {
      for (const d of [0, 5]) {
        const o = O('sine', mtof(n) * k, hit, hit + 1.7)
        o.detune.value = d; o.connect(env)
      }
    }
    out(env, v, 0.4, 0.9)
    shimmer(v, hit + 0.2, 1.2, 0.03, k, 14)
  },

  // Soft whisper, a turning page, a distant bell
  lore(v, t, k) {
    const n = N(t, t + 0.9), bp = F('bandpass', 2600 * k, 2.5)
    const lfo = O('sine', rand(3, 5), t, t + 0.9), lg = G(700)
    lfo.connect(lg); lg.connect(bp.frequency)
    const g = G(0); swell(g.gain, t, 0.25, 0.12, 0.2, 0.4)
    n.connect(bp); bp.connect(g)
    out(g, v, 0.6, 0.6)
    const p = N(t + 0.45, t + 0.85), hp = F('highpass', 1400)
    const flutter = G(0.5), fl = O('square', 28, t + 0.45, t + 0.85), flg = G(0.5)
    fl.connect(flg); flg.connect(flutter.gain)
    const pg = G(0); swell(pg.gain, t + 0.45, 0.08, 0.22, 0.05, 0.18)
    p.connect(hp); hp.connect(flutter); flutter.connect(pg)
    out(pg, v, 0.8, 0.3)
    bell(v, t + 0.85, 74, 0.08, 2.2, 1.0, k, 0, 0.25)
  },

  // ---- Spending ----

  // Quantum Basalts: a crystal chime over stone humming with charge
  spendBasalts(v, t, k) {
    bell(v, t, 93, 0.12, 1.0, 0.5, k)
    bell(v, t + 0.04, 100, 0.05, 0.7, 0.5, k)
    noiseBurst(v, t, 'highpass', 7000, 0.7, 0.12, 0.2, 0.3)
    hum(v, t, 1.1, 55 * k, 0.25)
  },

  // Devotions: a warm low bell, a quiet prayerful tone
  spendDevotions(v, t, k) {
    prayerBell(v, t, 55, 0.22, k)
    choir(v, t + 0.05, [55, 62], 0.3, 0.2, 0.9, 0.09, k, 0.8)
  },

  // ---- Thils's Vault and relics ----

  // The Vault opens: huge doors grind apart, light floods in, the choir rises
  vaultOpen(v, t, k) {
    grind(v, t, 2.1, 0.45, 160 * k, 300 * k, -0.55)
    grind(v, t + 0.04, 2.05, 0.45, 170 * k, 320 * k, 0.55)
    const o = O('sine', 41 * k, t, t + 2.4), g = G(0)
    swell(g.gain, t, 1.2, 0.4, 0.7, 0.4); o.connect(g)
    out(g, v, 0.9, 0.2)
    breath(v, t + 0.6, 1.5, 0.18, 400 * k, 5000 * k, 0.8, 0.8)
    const hit = t + 2.0
    boom(v, hit, 0.85, 2.4, k, 60)
    dust(v, hit + 0.05, 1.0, 0.08)
    choir(v, t + 1.1, [50, 62, 66, 69, 74, 76], 1.0, 1.6, 1.8, 0.34, k)
    brass(v, hit, [38, 50, 57, 62, 66, 69], 2.0, 0.32, k, 0.06)
    timpani(v, hit, 38, 0.6, k)
    ;[74, 78, 81, 86, 90, 93, 98, 102].forEach((n, i) => bell(v, hit + 0.15 + i * 0.08, n, 0.06, 1.8, 0.8, k, (i / 7 - 0.5) * 1.8))
    shimmer(v, hit + 0.2, 2.4, 0.045, k, 34)
  },

  // A relic claimed: Thils's choir, a dark-gold bell, a resonant hum and a prismatic climb
  relicClaimed(v, t, k) {
    choir(v, t, [50, 57, 62, 66, 69], 0.2, 0.8, 1.5, 0.28, k)
    bell(v, t, 62, 0.16, 2.4, 0.7, k, 0, 0.6, 2.0)
    hum(v, t, 1.8, 73.4 * k, 0.12, 300, 5)
    ;[74, 76, 78, 81, 83, 86, 88, 90].forEach((n, i) => bell(v, t + 0.25 + i * 0.07, n + 12, 0.04, 1.2, 0.8, k, Math.sin(i * 1.3) * 0.8))
    shimmer(v, t + 0.6, 1.5, 0.035, k, 18)
  },

  // A Dormant relic woken at the Shrine: a sleeping hum stirs and blooms into a chord
  relicWake(v, t, k) {
    const end = t + 1.4
    const sum = G(0.5)
    for (const m of [1, 1.007]) {
      const o = O('sawtooth', 55 * m * k, t, end)
      o.frequency.setValueAtTime(55 * m * k, t)
      o.frequency.exponentialRampToValueAtTime(73.4 * m * k, t + 1.2)
      o.connect(sum)
    }
    const lp = F('lowpass', 120, 3)
    lp.frequency.setValueAtTime(120, t)
    lp.frequency.exponentialRampToValueAtTime(2400, t + 1.2)
    const env = G(0)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(0.3, t + 1.15)
    env.gain.linearRampToValueAtTime(0, t + 1.3)
    sum.connect(lp); lp.connect(env)
    out(env, v, 0.8, 0.4)
    crackle(v, t + 0.4, 0.8, 0.08, 10)
    const hit = t + 1.2
    thud(v, hit, 90 * k, 40 * k, 0.45, 0.6)
    choir(v, hit, D_MAJ, 0.08, 0.7, 1.4, 0.3, k)
    ;[74, 81, 86, 90].forEach((n, i) => bell(v, hit + i * 0.05, n, 0.08, 1.6, 0.7, k, (i / 3 - 0.5) * 1.2))
    shimmer(v, hit + 0.15, 1.3, 0.04, k, 18)
  },

  // ---- Run & room cues ----

  // Party escapes with its loot: warm rising D major brass, golden chimes and coins
  extractSuccess(v, t, k) {
    breath(v, t, 0.55, 0.07, 420 * k, 1800 * k, 0.45, 1.0)
    brass(v, t + 0.04, [50, 57, 62, 66], 0.7, 0.19, k, 0.16)
    brass(v, t + 0.5, [50, 57, 62, 66, 69, 74], 1.7, 0.27, k, 0.22)
    coins(v, t + 0.35, 5, 0.08, k, 0.55)
    ;[74, 78, 81, 86, 90].forEach((n, i) => bell(v, t + 0.55 + i * 0.1, n, 0.07, 1.35, 0.6, k, (i / 4 - 0.5) * 1.2))
    shimmer(v, t + 0.8, 1.1, 0.025, k, 10)
  },

  // Legendary boss cleared: timpani roll into full D major brass, choir, rising shimmer and gold chimes
  fullClear(v, t, k) {
    for (let i = 0; i < 4; i++) timpani(v, t + i * 0.09, 38, 0.22 + i * 0.08, k)
    brass(v, t, [50, 57, 62, 66], 0.55, 0.24, k, 0.12)
    const hit = t + 0.45
    timpani(v, hit, 38, 0.68, k)
    prayerBell(v, hit, 50, 0.14, k, 0.7)
    brass(v, hit, [38, 50, 57, 62, 66, 69, 74], 2.7, 0.36, k, 0.12)
    choir(v, hit + 0.1, [50, 62, 66, 69, 74, 78], 0.45, 1.5, 1.8, 0.32, k)
    breath(v, hit + 0.1, 1.6, 0.12, 600 * k, 4200 * k, 0.75, 0.9)
    coins(v, hit + 0.25, 10, 0.085, k, 0.8)
    ;[74, 78, 81, 86, 88, 90, 93, 98, 102].forEach((n, i) => bell(v, hit + 0.2 + i * 0.09, n, 0.07, 1.9, 0.75, k, (i / 8 - 0.5) * 1.6))
    shimmer(v, hit + 0.3, 1.2, 0.03, k, 14)
    shimmer(v, hit + 1.1, 1.8, 0.042, k, 20)
  },

  // Safe room entered: calm major-9th chime in D over a soft breath of air
  reprieve(v, t, k) {
    breath(v, t, 1.3, 0.09, 1400 * k, 420 * k, 0.75, 1.1)
    ;[74, 78, 81, 88].forEach((n, i) => bell(v, t + 0.08 + i * 0.11, n, 0.06, 1.6, 0.75, k, (i / 3 - 0.5) * 0.8, 0.45))
  },

  // Closing Ring tightens: rising stone scrape locking into a low thud and grit
  ringAdvance(v, t, k) {
    grind(v, t, 0.95, 0.44, 220 * k, 640 * k, -0.25)
    grind(v, t + 0.05, 0.9, 0.22, 260 * k, 720 * k, 0.25)
    thud(v, t + 0.92, 105 * k, 38 * k, 0.58, 0.45)
    noiseBurst(v, t + 0.92, 'highpass', 2600, 0.7, 0.2, 0.04, 0.12)
    dust(v, t + 0.95, 0.5, 0.06)
  },

  // Fortune Die spent: bouncing clicks slowing on stone, ending with a bright crystal ping
  fortuneDie(v, t, k) {
    const bounces = [0, 0.045, 0.1, 0.17, 0.26, 0.37]
    bounces.forEach((dt, i) => {
      const decay = 1 - i * 0.08, pan = rand(-0.35, 0.35)
      noiseBurst(v, t + dt, 'bandpass', rand(1800, 3200) * k, 2.2, 0.16 * decay, 0.018, 0.2, pan)
      ping(v, t + dt, rand(1400, 2200) * k, 0.045 * decay, pan, 0.15)
    })
    ping(v, t + 0.48, mtof(98) * k, 0.085, 0, 0.35)
    bell(v, t + 0.48, 98, 0.035, 0.42, 0.35, k)
  },
}

/** How long each recipe rings, in seconds. */
const LENGTH: Partial<Record<SynthKey, number>> = {
  ...STONE_LENGTH,
  ...TRICK_LENGTH,
  ...DEEP_TRICK_LENGTH,
  ...MAP_LENGTH,
  deal: 0.8, dim: 1.2, flipNew: 1, flipDeepened: 1.3, flipHidden: 2.4, fuseLead: 0.4, flipFused: 2.3, evolveLead: 0.4, flipEvolved: 2.6,
  accentThils: 2.6, claimed: 1, conditionMet: 1.6, roomOpen: 2.2, bossReveal: 3.6, bossPhase2: 3.2, bossDefeated: 3.5,
  playerDown: 3, playerVanished: 2.5, partyWipe: 4.5,
  lootCommon: 0.6, lootUncommon: 1.6, lootRare: 2, lootVeryRare: 2.6, lootLegendary: 4.6,
  fusionDone: 2.4, evolutionDone: 2.8, lore: 3.2, spendBasalts: 1.4, spendDevotions: 2.6,
  vaultOpen: 6, relicClaimed: 3, relicWake: 3.4,
  extractSuccess: 3, fullClear: 5, reprieve: 2.5, ringAdvance: 1.6, fortuneDie: 1,
}
