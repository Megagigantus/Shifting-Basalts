// Creature portrait tokens on the 3D battle map: pure deterministic spec
// builder (tokenSpecs) and Three.js upright portrait discs on bevelled round
// basalt bases with mine/honor rings, Bloodied/Down markers, and move hops.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { dims } from '../../rules/battleMap'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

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
  outlineOnly: string[]
  outlineWidth: number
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
  markerSize: number
  markerMinPx: number
}

export const TOKENS = map3dData.tokens as unknown as TokensConfig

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
  mine: boolean
  honor: TokenHonor
  state: 'bloodied' | 'down' | null
  hidden: boolean
  hpPct?: number
}

export interface TokensOptions {
  onLoad?: () => void
}

const CREATURE_KIND_SET = new Set<string>(TOKEN_KINDS)
const OUTLINE_ONLY_SET = new Set<string>(TOKENS.outlineOnly)
const STANDEES_LEAN = map3dData.standees as unknown as {
  cardLean: number
  flatLean: number
  topPitchDeg: number
}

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
const GHOST_RENDER_ORDER = 10
const GHOST_DASH_COUNT = 12
const GHOST_DASH_FILL = 0.55
const GHOST_RING_LIFT = 0.002
const HP_TRACK_LIFT = 0.002
const HP_ARC_LIFT = 0.004
const HP_TRACK_OPACITY = 0.18
const HP_ARC_OPACITY = 0.92
const HP_ARC_SEGMENTS = 48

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

function highestFloorInFootprint(plan: Plan, x: number, y: number, w: number, h: number): number | null {
  let highest = -Infinity
  for (let dy = 0; dy < h; dy++) {
    const gy = y + dy
    if (gy < 0 || gy >= plan.n) continue
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      if (gx < 0 || gx >= plan.n) continue
      const sq = plan.sq[gy * plan.n + gx]
      // Walls and blocks keep their base in h; a token there stands on the visible top.
      const stand = sq ? (sq.kind === 'wall' || sq.kind === 'block' ? Math.max(sq.h, sq.top) : sq.h) : -Infinity
      if (stand > highest) {
        highest = stand
      }
    }
  }
  return Number.isFinite(highest) ? highest : null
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

    const floor = highestFloorInFootprint(plan, piece.x, piece.y, fp.w, fp.h)
    if (floor === null) continue

    const wx = piece.x + fp.w * 0.5 - half
    const wz = piece.y + fp.h * 0.5 - half
    const onStair = !hasStairCols || footprintHasStair(plan, piece.x, piece.y, fp.w, fp.h)
    const stairY = onStair ? (plan.stairRise?.(wx, wz) ?? null) : null
    const wy = stairY !== null ? stairY : floor

    const span = Math.min(fp.w, fp.h)
    const baseRadius = TOKENS.baseRadius * span * (piece.size < 1 ? 0.5 : 1)

    const isEnemy = piece.kind === 'enemy'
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
      outlineOnly: isEnemy && Boolean(piece.creature && OUTLINE_ONLY_SET.has(piece.creature)),
      mine: Boolean(piece.mine),
      honor: parseHonorClass(piece.honorClass),
      state: piece.state ?? null,
      hidden: opts.dm ? Boolean(piece.hidden) : false,
    }
    if (opts.dm && piece.hpPct !== undefined) {
      spec.hpPct = piece.hpPct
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

function drawOutlineFallbackDisc(canvas: HTMLCanvasElement, fallback: string, down: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.lineWidth = rimPx
  ctx.strokeStyle = down ? 'rgba(200, 200, 210, 0.7)' : '#ffffff'
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.stroke()

  if (typeof ctx.strokeText === 'function') {
    const initials = fallback.trim().slice(0, 2).toUpperCase() || '?'
    ctx.font = `700 ${Math.round(size * 0.36)}px Cinzel, Georgia, serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = Math.max(2, size * 0.015)
    ctx.strokeText(initials, half, half + size * 0.02)
  }
  ctx.restore()
}

export function drawOutlinePortraitDisc(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | HTMLCanvasElement,
  fallback: string,
  down: boolean,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.clip()
  const iw = ('naturalWidth' in img ? img.naturalWidth : 0) || img.width || size
  const ih = ('naturalHeight' in img ? img.naturalHeight : 0) || img.height || size
  const scale = Math.max((radius * 2) / iw, (radius * 2) / ih)
  const dw = iw * scale
  const dh = ih * scale
  ctx.drawImage(img, half - dw * 0.5, half - dh * 0.5, dw, dh)
  ctx.restore()

  try {
    const imgData = ctx.getImageData(0, 0, size, size)
    const data = imgData.data
    const lum = new Float32Array(size * size)
    const alpha = new Float32Array(size * size)
    const innerR = radius - 3
    const innerR2 = innerR * innerR
    let minA = 1
    let maxA = 0

    for (let y = 0; y < size; y++) {
      const dy = y - half
      for (let x = 0; x < size; x++) {
        const idx = y * size + x
        const p = idx * 4
        const a = data[p + 3] / 255
        alpha[idx] = a
        lum[idx] = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255
        const dx = x - half
        if (dx * dx + dy * dy < innerR2) {
          if (a < minA) minA = a
          if (a > maxA) maxA = a
        }
      }
    }

    const hasAlpha = minA < 0.9 && maxA > 0.1 && maxA - minA > 0.2
    const src = hasAlpha ? alpha : lum
    const lo = hasAlpha ? 0.08 : 0.05
    const hi = hasAlpha ? 0.28 : 0.2
    const rawEdge = new Float32Array(size * size)

    for (let y = 1; y < size - 1; y++) {
      const dy = y - half
      for (let x = 1; x < size - 1; x++) {
        const dx = x - half
        if (dx * dx + dy * dy > innerR2) continue

        const row0 = (y - 1) * size
        const row1 = y * size
        const row2 = (y + 1) * size
        const tl = src[row0 + x - 1]
        const tc = src[row0 + x]
        const tr = src[row0 + x + 1]
        const ml = src[row1 + x - 1]
        const mr = src[row1 + x + 1]
        const bl = src[row2 + x - 1]
        const bc = src[row2 + x]
        const br = src[row2 + x + 1]

        const gx = -tl + tr - 2 * ml + 2 * mr - bl + br
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br
        const grad = Math.hypot(gx, gy) * 0.25
        if (grad <= lo) continue

        const t = Math.min(1, (grad - lo) / (hi - lo))
        rawEdge[row1 + x] = Math.pow(t, 0.75)
      }
    }

    const strokePx = Math.max(1, TOKENS.outlineWidth * (size / CARD_TEX_SIZE))
    const dilateR = Math.max(1, strokePx * 0.5)
    const maxOffset = Math.ceil(dilateR)
    const offsets: { dx: number; dy: number; w: number }[] = []
    for (let oy = -maxOffset; oy <= maxOffset; oy++) {
      for (let ox = -maxOffset; ox <= maxOffset; ox++) {
        const dist = Math.hypot(ox, oy)
        if (dist > dilateR) continue
        const w = dist <= dilateR - 1 ? 1 : Math.max(0.35, 1 - (dist - (dilateR - 1)) * 0.65)
        offsets.push({ dx: ox, dy: oy, w })
      }
    }

    const out = ctx.createImageData(size, size)
    const dst = out.data
    const clipR2 = (radius - 0.5) * (radius - 0.5)

    for (let y = 0; y < size; y++) {
      const dy = y - half
      for (let x = 0; x < size; x++) {
        const dx = x - half
        if (dx * dx + dy * dy > clipR2) continue

        let best = 0
        for (let k = 0; k < offsets.length; k++) {
          const o = offsets[k]
          const sx = x + o.dx
          const sy = y + o.dy
          if (sx < 0 || sx >= size || sy < 0 || sy >= size) continue
          const v = rawEdge[sy * size + sx] * o.w
          if (v > best) best = v
        }
        if (best <= 0.04) continue

        const p = (y * size + x) * 4
        dst[p] = 255
        dst[p + 1] = 255
        dst[p + 2] = 255
        dst[p + 3] = Math.round(Math.min(1, best) * 255)
      }
    }

    ctx.putImageData(out, 0, 0)
  } catch {
    drawOutlineFallbackDisc(canvas, fallback, down)
  }
}

function sameNonHpVisuals(a: TokenSpec, b: TokenSpec): boolean {
  return (
    a.kind === b.kind &&
    a.baseRadius === b.baseRadius &&
    a.art === b.art &&
    a.fallback === b.fallback &&
    a.family === b.family &&
    a.outlineOnly === b.outlineOnly &&
    a.mine === b.mine &&
    a.honor.gold === b.honor.gold &&
    a.honor.green === b.honor.green &&
    a.honor.blue === b.honor.blue &&
    a.state === b.state &&
    a.hidden === b.hidden
  )
}

interface HopState {
  from: THREE.Vector3
  to: THREE.Vector3
  startSec: number
  durationSec: number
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
  cardSize: number
  baseSize: number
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

interface TokenEntry {
  spec: TokenSpec
  group: THREE.Group
  card: THREE.Mesh
  baseCardY: number
  badge: BadgeInfo | null
  materials: THREE.Material[]
  hpMeshes: THREE.Mesh[]
  hpMaterials: THREE.Material[]
  hop: HopState | null
  fade: FadeAnim | null
  echo: EchoAnim | null
  shimmer: ShimmerAnim | null
  petals: PetalAnim[]
  light: THREE.PointLight | null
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
  private stemMat: THREE.MeshStandardMaterial | null = null
  private hiddenStemMat: THREE.MeshStandardMaterial | null = null
  private haloTex: THREE.Texture | null = null
  private liftKey: string | null = null
  private liftHeight = 0
  private disposed = false

  constructor(opts: TokensOptions = {}) {
    this.opts = opts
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
    const prevHeight = this.liftHeight
    this.liftKey = key
    this.liftHeight = nextHeight

    if (prevKey && prevKey !== key) {
      const prev = this.entries.get(prevKey)
      if (prev) {
        if (prev.hop) prev.group.position.y -= prevHeight
        else prev.group.position.y = prev.spec.centre[1]
      }
    }
    if (key) {
      const entry = this.entries.get(key)
      if (entry) {
        if (entry.hop) entry.group.position.y += nextHeight - (prevKey === key ? prevHeight : 0)
        else entry.group.position.y = entry.spec.centre[1] + nextHeight
      }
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
        const lift = spec.key === this.liftKey ? this.liftHeight : 0
        entry.group.position.set(spec.centre[0], spec.centre[1] + lift, spec.centre[2])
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
        this.rebuildEntryVisuals(existing, spec)
      } else if (prevSpec.hpPct !== spec.hpPct) {
        this.rebuildHpRing(existing, spec)
      }

      const lift = spec.key === this.liftKey ? this.liftHeight : 0
      if (reduced) {
        existing.hop = null
        existing.group.position.set(spec.centre[0], spec.centre[1] + lift, spec.centre[2])
      } else if (squareChanged && TOKENS.hopMs > 0) {
        existing.hop = {
          from: existing.group.position.clone(),
          to: new THREE.Vector3(spec.centre[0], spec.centre[1], spec.centre[2]),
          startSec: nowSec,
          durationSec: TOKENS.hopMs / 1000,
        }
      } else if (centreChanged) {
        if (existing.hop) {
          existing.hop.to.set(spec.centre[0], spec.centre[1], spec.centre[2])
        } else {
          existing.group.position.set(spec.centre[0], spec.centre[1] + lift, spec.centre[2])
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
      this.group.remove(entry.group)
      this.disposeEntry(entry)
      this.entries.delete(key)
    }

    this.reconcileLights(specs)
  }

  /** Advance active move hops and family animations at virtual time `nowSec`. Returns true while animating. */
  update(nowSec: number): boolean {
    if (this.disposed) return false

    const reduced = prefersReducedMotion()
    let animating = false

    for (const entry of this.entries.values()) {
      const hop = entry.hop
      if (hop) {
        const lift = entry.spec.key === this.liftKey ? this.liftHeight : 0
        if (reduced || hop.durationSec <= 0) {
          entry.group.position.copy(hop.to)
          entry.group.position.y += lift
          entry.hop = null
        } else {
          const raw = (nowSec - hop.startSec) / hop.durationSec
          if (raw >= 1) {
            entry.group.position.copy(hop.to)
            entry.group.position.y += lift
            entry.hop = null
          } else {
            const k = Math.max(0, raw)
            const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
            entry.group.position.lerpVectors(hop.from, hop.to, eased)
            entry.group.position.y += Math.sin(k * Math.PI) * TOKENS.hopHeight + lift
            animating = true
          }
        }
      }

      const hiddenMult = entry.spec.hidden ? TOKENS.ghostOpacity : 1

      if (entry.fade) {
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
    const uprightLeanDeg = pitchDeg > STANDEES_LEAN.topPitchDeg ? STANDEES_LEAN.flatLean : STANDEES_LEAN.cardLean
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

    for (const entry of this.entries.values()) {
      const leanRad = entry.spec.state === 'down' ? downLeanRad : uprightLeanRad
      entry.card.rotation.set(-leanRad, yaw, 0)

      if (entry.badge) {
        const b = entry.badge
        this.badgeOffset
          .set(BADGE_OFFSET_X * b.cardSize, BADGE_OFFSET_Y * b.cardSize, BADGE_OFFSET_Z)
          .applyQuaternion(entry.card.quaternion)
        b.mesh.position.copy(entry.card.position).add(this.badgeOffset)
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
    this.stemMat = null
    this.hiddenStemMat = null
    this.liftKey = null
    this.liftHeight = 0
  }

  private createEntry(spec: TokenSpec): TokenEntry {
    const group = new THREE.Group()
    group.userData.tokenKey = spec.key
    const entry: TokenEntry = {
      spec,
      group,
      card: new THREE.Mesh(),
      baseCardY: TOKENS.baseHeight + TOKENS.cardLift,
      badge: null,
      materials: [],
      hpMeshes: [],
      hpMaterials: [],
      hop: null,
      fade: null,
      echo: null,
      shimmer: null,
      petals: [],
      light: null,
    }
    this.buildEntryContents(entry, spec)
    return entry
  }

  private rebuildEntryVisuals(entry: TokenEntry, spec: TokenSpec): void {
    this.disposeEntry(entry)
    entry.group.clear()
    this.buildEntryContents(entry, spec)
  }

  private buildEntryContents(entry: TokenEntry, spec: TokenSpec): void {
    const baseMat = this.getBaseMat(spec.hidden)
    const drumH = TOKENS.baseHeight * BASE_DRUM_SHARE
    const chamferH = TOKENS.baseHeight * BASE_CHAMFER_SHARE

    const base = new THREE.Mesh(this.getBaseGeom(), baseMat)
    base.position.set(0, drumH * 0.5, 0)
    base.scale.set(spec.baseRadius, drumH, spec.baseRadius)
    base.castShadow = !spec.hidden
    base.receiveShadow = true
    entry.group.add(base)

    const baseChamfer = new THREE.Mesh(this.getBaseTopGeom(), baseMat)
    baseChamfer.position.set(0, drumH + chamferH * 0.5, 0)
    baseChamfer.scale.set(spec.baseRadius, chamferH, spec.baseRadius)
    baseChamfer.castShadow = !spec.hidden
    baseChamfer.receiveShadow = true
    entry.group.add(baseChamfer)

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
      band.position.set(0, TOKENS.baseHeight * SIDE_BAND_Y_SHARE, 0)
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

    this.buildBaseRings(entry, spec)

    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const cardSize = TOKENS.cardHeight * scaleFactor

    if (TOKENS.cardLift > 0) {
      const stemRadius = STEM_RADIUS * Math.max(0.75, Math.min(2.0, scaleFactor))
      const stem = new THREE.Mesh(this.getStemGeom(), this.getStemMat(spec.hidden))
      stem.name = 'card-stem'
      stem.position.set(0, TOKENS.baseHeight + TOKENS.cardLift * 0.5, 0)
      stem.scale.set(stemRadius, TOKENS.cardLift + STEM_OVERLAP, stemRadius)
      stem.castShadow = !spec.hidden
      stem.receiveShadow = true
      entry.group.add(stem)
    }

    const { mat: cardMat, uniforms: cardUniforms } = this.makeCardMaterial(spec, fam)
    entry.materials.push(cardMat)

    const baseCardY = TOKENS.baseHeight + TOKENS.cardLift
    entry.baseCardY = baseCardY

    const card = new THREE.Mesh(this.getCardGeom(), cardMat)
    card.rotation.order = 'YXZ'
    card.position.set(0, baseCardY, 0)
    card.scale.set(cardSize, cardSize, 1)
    card.userData.noGBuffer = true
    if (spec.state === 'down') {
      card.rotation.x = -THREE.MathUtils.degToRad(TOKENS.downTilt)
    }
    entry.card = card
    entry.group.add(card)

    const renderOrder = spec.hidden ? GHOST_RENDER_ORDER : 0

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
      ghostRing.position.set(0, TOKENS.baseHeight + GHOST_RING_LIFT, 0)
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
    const renderOrder = spec.hidden ? GHOST_RENDER_ORDER : 0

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
    track.position.set(0, TOKENS.baseHeight + HP_TRACK_LIFT, 0)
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
      arc.position.set(0, TOKENS.baseHeight + HP_ARC_LIFT, 0)
      arc.userData.noGBuffer = true
      arc.castShadow = false
      arc.receiveShadow = false
      arc.renderOrder = renderOrder
      entry.hpMeshes.push(arc)
      entry.group.add(arc)
    }
  }

  private buildBaseRings(entry: TokenEntry, spec: TokenSpec): void {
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
      ring.position.set(0, RING_LIFT, 0)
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

    const offset = new THREE.Vector3(
      BADGE_OFFSET_X * cardSize,
      BADGE_OFFSET_Y * cardSize,
      BADGE_OFFSET_Z,
    ).applyQuaternion(entry.card.quaternion)
    badge.position.copy(entry.card.position).add(offset)
    badge.scale.set(baseSize, baseSize, 1)

    entry.badge = {
      mesh: badge,
      cardSize,
      baseSize,
    }
    return badge
  }

  private makeCardMaterial(
    spec: TokenSpec,
    fam: FamilyEffectConfig | null,
  ): { mat: THREE.MeshBasicMaterial; uniforms: CardShaderUniforms | null } {
    const down = spec.state === 'down'
    const rim = rgbCss(cardRimColor(spec))
    const tex = this.getCardTexture(spec.art, spec.fallback, rim, down, spec.outlineOnly)
    const tint = new THREE.Color(1, 1, 1)
    if (spec.outlineOnly && fam) {
      tint.copy(srgbColor(fam.color))
      if (down) {
        tint.lerp(srgbColor(TOKENS.downColor), 0.6)
      } else if (spec.state === 'bloodied') {
        tint.lerp(srgbColor(TOKENS.bloodiedColor), BLOODIED_TINT_MIX)
      }
    } else if (down) {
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
    const needsShader =
      fam?.effect === 'shimmer' || fam?.effect === 'echo' || spec.outlineOnly || spec.hidden || cardEmissive > 0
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

    mat.customProgramCacheKey = () => 'token-card-effect-v3'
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
#endif`,
        )
    }

    return { mat, uniforms }
  }

  private getCardTexture(
    art: string | null,
    fallback: string,
    rimColor: string,
    down: boolean,
    outlineOnly: boolean,
  ): THREE.Texture {
    const suffix = `${down ? '|down' : ''}${outlineOnly ? '|outline' : ''}`
    const key = art
      ? `${art}${outlineOnly ? '' : `|${rimColor}`}${suffix}`
      : `fallback:${outlineOnly ? 'outline' : rimColor}:${fallback}${suffix}`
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

    if (outlineOnly) {
      drawOutlineFallbackDisc(canvas, fallback, down)
    } else {
      drawFallbackDisc(canvas, fallback, rimColor, down)
    }
    tex.needsUpdate = true

    if (art) {
      const img = new Image()
      img.onload = () => {
        if (this.disposed) return
        if (outlineOnly) {
          drawOutlinePortraitDisc(canvas, img, fallback, down)
        } else {
          drawPortraitDisc(canvas, img, rimColor, down)
        }
        tex.needsUpdate = true
        this.opts.onLoad?.()
      }
      img.onerror = () => {
        if (this.disposed) return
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
