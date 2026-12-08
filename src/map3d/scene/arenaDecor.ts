// Look-only floor decor for one boss arena in one phase, such as the Sun-Eater's Husk crater
// that opens when the shell shatters. It is only a picture on the floor: it never changes floor
// heights, walls or areas, and it never takes part in picking or dragging.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'

export type RgbColor = [number, number, number]

export interface ArenaDecorConfig {
  /** The arena phase it shows in (2 = once Bloodied). */
  phase: 1 | 2
  kind: 'crater'
  /** Centre in squares from the map's top-left, as in the 2D art. */
  center: [number, number]
  /** Radius in squares. */
  radius: number
  glow: RgbColor
  rimWidth: number
  rimColor: RgbColor
  rimOpacity: number
  shards: number
  shardSize: [number, number]
  shardColor: RgbColor
  shardOpacity: number
  glowOpacity: number
  pulseSeconds: number
  pulseAmount: number
  fadeSeconds: number
}

/** The decor entries from map-3d.json, keyed by boss arena id. */
export const ARENA_DECOR: Readonly<Record<string, ArenaDecorConfig>> = (() => {
  const out: Record<string, ArenaDecorConfig> = {}
  for (const [id, val] of Object.entries(map3dData.arenaDecor as unknown as Record<string, unknown>)) {
    if (id === '_note' || !val || typeof val !== 'object') continue
    out[id] = val as ArenaDecorConfig
  }
  return out
})()

/** A flat glass shard of the crater: a triangle, as corner offsets in squares from the crater centre. */
export interface CraterShard {
  tri: [[number, number], [number, number], [number, number]]
}

// Decals sit above the tallest floor-top jitter so no column top cuts through them.
const FLOOR_JITTER = map3dData.heights.floorJitter
const DECOR_LIFT = 0.025
const LAYER_STEP = 0.004
const RING_SEGMENTS = 64
const GLOW_SEGMENTS = 48
const GLOW_TEX_SIZE = 128
const SHARD_ASPECT: [number, number] = [0.3, 0.7]
const SHARD_INNER = 0.3
const SHARD_OUTER = 0.92
const RENDER_ORDER = 3

function srgb(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

/** The decor entry that applies to this look (its arena and its current phase), or null. */
export function arenaDecorFor(look: Pick<RoomLook, 'arena' | 'phase'>): { arenaId: string; config: ArenaDecorConfig } | null {
  if (!look.arena || !Object.hasOwn(ARENA_DECOR, look.arena)) return null
  const config = ARENA_DECOR[look.arena]
  if ((look.phase ?? 1) !== config.phase) return null
  return { arenaId: look.arena, config }
}

/** The glass shards of a crater, deterministic for a seed: loosely ringed between the glowing centre and the rim. */
export function craterShards(config: ArenaDecorConfig, seed: number): CraterShard[] {
  const rnd = seeded(seed >>> 0)
  const shards: CraterShard[] = []
  const [minSize, maxSize] = config.shardSize
  for (let i = 0; i < config.shards; i++) {
    const angle = ((i + rnd() * 0.8) / Math.max(1, config.shards)) * Math.PI * 2
    const dist = config.radius * (SHARD_INNER + rnd() * (SHARD_OUTER - SHARD_INNER))
    const size = minSize + rnd() * (maxSize - minSize)
    const aspect = SHARD_ASPECT[0] + rnd() * (SHARD_ASPECT[1] - SHARD_ASPECT[0])
    const rot = rnd() * Math.PI * 2
    const cx = Math.cos(angle) * dist
    const cz = Math.sin(angle) * dist
    const corners: [number, number][] = [
      [0, -size],
      [size * aspect, size * 0.6],
      [-size * aspect * 0.8, size * 0.5],
    ]
    const c = Math.cos(rot)
    const s = Math.sin(rot)
    const placed = corners.map(([x, z]): [number, number] => [cx + x * c - z * s, cz + x * s + z * c])
    shards.push({ tri: [placed[0], placed[1], placed[2]] })
  }
  return shards
}

/** The highest standable floor height among the non-wall squares around the crater, so the decal never sinks into stone. */
function floorHeightAround(plan: Plan, cx: number, cz: number, radius: number): number {
  let highest = 0
  let found = false
  const x0 = Math.max(0, Math.floor(cx - radius))
  const x1 = Math.min(plan.n - 1, Math.ceil(cx + radius))
  const y0 = Math.max(0, Math.floor(cz - radius))
  const y1 = Math.min(plan.n - 1, Math.ceil(cz + radius))
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const sq = plan.sq[y * plan.n + x]
      if (!sq || sq.kind === 'wall' || sq.kind === 'block' || sq.kind === 'void' || sq.kind === 'drop') continue
      if (!found || sq.h > highest) highest = sq.h
      found = true
    }
  }
  return highest
}

/** Meshes for one decor entry: a dark rim band, a ring of glass shards and a glowing centre that softly pulses. */
export class ArenaDecor {
  readonly group = new THREE.Group()
  /** Which arena and phase this decor is for. */
  readonly key: string
  readonly config: ArenaDecorConfig
  readonly shards: readonly CraterShard[]
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private glowTex: THREE.Texture | null = null
  private readonly glowMat: THREE.MeshBasicMaterial
  private readonly rimMat: THREE.MeshBasicMaterial
  private readonly shardMat: THREE.MeshBasicMaterial
  private opacity = 1
  private pulse = 1
  private disposed = false

  constructor(arenaId: string, config: ArenaDecorConfig, plan: Plan, seed: number) {
    this.key = `${arenaId}:${config.phase}`
    this.config = config
    this.shards = craterShards(config, seed)

    const half = plan.n / 2
    const [cx, cz] = config.center
    const baseY = floorHeightAround(plan, cx, cz, config.radius) + FLOOR_JITTER + DECOR_LIFT
    this.group.position.set(cx - half, baseY, cz - half)
    this.group.name = 'arena-decor'

    const flat = (geom: THREE.BufferGeometry): THREE.BufferGeometry => {
      geom.rotateX(-Math.PI * 0.5)
      this.geometries.push(geom)
      return geom
    }

    // Glowing centre.
    const tex = this.makeGlowTexture()
    this.glowMat = new THREE.MeshBasicMaterial({
      color: srgb(config.glow),
      ...(tex ? { map: tex } : {}),
      transparent: true,
      opacity: config.glowOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.materials.push(this.glowMat)
    const glow = new THREE.Mesh(flat(new THREE.CircleGeometry(config.radius - config.rimWidth * 0.5, GLOW_SEGMENTS)), this.glowMat)
    glow.name = 'crater-glow'
    glow.position.y = LAYER_STEP
    this.addPiece(glow)

    // Dark scorched rim band just inside the radius.
    this.rimMat = new THREE.MeshBasicMaterial({
      color: srgb(config.rimColor),
      transparent: true,
      opacity: config.rimOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.materials.push(this.rimMat)
    const rim = new THREE.Mesh(flat(new THREE.RingGeometry(config.radius - config.rimWidth, config.radius, RING_SEGMENTS)), this.rimMat)
    rim.name = 'crater-rim'
    rim.position.y = 0
    this.addPiece(rim)

    // Glass shards: all the small flat triangles in one geometry.
    const positions: number[] = []
    for (const shard of this.shards) {
      for (const [x, z] of shard.tri) positions.push(x, 0, z)
    }
    const shardGeom = new THREE.BufferGeometry()
    shardGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    this.geometries.push(shardGeom)
    this.shardMat = new THREE.MeshBasicMaterial({
      color: srgb(config.shardColor),
      transparent: true,
      opacity: config.shardOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.materials.push(this.shardMat)
    const shardMesh = new THREE.Mesh(shardGeom, this.shardMat)
    shardMesh.name = 'crater-shards'
    shardMesh.position.y = LAYER_STEP * 2
    this.addPiece(shardMesh)
  }

  /** Scale every layer's opacity (0 hidden, 1 full), used to fade the decor in when it appears. */
  setOpacity(opacity: number): void {
    if (this.disposed) return
    this.opacity = Math.min(1, Math.max(0, opacity))
    this.applyOpacity()
  }

  /** Pulse the glow at virtual time `nowSec`. Returns true while it keeps animating (never under reduced motion). */
  update(nowSec: number): boolean {
    if (this.disposed) return false
    if (prefersReducedMotion() || this.config.pulseAmount <= 0) {
      if (this.pulse !== 1) {
        this.pulse = 1
        this.applyOpacity()
      }
      return false
    }
    this.pulse = 1 + this.config.pulseAmount * Math.sin((2 * Math.PI * nowSec) / Math.max(1e-4, this.config.pulseSeconds))
    this.applyOpacity()
    return true
  }

  /** Free every geometry, material and texture. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.glowTex?.dispose()
    this.glowTex = null
    this.geometries.length = 0
    this.materials.length = 0
  }

  private applyOpacity(): void {
    this.glowMat.opacity = Math.min(1, this.config.glowOpacity * this.pulse) * this.opacity
    this.rimMat.opacity = this.config.rimOpacity * this.opacity
    this.shardMat.opacity = this.config.shardOpacity * this.opacity
  }

  private addPiece(mesh: THREE.Mesh): void {
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.renderOrder = RENDER_ORDER
    mesh.userData.noGBuffer = true
    // A picture on the floor only: never intercepts picking or dragging.
    mesh.raycast = () => {}
    this.group.add(mesh)
  }

  private makeGlowTexture(): THREE.Texture | null {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = GLOW_TEX_SIZE
    canvas.height = GLOW_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = GLOW_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
      grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.7)')
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.15)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, GLOW_TEX_SIZE, GLOW_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.glowTex = tex
    return tex
  }
}

/** Build the decor for a look (its arena and phase), or null when none applies. Never touches the plan. */
export function buildArenaDecor(look: Pick<RoomLook, 'arena' | 'phase' | 'seed'>, plan: Plan): ArenaDecor | null {
  const hit = arenaDecorFor(look)
  if (!hit) return null
  return new ArenaDecor(hit.arenaId, hit.config, plan, look.seed)
}
