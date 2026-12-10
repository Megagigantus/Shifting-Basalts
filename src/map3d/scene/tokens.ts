// Creature portrait tokens on the 3D battle map: pure deterministic spec
// builder (tokenSpecs) and Three.js upright portrait discs on bevelled round
// basalt bases with mine/honor rings, Bloodied/Down markers, and move hops.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { artUrl, phase2ArtId, type ArtKind } from '../../art'
import map3dData from '../../data/map-3d.json'
import { dims } from '../../rules/battleMap'
import type { ShiftStamp } from '../../rules/rooms'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'
import { wardenAsCreature, type CreatureBody } from './creatureBody'
import { defaultQuality, qualityTier, type QualityLevel } from './quality'
import { buildWarden, WARDEN, type WardenBody } from './warden'
import { WARDSTONE_BUILDERS, type WardstoneBuilderName } from './wardstones'

export const TOKEN_KINDS = ['player', 'summon', 'enemy', 'boss'] as const
export type TokenKind = (typeof TOKEN_KINDS)[number]

export const TOKEN_FAMILY_EFFECTS = ['none', 'fade', 'echo', 'gateLight', 'shimmer', 'petals'] as const
export type TokenFamilyEffect = (typeof TOKEN_FAMILY_EFFECTS)[number]

export type RgbColor = [number, number, number]

export interface FamilyNoneConfig {
  color: RgbColor
  glow: number
  effect: 'none'
}

export interface FamilyFadeConfig {
  color: RgbColor
  glow: number
  effect: 'fade'
  minOpacity: number
  period: number
  slip: number
}

export interface FamilyEchoConfig {
  color: RgbColor
  glow: number
  effect: 'echo'
  pale: number
  runeColor: RgbColor
  runeStrength: number
  period: number
}

export interface FamilyGateLightConfig {
  color: RgbColor
  glow: number
  effect: 'gateLight'
  lightColor: RgbColor
  intensity: number
  distance: number
}

export interface FamilyShimmerConfig {
  color: RgbColor
  glow: number
  effect: 'shimmer'
  amount: number
  speed: number
}

export interface FamilyPetalsConfig {
  color: RgbColor
  glow: number
  effect: 'petals'
  count: number
  petalColor: RgbColor
  petalSize: number
  fallHeight: number
  speed: number
  warmLightColor: RgbColor
  intensity: number
  distance: number
}

export type FamilyEffectConfig =
  | FamilyNoneConfig
  | FamilyFadeConfig
  | FamilyEchoConfig
  | FamilyGateLightConfig
  | FamilyShimmerConfig
  | FamilyPetalsConfig

export interface TokensConfig {
  baseRadius: number
  baseHeight: number
  baseTone: number
  cardHeight: number
  cardLift: number
  rimWidth: number
  portraitBrightness: number
  portraitContrast: number
  cardEmissive: number
  haloOpacity: number
  kindRim: Record<TokenKind, RgbColor>
  outlineOnly: Record<string, { path: [number, number][] }>
  outlineWidth: number
  outlineFillOpacity: number
  outlineGlowPx: number
  maxGateLights: number
  families: Record<string, FamilyEffectConfig>
  mineColor: RgbColor
  honorGold: [number, number, number, number, number]
  honorGreen: RgbColor
  honorBlue: RgbColor
  bloodiedColor: RgbColor
  downColor: RgbColor
  downTilt: number
  ghostTint: RgbColor
  ghostOpacity: number
  ghostRingColor: RgbColor
  hpHigh: RgbColor
  hpLow: RgbColor
  hpTrack: RgbColor
  hpRingWidth: number
  hpRingGap: number
  hopMs: number
  hopHeight: number
  /** A token whose picture changes (phase 2 portrait, form swap) turns edge-on, swaps and turns back over `seconds`, with a rim flash of `flashPeak`. */
  portraitSwap: { seconds: number; flashPeak: number }
  /** Squares a wall-fused boss's card is moved back toward the nearest wall (never so far that its top touches the wall stone). */
  wallFusedSetback: number
  /** How far (degrees) a wall-fused boss's card leans back from the play camera; small, so the card stands clear of the wall. */
  wallFusedLeanDeg: number
  /** Squares of open air kept between the top of a wall-fused card and the wall stone. */
  wallFusedClearance: number
  /** Soft contact shadow under a wall-fused boss's round base: opacity 0 to 1 and radius as a share of the base's radius. */
  wallFusedShadowOpacity: number
  wallFusedShadowRadius: number
  /** Widest a wall-fused boss's drum may be, as a share of its card's half-width (so card and base read as one piece). */
  wallFusedBaseMax: number
  /** Emissive share of the fused drum's stone colour: lifts the drum out of the wall's shadow so it reads as lit basalt. */
  wallFusedBaseLift: number
  /** The broken cluster of short hex basalt column stubs that stands around a wall-fused boss's drum (see tokens._note). */
  wallFusedPlinth: WallFusedPlinthConfig
  /** The ground shade on a wall-fused card's lower edge: a smooth darkening ramp toward `color` over `height` of the card. */
  cardGroundShade: { height: number; strength: number; color: RgbColor }
  /** A soft additive floor glow in the token's family colour under these kinds of token (off at Low quality when lowOff). */
  floorGlow: { kinds: TokenKind[]; radius: number; maxRadius: number; opacity: number; lowOff: boolean }
  markerSize: number
  markerMinPx: number
}

/** The broken cluster of short hex basalt column stubs around a wall-fused boss's drum (map-3d.json tokens.wallFusedPlinth; ranges are [min, max]). */
export interface WallFusedPlinthConfig {
  columns: number
  radius: [number, number]
  height: [number, number]
  arc: number
  ring: [number, number]
  frontRaise: number
  tone: number
  chamfer: number
  cardSink: number
}

export const TOKENS = map3dData.tokens as unknown as TokensConfig

/** The Wardstone stone step animation tuning (map-3d.json stoneStep; seconds and world units). */
export interface StoneStepConfig {
  sinkSec: number
  holdSec: number
  riseSec: number
  extraDepth: number
  overshoot: number
  columnDip: number
  columnLift: number
  dust: boolean
}

export const STONE_STEP = map3dData.stoneStep as unknown as StoneStepConfig

export interface TokenHonor {
  gold: 0 | 1 | 2 | 3 | 4 | 5
  green: boolean
  blue: boolean
}

export interface TokenSpec {
  key: string
  kind: TokenKind
  square: { x: number; y: number }
  footprint: { w: number; h: number }
  centre: [number, number, number]
  baseRadius: number
  art: string | null
  fallback: string
  label: string
  family: string | null
  outlineOnly: boolean
  outlinePath: [number, number][] | null
  mine: boolean
  honor: TokenHonor
  state: 'bloodied' | 'down' | null
  hidden: boolean
  hpPct?: number
  /** Hovering creatures only: squares the card floats above the floor base ring (map-3d.json tokenLift). */
  lift?: number
  /** Wall-fused bosses only: how far (world units) the card is moved back toward the nearest wall (map-3d.json tokenWallFused). */
  wallFused?: { dx: number; dz: number }
}

export interface TokensOptions {
  onLoad?: () => void
}

const CREATURE_KIND_SET = new Set<string>(TOKEN_KINDS)
const STANDEES_LEAN = map3dData.standees as unknown as {
  cardLean: number
  flatLean: number
  topPitchDeg: number
}

/** One enabled builtCreatures entry (map-3d.json builtCreatures), ready to build. */
export interface BuiltCreatureConfig {
  builder: 'warden' | WardstoneBuilderName
  minQuality: QualityLevel
  bossId: string | null
  /** How much bigger than its footprint the body is drawn so it reads at play distance (map-3d.json builtCreatures playScale; 1 = footprint size). */
  playScale: number
  /** Whether the body also shows in the top camera (otherwise the portrait card stands in there). */
  topViewBody: boolean
}

const QUALITY_RANK: Record<QualityLevel, number> = { low: 0, medium: 1, high: 2 }

/** Parse the builtCreatures data: only enabled entries with a known builder and real art are kept, keyed by art URL. */
export function parseBuiltCreatures(
  raw: unknown,
  hasBuilder: (name: string) => boolean,
  urlFor: (artKey: string) => string | null,
): Map<string, BuiltCreatureConfig> {
  const map = new Map<string, BuiltCreatureConfig>()
  if (!raw || typeof raw !== 'object') return map
  for (const [artKey, val] of Object.entries(raw as Record<string, unknown>)) {
    if (artKey === '_note' || !val || typeof val !== 'object') continue
    const cfg = val as {
      builder?: unknown
      enabled?: unknown
      minQuality: QualityLevel
      playScale?: number
      topViewBody?: unknown
    }
    if (cfg.enabled !== true) continue
    if (typeof cfg.builder !== 'string' || !hasBuilder(cfg.builder)) continue
    const url = urlFor(artKey)
    if (!url) continue
    const sep = artKey.indexOf(':')
    map.set(url, {
      builder: cfg.builder as BuiltCreatureConfig['builder'],
      minQuality: cfg.minQuality,
      bossId: artKey.slice(0, sep) === 'bosses' ? artKey.slice(sep + 1) : null,
      playScale: cfg.playScale ?? 1,
      topViewBody: cfg.topViewBody === true,
    })
  }
  return map
}

/** The built body config to use now, or null when the creature stays a portrait card (no body, suppressed, below its quality, or top view without topViewBody). */
export function pickBuiltCreature(
  cfg: BuiltCreatureConfig | null | undefined,
  quality: QualityLevel,
  topView: boolean,
  bodiesSuppressed: boolean,
): BuiltCreatureConfig | null {
  if (!cfg || bodiesSuppressed) return null
  if (QUALITY_RANK[quality] < QUALITY_RANK[cfg.minQuality]) return null
  if (topView && !cfg.topViewBody) return null
  return cfg
}

const BUILT_CREATURES_BY_URL = parseBuiltCreatures(
  map3dData.builtCreatures,
  (name) => name === 'warden' || typeof (WARDSTONE_BUILDERS as Record<string, unknown>)[name] === 'function',
  (artKey) => {
    const sep = artKey.indexOf(':')
    if (sep <= 0) return null
    return artUrl(artKey.slice(0, sep) as ArtKind, artKey.slice(sep + 1))
  },
)

function builtCreatureFor(
  art: string | null,
  quality: QualityLevel,
  topView: boolean,
  bodiesSuppressed: boolean,
): BuiltCreatureConfig | null {
  if (!art) return null
  return pickBuiltCreature(BUILT_CREATURES_BY_URL.get(art), quality, topView, bodiesSuppressed)
}

/** The art URLs for an art key "<folder>:<file>", its phase 2 art included (empty when there is no such art). */
function artKeyUrls(artKey: string): string[] {
  const sep = artKey.indexOf(':')
  if (sep <= 0) return []
  const folder = artKey.slice(0, sep) as ArtKind
  const file = artKey.slice(sep + 1)
  const urls: string[] = []
  for (const id of [file, phase2ArtId(file)]) {
    const url = artUrl(folder, id)
    if (url) urls.push(url)
  }
  return urls
}

/** Squares a hovering boss's card floats above its floor ring, by art URL (map-3d.json tokenLift, phase 2 art included). */
const TOKEN_LIFT_BY_URL = (() => {
  const map = new Map<string, number>()
  const raw = map3dData.tokenLift as unknown as Record<string, unknown> | undefined
  if (!raw || typeof raw !== 'object') return map
  for (const [artKey, val] of Object.entries(raw)) {
    if (artKey === '_note' || typeof val !== 'number' || !(val > 0)) continue
    for (const url of artKeyUrls(artKey)) map.set(url, val)
  }
  return map
})()

/** Art URLs of bosses fused into a wall (map-3d.json tokenWallFused, phase 2 art included). */
const TOKEN_WALL_FUSED_URLS = (() => {
  const set = new Set<string>()
  const raw = (map3dData as unknown as { tokenWallFused?: unknown }).tokenWallFused
  if (!Array.isArray(raw)) return set
  for (const artKey of raw) {
    if (typeof artKey !== 'string') continue
    for (const url of artKeyUrls(artKey)) set.add(url)
  }
  return set
})()

const BASE_RADIAL_SEGMENTS = 32
const BASE_BEVEL = 0.94
const BASE_DRUM_SHARE = 0.78
const BASE_CHAMFER_SHARE = 1 - BASE_DRUM_SHARE
const BASE_ROUGHNESS = 0.92
const BASE_METALNESS = 0.02
const STEM_RADIAL_SEGMENTS = 12
const STEM_RADIUS = 0.04
const STEM_OVERLAP = 0.015
const SIDE_BAND_RADIUS_MULT = 1.004
const SIDE_BAND_HEIGHT_SHARE = 0.36
const SIDE_BAND_Y_SHARE = 0.4
const TOP_FAMILY_RING_WIDTH_SHARE = 0.04
const TOP_FAMILY_RING_GLOW_MULT = 0.55
const HALO_RADIUS = 0.62
const HALO_TEX_SIZE = 128
const HALO_Z_OFFSET = -0.005
const BADGE_TEX_SIZE = 128
const BADGE_RENDER_ORDER = 50
const BADGE_OFFSET_X = 0.36
const BADGE_OFFSET_Y = 0.86
const BADGE_OFFSET_Z = 0.02
const CARD_EMISSIVE_CEILING = 0.85
const INNER_RIM_LINE_COLOR = '#0a0c10'
const DOWN_DISC_COLOR = '#14161c'
const DEFAULT_VIEWPORT_HEIGHT = 600
const RING_RADIAL_SEGMENTS = 40
const RING_LIFT = 0.012
const CARD_TEX_SIZE = 256
const ALPHA_TEST = 0.4
const TRANSPARENT_ALPHA_TEST = 0.02
const BLOODIED_TINT_MIX = 0.35
const OUTLINE_TINT_MIX = 0.45
const OUTLINE_HIGHLIGHT_MIX = 0.65
export const TOKEN_RENDER_ORDER = 12
export const GHOST_RENDER_ORDER = 13
const GHOST_DASH_COUNT = 12
const GHOST_DASH_FILL = 0.55
const GHOST_RING_LIFT = 0.002
const HP_TRACK_LIFT = 0.002
const HP_ARC_LIFT = 0.004
const HP_TRACK_OPACITY = 0.18
const HP_ARC_OPACITY = 0.92
const HP_ARC_SEGMENTS = 48
const LIFT_RING_WIDTH_SHARE = 0.08
const LIFT_RING_OPACITY = 0.4
const LIFT_STEM_RADIUS = 0.03
const LIFT_STEM_OPACITY = 0.4
const LIFT_STEM_COLOR: RgbColor = [0.86, 0.9, 1]
const LIFT_SHADOW_RADIUS_SHARE = 1.05
const LIFT_SHADOW_OPACITY = 0.38
const LIFT_SHADOW_LIFT = 0.006
const WALL_FUSED_RIM_OPACITY = 0.8
const FUSED_RIM_GAP = 1.01
const NO_OFFSET = { dx: 0, dz: 0 }
const FUSED_PLINTH_NAME = 'wall-fused-plinth'
const FUSED_PLINTH_SEED_SALT = 0x5011ed7
const FUSED_PLINTH_MAX_LEAN_DEG = 6
const FUSED_PLINTH_MAX_YAW = Math.PI * 2
const FLOOR_GLOW_NAME = 'token-floor-glow'
const FLOOR_GLOW_LIFT = 0.004
const SWAP_FLASH_WIDTH_SHARE = 0.16
const SWAP_FLASH_LIFT = 0.016
const SWAP_MIN_SCALE = 0.02

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function rgbCss(rgb: RgbColor): string {
  const r = Math.round(Math.min(1, Math.max(0, rgb[0])) * 255)
  const g = Math.round(Math.min(1, Math.max(0, rgb[1])) * 255)
  const b = Math.round(Math.min(1, Math.max(0, rgb[2])) * 255)
  return `rgb(${r}, ${g}, ${b})`
}

function hashKey(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function keyPhase(key: string): number {
  return (hashKey(key) / 4294967296) * Math.PI * 2
}

function familyConfigFor(spec: TokenSpec): FamilyEffectConfig | null {
  if (spec.kind !== 'enemy' || !spec.family) return null
  return Object.hasOwn(TOKENS.families, spec.family) ? TOKENS.families[spec.family] : null
}

function highestFloorInFootprint(
  plan: Plan,
  x: number,
  y: number,
  w: number,
  h: number,
  skipWalls = false,
): number | null {
  let highest = -Infinity
  for (let dy = 0; dy < h; dy++) {
    const gy = y + dy
    if (gy < 0 || gy >= plan.n) continue
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      if (gx < 0 || gx >= plan.n) continue
      const sq = plan.sq[gy * plan.n + gx]
      if (skipWalls && sq?.kind === 'wall') continue
      // Walls and blocks keep their base in h; a token there stands on the visible top.
      const stand = sq ? (sq.kind === 'wall' || sq.kind === 'block' ? Math.max(sq.h, sq.top) : sq.h) : -Infinity
      if (stand > highest) {
        highest = stand
      }
    }
  }
  return Number.isFinite(highest) ? highest : null
}

/**
 * Offset toward the map edge nearest the footprint (north, south, west, then east on ties) by the wall-fused setback.
 * When the footprint covers wall squares on that side, the offset is held back so the card's top (which leans back by
 * wallFusedLeanDeg) stays wallFusedClearance clear of the wall's inner face; it can even move toward the room.
 */
function wallFusedSetback(
  plan: Pick<Plan, 'n' | 'sq'>,
  x: number,
  y: number,
  w: number,
  h: number,
  cardSize: number,
): { dx: number; dz: number } {
  const n = plan.n
  const edges: { dist: number; dx: number; dz: number }[] = [
    { dist: y, dx: 0, dz: -1 },
    { dist: n - (y + h), dx: 0, dz: 1 },
    { dist: x, dx: -1, dz: 0 },
    { dist: n - (x + w), dx: 1, dz: 0 },
  ]
  let best = edges[0]
  for (const edge of edges) {
    if (edge.dist < best.dist) best = edge
  }
  let setback = TOKENS.wallFusedSetback
  // Distance from the footprint centre to the inner face of the wall stone on the side the card is pushed toward.
  let face: number | null = null
  const cx = x + w * 0.5
  const cy = y + h * 0.5
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      const gy = y + dy
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue
      if (plan.sq[gy * n + gx]?.kind !== 'wall') continue
      const dist =
        best.dz < 0 ? cy - (gy + 1) : best.dz > 0 ? gy - cy : best.dx < 0 ? cx - (gx + 1) : gx - cx
      if (face === null || dist < face) face = dist
    }
  }
  if (face !== null) {
    const reach = cardSize * Math.sin(THREE.MathUtils.degToRad(TOKENS.wallFusedLeanDeg))
    setback = Math.min(setback, face - reach - TOKENS.wallFusedClearance)
  }
  return { dx: best.dx * setback, dz: best.dz * setback }
}

function footprintHasStair(plan: Plan, x: number, y: number, w: number, h: number): boolean {
  for (let dy = 0; dy < h; dy++) {
    const gy = y + dy
    if (gy < 0 || gy >= plan.n) continue
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      if (gx < 0 || gx >= plan.n) continue
      if (plan.sq[gy * plan.n + gx]?.stair) return true
    }
  }
  return false
}

/** Parse honor glow tiers and laurel flags from a 2D `honorClass` string. */
export function parseHonorClass(honorClass?: string): TokenHonor {
  if (!honorClass) return { gold: 0, green: false, blue: false }
  let gold: TokenHonor['gold'] = 0
  let green = false
  let blue = false
  for (const token of honorClass.split(/\s+/)) {
    if (!token) continue
    if (token === 'honor-green') {
      green = true
      continue
    }
    if (token === 'honor-blue') {
      blue = true
      continue
    }
    const match = /^honor-gold-([1-5])$/.exec(token)
    if (match) {
      const tier = Number(match[1]) as 1 | 2 | 3 | 4 | 5
      if (tier > gold) gold = tier
    }
  }
  return { gold, green, blue }
}

/**
 * Pure deterministic layout for creature tokens on the 3D battle map.
 * With `dm: false`, hidden pieces are dropped and `hpPct` is never present.
 */
export function tokenSpecs(pieces: readonly BoardPiece[], plan: Plan, opts: { dm: boolean }): TokenSpec[] {
  const half = plan.n / 2
  const hasStairCols = plan.sq.some((s) => s.stair)
  const specs: TokenSpec[] = []

  for (const piece of pieces) {
    if (!CREATURE_KIND_SET.has(piece.kind)) continue
    if (!opts.dm && piece.hidden) continue

    const fp = dims(piece)
    if (fp.w <= 0 || fp.h <= 0) continue

    // A wall-fused boss stands at the floor of the non-wall squares it covers, not on top of the wall stone.
    const fused = piece.art ? TOKEN_WALL_FUSED_URLS.has(piece.art) : false
    const floor =
      (fused ? highestFloorInFootprint(plan, piece.x, piece.y, fp.w, fp.h, true) : null) ??
      highestFloorInFootprint(plan, piece.x, piece.y, fp.w, fp.h)
    if (floor === null) continue

    const wx = piece.x + fp.w * 0.5 - half
    const wz = piece.y + fp.h * 0.5 - half
    const onStair = !hasStairCols || footprintHasStair(plan, piece.x, piece.y, fp.w, fp.h)
    const stairY = onStair ? (plan.stairRise?.(wx, wz) ?? null) : null
    const wy = stairY !== null ? stairY : floor

    const span = Math.min(fp.w, fp.h)
    const baseRadius = TOKENS.baseRadius * span * (piece.size < 1 ? 0.5 : 1)

    const isEnemy = piece.kind === 'enemy'
    const outlineEntry =
      isEnemy && piece.creature && Object.hasOwn(TOKENS.outlineOnly, piece.creature)
        ? TOKENS.outlineOnly[piece.creature]
        : null
    const spec: TokenSpec = {
      key: piece.key,
      kind: piece.kind as TokenKind,
      square: { x: piece.x, y: piece.y },
      footprint: fp,
      centre: [wx, wy, wz],
      baseRadius,
      art: piece.art,
      fallback: piece.fallback,
      label: piece.label,
      family: isEnemy ? (piece.family ?? null) : null,
      outlineOnly: Boolean(outlineEntry),
      outlinePath: outlineEntry ? outlineEntry.path.map(([x, y]): [number, number] => [x, y]) : null,
      mine: Boolean(piece.mine),
      honor: parseHonorClass(piece.honorClass),
      state: piece.state ?? null,
      hidden: opts.dm ? Boolean(piece.hidden) : false,
    }
    if (opts.dm && piece.hpPct !== undefined) {
      spec.hpPct = piece.hpPct
    }
    const lift = piece.art ? TOKEN_LIFT_BY_URL.get(piece.art) : undefined
    if (lift) spec.lift = lift
    if (fused) {
      const cardSize = TOKENS.cardHeight * (baseRadius / TOKENS.baseRadius)
      spec.wallFused = wallFusedSetback(plan, piece.x, piece.y, fp.w, fp.h, cardSize)
    }
    specs.push(spec)
  }

  specs.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return specs
}

function cardRimColor(spec: TokenSpec): RgbColor {
  const fam = familyConfigFor(spec)
  return fam ? fam.color : TOKENS.kindRim[spec.kind]
}

function applyBrightnessContrastFallback(
  ctx: CanvasRenderingContext2D,
  size: number,
  brightness: number,
  contrast: number,
  down: boolean,
): void {
  try {
    const imgData = ctx.getImageData(0, 0, size, size)
    const data = imgData.data
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue
      let r = data[i] * brightness
      let g = data[i + 1] * brightness
      let b = data[i + 2] * brightness
      r = (r - 127.5) * contrast + 127.5
      g = (g - 127.5) * contrast + 127.5
      b = (b - 127.5) * contrast + 127.5
      if (down) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b
        r = lum
        g = lum
        b = lum
      }
      data[i] = Math.min(255, Math.max(0, Math.round(r)))
      data[i + 1] = Math.min(255, Math.max(0, Math.round(g)))
      data[i + 2] = Math.min(255, Math.max(0, Math.round(b)))
    }
    ctx.putImageData(imgData, 0, 0)
  } catch {
    // Ignore tainted canvas errors in restricted environments.
  }
}

function drawFallbackDisc(canvas: HTMLCanvasElement, fallback: string, rimColor: string, down: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1
  const innerLinePx = Math.max(1.5, size * 0.012)
  const innerLineRadius = radius - rimPx * 0.5 - innerLinePx * 0.5

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.fillStyle = down ? '#1a1b1f' : '#181b22'
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.fill()

  ctx.lineWidth = innerLinePx
  ctx.strokeStyle = INNER_RIM_LINE_COLOR
  ctx.beginPath()
  ctx.arc(half, half, innerLineRadius, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = rimPx
  ctx.strokeStyle = down ? '#6d717a' : rimColor
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.stroke()

  const initials = fallback.trim().slice(0, 2).toUpperCase() || '?'
  ctx.fillStyle = down ? '#9ca0a8' : '#ebe6dc'
  ctx.font = `700 ${Math.round(size * 0.36)}px Cinzel, Georgia, serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(initials, half, half + size * 0.02)
  ctx.restore()
}

export function drawPortraitDisc(canvas: HTMLCanvasElement, img: HTMLImageElement, rimColor: string, down: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1
  const innerLinePx = Math.max(1.5, size * 0.012)
  const innerLineRadius = radius - rimPx * 0.5 - innerLinePx * 0.5

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.clip()

  const filters = [`brightness(${TOKENS.portraitBrightness})`, `contrast(${TOKENS.portraitContrast})`]
  if (down) filters.push('grayscale(1)')
  const filterStr = filters.join(' ')
  let usedFilter = false
  if (typeof ctx.filter === 'string') {
    ctx.filter = filterStr
    usedFilter = ctx.filter !== 'none' && ctx.filter.includes('brightness')
  }

  const iw = img.naturalWidth || img.width || size
  const ih = img.naturalHeight || img.height || size
  const scale = Math.max((radius * 2) / iw, (radius * 2) / ih)
  const dw = iw * scale
  const dh = ih * scale
  ctx.drawImage(img, half - dw * 0.5, half - dh * 0.5, dw, dh)
  ctx.restore()
  if (usedFilter) {
    ctx.filter = 'none'
  }

  if (!usedFilter) {
    applyBrightnessContrastFallback(ctx, size, TOKENS.portraitBrightness, TOKENS.portraitContrast, down)
  }

  ctx.save()
  ctx.lineWidth = innerLinePx
  ctx.strokeStyle = INNER_RIM_LINE_COLOR
  ctx.beginPath()
  ctx.arc(half, half, innerLineRadius, 0, Math.PI * 2)
  ctx.stroke()

  ctx.lineWidth = rimPx
  ctx.strokeStyle = down ? '#6d717a' : rimColor
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export function drawBloodiedBadge(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const cy = size * 0.64
  const r = size * 0.27

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(half, size * 0.1)
  ctx.bezierCurveTo(half + size * 0.06, size * 0.28, half + r, size * 0.48, half + r, cy)
  ctx.arc(half, cy, r, 0, Math.PI, false)
  ctx.bezierCurveTo(half - r, size * 0.48, half - size * 0.06, size * 0.28, half, size * 0.1)
  ctx.closePath()

  ctx.lineWidth = Math.max(3, size * 0.12)
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#ffffff'
  ctx.stroke()

  ctx.fillStyle = rgbCss(TOKENS.bloodiedColor)
  ctx.fill()
  ctx.restore()
}

export function drawDownBadge(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const radius = half - size * 0.06
  const arm = size * 0.24
  const grey = rgbCss(TOKENS.downColor)

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.fillStyle = DOWN_DISC_COLOR
  ctx.fill()

  ctx.lineWidth = Math.max(2, size * 0.06)
  ctx.strokeStyle = grey
  ctx.stroke()

  ctx.lineWidth = Math.max(3, size * 0.12)
  ctx.lineCap = 'round'
  ctx.strokeStyle = grey
  ctx.beginPath()
  ctx.moveTo(half - arm, half - arm)
  ctx.lineTo(half + arm, half + arm)
  ctx.moveTo(half + arm, half - arm)
  ctx.lineTo(half - arm, half + arm)
  ctx.stroke()
  ctx.restore()
}

/** Map a normalized [0..1] portrait polygon into card canvas coordinates as an open polyline (dropping the bottom closing segment). */
export function outlinePathToCanvas(
  path: readonly [number, number][],
  size: number,
  radius: number,
): [number, number][] {
  if (path.length === 0) return []
  const half = size * 0.5
  const left = half - radius
  const span = radius * 2
  let pts: [number, number][] = path.map(([nx, ny]) => [left + nx * span, left + ny * span])

  if (pts.length >= 2) {
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (Math.abs(last[0] - first[0]) < 1e-6 && Math.abs(last[1] - first[1]) < 1e-6) {
      pts.pop()
    }
  }

  // If a bottom-edge closing segment sits inside the array, rotate so it becomes the dropped wrap-around gap.
  const bottomY = left + span
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i][1] >= bottomY - 1e-4 && pts[i + 1][1] >= bottomY - 1e-4) {
      pts = [...pts.slice(i + 1), ...pts.slice(0, i + 1)]
      break
    }
  }

  return pts
}

function traceOutlinePath(ctx: CanvasRenderingContext2D, pts: readonly [number, number][], closed: boolean): void {
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1])
  }
  if (closed) ctx.closePath()
}

/** Draw an outline-only creature portrait: clipped faint tinted glass fill plus glowing family-colored stroke and bright inner highlight. */
export function drawOutlinePortrait(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | HTMLCanvasElement | null,
  path: readonly [number, number][],
  familyColor: RgbColor,
  down = false,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  ctx.clearRect(0, 0, size, size)
  if (path.length < 2) return

  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1
  const pts = outlinePathToCanvas(path, size, radius)
  if (pts.length < 2) return

  const famCss = rgbCss(familyColor)
  const innerColor: RgbColor = [
    familyColor[0] + (1 - familyColor[0]) * OUTLINE_HIGHLIGHT_MIX,
    familyColor[1] + (1 - familyColor[1]) * OUTLINE_HIGHLIGHT_MIX,
    familyColor[2] + (1 - familyColor[2]) * OUTLINE_HIGHLIGHT_MIX,
  ]
  const innerCss = rgbCss(innerColor)

  if (img && pts.length >= 3) {
    ctx.save()
    traceOutlinePath(ctx, pts, true)
    ctx.clip()

    let usedFilter = false
    if (down && typeof ctx.filter === 'string') {
      ctx.filter = 'grayscale(1)'
      usedFilter = ctx.filter !== 'none' && ctx.filter.includes('grayscale')
    }

    const iw = ('naturalWidth' in img ? img.naturalWidth : 0) || img.width || size
    const ih = ('naturalHeight' in img ? img.naturalHeight : 0) || img.height || size
    const scale = Math.max((radius * 2) / iw, (radius * 2) / ih)
    const dw = iw * scale
    const dh = ih * scale
    ctx.globalAlpha = TOKENS.outlineFillOpacity
    ctx.drawImage(img, half - dw * 0.5, half - dh * 0.5, dw, dh)
    if (usedFilter) {
      ctx.filter = 'none'
    }

    // Tint the faint glass fill toward the family color while preserving outlineFillOpacity alpha.
    ctx.globalCompositeOperation = 'source-atop'
    ctx.globalAlpha = OUTLINE_TINT_MIX
    ctx.fillStyle = famCss
    ctx.fillRect(0, 0, size, size)
    ctx.restore()
  }

  const texScale = size / CARD_TEX_SIZE
  const strokePx = Math.max(1, TOKENS.outlineWidth * texScale)
  const glowPx = Math.max(0, TOKENS.outlineGlowPx * texScale)
  const innerPx = Math.max(1, strokePx / 3)

  ctx.save()
  traceOutlinePath(ctx, pts, false)
  ctx.lineWidth = strokePx
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = famCss
  ctx.shadowColor = famCss
  ctx.shadowBlur = glowPx
  ctx.stroke()
  ctx.restore()

  ctx.save()
  traceOutlinePath(ctx, pts, false)
  ctx.lineWidth = innerPx
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = innerCss
  ctx.stroke()
  ctx.restore()
}

function sameOutlinePath(a: readonly [number, number][] | null, b: readonly [number, number][] | null): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false
  }
  return true
}

function isBloodiedOrDown(state: TokenSpec['state']): boolean {
  return state === 'bloodied' || state === 'down'
}

function sameNonStateVisuals(a: TokenSpec, b: TokenSpec): boolean {
  return (
    a.kind === b.kind &&
    a.baseRadius === b.baseRadius &&
    a.art === b.art &&
    a.fallback === b.fallback &&
    a.family === b.family &&
    a.outlineOnly === b.outlineOnly &&
    sameOutlinePath(a.outlinePath, b.outlinePath) &&
    a.mine === b.mine &&
    a.honor.gold === b.honor.gold &&
    a.honor.green === b.honor.green &&
    a.honor.blue === b.honor.blue &&
    a.hidden === b.hidden &&
    (a.lift ?? 0) === (b.lift ?? 0) &&
    (a.wallFused?.dx ?? 0) === (b.wallFused?.dx ?? 0) &&
    (a.wallFused?.dz ?? 0) === (b.wallFused?.dz ?? 0)
  )
}

function sameNonHpVisuals(a: TokenSpec, b: TokenSpec): boolean {
  return sameNonStateVisuals(a, b) && a.state === b.state
}

interface HopState {
  from: THREE.Vector3
  to: THREE.Vector3
  startSec: number
  durationSec: number
}

/** One Wardstone stone step: sink straight down at `from`, hold below the floor, then rise out of `to`. */
interface StepState {
  from: THREE.Vector3
  to: THREE.Vector3
  startSec: number
  /** How far the group sinks (the token's full visual height plus stoneStep.extraDepth). */
  depth: number
}

interface FadeAnim {
  mat: THREE.MeshBasicMaterial
  haloMat: THREE.MeshBasicMaterial | null
  minOpacity: number
  period: number
  slip: number
  scaleFactor: number
  phase: number
}

interface EchoAnim {
  mat: THREE.MeshStandardMaterial
  baseStrength: number
  period: number
  phase: number
}

interface CardShaderUniforms {
  uTokenTime: THREE.IUniform<number>
  uShimmerAmp: THREE.IUniform<number>
  uShimmerSpeed: THREE.IUniform<number>
  uTokenPhase: THREE.IUniform<number>
  uEchoPale: THREE.IUniform<number>
  uGlowMult: THREE.IUniform<number>
  uCardEmissive: THREE.IUniform<number>
  uGhost: THREE.IUniform<number>
}

interface BadgeInfo {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  cardSize: number
  baseSize: number
}

interface LensFlareAnim {
  startSec: number
  durationSec: number
  riseShare: number
  peak: number
}

interface ShimmerAnim {
  uniforms: CardShaderUniforms
  amount: number
}

interface PetalAnim {
  mesh: THREE.Mesh
  angle0: number
  radius: number
  phase: number
  driftAmp: number
  spinSpeed: number
  tilt0: number
  yaw0: number
  baseY: number
  fallHeight: number
  speed: number
  size: number
}

interface PortraitSwapAnim {
  startSec: number
  durationSec: number
  cardSize: number
  oldMap: THREE.Texture
  newMap: THREE.Texture
  swapped: boolean
  flash: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; color: THREE.Color } | null
}

interface TokenEntry {
  spec: TokenSpec
  group: THREE.Group
  card: THREE.Mesh | null
  body: CreatureBody | null
  /** The raw Warden body when the builder is 'warden' (Warden-only motion and lens flare); null otherwise. */
  warden: WardenBody | null
  builtBossId: string | null
  lensFlare: LensFlareAnim | null
  bodyScale: number
  bodyYaw: number
  bodyTargetYaw: number
  bodyYawInit: boolean
  badgeAnchorY: number
  baseY: number
  baseCardY: number
  badge: BadgeInfo | null
  materials: THREE.Material[]
  hpMeshes: THREE.Mesh[]
  hpMaterials: THREE.Material[]
  hop: HopState | null
  step: StepState | null
  fade: FadeAnim | null
  echo: EchoAnim | null
  shimmer: ShimmerAnim | null
  petals: PetalAnim[]
  light: THREE.PointLight | null
  swap: PortraitSwapAnim | null
  /** Per-token geometries built for this entry (the wall-fused plinth), disposed with the entry like its materials. */
  geometries: THREE.BufferGeometry[]
}

/** Owns 3D creature token meshes, shared portrait textures, camera facing, and move hops. */
export class Tokens {
  readonly group = new THREE.Group()
  private readonly opts: TokensOptions
  private readonly entries = new Map<string, TokenEntry>()
  private readonly textures = new Map<string, THREE.Texture>()
  private readonly ringGeometries = new Map<string, THREE.BufferGeometry>()
  private readonly sharedGeometries: THREE.BufferGeometry[] = []
  private readonly sharedMaterials: THREE.Material[] = []
  private readonly camDir = new THREE.Vector3()
  private readonly camPos = new THREE.Vector3()
  private readonly badgeOffset = new THREE.Vector3()
  private readonly badgeWorldPos = new THREE.Vector3()

  private viewportHeight = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : DEFAULT_VIEWPORT_HEIGHT
  private baseGeom: THREE.CylinderGeometry | null = null
  private baseTopGeom: THREE.CylinderGeometry | null = null
  private stemGeom: THREE.CylinderGeometry | null = null
  private sideBandGeom: THREE.CylinderGeometry | null = null
  private cardGeom: THREE.PlaneGeometry | null = null
  private haloGeom: THREE.CircleGeometry | null = null
  private badgeGeom: THREE.PlaneGeometry | null = null
  private petalGeom: THREE.PlaneGeometry | null = null
  private baseMat: THREE.MeshStandardMaterial | null = null
  private hiddenBaseMat: THREE.MeshStandardMaterial | null = null
  private fusedBaseMat: THREE.MeshStandardMaterial | null = null
  private plinthMat: THREE.MeshStandardMaterial | null = null
  private hiddenPlinthMat: THREE.MeshStandardMaterial | null = null
  private stemMat: THREE.MeshStandardMaterial | null = null
  private hiddenStemMat: THREE.MeshStandardMaterial | null = null
  private haloTex: THREE.Texture | null = null
  private floorGlowTex: THREE.Texture | null = null
  private liftKey: string | null = null
  private liftHeight = 0
  private readonly groundOffsets = new Map<string, number>()
  private qualityLevel: QualityLevel = defaultQuality()
  private topView = false
  private bodiesSuppressed = false
  private lastUpdateSec: number | null = null
  private disposed = false

  constructor(opts: TokensOptions = {}) {
    this.opts = opts
  }

  /** Set the active render quality tier, swapping built 3D bodies and portrait cards as needed. */
  setQualityLevel(level: QualityLevel): void {
    if (this.disposed || this.qualityLevel === level) return
    const capChanged =
      qualityTier(this.qualityLevel).detail.maxCreatureParts !== qualityTier(level).detail.maxCreatureParts
    this.qualityLevel = level
    this.refreshBodies(capChanged)
  }

  /**
   * Turn every built body off (they stand as portrait cards) or back on, for example when the frame budget
   * cannot afford bodies. Does nothing when unchanged.
   */
  setBodiesSuppressed(suppressed: boolean): void {
    if (this.disposed || this.bodiesSuppressed === suppressed) return
    this.bodiesSuppressed = suppressed
    this.refreshBodies()
  }

  /** True when any live token currently shows a built 3D body (not a portrait card). */
  hasBuiltBodies(): boolean {
    if (this.disposed) return false
    for (const entry of this.entries.values()) {
      if (entry.body !== null) return true
    }
    return false
  }

  /**
   * Top camera: a built body only shows its head and shoulders from straight above,
   * so the portrait card stands in for it there (the body stays in the play camera).
   */
  setTopView(top: boolean): void {
    if (this.disposed || this.topView === top) return
    this.topView = top
    this.refreshBodies()
  }

  /** Built 3D body config for this art at the current quality and camera, or null for a portrait card. */
  private builtFor(art: string | null): BuiltCreatureConfig | null {
    return builtCreatureFor(art, this.qualityLevel, this.topView, this.bodiesSuppressed)
  }

  /** Rebuild entries whose body or floor glow no longer matches; `partCapChanged` also rebuilds non-Warden bodies under the new part cap. */
  private refreshBodies(partCapChanged = false): void {
    for (const entry of this.entries.values()) {
      const wantBody = this.builtFor(entry.spec.art) !== null
      const wantGlow = this.wantsFloorGlow(entry.spec)
      const recap = partCapChanged && wantBody && entry.body !== null && entry.warden === null
      if (
        recap ||
        wantBody !== Boolean(entry.body) ||
        wantGlow !== Boolean(entry.group.getObjectByName(FLOOR_GLOW_NAME))
      ) {
        this.rebuildEntryVisuals(entry, entry.spec)
      }
    }
  }

  /** Set the viewport height in CSS pixels so state badges keep a minimum on-screen size. */
  setViewportHeight(px: number): void {
    if (this.disposed) return
    if (Number.isFinite(px) && px > 0) {
      this.viewportHeight = px
    }
  }

  /** Return the token key owning `obj`, or null if it is not part of a live token. */
  keyOf(obj: THREE.Object3D | null): string | null {
    let cur: THREE.Object3D | null = obj
    while (cur && cur !== this.group) {
      const key = cur.userData.tokenKey
      if (typeof key === 'string' && this.entries.has(key)) return key
      cur = cur.parent
    }
    return null
  }

  /** Raise one token vertically while it is being dragged, or pass null to lower it. */
  setLift(key: string | null, height = 0): void {
    if (this.disposed) return
    const nextHeight = key ? height : 0
    if (this.liftKey === key && this.liftHeight === nextHeight) return

    const prevKey = this.liftKey
    this.liftKey = key
    this.liftHeight = nextHeight

    if (prevKey && prevKey !== key) {
      const prev = this.entries.get(prevKey)
      if (prev) this.applyEntryY(prev)
    }
    if (key) {
      const entry = this.entries.get(key)
      if (entry) this.applyEntryY(entry)
    }
  }

  /** Apply per-token vertical offsets (e.g. riding shifting stone columns); missing keys default to 0. */
  setGroundOffsets(offsets: ReadonlyMap<string, number>): void {
    if (this.disposed) return
    this.groundOffsets.clear()
    for (const [key, offset] of offsets) {
      if (Number.isFinite(offset) && offset !== 0) {
        this.groundOffsets.set(key, offset)
      }
    }
    for (const entry of this.entries.values()) {
      this.applyEntryY(entry)
    }
  }

  /** Add, update, and remove tokens by key without rebuilding unchanged tokens. */
  setSpecs(specs: readonly TokenSpec[], nowSec: number, instant = false): void {
    if (this.disposed) return

    const nextKeys = new Set<string>()
    const reduced = instant || prefersReducedMotion()

    for (const spec of specs) {
      nextKeys.add(spec.key)
      const existing = this.entries.get(spec.key)

      if (!existing) {
        const entry = this.createEntry(spec)
        entry.baseY = spec.centre[1]
        entry.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        this.applyEntryY(entry)
        this.group.add(entry.group)
        this.entries.set(spec.key, entry)
        continue
      }

      const prevSpec = existing.spec
      const squareChanged = prevSpec.square.x !== spec.square.x || prevSpec.square.y !== spec.square.y
      const centreChanged =
        prevSpec.centre[0] !== spec.centre[0] ||
        prevSpec.centre[1] !== spec.centre[1] ||
        prevSpec.centre[2] !== spec.centre[2]

      if (!sameNonHpVisuals(prevSpec, spec)) {
        const keepBuiltBody =
          existing.body !== null &&
          this.builtFor(spec.art) !== null &&
          sameNonStateVisuals(prevSpec, spec)
        if (keepBuiltBody) {
          this.updateBuiltBodyState(existing, prevSpec, spec, nowSec)
        } else {
          // Same token, new picture (phase 2 portrait, form swap): remember the old picture so the card can turn over to the new one.
          const oldMap =
            prevSpec.art !== spec.art && existing.card ? (existing.card.material as THREE.MeshBasicMaterial).map : null
          this.rebuildEntryVisuals(existing, spec)
          if (oldMap && !reduced) this.startPortraitSwap(existing, spec, oldMap, nowSec)
        }
      } else if (prevSpec.hpPct !== spec.hpPct) {
        this.rebuildHpRing(existing, spec)
      }

      if (reduced) {
        existing.hop = null
        existing.step = null
        existing.baseY = spec.centre[1]
        existing.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        this.applyEntryY(existing)
      } else if (existing.step) {
        // A stone step is running: the token never hops, the step just aims at the new square.
        if (squareChanged || centreChanged) {
          existing.step.to.set(spec.centre[0], spec.centre[1], spec.centre[2])
        }
      } else if (squareChanged && TOKENS.hopMs > 0) {
        existing.hop = {
          from: new THREE.Vector3(existing.group.position.x, existing.baseY, existing.group.position.z),
          to: new THREE.Vector3(spec.centre[0], spec.centre[1], spec.centre[2]),
          startSec: nowSec,
          durationSec: TOKENS.hopMs / 1000,
        }
      } else if (centreChanged) {
        if (existing.hop) {
          existing.hop.to.set(spec.centre[0], spec.centre[1], spec.centre[2])
        } else {
          existing.baseY = spec.centre[1]
          existing.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
          this.applyEntryY(existing)
        }
      }

      existing.spec = spec
    }

    for (const [key, entry] of this.entries) {
      if (nextKeys.has(key)) continue
      if (this.liftKey === key) {
        this.liftKey = null
        this.liftHeight = 0
      }
      this.groundOffsets.delete(key)
      this.group.remove(entry.group)
      this.disposeEntry(entry)
      this.entries.delete(key)
    }

    this.reconcileLights(specs)
  }

  /** Trigger a mapped body motion on each built body matching `stamp.bossId`. */
  playCreatureMove(
    stamp: Pick<ShiftStamp, 'bossId' | 'kind'>,
    targetWorld: THREE.Vector3 | readonly [number, number, number] | null,
    nowSec: number,
  ): void {
    if (this.disposed) return
    const motion = Object.hasOwn(WARDEN.moves, stamp.kind) ? WARDEN.moves[stamp.kind] : undefined
    if (!motion) return
    for (const entry of this.entries.values()) {
      if (!entry.warden || entry.builtBossId !== stamp.bossId) continue
      entry.warden.playMove(motion, targetWorld, nowSec)
    }
  }

  /**
   * Start a Wardstone stone step for token `key`: it sinks straight down from `from`, holds below the floor, then rises out of `to`
   * (world centres). Cancels any hop. With reduced motion it just stands at `to`. Does nothing for an unknown key.
   */
  playStoneStep(
    key: string,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    nowSec: number,
  ): void {
    if (this.disposed) return
    const entry = this.entries.get(key)
    if (!entry) return
    entry.hop = null
    if (prefersReducedMotion()) {
      entry.step = null
      entry.baseY = to[1]
      entry.group.position.set(to[0], to[1], to[2])
      this.applyEntryY(entry)
      return
    }
    entry.step = {
      from: new THREE.Vector3(from[0], from[1], from[2]),
      to: new THREE.Vector3(to[0], to[1], to[2]),
      startSec: nowSec,
      depth: this.visualHeight(entry) + STONE_STEP.extraDepth,
    }
    entry.baseY = from[1]
    entry.group.position.set(from[0], from[1], from[2])
    this.applyEntryY(entry)
  }

  /** True while token `key` is playing a stone step. */
  hasStep(key: string): boolean {
    return this.entries.get(key)?.step != null
  }

  /** The full height of what a token shows above its floor point: the body (scaled) or the card, plus its base. */
  private visualHeight(entry: TokenEntry): number {
    if (entry.body) return TOKENS.baseHeight + entry.body.height * entry.bodyScale
    const lift = entry.spec.lift && entry.spec.lift > 0 && !this.builtFor(entry.spec.art) ? entry.spec.lift : 0
    return entry.baseCardY + this.tokenCardSize(entry.spec) + lift
  }

  /** Place a token along its stone step at `nowSec`. Returns true while the step is still running. */
  private advanceStep(entry: TokenEntry, nowSec: number, reduced: boolean): boolean {
    const step = entry.step
    if (!step) return false
    const sink = Math.max(0, STONE_STEP.sinkSec)
    const hold = Math.max(0, STONE_STEP.holdSec)
    const rise = Math.max(0, STONE_STEP.riseSec)
    const t = nowSec - step.startSec
    if (reduced || t >= sink + hold + rise) {
      entry.group.position.set(step.to.x, step.to.y, step.to.z)
      entry.baseY = step.to.y
      entry.step = null
      this.applyEntryY(entry)
      return false
    }
    let x = step.from.x
    let z = step.from.z
    let y: number
    if (t < sink) {
      const k = sink > 0 ? Math.max(0, t) / sink : 1
      y = step.from.y - step.depth * k * k
    } else if (t < sink + hold) {
      y = step.from.y - step.depth
    } else {
      // The token pops up out of the target column, a little past its rest height, then settles.
      x = step.to.x
      z = step.to.z
      const k = rise > 0 ? (t - sink - hold) / rise : 1
      const over = Math.max(0, STONE_STEP.overshoot)
      const split = 0.8
      let h: number
      if (k < split) {
        const u = k / split
        h = -step.depth + (step.depth + over) * (1 - Math.pow(1 - u, 3))
      } else {
        const u = (k - split) / (1 - split)
        h = over * (1 - u * u * (3 - 2 * u))
      }
      y = step.to.y + h
    }
    entry.baseY = y
    entry.group.position.x = x
    entry.group.position.z = z
    this.applyEntryY(entry)
    return true
  }

  /** Advance active move hops, built-body idle motion, and family animations at virtual time `nowSec`. Returns true while animating. */
  update(nowSec: number): boolean {
    if (this.disposed) return false

    const reduced = prefersReducedMotion()
    const dt = this.lastUpdateSec !== null ? Math.max(0, Math.min(0.25, nowSec - this.lastUpdateSec)) : 0
    this.lastUpdateSec = nowSec
    let animating = false

    for (const entry of this.entries.values()) {
      if (entry.step && this.advanceStep(entry, nowSec, reduced)) animating = true

      const hop = entry.hop
      if (hop) {
        if (reduced || hop.durationSec <= 0) {
          entry.group.position.copy(hop.to)
          entry.baseY = hop.to.y
          entry.hop = null
          this.applyEntryY(entry)
        } else {
          const raw = (nowSec - hop.startSec) / hop.durationSec
          if (raw >= 1) {
            entry.group.position.copy(hop.to)
            entry.baseY = hop.to.y
            entry.hop = null
            this.applyEntryY(entry)
          } else {
            const k = Math.max(0, raw)
            const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
            entry.group.position.lerpVectors(hop.from, hop.to, eased)
            entry.baseY = entry.group.position.y + Math.sin(k * Math.PI) * TOKENS.hopHeight
            this.applyEntryY(entry)
            animating = true
          }
        }
      }

      if (entry.swap) {
        const swap = entry.swap
        const raw = reduced || swap.durationSec <= 0 ? 1 : (nowSec - swap.startSec) / swap.durationSec
        if (raw >= 1 || !entry.card) {
          this.finishPortraitSwap(entry)
        } else {
          const k = Math.max(0, raw)
          const cardMat = entry.card.material as THREE.MeshBasicMaterial
          if (k >= 0.5 && !swap.swapped) {
            cardMat.map = swap.newMap
            swap.swapped = true
          }
          // The card turns edge-on at the half-way point and back, so its picture changes while it is thin.
          entry.card.scale.x = swap.cardSize * Math.max(SWAP_MIN_SCALE, Math.abs(Math.cos(Math.PI * k)))
          if (swap.flash) {
            const strength = TOKENS.portraitSwap.flashPeak * Math.sin(Math.PI * k)
            swap.flash.mat.color.copy(swap.flash.color).multiplyScalar(strength)
          }
          animating = true
        }
      }

      if (entry.body) {
        if (entry.bodyYawInit) {
          let diff = entry.bodyTargetYaw - entry.bodyYaw
          while (diff > Math.PI) diff -= Math.PI * 2
          while (diff <= -Math.PI) diff += Math.PI * 2
          if (Math.abs(diff) > 1e-4) {
            if (reduced) {
              entry.bodyYaw = entry.bodyTargetYaw
              entry.body.group.rotation.y = entry.bodyYaw
            } else if (dt > 0) {
              const maxStep = WARDEN.turnSpeed * dt
              if (Math.abs(diff) <= maxStep) {
                entry.bodyYaw = entry.bodyTargetYaw
              } else {
                entry.bodyYaw += Math.sign(diff) * maxStep
              }
              entry.body.group.rotation.y = entry.bodyYaw
            }
          }
        }
        if (entry.lensFlare && entry.warden) {
          if (reduced || entry.lensFlare.durationSec <= 0) {
            entry.warden.lens.flare(0)
            entry.lensFlare = null
          } else {
            const raw = (nowSec - entry.lensFlare.startSec) / entry.lensFlare.durationSec
            if (raw >= 1) {
              entry.warden.lens.flare(0)
              entry.lensFlare = null
            } else {
              const k = Math.max(0, raw)
              const { riseShare, peak } = entry.lensFlare
              const factor =
                k < riseShare
                  ? (() => {
                      const u = k / Math.max(1e-4, riseShare)
                      return u * u * (3 - 2 * u)
                    })()
                  : Math.pow(1 - (k - riseShare) / Math.max(1e-4, 1 - riseShare), 1.8)
              entry.warden.lens.flare(peak * factor)
              animating = true
            }
          }
        }
        if (entry.body.update(nowSec, reduced)) {
          animating = true
        }
      }

      const hiddenMult = entry.spec.hidden ? TOKENS.ghostOpacity : 1

      if (entry.fade && entry.card) {
        const fade = entry.fade
        const frac = reduced
          ? 0.5
          : 0.5 + 0.5 * Math.cos((2 * Math.PI * nowSec) / Math.max(1e-4, fade.period) + fade.phase)
        const opacity = fade.minOpacity + (1 - fade.minOpacity) * frac
        fade.mat.opacity = opacity * hiddenMult
        if (fade.haloMat) {
          fade.haloMat.opacity = opacity * hiddenMult * TOKENS.haloOpacity
        }
        entry.card.position.y = entry.baseCardY - (1 - frac) * fade.slip * fade.scaleFactor
        if (!reduced) animating = true
      }

      if (entry.echo) {
        const echo = entry.echo
        const pulse = reduced
          ? 0.7
          : 0.65 + 0.35 * Math.sin((2 * Math.PI * nowSec) / Math.max(1e-4, echo.period) + echo.phase)
        echo.mat.emissiveIntensity = echo.baseStrength * pulse * hiddenMult
        if (!reduced) animating = true
      }

      if (entry.shimmer) {
        if (reduced) {
          entry.shimmer.uniforms.uShimmerAmp.value = 0
        } else {
          entry.shimmer.uniforms.uShimmerAmp.value = entry.shimmer.amount
          entry.shimmer.uniforms.uTokenTime.value = nowSec
          animating = true
        }
      }

      if (entry.petals.length > 0) {
        this.positionPetals(entry, reduced ? 0 : nowSec)
        if (!reduced) animating = true
      }
    }

    return animating
  }

  /** Turn every portrait card around world Y toward the camera; billboard and scale state badges. */
  faceCamera(camera: THREE.Camera): void {
    if (this.disposed || this.entries.size === 0) return

    camera.getWorldDirection(this.camDir)
    camera.getWorldPosition(this.camPos)
    let dirX = -this.camDir.x
    let dirZ = -this.camDir.z
    let horiz = Math.hypot(dirX, dirZ)
    const pitchDeg = THREE.MathUtils.radToDeg(Math.atan2(-this.camDir.y, horiz))

    if (horiz <= 1e-6) {
      const e = camera.matrixWorld.elements
      dirX = -e[4]
      dirZ = -e[6]
      horiz = Math.hypot(dirX, dirZ)
      if (horiz <= 1e-6) {
        dirX = 0
        dirZ = 1
      }
    }

    const yaw = Math.atan2(dirX, dirZ)
    const topView = pitchDeg > STANDEES_LEAN.topPitchDeg
    this.setTopView(topView)
    const uprightLeanDeg = topView ? STANDEES_LEAN.flatLean : STANDEES_LEAN.cardLean
    const fusedLeanRad = THREE.MathUtils.degToRad(TOKENS.wallFusedLeanDeg)
    const uprightLeanRad = THREE.MathUtils.degToRad(uprightLeanDeg)
    const downLeanRad = THREE.MathUtils.degToRad(TOKENS.downTilt)

    let tanHalfFov: number | null = null
    let orthoWorldHeight: number | null = null
    if ('fov' in camera && typeof (camera as THREE.PerspectiveCamera).fov === 'number') {
      tanHalfFov = Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov) * 0.5)
    } else if ('top' in camera && 'bottom' in camera && 'zoom' in camera) {
      const ortho = camera as THREE.OrthographicCamera
      orthoWorldHeight = Math.abs(ortho.top - ortho.bottom) / Math.max(1e-4, ortho.zoom)
    }

    const reduced = prefersReducedMotion()
    for (const entry of this.entries.values()) {
      if (entry.card) {
        const leanRad =
          entry.spec.state === 'down' ? downLeanRad : entry.spec.wallFused && !topView ? fusedLeanRad : uprightLeanRad
        entry.card.rotation.set(-leanRad, yaw, 0)
      } else if (entry.body) {
        entry.bodyTargetYaw = yaw
        if (!entry.bodyYawInit || reduced) {
          entry.bodyYaw = yaw
          entry.body.group.rotation.y = yaw
          entry.bodyYawInit = true
        }
      }

      if (entry.badge) {
        const b = entry.badge
        if (entry.card) {
          this.badgeOffset
            .set(BADGE_OFFSET_X * b.cardSize, BADGE_OFFSET_Y * b.cardSize, BADGE_OFFSET_Z)
            .applyQuaternion(entry.card.quaternion)
          b.mesh.position.copy(entry.card.position).add(this.badgeOffset)
        } else {
          b.mesh.position.set(0, entry.badgeAnchorY, 0)
        }
        b.mesh.quaternion.copy(camera.quaternion)

        let minWorldSize = 0
        if (tanHalfFov !== null) {
          this.badgeWorldPos.copy(entry.group.position).add(b.mesh.position)
          const dist = Math.max(0.1, this.camPos.distanceTo(this.badgeWorldPos))
          minWorldSize = (TOKENS.markerMinPx / Math.max(1, this.viewportHeight)) * 2 * dist * tanHalfFov
        } else if (orthoWorldHeight !== null) {
          minWorldSize = (TOKENS.markerMinPx / Math.max(1, this.viewportHeight)) * orthoWorldHeight
        }
        const badgeSize = Math.max(b.baseSize, minWorldSize)
        b.mesh.scale.set(badgeSize, badgeSize, 1)
      }
    }
  }

  /** Dispose all token meshes, shared geometries, materials, lights, and portrait textures. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    for (const entry of this.entries.values()) {
      this.disposeEntry(entry)
    }
    this.entries.clear()
    this.group.clear()

    for (const g of this.sharedGeometries) g.dispose()
    this.sharedGeometries.length = 0
    for (const g of this.ringGeometries.values()) g.dispose()
    this.ringGeometries.clear()

    for (const m of this.sharedMaterials) m.dispose()
    this.sharedMaterials.length = 0

    for (const t of this.textures.values()) t.dispose()
    this.textures.clear()
    if (this.floorGlowTex) {
      this.floorGlowTex.dispose()
      this.floorGlowTex = null
    }
    if (this.haloTex) {
      this.haloTex.dispose()
      this.haloTex = null
    }

    this.baseGeom = null
    this.baseTopGeom = null
    this.stemGeom = null
    this.sideBandGeom = null
    this.cardGeom = null
    this.haloGeom = null
    this.badgeGeom = null
    this.petalGeom = null
    this.baseMat = null
    this.hiddenBaseMat = null
    this.fusedBaseMat = null
    this.plinthMat = null
    this.hiddenPlinthMat = null
    this.stemMat = null
    this.hiddenStemMat = null
    this.liftKey = null
    this.liftHeight = 0
    this.groundOffsets.clear()
  }

  private applyEntryY(entry: TokenEntry): void {
    const lift = entry.spec.key === this.liftKey ? this.liftHeight : 0
    const ground = this.groundOffsets.get(entry.spec.key) ?? 0
    entry.group.position.y = entry.baseY + lift + ground
  }

  private createEntry(spec: TokenSpec): TokenEntry {
    const group = new THREE.Group()
    group.userData.tokenKey = spec.key
    const entry: TokenEntry = {
      spec,
      group,
      card: null,
      body: null,
      warden: null,
      builtBossId: null,
      lensFlare: null,
      bodyScale: 1,
      bodyYaw: 0,
      bodyTargetYaw: 0,
      bodyYawInit: false,
      badgeAnchorY: 0,
      baseY: spec.centre[1],
      baseCardY: TOKENS.baseHeight + TOKENS.cardLift,
      badge: null,
      materials: [],
      hpMeshes: [],
      hpMaterials: [],
      hop: null,
      step: null,
      fade: null,
      echo: null,
      shimmer: null,
      petals: [],
      light: null,
      swap: null,
      geometries: [],
    }
    this.buildEntryContents(entry, spec)
    return entry
  }

  private updateBuiltBodyState(entry: TokenEntry, prevSpec: TokenSpec, spec: TokenSpec, nowSec: number): void {
    const body = entry.body
    if (!body) return

    if (prevSpec.state !== spec.state) {
      if (entry.badge) {
        entry.group.remove(entry.badge.mesh)
        entry.badge.mat.dispose()
        const idx = entry.materials.indexOf(entry.badge.mat)
        if (idx >= 0) entry.materials.splice(idx, 1)
        entry.badge = null
      }
      if (spec.state === 'bloodied' || spec.state === 'down') {
        const scaleFactor = spec.baseRadius / TOKENS.baseRadius
        const cardSize = TOKENS.cardHeight * scaleFactor
        const marker = this.buildStateMarker(entry, spec, cardSize, scaleFactor)
        entry.group.add(marker)
      }

      body.setBloodied(isBloodiedOrDown(spec.state))
      if (prevSpec.state === null && spec.state === 'bloodied') {
        if (entry.warden && !prefersReducedMotion()) {
          entry.lensFlare = {
            startSec: nowSec,
            durationSec: WARDEN.bloodiedFlareSeconds,
            riseShare: WARDEN.bloodiedFlareRiseShare,
            peak: WARDEN.bloodiedFlarePeak,
          }
        }
      } else if (spec.state === null) {
        entry.lensFlare = null
        entry.warden?.lens.flare(0)
      }
    }

    if (prevSpec.hpPct !== spec.hpPct || (prevSpec.state === 'down') !== (spec.state === 'down')) {
      this.rebuildHpRing(entry, spec)
    }
  }

  private rebuildEntryVisuals(entry: TokenEntry, spec: TokenSpec): void {
    this.disposeEntry(entry)
    entry.group.clear()
    this.buildEntryContents(entry, spec)
  }

  /** Begin the portrait swap on a freshly rebuilt card: it shows the old picture until it is edge-on, with a rim flash on the base. */
  private startPortraitSwap(entry: TokenEntry, spec: TokenSpec, oldMap: THREE.Texture, nowSec: number): void {
    const card = entry.card
    const newMap = card ? (card.material as THREE.MeshBasicMaterial).map : null
    if (!card || !newMap || newMap === oldMap || !(TOKENS.portraitSwap.seconds > 0)) return
    ;(card.material as THREE.MeshBasicMaterial).map = oldMap

    let flash: PortraitSwapAnim['flash'] = null
    if (TOKENS.portraitSwap.flashPeak > 0 && !spec.hidden) {
      const color = srgbColor(cardRimColor(spec))
      const mat = new THREE.MeshBasicMaterial({
        color: color.clone().multiplyScalar(0),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      entry.materials.push(mat)
      const mesh = new THREE.Mesh(
        this.getRingGeom(spec.baseRadius * BASE_BEVEL, spec.baseRadius * (BASE_BEVEL + SWAP_FLASH_WIDTH_SHARE)),
        mat,
      )
      mesh.name = 'portrait-swap-flash'
      const at = this.fusedAt(spec)
      mesh.position.set(at.dx, SWAP_FLASH_LIFT, at.dz)
      mesh.renderOrder = TOKEN_RENDER_ORDER
      mesh.userData.noGBuffer = true
      mesh.castShadow = false
      mesh.receiveShadow = false
      entry.group.add(mesh)
      flash = { mesh, mat, color }
    }

    entry.swap = {
      startSec: nowSec,
      durationSec: TOKENS.portraitSwap.seconds,
      cardSize: card.scale.x,
      oldMap,
      newMap,
      swapped: false,
      flash,
    }
  }

  /** End a portrait swap: the new picture, a full-width card, and no flash ring. */
  private finishPortraitSwap(entry: TokenEntry): void {
    const swap = entry.swap
    if (!swap) return
    entry.swap = null
    if (entry.card) {
      ;(entry.card.material as THREE.MeshBasicMaterial).map = swap.newMap
      entry.card.scale.x = swap.cardSize
    }
    if (swap.flash) {
      entry.group.remove(swap.flash.mesh)
      swap.flash.mat.dispose()
      const idx = entry.materials.indexOf(swap.flash.mat)
      if (idx >= 0) entry.materials.splice(idx, 1)
    }
  }

  /** Where a token's base, rings and card foot stand: the footprint centre, or for a wall-fused boss the set-back spot under its card. */
  private fusedAt(spec: TokenSpec): { dx: number; dz: number } {
    return spec.wallFused && !this.builtFor(spec.art) ? spec.wallFused : NO_OFFSET
  }

  /** The round basalt drum (with its chamfered top) a portrait card or built body stands on, centred at `at`. */
  private buildBaseDrum(
    entry: TokenEntry,
    spec: TokenSpec,
    baseMat: THREE.Material,
    at: { dx: number; dz: number },
    radius: number = spec.baseRadius,
    name = '',
  ): void {
    const drumH = TOKENS.baseHeight * BASE_DRUM_SHARE
    const chamferH = TOKENS.baseHeight * BASE_CHAMFER_SHARE

    const base = new THREE.Mesh(this.getBaseGeom(), baseMat)
    base.name = name
    base.position.set(at.dx, drumH * 0.5, at.dz)
    base.scale.set(radius, drumH, radius)
    base.castShadow = !spec.hidden
    base.receiveShadow = true
    entry.group.add(base)

    const baseChamfer = new THREE.Mesh(this.getBaseTopGeom(), baseMat)
    baseChamfer.name = name ? `${name}-top` : ''
    baseChamfer.position.set(at.dx, drumH + chamferH * 0.5, at.dz)
    baseChamfer.scale.set(radius, chamferH, radius)
    baseChamfer.castShadow = !spec.hidden
    baseChamfer.receiveShadow = true
    entry.group.add(baseChamfer)
  }

  /** The wall-fused drum's radius: the footprint's base radius, but never wider than the card's half-width (data: wallFusedBaseMax). */
  private fusedDrumRadius(spec: TokenSpec): number {
    const cardHalf = (TOKENS.cardHeight * (spec.baseRadius / TOKENS.baseRadius)) * 0.5
    return Math.min(spec.baseRadius, cardHalf * TOKENS.wallFusedBaseMax)
  }

  /** The card height for a token's size (data: tokens.cardHeight scaled by the base radius), the same way the card is scaled. */
  private tokenCardSize(spec: TokenSpec): number {
    return TOKENS.cardHeight * (spec.baseRadius / TOKENS.baseRadius)
  }

  /** One hex column stub geometry (a six-sided prism with a small chamfered top) for the plinth; the caller transforms it. */
  private getPlinthStubGeom(radius: number, height: number, chamfer: number): THREE.BufferGeometry {
    const body = new THREE.CylinderGeometry(radius - chamfer, radius, height, 6)
    body.translate(0, height * 0.5, 0)
    const cap = new THREE.CylinderGeometry(radius - chamfer, radius - chamfer, chamfer, 6)
    cap.translate(0, height + chamfer * 0.5, 0)
    const merged = mergeGeometries([body, cap], false)
    body.dispose()
    cap.dispose()
    if (merged) merged.computeVertexNormals()
    return merged
  }

  /**
   * A broken cluster of short hex basalt column stubs standing round a wall-fused boss's drum (data: tokens.wallFusedPlinth),
   * deterministically from the token key, so its card reads as standing in rubble instead of on a pale flat disc.
   * Stubs are laid along the arc facing into the room (opposite the setback direction); the ones nearest the arc's middle
   * rise `frontRaise` extra so they overlap the card's lower rim. Merged into one geometry (one draw call) and one
   * basalt material tinted by `tone`, with no emissive lift, so it reads as dark basalt in the wall's shadow.
   */
  private buildWallFusedPlinth(entry: TokenEntry, spec: TokenSpec, at: { dx: number; dz: number }): void {
    const cfg = TOKENS.wallFusedPlinth
    const columns = Math.max(0, Math.round(cfg.columns))
    if (columns === 0) return
    const cardSize = this.tokenCardSize(spec)
    // Stubs scale with the token, the same way its card is scaled by the base radius.
    const sizeScale = spec.baseRadius / TOKENS.baseRadius
    const drumR = this.fusedDrumRadius(spec)
    // The arc is centred on the side facing into the room: the direction opposite the setback (the wall side).
    const backLen = Math.hypot(at.dx, at.dz)
    const backX = backLen > 1e-6 ? -at.dx / backLen : 0
    const backZ = backLen > 1e-6 ? -at.dz / backLen : 1
    const arcRad = THREE.MathUtils.degToRad(cfg.arc)
    const rnd = seeded((hashKey(spec.key) ^ FUSED_PLINTH_SEED_SALT) >>> 0)
    const leanRadMax = THREE.MathUtils.degToRad(FUSED_PLINTH_MAX_LEAN_DEG)

    const geos: THREE.BufferGeometry[] = []
    const up = new THREE.Vector3(0, 1, 0)
    const tmpPos = new THREE.Vector3()
    const tmpQuat = new THREE.Quaternion()
    const tmpYaw = new THREE.Quaternion()
    const tmpTilt = new THREE.Quaternion()
    const tmpEuler = new THREE.Euler()
    const tmpMat = new THREE.Matrix4()
    const unit = new THREE.Vector3(1, 1, 1)

    for (let i = 0; i < columns; i++) {
      // Even spacing round the arc, jittered per stub; the middle of the arc is the front, nearest the arc centre.
      const t = columns === 1 ? 0.5 : i / (columns - 1)
      const angle = -arcRad * 0.5 + arcRad * t + (rnd() * 2 - 1) * (arcRad / columns) * 0.4
      const ringShare = cfg.ring[0] + rnd() * Math.max(0, cfg.ring[1] - cfg.ring[0])
      const radius = (cfg.radius[0] + rnd() * Math.max(0, cfg.radius[1] - cfg.radius[0])) * sizeScale
      const heightShare = cfg.height[0] + rnd() * Math.max(0, cfg.height[1] - cfg.height[0])
      // How near the arc's middle this stub stands (1 at the middle, 0 at the ends).
      const front = 1 - Math.min(1, Math.abs(angle) / (arcRad * 0.5))
      const hShare = heightShare + cfg.frontRaise * front
      const h = hShare * cardSize
      const ring = drumR * ringShare
      // World x = dx * cos + dz * sin, world z = -dx * sin + dz * cos (the map's rotation), so a stub sits
      // `ring` out from the drum centre toward the room on its own angle round the arc.
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      tmpPos.set(at.dx + ring * (backX * cos + backZ * sin), 0, at.dz + ring * (backZ * cos - backX * sin))

      // A six-sided column stub with a small chamfered top, its foot on the floor.
      const chamfer = radius * cfg.chamfer
      const stub = this.getPlinthStubGeom(radius, Math.max(0.01, h - chamfer), chamfer)

      tmpYaw.setFromAxisAngle(up, rnd() * FUSED_PLINTH_MAX_YAW)
      tmpEuler.set((rnd() * 2 - 1) * leanRadMax, 0, (rnd() * 2 - 1) * leanRadMax)
      tmpTilt.setFromEuler(tmpEuler)
      tmpQuat.copy(tmpTilt).multiply(tmpYaw)
      tmpMat.compose(tmpPos, tmpQuat, unit)
      stub.applyMatrix4(tmpMat)
      geos.push(stub)
    }

    const merged = mergeGeometries(geos, false)
    for (const g of geos) g.dispose()
    geos.length = 0
    if (!merged) return
    merged.computeBoundingSphere()

    entry.geometries.push(merged)
    const plinth = new THREE.Mesh(merged, this.getPlinthMat(spec.hidden))
    plinth.name = FUSED_PLINTH_NAME
    plinth.position.set(0, 0, 0)
    plinth.userData.stubs = columns
    plinth.userData.noGBuffer = true
    plinth.castShadow = !spec.hidden
    plinth.receiveShadow = true
    entry.group.add(plinth)
  }

  private getPlinthMat(hidden: boolean): THREE.MeshStandardMaterial {
    if (!this.plinthMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.wallFusedPlinth.tone)
      const mat = makeBasaltMaterial(color)
      mat.roughness = BASE_ROUGHNESS
      mat.metalness = BASE_METALNESS
      mat.flatShading = true
      this.plinthMat = mat
      this.sharedMaterials.push(mat)
    }
    if (!hidden) return this.plinthMat
    if (!this.hiddenPlinthMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.wallFusedPlinth.tone).multiply(srgbColor(TOKENS.ghostTint))
      const mat = makeBasaltMaterial(color)
      mat.roughness = BASE_ROUGHNESS
      mat.metalness = BASE_METALNESS
      mat.flatShading = true
      mat.transparent = true
      mat.opacity = TOKENS.ghostOpacity
      mat.depthWrite = false
      this.hiddenPlinthMat = mat
      this.sharedMaterials.push(mat)
    }
    return this.hiddenPlinthMat
  }

  private buildEntryContents(entry: TokenEntry, spec: TokenSpec): void {
    // A hovering creature (card only) keeps just a faint ring on the floor; its card floats `lift` squares up.
    const lift = spec.lift && spec.lift > 0 && !this.builtFor(spec.art) ? spec.lift : 0
    // A wall-fused boss (card only) stands on a normal round basalt base, set back toward the wall under its card.
    const fused = spec.wallFused && !this.builtFor(spec.art) ? spec.wallFused : null
    const at = this.fusedAt(spec)
    const baseMat = this.getBaseMat(spec.hidden)

    if (fused) {
      // The drum, its kind-colour rim and a soft contact shadow sit directly under the card's foot, not the footprint centre.
      // The drum is not cut where it meets the wall: its back part is inside the wall stone, out of sight.
      // Round 4: it is lit basalt (a lifted copy of the ordinary base stone) no wider than the card, so card and base read as one piece.
      this.buildBaseDrum(entry, spec, this.getFusedBaseMat(spec.hidden), fused, this.fusedDrumRadius(spec), 'wall-fused-drum')
      this.buildWallFusedPlinth(entry, spec, fused)
      this.buildFusedRim(entry, spec, fused)
      this.buildWallFusedShadow(entry, spec, fused)
    } else if (lift === 0) {
      this.buildBaseDrum(entry, spec, baseMat, NO_OFFSET)
    } else {
      this.buildLiftFloor(entry, spec)
    }

    this.buildFloorGlow(entry, spec, fused)

    const fam = familyConfigFor(spec)
    const opacityMult = spec.hidden ? TOKENS.ghostOpacity : 1
    if (fam) {
      const bandColor = srgbColor(fam.color)
      const bandMat = new THREE.MeshStandardMaterial({
        color: bandColor,
        emissive: bandColor,
        emissiveIntensity: fam.glow * 1.25 * opacityMult,
        roughness: 0.35,
        metalness: 0.2,
        side: THREE.DoubleSide,
        transparent: spec.hidden,
        opacity: opacityMult,
        depthWrite: !spec.hidden,
      })
      entry.materials.push(bandMat)

      const band = new THREE.Mesh(this.getSideBandGeom(), bandMat)
      band.name = 'family-band'
      band.position.set(at.dx, TOKENS.baseHeight * SIDE_BAND_Y_SHARE, at.dz)
      band.scale.set(
        spec.baseRadius * SIDE_BAND_RADIUS_MULT,
        TOKENS.baseHeight * SIDE_BAND_HEIGHT_SHARE,
        spec.baseRadius * SIDE_BAND_RADIUS_MULT,
      )
      band.userData.noGBuffer = true
      band.castShadow = false
      band.receiveShadow = false
      entry.group.add(band)
    }

    this.buildBaseRings(entry, spec, at)

    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const cardSize = TOKENS.cardHeight * scaleFactor
    const renderOrder = spec.hidden ? GHOST_RENDER_ORDER : TOKEN_RENDER_ORDER
    const builtCfg = this.builtFor(spec.art)

    if (builtCfg) {
      let body: CreatureBody
      let wardenBody: WardenBody | null = null
      if (builtCfg.builder === 'warden') {
        wardenBody = buildWarden(hashKey(spec.key))
        body = wardenAsCreature(wardenBody)
      } else {
        const build = WARDSTONE_BUILDERS[builtCfg.builder]
        if (!build) throw new Error(`No creature builder registered for ${builtCfg.builder}`)
        body = build(hashKey(spec.key), { maxParts: qualityTier(this.qualityLevel).detail.maxCreatureParts })
      }
      const span = Math.min(spec.footprint.w, spec.footprint.h)
      const bodyScale = (span / 2) * builtCfg.playScale
      body.group.position.set(0, TOKENS.baseHeight, 0)
      body.group.scale.setScalar(bodyScale)
      body.group.rotation.y = entry.bodyYaw
      body.group.userData.tokenKey = spec.key

      const seenMats = new Set<THREE.Material>()
      body.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.renderOrder = renderOrder
          if (spec.hidden) {
            obj.castShadow = false
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
            for (const m of mats) {
              if (seenMats.has(m)) continue
              seenMats.add(m)
              m.transparent = true
              m.opacity = TOKENS.ghostOpacity
              m.depthWrite = false
              if ('color' in m && m.color instanceof THREE.Color) {
                m.color.multiply(srgbColor(TOKENS.ghostTint))
              }
            }
          }
        }
      })

      entry.card = null
      entry.body = body
      entry.warden = wardenBody
      entry.builtBossId = builtCfg.bossId
      entry.lensFlare = null
      entry.bodyScale = bodyScale
      body.setBloodied(isBloodiedOrDown(spec.state))
      entry.group.add(body.group)
    } else {
      entry.body = null
      entry.warden = null
      entry.builtBossId = null
      entry.lensFlare = null
      if (fused) {
        // No stem: the card stands straight on top of its base.
      } else if (lift > 0) {
        this.buildLiftStem(entry, spec, lift)
      } else if (TOKENS.cardLift > 0) {
        const stemRadius = STEM_RADIUS * Math.max(0.75, Math.min(2.0, scaleFactor))
        const stem = new THREE.Mesh(this.getStemGeom(), this.getStemMat(spec.hidden))
        stem.name = 'card-stem'
        stem.position.set(0, TOKENS.baseHeight + TOKENS.cardLift * 0.5, 0)
        stem.scale.set(stemRadius, TOKENS.cardLift + STEM_OVERLAP, stemRadius)
        stem.castShadow = !spec.hidden
        stem.receiveShadow = true
        entry.group.add(stem)
      }

      const { mat: cardMat, uniforms: cardUniforms } = this.makeCardMaterial(spec, fam, Boolean(fused))
      entry.materials.push(cardMat)

      const baseCardY = fused ? TOKENS.baseHeight : TOKENS.baseHeight + TOKENS.cardLift + lift
      // A wall-fused card is lowered into its plinth (data: wallFusedPlinth.cardSink), scaled for the token's size
      // the same way the card is, so its round foot sits inside the stone instead of on top of it.
      const cardY = baseCardY - (fused ? TOKENS.wallFusedPlinth.cardSink * cardSize : 0)
      entry.baseCardY = cardY

      const card = new THREE.Mesh(this.getCardGeom(), cardMat)
      card.rotation.order = 'YXZ'
      card.position.set(fused?.dx ?? 0, cardY, fused?.dz ?? 0)
      card.scale.set(cardSize, cardSize, 1)
      card.userData.noGBuffer = true
      if (spec.state === 'down') {
        card.rotation.x = -THREE.MathUtils.degToRad(TOKENS.downTilt)
      }
      entry.card = card
      entry.group.add(card)

      let haloMat: THREE.MeshBasicMaterial | null = null
      if (fam && TOKENS.haloOpacity > 0) {
        const haloTex = this.getHaloTexture()
        haloMat = new THREE.MeshBasicMaterial({
          color: srgbColor(fam.color),
          ...(haloTex ? { map: haloTex } : {}),
          transparent: true,
          opacity: TOKENS.haloOpacity * opacityMult,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: true,
          toneMapped: true,
        })
        entry.materials.push(haloMat)

        const halo = new THREE.Mesh(this.getHaloGeom(), haloMat)
        halo.name = 'family-halo'
        halo.position.set(0, 0.5, HALO_Z_OFFSET)
        halo.userData.noGBuffer = true
        halo.castShadow = false
        halo.receiveShadow = false
        halo.renderOrder = renderOrder
        card.add(halo)
      }

      if (fam?.effect === 'fade') {
        const midFrac = 0.5
        const midOpacity = fam.minOpacity + (1 - fam.minOpacity) * midFrac
        cardMat.opacity = midOpacity * opacityMult
        if (haloMat) {
          haloMat.opacity = midOpacity * opacityMult * TOKENS.haloOpacity
        }
        card.position.y = baseCardY - (1 - midFrac) * fam.slip * scaleFactor
        entry.fade = {
          mat: cardMat,
          haloMat,
          minOpacity: fam.minOpacity,
          period: fam.period,
          slip: fam.slip,
          scaleFactor,
          phase: keyPhase(spec.key),
        }
      }

      if (fam?.effect === 'shimmer' && cardUniforms) {
        entry.shimmer = {
          uniforms: cardUniforms,
          amount: fam.amount,
        }
        if (prefersReducedMotion()) {
          cardUniforms.uShimmerAmp.value = 0
        }
      }

      if (fam?.effect === 'petals') {
        this.buildPetals(entry, spec, fam, scaleFactor)
      }
    }

    if (spec.state === 'bloodied' || spec.state === 'down') {
      const marker = this.buildStateMarker(entry, spec, cardSize, scaleFactor)
      entry.group.add(marker)
    }

    if (spec.hidden) {
      const ghostRingInner = spec.baseRadius * (BASE_BEVEL - 0.09)
      const ghostRingOuter = spec.baseRadius * BASE_BEVEL
      const ghostRingMat = new THREE.MeshBasicMaterial({
        color: srgbColor(TOKENS.ghostRingColor),
        transparent: true,
        opacity: Math.min(1, TOKENS.ghostOpacity * 1.4),
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      entry.materials.push(ghostRingMat)
      const ghostRing = new THREE.Mesh(this.getGhostRingGeom(ghostRingInner, ghostRingOuter), ghostRingMat)
      ghostRing.name = 'ghost-ring'
      ghostRing.position.set(at.dx, TOKENS.baseHeight + GHOST_RING_LIFT, at.dz)
      ghostRing.userData.noGBuffer = true
      ghostRing.castShadow = false
      ghostRing.receiveShadow = false
      entry.group.add(ghostRing)
    }

    this.buildHpRing(entry, spec)

    for (const child of entry.group.children) {
      if (child instanceof THREE.Mesh) {
        if (child !== entry.badge?.mesh) {
          child.renderOrder = renderOrder
        }
        if (spec.hidden) {
          child.castShadow = false
        }
      }
    }
  }

  /** Floor pieces of a hovering creature: a faint rim ring where its base would be and a soft shadow below the card. */
  private buildLiftFloor(entry: TokenEntry, spec: TokenSpec): void {
    const opacityMult = spec.hidden ? TOKENS.ghostOpacity : 1
    this.buildFlushRing(entry, spec, 'lift-ring')

    const shadowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0, 0, 0),
      ...(this.getHaloTexture() ? { map: this.getHaloTexture() } : {}),
      transparent: true,
      opacity: LIFT_SHADOW_OPACITY * opacityMult,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    entry.materials.push(shadowMat)
    const shadow = new THREE.Mesh(this.getRingGeomDisc(spec.baseRadius * LIFT_SHADOW_RADIUS_SHARE), shadowMat)
    shadow.name = 'lift-shadow'
    shadow.position.set(0, LIFT_SHADOW_LIFT, 0)
    shadow.userData.noGBuffer = true
    shadow.castShadow = false
    shadow.receiveShadow = false
    entry.group.add(shadow)
  }

  /** A thin kind-colour rim lying on the floor right round a wall-fused boss's drum, like the glowing rim of other portrait tokens' bases. */
  private buildFusedRim(entry: TokenEntry, spec: TokenSpec, at: { dx: number; dz: number }): void {
    const mat = new THREE.MeshBasicMaterial({
      color: srgbColor(cardRimColor(spec)),
      transparent: true,
      opacity: WALL_FUSED_RIM_OPACITY * (spec.hidden ? TOKENS.ghostOpacity : 1),
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    entry.materials.push(mat)
    const drumR = this.fusedDrumRadius(spec)
    const inner = drumR * FUSED_RIM_GAP
    const rim = new THREE.Mesh(this.getRingGeom(inner, inner + drumR * LIFT_RING_WIDTH_SHARE), mat)
    rim.name = 'wall-fused-ring'
    rim.position.set(at.dx, RING_LIFT, at.dz)
    rim.userData.noGBuffer = true
    rim.castShadow = false
    rim.receiveShadow = false
    entry.group.add(rim)
  }

  /** A soft dark contact shadow on the floor under a wall-fused card's foot, so the card reads as standing on its base. */
  private buildWallFusedShadow(entry: TokenEntry, spec: TokenSpec, at: { dx: number; dz: number }): void {
    const opacity = TOKENS.wallFusedShadowOpacity * (spec.hidden ? TOKENS.ghostOpacity : 1)
    if (opacity <= 0) return
    const tex = this.getHaloTexture()
    const shadowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0, 0, 0),
      ...(tex ? { map: tex } : {}),
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    entry.materials.push(shadowMat)
    // A round contact shadow a little wider than the base.
    const shadow = new THREE.Mesh(this.getRingGeomDisc(this.fusedDrumRadius(spec) * TOKENS.wallFusedShadowRadius), shadowMat)
    shadow.name = 'wall-fused-shadow'
    shadow.position.set(at.dx, LIFT_SHADOW_LIFT, at.dz)
    shadow.userData.noGBuffer = true
    shadow.castShadow = false
    shadow.receiveShadow = false
    entry.group.add(shadow)
  }

  /** Whether this token gets the soft family-colour floor glow (data: tokens.floorGlow; off at Low quality when lowOff). */
  private wantsFloorGlow(spec: TokenSpec): boolean {
    const cfg = TOKENS.floorGlow
    if (!cfg || cfg.opacity <= 0 || cfg.radius <= 0) return false
    if (cfg.lowOff && this.qualityLevel === 'low') return false
    return cfg.kinds.includes(spec.kind)
  }

  /** A soft additive pool of the token's family colour on the floor round its base, so the base reads as lighting the stone near it. */
  private buildFloorGlow(entry: TokenEntry, spec: TokenSpec, at: { dx: number; dz: number } | null): void {
    if (!this.wantsFloorGlow(spec)) return
    const cfg = TOKENS.floorGlow
    const tex = this.getFloorGlowTexture()
    const mat = new THREE.MeshBasicMaterial({
      color: srgbColor(cardRimColor(spec)),
      ...(tex ? { map: tex } : {}),
      transparent: true,
      opacity: cfg.opacity * (spec.hidden ? TOKENS.ghostOpacity : 1),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    entry.materials.push(mat)
    const glow = new THREE.Mesh(this.getFloorDiscGeom(Math.min(spec.baseRadius * cfg.radius, cfg.maxRadius)), mat)
    glow.name = FLOOR_GLOW_NAME
    glow.position.set(at?.dx ?? 0, FLOOR_GLOW_LIFT, at?.dz ?? 0)
    glow.userData.noGBuffer = true
    glow.raycast = () => {}
    glow.castShadow = false
    glow.receiveShadow = false
    entry.group.add(glow)
  }

  /** A thin faint ring lying flush on the floor where a token's base would be (no stone drum). */
  private buildFlushRing(entry: TokenEntry, spec: TokenSpec, name: string): void {
    const opacityMult = spec.hidden ? TOKENS.ghostOpacity : 1

    const ringMat = new THREE.MeshBasicMaterial({
      color: srgbColor(cardRimColor(spec)),
      transparent: true,
      opacity: LIFT_RING_OPACITY * opacityMult,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    entry.materials.push(ringMat)
    const ring = new THREE.Mesh(
      this.getRingGeom(spec.baseRadius * (BASE_BEVEL - LIFT_RING_WIDTH_SHARE), spec.baseRadius * BASE_BEVEL),
      ringMat,
    )
    ring.name = name
    ring.position.set(0, RING_LIFT, 0)
    ring.userData.noGBuffer = true
    ring.castShadow = false
    ring.receiveShadow = false
    entry.group.add(ring)
  }

  /** The thin pale stem of light joining a hovering creature's floor ring to its floating card. */
  private buildLiftStem(entry: TokenEntry, spec: TokenSpec, lift: number): void {
    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const radius = LIFT_STEM_RADIUS * Math.max(0.75, Math.min(2.0, scaleFactor))
    const height = TOKENS.baseHeight + TOKENS.cardLift + lift
    const mat = new THREE.MeshBasicMaterial({
      color: srgbColor(LIFT_STEM_COLOR),
      transparent: true,
      opacity: LIFT_STEM_OPACITY * (spec.hidden ? TOKENS.ghostOpacity : 1),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    entry.materials.push(mat)
    const stem = new THREE.Mesh(this.getStemGeom(), mat)
    stem.name = 'lift-stem'
    stem.position.set(0, height * 0.5, 0)
    stem.scale.set(radius, height, radius)
    stem.userData.noGBuffer = true
    stem.castShadow = false
    stem.receiveShadow = false
    entry.group.add(stem)
  }

  private clearHpRing(entry: TokenEntry): void {
    for (const mesh of entry.hpMeshes) {
      entry.group.remove(mesh)
    }
    entry.hpMeshes.length = 0
    for (const mat of entry.hpMaterials) {
      mat.dispose()
    }
    entry.hpMaterials.length = 0
  }

  private rebuildHpRing(entry: TokenEntry, spec: TokenSpec): void {
    this.clearHpRing(entry)
    this.buildHpRing(entry, spec)
  }

  private buildHpRing(entry: TokenEntry, spec: TokenSpec): void {
    if (spec.hpPct === undefined || spec.state === 'down') return

    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const inner = spec.baseRadius + TOKENS.hpRingGap * scaleFactor
    const outer = inner + TOKENS.hpRingWidth * scaleFactor
    const opacityMult = spec.hidden ? TOKENS.ghostOpacity : 1
    const renderOrder = spec.hidden ? GHOST_RENDER_ORDER : TOKEN_RENDER_ORDER

    const trackMat = new THREE.MeshBasicMaterial({
      color: srgbColor(TOKENS.hpTrack),
      transparent: true,
      opacity: HP_TRACK_OPACITY * opacityMult,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    entry.hpMaterials.push(trackMat)
    const track = new THREE.Mesh(this.getRingGeom(inner, outer), trackMat)
    track.name = 'hp-track'
    const at = this.fusedAt(spec)
    track.position.set(at.dx, TOKENS.baseHeight + HP_TRACK_LIFT, at.dz)
    track.userData.noGBuffer = true
    track.castShadow = false
    track.receiveShadow = false
    track.renderOrder = renderOrder
    entry.hpMeshes.push(track)
    entry.group.add(track)

    const hpFraction = Math.max(0, Math.min(1, spec.hpPct))
    if (hpFraction > 0) {
      const arcColor = srgbColor(hpFraction > 0.5 ? TOKENS.hpHigh : TOKENS.hpLow)
      const arcMat = new THREE.MeshBasicMaterial({
        color: arcColor,
        transparent: true,
        opacity: HP_ARC_OPACITY * opacityMult,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      entry.hpMaterials.push(arcMat)
      const arcGeom = hpFraction >= 1 ? this.getRingGeom(inner, outer) : this.getHpArcGeom(inner, outer, hpFraction)
      const arc = new THREE.Mesh(arcGeom, arcMat)
      arc.name = 'hp-arc'
      arc.position.set(at.dx, TOKENS.baseHeight + HP_ARC_LIFT, at.dz)
      arc.userData.noGBuffer = true
      arc.castShadow = false
      arc.receiveShadow = false
      arc.renderOrder = renderOrder
      entry.hpMeshes.push(arc)
      entry.group.add(arc)
    }
  }

  private buildBaseRings(entry: TokenEntry, spec: TokenSpec, at: { dx: number; dz: number }): void {
    const opacityMult = spec.hidden ? TOKENS.ghostOpacity : 1
    let r = spec.baseRadius * 1.01

    const addRing = (
      width: number,
      colorRgb: RgbColor,
      emissiveIntensity: number,
      opacity: number,
    ): THREE.MeshStandardMaterial => {
      const inner = r
      const outer = r + width
      r = outer + spec.baseRadius * 0.015

      const color = srgbColor(colorRgb)
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: spec.hidden ? emissiveIntensity * opacityMult : emissiveIntensity,
        roughness: 0.35,
        metalness: 0.45,
        side: THREE.DoubleSide,
        transparent: opacity * opacityMult < 1,
        opacity: opacity * opacityMult,
        depthWrite: !spec.hidden && opacity * opacityMult >= 1,
      })
      entry.materials.push(mat)

      const ring = new THREE.Mesh(this.getRingGeom(inner, outer), mat)
      ring.position.set(at.dx, RING_LIFT, at.dz)
      ring.userData.noGBuffer = true
      entry.group.add(ring)
      return mat
    }

    const fam = familyConfigFor(spec)
    if (fam) {
      addRing(spec.baseRadius * TOP_FAMILY_RING_WIDTH_SHARE, fam.color, fam.glow * TOP_FAMILY_RING_GLOW_MULT, 0.85)
      if (fam.effect === 'echo') {
        const runeMat = addRing(spec.baseRadius * 0.055, fam.runeColor, fam.runeStrength, 0.95)
        entry.echo = {
          mat: runeMat,
          baseStrength: fam.runeStrength,
          period: fam.period,
          phase: keyPhase(spec.key),
        }
        runeMat.emissiveIntensity = fam.runeStrength * 0.7 * opacityMult
      }
    }

    if (spec.mine) {
      addRing(spec.baseRadius * 0.1, TOKENS.mineColor, 0.85, 1)
    }
    if (spec.honor.gold > 0) {
      const intensity = TOKENS.honorGold[spec.honor.gold - 1]
      addRing(spec.baseRadius * 0.12, TOKENS.mineColor, intensity, 0.9)
    }
    if (spec.honor.green) {
      addRing(spec.baseRadius * 0.06, TOKENS.honorGreen, 0.85, 0.92)
    }
    if (spec.honor.blue) {
      addRing(spec.baseRadius * 0.06, TOKENS.honorBlue, 0.85, 0.92)
    }
  }

  private buildPetals(entry: TokenEntry, spec: TokenSpec, cfg: FamilyPetalsConfig, scaleFactor: number): void {
    const color = srgbColor(cfg.petalColor)
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: spec.hidden ? 0.25 * TOKENS.ghostOpacity : 0.25,
      roughness: 0.6,
      metalness: 0,
      side: THREE.DoubleSide,
      transparent: spec.hidden,
      opacity: spec.hidden ? TOKENS.ghostOpacity : 1,
      depthWrite: !spec.hidden,
    })
    entry.materials.push(mat)

    const geom = this.getPetalGeom()
    const rnd = seeded(hashKey(spec.key))
    const baseY = TOKENS.baseHeight + 0.03
    const fallHeight = cfg.fallHeight * scaleFactor
    const petalSize = cfg.petalSize * scaleFactor

    for (let i = 0; i < cfg.count; i++) {
      const mesh = new THREE.Mesh(geom, mat)
      mesh.userData.noGBuffer = true
      mesh.castShadow = false
      mesh.receiveShadow = false
      entry.group.add(mesh)

      entry.petals.push({
        mesh,
        angle0: rnd() * Math.PI * 2,
        radius: spec.baseRadius * (0.45 + rnd() * 0.75),
        phase: rnd(),
        driftAmp: (0.04 + rnd() * 0.05) * scaleFactor,
        spinSpeed: (rnd() < 0.5 ? -1 : 1) * (1.2 + rnd() * 1.8),
        tilt0: (rnd() - 0.5) * 0.8,
        yaw0: rnd() * Math.PI * 2,
        baseY,
        fallHeight,
        speed: cfg.speed * scaleFactor,
        size: petalSize,
      })
    }

    this.positionPetals(entry, 0)
  }

  private positionPetals(entry: TokenEntry, nowSec: number): void {
    for (const p of entry.petals) {
      const span = Math.max(1e-4, p.fallHeight)
      const raw = p.phase + (nowSec * p.speed) / span
      const frac = raw - Math.floor(raw)
      const y = p.baseY + (1 - frac) * span
      const x = Math.cos(p.angle0 + nowSec * 0.4) * p.radius + Math.sin(nowSec * 1.7 + p.phase * 6.28) * p.driftAmp
      const z = Math.sin(p.angle0 + nowSec * 0.4) * p.radius + Math.cos(nowSec * 1.3 + p.phase * 6.28) * p.driftAmp
      p.mesh.position.set(x, y, z)
      p.mesh.rotation.set(
        p.tilt0 + Math.sin(nowSec * 2.1 + p.phase * 6.28) * 0.35,
        p.yaw0 + nowSec * p.spinSpeed,
        Math.sin(nowSec * 1.5 + p.angle0) * 0.25,
      )
      const edgeFade = Math.min(1, frac / 0.12) * Math.min(1, (1 - frac) / 0.12)
      const s = p.size * (0.4 + 0.6 * edgeFade)
      p.mesh.scale.set(s, s, s)
    }
  }

  private reconcileLights(specs: readonly TokenSpec[]): void {
    let usedLights = 0
    for (const spec of specs) {
      const entry = this.entries.get(spec.key)
      if (!entry) continue
      const fam = familyConfigFor(spec)
      let lightColor: RgbColor | null = null
      let intensity = 0
      let distance = 0

      if (fam?.effect === 'gateLight') {
        lightColor = fam.lightColor
        intensity = fam.intensity
        distance = fam.distance
      } else if (fam?.effect === 'petals') {
        lightColor = fam.warmLightColor
        intensity = fam.intensity
        distance = fam.distance
      }

      if (lightColor && usedLights < TOKENS.maxGateLights) {
        usedLights++
        const scaleFactor = spec.baseRadius / TOKENS.baseRadius
        const effIntensity = intensity * (spec.hidden ? TOKENS.ghostOpacity : 1)
        const effDistance = distance * Math.max(0.8, scaleFactor)
        const lightY = TOKENS.baseHeight + 0.16 * scaleFactor

        if (!entry.light) {
          const light = new THREE.PointLight(srgbColor(lightColor), effIntensity, effDistance)
          light.castShadow = false
          light.position.set(0, lightY, 0)
          entry.light = light
          entry.group.add(light)
        } else {
          entry.light.color.copy(srgbColor(lightColor))
          entry.light.intensity = effIntensity
          entry.light.distance = effDistance
          entry.light.position.set(0, lightY, 0)
        }
      } else if (entry.light) {
        entry.group.remove(entry.light)
        entry.light.dispose()
        entry.light = null
      }
    }
  }

  private getBadgeTexture(kind: 'bloodied' | 'down'): THREE.Texture {
    const key = `badge:${kind}`
    const existing = this.textures.get(key)
    if (existing) return existing

    if (typeof document === 'undefined') {
      const tex = new THREE.Texture()
      tex.colorSpace = THREE.SRGBColorSpace
      this.textures.set(key, tex)
      return tex
    }

    const canvas = document.createElement('canvas')
    canvas.width = BADGE_TEX_SIZE
    canvas.height = BADGE_TEX_SIZE
    if (kind === 'bloodied') {
      drawBloodiedBadge(canvas)
    } else {
      drawDownBadge(canvas)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    tex.needsUpdate = true
    this.textures.set(key, tex)
    return tex
  }

  private buildStateMarker(entry: TokenEntry, spec: TokenSpec, cardSize: number, scaleFactor: number): THREE.Mesh {
    const isBloodied = spec.state === 'bloodied'
    const kind = isBloodied ? 'bloodied' : 'down'
    const tex = this.getBadgeTexture(kind)
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: spec.hidden ? srgbColor(TOKENS.ghostTint) : new THREE.Color(1, 1, 1),
      transparent: true,
      alphaTest: 0.05,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: true,
      opacity: spec.hidden ? TOKENS.ghostOpacity : 1,
    })
    entry.materials.push(mat)

    const baseSize = TOKENS.markerSize * Math.max(0.7, Math.min(2.2, scaleFactor))
    const badge = new THREE.Mesh(this.getBadgeGeom(), mat)
    badge.name = isBloodied ? 'bloodied-badge' : 'down-badge'
    badge.userData.noGBuffer = true
    badge.castShadow = false
    badge.receiveShadow = false
    badge.renderOrder = BADGE_RENDER_ORDER

    if (entry.card) {
      const offset = new THREE.Vector3(
        BADGE_OFFSET_X * cardSize,
        BADGE_OFFSET_Y * cardSize,
        BADGE_OFFSET_Z,
      ).applyQuaternion(entry.card.quaternion)
      badge.position.copy(entry.card.position).add(offset)
    } else {
      const headTopY = TOKENS.baseHeight + (entry.body?.height ?? WARDEN.height) * entry.bodyScale + baseSize * 0.65
      entry.badgeAnchorY = headTopY
      badge.position.set(0, headTopY, 0)
    }
    badge.scale.set(baseSize, baseSize, 1)

    entry.badge = {
      mesh: badge,
      mat,
      cardSize,
      baseSize,
    }
    return badge
  }

  private makeCardMaterial(
    spec: TokenSpec,
    fam: FamilyEffectConfig | null,
    groundShade: boolean,
  ): { mat: THREE.MeshBasicMaterial; uniforms: CardShaderUniforms | null } {
    const down = spec.state === 'down'
    const rimRgb = cardRimColor(spec)
    const tex = this.getCardTexture(spec.art, spec.fallback, rimRgb, down, spec.outlinePath)
    const tint = new THREE.Color(1, 1, 1)
    if (down) {
      tint.copy(srgbColor(TOKENS.downColor))
    } else if (spec.state === 'bloodied') {
      tint.lerp(srgbColor(TOKENS.bloodiedColor), BLOODIED_TINT_MIX)
    }
    if (spec.hidden) {
      tint.multiply(srgbColor(TOKENS.ghostTint))
    }

    const isFade = fam?.effect === 'fade'
    const transparent = spec.hidden || isFade || spec.outlineOnly
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: tint,
      transparent,
      opacity: spec.hidden ? TOKENS.ghostOpacity : 1,
      alphaTest: transparent ? TRANSPARENT_ALPHA_TEST : ALPHA_TEST,
      depthWrite: !transparent,
      side: THREE.DoubleSide,
      fog: true,
      toneMapped: true,
    })

    const cardEmissive = spec.outlineOnly ? 0 : TOKENS.cardEmissive
    // A wall-fused card darkens toward the ground shade at its very bottom (data: tokens.cardGroundShade); a define keeps
    // non-fused cards compiling and looking exactly as before.
    const shade = TOKENS.cardGroundShade
    const needsShader =
      groundShade ||
      fam?.effect === 'shimmer' ||
      fam?.effect === 'echo' ||
      spec.outlineOnly ||
      spec.hidden ||
      cardEmissive > 0
    if (!needsShader) {
      return { mat, uniforms: null }
    }

    const uniforms: CardShaderUniforms = {
      uTokenTime: { value: 0 },
      uShimmerAmp: { value: fam?.effect === 'shimmer' ? fam.amount : 0 },
      uShimmerSpeed: { value: fam?.effect === 'shimmer' ? fam.speed : 0 },
      uTokenPhase: { value: keyPhase(spec.key) },
      uEchoPale: { value: fam?.effect === 'echo' ? fam.pale : 0 },
      uGlowMult: {
        value: spec.outlineOnly && fam ? 1 + (spec.hidden ? fam.glow * TOKENS.ghostOpacity : fam.glow) : 1,
      },
      uCardEmissive: { value: cardEmissive },
      uGhost: { value: spec.hidden ? 1 : 0 },
    }

    const defines: Record<string, string> = {}
    if (groundShade) {
      defines.CARD_GROUND_SHADE = '1'
      mat.defines = defines
      mat.customProgramCacheKey = () => 'token-card-effect-v3-shade'
    } else {
      mat.customProgramCacheKey = () => 'token-card-effect-v3'
    }
    // The lower `height` share of the card darkens toward the ground shade color, up to `strength` at the very bottom.
    // The card's plane runs from its foot (vMapUv.y = 0) up to its top, so the ramp is smooth from the bottom edge.
    const shadeRgb = `${shade.color[0].toFixed(3)}, ${shade.color[1].toFixed(3)}, ${shade.color[2].toFixed(3)}`
    const shadeBlock = groundShade
      ? /* glsl */ `  {
      float shadeT = 1.0 - smoothstep(0.0, ${shade.height.toFixed(3)}, vMapUv.y);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${shadeRgb}), ${shade.strength.toFixed(3)} * shadeT);
    }`
      : ''

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_pars_fragment>',
          /* glsl */ `#include <map_pars_fragment>
uniform float uTokenTime;
uniform float uShimmerAmp;
uniform float uShimmerSpeed;
uniform float uTokenPhase;
uniform float uEchoPale;
uniform float uGlowMult;
uniform float uCardEmissive;
uniform float uGhost;`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#ifdef USE_MAP
  vec2 tokenUv = vMapUv;
  if (uShimmerAmp > 0.0) {
    float w1 = sin(tokenUv.y * 14.0 + uTokenTime * uShimmerSpeed + uTokenPhase);
    float w2 = sin(tokenUv.y * 27.0 - uTokenTime * uShimmerSpeed * 1.37 + uTokenPhase * 1.7);
    tokenUv.x += (w1 * 0.65 + w2 * 0.35) * uShimmerAmp;
    tokenUv.y += cos(tokenUv.x * 11.0 + uTokenTime * uShimmerSpeed * 0.83 + uTokenPhase) * uShimmerAmp * 0.4;
  }
  vec4 sampledDiffuseColor = texture2D( map, tokenUv );
  if (uEchoPale > 0.0) {
    float lum = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 paleCol = mix(vec3(lum), vec3(0.88, 0.94, 1.0), 0.55);
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, paleCol, uEchoPale);
  }
  if (uGhost > 0.5) {
    float ghostLum = dot(sampledDiffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    sampledDiffuseColor.rgb = vec3(ghostLum);
  }
  diffuseColor *= sampledDiffuseColor;
  if (uCardEmissive > 0.0) {
    diffuseColor.rgb = min(diffuseColor.rgb * (1.0 + uCardEmissive), vec3(${CARD_EMISSIVE_CEILING.toFixed(2)}));
  }
  diffuseColor.rgb *= uGlowMult;
${shadeBlock}
#endif`,
        )
    }

    return { mat, uniforms }
  }

  private getCardTexture(
    art: string | null,
    fallback: string,
    rimRgb: RgbColor,
    down: boolean,
    outlinePath: readonly [number, number][] | null,
  ): THREE.Texture {
    const rimColor = rgbCss(rimRgb)
    const suffix = down ? '|down' : ''
    const pathKey = outlinePath ? outlinePath.map(([x, y]) => `${x},${y}`).join(';') : ''
    const key = outlinePath
      ? art
        ? `${art}|${rimColor}|outline:${pathKey}${suffix}`
        : `fallback:outline:${rimColor}:${pathKey}${suffix}`
      : art
        ? `${art}|${rimColor}${suffix}`
        : `fallback:${rimColor}:${fallback}${suffix}`
    const existing = this.textures.get(key)
    if (existing) return existing

    if (typeof document === 'undefined') {
      const tex = new THREE.Texture()
      tex.colorSpace = THREE.SRGBColorSpace
      this.textures.set(key, tex)
      return tex
    }

    const canvas = document.createElement('canvas')
    canvas.width = CARD_TEX_SIZE
    canvas.height = CARD_TEX_SIZE
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    this.textures.set(key, tex)

    if (outlinePath) {
      drawOutlinePortrait(canvas, null, outlinePath, rimRgb, down)
    } else {
      drawFallbackDisc(canvas, fallback, rimColor, down)
    }
    tex.needsUpdate = true

    if (art) {
      const img = new Image()
      img.onload = () => {
        if (this.disposed) return
        if (outlinePath) {
          drawOutlinePortrait(canvas, img, outlinePath, rimRgb, down)
        } else {
          drawPortraitDisc(canvas, img, rimColor, down)
        }
        tex.needsUpdate = true
        this.opts.onLoad?.()
      }
      img.onerror = () => {
        if (this.disposed) return
        if (outlinePath) {
          drawOutlinePortrait(canvas, null, outlinePath, rimRgb, down)
          tex.needsUpdate = true
        }
        this.opts.onLoad?.()
      }
      img.src = art
    }

    return tex
  }

  private getBaseGeom(): THREE.CylinderGeometry {
    if (!this.baseGeom) {
      this.baseGeom = new THREE.CylinderGeometry(1, 1, 1, BASE_RADIAL_SEGMENTS)
      this.sharedGeometries.push(this.baseGeom)
    }
    return this.baseGeom
  }

  private getBaseTopGeom(): THREE.CylinderGeometry {
    if (!this.baseTopGeom) {
      this.baseTopGeom = new THREE.CylinderGeometry(BASE_BEVEL, 1, 1, BASE_RADIAL_SEGMENTS)
      this.sharedGeometries.push(this.baseTopGeom)
    }
    return this.baseTopGeom
  }

  private getStemGeom(): THREE.CylinderGeometry {
    if (!this.stemGeom) {
      this.stemGeom = new THREE.CylinderGeometry(1, 1, 1, STEM_RADIAL_SEGMENTS)
      this.sharedGeometries.push(this.stemGeom)
    }
    return this.stemGeom
  }

  private getSideBandGeom(): THREE.CylinderGeometry {
    if (!this.sideBandGeom) {
      this.sideBandGeom = new THREE.CylinderGeometry(1, 1, 1, BASE_RADIAL_SEGMENTS, 1, true)
      this.sharedGeometries.push(this.sideBandGeom)
    }
    return this.sideBandGeom
  }

  private getCardGeom(): THREE.PlaneGeometry {
    if (!this.cardGeom) {
      this.cardGeom = new THREE.PlaneGeometry(1, 1)
      this.cardGeom.translate(0, 0.5, 0)
      this.sharedGeometries.push(this.cardGeom)
    }
    return this.cardGeom
  }

  private getHaloGeom(): THREE.CircleGeometry {
    if (!this.haloGeom) {
      this.haloGeom = new THREE.CircleGeometry(HALO_RADIUS, BASE_RADIAL_SEGMENTS)
      this.sharedGeometries.push(this.haloGeom)
    }
    return this.haloGeom
  }

  private getBadgeGeom(): THREE.PlaneGeometry {
    if (!this.badgeGeom) {
      this.badgeGeom = new THREE.PlaneGeometry(1, 1)
      this.sharedGeometries.push(this.badgeGeom)
    }
    return this.badgeGeom
  }

  private getHaloTexture(): THREE.Texture | null {
    if (this.haloTex) return this.haloTex
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = HALO_TEX_SIZE
    canvas.height = HALO_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = HALO_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, half * 0.62, half, half, half)
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)')
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, HALO_TEX_SIZE, HALO_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.haloTex = tex
    return tex
  }

  private getPetalGeom(): THREE.PlaneGeometry {
    if (!this.petalGeom) {
      this.petalGeom = new THREE.PlaneGeometry(1, 0.6)
      this.sharedGeometries.push(this.petalGeom)
    }
    return this.petalGeom
  }

  private getRingGeom(inner: number, outer: number): THREE.BufferGeometry {
    const key = `${inner.toFixed(4)}:${outer.toFixed(4)}`
    const existing = this.ringGeometries.get(key)
    if (existing) return existing
    const geom = new THREE.RingGeometry(inner, outer, RING_RADIAL_SEGMENTS)
    geom.rotateX(-Math.PI * 0.5)
    this.ringGeometries.set(key, geom)
    return geom
  }

  /** A flat disc lying on the floor (a circle, not a ring, so it never reads as a token ring). */
  private getFloorDiscGeom(radius: number): THREE.BufferGeometry {
    const key = `disc:${radius.toFixed(4)}`
    const existing = this.ringGeometries.get(key)
    if (existing) return existing
    const geom = new THREE.CircleGeometry(radius, RING_RADIAL_SEGMENTS)
    geom.rotateX(-Math.PI * 0.5)
    this.ringGeometries.set(key, geom)
    return geom
  }

  private getFloorGlowTexture(): THREE.Texture | null {
    if (this.floorGlowTex) return this.floorGlowTex
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = HALO_TEX_SIZE
    canvas.height = HALO_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = HALO_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
      grad.addColorStop(0.3, 'rgba(255, 255, 255, 0.55)')
      grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.16)')
      grad.addColorStop(0.85, 'rgba(255, 255, 255, 0.03)')
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, HALO_TEX_SIZE, HALO_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.floorGlowTex = tex
    return tex
  }

  private getRingGeomDisc(radius: number): THREE.BufferGeometry {
    return this.getRingGeom(0, radius)
  }

  private getHpArcGeom(inner: number, outer: number, frac: number): THREE.BufferGeometry {
    const clamped = Math.max(0, Math.min(1, frac))
    const key = `hp:${inner.toFixed(4)}:${outer.toFixed(4)}:${clamped.toFixed(4)}`
    const existing = this.ringGeometries.get(key)
    if (existing) return existing
    const thetaLength = clamped * Math.PI * 2
    const thetaStart = Math.PI * 0.5 - thetaLength
    const segs = Math.max(3, Math.ceil(HP_ARC_SEGMENTS * clamped))
    const geom = new THREE.RingGeometry(inner, outer, segs, 1, thetaStart, thetaLength)
    geom.rotateX(-Math.PI * 0.5)
    this.ringGeometries.set(key, geom)
    return geom
  }

  private getGhostRingGeom(inner: number, outer: number): THREE.BufferGeometry {
    const key = `ghost:${inner.toFixed(4)}:${outer.toFixed(4)}`
    const existing = this.ringGeometries.get(key)
    if (existing) return existing

    const sub = 3
    const positions: number[] = []
    const normals: number[] = []
    const indices: number[] = []
    const step = (Math.PI * 2) / GHOST_DASH_COUNT
    const span = step * GHOST_DASH_FILL

    for (let d = 0; d < GHOST_DASH_COUNT; d++) {
      const baseVert = positions.length / 3
      const a0 = d * step
      for (let s = 0; s <= sub; s++) {
        const a = a0 + (span * s) / sub
        const c = Math.cos(a)
        const sn = Math.sin(a)
        positions.push(inner * c, 0, inner * sn)
        normals.push(0, 1, 0)
        positions.push(outer * c, 0, outer * sn)
        normals.push(0, 1, 0)
      }
      for (let s = 0; s < sub; s++) {
        const i0 = baseVert + s * 2
        const i1 = i0 + 1
        const i2 = i0 + 2
        const i3 = i0 + 3
        indices.push(i0, i2, i1, i1, i2, i3)
      }
    }

    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    geom.setIndex(indices)
    this.ringGeometries.set(key, geom)
    return geom
  }

  private getBaseMat(hidden: boolean): THREE.MeshStandardMaterial {
    if (!this.baseMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone)
      const mat = makeBasaltMaterial(color)
      mat.roughness = BASE_ROUGHNESS
      mat.metalness = BASE_METALNESS
      this.baseMat = mat
      this.sharedMaterials.push(mat)
    }
    if (!hidden) return this.baseMat
    if (!this.hiddenBaseMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone).multiply(srgbColor(TOKENS.ghostTint))
      const mat = makeBasaltMaterial(color)
      mat.roughness = BASE_ROUGHNESS
      mat.metalness = BASE_METALNESS
      mat.transparent = true
      mat.opacity = TOKENS.ghostOpacity
      mat.depthWrite = false
      this.hiddenBaseMat = mat
      this.sharedMaterials.push(mat)
    }
    return this.hiddenBaseMat
  }

  /** The ordinary base stone with an emissive lift (data: wallFusedBaseLift), so a drum in the wall's shadow still reads as lit basalt. */
  private getFusedBaseMat(hidden: boolean): THREE.MeshStandardMaterial {
    if (hidden) return this.getBaseMat(true)
    if (!this.fusedBaseMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone)
      const mat = makeBasaltMaterial(color)
      mat.roughness = BASE_ROUGHNESS
      mat.metalness = BASE_METALNESS
      mat.emissive.copy(color).multiplyScalar(TOKENS.wallFusedBaseLift)
      this.fusedBaseMat = mat
      this.sharedMaterials.push(mat)
    }
    return this.fusedBaseMat
  }

  private getStemMat(hidden: boolean): THREE.MeshStandardMaterial {
    if (!this.stemMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone * 0.55)
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: BASE_ROUGHNESS,
        metalness: BASE_METALNESS,
      })
      this.stemMat = mat
      this.sharedMaterials.push(mat)
    }
    if (!hidden) return this.stemMat
    if (!this.hiddenStemMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone)
        .multiplyScalar(TOKENS.baseTone * 0.55)
        .multiply(srgbColor(TOKENS.ghostTint))
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: BASE_ROUGHNESS,
        metalness: BASE_METALNESS,
        transparent: true,
        opacity: TOKENS.ghostOpacity,
        depthWrite: false,
      })
      this.hiddenStemMat = mat
      this.sharedMaterials.push(mat)
    }
    return this.hiddenStemMat
  }

  private disposeEntry(entry: TokenEntry): void {
    this.clearHpRing(entry)
    if (entry.body) {
      entry.body.dispose()
      entry.body = null
    }
    entry.warden = null
    entry.builtBossId = null
    entry.lensFlare = null
    entry.card = null
    entry.swap = null
    for (const g of entry.geometries) g.dispose()
    entry.geometries.length = 0
    for (const mat of entry.materials) mat.dispose()
    entry.materials.length = 0
    if (entry.light) {
      entry.group.remove(entry.light)
      entry.light.dispose()
      entry.light = null
    }
    entry.badge = null
    entry.fade = null
    entry.echo = null
    entry.shimmer = null
    entry.petals.length = 0
  }
}
