// Pure deterministic lasting stone results and spring motion poses for room tricks (no three.js).
import map3dData from '../../data/map-3d.json'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { backOut, inOut } from './motion'
import type { PropSpec, RgbColor } from './props'
import { surfaceHeightAt } from './templates'
import { TRICK_TILES, type TrickTileSpec } from './trickTiles'

export interface SnapPillarConfig {
  shudder: number
  rise: number
  diameter: number
  height: number
  tilt: number
  shake: number
}

export interface ShatterStepConfig {
  count: number
  height: [number, number]
  spread: number
  stagger: number
  pop: number
  glassShare: number
  shake: number
}

export interface CrushingColumnsConfig {
  rowLength: number
  perRow: number
  diameter: number
  height: number
  /** Stacked drums per column, the seam between them, and how much narrower each higher drum gets (fraction of diameter). */
  drums: number
  drumGap: number
  drumTaper: number
  /** Stone colour (sRGB) and how much each column's tint and height may vary, as fractions. */
  color: [number, number, number]
  tintJitter: number
  heightJitter: number
  rest: number
  meet: number
  rise: number
  slam: number
  hold: number
  reset: number
  shake: number
}

export interface StaticVentConfig {
  open: number
  crackle: number
  length: number
  width: number
  glow: number
  arcs: number
  arcHeight: number
  arcSegments: number
  flicker: number
  color: RgbColor
  shake: number
}

export interface RicochetMonolithConfig {
  width: number
  height: number
  tilt: number
  flare: number
  bounces: number
  reach: number
  speed: number
  trail: number
  color: RgbColor
  spark: number
}

export interface MagneticFloorConfig {
  size: number
  height: number
  ringWidth: number
  pulses: number
  pulseEvery: number
  pulseRadius: number
  pulseLife: number
  sparks: number
  sparkRadius: number
  sparkTime: number
  spiral: number
  color: RgbColor
}

export interface GateShearConfig {
  energyDepth: number
  energyGlow: number
  arcs: number
  crackle: number
  color: RgbColor
  shake: number
}

export interface StrideVentConfig {
  ventSize: number
  lipStones: number
  lipHeight: [number, number]
  glow: number
  burstHeight: number
  burst: number
  flash: number
  flashIntensity: number
  color: RgbColor
  shake: number
}

export interface GravityInversionTileConfig {
  runeSize: number
  glow: number
  flare: number
  motes: number
  rise: number
  riseTime: number
  pebbles: number
  color: RgbColor
}

export interface UnseenApertureConfig {
  riftWidth: number
  riftHeight: number
  riftGlow: number
  open: number
  bite: number
  hold: number
  close: number
  teeth: number
  toothLength: number
  color: RgbColor
  shake: number
}

export interface LoopingCorridorConfig {
  bandWidth: number
  bandHeight: number
  glow: number
  ripple: number
  rings: number
  ringEvery: number
  ringRadius: number
  color: RgbColor
  shake: number
}

export interface MemoryDrainConfig {
  pedestal: number
  height: number
  tearGlow: number
  weep: number
  drops: number
  dropFall: number
  pulse: number
  color: RgbColor
}

export interface TrickSpringsConfig {
  'snap-pillar': SnapPillarConfig
  'shatter-step': ShatterStepConfig
  'crushing-columns': CrushingColumnsConfig
  'static-vent': StaticVentConfig
  'ricochet-monolith': RicochetMonolithConfig
  'magnetic-floor': MagneticFloorConfig
  'gate-shear': GateShearConfig
  'stride-vent': StrideVentConfig
  'gravity-inversion-tile': GravityInversionTileConfig
  'unseen-aperture': UnseenApertureConfig
  'looping-corridor': LoopingCorridorConfig
  'memory-drain': MemoryDrainConfig
}

export type WallSide = 'N' | 'E' | 'S' | 'W'

export interface TrickResultContext {
  holes: ReadonlySet<string>
  n: number
  plan?: Pick<Plan, 'n' | 'sq' | 'stairRise'>
}

export interface TrickSpringPose {
  dy: number
  dz: number
  scale: number
}

export const TRICK_SPRINGS = map3dData.trickSprings as unknown as TrickSpringsConfig

const HIDDEN_DY = 10
const SHARD_MAX_TILT = 0.5
const SHARD_SEGMENTS = 5
const SHARD_DIAM_MIN = 0.28
const SHARD_DIAM_RANGE = 0.16
const DARK_BASALT_COLOR: RgbColor = [0.06, 0.075, 0.1]
const FISSURE_POINTS = 6
const FISSURE_LIFT = 0.028
const FISSURE_LIP_HEIGHT = 0.022
const MONOLITH_PLINTH_HEIGHT = 0.08
const LODESTONE_RING_LIFT = 0.028
const LODESTONE_RING_GLOW = 0.25
const VENT_HOLE_COLOR: RgbColor = [0.02, 0.025, 0.045]
const VENT_HOLE_LIFT = 0.027
const VENT_CORE_LIFT = 0.031
const GRAVITY_RING_INNER_SHARE = 0.78
const APERTURE_VOID_COLOR: RgbColor = [0.01, 0.012, 0.02]
const APERTURE_SIDE_OFFSET = 0.44
const APERTURE_THICKNESS = 0.02
const APERTURE_SLIVER_WIDTH = 0.018
const APERTURE_SLIVER_THICKNESS = 0.024
const APERTURE_BOTTOM_LIFT = 0.04
const CORRIDOR_BAND_THICKNESS = 0.02
const CORRIDOR_BAND_INWARD = 0.03
const CORRIDOR_BAND_LIFT = 0.05
const CORRIDOR_MIN_RING_LIFE = 0.25
const CORRIDOR_RING_LIFE_SHARE = 0.6
const STATUE_PEDESTAL_HEIGHT = 0.18
const STATUE_STONE_COLOR: RgbColor = [0.62, 0.67, 0.74]
const STATUE_ROBE_TOP_SCALE = 0.55
const STATUE_TEAR_RADIUS = 0.011
const WALL_SIDE_STEPS: readonly { side: WallSide; dx: number; dy: number }[] = [
  { side: 'N', dx: 0, dy: -1 },
  { side: 'E', dx: 1, dy: 0 },
  { side: 'S', dx: 0, dy: 1 },
  { side: 'W', dx: -1, dy: 0 },
]
const OPPOSITE_WALL_SIDE: Record<WallSide, WallSide> = {
  N: 'S',
  E: 'W',
  S: 'N',
  W: 'E',
}
const TRENCH_DIRS: readonly [number, number][] = [
  [0, 1],
  [1, 0],
  [1, -1],
  [1, 1],
]

function trickSeed(roomSeed: number, id: string, salt = 0): number {
  let h = (roomSeed ^ 0x811c9dc5) >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= Math.imul(salt + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  return (h ^ (h >>> 16)) >>> 0
}

function tiltedRotation(rnd: () => number, maxTilt: number): [number, number, number] {
  const tilt = rnd() * maxTilt
  const dir = rnd() * Math.PI * 2
  const yaw = rnd() * Math.PI * 2
  return [Math.cos(dir) * tilt, yaw, Math.sin(dir) * tilt]
}

function buildSnapPillar(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['snap-pillar']
  const rnd = seeded(trickSeed(seed, tile.key))
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  return [
    {
      id: 'snap-pillar',
      part: 'column',
      shape: 'hexPrism',
      centre: [tile.centre[0], floorY + cfg.height * 0.5, tile.centre[2]],
      size: [cfg.diameter, cfg.height, cfg.diameter],
      rotation: tiltedRotation(rnd, cfg.tilt),
      material: 'basalt',
      square,
    },
  ]
}

function buildShatterStep(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['shatter-step']
  const cols = Math.max(1, Math.round(tile.footprint[0]))
  const rows = Math.max(1, Math.round(tile.footprint[1]))
  const out: PropSpec[] = []

  for (let fy = 0; fy < rows; fy++) {
    for (let fx = 0; fx < cols; fx++) {
      const sqCx = tile.centre[0] + (fx + 0.5 - cols * 0.5)
      const sqCz = tile.centre[2] + (fy + 0.5 - rows * 0.5)
      const square: [number, number] = [Math.round(sqCx), Math.round(sqCz)]
      const rnd = seeded(trickSeed(seed, tile.key, fy * cols + fx))

      const glassCount = Math.min(cfg.count, Math.max(0, Math.round(cfg.count * cfg.glassShare)))
      const isGlass = Array.from({ length: cfg.count }, (_, idx) => idx < glassCount)
      for (let i = isGlass.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1))
        ;[isGlass[i], isGlass[j]] = [isGlass[j], isGlass[i]]
      }

      for (let i = 0; i < cfg.count; i++) {
        const h = cfg.height[0] + rnd() * (cfg.height[1] - cfg.height[0])
        const diam = h * (SHARD_DIAM_MIN + rnd() * SHARD_DIAM_RANGE)
        const angle = rnd() * Math.PI * 2
        const dist = Math.sqrt(rnd()) * cfg.spread
        const ox = Math.cos(angle) * dist
        const oz = Math.sin(angle) * dist
        out.push({
          id: 'shatter-step',
          part: 'shard',
          shape: 'cone',
          segments: SHARD_SEGMENTS,
          centre: [sqCx + ox, floorY + h * 0.45, sqCz + oz],
          size: [diam, h, diam],
          rotation: tiltedRotation(rnd, SHARD_MAX_TILT),
          material: isGlass[i] ? 'glass' : 'basalt',
          square,
        })
      }
    }
  }

  return out
}

function buildCrushingColumns(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['crushing-columns']
  const rnd = seeded(trickSeed(seed, tile.key))
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const out: PropSpec[] = []

  for (const side of [-1, 1] as const) {
    const part = side < 0 ? 'north-column' : 'south-column'
    const z = tile.centre[2] + side * cfg.rest
    for (let i = 0; i < cfg.perRow; i++) {
      const ox = ((i + 0.5) / cfg.perRow - 0.5) * cfg.rowLength
      // Each column is a stack of basalt drums, each turned a little, so it reads as jointed stone.
      const drums = Math.max(1, Math.floor(cfg.drums))
      // No identical neighbours: each column is a little shorter and lighter or darker than the next.
      const colH = cfg.height * (1 - cfg.heightJitter * rnd())
      const drumH = Math.max(0.05, (colH - cfg.drumGap * (drums - 1)) / drums)
      const tint = 1 + cfg.tintJitter * (rnd() * 2 - 1)
      const color: [number, number, number] = [cfg.color[0] * tint, cfg.color[1] * tint, cfg.color[2] * tint]
      const turn = rnd() * Math.PI * 2
      for (let d = 0; d < drums; d++) {
        const diam = cfg.diameter * (1 - cfg.drumTaper * d)
        out.push({
          id: 'crushing-columns',
          part,
          shape: 'hexPrism',
          centre: [tile.centre[0] + ox, floorY + d * (drumH + cfg.drumGap) + drumH * 0.5, z],
          size: [diam, drumH, diam],
          rotation: [0, turn + (rnd() - 0.5) * 0.5, 0],
          material: 'basalt',
          color,
          square,
        })
      }
    }
  }

  return out
}

/** Deterministic diagonal axis across a static-vent square for both its fissure tube and lightning arcs. */
export function staticVentAxis(key: string, seed: number): {
  angle: number
  dirX: number
  dirZ: number
  perpX: number
  perpZ: number
  rnd: () => number
} {
  const rnd = seeded(trickSeed(seed, key))
  const angle = (rnd() < 0.5 ? Math.PI * 0.25 : Math.PI * 0.75) + (rnd() - 0.5) * 0.35
  const dirX = Math.cos(angle)
  const dirZ = Math.sin(angle)
  return { angle, dirX, dirZ, perpX: -dirZ, perpZ: dirX, rnd }
}

function buildStaticVent(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['static-vent']
  const { angle, dirX, dirZ, perpX, perpZ, rnd } = staticVentAxis(tile.key, seed)
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const tubeY = floorY + FISSURE_LIFT
  const zigSign = rnd() < 0.5 ? 1 : -1
  const points: [number, number, number][] = []

  for (let i = 0; i < FISSURE_POINTS; i++) {
    const u = i / (FISSURE_POINTS - 1) - 0.5
    const along = u * cfg.length
    const zig =
      i === 0 || i === FISSURE_POINTS - 1
        ? (rnd() - 0.5) * cfg.width * 0.3
        : zigSign * (i % 2 === 0 ? 1 : -1) * cfg.width * (0.55 + rnd() * 0.65)
    points.push([
      tile.centre[0] + dirX * along + perpX * zig,
      tubeY,
      tile.centre[2] + dirZ * along + perpZ * zig,
    ])
  }

  return [
    {
      id: 'static-vent',
      part: 'lips',
      shape: 'box',
      centre: [tile.centre[0], floorY + FISSURE_LIP_HEIGHT * 0.5, tile.centre[2]],
      size: [cfg.length + cfg.width * 0.8, FISSURE_LIP_HEIGHT, cfg.width * 1.9],
      rotation: [0, -angle, 0],
      material: 'basalt',
      color: DARK_BASALT_COLOR,
      square,
    },
    {
      id: 'static-vent',
      part: 'fissure',
      shape: 'tube',
      centre: [tile.centre[0], tubeY, tile.centre[2]],
      size: [cfg.length, cfg.width, cfg.width],
      rotation: [0, 0, 0],
      material: 'stride',
      points,
      tubeRadius: cfg.width * 0.45,
      glow: cfg.glow,
      color: cfg.color,
      square,
    },
  ]
}

/** Crystal tip height as a multiple of the monolith width. */
const MONOLITH_TIP_RATIO = 1.1

function buildRicochetMonolith(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['ricochet-monolith']
  const rnd = seeded(trickSeed(seed, tile.key))
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const plinthDiam = cfg.width * 1.4
  const tipH = Math.min(cfg.height * 0.5, cfg.width * MONOLITH_TIP_RATIO)
  const bodyH = cfg.height - tipH
  const rot = tiltedRotation(rnd, cfg.tilt)
  const up = rotatedUp(rot, bodyH * 0.5 + tipH * 0.5)

  return [
    {
      id: 'ricochet-monolith',
      part: 'plinth',
      shape: 'hexPrism',
      centre: [tile.centre[0], floorY + MONOLITH_PLINTH_HEIGHT * 0.5, tile.centre[2]],
      size: [plinthDiam, MONOLITH_PLINTH_HEIGHT, plinthDiam],
      rotation: [0, rnd() * Math.PI * 2, 0],
      material: 'basalt',
      color: DARK_BASALT_COLOR,
      square,
    },
    {
      id: 'ricochet-monolith',
      part: 'crystal',
      shape: 'octPrism',
      centre: [tile.centre[0], floorY + bodyH * 0.5, tile.centre[2]],
      size: [cfg.width, bodyH, cfg.width],
      rotation: rot,
      material: 'glass',
      square,
    },
    {
      // Pointed crystal tip on the body, so the monolith reads as a crystal and not a pipe.
      id: 'ricochet-monolith',
      part: 'tip',
      shape: 'cone',
      centre: [tile.centre[0] + up[0], floorY + bodyH * 0.5 + up[1], tile.centre[2] + up[2]],
      size: [cfg.width, tipH, cfg.width],
      rotation: rot,
      material: 'glass',
      square,
    },
  ]
}

/** Rotate (0, d, 0) by Euler XYZ angles (three.js default order: Rx * Ry * Rz). */
function rotatedUp(rot: readonly [number, number, number], d: number): [number, number, number] {
  const [rx, ry, rz] = rot
  const x0 = -d * Math.sin(rz)
  const y0 = d * Math.cos(rz)
  const x1 = x0 * Math.cos(ry)
  const z1 = -x0 * Math.sin(ry)
  return [x1, y0 * Math.cos(rx) - z1 * Math.sin(rx), y0 * Math.sin(rx) + z1 * Math.cos(rx)]
}

function buildMagneticFloor(tile: TrickTileSpec, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['magnetic-floor']
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const innerR = cfg.size * 0.5 + 0.02
  const outerR = innerR + cfg.ringWidth

  return [
    {
      id: 'magnetic-floor',
      part: 'lodestone',
      shape: 'ellipsoid',
      centre: [tile.centre[0], floorY + cfg.height * 0.45, tile.centre[2]],
      size: [cfg.size, cfg.height, cfg.size],
      rotation: [0, 0, 0],
      material: 'basalt',
      color: DARK_BASALT_COLOR,
      square,
    },
    {
      id: 'magnetic-floor',
      part: 'ring',
      shape: 'ring',
      centre: [tile.centre[0], floorY + LODESTONE_RING_LIFT, tile.centre[2]],
      size: [outerR * 2, 0, outerR * 2],
      rotation: [0, 0, 0],
      material: 'rune',
      innerRadius: innerR,
      glow: LODESTONE_RING_GLOW,
      square,
    },
  ]
}

/**
 * Find the longest straight 8-connected run of hole squares passing through `tileSquare`,
 * checking N-S, E-W, NE-SW, NW-SE in order on ties. Returns `[]` if `tileSquare` is not a hole.
 */
export function gateShearTrench(
  tileSquare: { x: number; y: number },
  holes: ReadonlySet<string>,
  n: number,
): { x: number; y: number }[] {
  const { x, y } = tileSquare
  if (x < 0 || y < 0 || x >= n || y >= n || !holes.has(`${x},${y}`)) {
    return []
  }

  let best: { x: number; y: number }[] = []
  for (const [dx, dy] of TRENCH_DIRS) {
    const before: { x: number; y: number }[] = []
    for (let step = 1; ; step++) {
      const nx = x - dx * step
      const ny = y - dy * step
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !holes.has(`${nx},${ny}`)) break
      before.push({ x: nx, y: ny })
    }
    before.reverse()
    const run: { x: number; y: number }[] = [...before, { x, y }]
    for (let step = 1; ; step++) {
      const nx = x + dx * step
      const ny = y + dy * step
      if (nx < 0 || ny < 0 || nx >= n || ny >= n || !holes.has(`${nx},${ny}`)) break
      run.push({ x: nx, y: ny })
    }
    if (run.length > best.length) {
      best = run
    }
  }
  return best
}

function buildGateShear(
  tile: TrickTileSpec,
  floorY: number,
  ctx?: { holes: ReadonlySet<string>; n: number },
): PropSpec[] {
  if (!ctx) return []
  const half = ctx.n * 0.5
  const tileSquare = {
    x: Math.floor(tile.centre[0] + half),
    y: Math.floor(tile.centre[2] + half),
  }
  const trench = gateShearTrench(tileSquare, ctx.holes, ctx.n)
  if (trench.length === 0) return []

  const cfg = TRICK_SPRINGS['gate-shear']
  const y = floorY - cfg.energyDepth
  return trench.map(({ x, y: gy }) => ({
    id: 'gate-shear',
    part: 'energy',
    shape: 'box',
    centre: [x - half + 0.5, y, gy - half + 0.5],
    size: [0.9, 0.04, 0.9],
    rotation: [0, 0, 0],
    material: 'stride',
    glow: cfg.energyGlow,
    color: cfg.color,
    square: [x, gy],
  }))
}

function buildStrideVent(tile: TrickTileSpec, seed: number, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['stride-vent']
  const rnd = seeded(trickSeed(seed, tile.key))
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const cx = tile.centre[0]
  const cz = tile.centre[2]
  const coreSize = cfg.ventSize * 0.65

  const out: PropSpec[] = [
    {
      id: 'stride-vent',
      part: 'hole',
      shape: 'disc',
      centre: [cx, floorY + VENT_HOLE_LIFT, cz],
      size: [cfg.ventSize, 0, cfg.ventSize],
      rotation: [0, 0, 0],
      material: 'opening',
      color: VENT_HOLE_COLOR,
      square,
    },
    {
      id: 'stride-vent',
      part: 'core',
      shape: 'disc',
      centre: [cx, floorY + VENT_CORE_LIFT, cz],
      size: [coreSize, 0, coreSize],
      rotation: [0, 0, 0],
      material: 'stride',
      glow: cfg.glow,
      color: cfg.color,
      square,
    },
  ]

  const count = Math.max(0, Math.floor(cfg.lipStones))
  const baseAngle = rnd() * Math.PI * 2
  for (let i = 0; i < count; i++) {
    const angle = baseAngle + (i / Math.max(1, count)) * Math.PI * 2 + (rnd() - 0.5) * 0.25
    const diam = 0.07 + rnd() * 0.045
    const h = cfg.lipHeight[0] + rnd() * (cfg.lipHeight[1] - cfg.lipHeight[0])
    const dist = cfg.ventSize * 0.5 + diam * 0.35 + rnd() * 0.03
    out.push({
      id: 'stride-vent',
      part: 'lip',
      shape: 'hexPrism',
      centre: [cx + Math.cos(angle) * dist, floorY + h * 0.5, cz + Math.sin(angle) * dist],
      size: [diam, h, diam],
      rotation: tiltedRotation(rnd, 0.22),
      material: 'basalt',
      square,
    })
  }

  return out
}

function buildGravityInversionTile(tile: TrickTileSpec, floorY: number): PropSpec[] {
  const cfg = TRICK_SPRINGS['gravity-inversion-tile']
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const outerR = cfg.runeSize * 0.5
  return [
    {
      id: 'gravity-inversion-tile',
      part: 'rune',
      shape: 'ring',
      segments: 6,
      centre: [tile.centre[0], floorY + LODESTONE_RING_LIFT, tile.centre[2]],
      size: [cfg.runeSize, 0, cfg.runeSize],
      rotation: [0, 0, 0],
      material: 'rune',
      innerRadius: outerR * GRAVITY_RING_INNER_SHARE,
      glow: cfg.glow,
      square,
    },
  ]
}

function walkToWall(
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  sx: number,
  sy: number,
  side: WallSide,
): { dist: number; lastX: number; lastY: number; dx: number; dy: number } {
  const { n, sq } = plan
  const stepInfo = WALL_SIDE_STEPS.find((d) => d.side === side)!
  const { dx, dy } = stepInfo
  if (n <= 0) {
    return { dist: 0, lastX: 0, lastY: 0, dx, dy }
  }
  const startX = Math.min(n - 1, Math.max(0, Math.floor(sx)))
  const startY = Math.min(n - 1, Math.max(0, Math.floor(sy)))
  let lastX = startX
  let lastY = startY
  for (let dist = 1; ; dist++) {
    const nx = startX + dx * dist
    const ny = startY + dy * dist
    if (nx < 0 || ny < 0 || nx >= n || ny >= n || sq[ny * n + nx]?.kind === 'wall') {
      return { dist, lastX, lastY, dx, dy }
    }
    lastX = nx
    lastY = ny
  }
}

/**
 * Find the straight-line direction from `(sx, sy)` to the closest `wall` square
 * (map edge counts as a wall one step beyond), breaking ties in N, E, S, W order.
 */
export function nearestWallSide(
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  sx: number,
  sy: number,
): WallSide {
  let bestSide: WallSide = 'N'
  let bestDist = Infinity
  for (const { side } of WALL_SIDE_STEPS) {
    const { dist } = walkToWall(plan, sx, sy, side)
    if (dist < bestDist) {
      bestDist = dist
      bestSide = side
    }
  }
  return bestSide
}

/**
 * World point on the inner face of the first `wall` square (or map edge) met walking `side`
 * from `(sx, sy)`, at the standing height of the last non-wall square before it.
 */
export function wallFacePoint(
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  sx: number,
  sy: number,
  side: WallSide,
): { x: number; z: number; y: number } {
  const half = plan.n * 0.5
  const { lastX, lastY, dx, dy } = walkToWall(plan, sx, sy, side)
  return {
    x: lastX - half + 0.5 + dx * 0.5,
    z: lastY - half + 0.5 + dy * 0.5,
    y: surfaceHeightAt(plan, lastX + 0.5, lastY + 0.5),
  }
}

/** Anchor position and room-inward orientation for an unseen-aperture tear/mouth. */
export function unseenApertureAnchor(
  tile: TrickTileSpec,
  plan?: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
): {
  side: WallSide
  x: number
  y: number
  z: number
  dirX: number
  dirZ: number
  tanX: number
  tanZ: number
  faceYaw: number
} {
  const cfg = TRICK_SPRINGS['unseen-aperture']
  const floorY = tile.centre[1] - TRICK_TILES.lift
  let side: WallSide = 'N'
  if (plan && plan.n > 0) {
    const half = plan.n * 0.5
    const sx = Math.min(plan.n - 1, Math.max(0, Math.floor(tile.centre[0] + half)))
    const sy = Math.min(plan.n - 1, Math.max(0, Math.floor(tile.centre[2] + half)))
    side = nearestWallSide(plan, sx, sy)
  }
  const step = WALL_SIDE_STEPS.find((d) => d.side === side)!
  const dirX = step.dx
  const dirZ = step.dy
  const inX = -dirX
  const inZ = -dirZ
  const tanX = Math.abs(dirZ)
  const tanZ = Math.abs(dirX)
  return {
    side,
    x: tile.centre[0] + dirX * APERTURE_SIDE_OFFSET,
    y: floorY + cfg.riftHeight * 0.5 + APERTURE_BOTTOM_LIFT,
    z: tile.centre[2] + dirZ * APERTURE_SIDE_OFFSET,
    dirX,
    dirZ,
    tanX,
    tanZ,
    faceYaw: Math.atan2(inX, inZ),
  }
}

/** Duration of each expanding wall ripple ring for looping-corridor. */
export function loopingCorridorRingLife(): number {
  const cfg = TRICK_SPRINGS['looping-corridor']
  return Math.max(CORRIDOR_MIN_RING_LIFE, cfg.ripple * CORRIDOR_RING_LIFE_SHARE)
}

/** World anchors for the two opposite-wall bands of looping-corridor. */
export function loopingCorridorBands(
  tile: TrickTileSpec,
  plan?: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
): {
  side: WallSide
  x: number
  y: number
  z: number
  tanX: number
  tanZ: number
  normX: number
  normZ: number
  faceYaw: number
  square: [number, number]
}[] {
  const cfg = TRICK_SPRINGS['looping-corridor']
  const floorY = tile.centre[1] - TRICK_TILES.lift
  if (!plan || plan.n <= 0) {
    const sq: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
    const y = floorY + cfg.bandHeight * 0.5 + CORRIDOR_BAND_LIFT
    return [
      { side: 'N', x: tile.centre[0], y, z: tile.centre[2] - 0.46, tanX: 1, tanZ: 0, normX: 0, normZ: 1, faceYaw: 0, square: sq },
      { side: 'S', x: tile.centre[0], y, z: tile.centre[2] + 0.46, tanX: 1, tanZ: 0, normX: 0, normZ: -1, faceYaw: Math.PI, square: sq },
    ]
  }
  const n = plan.n
  const half = n * 0.5
  const sx = Math.min(n - 1, Math.max(0, Math.floor(tile.centre[0] + half)))
  const sy = Math.min(n - 1, Math.max(0, Math.floor(tile.centre[2] + half)))
  const primary = nearestWallSide(plan, sx, sy)
  const opposite = OPPOSITE_WALL_SIDE[primary]
  return [primary, opposite].map((side) => {
    const step = WALL_SIDE_STEPS.find((d) => d.side === side)!
    const pt = wallFacePoint(plan, sx, sy, side)
    const normX = -step.dx
    const normZ = -step.dy
    return {
      side,
      x: pt.x + normX * CORRIDOR_BAND_INWARD,
      y: pt.y + cfg.bandHeight * 0.5 + CORRIDOR_BAND_LIFT,
      z: pt.z + normZ * CORRIDOR_BAND_INWARD,
      tanX: Math.abs(step.dy),
      tanZ: Math.abs(step.dx),
      normX,
      normZ,
      faceYaw: Math.atan2(normX, normZ),
      square: [sx, sy] as [number, number],
    }
  })
}

/** Shared statue dimensions and tear paths for memory-drain (used by both lasting props and TrickFx). */
export function memoryDrainLayout(tile: TrickTileSpec): {
  floorY: number
  pedestalTopY: number
  bodyDiam: number
  bodyH: number
  bodyCentreY: number
  shoulderW: number
  shoulderH: number
  shoulderD: number
  shoulderY: number
  headW: number
  headH: number
  headD: number
  headCentreY: number
  headCentreZ: number
  eyes: [number, number, number][]
  tearPaths: [number, number, number][][]
} {
  const cfg = TRICK_SPRINGS['memory-drain']
  const floorY = tile.centre[1] - TRICK_TILES.lift
  const cx = tile.centre[0]
  const cz = tile.centre[2]
  const pedestalTopY = floorY + STATUE_PEDESTAL_HEIGHT
  const abovePed = Math.max(0.2, cfg.height - STATUE_PEDESTAL_HEIGHT)

  const headW = cfg.pedestal * 0.36
  const headH = abovePed * 0.24
  const headD = cfg.pedestal * 0.4
  const headCentreY = floorY + cfg.height - headH * 0.5
  const headCentreZ = cz + 0.035

  const shoulderW = cfg.pedestal * 0.68
  const shoulderH = abovePed * 0.16
  const shoulderD = cfg.pedestal * 0.4
  const bodyDiam = cfg.pedestal * 0.72
  const bodyH = abovePed * 0.74
  const bodyCentreY = pedestalTopY + bodyH * 0.5
  const shoulderY = pedestalTopY + bodyH - shoulderH * 0.08

  const bodyBaseR = bodyDiam * 0.5
  const robeZ = (u: number, xOff: number): number => {
    const r = bodyBaseR * (1 - (1 - STATUE_ROBE_TOP_SCALE) * u)
    return cz + Math.sqrt(Math.max(0.002, r * r - xOff * xOff)) + 0.008
  }

  const eyes: [number, number, number][] = []
  const tearPaths: [number, number, number][][] = []
  for (const side of [-1, 1] as const) {
    const eye: [number, number, number] = [
      cx + side * headW * 0.22,
      headCentreY - headH * 0.02,
      headCentreZ + headD * 0.44,
    ]
    eyes.push(eye)
    tearPaths.push([
      eye,
      [cx + side * headW * 0.24, shoulderY + shoulderH * 0.22, headCentreZ + headD * 0.42],
      [cx + side * bodyBaseR * 0.26, pedestalTopY + bodyH * 0.55, robeZ(0.55, bodyBaseR * 0.26)],
      [cx + side * bodyBaseR * 0.34, pedestalTopY + 0.03, robeZ(0.03, bodyBaseR * 0.34)],
    ])
  }

  return {
    floorY,
    pedestalTopY,
    bodyDiam,
    bodyH,
    bodyCentreY,
    shoulderW,
    shoulderH,
    shoulderD,
    shoulderY,
    headW,
    headH,
    headD,
    headCentreY,
    headCentreZ,
    eyes,
    tearPaths,
  }
}

function buildUnseenAperture(tile: TrickTileSpec, ctx?: TrickResultContext): PropSpec[] {
  const cfg = TRICK_SPRINGS['unseen-aperture']
  const anchor = unseenApertureAnchor(tile, ctx?.plan)
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const sizeFor = (along: number, height: number, thick: number): [number, number, number] => [
    anchor.tanX * along + Math.abs(anchor.dirX) * thick,
    height,
    anchor.tanZ * along + Math.abs(anchor.dirZ) * thick,
  ]
  const sliverOff = cfg.riftWidth * 0.5 + APERTURE_SLIVER_WIDTH * 0.5
  return [
    {
      id: 'unseen-aperture',
      part: 'tear',
      shape: 'box',
      centre: [anchor.x, anchor.y, anchor.z],
      size: sizeFor(cfg.riftWidth, cfg.riftHeight, APERTURE_THICKNESS),
      rotation: [0, 0, 0],
      material: 'opening',
      color: APERTURE_VOID_COLOR,
      square,
    },
    ...([-1, 1] as const).map((side, idx): PropSpec => ({
      id: 'unseen-aperture',
      part: idx === 0 ? 'sliver-left' : 'sliver-right',
      shape: 'box',
      centre: [
        anchor.x + anchor.tanX * side * sliverOff,
        anchor.y,
        anchor.z + anchor.tanZ * side * sliverOff,
      ],
      size: sizeFor(APERTURE_SLIVER_WIDTH, cfg.riftHeight, APERTURE_SLIVER_THICKNESS),
      rotation: [0, 0, 0],
      material: 'stride',
      glow: cfg.riftGlow,
      color: cfg.color,
      square,
    })),
  ]
}

function buildLoopingCorridor(tile: TrickTileSpec, ctx?: TrickResultContext): PropSpec[] {
  const cfg = TRICK_SPRINGS['looping-corridor']
  const bands = loopingCorridorBands(tile, ctx?.plan)
  return bands.map((b, idx) => ({
    id: 'looping-corridor',
    part: idx === 0 ? 'near-band' : 'far-band',
    shape: 'box',
    centre: [b.x, b.y, b.z],
    size: [
      b.tanX * cfg.bandWidth + Math.abs(b.normX) * CORRIDOR_BAND_THICKNESS,
      cfg.bandHeight,
      b.tanZ * cfg.bandWidth + Math.abs(b.normZ) * CORRIDOR_BAND_THICKNESS,
    ],
    rotation: [0, 0, 0],
    material: 'rune',
    glow: cfg.glow,
    color: cfg.color,
    square: b.square,
  }))
}

function buildMemoryDrain(tile: TrickTileSpec): PropSpec[] {
  const cfg = TRICK_SPRINGS['memory-drain']
  const square: [number, number] = [Math.round(tile.centre[0]), Math.round(tile.centre[2])]
  const cx = tile.centre[0]
  const cz = tile.centre[2]
  const layout = memoryDrainLayout(tile)

  return [
    {
      id: 'memory-drain',
      part: 'pedestal',
      shape: 'hexPrism',
      centre: [cx, layout.floorY + STATUE_PEDESTAL_HEIGHT * 0.5, cz],
      size: [cfg.pedestal, STATUE_PEDESTAL_HEIGHT, cfg.pedestal],
      rotation: [0, 0, 0],
      material: 'basalt',
      square,
    },
    {
      id: 'memory-drain',
      part: 'body',
      shape: 'cylinder',
      topScale: STATUE_ROBE_TOP_SCALE,
      centre: [cx, layout.bodyCentreY, cz],
      size: [layout.bodyDiam, layout.bodyH, layout.bodyDiam],
      rotation: [0, 0, 0],
      material: 'basalt',
      color: STATUE_STONE_COLOR,
      square,
    },
    {
      id: 'memory-drain',
      part: 'shoulders',
      shape: 'ellipsoid',
      centre: [cx, layout.shoulderY, cz],
      size: [layout.shoulderW, layout.shoulderH, layout.shoulderD],
      rotation: [0, 0, 0],
      material: 'basalt',
      color: STATUE_STONE_COLOR,
      square,
    },
    {
      id: 'memory-drain',
      part: 'head',
      shape: 'ellipsoid',
      centre: [cx, layout.headCentreY, layout.headCentreZ],
      size: [layout.headW, layout.headH, layout.headD],
      rotation: [0.32, 0, 0],
      material: 'basalt',
      color: STATUE_STONE_COLOR,
      square,
    },
    ...layout.tearPaths.map((points, idx): PropSpec => ({
      id: 'memory-drain',
      part: idx === 0 ? 'tear-left' : 'tear-right',
      shape: 'tube',
      centre: [cx, layout.headCentreY, cz],
      size: [cfg.pedestal, cfg.height, cfg.pedestal],
      rotation: [0, 0, 0],
      material: 'rune',
      points,
      tubeRadius: STATUE_TEAR_RADIUS,
      glow: cfg.tearGlow,
      color: cfg.color,
      square,
    })),
  ]
}

/** Build the deterministic lasting stone result PropSpecs for a sprung trick tile (empty for unknown ids). */
export function trickResultSpecs(
  tile: TrickTileSpec,
  seed: number,
  ctx?: TrickResultContext,
): PropSpec[] {
  const floorY = tile.centre[1] - TRICK_TILES.lift
  switch (tile.id) {
    case 'snap-pillar':
      return buildSnapPillar(tile, seed, floorY)
    case 'shatter-step':
      return buildShatterStep(tile, seed, floorY)
    case 'crushing-columns':
      return buildCrushingColumns(tile, seed, floorY)
    case 'static-vent':
      return buildStaticVent(tile, seed, floorY)
    case 'ricochet-monolith':
      return buildRicochetMonolith(tile, seed, floorY)
    case 'magnetic-floor':
      return buildMagneticFloor(tile, floorY)
    case 'gate-shear':
      return buildGateShear(tile, floorY, ctx)
    case 'stride-vent':
      return buildStrideVent(tile, seed, floorY)
    case 'gravity-inversion-tile':
      return buildGravityInversionTile(tile, floorY)
    case 'unseen-aperture':
      return buildUnseenAperture(tile, ctx)
    case 'looping-corridor':
      return buildLoopingCorridor(tile, ctx)
    case 'memory-drain':
      return buildMemoryDrain(tile)
    default:
      return []
  }
}

/** Total spring motion duration in seconds for a trick id (0 for unknown ids). */
export function trickSpringTimeline(id: string): number {
  switch (id) {
    case 'snap-pillar': {
      const cfg = TRICK_SPRINGS['snap-pillar']
      return cfg.shudder + cfg.rise
    }
    case 'shatter-step': {
      const cfg = TRICK_SPRINGS['shatter-step']
      return cfg.stagger + cfg.pop
    }
    case 'crushing-columns': {
      const cfg = TRICK_SPRINGS['crushing-columns']
      return cfg.rise + cfg.slam + cfg.hold + cfg.reset
    }
    case 'static-vent': {
      const cfg = TRICK_SPRINGS['static-vent']
      return cfg.open + cfg.crackle
    }
    case 'ricochet-monolith': {
      const cfg = TRICK_SPRINGS['ricochet-monolith']
      return cfg.flare + (cfg.speed > 0 ? (cfg.bounces * cfg.reach) / cfg.speed : 0)
    }
    case 'magnetic-floor': {
      const cfg = TRICK_SPRINGS['magnetic-floor']
      const pulseEnd = cfg.pulses > 0 ? (cfg.pulses - 1) * cfg.pulseEvery + cfg.pulseLife : 0
      return Math.max(pulseEnd, cfg.sparkTime)
    }
    case 'gate-shear':
      return TRICK_SPRINGS['gate-shear'].crackle
    case 'stride-vent': {
      const cfg = TRICK_SPRINGS['stride-vent']
      return Math.max(cfg.burst, cfg.flash)
    }
    case 'gravity-inversion-tile': {
      const cfg = TRICK_SPRINGS['gravity-inversion-tile']
      return Math.max(cfg.flare, cfg.riseTime)
    }
    case 'unseen-aperture': {
      const cfg = TRICK_SPRINGS['unseen-aperture']
      return cfg.open + cfg.bite + cfg.hold + cfg.close
    }
    case 'looping-corridor': {
      const cfg = TRICK_SPRINGS['looping-corridor']
      const rings = Math.max(0, Math.floor(cfg.rings))
      const ringLife = loopingCorridorRingLife()
      const ringsEnd = rings > 0 ? (rings - 1) * cfg.ringEvery + ringLife : 0
      return Math.max(cfg.ripple, ringsEnd)
    }
    case 'memory-drain': {
      const cfg = TRICK_SPRINGS['memory-drain']
      return Math.max(cfg.weep, cfg.dropFall, cfg.pulse)
    }
    default:
      return 0
  }
}

/** Position offset (`dy`, `dz`) and uniform `scale` for one trick result part at `t` seconds after spring start. */
export function trickSpringPose(
  id: string,
  part: string,
  partIndex: number,
  t: number,
  rest: readonly [number, number, number],
): TrickSpringPose {
  const total = trickSpringTimeline(id)
  if (total <= 0 || t >= total) {
    return { dy: 0, dz: 0, scale: 1 }
  }

  switch (id) {
    case 'snap-pillar': {
      const cfg = TRICK_SPRINGS['snap-pillar']
      if (t <= cfg.shudder) {
        return { dy: -HIDDEN_DY, dz: 0, scale: 0 }
      }
      const k = cfg.rise > 0 ? (t - cfg.shudder) / cfg.rise : 1
      const riseDist = cfg.height + 0.1
      return { dy: -riseDist * (1 - backOut(k)), dz: 0, scale: 1 }
    }
    case 'shatter-step': {
      const cfg = TRICK_SPRINGS['shatter-step']
      const idx = cfg.count > 0 ? ((partIndex % cfg.count) + cfg.count) % cfg.count : 0
      const start = cfg.count > 1 ? (idx / (cfg.count - 1)) * cfg.stagger : 0
      if (t <= start) {
        return { dy: -HIDDEN_DY, dz: 0, scale: 0 }
      }
      const k = cfg.pop > 0 ? (t - start) / cfg.pop : 1
      if (k >= 1) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      const riseDist = cfg.height[1] + 0.05
      return { dy: -riseDist * (1 - backOut(k)), dz: 0, scale: 1 }
    }
    case 'crushing-columns': {
      const cfg = TRICK_SPRINGS['crushing-columns']
      if (t <= 0) {
        return { dy: -HIDDEN_DY, dz: 0, scale: 0 }
      }
      if (t < cfg.rise) {
        const k = cfg.rise > 0 ? t / cfg.rise : 1
        const riseDist = cfg.height + 0.1
        return { dy: -riseDist * (1 - backOut(k)), dz: 0, scale: 1 }
      }
      const targetZ = rest[2] < 0 ? -cfg.meet : cfg.meet
      const slamDelta = targetZ - rest[2]
      const slamEnd = cfg.rise + cfg.slam
      if (t <= slamEnd) {
        const k = cfg.slam > 0 ? (t - cfg.rise) / cfg.slam : 1
        return { dy: 0, dz: slamDelta * inOut(k), scale: 1 }
      }
      const holdEnd = slamEnd + cfg.hold
      if (t < holdEnd) {
        return { dy: 0, dz: slamDelta, scale: 1 }
      }
      const k = cfg.reset > 0 ? (t - holdEnd) / cfg.reset : 1
      return { dy: 0, dz: slamDelta * (1 - inOut(k)), scale: 1 }
    }
    case 'static-vent': {
      const cfg = TRICK_SPRINGS['static-vent']
      if (cfg.open <= 0 || t >= cfg.open) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      return { dy: 0, dz: 0, scale: inOut(Math.max(0, t) / cfg.open) }
    }
    case 'ricochet-monolith': {
      const cfg = TRICK_SPRINGS['ricochet-monolith']
      if (cfg.flare <= 0 || t <= 0 || t >= cfg.flare) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      const k = t / cfg.flare
      return { dy: 0, dz: 0, scale: 1 + 0.06 * Math.sin(Math.PI * k) }
    }
    case 'magnetic-floor': {
      const cfg = TRICK_SPRINGS['magnetic-floor']
      if (part !== 'lodestone' || t <= 0 || cfg.pulses <= 0 || cfg.pulseLife <= 0) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      const pulseDur = cfg.pulseEvery > 0 ? Math.min(cfg.pulseLife, cfg.pulseEvery) : cfg.pulseLife
      for (let p = 0; p < cfg.pulses; p++) {
        const age = t - p * cfg.pulseEvery
        if (age >= 0 && age < pulseDur) {
          return { dy: 0, dz: 0, scale: 1 + 0.08 * Math.sin(Math.PI * (age / pulseDur)) }
        }
      }
      return { dy: 0, dz: 0, scale: 1 }
    }
    case 'gate-shear':
      return { dy: 0, dz: 0, scale: 1 }
    case 'stride-vent': {
      const openDur = Math.min(0.12, total * 0.5)
      if (t <= 0) return { dy: 0, dz: 0, scale: 0 }
      if (openDur > 0 && t < openDur) {
        return { dy: 0, dz: 0, scale: inOut(t / openDur) }
      }
      return { dy: 0, dz: 0, scale: 1 }
    }
    case 'gravity-inversion-tile': {
      const cfg = TRICK_SPRINGS['gravity-inversion-tile']
      if (cfg.flare <= 0 || t <= 0 || t >= cfg.flare) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      const k = t / cfg.flare
      return { dy: 0, dz: 0, scale: 1 + 0.12 * Math.sin(Math.PI * k) }
    }
    case 'unseen-aperture':
      return { dy: 0, dz: 0, scale: 1 }
    case 'looping-corridor': {
      const cfg = TRICK_SPRINGS['looping-corridor']
      if (cfg.ripple <= 0 || t <= 0 || t >= cfg.ripple) {
        return { dy: 0, dz: 0, scale: 1 }
      }
      const k = t / cfg.ripple
      return { dy: 0, dz: 0, scale: 1 + 0.08 * Math.sin(Math.PI * k) }
    }
    case 'memory-drain':
      return { dy: 0, dz: 0, scale: 1 }
    default:
      return { dy: 0, dz: 0, scale: 1 }
  }
}
