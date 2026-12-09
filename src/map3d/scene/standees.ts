// Object standees from icon art: floor objects lie flat as decals,
// and upright objects stand as Y-turning cards on bevelled basalt hex bases.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { isFloorObject } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { makeBasaltMaterial } from './doorways'

/** A glowing object (a brazier): a soft gold flame sprite over its card and a warm pool of light on the floor around it. */
export interface StandeeGlowConfig {
  /** sRGB colour of both glows (the gold of the palette, never ember orange). */
  color: [number, number, number]
  /** Where the flame sprite sits, as a share of the card's height above its foot. */
  flameHeight: number
  /** Flame sprite diameter in squares, and its additive opacity. */
  flameSize: number
  flameOpacity: number
  /** Radius in squares of the warm pool on the floor around the object, and its additive opacity. */
  poolRadius: number
  poolOpacity: number
}

export interface StandeesConfig {
  skip: string[]
  floorLift: number
  floorInset: number
  floorEmissive: number
  baseRadius: number
  baseHeight: number
  baseBevel: number
  baseTone: number
  cardHeight: number
  cardTint: number
  cardSink: number
  cardLean: number
  flatLean: number
  topPitchDeg: number
  /** Floating objects: squares the card hovers above the floor with no base, by object art id. */
  lift: Record<string, number>
  liftBob: number
  liftBobSeconds: number
  liftShadowRadius: number
  liftShadowOpacity: number
  /** Objects that leave or join at a phase change fade (and sink or rise) over this long. */
  fadeSeconds: number
  fadeSink: number
  /** Objects that glow, by object art id. */
  glow: Record<string, StandeeGlowConfig>
}

export const STANDEES = map3dData.standees as unknown as StandeesConfig

export type StandeeMode = 'floor' | 'upright'

export interface StandeeSpec {
  id: string
  mode: StandeeMode
  centre: [number, number, number]
  footprint: [number, number]
  floor: number
  cardSize?: number
  baseRadius?: number
  baseHeight?: number
  /** Floating objects only: squares the card floats above the floor (map-3d.json standees.lift). */
  lift?: number
}

/** A stable key for a standee (art id plus position), so a rebuilt room can tell which objects stayed, left or joined. */
export function standeeKey(spec: Pick<StandeeSpec, 'id' | 'centre'>): string {
  return `${spec.id}@${spec.centre[0].toFixed(3)},${spec.centre[2].toFixed(3)}`
}

export interface StandeesOptions {
  onLoad?: () => void
}

// Decals sit above the tallest floor-top jitter so no column top cuts through them.
const FLOOR_JITTER = map3dData.heights.floorJitter
const ALPHA_TEST = 0.4
const FLOOR_ROUGHNESS = 0.85
const BASE_RADIAL_SEGMENTS = 6
const MIN_DECAL_SPAN = 0.01
const SHADOW_SEGMENTS = 24
const SHADOW_TEX_SIZE = 64
const FADE_ALPHA_TEST = 0.02

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

function hashKey(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const iconModules = import.meta.glob('../../art/objects/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

const OBJECT_ICON_URLS = new Map<string, string>()
for (const [path, url] of Object.entries(iconModules)) {
  const match = /[\\/]([^\\/]+)\.webp$/.exec(path)
  if (match && typeof url === 'string') {
    OBJECT_ICON_URLS.set(match[1], url)
  }
}

/** Object art ids that have an icon file in src/art/objects/. */
export const OBJECT_ICON_IDS: ReadonlySet<string> = new Set(OBJECT_ICON_URLS.keys())

function highestFloorInFootprint(plan: Plan, x: number, y: number, w: number, h: number): number | null {
  let highest = -Infinity
  for (let dy = 0; dy < h; dy++) {
    const gy = y + dy
    if (gy < 0 || gy >= plan.n) continue
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      if (gx < 0 || gx >= plan.n) continue
      const sq = plan.sq[gy * plan.n + gx]
      if (sq && sq.h > highest) {
        highest = sq.h
      }
    }
  }
  return Number.isFinite(highest) ? highest : null
}

/** Deterministically compute standee placements for public objects that have icon art and are not skipped. */
export function standeeLayout(
  plan: Plan,
  look: Pick<RoomLook, 'structure'>,
  knownIds: ReadonlySet<string> = OBJECT_ICON_IDS,
): StandeeSpec[] {
  const skip = new Set(STANDEES.skip)
  const half = plan.n / 2
  const specs: StandeeSpec[] = []

  for (const piece of look.structure) {
    if (piece.kind !== 'object') continue
    if (skip.has(piece.id)) continue
    if (!knownIds.has(piece.id)) continue
    if (piece.w <= 0 || piece.h <= 0) continue

    const floor = highestFloorInFootprint(plan, piece.x, piece.y, piece.w, piece.h)
    if (floor === null) continue

    const cx = piece.x + piece.w * 0.5 - half
    const cz = piece.y + piece.h * 0.5 - half
    const footprint: [number, number] = [piece.w, piece.h]

    if (isFloorObject(piece.id)) {
      specs.push({
        id: piece.id,
        mode: 'floor',
        centre: [cx, floor + FLOOR_JITTER + STANDEES.floorLift, cz],
        footprint,
        floor,
      })
    } else {
      const lift = Object.hasOwn(STANDEES.lift, piece.id) ? STANDEES.lift[piece.id] : 0
      specs.push({
        id: piece.id,
        mode: 'upright',
        centre: [cx, floor, cz],
        footprint,
        floor,
        cardSize: STANDEES.cardHeight * Math.max(piece.w, piece.h),
        baseRadius: STANDEES.baseRadius * Math.min(piece.w, piece.h),
        baseHeight: STANDEES.baseHeight,
        ...(lift > 0 ? { lift } : {}),
      })
    }
  }

  specs.sort(
    (a, b) =>
      a.centre[2] - b.centre[2] ||
      a.centre[0] - b.centre[0] ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )

  return specs
}

/** One mesh of a standee and how it moves while the standee sinks, rises or fades. */
interface StandeePart {
  mesh: THREE.Mesh
  baseY: number
  /** Sinks into the floor while fading (bases and cards, not flat decals or shadows). */
  sinks: boolean
  /** Has its own material that can fade (the shared basalt base only sinks). */
  fades: boolean
}

interface StandeeFade {
  mode: 'in' | 'out'
  startSec: number
  originals: Map<THREE.Mesh, THREE.Material | THREE.Material[]>
  clones: THREE.Material[]
}

interface StandeeEntry {
  key: string
  parts: StandeePart[]
  card: THREE.Mesh | null
  cardBaseY: number
  lift: number
  bobPhase: number
  fade: StandeeFade | null
  gone: boolean
}

function smooth01(k: number): number {
  const c = Math.min(1, Math.max(0, k))
  return c * c * (3 - 2 * c)
}

/** Three.js floor decals, upright Y-turning card meshes, and bevelled basalt hex bases for object standees. */
export class Standees {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures = new Map<string, THREE.Texture>()
  private readonly cards: THREE.Mesh[] = []
  private readonly entries: StandeeEntry[] = []
  private readonly camDir = new THREE.Vector3()
  private shadowTex: THREE.Texture | null = null
  private glowTex: THREE.Texture | null = null
  private disposed = false

  constructor(specs: readonly StandeeSpec[], opts?: StandeesOptions) {
    if (specs.length === 0) return

    // TextureLoader uses HTML Image elements via document; guard for non-DOM test environments.
    const loader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null

    const getTexture = (id: string): THREE.Texture | null => {
      const existing = this.textures.get(id)
      if (existing) return existing
      const url = OBJECT_ICON_URLS.get(id)
      if (!url) return null

      const tex = loader
        ? loader.load(url, () => {
            if (this.disposed) return
            opts?.onLoad?.()
          })
        : new THREE.Texture()
      tex.colorSpace = THREE.SRGBColorSpace
      tex.generateMipmaps = true
      this.textures.set(id, tex)
      return tex
    }

    let floorGeom: THREE.PlaneGeometry | null = null
    let cardGeom: THREE.PlaneGeometry | null = null
    let baseGeom: THREE.CylinderGeometry | null = null
    let baseMat: THREE.MeshStandardMaterial | null = null
    let shadowGeom: THREE.CircleGeometry | null = null
    let shadowMat: THREE.MeshBasicMaterial | null = null
    const floorMats = new Map<string, THREE.MeshStandardMaterial>()
    const cardMats = new Map<string, THREE.MeshBasicMaterial>()

    const getFloorGeom = (): THREE.PlaneGeometry => {
      if (!floorGeom) {
        floorGeom = new THREE.PlaneGeometry(1, 1)
        floorGeom.rotateX(-Math.PI * 0.5)
        this.geometries.push(floorGeom)
      }
      return floorGeom
    }

    const getCardGeom = (): THREE.PlaneGeometry => {
      if (!cardGeom) {
        cardGeom = new THREE.PlaneGeometry(1, 1)
        // Pivot on the bottom edge so leaning back keeps the card seated over its base.
        cardGeom.translate(0, 0.5, 0)
        this.geometries.push(cardGeom)
      }
      return cardGeom
    }

    const getBaseGeom = (): THREE.CylinderGeometry => {
      if (!baseGeom) {
        baseGeom = new THREE.CylinderGeometry(STANDEES.baseBevel, 1, 1, BASE_RADIAL_SEGMENTS)
        this.geometries.push(baseGeom)
      }
      return baseGeom
    }

    const getBaseMat = (): THREE.MeshStandardMaterial => {
      if (!baseMat) {
        const stone = map3dData.propMaterials.stone as [number, number, number]
        const color = new THREE.Color().setRGB(...stone, THREE.SRGBColorSpace).multiplyScalar(STANDEES.baseTone)
        baseMat = makeBasaltMaterial(color)
        this.materials.push(baseMat)
      }
      return baseMat
    }

    const getFloorMat = (id: string): THREE.MeshStandardMaterial | null => {
      const existing = floorMats.get(id)
      if (existing) return existing
      const tex = getTexture(id)
      if (!tex) return null

      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: false, // cut-out (alphaTest) so the floor never shows through the art
        alphaTest: ALPHA_TEST,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        emissiveMap: tex,
        emissive: new THREE.Color(1, 1, 1).multiplyScalar(STANDEES.floorEmissive),
        roughness: FLOOR_ROUGHNESS,
        metalness: 0,
        toneMapped: true,
      })
      floorMats.set(id, mat)
      this.materials.push(mat)
      return mat
    }

    const getCardMat = (id: string): THREE.MeshBasicMaterial | null => {
      const existing = cardMats.get(id)
      if (existing) return existing
      const tex = getTexture(id)
      if (!tex) return null

      const tint = STANDEES.cardTint
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: false,
        alphaTest: ALPHA_TEST,
        side: THREE.DoubleSide,
        color: new THREE.Color().setRGB(tint, tint, tint, THREE.SRGBColorSpace),
        fog: true,
        toneMapped: true,
      })
      cardMats.set(id, mat)
      this.materials.push(mat)
      return mat
    }

    const getShadowGeom = (): THREE.CircleGeometry => {
      if (!shadowGeom) {
        shadowGeom = new THREE.CircleGeometry(1, SHADOW_SEGMENTS)
        shadowGeom.rotateX(-Math.PI * 0.5)
        this.geometries.push(shadowGeom)
      }
      return shadowGeom
    }

    const getShadowMat = (): THREE.MeshBasicMaterial => {
      if (!shadowMat) {
        const tex = this.getShadowTexture()
        shadowMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(0, 0, 0),
          ...(tex ? { map: tex } : {}),
          transparent: true,
          opacity: STANDEES.liftShadowOpacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
        this.materials.push(shadowMat)
      }
      return shadowMat
    }

    const glowGeoms = new Map<string, THREE.CircleGeometry>()
    const glowMats = new Map<string, THREE.MeshBasicMaterial>()
    const flameMats = new Map<string, THREE.SpriteMaterial>()

    for (const spec of specs) {
      const key = standeeKey(spec)
      const entry: StandeeEntry = {
        key,
        parts: [],
        card: null,
        cardBaseY: 0,
        lift: 0,
        bobPhase: (hashKey(key) / 4294967296) * Math.PI * 2,
        fade: null,
        gone: false,
      }
      if (spec.mode === 'floor') {
        const mat = getFloorMat(spec.id)
        if (!mat) continue
        const quadW = Math.max(MIN_DECAL_SPAN, spec.footprint[0] - STANDEES.floorInset * 2)
        const quadH = Math.max(MIN_DECAL_SPAN, spec.footprint[1] - STANDEES.floorInset * 2)
        const mesh = new THREE.Mesh(getFloorGeom(), mat)
        mesh.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        mesh.scale.set(quadW, 1, quadH)
        mesh.receiveShadow = true
        mesh.castShadow = false
        // Decals write to the G-buffer so ambient occlusion sees a flat surface here, not the floor crevices beneath them.
        mesh.userData.noGBuffer = false
        this.group.add(mesh)
        entry.parts.push({ mesh, baseY: mesh.position.y, sinks: false, fades: true })
      } else {
        const cardMat = getCardMat(spec.id)
        if (!cardMat) continue
        const baseRadius = spec.baseRadius ?? STANDEES.baseRadius * Math.min(spec.footprint[0], spec.footprint[1])
        const baseHeight = spec.baseHeight ?? STANDEES.baseHeight
        const cardSize = spec.cardSize ?? STANDEES.cardHeight * Math.max(spec.footprint[0], spec.footprint[1])
        const lift = spec.lift && spec.lift > 0 ? spec.lift : 0

        if (lift === 0) {
          const base = new THREE.Mesh(getBaseGeom(), getBaseMat())
          base.position.set(spec.centre[0], spec.floor + baseHeight * 0.5, spec.centre[2])
          base.scale.set(baseRadius, baseHeight, baseRadius)
          base.castShadow = true
          base.receiveShadow = true
          this.group.add(base)
          entry.parts.push({ mesh: base, baseY: base.position.y, sinks: true, fades: false })
        } else {
          // A floating object has no base: a soft round shadow on the floor shows how high it hovers.
          const radius = STANDEES.liftShadowRadius * Math.min(spec.footprint[0], spec.footprint[1])
          const shadow = new THREE.Mesh(getShadowGeom(), getShadowMat())
          shadow.position.set(spec.centre[0], spec.floor + FLOOR_JITTER + STANDEES.floorLift, spec.centre[2])
          shadow.scale.set(radius, 1, radius)
          shadow.castShadow = false
          shadow.receiveShadow = false
          shadow.userData.noGBuffer = true
          this.group.add(shadow)
          entry.parts.push({ mesh: shadow, baseY: shadow.position.y, sinks: false, fades: true })
        }

        const card = new THREE.Mesh(getCardGeom(), cardMat)
        card.rotation.order = 'YXZ'
        const cardY = lift > 0 ? spec.floor + lift : spec.floor + baseHeight - STANDEES.cardSink
        card.position.set(spec.centre[0], cardY, spec.centre[2])
        card.scale.set(cardSize, cardSize, 1)
        card.userData.noGBuffer = true
        this.cards.push(card)
        this.group.add(card)
        entry.parts.push({ mesh: card, baseY: cardY, sinks: true, fades: true })
        entry.card = card
        entry.cardBaseY = cardY
        entry.lift = lift

        const glow = Object.hasOwn(STANDEES.glow, spec.id) ? STANDEES.glow[spec.id] : null
        if (glow) this.addGlow(entry, spec, glow, cardY, cardSize, glowGeoms, glowMats, flameMats)
      }
      this.entries.push(entry)
    }
  }

  /** A soft gold pool on the floor around a glowing object, and a flame sprite over its card; both additive and look-only. */
  private addGlow(
    entry: StandeeEntry,
    spec: StandeeSpec,
    glow: StandeeGlowConfig,
    cardY: number,
    cardSize: number,
    glowGeoms: Map<string, THREE.CircleGeometry>,
    glowMats: Map<string, THREE.MeshBasicMaterial>,
    flameMats: Map<string, THREE.SpriteMaterial>,
  ): void {
    const tex = this.getGlowTexture()
    const color = new THREE.Color().setRGB(glow.color[0], glow.color[1], glow.color[2], THREE.SRGBColorSpace)

    if (glow.poolOpacity > 0 && glow.poolRadius > 0) {
      let geom = glowGeoms.get(spec.id)
      if (!geom) {
        geom = new THREE.CircleGeometry(1, SHADOW_SEGMENTS)
        geom.rotateX(-Math.PI * 0.5)
        this.geometries.push(geom)
        glowGeoms.set(spec.id, geom)
      }
      let mat = glowMats.get(spec.id)
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({
          color,
          ...(tex ? { map: tex } : {}),
          transparent: true,
          opacity: glow.poolOpacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
          toneMapped: false,
        })
        this.materials.push(mat)
        glowMats.set(spec.id, mat)
      }
      const pool = new THREE.Mesh(geom, mat)
      pool.name = 'standee-glow-pool'
      pool.position.set(spec.centre[0], spec.floor + FLOOR_JITTER + STANDEES.floorLift * 1.5, spec.centre[2])
      pool.scale.set(glow.poolRadius, 1, glow.poolRadius)
      pool.castShadow = false
      pool.receiveShadow = false
      pool.renderOrder = 2
      pool.userData.noGBuffer = true
      pool.raycast = () => {}
      this.group.add(pool)
      entry.parts.push({ mesh: pool, baseY: pool.position.y, sinks: false, fades: true })
    }

    if (glow.flameOpacity > 0 && glow.flameSize > 0) {
      let mat = flameMats.get(spec.id)
      if (!mat) {
        mat = new THREE.SpriteMaterial({
          color,
          ...(tex ? { map: tex } : {}),
          transparent: true,
          opacity: glow.flameOpacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })
        this.materials.push(mat)
        flameMats.set(spec.id, mat)
      }
      const flame = new THREE.Sprite(mat)
      flame.name = 'standee-glow-flame'
      const y = cardY + cardSize * glow.flameHeight
      flame.position.set(spec.centre[0], y, spec.centre[2])
      flame.scale.set(glow.flameSize, glow.flameSize, 1)
      flame.userData.noGBuffer = true
      flame.raycast = () => {}
      this.group.add(flame)
      entry.parts.push({ mesh: flame as unknown as THREE.Mesh, baseY: y, sinks: true, fades: true })
    }
  }

  /** The keys (see standeeKey) of every standee built here. */
  keys(): Set<string> {
    return new Set(this.entries.map((e) => e.key))
  }

  /** True while any standee is still fading, sinking or rising. */
  hasActiveFades(): boolean {
    return this.entries.some((e) => e.fade !== null)
  }

  /**
   * Phase change, outgoing room: standees whose key is in `keep` are hidden at once (the new room draws them),
   * and every other standee fades out and sinks. Reduced motion hides them all at once.
   */
  fadeOut(nowSec: number, keep: ReadonlySet<string>): void {
    if (this.disposed) return
    const instant = prefersReducedMotion() || STANDEES.fadeSeconds <= 0
    for (const entry of this.entries) {
      if (keep.has(entry.key) || instant) {
        this.hideEntry(entry)
      } else {
        this.startFade(entry, 'out', nowSec)
      }
    }
  }

  /** Phase change, incoming room: standees whose key is not in `existing` fade in and rise; the rest stay as they are. */
  fadeIn(nowSec: number, existing: ReadonlySet<string>): void {
    if (this.disposed || prefersReducedMotion() || STANDEES.fadeSeconds <= 0) return
    for (const entry of this.entries) {
      if (!existing.has(entry.key)) this.startFade(entry, 'in', nowSec)
    }
  }

  /** Advance fades and the slow bob of floating objects at virtual time `nowSec`. Returns true while animating. */
  update(nowSec: number): boolean {
    if (this.disposed) return false
    const reduced = prefersReducedMotion()
    let animating = false
    for (const entry of this.entries) {
      if (entry.gone || (entry.fade === null && entry.lift === 0)) continue
      let sink = 0
      const fade = entry.fade
      if (fade) {
        const raw = STANDEES.fadeSeconds > 0 ? (nowSec - fade.startSec) / STANDEES.fadeSeconds : 1
        if (reduced || raw >= 1) {
          if (fade.mode === 'out') this.hideEntry(entry)
          else this.endFade(entry)
          continue
        }
        const k = smooth01(raw)
        const alpha = fade.mode === 'out' ? 1 - k : k
        sink = (fade.mode === 'out' ? k : 1 - k) * STANDEES.fadeSink
        for (const mat of fade.clones) mat.opacity = alpha * (Number(mat.userData.baseOpacity) || 1)
        animating = true
      }
      const bob =
        entry.lift > 0 && !reduced && STANDEES.liftBob > 0
          ? STANDEES.liftBob * Math.sin((2 * Math.PI * nowSec) / Math.max(1e-4, STANDEES.liftBobSeconds) + entry.bobPhase)
          : 0
      if (entry.lift > 0 && !reduced) animating = true
      for (const part of entry.parts) {
        const lowered = part.sinks ? sink : 0
        part.mesh.position.y = part.baseY - lowered + (part.mesh === entry.card ? bob : 0)
      }
    }
    return animating
  }

  private startFade(entry: StandeeEntry, mode: 'in' | 'out', nowSec: number): void {
    if (entry.fade) this.endFade(entry)
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const clones: THREE.Material[] = []
    for (const part of entry.parts) {
      if (!part.fades) continue
      const source = part.mesh.material as THREE.Material
      const clone = source.clone()
      clone.transparent = true
      clone.depthWrite = false
      if ('alphaTest' in clone) clone.alphaTest = FADE_ALPHA_TEST
      clone.userData.baseOpacity = source.opacity
      clone.opacity = mode === 'in' ? 0 : source.opacity
      originals.set(part.mesh, part.mesh.material)
      part.mesh.material = clone
      clones.push(clone)
      this.materials.push(clone)
    }
    entry.fade = { mode, startSec: nowSec, originals, clones }
    if (mode === 'in') {
      for (const part of entry.parts) {
        if (part.sinks) part.mesh.position.y = part.baseY - STANDEES.fadeSink
      }
    }
  }

  /** Put the original (shared) materials back and free the faded copies. */
  private endFade(entry: StandeeEntry): void {
    const fade = entry.fade
    if (!fade) return
    for (const [mesh, original] of fade.originals) mesh.material = original
    for (const part of entry.parts) part.mesh.position.y = part.baseY
    for (const clone of fade.clones) clone.dispose()
    entry.fade = null
  }

  private hideEntry(entry: StandeeEntry): void {
    this.endFade(entry)
    entry.gone = true
    for (const part of entry.parts) part.mesh.visible = false
  }

  private getGlowTexture(): THREE.Texture | null {
    if (this.glowTex) return this.glowTex
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = SHADOW_TEX_SIZE
    canvas.height = SHADOW_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = SHADOW_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      // A long soft tail that reaches zero at the edge, so a pool never ends in a hard rim.
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
      grad.addColorStop(0.25, 'rgba(255, 255, 255, 0.5)')
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.17)')
      grad.addColorStop(0.75, 'rgba(255, 255, 255, 0.04)')
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, SHADOW_TEX_SIZE, SHADOW_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.glowTex = tex
    return tex
  }

  private getShadowTexture(): THREE.Texture | null {
    if (this.shadowTex) return this.shadowTex
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = SHADOW_TEX_SIZE
    canvas.height = SHADOW_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = SHADOW_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)')
      grad.addColorStop(0.5, 'rgba(0, 0, 0, 0.6)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, SHADOW_TEX_SIZE, SHADOW_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.shadowTex = tex
    return tex
  }

  /** Turn upright cards around world Y toward the camera, leaning back slightly or flat under a steep top view. */
  faceCamera(camera: THREE.Camera): void {
    if (this.disposed || this.cards.length === 0) return
    camera.getWorldDirection(this.camDir)
    let dirX = -this.camDir.x
    let dirZ = -this.camDir.z
    let horiz = Math.hypot(dirX, dirZ)
    const pitchDeg = THREE.MathUtils.radToDeg(Math.atan2(-this.camDir.y, horiz))

    if (horiz <= 1e-6) {
      // Looking straight up or down: fall back to the camera's world-up axis so cards align with screen-up.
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
    const leanDeg = pitchDeg > STANDEES.topPitchDeg ? STANDEES.flatLean : STANDEES.cardLean
    const leanRad = THREE.MathUtils.degToRad(leanDeg)

    for (const card of this.cards) {
      card.rotation.set(-leanRad, yaw, 0)
    }
  }

  /** Free all standee geometries, materials, and icon textures. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    this.cards.length = 0
    this.entries.length = 0
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures.values()) t.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.textures.clear()
    this.shadowTex?.dispose()
    this.shadowTex = null
    this.glowTex?.dispose()
    this.glowTex = null
  }
}
