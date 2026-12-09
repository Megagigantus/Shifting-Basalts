import soundDesignData from '../data/sound-design.json'

/** Room sizes supported by the shared hall reverb. */
export const ROOM_SIZES = ['small', 'medium', 'large', 'arena'] as const

export type RoomSize = (typeof ROOM_SIZES)[number]

export interface RoomEcho {
  seconds: number
  wet: number
}

export interface SoundDesign {
  rooms: Record<RoomSize, RoomEcho>
  defaultRoom: RoomSize
  placement: {
    width: number
    wetWidth: number
    falloffDb: number
  }
  phone: {
    lowCutHz: number
    punchHz: number
    punchDb: number
    punchQ: number
  }
  jitter: {
    pitch: number
    timeMs: number
  }
  variants: Record<string, number>
}

export const SOUND_DESIGN: SoundDesign = soundDesignData as SoundDesign

/** Map a dungeon room view to its hall reverb size. */
export function roomSizeOf(view: { kind?: string; size?: string } | null | undefined): RoomSize {
  if (view?.kind === 'boss') return 'arena'
  const size = view?.size
  if (size === 'small' || size === 'medium' || size === 'large') return size
  return SOUND_DESIGN.defaultRoom
}

/** Clamp a raw variant count to an integer in 1..8 (default 1). */
export function clampVariantCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1
  return Math.min(8, Math.max(1, Math.floor(value)))
}

/** Number of seeded variants configured for `key` (1..8, default 1). */
export function variantCount(key: string): number {
  const raw = Object.hasOwn(SOUND_DESIGN.variants, key) ? SOUND_DESIGN.variants[key] : undefined
  return clampVariantCount(raw)
}

/** Pick a uniform variant index in `[0, count)`, avoiding `last` when count > 1. */
export function pickVariant(
  key: string,
  last: number | undefined,
  random: () => number = Math.random,
): number {
  const count = variantCount(key)
  if (count <= 1) return 0
  const r = Math.max(0, Math.min(0.9999999999999999, random()))
  const validLast =
    typeof last === 'number' && Number.isInteger(last) && last >= 0 && last < count
  if (!validLast) return Math.floor(r * count)
  let idx = Math.floor(r * (count - 1))
  if (idx >= last) idx += 1
  return idx
}

/** Deterministic PRNG (mulberry32) returning values in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Stable 32-bit FNV-1a hash combining a cue key and variant index. */
export function cueSeed(key: string, variant: number): number {
  let h = 2166136261
  const input = `${key}\0${variant | 0}`
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Stereo pan (-1..1) and distance attenuation (dB) for a square on a `squares` x `squares` board. */
export function placementFor(
  x: number,
  y: number,
  squares: number,
): { pan: number; gainDb: number } {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(squares) || squares < 1) {
    return { pan: 0, gainDb: 0 }
  }
  const { width, falloffDb } = SOUND_DESIGN.placement
  const rawPan = width * ((2 * (x + 0.5)) / squares - 1)
  const pan = Math.max(-1, Math.min(1, rawPan))

  const half = squares / 2
  const dist = Math.hypot(x + 0.5 - half, y + 0.5 - half)
  const halfDiag = Math.hypot(half, half)
  const d = Math.min(1, dist / halfDiag)
  const gainDb = -falloffDb * d

  return {
    pan: pan === 0 ? 0 : pan,
    gainDb: gainDb === 0 ? 0 : gainDb,
  }
}

/** True on touch/coarse-pointer devices whose shorter screen side is under 820 px. */
export function isPhoneDevice(
  win: Pick<Window, 'matchMedia' | 'screen'> | undefined = globalThis.window,
): boolean {
  try {
    if (!win || typeof win.matchMedia !== 'function' || !win.screen) return false
    if (!win.matchMedia('(pointer: coarse)').matches) return false
    const w = win.screen.width
    const h = win.screen.height
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false
    return Math.min(w, h) < 820
  } catch {
    return false
  }
}
