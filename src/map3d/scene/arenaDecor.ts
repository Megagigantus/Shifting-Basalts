// Look-only decor for one boss arena in one phase: the Sun-Eater's Husk crater that opens when the
// shell shatters, and in phase 1 the painted ring of standing stones, boulders and antler roots.
// It is only a picture on the floor and a few stones standing on it: it never changes floor heights,
// walls or areas, and it never takes part in picking or dragging.
import * as THREE from 'three'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'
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

/** A near-continuous ring of tall narrow basalt shards, open on one side, with a skirt of rubble chips along both sides. */
export interface StoneRingDecorConfig {
  phase: 1 | 2
  kind: 'stone-ring'
  center: [number, number]
  radius: number
  count: number
  /** Width of the gap in degrees, and the plan direction it faces (0 = east, 90 = south, 180 = west, 270 = north). */
  gapDeg: number
  gapAngleDeg: number
  /** Shard height, width (along the ring) and depth (across it), in squares, each [min, max]. */
  height: [number, number]
  width: [number, number]
  depth: [number, number]
  /** Seeded wobble of each shard off the ring (squares) and lean off upright (degrees). */
  radialJitter: number
  tiltDeg: number
  /** The two shards beside the gap are this much bigger. */
  gapStoneScale: number
  /** Sides of each shard's prism, how much it narrows toward the top (share of the base radius), and how steeply its top is cut. */
  shardSides: number
  taper: number
  slant: number
  /** Rubble chips per shard [min, max], their size (squares) and how far from the ring they scatter (squares). */
  rubble: [number, number]
  rubbleSize: [number, number]
  rubbleSpread: number
  /** Multiplies propMaterials.stone; toneJitter is the seeded spread of each shard. */
  tone: number
  toneJitter: number
  /**
   * Round 4: how much lighter the cut top of each shard is (share of its colour, over the top `topBand` of its height) and how
   * much lighter its outward-facing side is, so the ring catches light and reads as a clear stepped ring on the dark floor.
   */
  topLight: number
  topBand: number
  outerLight: number
  /** A soft dark pool on the floor at each shard's foot, `radius` squares wide and pushed `inward` squares toward the ring's centre. */
  contactShadow: { radius: number; opacity: number; inward: number }
  fadeSeconds: number
}

/** Large chipped, fractured basalt boulders at fixed spots, each [x, y, radius] in squares from the map's top-left. */
export interface BouldersDecorConfig {
  phase: 1 | 2
  kind: 'boulders'
  spots: [number, number, number][]
  /** Height as a share of the radius, and how uneven the outline is (0 smooth). */
  squash: number
  lumpiness: number
  /** Corner points of each boulder's faceted hull (more = more, smaller breaks). */
  facets: number
  /** Seeded spread of each broken face's tone (0 to 1), extra light on upward-facing tops, and subtle teal/violet face mottle. */
  faceJitter: number
  topLighten: number
  faceMottle: number
  /** Surface roughness of the boulders (lower gives a softer sheen on worn tops). */
  roughness: number
  /** Thin gold crack lines per boulder [min, max], their width in squares, and dark fracture chains along broken edges. */
  cracks: [number, number]
  crackWidth: number
  fractures: [number, number]
  fractureColor: RgbColor
  /** Dark soft contact shadow: radius as a share of the boulder radius, and its opacity. */
  contactShadow: { radius: number; opacity: number }
  /** Rubble chips round the base per boulder [min, max] and their size as a share of the boulder radius. */
  rubble: [number, number]
  rubbleSize: [number, number]
  tone: number
  toneJitter: number
  fadeSeconds: number
}

/** Pale bone-coloured antler-root growths at fixed spots, each [x, y] in squares from the map's top-left. */
export interface AntlerRootsDecorConfig {
  phase: 1 | 2
  kind: 'antler-roots'
  spots: [number, number][]
  /** Tines rising from each root, their height, base radius, and the roots spreading on the floor (count, reach in squares). */
  prongs: [number, number]
  height: [number, number]
  radius: [number, number]
  tendrils: number
  reach: [number, number]
  /** Side tines forking off each tine and floor root, their length as a share of the parent, and the angle they fork at (degrees). */
  branches: number
  branchScale: number
  branchAngleDeg: number
  color: RgbColor
  /** Faint self-light so the pale bone reads in the dark (0 = none). */
  glow: number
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

/** One standing shard: centre and facing in squares, size (width along the ring, height, depth across it) and lean. */
export interface StandingStone {
  x: number
  y: number
  /** Rotation about the vertical axis, in radians, turning the shard's width along the ring. */
  yaw: number
  /** Where on the ring it stands, in radians (0 = east, pi / 2 = south), so rubble can scatter outward and inward. */
  angle: number
  width: number
  height: number
  depth: number
  tiltX: number
  tiltZ: number
  tone: number
  seed: number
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

/** One chip of rubble on the floor: a small broken stone. */
export interface RubbleChip {
  x: number
  y: number
  size: number
  seed: number
  tone: number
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
const RUBBLE_SALT = 0x3a94d6b3
const STONE_SINK = 0.06
const CHIP_SINK = 0.35
const SOLID_MIN_SCALE = 0.001
const SHADOW_SEGMENTS = 24
const SHADOW_TEX_SIZE = 64
const CRACK_LIFT = 0.006
const CRACK_CHAIN = 3
/** Only breaks this far above the floor (share of the boulder's height) carry a gold crack. */
const CRACK_MIN_HEIGHT = 0.15
const GOLD_CRACK_COLOR = map3dData.gold.color as RgbColor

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

/** The standing shards of a ring, deterministic for a seed, with any that would stand on a blocked square left out. */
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
    // Evenly spaced along the arc with only a small wobble, so neighbours touch and the ring reads as a wall.
    const angle = start + ((i + 0.5 + (rnd() - 0.5) * 0.2) / count) * arc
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
    const itemSeed = Math.floor(rnd() * 4294967296) >>> 0
    if (blockedAt(x, y, Math.max(width, depth) * 0.5, blocked)) continue
    // The shard's local X (its width) runs along the ring, so turn it onto the tangent (-sin, cos) in plan space.
    const yaw = Math.atan2(-Math.cos(angle), -Math.sin(angle))
    out.push({ x, y, yaw, angle, width, height, depth, tiltX, tiltZ, tone, seed: itemSeed })
  }
  return out
}

/** The rubble chips along both sides of a ring: a few per shard, scattered outward and inward, off blocked squares. */
export function ringRubbleLayout(
  config: StoneRingDecorConfig,
  stones: readonly StandingStone[],
  seed: number,
  blocked: readonly DecorRect[] = [],
): RubbleChip[] {
  const rnd = seeded((seed ^ RUBBLE_SALT) >>> 0)
  const out: RubbleChip[] = []
  const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
  for (const s of stones) {
    const chips = Math.round(lerp(config.rubble, rnd()))
    const rx = Math.cos(s.angle)
    const ry = Math.sin(s.angle)
    for (let i = 0; i < chips; i++) {
      // Alternate sides so both the outside and the inside of the ring carry a skirt.
      const side = i % 2 === 0 ? 1 : -1
      const away = s.depth * 0.5 + 0.03 + rnd() * config.rubbleSpread
      const along = (rnd() - 0.5) * s.width * 1.3
      const x = s.x + rx * away * side + -ry * along
      const y = s.y + ry * away * side + rx * along
      const size = lerp(config.rubbleSize, rnd())
      const itemSeed = Math.floor(rnd() * 4294967296) >>> 0
      const tone = 1 + (rnd() - 0.5) * 2 * 0.25
      if (blockedAt(x, y, size, blocked)) continue
      out.push({ x, y, size, seed: itemSeed, tone })
    }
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

/** A small skirt of rubble chips round the base of each boulder. */
export function boulderRubbleLayout(
  config: BouldersDecorConfig,
  boulders: readonly Boulder[],
  seed: number,
  blocked: readonly DecorRect[] = [],
): RubbleChip[] {
  const rnd = seeded((seed ^ RUBBLE_SALT ^ BOULDER_SALT) >>> 0)
  const out: RubbleChip[] = []
  const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
  for (const b of boulders) {
    const chips = Math.round(lerp(config.rubble, rnd()))
    for (let i = 0; i < chips; i++) {
      const angle = rnd() * Math.PI * 2
      const away = b.radius * (0.95 + rnd() * 0.55)
      const x = b.x + Math.cos(angle) * away
      const y = b.y + Math.sin(angle) * away
      const size = b.radius * lerp(config.rubbleSize, rnd())
      const itemSeed = Math.floor(rnd() * 4294967296) >>> 0
      const tone = 1 + (rnd() - 0.5) * 2 * 0.25
      if (blockedAt(x, y, size, blocked)) continue
      out.push({ x, y, size, seed: itemSeed, tone })
    }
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
    // Only the root's centre must stay off the squares of tokens and objects; its tines and roots are small and low.
    const reach = Math.max(config.reach[1], config.height[1])
    if (blockedAt(x, y, reach * 0.3, blocked)) continue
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

/** A point on the unit sphere from a seeded generator, by rejection sampling (no trig). */
function unitDirection(rnd: () => number, out: THREE.Vector3): THREE.Vector3 {
  for (;;) {
    const x = rnd() * 2 - 1
    const y = rnd() * 2 - 1
    const z = rnd() * 2 - 1
    const l = x * x + y * y + z * z
    if (l > 0.05 && l <= 1) return out.set(x, y, z).multiplyScalar(1 / Math.sqrt(l))
  }
}

/** A chip of rubble: a small flattened tetrahedron lying on the floor, vertex-coloured like the stone it came from. */
function chipGeometry(
  chip: RubbleChip,
  floor: number,
  base: THREE.Color,
  tmp: THREE.Color,
): THREE.BufferGeometry {
  const rnd = seeded(chip.seed)
  const geom = new THREE.TetrahedronGeometry(1, 0)
  geom.deleteAttribute('uv')
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * Math.PI * 2, rnd() * Math.PI * 2, rnd() * Math.PI * 2))
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(chip.x, floor + chip.size * (0.55 - CHIP_SINK), chip.y),
    turn,
    new THREE.Vector3(chip.size * (0.8 + rnd() * 0.6), chip.size * (0.5 + rnd() * 0.4), chip.size * (0.7 + rnd() * 0.6)),
  )
  geom.applyMatrix4(m)
  return paintGeometry(geom, (_x, y) =>
    tmp.copy(base).multiplyScalar(chip.tone * (0.8 + 0.4 * Math.min(1, Math.max(0, (y - floor) / (chip.size * 1.2))))),
  )
}

interface CraterLayer {
  config: CraterDecorConfig
  glowMat: THREE.MeshBasicMaterial
  rimMat: THREE.MeshBasicMaterial
  shardMat: THREE.MeshBasicMaterial
}

/** A flat material that fades with the decor: its opacity at full strength. */
interface FadeLayer {
  mat: THREE.Material & { opacity: number }
  base: number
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
  /** The rubble chips along the ring and round the boulders (empty without those entries). */
  readonly rubble: readonly RubbleChip[]
  /** The glass shards of the crater entry (empty without one). */
  readonly shards: readonly CraterShard[]
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly craters: CraterLayer[] = []
  private readonly solids: THREE.Group[] = []
  private readonly fades: FadeLayer[] = []
  private glowTex: THREE.Texture | null = null
  private softTex: THREE.Texture | null = null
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
    const rubble: RubbleChip[] = []
    let shards: CraterShard[] = []
    for (const config of configs) {
      switch (config.kind) {
        case 'crater':
          shards = craterShards(config, seed)
          this.buildCrater(config, shards, plan)
          break
        case 'stone-ring': {
          const layout = stoneRingLayout(config, seed, blocked)
          const chips = ringRubbleLayout(config, layout, seed, blocked)
          stones.push(...layout)
          rubble.push(...chips)
          this.buildStones(config, layout, chips, plan)
          break
        }
        case 'boulders': {
          const layout = boulderLayout(config, seed, blocked)
          const chips = boulderRubbleLayout(config, layout, seed, blocked)
          boulders.push(...layout)
          rubble.push(...chips)
          this.buildBoulders(config, layout, chips, plan)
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
    this.rubble = rubble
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
    this.softTex?.dispose()
    this.softTex = null
    this.geometries.length = 0
    this.materials.length = 0
    this.craters.length = 0
    this.solids.length = 0
    this.fades.length = 0
  }

  private applyOpacity(): void {
    for (const c of this.craters) {
      c.glowMat.opacity = Math.min(1, c.config.glowOpacity * this.pulse) * this.opacity
      c.rimMat.opacity = c.config.rimOpacity * this.opacity
      c.shardMat.opacity = c.config.shardOpacity * this.opacity
    }
    for (const f of this.fades) f.mat.opacity = f.base * this.opacity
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

  /** One vertex-coloured, flat-shaded stone material for one entry (optionally with a faint self-light and custom roughness). */
  private solidMaterial(emissive?: { color: THREE.Color; intensity: number }, roughness = 1): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness: 0,
      flatShading: true,
      ...(emissive && emissive.intensity > 0 ? { emissive: emissive.color, emissiveIntensity: emissive.intensity } : {}),
    })
    this.materials.push(mat)
    return mat
  }

  /** The stone colour of this look's props (propMaterials.stone) as a linear colour scaled by `tone`. */
  private stoneColor(tone: number): THREE.Color {
    const stone = map3dData.propMaterials.stone as RgbColor
    return srgb(stone).multiplyScalar(tone)
  }

  /** A group that rises from the floor as the decor fades in; the caller adds its meshes. */
  private addSolidGroup(name: string, plan: Plan): THREE.Group {
    const half = plan.n / 2
    const group = new THREE.Group()
    group.name = name
    group.position.set(-half, 0, -half)
    this.group.add(group)
    this.solids.push(group)
    return group
  }

  private addSolid(group: THREE.Group, name: string, geom: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    this.geometries.push(geom)
    const mesh = new THREE.Mesh(geom, mat)
    mesh.name = name
    this.addPiece(group, mesh, false)
    return mesh
  }

  /** The merged rubble of one entry as a vertex-coloured mesh, or nothing without chips. */
  private addRubble(
    group: THREE.Group,
    name: string,
    chips: readonly RubbleChip[],
    base: THREE.Color,
    mat: THREE.Material,
    plan: Plan,
  ): void {
    if (chips.length === 0) return
    const tmp = new THREE.Color()
    const parts = chips.map((c) => chipGeometry(c, floorHeightAround(plan, c.x, c.y, c.size), base, tmp))
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (merged) this.addSolid(group, name, merged, mat)
  }

  private buildStones(config: StoneRingDecorConfig, layout: readonly StandingStone[], chips: readonly RubbleChip[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const base = this.stoneColor(config.tone)
    const tmp = new THREE.Color()
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const sides = Math.max(3, Math.floor(config.shardSides))
    const shadowParts: THREE.BufferGeometry[] = []
    for (const s of layout) {
      const rnd = seeded(s.seed)
      // A tall narrow basalt shard: a prism that narrows toward its top, each corner nudged, the top cut on a slant.
      const prism = new THREE.CylinderGeometry(1 - config.taper, 1, 1, sides, 1)
      prism.rotateY(rnd() * Math.PI)
      const slantX = (rnd() - 0.5) * 2 * config.slant
      const slantZ = (rnd() - 0.5) * 2 * config.slant
      const nudges = new Map<string, [number, number, number]>()
      const pos = prism.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const y = pos.getY(i)
        const z = pos.getZ(i)
        const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`
        let nudge = nudges.get(key)
        if (!nudge) {
          nudge = [1 + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.08, 1 + (rnd() - 0.5) * 0.3]
          nudges.set(key, nudge)
        }
        const top = y > 0
        pos.setXYZ(i, x * nudge[0], y + (top ? x * slantX + z * slantZ + nudge[1] : nudge[1] * 0.3), z * nudge[2])
      }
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
      const outX = Math.cos(s.angle)
      const outZ = Math.sin(s.angle)
      parts.push(
        paintGeometry(prism, (x, y, z) => {
          const up = Math.min(1, Math.max(0, (y - floor) / (top - floor)))
          // Dark at the foot, catching light toward the top, so each shard reads as a lit, weathered column.
          // Round 4: the cut top and the outward-facing side catch extra light so the ring stands out from the dark floor.
          const topGlint = Math.min(1, Math.max(0, (up - (1 - config.topBand)) / Math.max(1e-3, config.topBand)))
          const outward = Math.min(1, Math.max(0, ((x - s.x) * outX + (z - s.y) * outZ) / Math.max(1e-3, s.depth * 0.5)))
          return tmp.copy(base).multiplyScalar(s.tone * (0.68 + 0.4 * up) * (1 + config.topLight * topGlint + config.outerLight * outward))
        }),
      )
      if (config.contactShadow.opacity > 0 && config.contactShadow.radius > 0) {
        // A soft pool a little inside the ring (toward its centre), so the stones read as standing on the floor, stepped.
        const disc = new THREE.CircleGeometry(config.contactShadow.radius, SHADOW_SEGMENTS)
        disc.rotateX(-Math.PI * 0.5)
        disc.translate(s.x - outX * config.contactShadow.inward, floor + FLOOR_JITTER + DECOR_LIFT * 0.5, s.y - outZ * config.contactShadow.inward)
        shadowParts.push(disc)
      }
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    const mat = this.solidMaterial()
    const group = this.addSolidGroup('decor-stones', plan)
    this.addSolid(group, 'decor-stones-mesh', merged, mat)
    this.addRubble(group, 'decor-stones-rubble', chips, base, mat, plan)

    const shadowGeom = shadowParts.length > 0 ? mergeGeometries(shadowParts, false) : null
    for (const p of shadowParts) p.dispose()
    if (shadowGeom) {
      const tex = this.makeSoftTexture()
      const shadowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0, 0, 0),
        ...(tex ? { map: tex } : {}),
        transparent: true,
        opacity: config.contactShadow.opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      this.materials.push(shadowMat)
      this.fades.push({ mat: shadowMat, base: config.contactShadow.opacity })
      const mesh = this.addSolid(group, 'decor-stones-shadows', shadowGeom, shadowMat)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.renderOrder = RENDER_ORDER
      mesh.userData.noGBuffer = true
    }
  }

  private buildBoulders(config: BouldersDecorConfig, layout: readonly Boulder[], chips: readonly RubbleChip[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const crackPositions: number[] = []
    const fracturePositions: number[] = []
    const shadowParts: THREE.BufferGeometry[] = []
    const base = this.stoneColor(config.tone)
    const tmp = new THREE.Color()
    const facets = Math.max(8, Math.floor(config.facets))
    for (const b of layout) {
      const rnd = seeded(b.seed)
      // A faceted hull of seeded corner points: flat, irregular breaks like fractured basalt, not a smooth blob.
      const points: THREE.Vector3[] = []
      for (let i = 0; i < facets; i++) {
        const p = unitDirection(rnd, new THREE.Vector3())
        points.push(p.multiplyScalar(1 + (rnd() - 0.5) * 2 * config.lumpiness))
      }
      const rock = new ConvexGeometry(points)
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
      const painted = this.paintBrokenRock(rock, rnd, base, b.tone, config, floor, top, tmp)
      this.addCracks(painted, rnd, config, floor, height, crackPositions, fracturePositions)
      parts.push(painted)

      if (config.contactShadow.opacity > 0 && config.contactShadow.radius > 0) {
        const disc = new THREE.CircleGeometry(b.radius * config.contactShadow.radius, SHADOW_SEGMENTS)
        disc.rotateX(-Math.PI * 0.5)
        disc.translate(b.x, floor + FLOOR_JITTER + DECOR_LIFT * 0.5, b.y)
        shadowParts.push(disc)
      }
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    const mat = this.solidMaterial(undefined, config.roughness ?? 1)
    const group = this.addSolidGroup('decor-boulders', plan)
    this.addSolid(group, 'decor-boulders-mesh', merged, mat)
    this.addRubble(group, 'decor-boulders-rubble', chips, base, mat, plan)

    const addStripMesh = (name: string, positions: number[], color: THREE.Color): void => {
      if (positions.length === 0) return
      const geom = new THREE.BufferGeometry()
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      const stripMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      this.materials.push(stripMat)
      const mesh = this.addSolid(group, name, geom, stripMat)
      mesh.castShadow = false
      mesh.receiveShadow = false
    }
    // A few thin gold crack lines along the breaks (the one warm accent in the stone), plus dark fracture lines.
    addStripMesh('decor-boulders-cracks', crackPositions, new THREE.Color(GOLD_CRACK_COLOR[0], GOLD_CRACK_COLOR[1], GOLD_CRACK_COLOR[2]))
    if (config.fractureColor) addStripMesh('decor-boulders-fractures', fracturePositions, srgb(config.fractureColor))

    // A dark soft contact shadow under each boulder, so it sits on the stone instead of floating on it.
    const shadowGeom = shadowParts.length > 0 ? mergeGeometries(shadowParts, false) : null
    for (const p of shadowParts) p.dispose()
    if (shadowGeom) {
      const tex = this.makeSoftTexture()
      const shadowMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0, 0, 0),
        ...(tex ? { map: tex } : {}),
        transparent: true,
        opacity: config.contactShadow.opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      this.materials.push(shadowMat)
      this.fades.push({ mat: shadowMat, base: config.contactShadow.opacity })
      const mesh = this.addSolid(group, 'decor-boulders-shadows', shadowGeom, shadowMat)
      mesh.castShadow = false
      mesh.receiveShadow = false
      mesh.renderOrder = RENDER_ORDER
      mesh.userData.noGBuffer = true
    }
  }

  /** Colour a hull face by face: each flat break gets its own tone, subtle teal/violet shift, and worn lighter top. */
  private paintBrokenRock(
    rock: THREE.BufferGeometry,
    rnd: () => number,
    base: THREE.Color,
    boulderTone: number,
    config: BouldersDecorConfig,
    floor: number,
    top: number,
    tmp: THREE.Color,
  ): THREE.BufferGeometry {
    const out = rock.index ? rock.toNonIndexed() : rock
    if (out !== rock) rock.dispose()
    out.deleteAttribute('uv')
    const pos = out.getAttribute('position')
    const colors = new Float32Array(pos.count * 3)
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const topLighten = config.topLighten ?? 0
    const faceMottle = config.faceMottle ?? 0
    for (let t = 0; t + 2 < pos.count; t += 3) {
      a.fromBufferAttribute(pos, t)
      b.fromBufferAttribute(pos, t + 1)
      c.fromBufferAttribute(pos, t + 2)
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      const faceTone = 1 + (rnd() - 0.5) * 2 * config.faceJitter
      const light = 0.78 + topLighten * Math.max(0, normal.y) ** 2
      const m = faceMottle * rnd()
      const teal = rnd() < 0.5
      const mr = teal ? 1 - m : 1 + m * 0.3
      const mg = teal ? 1 + m * 0.3 : 1 - m * 0.2
      const mb = teal ? 1 + m * 0.6 : 1 + m * 0.5
      for (let k = 0; k < 3; k++) {
        const y = pos.getY(t + k)
        const up = Math.min(1, Math.max(0, (y - floor) / (top - floor)))
        tmp.copy(base).multiplyScalar(boulderTone * faceTone * light * (0.8 + 0.3 * up))
        colors[(t + k) * 3] = tmp.r * mr
        colors[(t + k) * 3 + 1] = tmp.g * mg
        colors[(t + k) * 3 + 2] = tmp.b * mb
      }
    }
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return out
  }

  /** Append thin strips along chains of broken edges of a painted rock for gold cracks and dark fractures. */
  private addCracks(
    rock: THREE.BufferGeometry,
    rnd: () => number,
    config: BouldersDecorConfig,
    floor: number,
    height: number,
    cracksOut: number[],
    fracturesOut: number[],
  ): void {
    const pos = rock.getAttribute('position')
    const key = (v: THREE.Vector3): string => `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`
    interface RockEdge {
      a: THREE.Vector3
      b: THREE.Vector3
      ka: string
      kb: string
      normal: THREE.Vector3
      faces: number
    }
    const edges = new Map<string, RockEdge>()
    const verts = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let t = 0; t + 2 < pos.count; t += 3) {
      for (let k = 0; k < 3; k++) verts[k].fromBufferAttribute(pos, t + k)
      const normal = verts[1].clone().sub(verts[0]).cross(verts[2].clone().sub(verts[0])).normalize()
      for (let k = 0; k < 3; k++) {
        const a = verts[k].clone()
        const b = verts[(k + 1) % 3].clone()
        const ka = key(a)
        const kb = key(b)
        const ek = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
        const existing = edges.get(ek)
        if (existing) {
          existing.normal.add(normal)
          existing.faces++
        } else {
          edges.set(ek, { a, b, ka, kb, normal: normal.clone(), faces: 1 })
        }
      }
    }
    const minY = floor + height * CRACK_MIN_HEIGHT
    const candidates = [...edges.values()].filter((e) => e.faces === 2 && (e.a.y + e.b.y) * 0.5 > minY && e.normal.lengthSq() > 1e-6)
    const byVertex = new Map<string, RockEdge[]>()
    for (const e of candidates) {
      for (const k of [e.ka, e.kb]) {
        const list = byVertex.get(k)
        if (list) list.push(e)
        else byVertex.set(k, [e])
      }
    }
    const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
    const used = new Set<RockEdge>()
    const layChains = (countRange: [number, number], width: number, out: number[]): void => {
      const wanted = Math.round(lerp(countRange, rnd()))
      const half = width * 0.5
      for (let c = 0; c < wanted && candidates.length > 0; c++) {
        let edge: RockEdge | undefined = candidates[Math.floor(rnd() * candidates.length)]
        if (used.has(edge)) {
          const unused = candidates.filter((e) => !used.has(e))
          if (unused.length === 0) break
          edge = unused[Math.floor(rnd() * unused.length)]
        }
        let from = edge.ka
        for (let step = 0; step < CRACK_CHAIN && edge && !used.has(edge); step++) {
          used.add(edge)
          const n = edge.normal.clone().normalize()
          const dir = edge.b.clone().sub(edge.a)
          const side = dir.clone().cross(n).normalize().multiplyScalar(half)
          const lift = n.multiplyScalar(CRACK_LIFT)
          const p0 = edge.a.clone().add(lift).add(side)
          const p1 = edge.a.clone().add(lift).sub(side)
          const p2 = edge.b.clone().add(lift).add(side)
          const p3 = edge.b.clone().add(lift).sub(side)
          for (const p of [p0, p1, p2, p1, p3, p2]) out.push(p.x, p.y, p.z)
          // Carry on from the far end of this edge along another break.
          from = edge.ka === from ? edge.kb : edge.ka
          const next: RockEdge[] = (byVertex.get(from) ?? []).filter((e) => !used.has(e))
          edge = next.length > 0 ? next[Math.floor(rnd() * next.length)] : undefined
        }
      }
    }
    layChains(config.cracks, config.crackWidth, cracksOut)
    if (config.fractures) layChains(config.fractures, config.crackWidth * 1.4, fracturesOut)
  }

  private buildRoots(config: AntlerRootsDecorConfig, layout: readonly AntlerRoot[], plan: Plan): void {
    if (layout.length === 0) return
    const parts: THREE.BufferGeometry[] = []
    const bone = srgb(config.color)
    const tmp = new THREE.Color()
    const up = new THREE.Vector3(0, 1, 0)
    const lerp = (range: [number, number], k: number) => range[0] + (range[1] - range[0]) * k
    const angle = (config.branchAngleDeg * Math.PI) / 180
    const span = config.height[1] + 0.3
    // One limb: a slender tapering spike from `origin` along `dir`, forking into shorter side tines as it rises.
    const pushLimb = (
      rnd: () => number,
      origin: THREE.Vector3,
      dir: THREE.Vector3,
      length: number,
      radius: number,
      depth: number,
      floor: number,
      shade: number,
    ): void => {
      const limb = new THREE.CylinderGeometry(radius * 0.18, radius, length, 5, 1)
      limb.translate(0, length * 0.5, 0)
      limb.applyMatrix4(
        new THREE.Matrix4().compose(origin, new THREE.Quaternion().setFromUnitVectors(up, dir), new THREE.Vector3(1, 1, 1)),
      )
      parts.push(
        paintGeometry(limb, (_x, vy) =>
          tmp.copy(bone).multiplyScalar(shade * (0.78 + 0.32 * Math.min(1, Math.max(0, (vy - floor) / span)))),
        ),
      )
      if (depth <= 0) return
      const forks = Math.max(0, Math.floor(config.branches))
      for (let k = 0; k < forks; k++) {
        const t = 0.4 + 0.45 * ((k + rnd() * 0.5) / Math.max(1, forks))
        const at = origin.clone().addScaledVector(dir, length * t)
        const side = unitDirection(rnd, new THREE.Vector3()).cross(dir)
        if (side.lengthSq() < 1e-6) continue
        side.normalize()
        const forked = dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle)).normalize()
        // Tines keep rising, never dive into the floor.
        if (forked.y < 0.15) forked.y = 0.15 + rnd() * 0.2
        forked.normalize()
        pushLimb(rnd, at, forked, length * config.branchScale, radius * (1 - t * 0.55) * 0.75, depth - 1, floor, shade)
      }
    }
    for (const r of layout) {
      const rnd = seeded(r.seed)
      const floor = floorHeightAround(plan, r.x, r.y, 0.5)
      const origin = new THREE.Vector3(r.x, floor + 0.01, r.y)
      const prongs = Math.round(lerp(config.prongs, rnd()))
      for (let i = 0; i < prongs; i++) {
        const azimuth = ((i + rnd() * 0.6) / prongs) * Math.PI * 2
        const el = ((55 + rnd() * 30) * Math.PI) / 180
        const dir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(el), Math.sin(el), Math.sin(azimuth) * Math.cos(el)).normalize()
        pushLimb(rnd, origin, dir, lerp(config.height, rnd()), lerp(config.radius, rnd()), 1, floor, 0.88 + rnd() * 0.24)
      }
      // Roots spreading over the floor, thicker and nearly flat, forking once.
      for (let i = 0; i < config.tendrils; i++) {
        const azimuth = ((i + rnd() * 0.6) / Math.max(1, config.tendrils)) * Math.PI * 2
        const el = ((4 + rnd() * 10) * Math.PI) / 180
        const dir = new THREE.Vector3(Math.cos(azimuth) * Math.cos(el), Math.sin(el), Math.sin(azimuth) * Math.cos(el)).normalize()
        pushLimb(rnd, origin, dir, lerp(config.reach, rnd()), config.radius[1] * 1.1, 1, floor, 0.8 + rnd() * 0.2)
      }
    }
    const merged = mergeGeometries(parts, false)
    for (const p of parts) p.dispose()
    if (!merged) return
    const group = this.addSolidGroup('decor-roots', plan)
    this.addSolid(group, 'decor-roots-mesh', merged, this.solidMaterial({ color: bone, intensity: config.glow }))
  }

  private makeSoftTexture(): THREE.Texture | null {
    if (this.softTex) return this.softTex
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = SHADOW_TEX_SIZE
    canvas.height = SHADOW_TEX_SIZE
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const half = SHADOW_TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(half, half, 0, half, half, half)
      grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.7)')
      grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.2)')
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, SHADOW_TEX_SIZE, SHADOW_TEX_SIZE)
    }
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    this.softTex = tex
    return tex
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
