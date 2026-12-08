// Look-only decor for one boss arena in one phase: the Sun-Eater's Husk crater that opens when the
// shell shatters, and in phase 1 the painted ring of standing stones, boulders and antler roots.
// It is only a picture on the floor and a few stones standing on it: it never changes floor heights,
// walls or areas, and it never takes part in picking or dragging.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../data/map-3d.json'
import { arenaOf } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'

export type RgbColor = [number, number, number]

/** A flat scorched crater: a dark rim band, glass shards and a warm pulsing glow. */
export interface CraterDecorConfig {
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

/** A ring of upright basalt slabs, open on one side. */
export interface StoneRingDecorConfig {
  phase: 1 | 2
  kind: 'stone-ring'
  center: [number, number]
  radius: number
  count: number
  /** Width of the gap in degrees, and the plan direction it faces (0 = east, 90 = south, 180 = west, 270 = north). */
  gapDeg: number
  gapAngleDeg: number
  /** Slab height, width (along the ring) and depth (across it), in squares, each [min, max]. */
  height: [number, number]
  width: [number, number]
  depth: [number, number]
  /** Seeded wobble of each slab off the ring (squares) and tilt off upright (degrees). */
  radialJitter: number
  tiltDeg: number
  /** The two slabs beside the gap are this much bigger. */
  gapStoneScale: number
  /** Multiplies propMaterials.stone; toneJitter is the seeded spread of each slab. */
  tone: number
  toneJitter: number
  fadeSeconds: number
}

/** Large rounded boulders at fixed spots, each [x, y, radius] in squares from the map's top-left. */
export interface BouldersDecorConfig {
  phase: 1 | 2
  kind: 'boulders'
  spots: [number, number, number][]
  /** Height as a share of the radius, and how lumpy the surface is (0 smooth). */
  squash: number
  lumpiness: number
  tone: number
  toneJitter: number
  fadeSeconds: number
}

/** Small pale antler-root growths at fixed spots, each [x, y] in squares from the map's top-left. */
export interface AntlerRootsDecorConfig {
  phase: 1 | 2
  kind: 'antler-roots'
  spots: [number, number][]
  /** Prongs rising from each root, their length, root radius, and the low root tendrils' reach (squares). */
  prongs: [number, number]
  height: [number, number]
  radius: [number, number]
  tendrils: number
  reach: [number, number]
  color: RgbColor
  fadeSeconds: number
}

export type ArenaDecorConfig = CraterDecorConfig | StoneRingDecorConfig | BouldersDecorConfig | AntlerRootsDecorConfig

/** The decor entries from map-3d.json, keyed by boss arena id. An arena may have several. */
export const ARENA_DECOR: Readonly<Record<string, readonly ArenaDecorConfig[]>> = (() => {
  const out: Record<string, ArenaDecorConfig[]> = {}
  for (const [id, val] of Object.entries(map3dData.arenaDecor as unknown as Record<string, unknown>)) {
    if (id === '_note' || !val || typeof val !== 'object') continue
    out[id] = (Array.isArray(val) ? val : [val]) as ArenaDecorConfig[]
  }
  return out
})()

/** A flat glass shard of the crater: a triangle, as corner offsets in squares from the crater centre. */
export interface CraterShard {
  tri: [[number, number], [number, number], [number, number]]
}

/** A rectangle in squares from the map's top-left that decor keeps clear (a token or an object). */
export interface DecorRect {
  x: number
  y: number
  w: number
  h: number
}

/** One standing stone: centre and facing in squares, size (width along the ring, height, depth across it) and tilt. */
export interface StandingStone {
  x: number
  y: number
  /** Rotation about the vertical axis, in radians, turning the slab's width along the ring. */
  yaw: number
  width: number
  height: number
  depth: number
  tiltX: number
  tiltZ: number
  tone: number
}

export interface Boulder {
  x: number
  y: number
  radius: number
  seed: number
  tone: number
}

export interface AntlerRoot {
  x: number
  y: number
  seed: number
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
const STONE_SALT = 0x5e1a7c3d
const BOULDER_SALT = 0x2b9d41e7
const ROOT_SALT = 0x6c07f5a1
const STONE_SINK = 0.06
const SOLID_MIN_SCALE = 0.001

function srgb(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
}

/** The decor entries that apply to this look (its arena and its current phase), or null when none do. */
export function arenaDecorFor(
  look: Pick<RoomLook, 'arena' | 'phase'>,
): { arenaId: string; configs: ArenaDecorConfig[] } | null {
  if (!look.arena || !Object.hasOwn(ARENA_DECOR, look.arena)) return null
  const phase = look.phase ?? 1
  const configs = ARENA_DECOR[look.arena].filter((c) => c.phase === phase)
  if (configs.length === 0) return null
  return { arenaId: look.arena, configs }
}

/** The squares decor keeps clear in an arena: its tokens (from the arena data) and the objects of this look. */
export function decorBlockedRects(look: Pick<RoomLook, 'arena' | 'structure'>): DecorRect[] {
  const rects: DecorRect[] = []
  const arena = look.arena ? arenaOf(look.arena) : undefined
  for (const t of arena?.tokens ?? []) {
    const size = Math.max(1, Math.ceil(t.size))
    rects.push({ x: t.x, y: t.y, w: size, h: size })
  }
  for (const s of look.structure) {
    if (s.kind === 'object') rects.push({ x: s.x, y: s.y, w: s.w, h: s.h })
  }
  return rects
}

function circleHitsRect(x: number, y: number, r: number, rect: DecorRect): boolean {
  const nx = Math.min(rect.x + rect.w, Math.max(rect.x, x))
  const ny = Math.min(rect.y + rect.h, Math.max(rect.y, y))
  return Math.hypot(x - nx, y - ny) < r
}

function blockedAt(x: number, y: number, r: number, blocked: readonly DecorRect[]): boolean {
  return blocked.some((rect) => circleHitsRect(x, y, r, rect))
}

/** The glass shards of a crater, deterministic for a seed: loosely ringed between the glowing centre and the rim. */
export function craterShards(config: CraterDecorConfig, seed: number): CraterShard[] {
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

/** The standing stones of a ring, deterministic for a seed, with any that would stand on a blocked square left out. */
export function stoneRingLayout(
  config: StoneRingDecorConfig,
  seed: number,
  blocked: readonly DecorRect[] = [],
): StandingStone[] {
  const rnd = seeded((seed ^ STONE_SALT) >>> 0)
  const gap = (config.gapDeg * Math.PI) / 180
  const gapAngle = (config.gapAngleDeg * Math.PI) / 180
  const arc = Math.PI * 2 - gap
  const start = gapAngle + gap * 0.5
  const out: StandingStone[] = []
  const count = Math.max(0, Math.floor(config.count))
  const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
  for (let i = 0; i < count; i++) {
    const edge = i === 0 || i === count - 1
    const scale = edge ? config.gapStoneScale : 1
    const angle = start + ((i + 0.5 + (rnd() - 0.5) * 0.3) / count) * arc
    const radius = config.radius + (rnd() - 0.5) * 2 * config.radialJitter
    const x = config.center[0] + Math.cos(angle) * radius
    const y = config.center[1] + Math.sin(angle) * radius
    const width = lerp(config.width, rnd()) * scale
    const height = lerp(config.height, rnd()) * scale
    const depth = lerp(config.depth, rnd()) * scale
    const tilt = (config.tiltDeg * Math.PI) / 180
    const tiltX = (rnd() - 0.5) * 2 * tilt
    const tiltZ = (rnd() - 0.5) * 2 * tilt
    const tone = 1 + (rnd() - 0.5) * 2 * config.toneJitter
    if (blockedAt(x, y, Math.max(width, depth) * 0.5, blocked)) continue
    // The slab's local X (its width) runs along the ring, so turn it onto the tangent (-sin, cos) in plan space.
    const yaw = Math.atan2(-Math.cos(angle), -Math.sin(angle))
    out.push({ x, y, yaw, width, height, depth, tiltX, tiltZ, tone })
  }
  return out
}

/** The boulders, deterministic for a seed, with any that would sit on a blocked square left out. */
export function boulderLayout(config: BouldersDecorConfig, seed: number, blocked: readonly DecorRect[] = []): Boulder[] {
  const rnd = seeded((seed ^ BOULDER_SALT) >>> 0)
  const out: Boulder[] = []
  for (const [x, y, radius] of config.spots) {
    const itemSeed = Math.floor(rnd() * 4294967296) >>> 0
    const tone = 1 + (rnd() - 0.5) * 2 * config.toneJitter
    if (blockedAt(x, y, radius, blocked)) continue
    out.push({ x, y, radius, seed: itemSeed, tone })
  }
  return out
}

/** The antler roots, deterministic for a seed, with any that would sit on a blocked square left out. */
export function antlerRootLayout(
  config: AntlerRootsDecorConfig,
  seed: number,
  blocked: readonly DecorRect[] = [],
): AntlerRoot[] {
  const rnd = seeded((seed ^ ROOT_SALT) >>> 0)
  const out: AntlerRoot[] = []
  for (const [x, y] of config.spots) {
    const itemSeed = Math.floor(rnd() * 4294967296) >>> 0
    const reach = Math.max(config.reach[1], config.height[1])
    if (blockedAt(x, y, reach * 0.5, blocked)) continue
    out.push({ x, y, seed: itemSeed })
  }
  return out
}

/** The highest standable floor height among the non-wall squares around a point, so a decal or stone never sinks into stone. */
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

/** A non-indexed copy of a geometry with one linear colour per vertex, ready for a vertex-coloured standard material. */
function paintGeometry(geom: THREE.BufferGeometry, shade: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry {
  const out = geom.index ? geom.toNonIndexed() : geom
  if (out !== geom) geom.dispose()
  const pos = out.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) {
    const c = shade(pos.getX(i), pos.getY(i), pos.getZ(i))
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  out.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return out
}

interface CraterLayer {
  config: CraterDecorConfig
  glowMat: THREE.MeshBasicMaterial
  rimMat: THREE.MeshBasicMaterial
  shardMat: THREE.MeshBasicMaterial
}

/** Meshes for one arena and phase: scorched craters, and standing stones, boulders and antler roots. */
export class ArenaDecor {
  readonly group = new THREE.Group()
  /** Which arena and phase this decor is for. */
  readonly key: string
  readonly configs: readonly ArenaDecorConfig[]
  /** The longest fade-in of any entry, in seconds (the stage fades the whole decor in over it). */
  readonly fadeSeconds: number
  /** The standing stones, boulders and antler roots that were built (empty without that entry). */
  readonly stones: readonly StandingStone[]
  readonly boulders: readonly Boulder[]
  readonly roots: readonly AntlerRoot[]
  /** The glass shards of the crater entry (empty without one). */
  readonly shards: readonly CraterShard[]
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly craters: CraterLayer[] = []
  private readonly solids: THREE.Group[] = []
  private glowTex: THREE.Texture | null = null
  private opacity = 1
  private pulse = 1
  private disposed = false

  constructor(arenaId: string, configs: readonly ArenaDecorConfig[], plan: Plan, seed: number, blocked: readonly DecorRect[] = []) {
    this.key = `${arenaId}:${configs[0]?.phase ?? 1}`
    this.configs = configs
    this.fadeSeconds = configs.reduce((m, c) => Math.max(m, c.fadeSeconds), 0)
    this.group.name = 'arena-decor'

    const stones: StandingStone[] = []
    const boulders: Boulder[] = []
    const roots: AntlerRoot[] = []
    let shards: CraterShard[] = []
    for (const config of configs) {
      switch (config.kind) {
        case 'crater':
          shards = craterShards(config, seed)
          this.buildCrater(config, shards, plan)
          break
        case 'stone-ring': {
          const layout = stoneRingLayout(config, seed, blocked)
          stones.push(...layout)
          this.buildStones(config, layout, plan)
          break
        }
        case 'boulders': {
          const layout = boulderLayout(config, seed, blocked)
          boulders.push(...layout)
          this.buildBoulders(config, layout, plan)
          break
        }
        case 'antler-roots': {
          const layout = antlerRootLayout(config, seed, blocked)
          roots.push(...layout)
          this.buildRoots(config, layout, plan)
          break
        }
      }
    }
    this.stones = stones
    this.boulders = boulders
    this.roots = roots
    this.shards = shards
  }

  /** Scale every layer's opacity (0 hidden, 1 full) to fade the decor in; solid stones rise from the floor instead. */
  setOpacity(opacity: number): void {
    if (this.disposed) return
    this.opacity = Math.min(1, Math.max(0, opacity))
    this.applyOpacity()
  }

  /** Pulse the crater glow at virtual time `nowSec`. Returns true while it keeps animating (never under reduced motion). */
  update(nowSec: number): boolean {
    if (this.disposed || this.craters.length === 0) return false
    const amount = Math.max(...this.craters.map((c) => c.config.pulseAmount))
    if (prefersReducedMotion() || amount <= 0) {
      if (this.pulse !== 1) {
        this.pulse = 1
        this.applyOpacity()
      }
      return false
    }
    const seconds = Math.max(1e-4, this.craters[0].config.pulseSeconds)
    this.pulse = 1 + amount * Math.sin((2 * Math.PI * nowSec) / seconds)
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
    this.craters.length = 0
    this.solids.length = 0
  }

  private applyOpacity(): void {
    for (const c of this.craters) {
      c.glowMat.opacity = Math.min(1, c.config.glowOpacity * this.pulse) * this.opacity
      c.rimMat.opacity = c.config.rimOpacity * this.opacity
      c.shardMat.opacity = c.config.shardOpacity * this.opacity
    }
    for (const solid of this.solids) {
      solid.scale.y = Math.max(SOLID_MIN_SCALE, this.opacity)
      solid.visible = this.opacity > 0
    }
  }

  /** Nothing in the decor answers a ray, so it never takes part in picking or dragging. */
  private addPiece(parent: THREE.Object3D, mesh: THREE.Mesh, flat: boolean): void {
    mesh.castShadow = !flat
    mesh.receiveShadow = !flat
    if (flat) {
      mesh.renderOrder = RENDER_ORDER
      mesh.userData.noGBuffer = true
    }
    mesh.raycast = () => {}
    parent.add(mesh)
  }

  private buildCrater(config: CraterDecorConfig, shards: readonly CraterShard[], plan: Plan): void {
    const half = plan.n / 2
    const [cx, cz] = config.center
    const baseY = floorHeightAround(plan, cx, cz, config.radius) + FLOOR_JITTER + DECOR_LIFT
    const group = new THREE.Group()
    group.name = 'decor-crater'
    group.position.set(cx - half, baseY, cz - half)
    this.group.add(group)

    const flat = (geom: THREE.BufferGeometry): THREE.BufferGeometry => {
      geom.rotateX(-Math.PI * 0.5)
      this.geometries.push(geom)
      return geom
    }

    // Glowing centre.
    const tex = this.makeGlowTexture()
    const glowMat = new THREE.MeshBasicMaterial({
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
    this.materials.push(glowMat)
    const glow = new THREE.Mesh(flat(new THREE.CircleGeometry(config.radius - config.rimWidth * 0.5, GLOW_SEGMENTS)), glowMat)
    glow.name = 'crater-glow'
    glow.position.y = LAYER_STEP
    this.addPiece(group, glow, true)

    // Dark scorched rim band just inside the radius.
    const rimMat = new THREE.MeshBasicMaterial({
      color: srgb(config.rimColor),
      transparent: true,
      opacity: config.rimOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.materials.push(rimMat)
    const rim = new THREE.Mesh(flat(new THREE.RingGeometry(config.radius - config.rimWidth, config.radius, RING_SEGMENTS)), rimMat)
    rim.name = 'crater-rim'
    rim.position.y = 0
    this.addPiece(group, rim, true)

    // Glass shards: all the small flat triangles in one geometry.
    const positions: number[] = []
    for (const shard of shards) {
      for (const [x, z] of shard.tri) positions.push(x, 0, z)
    }
    const shardGeom = new THREE.BufferGeometry()
    shardGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    this.geometries.push(shardGeom)
    const shardMat = new THREE.MeshBasicMaterial({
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
    this.materials.push(shardMat)
    const shardMesh = new THREE.Mesh(shardGeom, shardMat)
    shardMesh.name = 'crater-shards'
    shardMesh.position.y = LAYER_STEP * 2
    this.addPiece(group, shardMesh, true)

    this.craters.push({ config, glowMat, rimMat, shardMat })
  }

  /** One vertex-coloured, flat-shaded stone material for one entry. */
  private solidMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.04, flatShading: true })
    this.materials.push(mat)
    return mat
  }

  /** The stone colour of this look's props (propMaterials.stone) as a linear colour scaled by `tone`. */
  private stoneColor(tone: number): THREE.Color {
    const stone = map3dData.propMaterials.stone as RgbColor
    return srgb(stone).multiplyScalar(tone)
  }

  private addSolid(name: string, geom: THREE.BufferGeometry, mat: THREE.Material, plan: Plan): void {
    const half = plan.n / 2
    this.geometries.push(geom)
    const group = new THREE.Group()
    group.name = name
    group.position.set(-half, 0, -half)
    this.group.add(group)
    this.solids.push(group)
    const mesh = new THREE.Mesh(geom, mat)
    mesh.name = `${name}-mesh`
    this.addPiece(group, mesh, false)
  }

  private buildStones(config: StoneRingDecorConfig, layout: readonly StandingStone[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const base = this.stoneColor(config.tone)
    const tmp = new THREE.Color()
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    for (const s of layout) {
      // A hexagonal prism that narrows a little toward its top, like a weathered basalt slab.
      const prism = new THREE.CylinderGeometry(0.82, 1, 1, 6)
      prism.rotateY(Math.PI / 6)
      const floor = floorHeightAround(plan, s.x, s.y, Math.max(s.width, s.depth) * 0.5)
      e.set(s.tiltX, s.yaw, s.tiltZ, 'YXZ')
      q.setFromEuler(e)
      m.compose(
        new THREE.Vector3(s.x, floor + s.height * 0.5 - STONE_SINK, s.y),
        q,
        new THREE.Vector3(s.width * 0.5, s.height, s.depth * 0.5),
      )
      prism.applyMatrix4(m)
      const top = floor + s.height - STONE_SINK
      parts.push(
        paintGeometry(prism, (_x, y) =>
          tmp.copy(base).multiplyScalar(s.tone * (0.85 + 0.3 * Math.min(1, Math.max(0, (y - floor) / (top - floor))))),
        ),
      )
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    this.addSolid('decor-stones', merged, this.solidMaterial(), plan)
  }

  private buildBoulders(config: BouldersDecorConfig, layout: readonly Boulder[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const base = this.stoneColor(config.tone)
    const tmp = new THREE.Color()
    for (const b of layout) {
      const rnd = seeded(b.seed)
      const rock = new THREE.IcosahedronGeometry(1, 1)
      // Shared corners move together, so the rock stays closed: one seeded bump per corner position.
      const bumps = new Map<string, number>()
      const pos = rock.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`
        let bump = bumps.get(key)
        if (bump === undefined) {
          bump = 1 + (rnd() - 0.5) * 2 * config.lumpiness
          bumps.set(key, bump)
        }
        pos.setXYZ(i, pos.getX(i) * bump, pos.getY(i) * bump, pos.getZ(i) * bump)
      }
      const floor = floorHeightAround(plan, b.x, b.y, b.radius)
      const height = b.radius * config.squash
      const turn = rnd() * Math.PI * 2
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(b.x, floor + height * 0.55, b.y),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)),
        new THREE.Vector3(b.radius, height, b.radius * (0.8 + rnd() * 0.2)),
      )
      rock.applyMatrix4(m)
      const top = floor + height * 1.55
      parts.push(
        paintGeometry(rock, (_x, y) =>
          tmp.copy(base).multiplyScalar(b.tone * (0.8 + 0.35 * Math.min(1, Math.max(0, (y - floor) / (top - floor))))),
        ),
      )
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    this.addSolid('decor-boulders', merged, this.solidMaterial(), plan)
  }

  private buildRoots(config: AntlerRootsDecorConfig, layout: readonly AntlerRoot[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const bone = srgb(config.color)
    const tmp = new THREE.Color()
    const up = new THREE.Vector3(0, 1, 0)
    const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
    const pushCone = (
      rnd: () => number,
      x: number,
      y: number,
      floor: number,
      azimuth: number,
      elevationDeg: number,
      length: number,
      radius: number,
    ): void => {
      const cone = new THREE.ConeGeometry(radius, length, 5, 1)
      cone.translate(0, length * 0.5, 0)
      const el = (elevationDeg * Math.PI) / 180
      const dir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(el), Math.sin(el), Math.sin(azimuth) * Math.cos(el)).normalize()
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, floor + 0.01, y),
        new THREE.Quaternion().setFromUnitVectors(up, dir),
        new THREE.Vector3(1, 1, 1),
      )
      cone.applyMatrix4(m)
      const shade = 0.85 + rnd() * 0.3
      const span = config.height[1] + 0.2
      parts.push(
        paintGeometry(cone, (_x, vy) =>
          tmp.copy(bone).multiplyScalar(shade * (0.8 + 0.3 * Math.min(1, Math.max(0, (vy - floor) / span)))),
        ),
      )
    }
    for (const r of layout) {
      const rnd = seeded(r.seed)
      const floor = floorHeightAround(plan, r.x, r.y, 0.5)
      const prongs = Math.round(lerp(config.prongs, rnd()))
      for (let i = 0; i < prongs; i++) {
        const azimuth = ((i + rnd() * 0.6) / prongs) * Math.PI * 2
        pushCone(rnd, r.x, r.y, floor, azimuth, 35 + rnd() * 40, lerp(config.height, rnd()), lerp(config.radius, rnd()))
      }
      for (let i = 0; i < config.tendrils; i++) {
        const azimuth = ((i + rnd() * 0.6) / Math.max(1, config.tendrils)) * Math.PI * 2
        pushCone(rnd, r.x, r.y, floor, azimuth, 4 + rnd() * 10, lerp(config.reach, rnd()), config.radius[0] * 0.8)
      }
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    this.addSolid('decor-roots', merged, this.solidMaterial(), plan)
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
export function buildArenaDecor(look: Pick<RoomLook, 'arena' | 'phase' | 'seed' | 'structure'>, plan: Plan): ArenaDecor | null {
  const hit = arenaDecorFor(look)
  if (!hit) return null
  return new ArenaDecor(hit.arenaId, hit.configs, plan, look.seed, decorBlockedRects(look))
}
