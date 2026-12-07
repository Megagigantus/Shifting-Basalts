// Terrain feature 3D props: pure deterministic layout (propLayout) and shared Three.js meshes (TerrainProps).
// Stone props use carved basalt hex shapes; floor grooves and echoing rings use faint metallic gold lines.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

export type PropShape =
  | 'hexPrism'
  | 'octPrism'
  | 'box'
  | 'ring'
  | 'disc'
  | 'cylinder'
  | 'torus'
  | 'tube'
  | 'cone'
  | 'light'

export type PropMaterial =
  | 'basalt'
  | 'gold'
  | 'wax'
  | 'flame'
  | 'brass'
  | 'canvas'
  | 'chalk'
  | 'flower'
  | 'cable'
  | 'rune'
  | 'glass'
  | 'stride'
  | 'strideCrackle'
  | 'grass'
  | 'vine'
  | 'opening'

export type RgbColor = [number, number, number]

export interface PropSpec {
  id: string
  part: string
  shape: PropShape
  centre: [number, number, number]
  size: [number, number, number]
  rotation: [number, number, number]
  material: PropMaterial
  /** Grid square (x, y) this prop belongs to. */
  square: [number, number]
  /** Inner radius for ring shapes (outer radius is size[0] * 0.5). */
  innerRadius?: number
  /** Radial segments override for ring/disc shapes (e.g. 6 for a hexagonal rim). */
  segments?: number
  /** Emissive glow multiplier for gold/flame/chalk pieces (gold kept below 0.6). */
  glow?: number
  /** World-space curve control points for tube shapes. */
  points?: [number, number, number][]
  /** Cross-section radius for tube shapes. */
  tubeRadius?: number
  /** Minor (tube) radius for torus shapes (major radius is size[0] * 0.5 - torusTubeRadius). */
  torusTubeRadius?: number
  /** Per-spec sRGB colour [r, g, b] in [0, 1]. */
  color?: RgbColor
  /** PointLight intensity (when shape === 'light'). */
  lightIntensity?: number
  /** PointLight falloff distance (when shape === 'light'). */
  lightDistance?: number
}

type Range = [number, number]

interface BrokenColumnFieldConfig {
  drums: Range
  drumRadius: Range
  drumLength: Range
  chips: Range
  chipSize: Range
}

interface CollapsedArchwayConfig {
  fallenStones: Range
  stoneSize: Range
  pierRadius: number
  pierHeight: Range
}

interface RotatingColumnRingConfig {
  count: number
  ringRadius: number
  columnRadius: number
  height: Range
  grooveWidth: number
  grooveGlow: number
}

interface EchoingChamberConfig {
  rings: number
  innerRadius: number
  outerRadius: number
  lineWidth: number
  glow: number
}

interface ShrineToThilsConfig {
  baseRadius: number
  baseHeight: number
  topRadius: number
  topHeight: number
  candles: number
  candleRadius: number
  candleHeight: Range
  flameColor: RgbColor
  flameGlow: number
  lightIntensity: number
  lightDistance: number
  flowers: number
  flowerColors: RgbColor[]
  chalkMarks: number
}

interface StriderRemainsConfig {
  packSize: [number, number, number]
  canvasColor: RgbColor
  ropeRadius: number
  lanternSize: number
  bootSize: [number, number, number]
}

interface HangingCablesConfig {
  count: number
  radius: number
  top: number
  bottomClearance: Range
  spread: number
  sag: number
  ferruleLength: number
}

interface TransitRunePairConfig {
  outerRadius: number
  innerRadius: number
  lineWidth: number
  glyphs: number
  glyphSize: number
  glow: number
}

interface GateGlassShardsConfig {
  count: Range
  height: Range
  radius: Range
  tilt: Range
  spread: number
}

interface PoolOfRawStrideEnergyConfig {
  radius: number
  glow: number
  crackles: number
  lightIntensity: number
  lightDistance: number
}

interface InvertedOvergrowthConfig {
  top: number
  blades: number
  bladeLength: Range
  vines: number
  vineLength: Range
  leavesPerVine: number
  lowest: number
}

interface PropsData {
  'broken-column-field'?: BrokenColumnFieldConfig
  'collapsed-archway'?: CollapsedArchwayConfig
  'rotating-column-ring'?: RotatingColumnRingConfig
  'echoing-chamber'?: EchoingChamberConfig
  'shrine-to-thils'?: ShrineToThilsConfig
  'strider-remains'?: StriderRemainsConfig
  'hanging-cables'?: HangingCablesConfig
  'transit-rune-pair'?: TransitRunePairConfig
  'gate-glass-shards'?: GateGlassShardsConfig
  'pool-of-raw-stride-energy'?: PoolOfRawStrideEnergyConfig
  'inverted-overgrowth'?: InvertedOvergrowthConfig
}

const PROPS = map3dData.props as unknown as PropsData
const GOLD_COLOR = map3dData.gold.color as RgbColor
const SHRINE_BASE_HEIGHT = map3dData.profiles['shrine-to-thils']?.height ?? 0.3
const POOL_SURFACE_HEIGHT = (map3dData.profiles['pool-of-raw-stride-energy']?.height ?? -0.18) + 0.02

// Above the tallest floor-top jitter so flat floor lines are never half hidden under a column.
const FLOOR_RING_LIFT = map3dData.heights.floorJitter + 0.02
const MAX_GOLD_GLOW = 0.59
const SHRINE_SPIRAL_GLOW = 0.22
const DEFAULT_RING_SEGMENTS = 32
const SQUARE_HALF_LIMIT = 0.495
const RUBBLE_LIMIT = 0.42
const ARCH_PIER_OFFSET = 0.36
const ARCH_PASSAGE_CLEARANCE = 0.21

const PROP_MATERIALS = map3dData.propMaterials as unknown as {
  wax: RgbColor
  brass: RgbColor
  chalk: RgbColor
  chalkGlow: number
  cable: RgbColor
  rune: RgbColor
  glass: RgbColor
  strideCore: RgbColor
  strideEdge: RgbColor
  grass: RgbColor
  vine: RgbColor
  stone: RgbColor
}
const WAX_COLOR = PROP_MATERIALS.wax
const BRASS_COLOR = PROP_MATERIALS.brass
const CHALK_COLOR = PROP_MATERIALS.chalk
const CHALK_GLOW = PROP_MATERIALS.chalkGlow
const CABLE_COLOR = PROP_MATERIALS.cable
const RUNE_COLOR = PROP_MATERIALS.rune
const GLASS_COLOR = PROP_MATERIALS.glass
const STRIDE_CORE_COLOR = PROP_MATERIALS.strideCore
const STRIDE_EDGE_COLOR = PROP_MATERIALS.strideEdge
const GRASS_COLOR = PROP_MATERIALS.grass
const VINE_COLOR = PROP_MATERIALS.vine
const OPENING_COLOR = map3dData.falseWall.openingColor as RgbColor

function pieceSeed(roomSeed: number, id: string, x: number, y: number): number {
  let h = (roomSeed ^ 0x811c9dc5) >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= Math.imul(x + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h ^= Math.imul(y + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d)
  return (h ^ (h >>> 16)) >>> 0
}

function randRange(rnd: () => number, [min, max]: Range): number {
  return min + rnd() * (max - min)
}

function randInt(rnd: () => number, [min, max]: Range): number {
  return min + Math.floor(rnd() * (max - min + 1))
}

function layoutBrokenColumnField(
  cfg: BrokenColumnFieldConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const drumCount = randInt(rnd, cfg.drums)
  const baseSector = rnd() * Math.PI * 2

  for (let i = 0; i < drumCount; i++) {
    const r = randRange(rnd, cfg.drumRadius)
    const len = randRange(rnd, cfg.drumLength)
    const d = r * 2
    const yaw = rnd() * Math.PI * 2
    const cosY = Math.abs(Math.cos(yaw))
    const sinY = Math.abs(Math.sin(yaw))
    const halfX = 0.5 * (len * cosY + d * sinY)
    const halfZ = 0.5 * (len * sinY + d * cosY)
    const maxDimHalf = Math.max(len, d) * 0.5
    const limX = Math.max(0, RUBBLE_LIMIT - Math.max(halfX, maxDimHalf))
    const limZ = Math.max(0, RUBBLE_LIMIT - Math.max(halfZ, maxDimHalf))

    const sectorAngle = baseSector + (i / drumCount) * Math.PI * 2 + (rnd() - 0.5) * 0.7
    const radial = 0.35 + rnd() * 0.65
    const ox = Math.cos(sectorAngle) * radial * limX
    const oz = Math.sin(sectorAngle) * radial * limZ

    out.push({
      id: 'broken-column-field',
      part: 'drum',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + r, cz + oz],
      size: [d, len, d],
      rotation: [0, yaw, Math.PI * 0.5],
      material: 'basalt',
      square,
    })
  }

  const chipCount = randInt(rnd, cfg.chips)
  for (let i = 0; i < chipCount; i++) {
    const sx = randRange(rnd, cfg.chipSize)
    const sz = randRange(rnd, cfg.chipSize)
    const sy = randRange(rnd, cfg.chipSize) * (0.55 + rnd() * 0.45)
    const yaw = rnd() * Math.PI * 2
    const halfH = 0.5 * Math.hypot(sx, sz)
    const lim = Math.max(0, RUBBLE_LIMIT - halfH)
    const ox = (rnd() * 2 - 1) * lim
    const oz = (rnd() * 2 - 1) * lim

    out.push({
      id: 'broken-column-field',
      part: 'chip',
      shape: 'box',
      centre: [cx + ox, floorY + sy * 0.5, cz + oz],
      size: [sx, sy, sz],
      rotation: [0, yaw, 0],
      material: 'basalt',
      square,
    })
  }
}

function layoutCollapsedArchway(
  cfg: CollapsedArchwayConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  alongX: boolean,
  rnd: () => number,
  out: PropSpec[],
): void {
  // Across the route is X when entrySide is north/south, else Z.
  const ax = alongX ? 1 : 0
  const az = alongX ? 0 : 1
  const rx = alongX ? 0 : 1
  const rz = alongX ? 1 : 0

  const pierR = cfg.pierRadius
  const pierAcross = Math.min(ARCH_PIER_OFFSET, SQUARE_HALF_LIMIT - pierR)

  for (const side of [-1, 1] as const) {
    const pierH = randRange(rnd, cfg.pierHeight)
    const alongOff = (rnd() - 0.5) * 0.06
    const ox = ax * (side * pierAcross) + rx * alongOff
    const oz = az * (side * pierAcross) + rz * alongOff

    out.push({
      id: 'collapsed-archway',
      part: 'pier',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + pierH * 0.5, cz + oz],
      size: [pierR * 2, pierH, pierR * 2],
      rotation: [(rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12],
      material: 'basalt',
      square,
    })
  }

  const stoneCount = randInt(rnd, cfg.fallenStones)
  for (let i = 0; i < stoneCount; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const sx = randRange(rnd, cfg.stoneSize)
    const sz = randRange(rnd, cfg.stoneSize)
    const sy = randRange(rnd, cfg.stoneSize) * (0.55 + rnd() * 0.45)
    const yaw = rnd() * Math.PI * 2
    const halfBox = 0.5 * Math.hypot(sx, sz)

    const minAcross = ARCH_PASSAGE_CLEARANCE
    const maxAcross = Math.max(minAcross, SQUARE_HALF_LIMIT - halfBox)
    const acrossDist = minAcross + rnd() * (maxAcross - minAcross)
    const alongLim = Math.max(0.05, 0.46 - halfBox)
    const alongOff = (rnd() * 2 - 1) * alongLim

    const ox = ax * (side * acrossDist) + rx * alongOff
    const oz = az * (side * acrossDist) + rz * alongOff

    out.push({
      id: 'collapsed-archway',
      part: 'fallen-stone',
      shape: 'box',
      centre: [cx + ox, floorY + sy * 0.5, cz + oz],
      size: [sx, sy, sz],
      rotation: [(rnd() - 0.5) * 0.14, yaw, (rnd() - 0.5) * 0.14],
      material: 'basalt',
      square,
    })
  }
}

function layoutRotatingColumnRing(
  cfg: RotatingColumnRingConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const baseAngle = rnd() * Math.PI * 2
  const ringR = Math.min(cfg.ringRadius, SQUARE_HALF_LIMIT - cfg.columnRadius)

  for (let i = 0; i < cfg.count; i++) {
    const angle = baseAngle + (i / cfg.count) * Math.PI * 2
    const ox = Math.cos(angle) * ringR
    const oz = Math.sin(angle) * ringR
    const h = randRange(rnd, cfg.height)

    out.push({
      id: 'rotating-column-ring',
      part: 'column',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + h * 0.5, cz + oz],
      size: [cfg.columnRadius * 2, h, cfg.columnRadius * 2],
      rotation: [0, angle, 0],
      material: 'basalt',
      square,
    })
  }

  const outerR = Math.min(SQUARE_HALF_LIMIT, cfg.ringRadius + cfg.grooveWidth * 0.5)
  const innerR = Math.max(0.005, cfg.ringRadius - cfg.grooveWidth * 0.5)
  out.push({
    id: 'rotating-column-ring',
    part: 'groove',
    shape: 'ring',
    centre: [cx, floorY + FLOOR_RING_LIFT, cz],
    size: [outerR * 2, 0, outerR * 2],
    rotation: [0, 0, 0],
    material: 'gold',
    square,
    innerRadius: innerR,
    glow: cfg.grooveGlow,
  })
}

function layoutEchoingChamber(
  cfg: EchoingChamberConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  out: PropSpec[],
): void {
  for (let i = 0; i < cfg.rings; i++) {
    const t = cfg.rings > 1 ? i / (cfg.rings - 1) : 0.5
    const r = cfg.innerRadius + t * (cfg.outerRadius - cfg.innerRadius)
    const outerR = Math.min(SQUARE_HALF_LIMIT, r + cfg.lineWidth * 0.5)
    const innerR = Math.max(0.005, outerR - cfg.lineWidth)

    out.push({
      id: 'echoing-chamber',
      part: 'ring',
      shape: 'ring',
      centre: [cx, floorY + FLOOR_RING_LIFT, cz],
      size: [outerR * 2, 0, outerR * 2],
      rotation: [0, 0, 0],
      material: 'gold',
      square,
      innerRadius: innerR,
      glow: cfg.glow,
    })
  }
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

function layoutShrineToThils(
  cfg: ShrineToThilsConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const octYaw = Math.PI / 8
  const shrineBaseY = floorY + SHRINE_BASE_HEIGHT
  const baseTopY = shrineBaseY + cfg.baseHeight
  const topTopY = baseTopY + cfg.topHeight

  out.push({
    id: 'shrine-to-thils',
    part: 'base-tier',
    shape: 'octPrism',
    centre: [cx, shrineBaseY + cfg.baseHeight * 0.5, cz],
    size: [cfg.baseRadius * 2, cfg.baseHeight, cfg.baseRadius * 2],
    rotation: [0, octYaw, 0],
    material: 'basalt',
    square,
  })

  out.push({
    id: 'shrine-to-thils',
    part: 'top-tier',
    shape: 'octPrism',
    centre: [cx, baseTopY + cfg.topHeight * 0.5, cz],
    size: [cfg.topRadius * 2, cfg.topHeight, cfg.topRadius * 2],
    rotation: [0, octYaw, 0],
    material: 'basalt',
    square,
  })

  // Carved gold spiral inlaid on the top face (low glow, non-blooming).
  const spiralTubeR = 0.0045
  const spiralTurns = 2.5
  const spiralSteps = 44
  const rStart = 0.02
  const rEnd = cfg.topRadius * 0.72
  const spiralY = topTopY + spiralTubeR * 0.6
  const spiralBaseAngle = rnd() * Math.PI * 2
  const spiralPoints: [number, number, number][] = []
  for (let i = 0; i <= spiralSteps; i++) {
    const t = i / spiralSteps
    const a = spiralBaseAngle + t * spiralTurns * Math.PI * 2
    const r = lerp(rStart, rEnd, t)
    spiralPoints.push([cx + Math.cos(a) * r, spiralY, cz + Math.sin(a) * r])
  }
  out.push({
    id: 'shrine-to-thils',
    part: 'spiral',
    shape: 'tube',
    centre: [cx, spiralY, cz],
    size: [rEnd * 2 + spiralTubeR * 2, spiralTubeR * 2, rEnd * 2 + spiralTubeR * 2],
    rotation: [0, 0, 0],
    material: 'gold',
    square,
    points: spiralPoints,
    tubeRadius: spiralTubeR,
    glow: SHRINE_SPIRAL_GLOW,
  })

  // Candles stand on the base tier ledge at the corners around the top tier.
  const apothemFactor = Math.cos(octYaw)
  const candlePlaceR = (cfg.topRadius + cfg.baseRadius) * 0.5 * apothemFactor
  const flameH = 0.028
  const flameR = cfg.candleRadius * 0.55
  const dripH = 0.006
  const dripOuterR = cfg.candleRadius * 1.32
  const dripInnerR = cfg.candleRadius * 0.85
  let maxFlameTop = topTopY

  for (let i = 0; i < cfg.candles; i++) {
    const angle = Math.PI * 0.25 + (i / Math.max(1, cfg.candles)) * Math.PI * 2 + (rnd() - 0.5) * 0.1
    const ox = Math.cos(angle) * candlePlaceR
    const oz = Math.sin(angle) * candlePlaceR
    const ch = randRange(rnd, cfg.candleHeight)
    const candleTopY = baseTopY + ch

    out.push({
      id: 'shrine-to-thils',
      part: 'drip',
      shape: 'ring',
      centre: [cx + ox, baseTopY + dripH * 0.5, cz + oz],
      size: [dripOuterR * 2, dripH, dripOuterR * 2],
      rotation: [0, 0, 0],
      material: 'wax',
      square,
      innerRadius: dripInnerR,
      segments: 12,
    })

    out.push({
      id: 'shrine-to-thils',
      part: 'candle',
      shape: 'cylinder',
      centre: [cx + ox, baseTopY + ch * 0.5, cz + oz],
      size: [cfg.candleRadius * 2, ch, cfg.candleRadius * 2],
      rotation: [0, 0, 0],
      material: 'wax',
      square,
    })

    const flameTop = candleTopY + flameH
    maxFlameTop = Math.max(maxFlameTop, flameTop)
    out.push({
      id: 'shrine-to-thils',
      part: 'flame',
      shape: 'cone',
      centre: [cx + ox, candleTopY + flameH * 0.5, cz + oz],
      size: [flameR * 2, flameH, flameR * 2],
      rotation: [0, 0, 0],
      material: 'flame',
      square,
      color: cfg.flameColor,
      glow: cfg.flameGlow,
    })
  }

  // Pressed flowers scattered in a ring around the base tier.
  const flowerPalette = cfg.flowerColors.length > 0 ? cfg.flowerColors : [[0.72, 0.16, 0.14] as RgbColor]
  for (let i = 0; i < cfg.flowers; i++) {
    const angle = (i / Math.max(1, cfg.flowers)) * Math.PI * 2 + (rnd() - 0.5) * 0.35
    const fr = 0.02 + rnd() * 0.012
    const distR = cfg.baseRadius + 0.018 + rnd() * 0.032
    out.push({
      id: 'shrine-to-thils',
      part: 'flower',
      shape: 'disc',
      centre: [cx + Math.cos(angle) * distR, shrineBaseY + 0.004, cz + Math.sin(angle) * distR],
      size: [fr * 2, 0, fr * 2],
      rotation: [0, rnd() * Math.PI * 2, 0],
      material: 'flower',
      square,
      segments: 6,
      color: flowerPalette[i % flowerPalette.length],
    })
  }

  // Small brass placard leaning against one flat face of the base tier.
  const placardW = 0.11
  const placardH = 0.08
  const placardT = 0.012
  const tilt = 0.28
  const halfV = 0.5 * (placardH * Math.cos(tilt) + placardT * Math.sin(tilt))
  const halfDepth = 0.5 * (placardT * Math.cos(tilt) + placardH * Math.sin(tilt))
  const distOut = cfg.baseRadius * apothemFactor + halfDepth
  const faceIdx = Math.floor(rnd() * 4)
  const placardSpec: { ox: number; oz: number; size: [number, number, number]; rot: [number, number, number] } =
    faceIdx === 0
      ? { ox: 0, oz: distOut, size: [placardW, placardH, placardT], rot: [-tilt, 0, 0] }
      : faceIdx === 1
        ? { ox: 0, oz: -distOut, size: [placardW, placardH, placardT], rot: [tilt, 0, 0] }
        : faceIdx === 2
          ? { ox: distOut, oz: 0, size: [placardT, placardH, placardW], rot: [0, 0, tilt] }
          : { ox: -distOut, oz: 0, size: [placardT, placardH, placardW], rot: [0, 0, -tilt] }

  out.push({
    id: 'shrine-to-thils',
    part: 'placard',
    shape: 'box',
    centre: [cx + placardSpec.ox, shrineBaseY + halfV, cz + placardSpec.oz],
    size: placardSpec.size,
    rotation: placardSpec.rot,
    material: 'brass',
    square,
  })

  // Chalk arrow marks on the floor nearby inside the same square.
  const corners: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ]
  const startCorner = Math.floor(rnd() * corners.length)
  const shaftLen = 0.09
  const headLen = 0.04
  const lineW = 0.012
  const lineH = 0.002
  const chalkY = floorY + FLOOR_RING_LIFT

  for (let i = 0; i < cfg.chalkMarks; i++) {
    const [sx, sz] = corners[(startCorner + i) % corners.length]
    const ax = sx * (0.31 + rnd() * 0.04)
    const az = sz * (0.31 + rnd() * 0.04)
    const dirAngle = Math.atan2(-az, -ax) + (rnd() - 0.5) * 0.3
    const fx = Math.cos(dirAngle)
    const fz = Math.sin(dirAngle)

    out.push({
      id: 'shrine-to-thils',
      part: 'chalk-shaft',
      shape: 'box',
      centre: [cx + ax, chalkY, cz + az],
      size: [shaftLen, lineH, lineW],
      rotation: [0, -dirAngle, 0],
      material: 'chalk',
      square,
    })

    const tipX = ax + fx * shaftLen * 0.5
    const tipZ = az + fz * shaftLen * 0.5
    for (const side of [-1, 1] as const) {
      const headAngle = dirAngle + Math.PI + side * 0.65
      out.push({
        id: 'shrine-to-thils',
        part: 'chalk-head',
        shape: 'box',
        centre: [
          cx + tipX + Math.cos(headAngle) * headLen * 0.5,
          chalkY,
          cz + tipZ + Math.sin(headAngle) * headLen * 0.5,
        ],
        size: [headLen, lineH, lineW],
        rotation: [0, -headAngle, 0],
        material: 'chalk',
        square,
      })
    }
  }

  // One warm PointLight just above the candles (still < 0.6 above sq.h).
  const lightY = Math.min(floorY + 0.59, maxFlameTop + 0.02)
  out.push({
    id: 'shrine-to-thils',
    part: 'light',
    shape: 'light',
    centre: [cx, lightY, cz],
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'flame',
    square,
    color: cfg.flameColor,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
  })
}

function layoutStriderRemains(
  cfg: StriderRemainsConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const clusterYaw = rnd() * Math.PI * 2
  const cosC = Math.cos(clusterYaw)
  const sinC = Math.sin(clusterYaw)
  const place = (lx: number, lz: number): [number, number] => [lx * cosC - lz * sinC, lx * sinC + lz * cosC]

  // Backpack (canvas body + flap + 2 brass buckles).
  const [pw, ph, pd] = cfg.packSize
  const packYaw = clusterYaw + (rnd() - 0.5) * 0.35
  const [px, pz] = place(0.04, -0.05)
  out.push({
    id: 'strider-remains',
    part: 'backpack',
    shape: 'box',
    centre: [cx + px, floorY + ph * 0.5, cz + pz],
    size: [pw, ph, pd],
    rotation: [0, packYaw, 0],
    material: 'canvas',
    square,
    color: cfg.canvasColor,
  })

  const flapW = pw * 0.86
  const flapH = ph * 0.28
  const flapD = pd * 0.62
  const flapFwd = pd * 0.12
  const fdx = Math.sin(packYaw) * flapFwd
  const fdz = Math.cos(packYaw) * flapFwd
  out.push({
    id: 'strider-remains',
    part: 'backpack-flap',
    shape: 'box',
    centre: [cx + px + fdx, floorY + ph + flapH * 0.35, cz + pz + fdz],
    size: [flapW, flapH, flapD],
    rotation: [0, packYaw, 0],
    material: 'canvas',
    square,
    color: cfg.canvasColor,
  })

  const buckleZ = pd * 0.42
  for (const side of [-1, 1] as const) {
    const bxOff = side * pw * 0.24
    const rx = bxOff * Math.cos(packYaw) + buckleZ * Math.sin(packYaw)
    const rz = -bxOff * Math.sin(packYaw) + buckleZ * Math.cos(packYaw)
    out.push({
      id: 'strider-remains',
      part: 'buckle',
      shape: 'box',
      centre: [cx + px + rx, floorY + ph * 0.92, cz + pz + rz],
      size: [0.024, 0.016, 0.02],
      rotation: [0, packYaw, 0],
      material: 'brass',
      square,
    })
  }

  // Coiled rope (two stacked flat torus rings).
  const [rx, rz] = place(-0.16, -0.1)
  const ropeTubeR = 0.014
  const majorR = Math.max(0.02, cfg.ropeRadius - ropeTubeR)
  const ropeColor: RgbColor = [cfg.canvasColor[0] * 0.86, cfg.canvasColor[1] * 0.82, cfg.canvasColor[2] * 0.72]
  out.push({
    id: 'strider-remains',
    part: 'rope',
    shape: 'torus',
    centre: [cx + rx, floorY + ropeTubeR, cz + rz],
    size: [(majorR + ropeTubeR) * 2, ropeTubeR * 2, (majorR + ropeTubeR) * 2],
    rotation: [0, 0, 0],
    material: 'canvas',
    square,
    torusTubeRadius: ropeTubeR,
    color: ropeColor,
  })
  const topMajorR = majorR * 0.84
  out.push({
    id: 'strider-remains',
    part: 'rope-coil',
    shape: 'torus',
    centre: [cx + rx, floorY + ropeTubeR * 2.6, cz + rz],
    size: [(topMajorR + ropeTubeR) * 2, ropeTubeR * 2, (topMajorR + ropeTubeR) * 2],
    rotation: [0, 0, 0],
    material: 'canvas',
    square,
    torusTubeRadius: ropeTubeR,
    color: ropeColor,
  })

  // Brass lantern lying on its side (cylinder + cap box).
  const [lx, lz] = place(-0.13, 0.14)
  const lanternYaw = clusterYaw + (rnd() - 0.5) * 1.1
  const cylD = cfg.lanternSize * 0.82
  const cylL = cfg.lanternSize
  out.push({
    id: 'strider-remains',
    part: 'lantern',
    shape: 'cylinder',
    centre: [cx + lx, floorY + cylD * 0.5, cz + lz],
    size: [cylD, cylL, cylD],
    rotation: [0, lanternYaw, Math.PI * 0.5],
    material: 'brass',
    square,
  })

  const capL = cfg.lanternSize * 0.26
  const capD = cylD * 0.72
  const axisX = -Math.cos(lanternYaw)
  const axisZ = Math.sin(lanternYaw)
  out.push({
    id: 'strider-remains',
    part: 'lantern-cap',
    shape: 'box',
    centre: [cx + lx + axisX * (cylL * 0.5 + capL * 0.35), floorY + cylD * 0.5, cz + lz + axisZ * (cylL * 0.5 + capL * 0.35)],
    size: [capL, capD, capD],
    rotation: [0, lanternYaw, 0],
    material: 'brass',
    square,
  })

  // One boot (two boxes in darkened leather).
  const [bx, bz] = place(0.14, 0.13)
  const bootYaw = clusterYaw + (rnd() - 0.5) * 0.9
  const [bl, bh, bw] = cfg.bootSize
  const leatherColor: RgbColor = [cfg.canvasColor[0] * 0.38, cfg.canvasColor[1] * 0.32, cfg.canvasColor[2] * 0.26]
  const soleH = bh * 0.45
  const cuffH = bh * 0.55
  const cuffL = bl * 0.48
  out.push({
    id: 'strider-remains',
    part: 'boot-foot',
    shape: 'box',
    centre: [cx + bx, floorY + soleH * 0.5, cz + bz],
    size: [bl, soleH, bw],
    rotation: [0, bootYaw, 0],
    material: 'canvas',
    square,
    color: leatherColor,
  })
  out.push({
    id: 'strider-remains',
    part: 'boot-cuff',
    shape: 'box',
    centre: [cx + bx - Math.cos(bootYaw) * bl * 0.24, floorY + soleH + cuffH * 0.5, cz + bz + Math.sin(bootYaw) * bl * 0.24],
    size: [cuffL, cuffH, bw * 0.92],
    rotation: [0, bootYaw, 0],
    material: 'canvas',
    square,
    color: leatherColor,
  })
}

function layoutHangingCables(
  cfg: HangingCablesConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const coneH = 0.035
  const coneR = cfg.radius * 1.45
  const ferruleR = cfg.radius * 1.22
  const maxHorizR = Math.max(cfg.radius, coneR, ferruleR)
  const maxOff = Math.max(0, SQUARE_HALF_LIMIT - maxHorizR - 0.02)
  const baseAngle = rnd() * Math.PI * 2

  for (let i = 0; i < cfg.count; i++) {
    const angle = baseAngle + (i / Math.max(1, cfg.count)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
    const topDist = cfg.spread * (0.2 + rnd() * 0.3)
    const botDist = cfg.spread * (0.55 + rnd() * 0.45)
    const topOx = clamp(Math.cos(angle) * topDist, -maxOff, maxOff)
    const topOz = clamp(Math.sin(angle) * topDist, -maxOff, maxOff)
    const botOx = clamp(Math.cos(angle) * botDist, -maxOff, maxOff)
    const botOz = clamp(Math.sin(angle) * botDist, -maxOff, maxOff)

    const sagAngle = angle + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.9)
    const sagMag = cfg.sag * (0.5 + rnd() * 0.5)
    const sagX = Math.cos(sagAngle) * sagMag
    const sagZ = Math.sin(sagAngle) * sagMag

    const clearance = randRange(rnd, cfg.bottomClearance)
    const tipY = floorY + clearance
    const coneCentreY = tipY + coneH * 0.5
    const ferruleBottomY = tipY + coneH * 0.7
    const ferruleCentreY = ferruleBottomY + cfg.ferruleLength * 0.5
    const tubeBottomY = ferruleCentreY
    const topY = floorY + cfg.top

    const pt = (t: number, sagScale: number): [number, number, number] => [
      cx + clamp(lerp(topOx, botOx, t) + sagX * sagScale, -maxOff, maxOff),
      lerp(topY, tubeBottomY, t),
      cz + clamp(lerp(topOz, botOz, t) + sagZ * sagScale, -maxOff, maxOff),
    ]
    const points: [number, number, number][] = [
      [cx + topOx, topY, cz + topOz],
      pt(0.3, 0.6),
      pt(0.65, 1.0),
      pt(0.88, 0.3),
      [cx + botOx, tubeBottomY, cz + botOz],
    ]

    out.push({
      id: 'hanging-cables',
      part: 'cable',
      shape: 'tube',
      centre: [cx + botOx, (topY + tubeBottomY) * 0.5, cz + botOz],
      size: [cfg.radius * 2, topY - tubeBottomY, cfg.radius * 2],
      rotation: [0, 0, 0],
      material: 'cable',
      square,
      points,
      tubeRadius: cfg.radius,
    })

    out.push({
      id: 'hanging-cables',
      part: 'ferrule',
      shape: 'cylinder',
      centre: [cx + botOx, ferruleCentreY, cz + botOz],
      size: [ferruleR * 2, cfg.ferruleLength, ferruleR * 2],
      rotation: [0, 0, 0],
      material: 'brass',
      square,
    })

    out.push({
      id: 'hanging-cables',
      part: 'fray',
      shape: 'cone',
      centre: [cx + botOx, coneCentreY, cz + botOz],
      size: [coneR * 2, coneH, coneR * 2],
      rotation: [0, 0, 0],
      material: 'cable',
      square,
    })
  }
}

function layoutTransitRunePair(
  cfg: TransitRunePairConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const ringY = floorY + FLOOR_RING_LIFT
  const outerRingOuter = Math.min(SQUARE_HALF_LIMIT, cfg.outerRadius + cfg.lineWidth * 0.5)
  const outerRingInner = Math.max(0.005, outerRingOuter - cfg.lineWidth)
  const innerRingOuter = Math.min(outerRingInner - 0.005, cfg.innerRadius + cfg.lineWidth * 0.5)
  const innerRingInner = Math.max(0.005, innerRingOuter - cfg.lineWidth)

  for (const [outerR, innerR] of [
    [outerRingOuter, outerRingInner],
    [innerRingOuter, innerRingInner],
  ] as const) {
    out.push({
      id: 'transit-rune-pair',
      part: 'ring',
      shape: 'ring',
      centre: [cx, ringY, cz],
      size: [outerR * 2, 0, outerR * 2],
      rotation: [0, 0, 0],
      material: 'rune',
      square,
      innerRadius: innerR,
      glow: cfg.glow,
    })
  }

  const midR = (innerRingOuter + outerRingInner) * 0.5
  const glyphLen = Math.min(cfg.glyphSize, Math.max(0.01, outerRingInner - innerRingOuter - 0.008))
  const glyphW = Math.max(0.006, cfg.lineWidth * 0.6)
  const glyphH = 0.002

  for (let i = 0; i < cfg.glyphs; i++) {
    const angle = (i / Math.max(1, cfg.glyphs)) * Math.PI * 2
    const ox = Math.cos(angle) * midR
    const oz = Math.sin(angle) * midR
    const yaw = angle + (rnd() - 0.5) * 1.6

    out.push({
      id: 'transit-rune-pair',
      part: 'glyph',
      shape: 'box',
      centre: [cx + ox, ringY, cz + oz],
      size: [glyphLen, glyphH, glyphW],
      rotation: [0, yaw, 0],
      material: 'rune',
      square,
      glow: cfg.glow,
    })
  }
}

function layoutGateGlassShards(
  cfg: GateGlassShardsConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const count = randInt(rnd, cfg.count)
  const baseAngle = rnd() * Math.PI * 2

  for (let i = 0; i < count; i++) {
    const angle = baseAngle + (i / Math.max(1, count)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
    const sides = 4 + Math.floor(rnd() * 3)
    const r = randRange(rnd, cfg.radius)
    const tilt = randRange(rnd, cfg.tilt)
    const rawH = randRange(rnd, cfg.height)
    const cosT = Math.cos(tilt)
    const sinT = Math.sin(tilt)
    const maxH = (0.34 + r * sinT) / Math.max(0.1, cosT)
    const h = Math.min(rawH, maxH)

    const horizHalf = h * 0.5 * sinT + r * cosT
    const maxDist = Math.max(0, SQUARE_HALF_LIMIT - horizHalf)
    const dist = Math.min(maxDist, cfg.spread * (0.22 + rnd() * 0.78))
    const ox = Math.cos(angle) * dist
    const oz = Math.sin(angle) * dist
    const centreY = floorY + h * 0.5 * cosT - r * sinT

    out.push({
      id: 'gate-glass-shards',
      part: 'shard',
      shape: 'cone',
      centre: [cx + ox, centreY, cz + oz],
      size: [r * 2, h, r * 2],
      rotation: [0, -angle, -tilt],
      material: 'glass',
      square,
      segments: sides,
    })
  }
}

function layoutPoolOfRawStrideEnergy(
  cfg: PoolOfRawStrideEnergyConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const poolR = Math.min(SQUARE_HALF_LIMIT, cfg.radius)
  const surfaceY = floorY + POOL_SURFACE_HEIGHT

  out.push({
    id: 'pool-of-raw-stride-energy',
    part: 'surface',
    shape: 'disc',
    centre: [cx, surfaceY, cz],
    size: [poolR * 2, 0, poolR * 2],
    rotation: [0, 0, 0],
    material: 'stride',
    square,
    segments: 40,
    glow: cfg.glow,
  })

  const tubeR = 0.004
  const maxCrackleR = Math.max(0.05, poolR * 0.86 - tubeR)
  const baseAngle = rnd() * Math.PI * 2
  for (let i = 0; i < cfg.crackles; i++) {
    const a0 = baseAngle + (i / Math.max(1, cfg.crackles)) * Math.PI * 2 + (rnd() - 0.5) * 0.4
    const pts: [number, number, number][] = []
    const segs = 5
    const rStart = poolR * (0.08 + rnd() * 0.14)
    const rEnd = poolR * (0.72 + rnd() * 0.14)
    let curA = a0
    for (let k = 0; k < segs; k++) {
      const t = k / (segs - 1)
      const rad = Math.min(maxCrackleR, lerp(rStart, rEnd, t))
      if (k > 0) curA += (k % 2 === 0 ? 1 : -1) * (0.18 + rnd() * 0.26)
      pts.push([cx + Math.cos(curA) * rad, surfaceY + 0.004, cz + Math.sin(curA) * rad])
    }
    out.push({
      id: 'pool-of-raw-stride-energy',
      part: 'crackle',
      shape: 'tube',
      centre: [cx, surfaceY + 0.004, cz],
      size: [poolR * 2, tubeR * 2, poolR * 2],
      rotation: [0, 0, 0],
      material: 'strideCrackle',
      square,
      points: pts,
      tubeRadius: tubeR,
      glow: cfg.glow,
      color: STRIDE_CORE_COLOR,
    })
  }

  out.push({
    id: 'pool-of-raw-stride-energy',
    part: 'light',
    shape: 'light',
    centre: [cx, surfaceY + 0.25, cz],
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'stride',
    square,
    color: STRIDE_EDGE_COLOR,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
  })
}

function layoutInvertedOvergrowth(
  cfg: InvertedOvergrowthConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const topY = floorY + cfg.top
  const minY = floorY + cfg.lowest
  const maxSpan = Math.max(0.05, cfg.top - cfg.lowest)
  const bladeMaxTilt = 0.12

  for (let i = 0; i < cfg.blades; i++) {
    const bladeR = 0.012 + rnd() * 0.01
    const len = Math.min(randRange(rnd, cfg.bladeLength), maxSpan)
    const tiltX = (rnd() * 2 - 1) * bladeMaxTilt
    const tiltZ = (rnd() * 2 - 1) * bladeMaxTilt
    const yaw = rnd() * Math.PI * 2
    const bladeHoriz = bladeR + len * 0.5 * Math.sin(bladeMaxTilt * Math.SQRT2)
    const bladeLim = Math.max(0, SQUARE_HALF_LIMIT - bladeHoriz)
    const ox = (rnd() * 2 - 1) * bladeLim
    const oz = (rnd() * 2 - 1) * bladeLim
    const centreY = Math.max(minY + len * 0.5, topY - len * 0.5)

    out.push({
      id: 'inverted-overgrowth',
      part: 'blade',
      shape: 'cone',
      centre: [cx + ox, centreY, cz + oz],
      size: [bladeR * 2, len, bladeR * 2],
      rotation: [Math.PI + tiltX, yaw, tiltZ],
      material: 'grass',
      square,
      segments: 4,
    })
  }

  const vineR = 0.01
  const maxVineSpan = Math.max(0.05, cfg.top - cfg.lowest - vineR)
  const vineLim = Math.max(0, SQUARE_HALF_LIMIT - vineR - 0.04)
  const baseVineAngle = rnd() * Math.PI * 2

  for (let i = 0; i < cfg.vines; i++) {
    const angle = baseVineAngle + (i / Math.max(1, cfg.vines)) * Math.PI * 2 + (rnd() - 0.5) * 0.5
    const dist = 0.08 + rnd() * Math.max(0.04, vineLim - 0.08)
    const ox = clamp(Math.cos(angle) * dist, -vineLim, vineLim)
    const oz = clamp(Math.sin(angle) * dist, -vineLim, vineLim)
    const vineLen = Math.min(randRange(rnd, cfg.vineLength), maxVineSpan)
    const botY = topY - vineLen
    const phase = rnd() * Math.PI * 2
    const sway = 0.03 + rnd() * 0.045

    const pts: [number, number, number][] = []
    for (let k = 0; k <= 4; k++) {
      const t = k / 4
      const swayScale = Math.sin(t * Math.PI)
      const px = cx + clamp(ox + Math.sin(t * Math.PI * 2 + phase) * sway * swayScale, -vineLim, vineLim)
      const pz = cz + clamp(oz + Math.cos(t * Math.PI * 1.5 + phase) * sway * swayScale, -vineLim, vineLim)
      pts.push([px, lerp(topY, botY, t), pz])
    }

    out.push({
      id: 'inverted-overgrowth',
      part: 'vine',
      shape: 'tube',
      centre: [cx + ox, (topY + botY) * 0.5, cz + oz],
      size: [vineR * 2, vineLen, vineR * 2],
      rotation: [0, 0, 0],
      material: 'vine',
      square,
      points: pts,
      tubeRadius: vineR,
    })

    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    for (let j = 0; j < cfg.leavesPerVine; j++) {
      const t = (j + 0.8) / (cfg.leavesPerVine + 0.6)
      const stemPt = curve.getPoint(t)
      const leafLen = 0.06 + rnd() * 0.025
      const leafWid = 0.032 + rnd() * 0.015
      const leafThick = 0.004
      const leafYaw = angle + j * 2.1 + (rnd() - 0.5) * 0.6
      const leafRoll = (rnd() * 2 - 1) * 0.45
      const leafPitch = (rnd() * 2 - 1) * 0.35
      const leafMaxR = 0.5 * Math.hypot(leafLen, leafWid) + 0.005
      const leafLim = Math.max(0, SQUARE_HALF_LIMIT - leafMaxR)
      const lx = clamp(stemPt.x - cx + Math.cos(leafYaw) * (vineR + leafLen * 0.32), -leafLim, leafLim)
      const lz = clamp(stemPt.z - cz + Math.sin(leafYaw) * (vineR + leafLen * 0.32), -leafLim, leafLim)
      const ly = Math.max(minY + leafMaxR, stemPt.y)

      out.push({
        id: 'inverted-overgrowth',
        part: 'leaf',
        shape: 'box',
        centre: [cx + lx, ly, cz + lz],
        size: [leafLen, leafThick, leafWid],
        rotation: [leafPitch, leafYaw, leafRoll],
        material: 'vine',
        square,
      })
    }
  }
}

export function propLayout(plan: Plan, look: Pick<RoomLook, 'structure'>, seed: number): PropSpec[] {
  const half = plan.n / 2
  const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
  const out: PropSpec[] = []

  for (const piece of look.structure) {
    if (piece.kind !== 'terrain') continue
    if (piece.id === '_note' || !Object.hasOwn(PROPS, piece.id)) continue
    if (piece.x < 0 || piece.y < 0 || piece.x >= plan.n || piece.y >= plan.n) continue

    const sq = plan.sq[piece.y * plan.n + piece.x]
    if (!sq) continue

    const cx = piece.x - half + 0.5
    const cz = piece.y - half + 0.5
    const floorY = sq.h
    const square: [number, number] = [piece.x, piece.y]
    const rnd = seeded(pieceSeed(seed, piece.id, piece.x, piece.y))

    switch (piece.id) {
      case 'broken-column-field':
        if (PROPS['broken-column-field']) {
          layoutBrokenColumnField(PROPS['broken-column-field'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'collapsed-archway':
        if (PROPS['collapsed-archway']) {
          layoutCollapsedArchway(PROPS['collapsed-archway'], cx, cz, floorY, square, alongX, rnd, out)
        }
        break
      case 'rotating-column-ring':
        if (PROPS['rotating-column-ring']) {
          layoutRotatingColumnRing(PROPS['rotating-column-ring'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'echoing-chamber':
        if (PROPS['echoing-chamber']) {
          layoutEchoingChamber(PROPS['echoing-chamber'], cx, cz, floorY, square, out)
        }
        break
      case 'shrine-to-thils':
        if (PROPS['shrine-to-thils']) {
          layoutShrineToThils(PROPS['shrine-to-thils'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'strider-remains':
        if (PROPS['strider-remains']) {
          layoutStriderRemains(PROPS['strider-remains'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'hanging-cables':
        if (PROPS['hanging-cables']) {
          layoutHangingCables(PROPS['hanging-cables'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'transit-rune-pair':
        if (PROPS['transit-rune-pair']) {
          const pairRnd = seeded(pieceSeed(seed, piece.id, 0, 0))
          layoutTransitRunePair(PROPS['transit-rune-pair'], cx, cz, floorY, square, pairRnd, out)
        }
        break
      case 'gate-glass-shards':
        if (PROPS['gate-glass-shards']) {
          layoutGateGlassShards(PROPS['gate-glass-shards'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'pool-of-raw-stride-energy':
        if (PROPS['pool-of-raw-stride-energy']) {
          layoutPoolOfRawStrideEnergy(PROPS['pool-of-raw-stride-energy'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'inverted-overgrowth':
        if (PROPS['inverted-overgrowth']) {
          layoutInvertedOvergrowth(PROPS['inverted-overgrowth'], cx, cz, floorY, square, rnd, out)
        }
        break
    }
  }

  return out
}

function makeExtrudedRingGeometry(
  innerR: number,
  outerR: number,
  height: number,
  segments: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const x = Math.cos(a) * outerR
    const y = Math.sin(a) * outerR
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()

  const hole = new THREE.Path()
  for (let i = segments - 1; i >= 0; i--) {
    const a = (i / segments) * Math.PI * 2
    const x = Math.cos(a) * innerR
    const y = Math.sin(a) * innerR
    if (i === segments - 1) hole.moveTo(x, y)
    else hole.lineTo(x, y)
  }
  hole.closePath()
  shape.holes.push(hole)

  const geom = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  geom.rotateX(-Math.PI * 0.5)
  geom.translate(0, -height * 0.5, 0)
  return geom
}

function srgbColor(rgb: readonly [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function rgbKey(rgb: readonly [number, number, number]): string {
  return `${rgb[0].toFixed(4)}:${rgb[1].toFixed(4)}:${rgb[2].toFixed(4)}`
}

function makeGoldMaterial(glow: number, isFlat: boolean): THREE.MeshStandardMaterial {
  const clampedGlow = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(GOLD_COLOR[0], GOLD_COLOR[1], GOLD_COLOR[2]),
    emissive: new THREE.Color(
      GOLD_COLOR[0] * clampedGlow,
      GOLD_COLOR[1] * clampedGlow,
      GOLD_COLOR[2] * clampedGlow,
    ),
    metalness: 0.8,
    roughness: 0.4,
    ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
  })
}

/** Three.js meshes and lights for terrain feature props, sharing geometries and materials and disposing all GPU resources. */
export class TerrainProps {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly lights: THREE.Light[] = []
  private disposed = false

  constructor(specs: readonly PropSpec[]) {
    let hexGeom: THREE.CylinderGeometry | null = null
    let octGeom: THREE.CylinderGeometry | null = null
    let cylGeom: THREE.CylinderGeometry | null = null
    let boxGeom: THREE.BoxGeometry | null = null
    const coneGeoms = new Map<number, THREE.ConeGeometry>()
    const ringGeoms = new Map<string, THREE.BufferGeometry>()
    const discGeoms = new Map<number, THREE.CircleGeometry>()
    const torusGeoms = new Map<string, THREE.TorusGeometry>()

    let basaltMat: THREE.MeshStandardMaterial | null = null
    let waxMat: THREE.MeshStandardMaterial | null = null
    let brassMat: THREE.MeshStandardMaterial | null = null
    let chalkMat: THREE.MeshStandardMaterial | null = null
    let cableMat: THREE.MeshStandardMaterial | null = null
    let glassMat: THREE.MeshPhysicalMaterial | null = null
    let grassMat: THREE.MeshStandardMaterial | null = null
    let vineMat: THREE.MeshStandardMaterial | null = null
    const goldMats = new Map<string, THREE.MeshStandardMaterial>()
    const flameMats = new Map<string, THREE.MeshBasicMaterial>()
    const canvasMats = new Map<string, THREE.MeshStandardMaterial>()
    const flowerMats = new Map<string, THREE.MeshStandardMaterial>()
    const runeMats = new Map<string, THREE.MeshStandardMaterial>()
    const strideMats = new Map<string, THREE.ShaderMaterial>()
    const strideCrackleMats = new Map<string, THREE.MeshBasicMaterial>()
    const openingMats = new Map<string, THREE.MeshBasicMaterial>()

    const getHexGeom = (): THREE.CylinderGeometry => {
      if (!hexGeom) {
        hexGeom = new THREE.CylinderGeometry(0.5, 0.5, 1, 6)
        this.geometries.push(hexGeom)
      }
      return hexGeom
    }

    const getOctGeom = (): THREE.CylinderGeometry => {
      if (!octGeom) {
        octGeom = new THREE.CylinderGeometry(0.5, 0.5, 1, 8)
        this.geometries.push(octGeom)
      }
      return octGeom
    }

    const getCylGeom = (): THREE.CylinderGeometry => {
      if (!cylGeom) {
        cylGeom = new THREE.CylinderGeometry(0.5, 0.5, 1, 16)
        this.geometries.push(cylGeom)
      }
      return cylGeom
    }

    const getConeGeom = (segs: number): THREE.ConeGeometry => {
      let g = coneGeoms.get(segs)
      if (!g) {
        g = new THREE.ConeGeometry(0.5, 1, segs)
        coneGeoms.set(segs, g)
        this.geometries.push(g)
      }
      return g
    }

    const getBoxGeom = (): THREE.BoxGeometry => {
      if (!boxGeom) {
        boxGeom = new THREE.BoxGeometry(1, 1, 1)
        this.geometries.push(boxGeom)
      }
      return boxGeom
    }

    const getRingGeom = (innerR: number, outerR: number, height: number, segs: number): THREE.BufferGeometry => {
      const key = `${innerR.toFixed(4)}:${outerR.toFixed(4)}:${height.toFixed(4)}:${segs}`
      let g = ringGeoms.get(key)
      if (!g) {
        if (height > 0) {
          g = makeExtrudedRingGeometry(innerR, outerR, height, segs)
        } else {
          const flat = new THREE.RingGeometry(innerR, outerR, segs)
          flat.rotateX(-Math.PI * 0.5)
          g = flat
        }
        ringGeoms.set(key, g)
        this.geometries.push(g)
      }
      return g
    }

    const getDiscGeom = (segs: number): THREE.CircleGeometry => {
      let g = discGeoms.get(segs)
      if (!g) {
        g = new THREE.CircleGeometry(0.5, segs)
        g.rotateX(-Math.PI * 0.5)
        discGeoms.set(segs, g)
        this.geometries.push(g)
      }
      return g
    }

    const getTorusGeom = (majorR: number, tubeR: number): THREE.TorusGeometry => {
      const key = `${majorR.toFixed(4)}:${tubeR.toFixed(4)}`
      let g = torusGeoms.get(key)
      if (!g) {
        g = new THREE.TorusGeometry(majorR, tubeR, 10, 24)
        g.rotateX(-Math.PI * 0.5)
        torusGeoms.set(key, g)
        this.geometries.push(g)
      }
      return g
    }

    const getBasaltMat = (): THREE.MeshStandardMaterial => {
      if (!basaltMat) {
        basaltMat = makeBasaltMaterial(srgbColor(PROP_MATERIALS.stone))
        this.materials.push(basaltMat)
      }
      return basaltMat
    }

    const getGoldMat = (glow: number, isFlat: boolean): THREE.MeshStandardMaterial => {
      const clamped = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
      const key = `${clamped.toFixed(4)}:${isFlat ? 1 : 0}`
      let m = goldMats.get(key)
      if (!m) {
        m = makeGoldMaterial(clamped, isFlat)
        goldMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getWaxMat = (): THREE.MeshStandardMaterial => {
      if (!waxMat) {
        waxMat = new THREE.MeshStandardMaterial({
          color: srgbColor(WAX_COLOR),
          roughness: 0.85,
          metalness: 0,
        })
        this.materials.push(waxMat)
      }
      return waxMat
    }

    const getFlameMat = (color: RgbColor, glow: number): THREE.MeshBasicMaterial => {
      const key = `${rgbKey(color)}:${glow.toFixed(4)}`
      let m = flameMats.get(key)
      if (!m) {
        m = new THREE.MeshBasicMaterial({
          color: srgbColor(color).multiplyScalar(glow),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        })
        flameMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getBrassMat = (): THREE.MeshStandardMaterial => {
      if (!brassMat) {
        brassMat = new THREE.MeshStandardMaterial({
          color: srgbColor(BRASS_COLOR),
          metalness: 0.85,
          roughness: 0.35,
        })
        this.materials.push(brassMat)
      }
      return brassMat
    }

    const getCanvasMat = (color: RgbColor): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = canvasMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.9,
          metalness: 0,
        })
        canvasMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getChalkMat = (): THREE.MeshStandardMaterial => {
      if (!chalkMat) {
        const col = srgbColor(CHALK_COLOR)
        chalkMat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col.clone().multiplyScalar(CHALK_GLOW),
          roughness: 0.95,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
        this.materials.push(chalkMat)
      }
      return chalkMat
    }

    const getFlowerMat = (color: RgbColor, isFlat: boolean): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${isFlat ? 1 : 0}`
      let m = flowerMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.85,
          metalness: 0,
          ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
        })
        flowerMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getCableMat = (): THREE.MeshStandardMaterial => {
      if (!cableMat) {
        cableMat = new THREE.MeshStandardMaterial({
          color: srgbColor(CABLE_COLOR),
          roughness: 0.6,
          metalness: 0.45,
        })
        this.materials.push(cableMat)
      }
      return cableMat
    }

    const getRuneMat = (glow: number): THREE.MeshStandardMaterial => {
      const key = glow.toFixed(4)
      let m = runeMats.get(key)
      if (!m) {
        const col = srgbColor(RUNE_COLOR)
        m = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col.clone().multiplyScalar(glow),
          roughness: 0.5,
          metalness: 0.1,
          toneMapped: true,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
        runeMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getGlassMat = (): THREE.MeshPhysicalMaterial => {
      if (!glassMat) {
        glassMat = new THREE.MeshPhysicalMaterial({
          color: srgbColor(GLASS_COLOR),
          roughness: 0.1,
          metalness: 0,
          iridescence: 1,
          iridescenceIOR: 1.3,
          transparent: true,
          opacity: 0.75,
          flatShading: true,
        })
        this.materials.push(glassMat)
      }
      return glassMat
    }

    const getStrideMat = (glow: number): THREE.ShaderMaterial => {
      const key = glow.toFixed(4)
      let m = strideMats.get(key)
      if (!m) {
        const core = srgbColor(STRIDE_CORE_COLOR)
        const edge = srgbColor(STRIDE_EDGE_COLOR)
        m = new THREE.ShaderMaterial({
          transparent: true,
          blending: THREE.NormalBlending,
          depthWrite: false,
          toneMapped: true,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          uniforms: {
            uCoreColor: { value: new THREE.Vector3(core.r, core.g, core.b) },
            uEdgeColor: { value: new THREE.Vector3(edge.r, edge.g, edge.b) },
            uGlow: { value: glow },
          },
          vertexShader: /* glsl */ `
            varying vec2 vPos;
            void main() {
              vPos = position.xz * 2.0;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uCoreColor;
            uniform vec3 uEdgeColor;
            uniform float uGlow;
            varying vec2 vPos;

            void main() {
              float r = clamp(length(vPos), 0.0, 1.0);
              float a = atan(vPos.y, vPos.x);
              float swirl1 = 0.5 + 0.5 * sin(a * 3.0 + r * 9.0 + sin(a * 2.0 - r * 4.0) * 0.8);
              float swirl2 = 0.5 + 0.5 * cos(a * 5.0 - r * 6.5);
              float swirl = mix(swirl1, swirl2, 0.35);
              float radialT = smoothstep(0.06, 0.86, r);
              float band = (swirl - 0.5) * 0.28 * smoothstep(0.08, 0.45, r) * (1.0 - smoothstep(0.75, 1.0, r));
              float colorT = clamp(radialT - band, 0.0, 1.0);
              vec3 col = mix(uCoreColor, uEdgeColor, colorT);
              float boost = 1.0 + 0.16 * swirl * (1.0 - smoothstep(0.3, 0.95, r));
              float alpha = 1.0 - smoothstep(0.76, 1.0, r);
              gl_FragColor = vec4(col * (uGlow * boost), alpha);
            }
          `,
        })
        strideMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getStrideCrackleMat = (glow: number): THREE.MeshBasicMaterial => {
      const key = glow.toFixed(4)
      let m = strideCrackleMats.get(key)
      if (!m) {
        m = new THREE.MeshBasicMaterial({
          color: srgbColor(STRIDE_CORE_COLOR).multiplyScalar(glow * 1.15),
          blending: THREE.NormalBlending,
          toneMapped: true,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
        strideCrackleMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getGrassMat = (): THREE.MeshStandardMaterial => {
      if (!grassMat) {
        grassMat = new THREE.MeshStandardMaterial({
          color: srgbColor(GRASS_COLOR),
          roughness: 0.78,
          metalness: 0,
        })
        this.materials.push(grassMat)
      }
      return grassMat
    }

    const getVineMat = (): THREE.MeshStandardMaterial => {
      if (!vineMat) {
        vineMat = new THREE.MeshStandardMaterial({
          color: srgbColor(VINE_COLOR),
          roughness: 0.82,
          metalness: 0,
        })
        this.materials.push(vineMat)
      }
      return vineMat
    }

    const getOpeningMat = (color: RgbColor): THREE.MeshBasicMaterial => {
      const key = rgbKey(color)
      let m = openingMats.get(key)
      if (!m) {
        m = new THREE.MeshBasicMaterial({
          color: srgbColor(color),
          fog: true,
        })
        openingMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const resolveMaterial = (spec: PropSpec, isFlat: boolean): THREE.Material => {
      switch (spec.material) {
        case 'gold':
          return getGoldMat(spec.glow ?? 0.3, isFlat)
        case 'wax':
          return getWaxMat()
        case 'flame': {
          const shrineCfg = PROPS['shrine-to-thils']
          return getFlameMat(spec.color ?? shrineCfg?.flameColor ?? [1, 0.72, 0.38], spec.glow ?? shrineCfg?.flameGlow ?? 2.2)
        }
        case 'brass':
          return getBrassMat()
        case 'canvas':
          return getCanvasMat(spec.color ?? PROPS['strider-remains']?.canvasColor ?? [0.78, 0.72, 0.6])
        case 'chalk':
          return getChalkMat()
        case 'flower':
          return getFlowerMat(spec.color ?? [0.72, 0.16, 0.14], isFlat)
        case 'cable':
          return getCableMat()
        case 'rune':
          return getRuneMat(spec.glow ?? PROPS['transit-rune-pair']?.glow ?? 0.9)
        case 'glass':
          return getGlassMat()
        case 'stride':
          return getStrideMat(spec.glow ?? PROPS['pool-of-raw-stride-energy']?.glow ?? 1.6)
        case 'strideCrackle':
          return getStrideCrackleMat(spec.glow ?? PROPS['pool-of-raw-stride-energy']?.glow ?? 1.6)
        case 'grass':
          return getGrassMat()
        case 'vine':
          return getVineMat()
        case 'opening':
          return getOpeningMat(spec.color ?? OPENING_COLOR)
        default:
          return getBasaltMat()
      }
    }

    for (const spec of specs) {
      if (spec.shape === 'light') {
        const shrineCfg = PROPS['shrine-to-thils']
        const lightColor = spec.color ?? shrineCfg?.flameColor ?? [1, 0.72, 0.38]
        const light = new THREE.PointLight(
          srgbColor(lightColor),
          spec.lightIntensity ?? shrineCfg?.lightIntensity ?? 0.6,
          spec.lightDistance ?? shrineCfg?.lightDistance ?? 1.6,
        )
        light.castShadow = false
        light.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        this.lights.push(light)
        this.group.add(light)
        continue
      }

      const isFlat =
        (spec.shape === 'ring' && spec.size[1] <= 0) ||
        spec.shape === 'disc' ||
        spec.material === 'chalk' ||
        spec.material === 'rune'
      const isGlow =
        spec.material === 'flame' ||
        spec.material === 'stride' ||
        spec.material === 'strideCrackle'
      const material = resolveMaterial(spec, isFlat)

      let geometry: THREE.BufferGeometry
      let scale: [number, number, number] = [1, 1, 1]

      switch (spec.shape) {
        case 'hexPrism':
          geometry = getHexGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'octPrism':
          geometry = getOctGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'cylinder':
          geometry = getCylGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'cone':
          geometry = getConeGeom(spec.segments ?? 12)
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'box':
          geometry = getBoxGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'ring': {
          const outerR = Math.max(0.01, spec.size[0] * 0.5)
          const innerR = Math.min(outerR - 0.002, Math.max(0.002, spec.innerRadius ?? outerR * 0.85))
          const segs = spec.segments ?? DEFAULT_RING_SEGMENTS
          geometry = getRingGeom(innerR, outerR, spec.size[1], segs)
          break
        }
        case 'disc': {
          const segs = spec.segments ?? DEFAULT_RING_SEGMENTS
          geometry = getDiscGeom(segs)
          scale = [spec.size[0], 1, spec.size[2]]
          break
        }
        case 'torus': {
          const tubeR = Math.max(0.002, spec.torusTubeRadius ?? spec.size[1] * 0.5)
          const majorR = Math.max(0.005, spec.size[0] * 0.5 - tubeR)
          geometry = getTorusGeom(majorR, tubeR)
          break
        }
        case 'tube': {
          const pts = spec.points ?? []
          if (pts.length < 2) continue
          const vectors = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z))
          const curve =
            spec.material === 'strideCrackle'
              ? new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.1)
              : new THREE.CatmullRomCurve3(vectors)
          const tubularSegs = pts.length > 10 ? 48 : 20
          const radialSegs = pts.length > 10 ? 6 : 8
          geometry = new THREE.TubeGeometry(curve, tubularSegs, spec.tubeRadius ?? 0.01, radialSegs, false)
          this.geometries.push(geometry)
          break
        }
      }

      const mesh = new THREE.Mesh(geometry, material)
      if (spec.shape === 'tube') {
        mesh.position.set(0, 0, 0)
        mesh.rotation.set(0, 0, 0)
      } else {
        mesh.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2])
      }
      mesh.scale.set(scale[0], scale[1], scale[2])

      if (isGlow || spec.material === 'opening') {
        mesh.castShadow = false
        mesh.receiveShadow = false
        mesh.userData.noGBuffer = true
      } else if (isFlat) {
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.userData.noGBuffer = true
      } else {
        mesh.castShadow = true
        mesh.receiveShadow = true
      }

      this.group.add(mesh)
    }
  }

  /** Free all shared geometries, materials, and lights. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const l of this.lights) l.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.lights.length = 0
  }
}
