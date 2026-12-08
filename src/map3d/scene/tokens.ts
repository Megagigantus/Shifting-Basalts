// Creature portrait tokens on the 3D battle map: pure deterministic spec
// builder (tokenSpecs) and Three.js upright portrait discs on bevelled round
// basalt bases with mine/honor rings, Bloodied/Down markers, and move hops.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { dims } from '../../rules/battleMap'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan } from '../plan/layout'
import { makeBasaltMaterial } from './doorways'

export const TOKEN_KINDS = ['player', 'summon', 'enemy', 'boss'] as const
export type TokenKind = (typeof TOKEN_KINDS)[number]

export type RgbColor = [number, number, number]

export interface TokensConfig {
  baseRadius: number
  baseHeight: number
  baseTone: number
  cardHeight: number
  cardLift: number
  rimWidth: number
  mineColor: RgbColor
  honorGold: [number, number, number, number, number]
  honorGreen: RgbColor
  honorBlue: RgbColor
  bloodiedColor: RgbColor
  downColor: RgbColor
  downTilt: number
  hiddenOpacity: number
  hopMs: number
  hopHeight: number
  markerSize: number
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
const STANDEES_LEAN = map3dData.standees as unknown as {
  cardLean: number
  flatLean: number
  topPitchDeg: number
}

const BASE_RADIAL_SEGMENTS = 32
const BASE_BEVEL = 0.88
const RING_RADIAL_SEGMENTS = 40
const RING_LIFT = 0.012
const CARD_TEX_SIZE = 256
const ALPHA_TEST = 0.4
const BLOODIED_TINT_MIX = 0.35

const KIND_RIM_CSS: Record<TokenKind, string> = {
  player: '#c9a35a',
  summon: '#6ab98a',
  enemy: '#c96a5a',
  boss: '#9a5ac9',
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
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

function drawFallbackDisc(canvas: HTMLCanvasElement, fallback: string, rimColor: string, down: boolean): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const size = canvas.width
  const half = size * 0.5
  const rimPx = Math.max(2, half * TOKENS.rimWidth)
  const radius = half - rimPx * 0.5 - 1

  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.fillStyle = down ? '#1a1b1f' : '#181b22'
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.fill()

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

function drawPortraitDisc(canvas: HTMLCanvasElement, img: HTMLImageElement, rimColor: string, down: boolean): void {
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
  if (down) {
    ctx.filter = 'grayscale(1)'
  }
  const iw = img.naturalWidth || img.width || size
  const ih = img.naturalHeight || img.height || size
  const scale = Math.max((radius * 2) / iw, (radius * 2) / ih)
  const dw = iw * scale
  const dh = ih * scale
  ctx.drawImage(img, half - dw * 0.5, half - dh * 0.5, dw, dh)
  ctx.restore()

  ctx.save()
  ctx.lineWidth = rimPx
  ctx.strokeStyle = down ? '#6d717a' : rimColor
  ctx.beginPath()
  ctx.arc(half, half, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function sameVisuals(a: TokenSpec, b: TokenSpec): boolean {
  return (
    a.kind === b.kind &&
    a.baseRadius === b.baseRadius &&
    a.art === b.art &&
    a.fallback === b.fallback &&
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

interface TokenEntry {
  spec: TokenSpec
  group: THREE.Group
  card: THREE.Mesh
  materials: THREE.Material[]
  hop: HopState | null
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

  private baseGeom: THREE.CylinderGeometry | null = null
  private cardGeom: THREE.PlaneGeometry | null = null
  private markerGeom: THREE.OctahedronGeometry | null = null
  private baseMat: THREE.MeshStandardMaterial | null = null
  private hiddenBaseMat: THREE.MeshStandardMaterial | null = null
  private disposed = false

  constructor(opts: TokensOptions = {}) {
    this.opts = opts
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
        entry.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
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

      if (!sameVisuals(prevSpec, spec)) {
        this.rebuildEntryVisuals(existing, spec)
      }

      if (reduced) {
        existing.hop = null
        existing.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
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
          existing.group.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        }
      }

      existing.spec = spec
    }

    for (const [key, entry] of this.entries) {
      if (nextKeys.has(key)) continue
      this.group.remove(entry.group)
      this.disposeEntry(entry)
      this.entries.delete(key)
    }
  }

  /** Advance active move hops at virtual time `nowSec`. Returns true while any token is hopping. */
  update(nowSec: number): boolean {
    if (this.disposed) return false

    const reduced = prefersReducedMotion()
    let moving = false

    for (const entry of this.entries.values()) {
      const hop = entry.hop
      if (!hop) continue

      if (reduced || hop.durationSec <= 0) {
        entry.group.position.copy(hop.to)
        entry.hop = null
        continue
      }

      const raw = (nowSec - hop.startSec) / hop.durationSec
      if (raw >= 1) {
        entry.group.position.copy(hop.to)
        entry.hop = null
        continue
      }

      const k = Math.max(0, raw)
      const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
      entry.group.position.lerpVectors(hop.from, hop.to, eased)
      entry.group.position.y += Math.sin(k * Math.PI) * TOKENS.hopHeight
      moving = true
    }

    return moving
  }

  /** Turn every portrait card around world Y toward the camera; Down tokens keep their tilt. */
  faceCamera(camera: THREE.Camera): void {
    if (this.disposed || this.entries.size === 0) return

    camera.getWorldDirection(this.camDir)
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

    for (const entry of this.entries.values()) {
      const leanRad = entry.spec.state === 'down' ? downLeanRad : uprightLeanRad
      entry.card.rotation.set(-leanRad, yaw, 0)
    }
  }

  /** Dispose all token meshes, shared geometries, materials, and portrait textures. */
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

    this.baseGeom = null
    this.cardGeom = null
    this.markerGeom = null
    this.baseMat = null
    this.hiddenBaseMat = null
  }

  private createEntry(spec: TokenSpec): TokenEntry {
    const group = new THREE.Group()
    const entry: TokenEntry = {
      spec,
      group,
      card: new THREE.Mesh(),
      materials: [],
      hop: null,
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
    const base = new THREE.Mesh(this.getBaseGeom(), this.getBaseMat(spec.hidden))
    base.position.set(0, TOKENS.baseHeight * 0.5, 0)
    base.scale.set(spec.baseRadius, TOKENS.baseHeight, spec.baseRadius)
    base.castShadow = !spec.hidden
    base.receiveShadow = true
    entry.group.add(base)

    this.buildBaseRings(entry, spec)

    const scaleFactor = spec.baseRadius / TOKENS.baseRadius
    const cardSize = TOKENS.cardHeight * scaleFactor
    const cardMat = this.makeCardMaterial(spec)
    entry.materials.push(cardMat)

    const card = new THREE.Mesh(this.getCardGeom(), cardMat)
    card.rotation.order = 'YXZ'
    card.position.set(0, TOKENS.baseHeight + TOKENS.cardLift, 0)
    card.scale.set(cardSize, cardSize, 1)
    card.userData.noGBuffer = true
    if (spec.state === 'down') {
      card.rotation.x = -THREE.MathUtils.degToRad(TOKENS.downTilt)
    }
    entry.card = card
    entry.group.add(card)

    if (spec.state === 'bloodied' || spec.state === 'down') {
      const marker = this.buildStateMarker(entry, spec, cardSize, scaleFactor)
      entry.group.add(marker)
    }
  }

  private buildBaseRings(entry: TokenEntry, spec: TokenSpec): void {
    const opacityMult = spec.hidden ? TOKENS.hiddenOpacity : 1
    let r = spec.baseRadius * 1.01

    const addRing = (width: number, colorRgb: RgbColor, emissiveIntensity: number, opacity: number) => {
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
        depthWrite: opacity * opacityMult >= 1,
      })
      entry.materials.push(mat)

      const ring = new THREE.Mesh(this.getRingGeom(inner, outer), mat)
      ring.position.set(0, RING_LIFT, 0)
      ring.userData.noGBuffer = true
      entry.group.add(ring)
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

  private buildStateMarker(entry: TokenEntry, spec: TokenSpec, cardSize: number, scaleFactor: number): THREE.Mesh {
    const isBloodied = spec.state === 'bloodied'
    const color = srgbColor(isBloodied ? TOKENS.bloodiedColor : TOKENS.downColor)
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: isBloodied ? color : new THREE.Color(0, 0, 0),
      emissiveIntensity: isBloodied ? (spec.hidden ? 0.2 : 0.45) : 0,
      roughness: isBloodied ? 0.35 : 0.7,
      metalness: 0.1,
      transparent: spec.hidden,
      opacity: spec.hidden ? TOKENS.hiddenOpacity : 1,
      depthWrite: !spec.hidden,
    })
    entry.materials.push(mat)

    const mSize = TOKENS.markerSize * Math.max(0.7, Math.min(2.2, scaleFactor))
    const marker = new THREE.Mesh(this.getMarkerGeom(), mat)
    marker.userData.noGBuffer = true
    if (isBloodied) {
      marker.position.set(0, TOKENS.baseHeight + TOKENS.cardLift + cardSize + mSize * 0.75, 0)
      marker.scale.set(mSize * 0.7, mSize * 1.15, mSize * 0.7)
    } else {
      marker.position.set(0, TOKENS.baseHeight + TOKENS.cardLift + mSize * 0.85, 0)
      marker.scale.set(mSize * 0.9, mSize * 0.45, mSize * 0.9)
    }
    return marker
  }

  private makeCardMaterial(spec: TokenSpec): THREE.MeshBasicMaterial {
    const down = spec.state === 'down'
    const tex = this.getCardTexture(spec.art, spec.fallback, spec.kind, down)
    const tint = new THREE.Color(1, 1, 1)
    if (down) {
      tint.copy(srgbColor(TOKENS.downColor))
    } else if (spec.state === 'bloodied') {
      tint.lerp(srgbColor(TOKENS.bloodiedColor), BLOODIED_TINT_MIX)
    }

    return new THREE.MeshBasicMaterial({
      map: tex,
      color: tint,
      transparent: spec.hidden,
      opacity: spec.hidden ? TOKENS.hiddenOpacity : 1,
      alphaTest: ALPHA_TEST,
      side: THREE.DoubleSide,
      fog: true,
      toneMapped: true,
    })
  }

  private getCardTexture(art: string | null, fallback: string, kind: TokenKind, down: boolean): THREE.Texture {
    const suffix = down ? '|down' : ''
    const key = art ? `${art}${suffix}` : `fallback:${kind}:${fallback}${suffix}`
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

    const rim = KIND_RIM_CSS[kind]
    drawFallbackDisc(canvas, fallback, rim, down)
    tex.needsUpdate = true

    if (art) {
      const img = new Image()
      img.onload = () => {
        if (this.disposed) return
        drawPortraitDisc(canvas, img, rim, down)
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
      this.baseGeom = new THREE.CylinderGeometry(BASE_BEVEL, 1, 1, BASE_RADIAL_SEGMENTS)
      this.sharedGeometries.push(this.baseGeom)
    }
    return this.baseGeom
  }

  private getCardGeom(): THREE.PlaneGeometry {
    if (!this.cardGeom) {
      this.cardGeom = new THREE.PlaneGeometry(1, 1)
      this.cardGeom.translate(0, 0.5, 0)
      this.sharedGeometries.push(this.cardGeom)
    }
    return this.cardGeom
  }

  private getMarkerGeom(): THREE.OctahedronGeometry {
    if (!this.markerGeom) {
      this.markerGeom = new THREE.OctahedronGeometry(0.5, 0)
      this.sharedGeometries.push(this.markerGeom)
    }
    return this.markerGeom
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

  private getBaseMat(hidden: boolean): THREE.MeshStandardMaterial {
    if (!this.baseMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone)
      this.baseMat = makeBasaltMaterial(color)
      this.sharedMaterials.push(this.baseMat)
    }
    if (!hidden) return this.baseMat
    if (!this.hiddenBaseMat) {
      const stone = map3dData.propMaterials.stone as RgbColor
      const color = srgbColor(stone).multiplyScalar(TOKENS.baseTone)
      const mat = makeBasaltMaterial(color)
      mat.transparent = true
      mat.opacity = TOKENS.hiddenOpacity
      mat.depthWrite = false
      this.hiddenBaseMat = mat
      this.sharedMaterials.push(mat)
    }
    return this.hiddenBaseMat
  }

  private disposeEntry(entry: TokenEntry): void {
    for (const mat of entry.materials) mat.dispose()
    entry.materials.length = 0
  }
}
