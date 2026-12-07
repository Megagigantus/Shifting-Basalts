// Object standees from icon art: floor objects lie flat as decals,
// and upright objects stand as Y-turning cards on bevelled basalt hex bases.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { isFloorObject } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { makeBasaltMaterial } from './doorways'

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
      specs.push({
        id: piece.id,
        mode: 'upright',
        centre: [cx, floor, cz],
        footprint,
        floor,
        cardSize: STANDEES.cardHeight * Math.max(piece.w, piece.h),
        baseRadius: STANDEES.baseRadius * Math.min(piece.w, piece.h),
        baseHeight: STANDEES.baseHeight,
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

/** Three.js floor decals, upright Y-turning card meshes, and bevelled basalt hex bases for object standees. */
export class Standees {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures = new Map<string, THREE.Texture>()
  private readonly cards: THREE.Mesh[] = []
  private readonly camDir = new THREE.Vector3()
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

    for (const spec of specs) {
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
      } else {
        const cardMat = getCardMat(spec.id)
        if (!cardMat) continue
        const baseRadius = spec.baseRadius ?? STANDEES.baseRadius * Math.min(spec.footprint[0], spec.footprint[1])
        const baseHeight = spec.baseHeight ?? STANDEES.baseHeight
        const cardSize = spec.cardSize ?? STANDEES.cardHeight * Math.max(spec.footprint[0], spec.footprint[1])

        const base = new THREE.Mesh(getBaseGeom(), getBaseMat())
        base.position.set(spec.centre[0], spec.floor + baseHeight * 0.5, spec.centre[2])
        base.scale.set(baseRadius, baseHeight, baseRadius)
        base.castShadow = true
        base.receiveShadow = true
        this.group.add(base)

        const card = new THREE.Mesh(getCardGeom(), cardMat)
        card.rotation.order = 'YXZ'
        card.position.set(spec.centre[0], spec.floor + baseHeight - STANDEES.cardSink, spec.centre[2])
        card.scale.set(cardSize, cardSize, 1)
        card.userData.noGBuffer = true
        this.cards.push(card)
        this.group.add(card)
      }
    }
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
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures.values()) t.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.textures.clear()
  }
}
