// Pure deterministic lasting stone results and spring motion poses for room tricks (no three.js).
import map3dData from '../../data/map-3d.json'
import { seeded } from '../plan/seeded'
import { backOut, inOut } from './motion'
import type { PropSpec } from './props'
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

export interface TrickSpringsConfig {
  'snap-pillar': SnapPillarConfig
  'shatter-step': ShatterStepConfig
  'crushing-columns': CrushingColumnsConfig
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

/** Build the deterministic lasting stone result PropSpecs for a sprung trick tile (empty for unknown ids). */
export function trickResultSpecs(tile: TrickTileSpec, seed: number): PropSpec[] {
  const floorY = tile.centre[1] - TRICK_TILES.lift
  switch (tile.id) {
    case 'snap-pillar':
      return buildSnapPillar(tile, seed, floorY)
    case 'shatter-step':
      return buildShatterStep(tile, seed, floorY)
    case 'crushing-columns':
      return buildCrushingColumns(tile, seed, floorY)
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
    default:
      return 0
  }
}

/** Position offset (`dy`, `dz`) and uniform `scale` for one trick result part at `t` seconds after spring start. */
export function trickSpringPose(
  id: string,
  _part: string,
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
    default:
      return { dy: 0, dz: 0, scale: 1 }
  }
}
