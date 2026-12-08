// Pure deterministic lasting stone results and spring motion poses for room tricks (no three.js).
import map3dData from '../../data/map-3d.json'
import { seeded } from '../plan/seeded'
import { backOut, inOut } from './motion'
import type { PropSpec, RgbColor } from './props'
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
      out.push({
        id: 'crushing-columns',
        part,
        shape: 'hexPrism',
        centre: [tile.centre[0] + ox, floorY + cfg.height * 0.5, z],
        size: [cfg.diameter, cfg.height, cfg.diameter],
        rotation: [0, rnd() * Math.PI * 2, 0],
        material: 'basalt',
        square,
      })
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

/** Build the deterministic lasting stone result PropSpecs for a sprung trick tile (empty for unknown ids). */
export function trickResultSpecs(
  tile: TrickTileSpec,
  seed: number,
  ctx?: { holes: ReadonlySet<string>; n: number },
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
    default:
      return { dy: 0, dz: 0, scale: 1 }
  }
}
