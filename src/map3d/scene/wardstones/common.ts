// Shared parts for the six code-built Wardstone creature bodies: the stone and gold-seam
// materials, hex-plated ellipsoid shells over a gold core, part-count capping, and the
// common idle motion (sway, breath, Bloodied seam flicker).
import * as THREE from 'three'
import map3dData from '../../../data/map-3d.json'
import { seeded } from '../../plan/seeded'
import type { CreatureBody } from '../creatureBody'
import { createCollector, linearColor, makeRimStoneMaterial, type PrismCollector } from '../hexKit'

/** Tuning shared by every Wardstone body (map-3d.json wardstones.common). */
export interface WardstoneCommon {
  tiltJitterDeg: number
  lengthJitter: number
  toneJitter: number
  chamferRatio: number
  /** Plate spacing share of one plate area: below 1 the plates overlap a little so the gold shows as thin lines. */
  platePacking: number
  bodyTone: number
  rimColor: [number, number, number]
  rimStrength: number
  rimPower: number
  seamColor: [number, number, number]
  seamGlow: number
  seamBloodiedGlow: number
  seamFlickerHz: number
  seamInset: number
  swayAmpDeg: number
  swayPeriod: number
  breathAmp: number
}

/** The shared Wardstone tuning read from map-3d.json. */
export const WARDSTONE_COMMON = (map3dData as unknown as { wardstones: { common: WardstoneCommon } }).wardstones.common

/** Seeded random source, stone and seam materials, and the disposal lists for one Wardstone body. */
export interface WardstoneKit {
  rnd: () => number
  stone: THREE.MeshStandardMaterial
  seam: THREE.MeshStandardMaterial
  geometries: THREE.BufferGeometry[]
  materials: THREE.Material[]
  collector(): PrismCollector
}

const STONE_CACHE_KEY = 'basalt-lintel-stone-v1-wardstone-rim'
const SEAM_BASE_COLOR: [number, number, number] = [0.18, 0.11, 0.02]
const SEAM_ROUGHNESS = 0.4
const SEAM_METALNESS = 0.6
const CORE_WIDTH_SEGMENTS = 16
const CORE_HEIGHT_SEGMENTS = 12
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const ELLIPSOID_AREA_POWER = 1.6075
const MIN_CORE_RADIUS = 0.01

// The tuning each kit was made with, so the helpers below read the same numbers without extra arguments.
const kitConfigs = new WeakMap<WardstoneKit, WardstoneCommon>()

/** Make the seeded random source, stone and gold seam materials, and disposal lists for one body. */
export function createWardstoneKit(seed: number, cfg: WardstoneCommon = WARDSTONE_COMMON): WardstoneKit {
  const rnd = seeded((seed ^ 0x3b9ac1d7) >>> 0)
  const geometries: THREE.BufferGeometry[] = []
  const stone = makeRimStoneMaterial({
    bodyTone: cfg.bodyTone,
    rimColor: cfg.rimColor,
    rimStrength: cfg.rimStrength,
    rimPower: cfg.rimPower,
    cacheKey: STONE_CACHE_KEY,
  })
  const seam = new THREE.MeshStandardMaterial({
    color: linearColor(SEAM_BASE_COLOR),
    emissive: linearColor(cfg.seamColor),
    emissiveIntensity: cfg.seamGlow,
    roughness: SEAM_ROUGHNESS,
    metalness: SEAM_METALNESS,
  })
  const kit: WardstoneKit = {
    rnd,
    stone,
    seam,
    geometries,
    materials: [stone, seam],
    collector: () => createCollector(rnd, cfg, geometries),
  }
  kitConfigs.set(kit, cfg)
  return kit
}

/** Approximate surface area of an ellipsoid with semi-axes `r` (Knud Thomsen formula). */
function ellipsoidArea(r: THREE.Vector3): number {
  const p = ELLIPSOID_AREA_POWER
  const ab = Math.pow(r.x * r.y, p)
  const ac = Math.pow(r.x * r.z, p)
  const bc = Math.pow(r.y * r.z, p)
  return 4 * Math.PI * Math.pow((ab + ac + bc) / 3, 1 / p)
}

/** Largest number of times the plates are grown while fitting a plate cap. */
const MAX_GROW_STEPS = 12
/** Growth per fitting step once the first estimate still has too many plates. */
const GROW_STEP = 1.04

/**
 * Cover an ellipsoid surface with outward-facing hex plates that nearly touch (thin gaps between them).
 * Plates sit with their outer face on the surface; `yMin`/`yMax` and `zMin`/`zMax` (relative to `center`)
 * keep only plates whose centre is in that band. `maxPlates` caps the count without leaving holes: when the
 * natural count is higher, fewer and larger plates (radius grown by about sqrt(natural / allowed)) cover the
 * whole shell. Returns the plate count.
 */
export function addPlatedShell(
  col: PrismCollector,
  rnd: () => number,
  center: THREE.Vector3,
  radii: THREE.Vector3,
  plateRadius: number,
  plateDepth: number,
  opts: {
    yMin?: number
    yMax?: number
    zMin?: number
    zMax?: number
    maxPlates?: number
    toneScale?: number
  } = {},
): number {
  const yMin = opts.yMin ?? -Infinity
  const yMax = opts.yMax ?? Infinity
  const zMin = opts.zMin ?? -Infinity
  const zMax = opts.zMax ?? Infinity
  const toneScale = opts.toneScale ?? 1
  if (plateRadius <= 0 || plateDepth <= 0 || radii.x <= 0 || radii.y <= 0 || radii.z <= 0) return 0
  const cap = opts.maxPlates === undefined ? Infinity : Math.max(0, Math.floor(opts.maxPlates))
  if (cap === 0) return 0

  const spin = rnd() * Math.PI * 2
  const area = ellipsoidArea(radii)
  const place = (radius: number) => {
    const plateArea = 1.5 * Math.sqrt(3) * radius * radius
    const total = Math.max(1, Math.ceil(area / (plateArea * WARDSTONE_COMMON.platePacking)))
    const positions: THREE.Vector3[] = []
    const normals: THREE.Vector3[] = []
    for (let i = 0; i < total; i++) {
      // Fibonacci sphere: even spread of directions, then mapped onto the ellipsoid.
      const uy = 1 - (2 * (i + 0.5)) / total
      const ring = Math.sqrt(Math.max(0, 1 - uy * uy))
      const phi = i * GOLDEN_ANGLE + spin
      const ux = Math.cos(phi) * ring
      const uz = Math.sin(phi) * ring
      const normal = new THREE.Vector3(ux / radii.x, uy / radii.y, uz / radii.z).normalize()
      const pos = new THREE.Vector3(center.x + ux * radii.x, center.y + uy * radii.y, center.z + uz * radii.z)
      pos.addScaledVector(normal, -plateDepth * 0.5)
      const relY = pos.y - center.y
      const relZ = pos.z - center.z
      if (relY < yMin || relY > yMax || relZ < zMin || relZ > zMax) continue
      positions.push(pos)
      normals.push(normal)
    }
    return { positions, normals }
  }

  let radius = plateRadius
  let placed = place(radius)
  if (placed.positions.length > cap) {
    // Over the cap: fewer, larger plates so the shell stays fully covered instead of thinning into holes.
    radius = plateRadius * Math.sqrt(placed.positions.length / cap)
    placed = place(radius)
    for (let step = 0; step < MAX_GROW_STEPS && placed.positions.length > cap; step++) {
      radius *= GROW_STEP
      placed = place(radius)
    }
  }

  const { positions, normals } = placed
  const count = Math.min(cap, positions.length)
  for (let k = 0; k < count; k++) {
    const idx = count === positions.length ? k : Math.floor((k * positions.length) / count)
    col.add(radius, plateDepth, positions[idx], normals[idx], toneScale)
  }
  return count
}

/** Add a gold ellipsoid just inside a plated shell so the gold shows only through the gaps between plates. */
export function addGoldCore(
  parent: THREE.Object3D,
  kit: WardstoneKit,
  center: THREE.Vector3,
  radii: THREE.Vector3,
  name: string,
): THREE.Mesh {
  const inset = (kitConfigs.get(kit) ?? WARDSTONE_COMMON).seamInset
  const geometry = new THREE.SphereGeometry(1, CORE_WIDTH_SEGMENTS, CORE_HEIGHT_SEGMENTS)
  kit.geometries.push(geometry)
  const mesh = new THREE.Mesh(geometry, kit.seam)
  mesh.name = name
  mesh.position.copy(center)
  mesh.scale.set(
    Math.max(MIN_CORE_RADIUS, radii.x - inset),
    Math.max(MIN_CORE_RADIUS, radii.y - inset),
    Math.max(MIN_CORE_RADIUS, radii.z - inset),
  )
  parent.add(mesh)
  return mesh
}

/**
 * Scale part counts down proportionally (floor, each at least 1) so the total is at most `maxParts`.
 * Counts already within the cap are returned unchanged; with more keys than `maxParts`, each gets 1.
 */
export function capCounts<K extends string>(wanted: Record<K, number>, maxParts: number): Record<K, number> {
  const keys = Object.keys(wanted) as K[]
  const sum = keys.reduce((acc, k) => acc + wanted[k], 0)
  if (sum <= maxParts) return { ...wanted }

  const out = {} as Record<K, number>
  if (keys.length >= maxParts) {
    for (const k of keys) out[k] = 1
    return out
  }

  const factor = maxParts / sum
  let total = 0
  for (const k of keys) {
    out[k] = Math.max(1, Math.floor(wanted[k] * factor))
    total += out[k]
  }
  // Rounding up to 1 can push the total over the cap; take the excess from the largest counts.
  while (total > maxParts) {
    let biggest: K | null = null
    for (const k of keys) {
      if (out[k] > 1 && (biggest === null || out[k] > out[biggest])) biggest = k
    }
    if (biggest === null) break
    out[biggest] -= 1
    total -= 1
  }
  return out
}

/** Wrap a built Wardstone body in the shared creature body shape with idle sway, breath and the Bloodied seam flicker. */
export function makeWardstoneBody(opts: {
  kit: WardstoneKit
  group: THREE.Group
  height: number
  torso: THREE.Object3D
  head?: THREE.Object3D | null
  cfg?: WardstoneCommon
}): CreatureBody {
  const { kit, group, height, torso } = opts
  const head = opts.head ?? null
  const cfg = opts.cfg ?? kitConfigs.get(kit) ?? WARDSTONE_COMMON

  const swayAmpRad = THREE.MathUtils.degToRad(cfg.swayAmpDeg)
  const omega = (Math.PI * 2) / Math.max(0.1, cfg.swayPeriod)
  const flickerOmega = Math.PI * 2 * cfg.seamFlickerHz
  const flickerPhase = kit.rnd() * Math.PI * 2
  const breathPhase = kit.rnd() * Math.PI * 2

  const torsoRestRot = torso.rotation.clone()
  const torsoRestScale = torso.scale.clone()
  const headRestRot = head ? head.rotation.clone() : null

  let bloodied = false
  let disposed = false

  const restPose = () => {
    torso.rotation.copy(torsoRestRot)
    torso.scale.copy(torsoRestScale)
    if (head && headRestRot) head.rotation.copy(headRestRot)
  }

  const steadyGlow = () => (bloodied ? cfg.seamBloodiedGlow : cfg.seamGlow)

  return {
    group,
    height,
    setBloodied(b) {
      bloodied = b
      kit.seam.emissiveIntensity = steadyGlow()
    },
    update(nowSec, reducedMotion) {
      if (reducedMotion) {
        restPose()
        kit.seam.emissiveIntensity = steadyGlow()
        return false
      }

      const phase = nowSec * omega
      const turn = Math.sin(phase) * swayAmpRad
      torso.rotation.set(
        torsoRestRot.x,
        torsoRestRot.y + turn,
        torsoRestRot.z + Math.sin(phase * 0.5 + 1) * swayAmpRad * 0.4,
      )
      if (head && headRestRot) {
        head.rotation.set(headRestRot.x, headRestRot.y - turn * 0.6, headRestRot.z)
      }
      const breath = 1 + Math.sin(phase * 1.7 + breathPhase) * cfg.breathAmp
      torso.scale.set(torsoRestScale.x * breath, torsoRestScale.y * breath, torsoRestScale.z * breath)

      if (bloodied) {
        const wave = Math.sin(nowSec * flickerOmega + flickerPhase)
        const harmonic = Math.sin(nowSec * flickerOmega * 2.7 + flickerPhase * 1.9)
        const flicker = 0.5 + 0.5 * (wave * 0.7 + harmonic * 0.3)
        kit.seam.emissiveIntensity = cfg.seamBloodiedGlow * (0.65 + 0.35 * flicker)
      } else {
        kit.seam.emissiveIntensity = cfg.seamGlow
      }
      return true
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const g of kit.geometries) g.dispose()
      for (const m of kit.materials) m.dispose()
    },
  }
}
