// Terrain feature 3D props: pure deterministic layout (propLayout) and shared Three.js meshes (TerrainProps).
// Stone props use carved basalt hex shapes; floor grooves and echoing rings use faint metallic gold lines.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { inscriptionFor, runeLayout } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

export type PropShape =
  | 'hexPrism'
  | 'octPrism'
  | 'box'
  | 'ring'
  | 'disc'
  | 'cylinder'
  | 'cone'
  | 'ellipsoid'
  | 'torus'
  | 'tube'
  | 'ribbon'
  | 'glyph'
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
  | 'rope'
  | 'leather'
  | 'lanternGlass'
  | 'rune'
  | 'glass'
  | 'stride'
  | 'strideCrackle'
  | 'grass'
  | 'rootMat'
  | 'vine'
  | 'opening'
  | 'stoneCut'
  | 'passageFloor'
  | 'blanket'
  | 'scratch'
  | 'beaconLens'
  | 'paper'
  | 'quantum'
  | 'paint'
  | 'dew'

export type RgbColor = [number, number, number]

export interface RuneStrokeSpec {
  offset: [number, number, number]
  size: [number, number, number]
  rotation: [number, number, number]
}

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
  /** Material roughness override (e.g. calmer brushed gold on the shrine spiral). */
  roughness?: number
  /** Top radius multiplier for cylinder shapes (1 = straight, >1 = flared cuff). */
  topScale?: number
  /** World-space curve control points for tube shapes. */
  points?: [number, number, number][]
  /** Cross-section radius for tube shapes. */
  tubeRadius?: number
  /** Minor (tube) radius for torus shapes (major radius is size[0] * 0.5 - torusTubeRadius). */
  torusTubeRadius?: number
  /** Per-spec sRGB colour [r, g, b] in [0, 1]. */
  color?: RgbColor
  /** Optional base sRGB colour [r, g, b] for gradient ribbon shapes (tip uses color). */
  baseColor?: RgbColor
  /** Local-space box strokes for glyph shapes. */
  strokes?: RuneStrokeSpec[]
  /** PointLight intensity (when shape === 'light'). */
  lightIntensity?: number
  /** PointLight falloff distance (when shape === 'light'). */
  lightDistance?: number
  /** Optional opacity override for translucent props (e.g. flickering strider). */
  opacity?: number
  /** Exclude mesh from the GTAO G-buffer pass. */
  noGBuffer?: boolean
  /** World-space pivot/hinge anchor for animated rotation (e.g. flower petals, meadow flaps). */
  pivot?: [number, number, number]
  /** World-space horizontal facing vector for animated motion (e.g. flickering strider). */
  facing?: [number, number, number]
  /** Vertical [minY, maxY] travel range in world space (e.g. rising dew drops). */
  heightRange?: [number, number]
}

type Range = [number, number]

interface BrokenColumnFieldConfig {
  stumps: Range
  stumpRadius: Range
  stumpHeight: Range
  stumpTilt: number
  stumpWedges: Range
  wedgeRadiusScale: Range
  wedgeHeight: Range
  wedgeTiltDeg: Range
  drums: Range
  drumRadius: Range
  drumLength: Range
  drumTiltDeg: Range
  brokenEndChance: number
  brokenEndRadiusScale: Range
  brokenEndLengthScale: Range
  chunks: Range
  chunkSize: Range
  chunkLengthScale: Range
  chunkTilt: number
  chips: Range
  chipSize: Range
  chipHeightRatio: number
  chipTilt: number
  spread: number
  stoneTone: Range
}

interface CollapsedArchwayConfig {
  fallenStones: Range
  stoneSize: Range
  stoneLengthScale: Range
  stoneTilt: number
  pierRadius: number
  pierHeight: Range
  pierDrumShare: Range
  pierCapHeight: Range
  pierCapTilt: Range
  lintelRadius: number
  lintelLength: Range
}

interface RotatingColumnRingConfig {
  count: number
  ringRadius: number
  columnRadius: number
  height: Range
  topCapScale: number
  grooveWidth: number
  grooveGlow: number
  arrowRadius: number
  arrowWidth: number
  arrowArcDegrees: number
  arrowHeadLength: number
  arrowHeadWidth: number
  arrowGlow: number
}

interface EchoingChamberConfig {
  rings: number
  innerRadius: number
  outerRadius: number
  lineWidth: number
  glow: number
}

interface ShrineToThilsConfig {
  cairnStones: Range
  cairnRadius: Range
  cairnStoneHeight: Range
  cairnOffset: Range
  cairnTilt: Range
  cairnTone: Range
  maxHeight: number
  spiralGlow: number
  spiralRoughness: number
  lightLift: number
  candles: number
  candleRadius: number
  candleHeight: Range
  dripRuns: Range
  dripRunRadius: Range
  dripPoolRadius: number
  dripPoolHeight: number
  waxPools: number
  flameColor: RgbColor
  flameGlow: number
  lightIntensity: number
  lightDistance: number
  flickerAmount: number
  flickerSpeed: number
  flowers: number
  flowerSize: Range
  flowerColors: RgbColor[]
  petals: number
  offerings?: number
  placardSize: [number, number, number]
  placardTilt: number
  prayerLines: number
  prayerColor: RgbColor
  prayerGlow: number
}

interface StriderRemainsConfig {
  packSize: [number, number, number]
  packFlapThickness: number
  canvasColor: RgbColor
  pocketColor: RgbColor
  strapTubeRadius: number
  ropeRadius: number
  ropeLoops: number
  ropeTubeRadius: number
  ropeTailLength: number
  lanternSize: number
  bootSize: [number, number, number]
  bootShaftHeight: number
  bootShaftFlare: number
  soleColor: RgbColor
}

interface HangingCablesConfig {
  count: number
  radius: number
  top: number
  bottomClearance: Range
  spread: number
  sag: number
  braidTwists: Range
  ferruleLength: number
  frayCount: Range
  frayLength: Range
  fraySpread: Range
  bandHeight: number
  bandCount: number
  bandLength: number
  bracketLength: number
  bracketThickness: number
  strutHeight: number
  strutWidth: number
  collarLength: number
  collarRadius: number
}

interface TransitRunePairConfig {
  outerRadius: number
  innerRadius: number
  lineWidth: number
  glyphs: number
  glyphSize: number
  glow: number
  lightIntensity: number
  lightDistance: number
}

interface GateGlassShardsConfig {
  count: Range
  height: Range
  outerHeight: Range
  radius: Range
  tilt: Range
  outerTilt: Range
  spread: number
  envMapIntensity: number
  opacity: number
  iridescenceIOR: number
  iridescenceThicknessRange: Range
}

interface PoolOfRawStrideEnergyConfig {
  radius: number
  rimRadius: number
  rimStones: number
  rimStoneRadius: number
  rimStoneHeight: Range
  glow: number
  crackles: number
  lightIntensity: number
  lightDistance: number
}

interface InvertedOvergrowthConfig {
  top: number
  matSpan: Range
  matThickness: number
  matLobes: number
  blades: number
  bladeLength: Range
  bladeWidth: Range
  spread: number
  vines: number
  vineRadius: number
  vineLength: Range
  leavesPerVine: number
  leafSize: Range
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

interface FlavorPropsAnimData {
  'survey-beacon'?: { blinkPattern?: number[]; blinkStep?: number; blinkOffFactor?: number }
  'flickering-strider'?: {
    animPeriod?: number
    stepDistance?: number
    invisibleShare?: number
    fadeShare?: number
    flickerAmp?: number
  }
  'breathing-runes'?: { animPeriod?: number; breathMin?: number; veinLag?: number }
  'hanging-glass'?: { turnSpeed?: Range; bobAmplitude?: number; bobPeriod?: number }
  'static-sparks'?: { sparkSlot?: number; sparkChance?: number }
  'folding-flowers'?: { animPeriod?: number; foldAmplitude?: number }
  'ceiling-grass'?: { dewHeight?: Range; dewSpeed?: number; dewFadeShare?: number }
  'peeling-meadow'?: { animPeriod?: number; curl?: number }
}

const PROPS = map3dData.props as unknown as PropsData
const FLAVOR_PROPS = map3dData.flavorProps as unknown as FlavorPropsAnimData
const GOLD_COLOR = map3dData.gold.color as RgbColor
const SHRINE_BASE_HEIGHT = map3dData.profiles['shrine-to-thils']?.height ?? 0.3
const POOL_PROFILE_HEIGHT = map3dData.profiles['pool-of-raw-stride-energy']?.height ?? -0.18
const POOL_SURFACE_HEIGHT = POOL_PROFILE_HEIGHT + 0.02

// Above the tallest floor-top jitter so flat floor lines are never half hidden under a column.
const FLOOR_RING_LIFT = map3dData.heights.floorJitter + 0.02
const MAX_GOLD_GLOW = 0.59
const DEFAULT_RING_SEGMENTS = 32
const SQUARE_HALF_LIMIT = 0.495
const ARCH_PIER_OFFSET = 0.36
const ARCH_PASSAGE_CLEARANCE = 0.21

const PROP_MATERIALS = map3dData.propMaterials as unknown as {
  wax: RgbColor
  brass: RgbColor
  placardInset: RgbColor
  chalk: RgbColor
  chalkGlow: number
  cable: RgbColor
  iron: RgbColor
  rope: RgbColor
  leather: RgbColor
  lanternGlass: RgbColor
  lanternGlassGlow: number
  rune: RgbColor
  glass: RgbColor
  strideCore: RgbColor
  strideEdge: RgbColor
  strideRim: RgbColor
  grass: RgbColor
  grassDeep: RgbColor
  rootMat: RgbColor
  vine: RgbColor
  flowerLeaf: RgbColor
  blanket: RgbColor
  scratch: RgbColor
  beaconLens: RgbColor
  paper: RgbColor
  stone: RgbColor
  stoneCut: RgbColor
  shrineStone: RgbColor
  quantum: RgbColor
  quantumGlint: RgbColor
  quantumGlow: number
  paint: RgbColor
  dew: RgbColor
}
const WAX_COLOR = PROP_MATERIALS.wax
const BRASS_COLOR = PROP_MATERIALS.brass
const PLACARD_INSET_COLOR = PROP_MATERIALS.placardInset
const CHALK_COLOR = PROP_MATERIALS.chalk
const CHALK_GLOW = PROP_MATERIALS.chalkGlow
const CABLE_COLOR = PROP_MATERIALS.cable
const IRON_COLOR = PROP_MATERIALS.iron
const ROPE_COLOR = PROP_MATERIALS.rope
const LEATHER_COLOR = PROP_MATERIALS.leather
const LANTERN_GLASS_COLOR = PROP_MATERIALS.lanternGlass
const LANTERN_GLASS_GLOW = PROP_MATERIALS.lanternGlassGlow
const RUNE_COLOR = PROP_MATERIALS.rune
const GLASS_COLOR = PROP_MATERIALS.glass
const STRIDE_CORE_COLOR = PROP_MATERIALS.strideCore
const STRIDE_EDGE_COLOR = PROP_MATERIALS.strideEdge
const STRIDE_RIM_COLOR = PROP_MATERIALS.strideRim
const GRASS_COLOR = PROP_MATERIALS.grass
const GRASS_DEEP_COLOR = PROP_MATERIALS.grassDeep
const ROOT_MAT_COLOR = PROP_MATERIALS.rootMat
const VINE_COLOR = PROP_MATERIALS.vine
const FLOWER_LEAF_COLOR = PROP_MATERIALS.flowerLeaf
const BLANKET_COLOR = PROP_MATERIALS.blanket
const SCRATCH_COLOR = PROP_MATERIALS.scratch
const BEACON_LENS_COLOR = PROP_MATERIALS.beaconLens
const PAPER_COLOR = PROP_MATERIALS.paper
const STONE_CUT_COLOR = PROP_MATERIALS.stoneCut
const SHRINE_STONE_COLOR = PROP_MATERIALS.shrineStone
const QUANTUM_COLOR = PROP_MATERIALS.quantum
const QUANTUM_GLINT_COLOR = PROP_MATERIALS.quantumGlint
const QUANTUM_GLOW = PROP_MATERIALS.quantumGlow
const PAINT_COLOR = PROP_MATERIALS.paint
const DEW_COLOR = PROP_MATERIALS.dew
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

function hexHalfExtents(
  size: readonly [number, number, number],
  rot: readonly [number, number, number],
): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
  const e = m.elements
  const r = size[0] * 0.5
  const h = size[1] * 0.5
  return [
    h * Math.abs(e[4]) + r * Math.hypot(e[0], e[8]),
    h * Math.abs(e[5]) + r * Math.hypot(e[1], e[9]),
    h * Math.abs(e[6]) + r * Math.hypot(e[2], e[10]),
  ]
}

function axialYawDiff(a: number, b: number): number {
  const d = Math.abs(a - b) % Math.PI
  return Math.min(d, Math.PI - d)
}

function pickFallenDrumYaws(count: number, rnd: () => number): number[] {
  const degToRad = Math.PI / 180
  const minDiff = 26 * degToRad
  const crossMin = 12 * degToRad

  for (let attempt = 0; attempt < 64; attempt++) {
    const yaws: number[] = []
    let ok = true
    for (let i = 0; i < count; i++) {
      let placed = false
      for (let t = 0; t < 48; t++) {
        const y = rnd() * Math.PI * 2
        if (
          yaws.every((prev) => {
            const diff = axialYawDiff(y, prev)
            return diff >= minDiff && Math.abs(diff - Math.PI * 0.5) >= crossMin
          })
        ) {
          yaws.push(y)
          placed = true
          break
        }
      }
      if (!placed) {
        ok = false
        break
      }
    }
    if (ok) return yaws
  }

  // Fallback template guarantees >= 28 deg separation and >= 13 deg off right angles.
  const templateDeg = [0, 28, 56, 133]
  const base = rnd() * Math.PI * 2
  const yaws = templateDeg.slice(0, count).map((deg) => {
    const flip = rnd() < 0.5 ? 0 : Math.PI
    return (base + deg * degToRad + flip) % (Math.PI * 2)
  })
  for (let i = yaws.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[yaws[i], yaws[j]] = [yaws[j], yaws[i]]
  }
  return yaws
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
  const degToRad = Math.PI / 180
  const spread = Math.min(cfg.spread, SQUARE_HALF_LIMIT)
  const maxTop = floorY + 0.342
  const sinkMax = 0.006
  const clampVal = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
  const tonedStone = (toneRange: Range): RgbColor => {
    const tone = randRange(rnd, toneRange)
    return [
      clampVal(PROP_MATERIALS.stone[0] * tone, 0, 1),
      clampVal(PROP_MATERIALS.stone[1] * tone, 0, 1),
      clampVal(PROP_MATERIALS.stone[2] * tone, 0, 1),
    ]
  }

  const obstacles: { x: number; z: number; r: number }[] = []
  const chipAnchors: { x: number; z: number; minR: number; maxR: number }[] = []

  const minObstacleDist = (px: number, pz: number, rad: number): number => {
    let best = Infinity
    for (const obs of obstacles) {
      const dist = Math.hypot(px - obs.x, pz - obs.z) - (obs.r + rad)
      if (dist < best) best = dist
    }
    return best
  }

  // Standing hex stumps with jagged fractured-wedge tops.
  const stumpCount = randInt(rnd, cfg.stumps)
  const stumpBaseAngle = rnd() * Math.PI * 2
  for (let i = 0; i < stumpCount; i++) {
    const r = randRange(rnd, cfg.stumpRadius)
    const d = r * 2
    const h = randRange(rnd, cfg.stumpHeight)
    const yaw = rnd() * Math.PI * 2
    const rot: [number, number, number] = [
      (rnd() * 2 - 1) * cfg.stumpTilt,
      yaw,
      (rnd() * 2 - 1) * cfg.stumpTilt,
    ]
    const [hx, hy, hz] = hexHalfExtents([d, h, d], rot)
    const limX = Math.max(0, spread - hx)
    const limZ = Math.max(0, spread - hz)

    const angle =
      stumpCount === 1
        ? stumpBaseAngle
        : stumpBaseAngle + i * Math.PI * (0.85 + rnd() * 0.3)
    const radialFrac = stumpCount === 1 ? 0.45 + rnd() * 0.4 : 0.55 + rnd() * 0.4
    const ox = clampVal(Math.cos(angle) * radialFrac * limX, -limX, limX)
    const oz = clampVal(Math.sin(angle) * radialFrac * limZ, -limZ, limZ)
    const stumpColor = tonedStone(cfg.stoneTone)

    out.push({
      id: 'broken-column-field',
      part: 'stump',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + hy, cz + oz],
      size: [d, h, d],
      rotation: rot,
      material: 'basalt',
      color: stumpColor,
      square,
    })

    obstacles.push({ x: ox, z: oz, r })
    chipAnchors.push({ x: ox, z: oz, minR: r + 0.02, maxR: r + 0.1 })

    const stumpTopY = floorY + hy * 2
    const wedgeCount = randInt(rnd, cfg.stumpWedges)
    const baseWedgeAz = rnd() * Math.PI * 2
    for (let w = 0; w < wedgeCount; w++) {
      const az = baseWedgeAz + (w / wedgeCount) * Math.PI * 2 + (rnd() - 0.5) * 0.45
      const wR = r * randRange(rnd, cfg.wedgeRadiusScale)
      const wD = wR * 2
      const wH = randRange(rnd, cfg.wedgeHeight)
      const tiltRad = randRange(rnd, cfg.wedgeTiltDeg) * degToRad
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltRad, az, 0, 'YXZ'))
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
      const wRot: [number, number, number] = [e.x, e.y, e.z]
      const [wHx, wHy, wHz] = hexHalfExtents([wD, wH, wD], wRot)

      const offDist = r * (0.2 + rnd() * 0.22)
      const wLimX = Math.max(0, spread - wHx)
      const wLimZ = Math.max(0, spread - wHz)
      const wOx = clampVal(ox + Math.sin(az) * offDist, -wLimX, wLimX)
      const wOz = clampVal(oz + Math.cos(az) * offDist, -wLimZ, wLimZ)
      const wY = clampVal(stumpTopY - wHy * 0.1, floorY + wHy, maxTop - wHy)

      out.push({
        id: 'broken-column-field',
        part: 'stump-wedge',
        shape: 'hexPrism',
        centre: [cx + wOx, wY, cz + wOz],
        size: [wD, wH, wD],
        rotation: wRot,
        material: 'basalt',
        color: stumpColor,
        square,
      })
    }
  }

  // Fallen drums at non-cross random angles, slightly tilted, at least one with a broken end.
  const drumCount = randInt(rnd, cfg.drums)
  const drumYaws = pickFallenDrumYaws(drumCount, rnd)
  let brokenEnds = 0

  for (let i = 0; i < drumCount; i++) {
    const r = randRange(rnd, cfg.drumRadius)
    const d = r * 2
    const len = randRange(rnd, cfg.drumLength)
    const yaw = drumYaws[i]
    const tilt = (rnd() < 0.5 ? 1 : -1) * randRange(rnd, cfg.drumTiltDeg) * degToRad
    const rot: [number, number, number] = [0, yaw, Math.PI * 0.5 + tilt]
    const [hx, hy, hz] = hexHalfExtents([d, len, d], rot)
    const limX = Math.max(0, spread - hx)
    const limZ = Math.max(0, spread - hz)

    const axX = -Math.cos(tilt) * Math.cos(yaw)
    const axY = -Math.sin(tilt)
    const axZ = Math.cos(tilt) * Math.sin(yaw)

    let bestX = (rnd() * 2 - 1) * limX
    let bestZ = (rnd() * 2 - 1) * limZ
    let bestScore = -Infinity
    const tries = obstacles.length === 0 ? 1 : 20
    for (let t = 0; t < tries; t++) {
      const candX = (rnd() * 2 - 1) * limX
      const candZ = (rnd() * 2 - 1) * limZ
      const halfSpan = len * 0.35
      const score = Math.min(
        minObstacleDist(candX, candZ, r),
        minObstacleDist(candX + axX * halfSpan, candZ + axZ * halfSpan, r),
        minObstacleDist(candX - axX * halfSpan, candZ - axZ * halfSpan, r),
      )
      if (score > bestScore) {
        bestScore = score
        bestX = candX
        bestZ = candZ
      }
    }

    const sink = Math.min(sinkMax, r * 0.1)
    const drumY = Math.min(floorY + hy - sink, maxTop - hy)
    const drumColor = tonedStone(cfg.stoneTone)

    out.push({
      id: 'broken-column-field',
      part: 'drum',
      shape: 'hexPrism',
      centre: [cx + bestX, drumY, cz + bestZ],
      size: [d, len, d],
      rotation: rot,
      material: 'basalt',
      color: drumColor,
      square,
    })

    for (const frac of [-0.35, 0, 0.35]) {
      obstacles.push({ x: bestX + axX * len * frac, z: bestZ + axZ * len * frac, r })
    }
    for (const endSign of [-1, 1] as const) {
      chipAnchors.push({
        x: bestX + axX * (len * 0.5 + 0.035) * endSign,
        z: bestZ + axZ * (len * 0.5 + 0.035) * endSign,
        minR: 0.01,
        maxR: r * 0.75,
      })
    }

    const wantBrokenEnd = rnd() < cfg.brokenEndChance || (i === drumCount - 1 && brokenEnds === 0)
    if (wantBrokenEnd) {
      brokenEnds++
      const posEndDist = Math.hypot(bestX + axX * len * 0.5, bestZ + axZ * len * 0.5)
      const negEndDist = Math.hypot(bestX - axX * len * 0.5, bestZ - axZ * len * 0.5)
      const endSign = posEndDist <= negEndDist ? 1 : -1

      const sliceR = r * randRange(rnd, cfg.brokenEndRadiusScale)
      const sliceD = sliceR * 2
      const sliceLen = len * randRange(rnd, cfg.brokenEndLengthScale)
      const sliceRot: [number, number, number] = [
        (rnd() * 2 - 1) * 0.25,
        yaw + (rnd() * 2 - 1) * 0.3,
        Math.PI * 0.5 + tilt + (rnd() * 2 - 1) * 0.22,
      ]
      const [sHx, sHy, sHz] = hexHalfExtents([sliceD, sliceLen, sliceD], sliceRot)
      const sLimX = Math.max(0, SQUARE_HALF_LIMIT - sHx)
      const sLimZ = Math.max(0, SQUARE_HALF_LIMIT - sHz)

      const perpX = -axZ
      const perpZ = axX
      const latOff = (rnd() * 2 - 1) * r * 0.32
      const alongOff = endSign * (len * 0.5 + sliceLen * 0.2)
      const sOx = clampVal(bestX + axX * alongOff + perpX * latOff, -sLimX, sLimX)
      const sOz = clampVal(bestZ + axZ * alongOff + perpZ * latOff, -sLimZ, sLimZ)
      const endY = drumY + axY * alongOff
      const sY = clampVal(endY - (r - sliceR) * 0.35, floorY + sHy - sinkMax, maxTop - sHy)

      out.push({
        id: 'broken-column-field',
        part: 'drum-end',
        shape: 'hexPrism',
        centre: [cx + sOx, sY, cz + sOz],
        size: [sliceD, sliceLen, sliceD],
        rotation: sliceRot,
        material: 'basalt',
        color: drumColor,
        square,
      })

      obstacles.push({ x: sOx, z: sOz, r: sliceR })
    }
  }

  // Mid-sized broken drum chunks in open pockets.
  const chunkCount = randInt(rnd, cfg.chunks)
  for (let i = 0; i < chunkCount; i++) {
    const r = randRange(rnd, cfg.chunkSize)
    const d = r * 2
    const len = r * randRange(rnd, cfg.chunkLengthScale)
    const rot: [number, number, number] = [
      (rnd() * 2 - 1) * cfg.chunkTilt,
      rnd() * Math.PI * 2,
      Math.PI * 0.5 + (rnd() * 2 - 1) * cfg.chunkTilt,
    ]
    const [hx, hy, hz] = hexHalfExtents([d, len, d], rot)
    const limX = Math.max(0, spread - hx)
    const limZ = Math.max(0, spread - hz)

    let bestX = (rnd() * 2 - 1) * limX
    let bestZ = (rnd() * 2 - 1) * limZ
    let bestScore = -Infinity
    for (let t = 0; t < 12; t++) {
      const candX = (rnd() * 2 - 1) * limX
      const candZ = (rnd() * 2 - 1) * limZ
      const score = minObstacleDist(candX, candZ, r)
      if (score > bestScore) {
        bestScore = score
        bestX = candX
        bestZ = candZ
      }
    }

    out.push({
      id: 'broken-column-field',
      part: 'chunk',
      shape: 'hexPrism',
      centre: [cx + bestX, floorY + hy - Math.min(sinkMax, r * 0.06), cz + bestZ],
      size: [d, len, d],
      rotation: rot,
      material: 'basalt',
      square,
    })

    obstacles.push({ x: bestX, z: bestZ, r })
  }

  // Small chips clustered mostly around drum ends and stump bases.
  const chipCount = randInt(rnd, cfg.chips)
  const clusteredCount = Math.ceil(chipCount * 0.8)
  const anchorStart = Math.floor(rnd() * Math.max(1, chipAnchors.length))
  for (let i = 0; i < chipCount; i++) {
    const r = randRange(rnd, cfg.chipSize)
    const d = r * 2
    const h = r * cfg.chipHeightRatio * (0.85 + rnd() * 0.3)
    const rot: [number, number, number] = [
      (rnd() * 2 - 1) * cfg.chipTilt,
      rnd() * Math.PI * 2,
      (rnd() * 2 - 1) * cfg.chipTilt,
    ]
    const [hx, hy, hz] = hexHalfExtents([d, h, d], rot)
    const limX = Math.max(0, spread - hx)
    const limZ = Math.max(0, spread - hz)

    let ox: number
    let oz: number
    if (i < clusteredCount && chipAnchors.length > 0) {
      const anchor = chipAnchors[(anchorStart + i) % chipAnchors.length]
      const a = rnd() * Math.PI * 2
      const dist = anchor.minR + rnd() * (anchor.maxR - anchor.minR)
      ox = clampVal(anchor.x + Math.cos(a) * dist, -limX, limX)
      oz = clampVal(anchor.z + Math.sin(a) * dist, -limZ, limZ)
    } else {
      ox = (rnd() * 2 - 1) * limX
      oz = (rnd() * 2 - 1) * limZ
    }

    out.push({
      id: 'broken-column-field',
      part: 'chip',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + hy, cz + oz],
      size: [d, h, d],
      rotation: rot,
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
  const clampVal = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

  const pierR = cfg.pierRadius
  const pierAcrossTarget = Math.min(ARCH_PIER_OFFSET, SQUARE_HALF_LIMIT - pierR)
  const pierBaseAlongs: Record<-1 | 1, number> = { [-1]: 0, 1: 0 }

  for (const side of [-1, 1] as const) {
    const pierH = randRange(rnd, cfg.pierHeight)
    const capH = randRange(rnd, cfg.pierCapHeight)
    const drumH = (pierH - capH) * randRange(rnd, cfg.pierDrumShare)
    const baseH = Math.max(0.35, pierH - capH - drumH)

    // Base pier shaft.
    const baseYaw = rnd() * Math.PI * 2
    const baseRot: [number, number, number] = [(rnd() - 0.5) * 0.03, baseYaw, (rnd() - 0.5) * 0.03]
    const [bHx, bHy, bHz] = hexHalfExtents([pierR * 2, baseH, pierR * 2], baseRot)
    const bHalfAcross = alongX ? bHx : bHz
    const bHalfAlong = alongX ? bHz : bHx
    const bMinAcross = ARCH_PASSAGE_CLEARANCE + bHalfAcross
    const bMaxAcross = Math.max(bMinAcross, SQUARE_HALF_LIMIT - bHalfAcross)
    const bAcross = clampVal(pierAcrossTarget, bMinAcross, bMaxAcross)
    const bAlongLim = Math.max(0, SQUARE_HALF_LIMIT - bHalfAlong)
    const bAlong = clampVal((rnd() - 0.5) * 0.06, -bAlongLim, bAlongLim)
    pierBaseAlongs[side] = bAlong

    out.push({
      id: 'collapsed-archway',
      part: 'pier',
      shape: 'hexPrism',
      centre: [cx + ax * side * bAcross + rx * bAlong, floorY + bHy, cz + az * side * bAcross + rz * bAlong],
      size: [pierR * 2, baseH, pierR * 2],
      rotation: baseRot,
      material: 'basalt',
      square,
    })

    // Shorter stacked column drum resting on the base pier.
    const drumR = pierR * (0.91 + rnd() * 0.07)
    const drumRot: [number, number, number] = [
      (rnd() - 0.5) * 0.05,
      baseYaw + (rnd() - 0.5) * 0.45,
      (rnd() - 0.5) * 0.05,
    ]
    const [dHx, dHy, dHz] = hexHalfExtents([drumR * 2, drumH, drumR * 2], drumRot)
    const dHalfAcross = alongX ? dHx : dHz
    const dHalfAlong = alongX ? dHz : dHx
    const dMinAcross = ARCH_PASSAGE_CLEARANCE + dHalfAcross
    const dMaxAcross = Math.max(dMinAcross, SQUARE_HALF_LIMIT - dHalfAcross)
    const dAcross = clampVal(bAcross + (rnd() - 0.5) * 0.018, dMinAcross, dMaxAcross)
    const dAlongLim = Math.max(0, SQUARE_HALF_LIMIT - dHalfAlong)
    const dAlong = clampVal(bAlong + (rnd() - 0.5) * 0.018, -dAlongLim, dAlongLim)

    out.push({
      id: 'collapsed-archway',
      part: 'pier-drum',
      shape: 'hexPrism',
      centre: [
        cx + ax * side * dAcross + rx * dAlong,
        floorY + baseH + dHy - 0.004,
        cz + az * side * dAcross + rz * dAlong,
      ],
      size: [drumR * 2, drumH, drumR * 2],
      rotation: drumRot,
      material: 'basalt',
      square,
    })

    // Snapped-off tilted cap segment sitting slightly offset on top.
    const capR = pierR * (0.82 + rnd() * 0.08)
    const capTilt = randRange(rnd, cfg.pierCapTilt)
    const capAz = rnd() * Math.PI * 2
    const capRot: [number, number, number] = [
      Math.cos(capAz) * capTilt,
      rnd() * Math.PI * 2,
      Math.sin(capAz) * capTilt,
    ]
    const [cHx, , cHz] = hexHalfExtents([capR * 2, capH, capR * 2], capRot)
    const cHalfAcross = alongX ? cHx : cHz
    const cHalfAlong = alongX ? cHz : cHx
    const cMinAcross = ARCH_PASSAGE_CLEARANCE + cHalfAcross
    const cMaxAcross = Math.max(cMinAcross, SQUARE_HALF_LIMIT - cHalfAcross)
    const cAcross = clampVal(dAcross + (rnd() - 0.5) * 0.032, cMinAcross, cMaxAcross)
    const cAlongLim = Math.max(0, SQUARE_HALF_LIMIT - cHalfAlong)
    const cAlong = clampVal(dAlong + (rnd() - 0.5) * 0.032, -cAlongLim, cAlongLim)

    out.push({
      id: 'collapsed-archway',
      part: 'pier-cap',
      shape: 'hexPrism',
      centre: [
        cx + ax * side * cAcross + rx * cAlong,
        floorY + baseH + drumH + capH * 0.5 - 0.008,
        cz + az * side * cAcross + rz * cAlong,
      ],
      size: [capR * 2, capH, capR * 2],
      rotation: capRot,
      material: 'basalt',
      square,
    })

    // One half of the fallen arch lintel lying along this pier's side of the passage.
    const lintelD = cfg.lintelRadius * 2
    const lintelLen = randRange(rnd, cfg.lintelLength)
    const lintelYaw = (alongX ? Math.PI * 0.5 : 0) + (rnd() - 0.5) * 0.2
    const lintelRot: [number, number, number] = [0, lintelYaw, Math.PI * 0.5]
    const [lHx, lHy, lHz] = hexHalfExtents([lintelD, lintelLen, lintelD], lintelRot)
    const lHalfAcross = alongX ? lHx : lHz
    const lHalfAlong = alongX ? lHz : lHx
    const lMinAcross = ARCH_PASSAGE_CLEARANCE + lHalfAcross
    const lMaxAcross = Math.max(lMinAcross, SQUARE_HALF_LIMIT - lHalfAcross)
    const lAcross = lMinAcross + rnd() * (lMaxAcross - lMinAcross)
    const lAlongLim = Math.max(0, SQUARE_HALF_LIMIT - lHalfAlong)
    const lAlong = (rnd() * 2 - 1) * lAlongLim

    out.push({
      id: 'collapsed-archway',
      part: 'lintel',
      shape: 'hexPrism',
      centre: [cx + ax * side * lAcross + rx * lAlong, floorY + lHy, cz + az * side * lAcross + rz * lAlong],
      size: [lintelD, lintelLen, lintelD],
      rotation: lintelRot,
      material: 'basalt',
      square,
    })
  }

  // Fallen column chunks clustered at the pier feet, outside the passage clearance.
  const stoneCount = randInt(rnd, cfg.fallenStones)
  for (let i = 0; i < stoneCount; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const d = randRange(rnd, cfg.stoneSize)
    const len = d * randRange(rnd, cfg.stoneLengthScale)
    const yaw = rnd() * Math.PI * 2
    const stoneRot: [number, number, number] = [
      (rnd() * 2 - 1) * cfg.stoneTilt,
      yaw,
      Math.PI * 0.5 + (rnd() * 2 - 1) * cfg.stoneTilt,
    ]
    const [sHx, sHy, sHz] = hexHalfExtents([d, len, d], stoneRot)
    const sHalfAcross = alongX ? sHx : sHz
    const sHalfAlong = alongX ? sHz : sHx

    const minAcross = ARCH_PASSAGE_CLEARANCE + sHalfAcross
    const maxAcross = Math.max(minAcross, SQUARE_HALF_LIMIT - sHalfAcross)
    const acrossDist = minAcross + rnd() * (maxAcross - minAcross)
    const alongLim = Math.max(0.02, SQUARE_HALF_LIMIT - sHalfAlong - 0.02)
    const alongOff = clampVal(pierBaseAlongs[side] + (rnd() - rnd()) * alongLim, -alongLim, alongLim)

    out.push({
      id: 'collapsed-archway',
      part: 'fallen-stone',
      shape: 'hexPrism',
      centre: [
        cx + ax * side * acrossDist + rx * alongOff,
        floorY + sHy,
        cz + az * side * acrossDist + rz * alongOff,
      ],
      size: [d, len, d],
      rotation: stoneRot,
      material: 'basalt',
      square,
    })
  }
}

function tubeBounds(
  pts: readonly [number, number, number][],
  tubeR: number,
): { centre: [number, number, number]; size: [number, number, number] } {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const [px, py, pz] of pts) {
    minX = Math.min(minX, px)
    maxX = Math.max(maxX, px)
    minY = Math.min(minY, py)
    maxY = Math.max(maxY, py)
    minZ = Math.min(minZ, pz)
    maxZ = Math.max(maxZ, pz)
  }
  const pad = tubeR * 2
  return {
    centre: [(minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5],
    size: [maxX - minX + pad, maxY - minY + pad, maxZ - minZ + pad],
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
  const capDiam = cfg.columnRadius * 2 * cfg.topCapScale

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

    // Lighter cut top disc aligned to the hex prism vertices so columns read against shadow.
    out.push({
      id: 'rotating-column-ring',
      part: 'column-top',
      shape: 'disc',
      centre: [cx + ox, floorY + h + 0.002, cz + oz],
      size: [capDiam, 0, capDiam],
      rotation: [0, angle + Math.PI / 6, 0],
      material: 'stoneCut',
      square,
      segments: 6,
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
    glow: Math.min(0.35, cfg.grooveGlow),
  })

  // Two curved gold arrows just inside the column ring, both pointing the same way round.
  const arrowY = floorY + FLOOR_RING_LIFT
  const arrowTubeR = cfg.arrowWidth * 0.5
  const arrowGlow = Math.min(0.35, cfg.arrowGlow)
  const maxArrowR = Math.max(0.06, ringR - cfg.columnRadius - cfg.arrowHeadWidth - arrowTubeR - 0.015)
  const arrowR = Math.min(cfg.arrowRadius, maxArrowR)
  const arcRad = (cfg.arrowArcDegrees * Math.PI) / 180
  const arrowBaseAngle = baseAngle + Math.PI / Math.max(1, cfg.count)
  const arcSamples = 16
  const dir = 1

  for (let aIdx = 0; aIdx < 2; aIdx++) {
    const startA = arrowBaseAngle + aIdx * Math.PI
    const arcPts: [number, number, number][] = []
    for (let s = 0; s <= arcSamples; s++) {
      const a = startA + dir * (s / arcSamples) * arcRad
      arcPts.push([cx + Math.cos(a) * arrowR, arrowY, cz + Math.sin(a) * arrowR])
    }
    const arcBox = tubeBounds(arcPts, arrowTubeR)
    out.push({
      id: 'rotating-column-ring',
      part: 'arrow-arc',
      shape: 'tube',
      centre: arcBox.centre,
      size: arcBox.size,
      rotation: [0, 0, 0],
      material: 'gold',
      square,
      points: arcPts,
      tubeRadius: arrowTubeR,
      glow: arrowGlow,
    })

    const tipA = startA + dir * arcRad
    const tip: [number, number, number] = [cx + Math.cos(tipA) * arrowR, arrowY, cz + Math.sin(tipA) * arrowR]
    const tx = -Math.sin(tipA) * dir
    const tz = Math.cos(tipA) * dir
    const rx = Math.cos(tipA)
    const rz = Math.sin(tipA)
    const barbOut: [number, number, number] = [
      tip[0] - tx * cfg.arrowHeadLength + rx * cfg.arrowHeadWidth,
      arrowY,
      tip[2] - tz * cfg.arrowHeadLength + rz * cfg.arrowHeadWidth,
    ]
    const barbIn: [number, number, number] = [
      tip[0] - tx * cfg.arrowHeadLength - rx * cfg.arrowHeadWidth,
      arrowY,
      tip[2] - tz * cfg.arrowHeadLength - rz * cfg.arrowHeadWidth,
    ]
    const midOut: [number, number, number] = [
      lerp(barbOut[0], tip[0], 0.72),
      arrowY,
      lerp(barbOut[2], tip[2], 0.72),
    ]
    const midIn: [number, number, number] = [
      lerp(barbIn[0], tip[0], 0.72),
      arrowY,
      lerp(barbIn[2], tip[2], 0.72),
    ]
    const headPts: [number, number, number][] = [barbOut, midOut, tip, midIn, barbIn]
    const headBox = tubeBounds(headPts, arrowTubeR)
    out.push({
      id: 'rotating-column-ring',
      part: 'arrow-head',
      shape: 'tube',
      centre: headBox.centre,
      size: headBox.size,
      rotation: [0, 0, 0],
      material: 'gold',
      square,
      points: headPts,
      tubeRadius: arrowTubeR,
      glow: arrowGlow,
    })
  }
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

function splitInscriptionLines(text: string, lineCount: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0 || lineCount <= 1) return words.length > 0 ? [words.join(' ')] : []
  if (words.length <= lineCount) return words

  const lines: string[] = []
  let start = 0
  for (let i = 0; i < lineCount; i++) {
    const remainingLines = lineCount - i
    if (remainingLines === 1) {
      lines.push(words.slice(start).join(' '))
      break
    }
    const remainingText = words.slice(start).join(' ')
    const targetLen = remainingText.length / remainingLines
    let bestEnd = start + 1
    let bestDiff = Infinity
    const maxEnd = words.length - (remainingLines - 1)
    for (let end = start + 1; end <= maxEnd; end++) {
      const diff = Math.abs(words.slice(start, end).join(' ').length - targetLen)
      if (diff < bestDiff) {
        bestDiff = diff
        bestEnd = end
      }
    }
    lines.push(words.slice(start, bestEnd).join(' '))
    start = bestEnd
  }
  return lines
}

function layoutShrineToThils(
  cfg: ShrineToThilsConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  entrySide: Plan['entrySide'],
  rnd: () => number,
  out: PropSpec[],
): void {
  const SHRINE_HALF_LIMIT = 0.48
  const degToRad = Math.PI / 180
  const shrineBaseY = floorY + SHRINE_BASE_HEIGHT
  const footY = floorY + map3dData.heights.floorJitter

  // Local basis in XZ: forward points toward entrySide, right points left-to-right when viewed from entrySide.
  const [fx, fz, rx, rz] =
    entrySide === 'north'
      ? [0, -1, -1, 0]
      : entrySide === 'east'
        ? [1, 0, 0, -1]
        : entrySide === 'west'
          ? [-1, 0, 0, 1]
          : [0, 1, 1, 0]

  const toOffset = (along: number, forward: number): [number, number] => [
    rx * along + fx * forward,
    rz * along + fz * forward,
  ]

  const clampOffset = (ox: number, oz: number, radius: number): [number, number] => {
    const lim = Math.max(0, SHRINE_HALF_LIMIT - radius)
    let x = clamp(ox, -lim, lim)
    let z = clamp(oz, -lim, lim)
    const d = Math.hypot(x, z)
    if (d > lim && d > 1e-6) {
      const s = lim / d
      x *= s
      z *= s
    }
    return [x, z]
  }

  const boxHalfExtents = (
    size: readonly [number, number, number],
    rot: readonly [number, number, number],
  ): [number, number, number] => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
    const e = m.elements
    const hx = size[0] * 0.5
    const hy = size[1] * 0.5
    const hz = size[2] * 0.5
    return [
      Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
      Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
      Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
    ]
  }

  const ellipsoidHalfExtents = (
    size: readonly [number, number, number],
    rot: readonly [number, number, number],
  ): [number, number, number] => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
    const e = m.elements
    const hx = size[0] * 0.5
    const hy = size[1] * 0.5
    const hz = size[2] * 0.5
    return [
      Math.hypot(e[0] * hx, e[4] * hy, e[8] * hz),
      Math.hypot(e[1] * hx, e[5] * hy, e[9] * hz),
      Math.hypot(e[2] * hx, e[6] * hy, e[10] * hz),
    ]
  }

  const coneHalfBounds = (
    size: readonly [number, number, number],
    rot: readonly [number, number, number],
  ): { hx: number; hz: number; minY: number; maxY: number } => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
    const e = m.elements
    const r = Math.max(size[0], size[2]) * 0.5
    const h = size[1]
    const hx = 0.5 * h * Math.abs(e[4]) + r * Math.hypot(e[0], e[8])
    const hz = 0.5 * h * Math.abs(e[6]) + r * Math.hypot(e[2], e[10])
    const tipY = 0.5 * h * e[5]
    const baseMidY = -0.5 * h * e[5]
    const baseRadY = r * Math.hypot(e[1], e[9])
    return {
      hx,
      hz,
      minY: Math.min(tipY, baseMidY - baseRadY),
      maxY: Math.max(tipY, baseMidY + baseRadY),
    }
  }

  // Hand-piled cairn of tilted, offset, non-smoothly tapering basalt stones.
  const cairnBack = 0.06
  const stoneCount = Math.max(2, randInt(rnd, cfg.cairnStones))
  const rBottom = Math.max(cfg.cairnRadius[0], cfg.cairnRadius[1])
  const rTop = Math.min(cfg.cairnRadius[0], cfg.cairnRadius[1])

  const radii: number[] = [rBottom]
  const topTargetLo = rTop * 0.9
  const topTargetHi = rTop * 1.2
  for (let i = 1; i < stoneCount; i++) {
    const rem = stoneCount - 1 - i
    const stepLo = radii[i - 1] * 0.75
    const stepHi = radii[i - 1] * 0.95
    const reachLo = topTargetLo / Math.pow(0.95, rem)
    const reachHi = topTargetHi / Math.pow(0.75, rem)
    const lo = Math.max(stepLo, reachLo)
    const hi = Math.min(stepHi, reachHi)
    radii.push(lo <= hi ? lerp(lo, hi, rnd()) : lerp(stepLo, stepHi, rnd()))
  }

  interface StoneDraft {
    along: number
    forward: number
    ox: number
    oz: number
    r: number
    hRaw: number
    yaw: number
    qStone: THREE.Quaternion
    rot: [number, number, number]
    up: [number, number, number]
    color: RgbColor
  }

  const drafts: StoneDraft[] = []
  let prevAlong = 0
  let prevForward = -cairnBack

  for (let i = 0; i < stoneCount; i++) {
    const r = radii[i]
    const hRaw = randRange(rnd, cfg.cairnStoneHeight)
    // Hex stones repeat every 60 degrees, so a +-30 degree yaw covers every look and keeps the Euler angles small.
    const yaw = (rnd() - 0.5) * (Math.PI / 3)
    const tiltRad = randRange(rnd, cfg.cairnTilt) * degToRad
    const tiltAxisAngle = rnd() * Math.PI * 2
    const tiltAxis = new THREE.Vector3(Math.cos(tiltAxisAngle), 0, Math.sin(tiltAxisAngle))
    const qTilt = new THREE.Quaternion().setFromAxisAngle(tiltAxis, tiltRad)
    const qYaw = new THREE.Quaternion().setFromAxisAngle(WORLD_UP, yaw)
    const qStone = qTilt.multiply(qYaw)
    const e = new THREE.Euler().setFromQuaternion(qStone, 'XYZ')
    const rot: [number, number, number] = [e.x, e.y, e.z]
    const upVec = new THREE.Vector3(0, 1, 0).applyQuaternion(qStone).normalize()
    const up: [number, number, number] = [upVec.x, upVec.y, upVec.z]

    const [hx, , hz] = hexHalfExtents([r * 2, hRaw, r * 2], rot)
    const boundX = Math.max(hx, r) + 0.01
    const boundZ = Math.max(hz, r) + 0.01

    let along = 0
    let forward = -cairnBack
    let ox: number
    let oz: number

    if (i === 0) {
      const [rawOx, rawOz] = toOffset(along, forward)
      ;[ox, oz] = clampOffset(rawOx, rawOz, Math.max(boundX, boundZ))
      along = rx * ox + rz * oz
      forward = fx * ox + fz * oz
    } else {
      const stepD = randRange(rnd, cfg.cairnOffset)
      const startA = rnd() * Math.PI * 2
      const maxAxisR = Math.min(rBottom * 0.44, radii[i - 1] * 0.8 + 0.05)
      let foundStep = false
      ox = 0
      oz = 0
      for (let s = 0; s < 24; s++) {
        const a = startA + (s / 24) * Math.PI * 2
        const candAlong = prevAlong + Math.cos(a) * stepD
        const candForward = prevForward + Math.sin(a) * stepD
        const [cOx, cOz] = toOffset(candAlong, candForward)
        if (Math.abs(cOx) + boundX > SHRINE_HALF_LIMIT || Math.abs(cOz) + boundZ > SHRINE_HALF_LIMIT) continue
        if (Math.hypot(candAlong, candForward + cairnBack) > maxAxisR) continue
        along = candAlong
        forward = candForward
        ox = cOx
        oz = cOz
        foundStep = true
        break
      }
      if (!foundStep) {
        const toCenterA = Math.atan2(-cairnBack - prevForward, -prevAlong)
        along = prevAlong + Math.cos(toCenterA) * stepD
        forward = prevForward + Math.sin(toCenterA) * stepD
        const [rawOx, rawOz] = toOffset(along, forward)
        ;[ox, oz] = clampOffset(rawOx, rawOz, Math.max(boundX, boundZ))
        along = rx * ox + rz * oz
        forward = fx * ox + fz * oz
      }
    }

    let stoneColor: RgbColor = SHRINE_STONE_COLOR
    if (i > 0 && i < stoneCount - 1) {
      const tone = randRange(rnd, cfg.cairnTone)
      stoneColor = [
        clamp(SHRINE_STONE_COLOR[0] * tone, 0, 1),
        clamp(SHRINE_STONE_COLOR[1] * tone, 0, 1),
        clamp(SHRINE_STONE_COLOR[2] * tone, 0, 1),
      ]
    }

    drafts.push({ along, forward, ox, oz, r, hRaw, yaw, qStone, rot, up, color: stoneColor })
    prevAlong = along
    prevForward = forward
  }

  const maxStoneTopY = floorY + cfg.maxHeight - 0.13
  const computeHeights = (scale: number) => {
    const placed: { centreY: number; h: number; hy: number; topCentreY: number }[] = []
    for (let i = 0; i < stoneCount; i++) {
      const d = drafts[i]
      const h = d.hRaw * scale
      const [, hy] = hexHalfExtents([d.r * 2, h, d.r * 2], d.rot)
      let centreY: number
      if (i === 0) {
        centreY = shrineBaseY + hy
      } else {
        const prevD = drafts[i - 1]
        const prevP = placed[i - 1]
        const prevTopX = prevD.ox + prevD.up[0] * (prevP.h * 0.5)
        const prevTopZ = prevD.oz + prevD.up[2] * (prevP.h * 0.5)
        const planeY =
          prevP.topCentreY -
          (prevD.up[0] * (d.ox - prevTopX) + prevD.up[2] * (d.oz - prevTopZ)) / prevD.up[1]
        centreY = Math.max(shrineBaseY + hy, planeY + d.up[1] * (h * 0.5) - 0.004)
      }
      placed.push({
        centreY,
        h,
        hy,
        topCentreY: centreY + d.up[1] * (h * 0.5),
      })
    }
    return placed
  }

  let placedHeights = computeHeights(1)
  const peakTop = Math.max(...placedHeights.map((p) => p.centreY + p.hy))
  if (peakTop > maxStoneTopY) {
    const excess = peakTop - maxStoneTopY
    const sumRaw = drafts.reduce((acc, d) => acc + d.hRaw, 0)
    const scale1 = clamp((sumRaw - excess) / Math.max(0.05, sumRaw), 0.55, 1)
    placedHeights = computeHeights(scale1)
    const peak2 = Math.max(...placedHeights.map((p) => p.centreY + p.hy))
    if (peak2 > maxStoneTopY) {
      const scale2 = clamp(
        scale1 * ((maxStoneTopY - shrineBaseY) / Math.max(0.05, peak2 - shrineBaseY)),
        0.45,
        1,
      )
      placedHeights = computeHeights(scale2)
    }
  }

  interface PlacedStone {
    along: number
    forward: number
    ox: number
    oz: number
    r: number
    h: number
    topCentreX: number
    topCentreY: number
    topCentreZ: number
    topY: number
    yaw: number
    qStone: THREE.Quaternion
    up: [number, number, number]
  }

  const stones: PlacedStone[] = []
  const qHexAlign = new THREE.Quaternion().setFromAxisAngle(WORLD_UP, Math.PI / 6)

  for (let i = 0; i < stoneCount; i++) {
    const d = drafts[i]
    const p = placedHeights[i]
    const topCentreX = d.ox + d.up[0] * (p.h * 0.5)
    const topCentreY = p.topCentreY
    const topCentreZ = d.oz + d.up[2] * (p.h * 0.5)

    out.push({
      id: 'shrine-to-thils',
      part: i === 0 ? 'base-tier' : i === stoneCount - 1 ? 'top-tier' : 'cairn-stone',
      shape: 'hexPrism',
      centre: [cx + d.ox, p.centreY, cz + d.oz],
      size: [d.r * 2, p.h, d.r * 2],
      rotation: d.rot,
      material: 'basalt',
      color: d.color,
      square,
    })

    // Pale worn top rim along the upper hex edge of each stone so stacked tiers separate against dark basalt.
    const rimOuterR = Math.min(
      d.r * 0.94,
      SHRINE_HALF_LIMIT - Math.abs(topCentreX) - 0.002,
      SHRINE_HALF_LIMIT - Math.abs(topCentreZ) - 0.002,
    )
    const rimInnerR = rimOuterR * 0.72
    const qRim = d.qStone.clone().multiply(qHexAlign)
    const rimEuler = new THREE.Euler().setFromQuaternion(qRim, 'XYZ')
    const rimTone = i === 0 || i === stoneCount - 1 ? 1.24 : 1.18
    const rimColor: RgbColor = [
      clamp(d.color[0] * rimTone, 0, 1),
      clamp(d.color[1] * rimTone, 0, 1),
      clamp(d.color[2] * rimTone * 0.98, 0, 1),
    ]
    out.push({
      id: 'shrine-to-thils',
      part: 'stone-rim',
      shape: 'ring',
      centre: [
        cx + topCentreX + d.up[0] * 0.001,
        topCentreY + d.up[1] * 0.001,
        cz + topCentreZ + d.up[2] * 0.001,
      ],
      size: [rimOuterR * 2, 0, rimOuterR * 2],
      rotation: [rimEuler.x, rimEuler.y, rimEuler.z],
      material: 'stoneCut',
      color: rimColor,
      innerRadius: rimInnerR,
      segments: 6,
      square,
    })

    stones.push({
      along: d.along,
      forward: d.forward,
      ox: d.ox,
      oz: d.oz,
      r: d.r,
      h: p.h,
      topCentreX,
      topCentreY,
      topCentreZ,
      topY: topCentreY,
      yaw: d.yaw,
      qStone: d.qStone,
      up: d.up,
    })
  }

  const stoneTopY = (s: PlacedStone, ox: number, oz: number): number =>
    s.topCentreY - (s.up[0] * (ox - s.topCentreX) + s.up[2] * (oz - s.topCentreZ)) / s.up[1]

  // Flat spiral-marked offering stone at the foot facing entrySide (front-left).
  const spiralStoneR = 0.085
  const spiralStoneH = 0.045
  const spiralAlong = -0.13
  const spiralForward = 0.24
  const [spRawOx, spRawOz] = toOffset(spiralAlong, spiralForward)
  const [spOx, spOz] = clampOffset(spRawOx, spRawOz, spiralStoneR)
  const spiralStoneTopY = shrineBaseY + spiralStoneH

  out.push({
    id: 'shrine-to-thils',
    part: 'spiral-stone',
    shape: 'hexPrism',
    centre: [cx + spOx, shrineBaseY + spiralStoneH * 0.5, cz + spOz],
    size: [spiralStoneR * 2, spiralStoneH, spiralStoneR * 2],
    rotation: [0, rnd() * Math.PI * 2, 0],
    material: 'basalt',
    color: SHRINE_STONE_COLOR,
    square,
  })

  const spiralTubeR = 0.004
  const spiralTurns = 2.5
  const spiralSteps = 44
  const rStart = 0.012
  const rEnd = spiralStoneR * 0.72
  const spiralY = spiralStoneTopY + spiralTubeR * 0.6
  const spiralBaseAngle = rnd() * Math.PI * 2
  const spiralPoints: [number, number, number][] = []
  for (let i = 0; i <= spiralSteps; i++) {
    const t = i / spiralSteps
    const a = spiralBaseAngle + t * spiralTurns * Math.PI * 2
    const sr = lerp(rStart, rEnd, t)
    spiralPoints.push([cx + spOx + Math.cos(a) * sr, spiralY, cz + spOz + Math.sin(a) * sr])
  }
  out.push({
    id: 'shrine-to-thils',
    part: 'spiral',
    shape: 'tube',
    centre: [cx + spOx, spiralY, cz + spOz],
    size: [rEnd * 2 + spiralTubeR * 2, spiralTubeR * 2, rEnd * 2 + spiralTubeR * 2],
    rotation: [0, 0, 0],
    material: 'gold',
    square,
    points: spiralPoints,
    tubeRadius: spiralTubeR,
    glow: cfg.spiralGlow,
    roughness: cfg.spiralRoughness,
  })

  // Brass placard leaning against the base stone on the entrySide (front-right, balancing the spiral stone).
  const [placardW, placardH, placardT] = cfg.placardSize
  const tilt = cfg.placardTilt
  const halfV = 0.5 * (placardH * Math.cos(tilt) + placardT * Math.sin(tilt))
  const halfDepth = 0.5 * (placardT * Math.cos(tilt) + placardH * Math.sin(tilt))
  const placardAlong = 0.12
  const placardForward =
    -cairnBack + Math.sqrt(Math.max(0.04, (rBottom * 0.866) ** 2 - placardAlong ** 2)) + halfDepth * 0.75
  const [plOx, plOz] = toOffset(placardAlong, placardForward)
  const insetW = placardW * 0.76
  const insetH = placardH * 0.7
  const insetT = 0.004
  const placardFace: {
    size: [number, number, number]
    insetSize: [number, number, number]
    rot: [number, number, number]
    normal: [number, number, number]
  } =
    entrySide === 'north'
      ? {
          size: [placardW, placardH, placardT],
          insetSize: [insetW, insetH, insetT],
          rot: [tilt, 0, 0],
          normal: [0, Math.sin(tilt), -Math.cos(tilt)],
        }
      : entrySide === 'east'
        ? {
            size: [placardT, placardH, placardW],
            insetSize: [insetT, insetH, insetW],
            rot: [0, 0, tilt],
            normal: [Math.cos(tilt), Math.sin(tilt), 0],
          }
        : entrySide === 'west'
          ? {
              size: [placardT, placardH, placardW],
              insetSize: [insetT, insetH, insetW],
              rot: [0, 0, -tilt],
              normal: [-Math.cos(tilt), Math.sin(tilt), 0],
            }
          : {
              size: [placardW, placardH, placardT],
              insetSize: [insetW, insetH, insetT],
              rot: [-tilt, 0, 0],
              normal: [0, Math.sin(tilt), Math.cos(tilt)],
            }

  const placardCy = shrineBaseY + halfV
  out.push({
    id: 'shrine-to-thils',
    part: 'placard',
    shape: 'box',
    centre: [cx + plOx, placardCy, cz + plOz],
    size: placardFace.size,
    rotation: placardFace.rot,
    material: 'brass',
    square,
  })

  const insetOffset = placardT * 0.5 + 0.0012
  out.push({
    id: 'shrine-to-thils',
    part: 'placard-inset',
    shape: 'box',
    centre: [
      cx + plOx + placardFace.normal[0] * insetOffset,
      placardCy + placardFace.normal[1] * insetOffset,
      cz + plOz + placardFace.normal[2] * insetOffset,
    ],
    size: placardFace.insetSize,
    rotation: placardFace.rot,
    material: 'brass',
    square,
    color: PLACARD_INSET_COLOR,
  })

  // Exclusion zone in front so floor candles, wax pools, flowers, offerings, and loose petals stay clear of prayer lines and front markers.
  const inFrontExclusion = (along: number, forward: number, pad: number): boolean => {
    if (forward >= 0.33 - pad && Math.abs(along) <= 0.19 + pad) return true
    if (Math.hypot(along - spiralAlong, forward - spiralForward) <= spiralStoneR + pad) return true
    if (
      forward >= placardForward - halfDepth - pad &&
      forward <= placardForward + halfDepth + pad &&
      along >= placardAlong - placardW * 0.5 - pad &&
      along <= placardAlong + placardW * 0.5 + pad
    ) {
      return true
    }
    return false
  }

  const insideBaseStone = (ox: number, oz: number, pad: number): boolean =>
    Math.hypot(ox - stones[0].ox, oz - stones[0].oz) < stones[0].r + pad

  // Candles on lower cairn ledges and at the foot, with wax pools, drip runs, and flames.
  const flameH = 0.028
  const flameR = cfg.candleRadius * 0.55
  const dripPoolH = cfg.dripPoolHeight
  const dripOuterR = cfg.dripPoolRadius
  const dripInnerR = cfg.candleRadius * 0.85
  let maxFlameTop = stones[stoneCount - 1].topY
  const placedCandles: { x: number; y: number; z: number }[] = []

  const addCandle = (ox: number, baseY: number, oz: number, maxCandleTop: number) => {
    const rawH = randRange(rnd, cfg.candleHeight)
    const ch = Math.max(0.035, Math.min(rawH, maxCandleTop - baseY - flameH))
    const candleTopY = baseY + ch
    const [cxOff, czOff] = clampOffset(ox, oz, Math.max(cfg.candleRadius, dripOuterR))

    out.push({
      id: 'shrine-to-thils',
      part: 'drip',
      shape: 'ring',
      centre: [cx + cxOff, Math.max(floorY + dripPoolH * 0.5, baseY + dripPoolH * 0.5 - 0.002), cz + czOff],
      size: [dripOuterR * 2, dripPoolH, dripOuterR * 2],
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
      centre: [cx + cxOff, baseY + ch * 0.5, cz + czOff],
      size: [cfg.candleRadius * 2, ch, cfg.candleRadius * 2],
      rotation: [0, 0, 0],
      material: 'wax',
      square,
    })

    const runCount = randInt(rnd, cfg.dripRuns)
    const baseRunAngle = rnd() * Math.PI * 2
    for (let d = 0; d < runCount; d++) {
      const runAngle = baseRunAngle + (d / Math.max(1, runCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
      const runR = randRange(rnd, cfg.dripRunRadius)
      const runLen = ch * (0.45 + rnd() * 0.42)
      const runDist = cfg.candleRadius * 0.92
      const runTopY = candleTopY - 0.003
      const runCentreY = Math.max(baseY + runLen * 0.5, runTopY - runLen * 0.5)
      out.push({
        id: 'shrine-to-thils',
        part: 'drip-run',
        shape: 'cone',
        centre: [cx + cxOff + Math.cos(runAngle) * runDist, runCentreY, cz + czOff + Math.sin(runAngle) * runDist],
        size: [runR * 2, runLen, runR * 2],
        rotation: [Math.PI, 0, 0],
        material: 'wax',
        square,
        segments: 8,
      })
    }

    const flameTop = candleTopY + flameH
    maxFlameTop = Math.max(maxFlameTop, flameTop)
    out.push({
      id: 'shrine-to-thils',
      part: 'flame',
      shape: 'cone',
      centre: [cx + cxOff, candleTopY + flameH * 0.5, cz + czOff],
      size: [flameR * 2, flameH, flameR * 2],
      rotation: [0, 0, 0],
      material: 'flame',
      square,
      color: cfg.flameColor,
      glow: cfg.flameGlow,
    })

    placedCandles.push({ x: cx + cxOff, y: baseY, z: cz + czOff })
  }

  const maxPropTop = floorY + cfg.maxHeight - 0.015
  const ledgeCandleCount = Math.min(stoneCount - 1, Math.ceil(cfg.candles * 0.6))
  let skippedLedgeCandles = 0
  for (let i = 0; i < ledgeCandleCount; i++) {
    const lower = stones[i]
    const upper = stones[i + 1]
    let bestAlong = lower.along + lower.r * 0.72
    let bestForward = lower.forward
    let bestClearance = -Infinity
    const startA = rnd() * Math.PI * 2
    for (let s = 0; s < 16; s++) {
      const a = startA + (s / 16) * Math.PI * 2
      const rEdge = lower.r * 0.85
      const candAlong = lower.along + Math.cos(a) * (rEdge - cfg.candleRadius * 0.55)
      const candForward = lower.forward + Math.sin(a) * (rEdge - cfg.candleRadius * 0.55)
      if (i === 0 && inFrontExclusion(candAlong, candForward, cfg.candleRadius)) continue
      const [cOx, cOz] = toOffset(candAlong, candForward)
      if (Math.abs(cOx) + dripOuterR > SHRINE_HALF_LIMIT || Math.abs(cOz) + dripOuterR > SHRINE_HALF_LIMIT) continue
      const nearCandle = placedCandles.some(
        (pc) => Math.hypot(cx + cOx - pc.x, cz + cOz - pc.z) < cfg.candleRadius * 2.5,
      )
      if (nearCandle) continue
      const distFromUpper = Math.hypot(candAlong - upper.along, candForward - upper.forward) - upper.r
      if (distFromUpper > bestClearance) {
        bestClearance = distFromUpper
        bestAlong = candAlong
        bestForward = candForward
      }
    }
    // A candle tucked under the next stone up would show only its flame, so skip ledges with no clear room.
    if (bestClearance < cfg.candleRadius) {
      skippedLedgeCandles++
      continue
    }
    const [rawCOx, rawCOz] = toOffset(bestAlong, bestForward)
    const [cOx, cOz] = clampOffset(rawCOx, rawCOz, Math.max(cfg.candleRadius, dripOuterR))
    const cY = Math.max(floorY + 0.01, stoneTopY(lower, cOx, cOz) - 0.003)
    addCandle(cOx, cY, cOz, maxPropTop)
  }

  const footCandleCount = Math.max(0, cfg.candles - ledgeCandleCount) + skippedLedgeCandles
  const footCandleBaseAngle = rnd() * Math.PI * 2
  for (let i = 0; i < footCandleCount; i++) {
    let placed = false
    for (let t = 0; t < 32; t++) {
      const a = footCandleBaseAngle + ((i + t * 0.25) / Math.max(1, footCandleCount)) * Math.PI * 2
      const rFoot = 0.385 + rnd() * 0.03
      const candAlong = Math.cos(a) * rFoot
      const candForward = Math.sin(a) * rFoot
      if (inFrontExclusion(candAlong, candForward, dripOuterR)) continue
      const [cOx, cOz] = toOffset(candAlong, candForward)
      if (insideBaseStone(cOx, cOz, cfg.candleRadius * 0.8)) continue
      const nearCandle = placedCandles.some(
        (pc) => Math.hypot(cx + cOx - pc.x, cz + cOz - pc.z) < dripOuterR * 2.2,
      )
      if (nearCandle) continue
      addCandle(cOx, footY, cOz, maxPropTop)
      placed = true
      break
    }
    if (!placed) {
      const side = i % 2 === 0 ? -1 : 1
      const [cOx, cOz] = toOffset(side * 0.4, 0.06 + i * 0.07)
      addCandle(cOx, footY, cOz, maxPropTop)
    }
  }

  // Larger irregular wax puddles on the floor near the foot.
  const poolBaseAngle = rnd() * Math.PI * 2
  const poolH = Math.max(0.006, cfg.dripPoolHeight)
  const placedPools: { x: number; z: number }[] = []
  for (let i = 0; i < cfg.waxPools; i++) {
    const rxPool = 0.052 + rnd() * 0.026
    const rzPool = rxPool * (0.68 + rnd() * 0.24)
    const maxR = Math.max(rxPool, rzPool)
    let pOx = 0
    let pOz = 0
    let found = false
    for (let t = 0; t < 32; t++) {
      const a = poolBaseAngle + ((i + t * 0.3) / Math.max(1, cfg.waxPools)) * Math.PI * 2
      const rPool = 0.375 + rnd() * 0.035
      const candAlong = Math.cos(a) * rPool
      const candForward = Math.sin(a) * rPool
      if (inFrontExclusion(candAlong, candForward, maxR)) continue
      const [rawOx, rawOz] = toOffset(candAlong, candForward)
      const [clOx, clOz] = clampOffset(rawOx, rawOz, maxR)
      if (insideBaseStone(clOx, clOz, maxR * 0.4)) continue
      if (placedPools.some((p) => Math.hypot(clOx - p.x, clOz - p.z) < 0.14)) continue
      pOx = clOx
      pOz = clOz
      found = true
      break
    }
    if (!found) {
      const side = i % 2 === 0 ? -1 : 1
      const [rawOx, rawOz] = toOffset(side * 0.39, 0.02 + i * 0.1)
      ;[pOx, pOz] = clampOffset(rawOx, rawOz, maxR)
    }
    placedPools.push({ x: pOx, z: pOz })
    const poolYaw = rnd() * Math.PI * 2
    out.push({
      id: 'shrine-to-thils',
      part: 'wax-pool',
      shape: 'cylinder',
      centre: [cx + pOx, footY + poolH * 0.5, cz + pOz],
      size: [rxPool * 2, poolH, rzPool * 2],
      rotation: [0, poolYaw, 0],
      material: 'wax',
      square,
    })

    const lobeR = rzPool * (0.65 + rnd() * 0.25)
    const lobeAngle = poolYaw + (rnd() - 0.5) * 1.4
    const lobeDist = rxPool * 0.55
    const [lOx, lOz] = clampOffset(pOx + Math.cos(lobeAngle) * lobeDist, pOz + Math.sin(lobeAngle) * lobeDist, lobeR)
    out.push({
      id: 'shrine-to-thils',
      part: 'wax-pool-lobe',
      shape: 'cylinder',
      centre: [cx + lOx, footY + poolH * 0.45, cz + lOz],
      size: [lobeR * 2, poolH * 0.9, lobeR * 1.7],
      rotation: [0, lobeAngle, 0],
      material: 'wax',
      square,
    })
  }

  // Cupped flower blooms upright or leaning outward over ledge edges (petals tilted 30 to 60 deg up from flat),
  // plus short dried stems between stones and loose petals at the foot.
  const flowerPalette = cfg.flowerColors.length > 0 ? cfg.flowerColors : [[0.72, 0.16, 0.14] as RgbColor]
  const placedBlooms: { x: number; y: number; z: number; stoneIdx: number; ox: number; oz: number }[] = []

  interface BloomCandidate {
    ox: number
    y: number
    oz: number
    priority: number
    stoneIdx: number
    leanX: number
    leanZ: number
    overEdge: boolean
  }

  const addBloom = (cand: BloomCandidate, color: RgbColor) => {
    const bloomSpan = randRange(rnd, cfg.flowerSize)
    const bloomR = bloomSpan * 0.5
    const petalCount = 3 + Math.floor(rnd() * 3)
    const petalDiam = bloomSpan * 0.5
    const petalOffset = bloomR * 0.28
    const petalH = 0.006
    const safeMargin = petalOffset + petalDiam * 0.52 + 0.005
    const [bxOff, bzOff] = clampOffset(cand.ox, cand.oz, safeMargin)
    const bx = cx + bxOff
    const bz = cz + bzOff
    const baseSurfaceY = cand.stoneIdx < 0 ? cand.y + 0.014 : cand.y + 0.006

    const leanLen = Math.hypot(cand.leanX, cand.leanZ)
    const leanTiltRad = cand.overEdge
      ? randRange(rnd, [22, 46]) * degToRad
      : cand.stoneIdx === stoneCount - 1
        ? 0
        : randRange(rnd, [0, 14]) * degToRad
    const dirX = leanLen > 1e-6 ? cand.leanX / leanLen : Math.cos(rnd() * Math.PI * 2)
    const dirZ = leanLen > 1e-6 ? cand.leanZ / leanLen : Math.sin(rnd() * Math.PI * 2)
    const bloomUp = new THREE.Vector3(
      dirX * Math.sin(leanTiltRad),
      Math.cos(leanTiltRad),
      dirZ * Math.sin(leanTiltRad),
    ).normalize()
    const qLean = new THREE.Quaternion().setFromUnitVectors(WORLD_UP, bloomUp)
    const bloomRight = new THREE.Vector3(1, 0, 0).applyQuaternion(qLean).normalize()
    const bloomFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(qLean).normalize()

    const baseAngle = rnd() * Math.PI * 2
    const radVec = new THREE.Vector3()
    const tanVec = new THREE.Vector3()
    const petalRad = new THREE.Vector3()
    const petalUp = new THREE.Vector3()
    const basisMat = new THREE.Matrix4()
    const petalEuler = new THREE.Euler()

    for (let p = 0; p < petalCount; p++) {
      const pa = baseAngle + (p / petalCount) * Math.PI * 2 + (rnd() - 0.5) * 0.3
      const cupTilt = randRange(rnd, [30, 60]) * degToRad
      const cosA = Math.cos(pa)
      const sinA = Math.sin(pa)
      radVec.copy(bloomRight).multiplyScalar(cosA).addScaledVector(bloomFwd, sinA).normalize()
      tanVec.copy(bloomRight).multiplyScalar(-sinA).addScaledVector(bloomFwd, cosA).normalize()
      petalRad.copy(radVec).multiplyScalar(Math.cos(cupTilt)).addScaledVector(bloomUp, Math.sin(cupTilt)).normalize()
      petalUp.copy(bloomUp).multiplyScalar(Math.cos(cupTilt)).addScaledVector(radVec, -Math.sin(cupTilt)).normalize()
      basisMat.makeBasis(petalRad, petalUp, tanVec)
      petalEuler.setFromRotationMatrix(basisMat, 'XYZ')

      const petalSize: [number, number, number] = [petalDiam, petalH, petalDiam * 0.82]
      const petalRot: [number, number, number] = [petalEuler.x, petalEuler.y, petalEuler.z]
      const bounds = coneHalfBounds(petalSize, petalRot)
      const maxHx = Math.max(bounds.hx, petalSize[0] * 0.5)
      const maxHz = Math.max(bounds.hz, petalSize[2] * 0.5)
      const minDown = Math.max(-bounds.minY, petalSize[1] * 0.5)
      const maxUp = Math.max(bounds.maxY, petalSize[1] * 0.5)

      const px = clamp(
        bx + petalRad.x * petalOffset + bloomUp.x * 0.004,
        cx - SHRINE_HALF_LIMIT + maxHx,
        cx + SHRINE_HALF_LIMIT - maxHx,
      )
      const pz = clamp(
        bz + petalRad.z * petalOffset + bloomUp.z * 0.004,
        cz - SHRINE_HALF_LIMIT + maxHz,
        cz + SHRINE_HALF_LIMIT - maxHz,
      )
      const py = clamp(
        baseSurfaceY + petalRad.y * petalOffset + bloomUp.y * 0.004,
        floorY + minDown + 0.002,
        maxPropTop - maxUp,
      )

      out.push({
        id: 'shrine-to-thils',
        part: 'flower',
        shape: 'cone',
        centre: [px, py, pz],
        size: petalSize,
        rotation: petalRot,
        material: 'flower',
        square,
        segments: 6,
        color,
      })
    }

    const leafCount = 2 + Math.floor(rnd() * 2)
    const leafLen = bloomSpan * 0.44
    const leafW = bloomSpan * 0.16
    const leafH = 0.003
    const leafOffset = bloomR * 0.55
    for (let l = 0; l < leafCount; l++) {
      const la = baseAngle + ((l + 0.5) / leafCount) * Math.PI * 2 + (rnd() - 0.5) * 0.4
      const leafSize: [number, number, number] = [leafLen, leafH, leafW]
      const leafRot: [number, number, number] = [0, -la, 0]
      const [lHx, lHy, lHz] = boxHalfExtents(leafSize, leafRot)
      const lx = clamp(bx + Math.cos(la) * leafOffset, cx - SHRINE_HALF_LIMIT + lHx, cx + SHRINE_HALF_LIMIT - lHx)
      const lz = clamp(bz + Math.sin(la) * leafOffset, cz - SHRINE_HALF_LIMIT + lHz, cz + SHRINE_HALF_LIMIT - lHz)
      const ly = clamp(cand.y + lHy + 0.002, floorY + lHy + 0.001, maxPropTop - lHy)
      out.push({
        id: 'shrine-to-thils',
        part: 'flower-leaf',
        shape: 'box',
        centre: [lx, ly, lz],
        size: leafSize,
        rotation: leafRot,
        material: 'flower',
        square,
        color: FLOWER_LEAF_COLOR,
      })
    }

    placedBlooms.push({ x: bx, y: cand.y, z: bz, stoneIdx: cand.stoneIdx, ox: bxOff, oz: bzOff })
  }

  const bloomCandidates: BloomCandidate[] = []

  // Top stone bloom candidate.
  const topStone = stones[stoneCount - 1]
  const topOx = topStone.ox + (rnd() - 0.5) * 0.025
  const topOz = topStone.oz + (rnd() - 0.5) * 0.025
  bloomCandidates.push({
    ox: topOx,
    y: stoneTopY(topStone, topOx, topOz),
    oz: topOz,
    priority: 0.1,
    stoneIdx: stoneCount - 1,
    leanX: topOx - topStone.ox,
    leanZ: topOz - topStone.oz,
    overEdge: false,
  })

  // Ledge candidates across all intermediate ledges, leaning outward near/over stone edges.
  for (let i = 0; i < stoneCount - 1; i++) {
    const lower = stones[i]
    const upper = stones[i + 1]
    const samples = 16
    const phase = rnd() * Math.PI * 2
    for (let s = 0; s < samples; s++) {
      const a = phase + (s / samples) * Math.PI * 2
      const ledgeR = lerp(upper.r + 0.015, lower.r * 0.98, 0.45 + rnd() * 0.55)
      const candAlong = lower.along + Math.cos(a) * ledgeR
      const candForward = lower.forward + Math.sin(a) * ledgeR
      if (Math.hypot(candAlong - upper.along, candForward - upper.forward) < upper.r + 0.018) continue
      if (i === 0 && inFrontExclusion(candAlong, candForward, 0.03)) continue
      const [cOx, cOz] = toOffset(candAlong, candForward)
      const [leanX, leanZ] = toOffset(Math.cos(a), Math.sin(a))
      bloomCandidates.push({
        ox: cOx,
        y: stoneTopY(lower, cOx, cOz),
        oz: cOz,
        priority: 0.2 + rnd(),
        stoneIdx: i,
        leanX,
        leanZ,
        overEdge: ledgeR >= lower.r * 0.78,
      })
    }
  }

  // Foot candidates around the cairn.
  const footSamples = 24
  const footPhase = rnd() * Math.PI * 2
  for (let s = 0; s < footSamples; s++) {
    const a = footPhase + (s / footSamples) * Math.PI * 2
    const rFoot = 0.37 + rnd() * 0.05
    const candAlong = Math.cos(a) * rFoot
    const candForward = Math.sin(a) * rFoot
    if (inFrontExclusion(candAlong, candForward, 0.04)) continue
    const [cOx, cOz] = toOffset(candAlong, candForward)
    if (insideBaseStone(cOx, cOz, 0.02)) continue
    const [leanX, leanZ] = toOffset(Math.cos(a), Math.sin(a))
    bloomCandidates.push({
      ox: cOx,
      y: footY,
      oz: cOz,
      priority: 0.35 + rnd(),
      stoneIdx: -1,
      leanX,
      leanZ,
      overEdge: false,
    })
  }

  bloomCandidates.sort((a, b) => a.priority - b.priority)

  const tryPlaceBlooms = (minBloomDist: number, minCandleDist: number) => {
    for (const cand of bloomCandidates) {
      if (placedBlooms.length >= cfg.flowers) break
      const wx = cx + cand.ox
      const wz = cz + cand.oz
      const tooCloseBloom = placedBlooms.some(
        (b) => Math.hypot(wx - b.x, cand.y - b.y, wz - b.z) < minBloomDist,
      )
      if (tooCloseBloom) continue
      const tooCloseCandle = placedCandles.some(
        (c) => Math.abs(cand.y - c.y) < 0.06 && Math.hypot(wx - c.x, wz - c.z) < minCandleDist,
      )
      if (tooCloseCandle) continue
      const color = flowerPalette[placedBlooms.length % flowerPalette.length]
      addBloom(cand, color)
    }
  }

  tryPlaceBlooms(0.112, cfg.candleRadius + 0.025)
  if (placedBlooms.length < cfg.flowers) {
    tryPlaceBlooms(0.098, cfg.candleRadius + 0.015)
  }
  if (placedBlooms.length < cfg.flowers) {
    tryPlaceBlooms(0.094, cfg.candleRadius + 0.01)
  }

  // Short dried brown-green stems (thin tubes) tucked between stones and beneath ledge blooms.
  const stemCount = Math.min(7, Math.max(4, stoneCount))
  const clampStemPt = (pt: [number, number, number], rTube: number): [number, number, number] => [
    clamp(pt[0], cx - SHRINE_HALF_LIMIT + rTube, cx + SHRINE_HALF_LIMIT - rTube),
    clamp(pt[1], floorY + rTube + 0.002, maxPropTop - rTube),
    clamp(pt[2], cz - SHRINE_HALF_LIMIT + rTube, cz + SHRINE_HALF_LIMIT - rTube),
  ]
  const ledgeBlooms = placedBlooms.filter((b) => b.stoneIdx >= 0 && b.stoneIdx < stoneCount - 1)
  for (let i = 0; i < stemCount; i++) {
    const stemTubeR = 0.0032 + rnd() * 0.0014
    const sIdx =
      i < ledgeBlooms.length ? ledgeBlooms[i].stoneIdx : i % Math.max(1, stoneCount - 1)
    const lower = stones[sIdx]
    const upper = stones[sIdx + 1]
    const outAngle =
      i < ledgeBlooms.length
        ? Math.atan2(ledgeBlooms[i].oz - lower.oz, ledgeBlooms[i].ox - lower.ox)
        : rnd() * Math.PI * 2
    const dirX = Math.cos(outAngle)
    const dirZ = Math.sin(outAngle)
    const perpX = -dirZ
    const perpZ = dirX
    const curveSign = i % 2 === 0 ? 1 : -1

    const startOx = lerp(upper.ox, lower.ox, 0.35) + dirX * Math.max(0.03, upper.r * 0.72)
    const startOz = lerp(upper.oz, lower.oz, 0.35) + dirZ * Math.max(0.03, upper.r * 0.72)
    const midR = lerp(upper.r * 0.85, lower.r * 0.98, 0.55)
    const midOx = lower.ox + dirX * midR + perpX * curveSign * 0.014
    const midOz = lower.oz + dirZ * midR + perpZ * curveSign * 0.014
    const tipR = lower.r * (0.98 + rnd() * 0.14)
    const tipOx = lower.ox + dirX * tipR + perpX * curveSign * 0.022
    const tipOz = lower.oz + dirZ * tipR + perpZ * curveSign * 0.022

    const startY = stoneTopY(lower, startOx, startOz) + stemTubeR
    const midY = stoneTopY(lower, midOx, midOz) + stemTubeR * 1.4
    const tipY = stoneTopY(lower, tipOx, tipOz) - 0.008 - rnd() * 0.01

    const stemPts: [number, number, number][] = [
      clampStemPt([cx + startOx, startY, cz + startOz], stemTubeR),
      clampStemPt([cx + midOx, midY, cz + midOz], stemTubeR),
      clampStemPt([cx + tipOx, tipY, cz + tipOz], stemTubeR),
    ]
    const stemBox = tubeBounds(stemPts, stemTubeR)
    const shade = 0.9 + rnd() * 0.25
    const stemColor: RgbColor = [
      clamp(0.34 * shade, 0, 1),
      clamp(0.35 * shade, 0, 1),
      clamp(0.17 * shade, 0, 1),
    ]
    out.push({
      id: 'shrine-to-thils',
      part: 'flower-stem',
      shape: 'tube',
      centre: stemBox.centre,
      size: stemBox.size,
      rotation: [0, 0, 0],
      material: 'flower',
      color: stemColor,
      points: stemPts,
      tubeRadius: stemTubeR,
      square,
    })
  }

  // Loose petals scattered on the floor around the foot.
  const petalStartAngle = rnd() * Math.PI * 2
  for (let i = 0; i < cfg.petals; i++) {
    let pAlong = 0
    let pForward = 0
    for (let t = 0; t < 20; t++) {
      const a = petalStartAngle + (i / Math.max(1, cfg.petals)) * Math.PI * 2 + (t / 20) * Math.PI * 2
      const rPetal = 0.375 + rnd() * 0.06
      pAlong = Math.cos(a) * rPetal
      pForward = Math.sin(a) * rPetal
      const [tOx, tOz] = toOffset(pAlong, pForward)
      if (!inFrontExclusion(pAlong, pForward, 0.02) && !insideBaseStone(tOx, tOz, 0.015)) break
    }
    const petalLen = 0.024 + rnd() * 0.012
    const petalW = petalLen * (0.65 + rnd() * 0.2)
    const [rawOx, rawOz] = toOffset(pAlong, pForward)
    const [pOx, pOz] = clampOffset(rawOx, rawOz, petalLen * 0.55)
    out.push({
      id: 'shrine-to-thils',
      part: 'petal',
      shape: 'cone',
      centre: [cx + pOx, footY + 0.003, cz + pOz],
      size: [petalLen, 0.003, petalW],
      rotation: [0, rnd() * Math.PI * 2, 0],
      material: 'flower',
      square,
      segments: 6,
      color: flowerPalette[(i + 1) % flowerPalette.length],
    })
  }

  // Small tucked offerings on ledges and at the foot: smooth pale pebbles, brass coins, and one bead string.
  const offeringCount = cfg.offerings ?? 6
  if (offeringCount > 0) {
    const beadStrings = offeringCount >= 3 ? 1 : 0
    const coinCount = offeringCount >= 2 ? Math.max(1, Math.round((offeringCount - beadStrings) * 0.4)) : 0
    const pebbleCount = Math.max(0, offeringCount - beadStrings - coinCount)

    interface OfferingSpot {
      ox: number
      oz: number
      y: number
      stoneIdx: number
      priority: number
    }
    const offeringSpots: OfferingSpot[] = []

    for (let i = 0; i < stoneCount - 1; i++) {
      const lower = stones[i]
      const upper = stones[i + 1]
      const phase = rnd() * Math.PI * 2
      for (let s = 0; s < 12; s++) {
        const a = phase + (s / 12) * Math.PI * 2
        const rMid = lerp(upper.r + 0.022, lower.r * 0.84, 0.55)
        if (rMid >= lower.r * 0.9) continue
        const candAlong = lower.along + Math.cos(a) * rMid
        const candForward = lower.forward + Math.sin(a) * rMid
        if (Math.hypot(candAlong - upper.along, candForward - upper.forward) < upper.r + 0.024) continue
        if (i === 0 && inFrontExclusion(candAlong, candForward, 0.03)) continue
        const [cOx, cOz] = toOffset(candAlong, candForward)
        if (Math.abs(cOx) > SHRINE_HALF_LIMIT - 0.055 || Math.abs(cOz) > SHRINE_HALF_LIMIT - 0.055) continue
        offeringSpots.push({
          ox: cOx,
          oz: cOz,
          y: stoneTopY(lower, cOx, cOz),
          stoneIdx: i,
          priority: 0.15 + rnd(),
        })
      }
    }

    const footOfferPhase = rnd() * Math.PI * 2
    for (let s = 0; s < 18; s++) {
      const a = footOfferPhase + (s / 18) * Math.PI * 2
      const rFoot = 0.38 + rnd() * 0.04
      const candAlong = Math.cos(a) * rFoot
      const candForward = Math.sin(a) * rFoot
      if (inFrontExclusion(candAlong, candForward, 0.035)) continue
      const [cOx, cOz] = toOffset(candAlong, candForward)
      if (insideBaseStone(cOx, cOz, 0.03)) continue
      if (Math.abs(cOx) > SHRINE_HALF_LIMIT - 0.055 || Math.abs(cOz) > SHRINE_HALF_LIMIT - 0.055) continue
      offeringSpots.push({
        ox: cOx,
        oz: cOz,
        y: footY,
        stoneIdx: -1,
        priority: 0.25 + rnd(),
      })
    }

    offeringSpots.sort((a, b) => a.priority - b.priority)
    const placedOfferings: { x: number; y: number; z: number }[] = []

    const pickOfferingSpot = (preferLedge: boolean, minDist: number): OfferingSpot | null => {
      const ordered = preferLedge
        ? [...offeringSpots.filter((s) => s.stoneIdx >= 0), ...offeringSpots.filter((s) => s.stoneIdx < 0)]
        : offeringSpots
      for (const distThreshold of [minDist, minDist * 0.55]) {
        for (const spot of ordered) {
          const wx = cx + spot.ox
          const wz = cz + spot.oz
          if (placedOfferings.some((o) => Math.hypot(wx - o.x, spot.y - o.y, wz - o.z) < distThreshold)) continue
          if (placedCandles.some((c) => Math.abs(spot.y - c.y) < 0.05 && Math.hypot(wx - c.x, wz - c.z) < 0.06)) {
            continue
          }
          if (placedBlooms.some((b) => Math.hypot(wx - b.x, spot.y - b.y, wz - b.z) < 0.065)) continue
          if (
            spot.stoneIdx < 0 &&
            placedPools.some((p) => Math.hypot(spot.ox - p.x, spot.oz - p.z) < 0.065)
          ) {
            continue
          }
          placedOfferings.push({ x: wx, y: spot.y, z: wz })
          return spot
        }
      }
      const fallback = ordered[0] ?? null
      if (fallback) placedOfferings.push({ x: cx + fallback.ox, y: fallback.y, z: cz + fallback.oz })
      return fallback
    }

    if (beadStrings > 0) {
      const spot = pickOfferingSpot(true, 0.08)
      if (spot) {
        const cordR = 0.0025
        const beadR = 0.0055
        const arcSpan = 0.026
        const baseA = rnd() * Math.PI * 2
        const cordPts: [number, number, number][] = []
        const beadColors: RgbColor[] = [
          [0.84, 0.76, 0.56],
          [0.68, 0.52, 0.36],
          [0.56, 0.68, 0.72],
        ]
        const clampCord = (px: number, py: number, pz: number): [number, number, number] => [
          clamp(px, cx - SHRINE_HALF_LIMIT + beadR, cx + SHRINE_HALF_LIMIT - beadR),
          clamp(py, floorY + beadR + 0.001, maxPropTop - beadR),
          clamp(pz, cz - SHRINE_HALF_LIMIT + beadR, cz + SHRINE_HALF_LIMIT - beadR),
        ]

        const stone = spot.stoneIdx >= 0 ? stones[spot.stoneIdx] : null
        for (let k = 0; k < 6; k++) {
          const a = baseA + (k / 5) * Math.PI * 1.45
          const lx = spot.ox + Math.cos(a) * arcSpan
          const lz = spot.oz + Math.sin(a) * arcSpan * 0.75
          const ly = stone ? stoneTopY(stone, lx, lz) + cordR + 0.002 : spot.y + cordR + 0.002
          cordPts.push(clampCord(cx + lx, ly, cz + lz))
        }
        const cordBox = tubeBounds(cordPts, cordR)
        out.push({
          id: 'shrine-to-thils',
          part: 'offering-bead-string',
          shape: 'tube',
          centre: cordBox.centre,
          size: cordBox.size,
          rotation: [0, 0, 0],
          material: 'rope',
          points: cordPts,
          tubeRadius: cordR,
          square,
        })

        for (let b = 0; b < 5; b++) {
          const pt = cordPts[b]
          out.push({
            id: 'shrine-to-thils',
            part: 'offering-bead',
            shape: 'ellipsoid',
            centre: [pt[0], pt[1] + 0.001, pt[2]],
            size: [beadR * 2, beadR * 1.7, beadR * 2],
            rotation: [0, rnd() * Math.PI * 2, 0],
            material: 'stoneCut',
            color: beadColors[b % beadColors.length],
            square,
          })
        }
      }
    }

    for (let c = 0; c < coinCount; c++) {
      const spot = pickOfferingSpot(c % 2 === 0, 0.065)
      if (!spot) break
      const coinR = 0.013 + rnd() * 0.003
      const coinH = 0.0045
      const coinSize: [number, number, number] = [coinR * 2, coinH, coinR * 2]
      const stone = spot.stoneIdx >= 0 ? stones[spot.stoneIdx] : null
      let coinRot: [number, number, number] = [0, rnd() * Math.PI * 2, 0]
      if (stone) {
        const qCoin = stone.qStone.clone().multiply(new THREE.Quaternion().setFromAxisAngle(WORLD_UP, rnd() * Math.PI * 2))
        const ce = new THREE.Euler().setFromQuaternion(qCoin, 'XYZ')
        coinRot = [ce.x, ce.y, ce.z]
      }
      const [cHx, cHy, cHz] = hexHalfExtents(coinSize, coinRot)
      const limX = Math.max(cHx, coinR)
      const limZ = Math.max(cHz, coinR)
      const safeY = Math.max(floorY + Math.max(cHy, coinH * 0.5) + 0.001, spot.y + coinH * 0.5)
      out.push({
        id: 'shrine-to-thils',
        part: 'offering-coin',
        shape: 'cylinder',
        centre: [
          clamp(cx + spot.ox, cx - SHRINE_HALF_LIMIT + limX, cx + SHRINE_HALF_LIMIT - limX),
          Math.min(maxPropTop - Math.max(cHy, coinH * 0.5), safeY),
          clamp(cz + spot.oz, cz - SHRINE_HALF_LIMIT + limZ, cz + SHRINE_HALF_LIMIT - limZ),
        ],
        size: coinSize,
        rotation: coinRot,
        material: 'brass',
        square,
      })
    }

    const pebblePalette: RgbColor[] = [
      [0.78, 0.77, 0.73],
      [0.71, 0.75, 0.8],
      [0.83, 0.8, 0.74],
    ]
    for (let p = 0; p < pebbleCount; p++) {
      const spot = pickOfferingSpot(p % 2 === 1, 0.065)
      if (!spot) break
      const pSize: [number, number, number] = [
        0.032 + rnd() * 0.012,
        0.015 + rnd() * 0.006,
        0.024 + rnd() * 0.01,
      ]
      const stone = spot.stoneIdx >= 0 ? stones[spot.stoneIdx] : null
      let pRot: [number, number, number] = [0, rnd() * Math.PI * 2, 0]
      if (stone) {
        const qPeb = stone.qStone.clone().multiply(new THREE.Quaternion().setFromAxisAngle(WORLD_UP, rnd() * Math.PI * 2))
        const pe = new THREE.Euler().setFromQuaternion(qPeb, 'XYZ')
        pRot = [pe.x, pe.y, pe.z]
      }
      const [pHx, pHy, pHz] = ellipsoidHalfExtents(pSize, pRot)
      out.push({
        id: 'shrine-to-thils',
        part: 'offering-pebble',
        shape: 'ellipsoid',
        centre: [
          clamp(cx + spot.ox, cx - SHRINE_HALF_LIMIT + pHx, cx + SHRINE_HALF_LIMIT - pHx),
          clamp(spot.y + pHy - 0.001, floorY + pHy + 0.001, maxPropTop - pHy),
          clamp(cz + spot.oz, cz - SHRINE_HALF_LIMIT + pHz, cz + SHRINE_HALF_LIMIT - pHz),
        ],
        size: pSize,
        rotation: pRot,
        material: 'stoneCut',
        color: pebblePalette[p % pebblePalette.length],
        square,
      })
    }
  }

  // Carved stave-rune prayer strokes cut into the floor in front of the shrine (dark recessed groove + faint gold fill).
  const inscriptionSeed = Math.floor(rnd() * 0x7fffffff)
  const prayerText = inscriptionFor(inscriptionSeed, 0)
  const lines = splitInscriptionLines(prayerText, Math.max(1, cfg.prayerLines))
  const prayerY = floorY + FLOOR_RING_LIFT
  const lineH = 0.034
  const maxLineW = 0.3
  const strokeW = 0.0028
  const grooveW = 0.0056
  const lineCount = lines.length
  const firstForward = 0.382
  const lineStep = lineCount > 1 ? Math.min(0.05, 0.072 / (lineCount - 1)) : 0
  const grooveColor: RgbColor = [0.03, 0.038, 0.052]

  for (let li = 0; li < lineCount; li++) {
    const layout = runeLayout(lines[li])
    if (layout.segments.length === 0 || layout.width <= 0 || layout.height <= 0) continue
    const lineForward = firstForward + li * lineStep
    const scale = Math.min(lineH / layout.height, maxLineW / layout.width)

    for (const seg of layout.segments) {
      const aAlong = (seg.x0 - layout.width * 0.5) * scale
      const aForward = lineForward - (seg.y0 - layout.height * 0.5) * scale
      const bAlong = (seg.x1 - layout.width * 0.5) * scale
      const bForward = lineForward - (seg.y1 - layout.height * 0.5) * scale

      const [axOff, azOff] = toOffset(aAlong, aForward)
      const [bxOff, bzOff] = toOffset(bAlong, bForward)
      const dx = bxOff - axOff
      const dz = bzOff - azOff
      const len = Math.hypot(dx, dz)
      const rotY = -Math.atan2(dz, dx)
      const mx = cx + (axOff + bxOff) * 0.5
      const mz = cz + (azOff + bzOff) * 0.5

      out.push({
        id: 'shrine-to-thils',
        part: 'prayer-groove',
        shape: 'box',
        centre: [mx, prayerY, mz],
        size: [len + grooveW * 0.5, 0.0024, grooveW],
        rotation: [0, rotY, 0],
        material: 'basalt',
        color: grooveColor,
        square,
      })

      out.push({
        id: 'shrine-to-thils',
        part: 'prayer-stroke',
        shape: 'box',
        centre: [mx, prayerY + 0.0008, mz],
        size: [len + strokeW * 0.4, 0.002, strokeW],
        rotation: [0, rotY, 0],
        material: 'gold',
        color: cfg.prayerColor,
        glow: cfg.prayerGlow,
        roughness: cfg.spiralRoughness,
        square,
      })
    }
  }

  // One warm PointLight above the candles, capped strictly below cfg.maxHeight above sq.h.
  const lightY = Math.min(floorY + cfg.maxHeight - 0.01, maxFlameTop + cfg.lightLift)
  out.push({
    id: 'shrine-to-thils',
    part: 'light',
    shape: 'light',
    centre: [cx + fx * 0.04, lightY, cz + fz * 0.04],
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'flame',
    square,
    color: cfg.flameColor,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
  })
}

function rotY(lx: number, lz: number, yaw: number): [number, number] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [lx * c + lz * s, -lx * s + lz * c]
}

function ellipsoidHalfY(size: readonly [number, number, number], rot: readonly [number, number, number]): number {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
  const e = m.elements
  return Math.hypot(e[1] * size[0] * 0.5, e[5] * size[1] * 0.5, e[9] * size[2] * 0.5)
}

function yawTiltEuler(yaw: number, tiltX: number, tiltZ: number): [number, number, number] {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, tiltZ, 'YXZ'))
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
  return [e.x, e.y, e.z]
}

function eulerForUpAxis(upDir: THREE.Vector3): [number, number, number] {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir.clone().normalize())
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
  return [e.x, e.y, e.z]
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

  // Backpack: soft slumped canvas sack from overlapping ellipsoids, thin draped flap, leather straps, brass buckles.
  const [pw, ph, pd] = cfg.packSize
  const packYaw = clusterYaw + (rnd() - 0.5) * 0.35
  const [px, pz] = place(0.06, -0.14)

  const addPackEllipsoid = (
    part: string,
    lx: number,
    lz: number,
    size: [number, number, number],
    rot: [number, number, number],
    color: RgbColor,
    yLift = 0,
  ) => {
    const [rx, rz] = rotY(lx, lz, packYaw)
    out.push({
      id: 'strider-remains',
      part,
      shape: 'ellipsoid',
      centre: [cx + px + rx, floorY + ellipsoidHalfY(size, rot) + yLift, cz + pz + rz],
      size,
      rotation: rot,
      material: 'canvas',
      square,
      color,
    })
  }

  addPackEllipsoid(
    'backpack',
    0,
    pd * 0.1,
    [pw * 1.02, ph * 0.94, pd * 0.86],
    yawTiltEuler(packYaw, 0.08, 0.05),
    cfg.canvasColor,
  )
  addPackEllipsoid(
    'backpack-upper',
    -pw * 0.03,
    -pd * 0.22,
    [pw * 0.82, ph * 0.78, pd * 0.64],
    yawTiltEuler(packYaw + 0.07, -0.18, -0.04),
    cfg.canvasColor,
    ph * 0.14,
  )
  addPackEllipsoid(
    'backpack-pocket',
    pw * 0.02,
    pd * 0.32,
    [pw * 0.56, ph * 0.56, pd * 0.44],
    yawTiltEuler(packYaw - 0.05, 0.16, 0.04),
    cfg.pocketColor,
  )

  const flapSize: [number, number, number] = [pw * 0.76, cfg.packFlapThickness, pd * 0.54]
  const flapRot = yawTiltEuler(packYaw + 0.04, 0.34, -0.04)
  const [flapRx, flapRz] = rotY(-pw * 0.01, -pd * 0.04, packYaw)
  out.push({
    id: 'strider-remains',
    part: 'backpack-flap',
    shape: 'box',
    centre: [cx + px + flapRx, floorY + ph * 0.84, cz + pz + flapRz],
    size: flapSize,
    rotation: flapRot,
    material: 'canvas',
    square,
    color: cfg.pocketColor,
  })

  for (const side of [-1, 1] as const) {
    const sx = side * pw * 0.23
    const strapLocal: [number, number, number][] = [
      [sx, floorY + ph * 0.5, -pd * 0.25],
      [sx, floorY + ph * 0.86, -pd * 0.13],
      [sx, floorY + ph * 0.94, 0],
      [sx, floorY + ph * 0.78, pd * 0.17],
      [sx, floorY + ph * 0.44, pd * 0.34],
    ]
    const strapPts: [number, number, number][] = strapLocal.map(([lx, ly, lz]) => {
      const [rx, rz] = rotY(lx, lz, packYaw)
      return [cx + px + rx, ly, cz + pz + rz]
    })
    out.push({
      id: 'strider-remains',
      part: 'backpack-strap',
      shape: 'tube',
      centre: [cx + px, floorY + ph * 0.72, cz + pz],
      size: [pw * 0.6, ph * 0.6, pd * 0.7],
      rotation: [0, 0, 0],
      material: 'leather',
      square,
      points: strapPts,
      tubeRadius: cfg.strapTubeRadius,
    })

    const [bxOff, bzOff] = rotY(sx, pd * 0.17, packYaw)
    out.push({
      id: 'strider-remains',
      part: 'buckle',
      shape: 'box',
      centre: [cx + px + bxOff, floorY + ph * 0.78, cz + pz + bzOff],
      size: [0.028, 0.014, 0.026],
      rotation: yawTiltEuler(packYaw, 0.34, 0),
      material: 'brass',
      square,
    })
  }

  // Coiled rope (stacked torus loops of slightly varying radius) + loose tail tube.
  const [rx, rz] = place(-0.2, -0.12)
  const ropeTubeR = cfg.ropeTubeRadius
  const baseMajor = Math.max(0.02, cfg.ropeRadius - ropeTubeR)
  const loopCount = Math.max(3, cfg.ropeLoops)
  for (let k = 0; k < loopCount; k++) {
    const scale = k === 0 ? 1 : 0.88 + rnd() * 0.16
    const majorR = baseMajor * scale
    const ox = k === 0 ? 0 : (rnd() - 0.5) * 0.016
    const oz = k === 0 ? 0 : (rnd() - 0.5) * 0.016
    const loopY = floorY + ropeTubeR + k * ropeTubeR * 1.82
    out.push({
      id: 'strider-remains',
      part: k === 0 ? 'rope' : 'rope-coil',
      shape: 'torus',
      centre: [cx + rx + ox, loopY, cz + rz + oz],
      size: [(majorR + ropeTubeR) * 2, ropeTubeR * 2, (majorR + ropeTubeR) * 2],
      rotation: [0, 0, 0],
      material: 'rope',
      square,
      torusTubeRadius: ropeTubeR,
    })
  }

  const tailLim = Math.max(0.05, SQUARE_HALF_LIMIT - ropeTubeR - 0.01)
  const tailAngle = clusterYaw + Math.PI * 0.62 + (rnd() - 0.5) * 0.45
  const tailPerpX = -Math.sin(tailAngle)
  const tailPerpZ = Math.cos(tailAngle)
  const tailPts: [number, number, number][] = []
  for (let k = 0; k < 4; k++) {
    const t = k / 3
    const dist = baseMajor + ropeTubeR * 0.2 + t * cfg.ropeTailLength
    const wave = Math.sin(t * Math.PI * 1.2) * 0.032
    const tx = clamp(rx + Math.cos(tailAngle) * dist + tailPerpX * wave, -tailLim, tailLim)
    const tz = clamp(rz + Math.sin(tailAngle) * dist + tailPerpZ * wave, -tailLim, tailLim)
    tailPts.push([cx + tx, floorY + ropeTubeR, cz + tz])
  }
  out.push({
    id: 'strider-remains',
    part: 'rope-tail',
    shape: 'tube',
    centre: [cx + rx, floorY + ropeTubeR, cz + rz],
    size: [cfg.ropeTailLength, ropeTubeR * 2, cfg.ropeTailLength],
    rotation: [0, 0, 0],
    material: 'rope',
    square,
    points: tailPts,
    tubeRadius: ropeTubeR,
  })

  // Brass lantern lying on its side: brass body & end caps, glass panel, frame bars, handle loop.
  const [lx, lz] = place(-0.16, 0.18)
  const lanternYaw = clusterYaw + (rnd() - 0.5) * 0.9
  const cylD = cfg.lanternSize * 0.78
  const cylL = cfg.lanternSize
  const baseCapD = cylD * 1.04
  const midY = floorY + baseCapD * 0.5
  const axisX = -Math.cos(lanternYaw)
  const axisZ = Math.sin(lanternYaw)

  const addLanternCyl = (part: string, along: number, diam: number, len: number, material: PropMaterial) => {
    out.push({
      id: 'strider-remains',
      part,
      shape: 'cylinder',
      centre: [cx + lx + axisX * along, midY, cz + lz + axisZ * along],
      size: [diam, len, diam],
      rotation: [0, lanternYaw, Math.PI * 0.5],
      material,
      square,
    })
  }

  addLanternCyl('lantern', 0, cylD * 0.76, cylL * 0.84, 'brass')
  addLanternCyl('lantern-glass', 0, cylD * 0.9, cylL * 0.5, 'lanternGlass')
  addLanternCyl('lantern-base', -cylL * 0.39, baseCapD, cylL * 0.22, 'brass')
  addLanternCyl('lantern-cap', cylL * 0.36, cylD, cylL * 0.18, 'brass')
  addLanternCyl('lantern-chimney', cylL * 0.48, cylD * 0.62, cylL * 0.1, 'brass')

  for (const side of [-1, 1] as const) {
    const [gx, gz] = rotY(0, side * cylD * 0.25, lanternYaw)
    out.push({
      id: 'strider-remains',
      part: 'lantern-guard',
      shape: 'box',
      centre: [cx + lx + gx, midY + cylD * 0.42, cz + lz + gz],
      size: [cylL * 0.56, 0.008, 0.008],
      rotation: [0, lanternYaw, 0],
      material: 'brass',
      square,
    })
  }

  const handleTubeR = 0.006
  const handleMajorR = cylD * 0.32
  const handleOffset = cylL * 0.53 + handleMajorR * 0.7
  out.push({
    id: 'strider-remains',
    part: 'lantern-handle',
    shape: 'torus',
    centre: [cx + lx + axisX * handleOffset, midY, cz + lz + axisZ * handleOffset],
    size: [(handleMajorR + handleTubeR) * 2, handleTubeR * 2, (handleMajorR + handleTubeR) * 2],
    rotation: [0, 0, 0],
    material: 'brass',
    square,
    torusTubeRadius: handleTubeR,
  })

  // Two worn leather boots (heel block + sole + vamp + rounded ellipsoid toe + flared shaft): one upright, one fallen.
  const [bl, bh, bw] = cfg.bootSize
  const shaftH = cfg.bootShaftHeight
  const soleH = bh * 0.2
  const heelH = bh * 0.3
  const footH = bh * 0.56
  const shaftBaseD = bw * 0.84

  const addBoot = (bx: number, bz: number, yaw: number, fallen: boolean) => {
    const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI * 0.5)
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    const fallenEuler = new THREE.Euler().setFromQuaternion(qYaw.multiply(qRoll), 'XYZ')
    const fallenRot: [number, number, number] = [fallenEuler.x, fallenEuler.y, fallenEuler.z]
    const uprightRot: [number, number, number] = [0, yaw, 0]
    const shaftFallenRot: [number, number, number] = [0, yaw + Math.PI * 0.5, Math.PI * 0.5]

    const dirX = [Math.cos(yaw), -Math.sin(yaw)] as const
    const dirY = [Math.sin(yaw), Math.cos(yaw)] as const
    const fallenMidY = floorY + (bw * 1.06) * 0.5
    const yAnchor = -(soleH + footH * 0.55 + shaftH * 0.5) * 0.45

    const emitBootPart = (
      part: string,
      shape: PropShape,
      lx: number,
      ly: number,
      size: [number, number, number],
      opts: { color?: RgbColor; topScale?: number; isShaft?: boolean } = {},
    ) => {
      const centre: [number, number, number] = fallen
        ? [cx + bx + dirX[0] * lx + dirY[0] * (yAnchor + ly), fallenMidY, cz + bz + dirX[1] * lx + dirY[1] * (yAnchor + ly)]
        : [cx + bx + dirX[0] * lx, floorY + ly, cz + bz + dirX[1] * lx]
      const rotation = fallen ? (opts.isShaft ? shaftFallenRot : fallenRot) : uprightRot
      out.push({
        id: 'strider-remains',
        part,
        shape,
        centre,
        size,
        rotation,
        material: 'leather',
        square,
        ...(opts.color ? { color: opts.color } : {}),
        ...(opts.topScale !== undefined ? { topScale: opts.topScale } : {}),
      })
    }

    emitBootPart('boot-heel', 'box', -bl * 0.32, heelH * 0.5, [bl * 0.32, heelH, bw * 1.04], { color: cfg.soleColor })
    emitBootPart('boot-sole', 'box', bl * 0.08, soleH * 0.5, [bl * 0.72, soleH, bw * 1.06], { color: cfg.soleColor })
    emitBootPart('boot-foot', 'ellipsoid', -bl * 0.1, heelH * 0.75 + footH * 0.5, [bl * 0.62, footH * 1.04, bw * 0.98])
    emitBootPart('boot-toe', 'ellipsoid', bl * 0.22, soleH + footH * 0.38, [bl * 0.54, footH * 0.82, bw * 0.96])
    emitBootPart(
      'boot-shaft',
      'cylinder',
      -bl * 0.24,
      heelH * 0.75 + footH * 0.55 + shaftH * 0.5,
      [shaftBaseD, shaftH, shaftBaseD],
      { topScale: cfg.bootShaftFlare, isShaft: true },
    )
  }

  const [b1x, b1z] = place(0.2, 0.13)
  const boot1Yaw = clusterYaw + (rnd() - 0.5) * 0.7
  addBoot(b1x, b1z, boot1Yaw, false)

  const [b2x, b2z] = place(0.05, 0.23)
  const boot2Yaw = boot1Yaw + 0.8 + (rnd() - 0.5) * 0.45
  addBoot(b2x, b2z, boot2Yaw, true)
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
  const topY = floorY + cfg.top
  const bracketYaw = rnd() * Math.PI * 2
  const bxAxis = Math.cos(bracketYaw)
  const bzAxis = -Math.sin(bracketYaw)

  // Dark-iron cross-bracket at sq.h + top, kept inside the square.
  const bracketLen = Math.min(cfg.bracketLength, SQUARE_HALF_LIMIT * 2 - 0.04)
  const bracketThick = cfg.bracketThickness
  out.push({
    id: 'hanging-cables',
    part: 'bracket',
    shape: 'box',
    centre: [cx, topY, cz],
    size: [bracketLen, bracketThick, bracketThick],
    rotation: [0, bracketYaw, 0],
    material: 'cable',
    color: IRON_COLOR,
    square,
  })

  // Stub strut rising from the bracket into the dark above (top + strutHeight).
  const strutBottomY = topY + bracketThick * 0.35
  const strutTopY = topY + cfg.strutHeight
  const strutH = Math.max(0.05, strutTopY - strutBottomY)
  out.push({
    id: 'hanging-cables',
    part: 'strut',
    shape: 'box',
    centre: [cx, (strutBottomY + strutTopY) * 0.5, cz],
    size: [cfg.strutWidth, strutH, cfg.strutWidth],
    rotation: [0, bracketYaw, 0],
    material: 'cable',
    color: IRON_COLOR,
    square,
  })

  const strandR = cfg.radius * 0.54
  const helixR = cfg.radius * 0.46
  const ferruleR = cfg.radius * 1.22
  const bandR = cfg.radius * 1.18
  const collarR = cfg.collarRadius
  const frayTubeR = cfg.radius * 0.22
  const maxReach = Math.max(cfg.radius, ferruleR, bandR, collarR, cfg.fraySpread[1] + frayTubeR)
  const maxOff = Math.max(0, SQUARE_HALF_LIMIT - maxReach - 0.015)
  const bandCables = Math.min(cfg.count, cfg.bandCount)
  const cableSamples = 36
  const cableTopY = topY - bracketThick * 0.35
  const collarCentreY = topY - bracketThick * 0.5 - cfg.collarLength * 0.35
  const anchorSpan = Math.max(0, Math.min(bracketLen * 0.72, maxOff * 1.6))

  for (let i = 0; i < cfg.count; i++) {
    const tAnchor = cfg.count > 1 ? i / (cfg.count - 1) - 0.5 : 0
    const along = tAnchor * anchorSpan + (rnd() - 0.5) * 0.02
    const topOx = clamp(bxAxis * along, -maxOff, maxOff)
    const topOz = clamp(bzAxis * along, -maxOff, maxOff)

    // Brass collar where each cable leaves the underside of the iron bracket.
    out.push({
      id: 'hanging-cables',
      part: 'collar',
      shape: 'cylinder',
      centre: [cx + topOx, collarCentreY, cz + topOz],
      size: [collarR * 2, cfg.collarLength, collarR * 2],
      rotation: [0, 0, 0],
      material: 'brass',
      square,
    })

    // Swing the lower end outward from the bracket so the lower third hangs off vertical.
    const sideSign = i % 2 === 0 ? 1 : -1
    const swingAngle = bracketYaw + sideSign * Math.PI * 0.5 + (rnd() - 0.5) * 0.55
    const swingDist = cfg.spread * (0.7 + rnd() * 0.45)
    const botOx = clamp(topOx + Math.cos(swingAngle) * swingDist, -maxOff, maxOff)
    const botOz = clamp(topOz + Math.sin(swingAngle) * swingDist, -maxOff, maxOff)

    // Mid-height bow perpendicular to the end-to-end horizontal span, pointing inward if near an edge.
    const dx = botOx - topOx
    const dz = botOz - topOz
    const dLen = Math.hypot(dx, dz) || 1
    const perpX = -dz / dLen
    const perpZ = dx / dLen
    const midBaseX = (topOx + botOx) * 0.5
    const midBaseZ = (topOz + botOz) * 0.5
    const sagMag = cfg.sag * (0.9 + rnd() * 0.25)
    const prefSign = i === 1 ? -1 : 1
    const canPref =
      Math.abs(midBaseX + perpX * prefSign * sagMag) <= maxOff &&
      Math.abs(midBaseZ + perpZ * prefSign * sagMag) <= maxOff
    const bowSign = canPref ? prefSign : midBaseX * perpX + midBaseZ * perpZ > 0 ? -1 : 1
    const sagX = perpX * bowSign * sagMag
    const sagZ = perpZ * bowSign * sagMag

    const clearance = randRange(rnd, cfg.bottomClearance)
    const tipMinY = floorY + clearance + frayTubeR
    const ferruleBottomY = tipMinY + cfg.frayLength[1]
    const ferruleCentreY = ferruleBottomY + cfg.ferruleLength * 0.5
    const cableBottomY = ferruleCentreY

    const centerAt = (t: number): THREE.Vector3 => {
      const swingT = 0.2 * t + 0.8 * Math.pow(t, 2.2)
      const bow = Math.sin(t * Math.PI)
      return new THREE.Vector3(
        cx + clamp(lerp(topOx, botOx, swingT) + sagX * bow, -maxOff, maxOff),
        lerp(cableTopY, cableBottomY, t),
        cz + clamp(lerp(topOz, botOz, swingT) + sagZ * bow, -maxOff, maxOff),
      )
    }

    const tangentAt = (t: number): THREE.Vector3 => {
      const t0 = Math.max(0, t - 0.01)
      const t1 = Math.min(1, t + 0.01)
      return centerAt(t1).sub(centerAt(t0)).normalize()
    }

    // Two twisted braided strands around the cable centerline.
    const twists = randRange(rnd, cfg.braidTwists)
    const braidPhase = rnd() * Math.PI * 2
    const strandPts: [[number, number, number][], [number, number, number][]] = [[], []]
    const xAxis = new THREE.Vector3(1, 0, 0)
    const binormal = new THREE.Vector3()
    const normal = new THREE.Vector3()

    for (let k = 0; k <= cableSamples; k++) {
      const t = k / cableSamples
      const p = centerAt(t)
      const tan = tangentAt(t)
      binormal.crossVectors(tan, xAxis).normalize()
      normal.crossVectors(binormal, tan).normalize()

      for (let s = 0; s < 2; s++) {
        const theta = braidPhase + t * twists * Math.PI * 2 + s * Math.PI
        const c = Math.cos(theta) * helixR
        const sn = Math.sin(theta) * helixR
        const sx = clamp(p.x + normal.x * c + binormal.x * sn, cx - SQUARE_HALF_LIMIT + strandR + 0.002, cx + SQUARE_HALF_LIMIT - strandR - 0.002)
        const sz = clamp(p.z + normal.z * c + binormal.z * sn, cz - SQUARE_HALF_LIMIT + strandR + 0.002, cz + SQUARE_HALF_LIMIT - strandR - 0.002)
        strandPts[s].push([sx, p.y, sz])
      }
    }

    const botCenter = centerAt(1)
    for (let s = 0; s < 2; s++) {
      out.push({
        id: 'hanging-cables',
        part: 'cable',
        shape: 'tube',
        centre: [botCenter.x, (cableTopY + cableBottomY) * 0.5, botCenter.z],
        size: [cfg.radius * 2, cableTopY - cableBottomY, cfg.radius * 2],
        rotation: [0, 0, 0],
        material: 'cable',
        square,
        points: strandPts[s],
        tubeRadius: strandR,
      })
    }

    // One or two small brass bands along the middle of the hanging cables.
    if (i < bandCables) {
      const bandTargetY = floorY + cfg.bandHeight + (i === 0 ? -0.06 : 0.12)
      const tBand = clamp((cableTopY - bandTargetY) / (cableTopY - cableBottomY), 0.15, 0.85)
      const bandPos = centerAt(tBand)
      const upBand = tangentAt(tBand).negate().normalize()
      out.push({
        id: 'hanging-cables',
        part: 'band',
        shape: 'cylinder',
        centre: [bandPos.x, bandPos.y, bandPos.z],
        size: [bandR * 2, cfg.bandLength, bandR * 2],
        rotation: eulerForUpAxis(upBand),
        material: 'brass',
        square,
      })
    }

    // Brass ferrule at the bottom, aligned with the lower cable tangent.
    const upBot = tangentAt(1).negate().normalize()
    out.push({
      id: 'hanging-cables',
      part: 'ferrule',
      shape: 'cylinder',
      centre: [botCenter.x, botCenter.y, botCenter.z],
      size: [ferruleR * 2, cfg.ferruleLength, ferruleR * 2],
      rotation: eulerForUpAxis(upBot),
      material: 'brass',
      square,
    })

    // 4 to 6 frayed strand tips splaying outward and down below the ferrule.
    const ferruleBase = botCenter.clone().addScaledVector(upBot, -cfg.ferruleLength * 0.5)
    const frayStartY = Math.min(ferruleBase.y, ferruleCentreY - cfg.ferruleLength * 0.5)
    const frayCount = randInt(rnd, cfg.frayCount)
    const frayLim = Math.max(0, SQUARE_HALF_LIMIT - frayTubeR - 0.005)
    const frayStartR = cfg.radius * 0.35

    for (let f = 0; f < frayCount; f++) {
      const fAngle = (f / Math.max(1, frayCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
      const endAngle = fAngle + (rnd() - 0.5) * 0.25
      const splayR = randRange(rnd, cfg.fraySpread)
      const drop = randRange(rnd, cfg.frayLength)

      const p0: [number, number, number] = [
        cx + clamp(ferruleBase.x - cx + Math.cos(fAngle) * frayStartR, -frayLim, frayLim),
        frayStartY,
        cz + clamp(ferruleBase.z - cz + Math.sin(fAngle) * frayStartR, -frayLim, frayLim),
      ]
      const p1: [number, number, number] = [
        cx + clamp(ferruleBase.x - cx + Math.cos(fAngle) * (frayStartR + splayR * 0.45), -frayLim, frayLim),
        frayStartY - drop * 0.48,
        cz + clamp(ferruleBase.z - cz + Math.sin(fAngle) * (frayStartR + splayR * 0.45), -frayLim, frayLim),
      ]
      const p2: [number, number, number] = [
        cx + clamp(ferruleBase.x - cx + Math.cos(endAngle) * (frayStartR + splayR), -frayLim, frayLim),
        frayStartY - drop,
        cz + clamp(ferruleBase.z - cz + Math.sin(endAngle) * (frayStartR + splayR), -frayLim, frayLim),
      ]

      out.push({
        id: 'hanging-cables',
        part: 'fray',
        shape: 'tube',
        centre: [ferruleBase.x, frayStartY - drop * 0.5, ferruleBase.z],
        size: [(frayStartR + splayR) * 2, drop, (frayStartR + splayR) * 2],
        rotation: [0, 0, 0],
        material: 'cable',
        square,
        points: [p0, p1, p2],
        tubeRadius: frayTubeR,
      })
    }
  }
}

// Normalized [x0, y0, x1, y1] stroke segments in [-0.5, 0.5] x [-0.5, 0.5] for seeded rune glyphs (2 to 4 strokes each).
const RUNE_PATTERNS: readonly (readonly [number, number, number, number])[][] = [
  [
    [0, -0.5, 0, 0.5],
    [0, 0.05, 0.48, 0.45],
    [0, -0.25, 0.48, 0.15],
  ],
  [
    [-0.2, -0.5, -0.2, 0.5],
    [-0.2, 0.48, 0.45, 0.12],
    [-0.2, 0.1, 0.45, -0.25],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.4, 0.15],
    [0.4, 0.15, -0.25, -0.05],
    [-0.1, -0.02, 0.45, -0.5],
  ],
  [
    [0, -0.5, 0, 0.5],
    [0, 0.05, -0.48, 0.48],
    [0, 0.05, 0.48, 0.48],
  ],
  [
    [0, -0.5, 0, 0.5],
    [-0.45, 0.15, 0, 0.5],
    [0.45, 0.15, 0, 0.5],
  ],
  [
    [-0.4, 0.1, 0, 0.5],
    [0.4, 0.1, 0, 0.5],
    [-0.4, 0.1, 0.35, -0.5],
    [0.4, 0.1, -0.35, -0.5],
  ],
  [
    [-0.2, -0.5, -0.2, 0.5],
    [-0.2, 0.25, 0.42, 0],
    [-0.2, -0.25, 0.42, 0],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.4, 0.15],
  ],
  [
    [-0.42, -0.5, 0.42, 0.5],
    [-0.42, 0.5, 0.42, -0.5],
    [0, -0.5, 0, 0.5],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.35, 0.25],
    [0.35, 0.25, -0.25, 0],
    [-0.25, -0.5, 0.35, -0.2],
  ],
  [
    [0, -0.5, 0, 0.5],
    [0, 0.5, 0.4, 0.25],
    [0, -0.5, -0.4, -0.25],
  ],
  [
    [-0.35, 0.5, 0.35, 0.05],
    [0.35, 0.05, -0.35, -0.05],
    [-0.35, -0.05, 0.35, -0.5],
  ],
]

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
  const glyphTall = Math.min(Math.max(0.05, cfg.glyphSize), Math.max(0.05, outerRingInner - innerRingOuter - 0.012))
  const glyphWide = glyphTall * 0.62
  const strokeW = Math.max(0.0045, cfg.lineWidth * 0.32)
  const strokeH = 0.0025

  for (let i = 0; i < cfg.glyphs; i++) {
    const angle = (i / Math.max(1, cfg.glyphs)) * Math.PI * 2
    const ox = Math.cos(angle) * midR
    const oz = Math.sin(angle) * midR
    const yaw = Math.PI * 0.5 - angle + (rnd() - 0.5) * 0.12
    const pattern = RUNE_PATTERNS[Math.floor(rnd() * RUNE_PATTERNS.length)]
    const flip = rnd() < 0.5 ? -1 : 1

    const strokes: RuneStrokeSpec[] = pattern.map(([x0, y0, x1, y1]) => {
      const px0 = flip * x0 * glyphWide
      const pz0 = y0 * glyphTall
      const px1 = flip * x1 * glyphWide
      const pz1 = y1 * glyphTall
      const dx = px1 - px0
      const dz = pz1 - pz0
      const len = Math.hypot(dx, dz) + strokeW * 0.4
      return {
        offset: [(px0 + px1) * 0.5, 0, (pz0 + pz1) * 0.5],
        size: [len, strokeH, strokeW],
        rotation: [0, -Math.atan2(dz, dx), 0],
      }
    })

    out.push({
      id: 'transit-rune-pair',
      part: 'glyph',
      shape: 'glyph',
      centre: [cx + ox, ringY, cz + oz],
      size: [glyphWide + strokeW, strokeH, glyphTall + strokeW],
      rotation: [0, yaw, 0],
      material: 'rune',
      square,
      glow: cfg.glow,
      strokes,
    })
  }

  out.push({
    id: 'transit-rune-pair',
    part: 'light',
    shape: 'light',
    centre: [cx, ringY + 0.18, cz],
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'rune',
    square,
    color: RUNE_COLOR,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
  })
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
    const isOuter = i % 3 !== 0
    const angle = baseAngle + (i / Math.max(1, count)) * Math.PI * 2 + (rnd() - 0.5) * 0.35
    const sides = 4 + Math.floor(rnd() * 3)
    const r = randRange(rnd, cfg.radius)
    const tilt = randRange(rnd, isOuter ? cfg.outerTilt : cfg.tilt)
    const rawH = randRange(rnd, isOuter ? cfg.outerHeight : cfg.height)
    const cosT = Math.cos(tilt)
    const sinT = Math.sin(tilt)
    const maxH = (0.34 - 0.4 * r * sinT) / Math.max(0.1, cosT)
    const h = Math.max(0.08, Math.min(rawH, maxH))

    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)
    const hx = 0.5 * h * Math.abs(cosA) * sinT + r * Math.hypot(cosA * cosT, sinA)
    const hz = 0.5 * h * Math.abs(sinA) * sinT + r * Math.hypot(sinA * cosT, cosA)
    const limX = Math.max(0, SQUARE_HALF_LIMIT - hx)
    const limZ = Math.max(0, SQUARE_HALF_LIMIT - hz)
    const maxDistX = Math.abs(cosA) > 1e-6 ? limX / Math.abs(cosA) : Infinity
    const maxDistZ = Math.abs(sinA) > 1e-6 ? limZ / Math.abs(sinA) : Infinity
    const maxDist = Math.max(0, Math.min(maxDistX, maxDistZ))

    const targetDist = isOuter
      ? cfg.spread * (0.55 + rnd() * 0.45)
      : cfg.spread * (0.12 + rnd() * 0.28)
    const dist = Math.min(maxDist, targetDist)
    const ox = cosA * dist
    const oz = sinA * dist
    const centreY = floorY + h * 0.5 * cosT + r * sinT * 0.4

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

  // Ring of basalt hex stones framing the sunken pool inside the square.
  const rimCount = Math.max(0, cfg.rimStones)
  const basinBottom = floorY + POOL_PROFILE_HEIGHT
  const rimBaseAngle = rnd() * Math.PI * 2
  for (let i = 0; i < rimCount; i++) {
    const angle = rimBaseAngle + (i / Math.max(1, rimCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.14
    const rawStoneR = cfg.rimStoneRadius * (0.88 + rnd() * 0.22)
    const stoneR = Math.min(rawStoneR, SQUARE_HALF_LIMIT * 0.45)
    const maxDist = Math.max(0, SQUARE_HALF_LIMIT - stoneR)
    const dist = Math.min(maxDist, cfg.rimRadius * (0.97 + rnd() * 0.06))
    const ox = Math.cos(angle) * dist
    const oz = Math.sin(angle) * dist
    const stoneTop = floorY + randRange(rnd, cfg.rimStoneHeight)
    const stoneH = Math.max(0.02, stoneTop - basinBottom)

    out.push({
      id: 'pool-of-raw-stride-energy',
      part: 'rim',
      shape: 'hexPrism',
      centre: [cx + ox, basinBottom + stoneH * 0.5, cz + oz],
      size: [stoneR * 2, stoneH, stoneR * 2],
      rotation: [0, angle + (rnd() - 0.5) * 0.4, 0],
      material: 'basalt',
      square,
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

  // Ragged root-and-soil mat at sq.h + top (0.7 to 0.9 across, irregular octPrism + overlapping lobes).
  const matMaxSpan = Math.min(0.9, SQUARE_HALF_LIMIT * 2 - 0.02)
  const matW = clamp(randRange(rnd, cfg.matSpan), 0.7, matMaxSpan)
  const matD = clamp(randRange(rnd, cfg.matSpan), 0.7, matMaxSpan)
  const matRadius = Math.min(matW, matD) * 0.5
  const matYaw = rnd() * Math.PI * 2
  const matThick = cfg.matThickness
  const matSafeLim = Math.max(0, 0.44 - Math.max(matW, matD) * 0.5)
  const matOx = (rnd() * 2 - 1) * Math.min(0.02, matSafeLim)
  const matOz = (rnd() * 2 - 1) * Math.min(0.02, matSafeLim)

  out.push({
    id: 'inverted-overgrowth',
    part: 'root-mat',
    shape: 'octPrism',
    centre: [cx + matOx, Math.max(minY + matThick * 0.5, topY), cz + matOz],
    size: [matW, matThick, matD],
    rotation: [0, matYaw, 0],
    material: 'rootMat',
    square,
  })

  for (let l = 0; l < cfg.matLobes; l++) {
    const lobeAngle = matYaw + (l / Math.max(1, cfg.matLobes)) * Math.PI * 2 + (rnd() - 0.5) * 0.5
    const lobeW = matW * (0.46 + rnd() * 0.14)
    const lobeD = matD * (0.42 + rnd() * 0.14)
    const lobeThick = matThick * (0.75 + rnd() * 0.35)
    const lobeMaxR = Math.max(lobeW, lobeD) * 0.5
    const maxLobeDist = Math.max(0, 0.44 - lobeMaxR - Math.max(Math.abs(matOx), Math.abs(matOz)))
    const lobeDist = maxLobeDist * (0.55 + rnd() * 0.45)
    const lx = matOx + Math.cos(lobeAngle) * lobeDist
    const lz = matOz + Math.sin(lobeAngle) * lobeDist
    const lim = Math.max(0, SQUARE_HALF_LIMIT - lobeMaxR - 0.002)
    out.push({
      id: 'inverted-overgrowth',
      part: 'root-mat',
      shape: 'octPrism',
      centre: [
        cx + clamp(lx, -lim, lim),
        Math.max(minY + lobeThick * 0.5, topY + (rnd() - 0.5) * 0.012),
        cz + clamp(lz, -lim, lim),
      ],
      size: [lobeW, lobeThick, lobeD],
      rotation: [0, lobeAngle + rnd() * 0.6, 0],
      material: 'rootMat',
      square,
    })
  }

  // Drooping gold grass curtain: curved ribbons starting nearly horizontal at the mat edge, brighter tips, darker bases.
  const bladeT = [0, 0.22, 0.46, 0.72, 1.0]
  const matAttachR = Math.min(matRadius, 0.38)
  for (let i = 0; i < cfg.blades; i++) {
    const width = randRange(rnd, cfg.bladeWidth)
    const halfW = width * 0.5
    const angle = (i / Math.max(1, cfg.blades)) * Math.PI * 2 + (rnd() - 0.5) * 0.35
    // Bias radial position strongly toward the mat edge so it reads as a dense fringe and curtain.
    const radialFrac = 0.24 + 0.76 * Math.pow(rnd(), 0.42)
    const rMax = Math.min(matAttachR, cfg.spread, SQUARE_HALF_LIMIT - halfW - 0.095)
    const r0 = rMax * radialFrac
    const lim = Math.max(0, SQUARE_HALF_LIMIT - halfW - 0.002)
    const ox0 = clamp(matOx + Math.cos(angle) * r0, -(lim - 0.074), lim - 0.074)
    const oz0 = clamp(matOz + Math.sin(angle) * r0, -(lim - 0.074), lim - 0.074)

    const outAngle = angle + (rnd() - 0.5) * 0.5
    const dirX = Math.cos(outAngle)
    const dirZ = Math.sin(outAngle)

    const lenFactor = clamp(rnd() * 0.45 + (0.2 + 0.8 * radialFrac) * 0.55, 0, 1)
    const targetLen = Math.min(lerp(cfg.bladeLength[0], cfg.bladeLength[1], lenFactor), maxSpan)
    const startY = topY - matThick * (0.15 + rnd() * 0.35)
    const availDrop = Math.max(0.05, startY - minY)

    const roomX = dirX > 1e-4 ? (lim - ox0) / dirX : dirX < -1e-4 ? (-lim - ox0) / dirX : lim
    const roomZ = dirZ > 1e-4 ? (lim - oz0) / dirZ : dirZ < -1e-4 ? (-lim - oz0) / dirZ : lim
    const maxOut = Math.max(0.05, Math.min(roomX, roomZ))
    const horizReach = Math.min(maxOut * 0.85, Math.max(0.05, targetLen * (0.16 + rnd() * 0.12)))
    const vertDrop = Math.min(availDrop * 0.88, targetLen * 0.88)

    const rawPts: [number, number, number][] = []
    for (const t of bladeT) {
      const hFrac = Math.sin(t * Math.PI * 0.5)
      const vFrac = Math.pow(t, 2.2)
      rawPts.push([dirX * horizReach * hFrac, -vertDrop * vFrac, dirZ * horizReach * hFrac])
    }
    let rawLen = 0
    for (let k = 1; k < rawPts.length; k++) {
      rawLen += Math.hypot(
        rawPts[k][0] - rawPts[k - 1][0],
        rawPts[k][1] - rawPts[k - 1][1],
        rawPts[k][2] - rawPts[k - 1][2],
      )
    }
    const lenScale = Math.min(
      targetLen / Math.max(1e-6, rawLen),
      availDrop / Math.max(1e-6, vertDrop),
      maxOut / Math.max(1e-6, horizReach),
    )
    const pts: [number, number, number][] = rawPts.map(([dx, dy, dz]) => [
      cx + clamp(ox0 + dx * lenScale, -lim, lim),
      Math.max(minY, startY + dy * lenScale),
      cz + clamp(oz0 + dz * lenScale, -lim, lim),
    ])

    const xs = pts.map((p) => p[0])
    const zs = pts.map((p) => p[2])
    out.push({
      id: 'inverted-overgrowth',
      part: 'blade',
      shape: 'ribbon',
      centre: [
        (Math.min(...xs) + Math.max(...xs)) * 0.5,
        (pts[0][1] + pts[pts.length - 1][1]) * 0.5,
        (Math.min(...zs) + Math.max(...zs)) * 0.5,
      ],
      size: [width, Math.max(0.01, pts[0][1] - pts[pts.length - 1][1]), 0.004],
      rotation: [0, 0, 0],
      material: 'grass',
      square,
      points: pts,
      color: GRASS_COLOR,
      baseColor: GRASS_DEEP_COLOR,
    })
  }

  // Gently curving vines with smaller, numerous leaves alternating sides and tilting outward.
  const vineR = cfg.vineRadius
  const vineLim = Math.max(0, SQUARE_HALF_LIMIT - vineR - 0.045)
  const baseVineAngle = rnd() * Math.PI * 2
  const vineSamples = 6

  for (let i = 0; i < cfg.vines; i++) {
    const angle = baseVineAngle + (i / Math.max(1, cfg.vines)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
    const dist = Math.min(vineLim, matAttachR * (0.45 + rnd() * 0.45))
    const ox = clamp(matOx + Math.cos(angle) * dist, -vineLim, vineLim)
    const oz = clamp(matOz + Math.sin(angle) * dist, -vineLim, vineLim)
    const vineStartY = topY - matThick * 0.35
    const vineLen = Math.min(randRange(rnd, cfg.vineLength), Math.max(0.05, vineStartY - minY - vineR))
    const botY = vineStartY - vineLen
    const driftAngle = angle + (rnd() - 0.5) * 0.9
    const driftMag = 0.08 + rnd() * 0.08
    const driftX = Math.cos(driftAngle) * driftMag
    const driftZ = Math.sin(driftAngle) * driftMag
    const perpX = -Math.sin(driftAngle)
    const perpZ = Math.cos(driftAngle)
    const phase = rnd() * Math.PI * 2
    const sway = 0.045 + rnd() * 0.045

    const pts: [number, number, number][] = []
    for (let k = 0; k <= vineSamples; k++) {
      const t = k / vineSamples
      const arc = Math.sin(t * Math.PI * 0.55)
      const wave = Math.sin(t * Math.PI * 1.35 + phase) * Math.sin(t * Math.PI) * sway
      const px = cx + clamp(ox + driftX * arc + perpX * wave, -vineLim, vineLim)
      const pz = cz + clamp(oz + driftZ * arc + perpZ * wave, -vineLim, vineLim)
      pts.push([px, lerp(vineStartY, botY, t), pz])
    }

    out.push({
      id: 'inverted-overgrowth',
      part: 'vine',
      shape: 'tube',
      centre: [cx + ox, (vineStartY + botY) * 0.5, cz + oz],
      size: [vineR * 2, vineLen, vineR * 2],
      rotation: [0, 0, 0],
      material: 'vine',
      square,
      points: pts,
      tubeRadius: vineR,
    })

    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
    for (let j = 0; j < cfg.leavesPerVine; j++) {
      const side = j % 2 === 0 ? 1 : -1
      const t = (j + 0.5) / cfg.leavesPerVine
      const stemPt = curve.getPoint(t)
      const leafLen = randRange(rnd, cfg.leafSize)
      const leafWid = leafLen * (0.52 + rnd() * 0.14)
      const leafThick = 0.003
      const baseYaw = driftAngle + j * 0.45
      const leafYaw = baseYaw + side * (Math.PI * 0.5) + (rnd() - 0.5) * 0.3
      const leafPitch = (rnd() * 2 - 1) * 0.2
      const leafRoll = -(0.45 + rnd() * 0.35)
      const leafHalfBound = 0.5 * Math.hypot(leafLen, leafWid) + leafThick * 0.5 + 0.002
      const leafLim = Math.max(0, SQUARE_HALF_LIMIT - leafHalfBound)
      const outDist = vineR + leafLen * 0.42
      const lx = clamp(stemPt.x - cx + Math.cos(leafYaw) * outDist, -leafLim, leafLim)
      const lz = clamp(stemPt.z - cz - Math.sin(leafYaw) * outDist, -leafLim, leafLim)
      const ly = Math.max(minY + leafHalfBound, stemPt.y - Math.sin(Math.abs(leafRoll)) * leafLen * 0.25)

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
          layoutShrineToThils(PROPS['shrine-to-thils'], cx, cz, floorY, square, plan.entrySide, rnd, out)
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

function makeGoldMaterial(glow: number, isFlat: boolean, roughness = 0.4): THREE.MeshStandardMaterial {
  const clampedGlow = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(GOLD_COLOR[0], GOLD_COLOR[1], GOLD_COLOR[2]),
    emissive: new THREE.Color(
      GOLD_COLOR[0] * clampedGlow,
      GOLD_COLOR[1] * clampedGlow,
      GOLD_COLOR[2] * clampedGlow,
    ),
    metalness: 0.8,
    roughness,
    ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
  })
}

function sampleRainbow(t: number): RgbColor {
  const stops: RgbColor[] = [
    [1.0, 0.16, 0.14], // red
    [1.0, 0.78, 0.12], // gold
    [0.16, 0.92, 0.38], // green
    [0.12, 0.88, 1.0], // cyan
    [0.68, 0.24, 1.0], // violet
  ]
  const wrapped = ((t % 1) + 1) % 1
  const scaled = wrapped * stops.length
  const i0 = Math.floor(scaled) % stops.length
  const i1 = (i0 + 1) % stops.length
  const f = scaled - Math.floor(scaled)
  return [
    lerp(stops[i0][0], stops[i1][0], f),
    lerp(stops[i0][1], stops[i1][1], f),
    lerp(stops[i0][2], stops[i1][2], f),
  ]
}

function makeGlassEnvMap(): THREE.DataTexture {
  const width = 128
  const height = 64
  const data = new Uint8Array(width * height * 4)

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height
    const theta = (1 - v) * Math.PI
    const dy = Math.cos(theta)

    // Strong rainbow bands near the horizon, darker at zenith/centre and nadir.
    const horizonBand = Math.exp(-Math.pow(dy / 0.34, 2))
    const upperRim = Math.exp(-Math.pow((dy - 0.28) / 0.12, 2)) * 0.65
    const bandStrength = Math.min(1, horizonBand + upperRim)

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width
      const [rbR, rbG, rbB] = sampleRainbow(u * 2 + dy * 0.35)

      let r = 0.03 + rbR * bandStrength * 0.95
      let g = 0.045 + rbG * bandStrength * 0.95
      let b = 0.1 + rbB * bandStrength * 0.95

      // Crisp specular white-rainbow glints along the horizon edge.
      const glint = Math.pow(0.5 + 0.5 * Math.cos(u * Math.PI * 6 + dy * 2.5), 6) * horizonBand * 0.35
      r += glint
      g += glint
      b += glint

      const idx = (y * width + x) * 4
      data[idx] = Math.round(clamp(r, 0, 1) * 255)
      data[idx + 1] = Math.round(clamp(g, 0, 1) * 255)
      data[idx + 2] = Math.round(clamp(b, 0, 1) * 255)
      data[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
  tex.mapping = THREE.EquirectangularReflectionMapping
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

function makeRibbonGeometry(
  pts: readonly [number, number, number][],
  width: number,
  baseColor: RgbColor,
  tipColor: RgbColor,
): THREE.BufferGeometry {
  const count = pts.length
  const positions = new Float32Array(count * 2 * 3)
  const normals = new Float32Array(count * 2 * 3)
  const colors = new Float32Array(count * 2 * 3)
  const indices: number[] = []

  const dxEnd = pts[count - 1][0] - pts[0][0]
  const dzEnd = pts[count - 1][2] - pts[0][2]
  const horizLen = Math.hypot(dxEnd, dzEnd)
  const sx = horizLen > 1e-6 ? -dzEnd / horizLen : 1
  const sz = horizLen > 1e-6 ? dxEnd / horizLen : 0

  const cBase = srgbColor(baseColor)
  const cTip = srgbColor(tipColor)
  const c = new THREE.Color()

  for (let k = 0; k < count; k++) {
    const t = count > 1 ? k / (count - 1) : 0
    const halfW = width * 0.5 * (1 - 0.88 * t * t)
    const [px, py, pz] = pts[k]

    const prev = pts[Math.max(0, k - 1)]
    const next = pts[Math.min(count - 1, k + 1)]
    const tx = next[0] - prev[0]
    const ty = next[1] - prev[1]
    const tz = next[2] - prev[2]
    let nx = -sz * ty
    let ny = sz * tx - sx * tz
    let nz = sx * ty
    const nLen = Math.hypot(nx, ny, nz)
    if (nLen > 1e-6) {
      nx /= nLen
      ny /= nLen
      nz /= nLen
    } else {
      nx = 0
      ny = 1
      nz = 0
    }

    c.copy(cBase).lerp(cTip, t)

    for (const side of [-1, 1] as const) {
      const v3 = (k * 2 + (side === -1 ? 0 : 1)) * 3
      positions[v3] = px + side * halfW * sx
      positions[v3 + 1] = py
      positions[v3 + 2] = pz + side * halfW * sz
      normals[v3] = nx
      normals[v3 + 1] = ny
      normals[v3 + 2] = nz
      colors[v3] = c.r
      colors[v3 + 1] = c.g
      colors[v3 + 2] = c.b
    }

    if (k < count - 1) {
      const i0 = k * 2
      indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2)
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geom.setIndex(indices)
  return geom
}

const SHRINE_FLICKER_MIN_FACTOR = 0.6
const SHRINE_FLAME_FLICKER_SCALE = 1 / 3
const SHRINE_FLICKER_BANDS: readonly [Range, number][] = [
  [[3.1, 4.8], 0.5],
  [[5.1, 6.8], 0.3],
  [[7.2, 9.0], 0.2],
]

interface FlickerTerm {
  freq: number
  phase: number
  weight: number
}

interface ShrineFlicker {
  terms: readonly FlickerTerm[]
}

function makeShrineFlicker(square: readonly [number, number]): ShrineFlicker {
  const rnd = seeded(pieceSeed(0, 'shrine-to-thils', square[0], square[1]))
  const terms = SHRINE_FLICKER_BANDS.map(([freqRange, weight]) => ({
    freq: randRange(rnd, freqRange),
    phase: rnd() * Math.PI * 2,
    weight,
  }))
  return { terms }
}

function sampleShrineFlicker(flicker: ShrineFlicker, speed: number, timeSec: number): number {
  let sum = 0
  for (const term of flicker.terms) {
    sum += term.weight * Math.sin(2 * Math.PI * term.freq * speed * timeSec + term.phase)
  }
  return sum
}

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const LOCAL_X = new THREE.Vector3(1, 0, 0)
const DEFAULT_BEACON_PATTERN: readonly number[] = [1, 0, 1, 0, 1, 1, 1, 0, 0, 0]

function hashSlot(index: number, slot: number): number {
  let h = (Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(slot + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

function wrap01(v: number): number {
  return ((v % 1) + 1) % 1
}

interface StriderAnim {
  meshes: THREE.Mesh[]
  basePositions: [number, number, number][]
  material: THREE.MeshStandardMaterial
  baseOpacity: number
  facingX: number
  facingZ: number
}

interface EmissiveAnim {
  material: THREE.MeshStandardMaterial
  baseEmissive: THREE.Color
  lag: number
}

interface GlassAnim {
  mesh: THREE.Mesh
  baseQuat: THREE.Quaternion
  baseY: number
  speed: number
  bobPhase: number
}

interface DewAnim {
  mesh: THREE.Mesh
  minY: number
  maxY: number
  startFrac: number
  baseScaleX: number
  baseScaleY: number
  baseScaleZ: number
}

interface PeelAnim {
  mesh: THREE.Mesh
  baseQuat: THREE.Quaternion
  pivotX: number
  pivotY: number
  pivotZ: number
  offsetFromPivot: THREE.Vector3
  phase: number
}

interface PetalAnim {
  mesh: THREE.Mesh
  baseQuat: THREE.Quaternion
  pivotX: number
  pivotY: number
  pivotZ: number
  localOffsetFromPivot: THREE.Vector3
  phase: number
}

/** Three.js meshes and lights for terrain feature props, sharing geometries and materials and disposing all GPU resources. */
export class TerrainProps {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures: THREE.Texture[] = []
  private readonly lights: THREE.Light[] = []
  private readonly shrineLights: { light: THREE.PointLight; baseIntensity: number; flicker: ShrineFlicker }[] = []
  private readonly shrineFlames: { mesh: THREE.Mesh; baseScaleY: number; baseY: number; flicker: ShrineFlicker }[] = []
  private readonly striders: StriderAnim[] = []
  private readonly beaconLenses: EmissiveAnim[] = []
  private readonly beaconLights: { light: THREE.PointLight; baseIntensity: number }[] = []
  private readonly breathingRunes: EmissiveAnim[] = []
  private readonly glassShards: GlassAnim[] = []
  private readonly sparks: THREE.Mesh[] = []
  private readonly sparkLights: { light: THREE.PointLight; baseIntensity: number }[] = []
  private readonly dewDrops: DewAnim[] = []
  private readonly meadowPeels: PeelAnim[] = []
  private readonly flowerPetals: PetalAnim[] = []
  private readonly scratchQuat = new THREE.Quaternion()
  private readonly scratchVec = new THREE.Vector3()
  private disposed = false

  constructor(specs: readonly PropSpec[]) {
    let hexGeom: THREE.CylinderGeometry | null = null
    let octGeom: THREE.CylinderGeometry | null = null
    let boxGeom: THREE.BoxGeometry | null = null
    let sphereGeom: THREE.SphereGeometry | null = null
    const cylGeoms = new Map<string, THREE.CylinderGeometry>()
    const coneGeoms = new Map<number, THREE.ConeGeometry>()
    const ringGeoms = new Map<string, THREE.BufferGeometry>()
    const discGeoms = new Map<number, THREE.CircleGeometry>()
    const torusGeoms = new Map<string, THREE.TorusGeometry>()

    const basaltMats = new Map<string, THREE.MeshStandardMaterial>()
    let waxMat: THREE.MeshStandardMaterial | null = null
    let chalkMat: THREE.MeshStandardMaterial | null = null
    let ropeMat: THREE.MeshStandardMaterial | null = null
    let lanternGlassMat: THREE.MeshStandardMaterial | null = null
    let glassMat: THREE.MeshPhysicalMaterial | null = null
    let glassEnvMap: THREE.DataTexture | null = null
    let rootMat: THREE.MeshStandardMaterial | null = null
    let vineMat: THREE.MeshStandardMaterial | null = null
    const brassMats = new Map<string, THREE.MeshStandardMaterial>()
    const cableMats = new Map<string, THREE.MeshStandardMaterial>()
    const grassMats = new Map<string, THREE.MeshStandardMaterial>()
    const goldMats = new Map<string, THREE.MeshStandardMaterial>()
    const flameMats = new Map<string, THREE.MeshBasicMaterial>()
    const canvasMats = new Map<string, THREE.MeshStandardMaterial>()
    const leatherMats = new Map<string, THREE.MeshStandardMaterial>()
    const flowerMats = new Map<string, THREE.MeshStandardMaterial>()
    const runeMats = new Map<string, THREE.MeshStandardMaterial>()
    const strideMats = new Map<string, THREE.ShaderMaterial>()
    const strideCrackleMats = new Map<string, THREE.MeshBasicMaterial>()
    const openingMats = new Map<string, THREE.MeshBasicMaterial>()
    const stoneCutMats = new Map<string, THREE.MeshStandardMaterial>()
    const passageFloorMats = new Map<string, THREE.MeshStandardMaterial>()
    const blanketMats = new Map<string, THREE.MeshStandardMaterial>()
    const paperMats = new Map<string, THREE.MeshStandardMaterial>()
    const scratchMats = new Map<string, THREE.MeshStandardMaterial>()
    const beaconLensMats = new Map<string, THREE.MeshStandardMaterial>()
    const strideGhostMats = new Map<string, THREE.MeshStandardMaterial>()
    const quantumMats = new Map<string, THREE.MeshStandardMaterial>()
    const paintMats = new Map<string, THREE.MeshStandardMaterial>()
    const dewMats = new Map<string, THREE.MeshStandardMaterial>()
    const shrineFlickers = new Map<string, ShrineFlicker>()
    const striderGroups = new Map<string, StriderAnim>()
    const flowerClusters: { sqKey: string; x: number; z: number; phase: number }[] = []
    const glassCfg = FLAVOR_PROPS['hanging-glass']
    const runeCfg = FLAVOR_PROPS['breathing-runes']
    const dewCfg = FLAVOR_PROPS['ceiling-grass']

    const getShrineFlicker = (square: readonly [number, number]): ShrineFlicker => {
      const key = `${square[0]}:${square[1]}`
      let f = shrineFlickers.get(key)
      if (!f) {
        f = makeShrineFlicker(square)
        shrineFlickers.set(key, f)
      }
      return f
    }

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

    const getCylGeom = (topScale = 1): THREE.CylinderGeometry => {
      const key = topScale.toFixed(3)
      let g = cylGeoms.get(key)
      if (!g) {
        g = new THREE.CylinderGeometry(0.5 * topScale, 0.5, 1, 16)
        cylGeoms.set(key, g)
        this.geometries.push(g)
      }
      return g
    }

    const getSphereGeom = (): THREE.SphereGeometry => {
      if (!sphereGeom) {
        sphereGeom = new THREE.SphereGeometry(0.5, 16, 12)
        this.geometries.push(sphereGeom)
      }
      return sphereGeom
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

    const getBasaltMat = (color: RgbColor = PROP_MATERIALS.stone): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = basaltMats.get(key)
      if (!m) {
        m = makeBasaltMaterial(srgbColor(color))
        basaltMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getGoldMat = (glow: number, isFlat: boolean, roughness = 0.4): THREE.MeshStandardMaterial => {
      const clamped = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
      const key = `${clamped.toFixed(4)}:${isFlat ? 1 : 0}:${roughness.toFixed(3)}`
      let m = goldMats.get(key)
      if (!m) {
        m = makeGoldMaterial(clamped, isFlat, roughness)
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

    const getBrassMat = (color: RgbColor = BRASS_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = brassMats.get(key)
      if (!m) {
        const isDefault = key === rgbKey(BRASS_COLOR)
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          metalness: isDefault ? 0.85 : 0.5,
          roughness: isDefault ? 0.35 : 0.6,
        })
        brassMats.set(key, m)
        this.materials.push(m)
      }
      return m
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

    const getCableMat = (color: RgbColor = CABLE_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = cableMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.58,
          metalness: 0.45,
        })
        cableMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getRopeMat = (): THREE.MeshStandardMaterial => {
      if (!ropeMat) {
        ropeMat = new THREE.MeshStandardMaterial({
          color: srgbColor(ROPE_COLOR),
          roughness: 0.92,
          metalness: 0,
        })
        this.materials.push(ropeMat)
      }
      return ropeMat
    }

    const getLeatherMat = (color: RgbColor): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = leatherMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.72,
          metalness: 0.04,
        })
        leatherMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getLanternGlassMat = (): THREE.MeshStandardMaterial => {
      if (!lanternGlassMat) {
        const col = srgbColor(LANTERN_GLASS_COLOR)
        const glow = Math.min(0.2, Math.max(0, LANTERN_GLASS_GLOW))
        lanternGlassMat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col.clone().multiplyScalar(glow),
          roughness: 0.25,
          metalness: 0.05,
        })
        this.materials.push(lanternGlassMat)
      }
      return lanternGlassMat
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

    const getGlassEnvMap = (): THREE.DataTexture => {
      if (!glassEnvMap) {
        glassEnvMap = makeGlassEnvMap()
        this.textures.push(glassEnvMap)
      }
      return glassEnvMap
    }

    const getGlassMat = (): THREE.MeshPhysicalMaterial => {
      if (!glassMat) {
        const glassCfg = PROPS['gate-glass-shards']
        glassMat = new THREE.MeshPhysicalMaterial({
          color: srgbColor(GLASS_COLOR),
          roughness: 0.08,
          metalness: 0.05,
          ior: 1.5,
          reflectivity: 0.9,
          iridescence: 1,
          iridescenceIOR: glassCfg?.iridescenceIOR ?? 1.6,
          iridescenceThicknessRange: glassCfg?.iridescenceThicknessRange ?? [100, 800],
          envMap: getGlassEnvMap(),
          envMapIntensity: glassCfg?.envMapIntensity ?? 1.4,
          transparent: true,
          opacity: glassCfg?.opacity ?? 0.55,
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
        const rim = srgbColor(STRIDE_RIM_COLOR)
        m = new THREE.ShaderMaterial({
          transparent: false,
          blending: THREE.NormalBlending,
          depthWrite: true,
          toneMapped: true,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          uniforms: {
            uCoreColor: { value: new THREE.Vector3(core.r, core.g, core.b) },
            uEdgeColor: { value: new THREE.Vector3(edge.r, edge.g, edge.b) },
            uRimColor: { value: new THREE.Vector3(rim.r, rim.g, rim.b) },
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
            uniform vec3 uRimColor;
            uniform float uGlow;
            varying vec2 vPos;

            void main() {
              float r = clamp(length(vPos), 0.0, 1.0);
              float a = atan(vPos.y, vPos.x);
              float swirl1 = 0.5 + 0.5 * sin(a * 3.0 + r * 9.0 + sin(a * 2.0 - r * 4.0) * 0.8);
              float swirl2 = 0.5 + 0.5 * cos(a * 5.0 - r * 6.5);
              float swirl = mix(swirl1, swirl2, 0.35);

              float coreFactor = 1.0 - smoothstep(0.05, 0.31, r + (swirl - 0.5) * 0.04);
              float rimFactor = smoothstep(0.68, 0.94, r);

              vec3 baseCol = mix(uEdgeColor, uCoreColor, coreFactor);
              vec3 col = mix(baseCol, uRimColor, rimFactor);
              float midSwirl = 0.85 + 0.25 * swirl;
              float brightness = mix(0.62 * midSwirl, 1.05, coreFactor) * (1.0 - 0.42 * rimFactor);
              gl_FragColor = vec4(col * (uGlow * brightness), 1.0);
            }
          `,
        })
        strideMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getStrideCrackleMat = (glow: number, color: RgbColor = STRIDE_CORE_COLOR): THREE.MeshBasicMaterial => {
      const key = `${rgbKey(color)}:${glow.toFixed(4)}`
      let m = strideCrackleMats.get(key)
      if (!m) {
        m = new THREE.MeshBasicMaterial({
          color: srgbColor(color).multiplyScalar(glow * 1.15),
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

    const getGrassMat = (color: RgbColor, vertexColors = false): THREE.MeshStandardMaterial => {
      const key = vertexColors ? 'vertexColors' : rgbKey(color)
      let m = grassMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: vertexColors ? new THREE.Color(1, 1, 1) : srgbColor(color),
          vertexColors,
          roughness: 0.78,
          metalness: 0,
          side: THREE.DoubleSide,
        })
        grassMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getRootMat = (): THREE.MeshStandardMaterial => {
      if (!rootMat) {
        rootMat = new THREE.MeshStandardMaterial({
          color: srgbColor(ROOT_MAT_COLOR),
          roughness: 0.94,
          metalness: 0,
        })
        this.materials.push(rootMat)
      }
      return rootMat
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

    const getStoneCutMat = (color: RgbColor, isFlat: boolean): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${isFlat ? 1 : 0}`
      let m = stoneCutMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.72,
          metalness: 0,
          ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
        })
        stoneCutMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getPassageFloorMat = (color: RgbColor): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = passageFloorMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.85,
          metalness: 0.05,
        })
        passageFloorMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getBlanketMat = (color: RgbColor = BLANKET_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = blanketMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.94,
          metalness: 0,
        })
        blanketMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getPaperMat = (color: RgbColor = PAPER_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = paperMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.9,
          metalness: 0,
        })
        paperMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getScratchMat = (color: RgbColor = SCRATCH_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = scratchMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.88,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
        scratchMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getBeaconLensMat = (color: RgbColor = BEACON_LENS_COLOR, glow = 1.2): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${glow.toFixed(4)}`
      let m = beaconLensMats.get(key)
      if (!m) {
        const col = srgbColor(color)
        m = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col.clone().multiplyScalar(glow),
          roughness: 0.2,
          metalness: 0.1,
          toneMapped: true,
        })
        beaconLensMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getStrideGhostMat = (
      color: RgbColor = STRIDE_EDGE_COLOR,
      opacity = 0.18,
      glow = 0.35,
    ): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${opacity.toFixed(4)}:${glow.toFixed(4)}`
      let m = strideGhostMats.get(key)
      if (!m) {
        const col = srgbColor(color)
        m = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col.clone().multiplyScalar(glow),
          roughness: 0.35,
          metalness: 0,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: true,
        })
        strideGhostMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getQuantumMat = (color: RgbColor = QUANTUM_COLOR, glow = QUANTUM_GLOW): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${glow.toFixed(4)}`
      let m = quantumMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          emissive: srgbColor(QUANTUM_GLINT_COLOR).multiplyScalar(glow),
          roughness: 0.25,
          metalness: 0.25,
          flatShading: true,
        })
        quantumMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getPaintMat = (color: RgbColor = PAINT_COLOR, isFlat = false): THREE.MeshStandardMaterial => {
      const key = `${rgbKey(color)}:${isFlat ? 1 : 0}`
      let m = paintMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.88,
          metalness: 0,
          side: THREE.DoubleSide,
          ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
        })
        paintMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const getDewMat = (color: RgbColor = DEW_COLOR): THREE.MeshStandardMaterial => {
      const key = rgbKey(color)
      let m = dewMats.get(key)
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: srgbColor(color),
          roughness: 0.14,
          metalness: 0.1,
          transparent: true,
          opacity: 0.78,
        })
        dewMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    const resolveMaterial = (spec: PropSpec, isFlat: boolean): THREE.Material => {
      switch (spec.material) {
        case 'gold':
          return getGoldMat(spec.glow ?? 0.3, isFlat, spec.roughness)
        case 'wax':
          return getWaxMat()
        case 'flame': {
          const shrineCfg = PROPS['shrine-to-thils']
          return getFlameMat(spec.color ?? shrineCfg?.flameColor ?? [1, 0.72, 0.38], spec.glow ?? shrineCfg?.flameGlow ?? 2.2)
        }
        case 'brass':
          return getBrassMat(spec.color ?? BRASS_COLOR)
        case 'canvas':
          return getCanvasMat(spec.color ?? PROPS['strider-remains']?.canvasColor ?? [0.78, 0.72, 0.6])
        case 'chalk':
          return getChalkMat()
        case 'flower':
          return getFlowerMat(spec.color ?? [0.72, 0.16, 0.14], isFlat)
        case 'cable':
          return getCableMat(spec.color ?? CABLE_COLOR)
        case 'rope':
          return getRopeMat()
        case 'leather':
          return getLeatherMat(spec.color ?? LEATHER_COLOR)
        case 'lanternGlass':
          return getLanternGlassMat()
        case 'rune':
          return getRuneMat(spec.glow ?? PROPS['transit-rune-pair']?.glow ?? 0.9)
        case 'glass':
          return getGlassMat()
        case 'stride':
          if (spec.opacity !== undefined) {
            return getStrideGhostMat(spec.color ?? STRIDE_EDGE_COLOR, spec.opacity, spec.glow ?? 0.35)
          }
          return getStrideMat(spec.glow ?? PROPS['pool-of-raw-stride-energy']?.glow ?? 1.6)
        case 'strideCrackle':
          return getStrideCrackleMat(spec.glow ?? PROPS['pool-of-raw-stride-energy']?.glow ?? 1.6, spec.color ?? STRIDE_CORE_COLOR)
        case 'grass':
          return getGrassMat(spec.color ?? GRASS_COLOR, spec.shape === 'ribbon')
        case 'rootMat':
          return getRootMat()
        case 'vine':
          return getVineMat()
        case 'opening':
          return getOpeningMat(spec.color ?? OPENING_COLOR)
        case 'stoneCut':
          return getStoneCutMat(spec.color ?? STONE_CUT_COLOR, isFlat)
        case 'passageFloor':
          return getPassageFloorMat(spec.color ?? OPENING_COLOR)
        case 'blanket':
          return getBlanketMat(spec.color ?? BLANKET_COLOR)
        case 'paper':
          return getPaperMat(spec.color ?? PAPER_COLOR)
        case 'scratch':
          return getScratchMat(spec.color ?? SCRATCH_COLOR)
        case 'beaconLens':
          return getBeaconLensMat(spec.color ?? BEACON_LENS_COLOR, spec.glow ?? 1.2)
        case 'quantum':
          return getQuantumMat(spec.color ?? QUANTUM_COLOR, spec.glow ?? QUANTUM_GLOW)
        case 'paint':
          return getPaintMat(spec.color ?? PAINT_COLOR, isFlat)
        case 'dew':
          return getDewMat(spec.color ?? DEW_COLOR)
        default:
          return getBasaltMat(spec.color ?? PROP_MATERIALS.stone)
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
        if (spec.id === 'shrine-to-thils') {
          this.shrineLights.push({
            light,
            baseIntensity: light.intensity,
            flicker: getShrineFlicker(spec.square),
          })
        } else if (spec.id === 'survey-beacon') {
          this.beaconLights.push({ light, baseIntensity: light.intensity })
        } else if (spec.id === 'static-sparks') {
          this.sparkLights.push({ light, baseIntensity: light.intensity })
        }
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
        spec.material === 'strideCrackle' ||
        spec.material === 'beaconLens'
      const resolvedMaterial = resolveMaterial(spec, isFlat)
      let meshMaterial = resolvedMaterial
      let striderEntry: StriderAnim | null = null

      if (spec.part === 'strider-body') {
        const sqKey = `${spec.square[0]}:${spec.square[1]}`
        striderEntry = striderGroups.get(sqKey) ?? null
        if (!striderEntry) {
          const cloned = resolvedMaterial.clone()
          this.materials.push(cloned)
          if (cloned instanceof THREE.MeshStandardMaterial) {
            let fx = 0
            let fz = 1
            if (spec.facing) {
              const len = Math.hypot(spec.facing[0], spec.facing[2])
              if (len > 1e-6) {
                fx = spec.facing[0] / len
                fz = spec.facing[2] / len
              }
            } else {
              this.scratchQuat.setFromEuler(new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]))
              this.scratchVec.set(0, 0, 1).applyQuaternion(this.scratchQuat)
              const len = Math.hypot(this.scratchVec.x, this.scratchVec.z)
              if (len > 1e-6) {
                fx = this.scratchVec.x / len
                fz = this.scratchVec.z / len
              }
            }
            striderEntry = {
              meshes: [],
              basePositions: [],
              material: cloned,
              baseOpacity: cloned.opacity,
              facingX: fx,
              facingZ: fz,
            }
            striderGroups.set(sqKey, striderEntry)
            this.striders.push(striderEntry)
          }
        }
        if (striderEntry) {
          meshMaterial = striderEntry.material
        }
      } else if (spec.part === 'beacon-lens') {
        const cloned = resolvedMaterial.clone()
        this.materials.push(cloned)
        meshMaterial = cloned
        if (cloned instanceof THREE.MeshStandardMaterial) {
          this.beaconLenses.push({
            material: cloned,
            baseEmissive: cloned.emissive.clone(),
            lag: 0,
          })
        }
      } else if (spec.part === 'rune-breath') {
        const cloned = resolvedMaterial.clone()
        this.materials.push(cloned)
        meshMaterial = cloned
        if (cloned instanceof THREE.MeshStandardMaterial) {
          this.breathingRunes.push({
            material: cloned,
            baseEmissive: cloned.emissive.clone(),
            lag: spec.shape === 'glyph' ? 0 : (runeCfg?.veinLag ?? 0.45),
          })
        }
      }

      if (spec.shape === 'glyph') {
        const glyphGroup = new THREE.Group()
        glyphGroup.name = spec.part
        glyphGroup.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        glyphGroup.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2])
        glyphGroup.userData.noGBuffer = true
        const box = getBoxGeom()
        for (const stroke of spec.strokes ?? []) {
          const strokeMesh = new THREE.Mesh(box, meshMaterial)
          strokeMesh.position.set(stroke.offset[0], stroke.offset[1], stroke.offset[2])
          strokeMesh.rotation.set(stroke.rotation[0], stroke.rotation[1], stroke.rotation[2])
          strokeMesh.scale.set(stroke.size[0], stroke.size[1], stroke.size[2])
          strokeMesh.castShadow = false
          strokeMesh.receiveShadow = true
          strokeMesh.userData.noGBuffer = true
          glyphGroup.add(strokeMesh)
        }
        this.group.add(glyphGroup)
        continue
      }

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
          geometry = getCylGeom(spec.topScale ?? 1)
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'cone':
          geometry = getConeGeom(spec.segments ?? 12)
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'ellipsoid':
          geometry = getSphereGeom()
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
          const tubularSegs = pts.length > 10 ? Math.min(96, Math.max(48, pts.length * 2)) : 20
          const radialSegs = pts.length > 10 ? 6 : 8
          geometry = new THREE.TubeGeometry(curve, tubularSegs, spec.tubeRadius ?? 0.01, radialSegs, false)
          this.geometries.push(geometry)
          break
        }
        case 'ribbon': {
          const pts = spec.points ?? []
          if (pts.length < 2) continue
          geometry = makeRibbonGeometry(
            pts,
            spec.size[0],
            spec.baseColor ?? GRASS_DEEP_COLOR,
            spec.color ?? GRASS_COLOR,
          )
          this.geometries.push(geometry)
          break
        }
      }

      const mesh = new THREE.Mesh(geometry, meshMaterial)
      if (spec.shape === 'tube' || spec.shape === 'ribbon') {
        mesh.position.set(0, 0, 0)
        mesh.rotation.set(0, 0, 0)
      } else {
        mesh.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
        mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2])
      }
      mesh.scale.set(scale[0], scale[1], scale[2])

      mesh.name = spec.part
      if (isGlow || spec.material === 'opening' || spec.noGBuffer) {
        mesh.castShadow = false
        mesh.receiveShadow = false
        mesh.userData.noGBuffer = true
      } else if (isFlat) {
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.userData.noGBuffer = true
      } else if (spec.material === 'scratch') {
        mesh.castShadow = false
        mesh.receiveShadow = true
      } else {
        mesh.castShadow = true
        mesh.receiveShadow = true
      }

      if (spec.id === 'shrine-to-thils' && spec.material === 'flame' && spec.shape === 'cone') {
        this.shrineFlames.push({
          mesh,
          baseScaleY: scale[1],
          baseY: spec.centre[1],
          flicker: getShrineFlicker(spec.square),
        })
      }

      if (striderEntry) {
        striderEntry.meshes.push(mesh)
        striderEntry.basePositions.push([spec.centre[0], spec.centre[1], spec.centre[2]])
      } else if (spec.part === 'glass-turn') {
        const rnd = seeded(pieceSeed(this.glassShards.length, spec.id, spec.square[0], spec.square[1]))
        const dir = rnd() < 0.5 ? 1 : -1
        const speed = dir * randRange(rnd, glassCfg?.turnSpeed ?? [0.15, 0.35])
        this.glassShards.push({
          mesh,
          baseQuat: mesh.quaternion.clone(),
          baseY: spec.centre[1],
          speed,
          bobPhase: rnd() * Math.PI * 2,
        })
      } else if (spec.part === 'spark') {
        this.sparks.push(mesh)
      } else if (spec.part === 'dew') {
        const hy = spec.size[1] * 0.5
        const dewRange = dewCfg?.dewHeight ?? [0.3, 1.8]
        const defaultSpan = Math.max(0.05, dewRange[1] - dewRange[0] - spec.size[1])
        let minY: number
        let maxY: number
        if (spec.heightRange) {
          minY = spec.heightRange[0]
          maxY = spec.heightRange[1]
        } else if (spec.centre[1] >= dewRange[0] + hy && spec.centre[1] <= dewRange[1] - hy) {
          minY = dewRange[0] + hy
          maxY = dewRange[1] - hy
        } else {
          minY = spec.centre[1] - defaultSpan * 0.5
          maxY = spec.centre[1] + defaultSpan * 0.5
        }
        const span = Math.max(1e-4, maxY - minY)
        this.dewDrops.push({
          mesh,
          minY,
          maxY,
          startFrac: Math.min(1, Math.max(0, (spec.centre[1] - minY) / span)),
          baseScaleX: scale[0],
          baseScaleY: scale[1],
          baseScaleZ: scale[2],
        })
      } else if (spec.part === 'meadow-peel') {
        const [px, py, pz] = spec.pivot ?? spec.centre
        const rnd = seeded(pieceSeed(this.meadowPeels.length, spec.id, spec.square[0], spec.square[1]))
        this.meadowPeels.push({
          mesh,
          baseQuat: mesh.quaternion.clone(),
          pivotX: px,
          pivotY: py,
          pivotZ: pz,
          offsetFromPivot: new THREE.Vector3(spec.centre[0] - px, spec.centre[1] - py, spec.centre[2] - pz),
          phase: rnd() * Math.PI * 2,
        })
      } else if (spec.part === 'flower-petal') {
        const [px, py, pz] = spec.pivot ?? spec.centre
        const sqKey = `${spec.square[0]}:${spec.square[1]}`
        let cluster = flowerClusters.find((c) => c.sqKey === sqKey && Math.hypot(px - c.x, pz - c.z) < 0.04)
        if (!cluster) {
          const rnd = seeded(pieceSeed(flowerClusters.length, spec.id, spec.square[0], spec.square[1]))
          cluster = { sqKey, x: px, z: pz, phase: rnd() * Math.PI * 2 }
          flowerClusters.push(cluster)
        }
        const baseQuat = mesh.quaternion.clone()
        const localOffsetFromPivot = new THREE.Vector3(
          spec.centre[0] - px,
          spec.centre[1] - py,
          spec.centre[2] - pz,
        ).applyQuaternion(this.scratchQuat.copy(baseQuat).invert())
        this.flowerPetals.push({
          mesh,
          baseQuat,
          pivotX: px,
          pivotY: py,
          pivotZ: pz,
          localOffsetFromPivot,
          phase: cluster.phase,
        })
      }

      this.group.add(mesh)
    }
  }

  /** Advance animated prop state (shrine flicker and flavor props); returns true when anything animates. */
  update(timeSec: number): boolean {
    if (this.disposed) return false
    let animated = this.updateShrine(timeSec)
    if (this.updateStriders(timeSec)) animated = true
    if (this.updateBeacon(timeSec)) animated = true
    if (this.updateBreathingRunes(timeSec)) animated = true
    if (this.updateGlassShards(timeSec)) animated = true
    if (this.updateSparks(timeSec)) animated = true
    if (this.updateDewDrops(timeSec)) animated = true
    if (this.updateMeadowPeels(timeSec)) animated = true
    if (this.updateFlowerPetals(timeSec)) animated = true
    return animated
  }

  private updateShrine(timeSec: number): boolean {
    if (this.shrineLights.length === 0 && this.shrineFlames.length === 0) return false
    const shrineCfg = PROPS['shrine-to-thils']
    const amount = shrineCfg?.flickerAmount ?? 0.18
    const speed = shrineCfg?.flickerSpeed ?? 1.0
    if (amount <= 0) return false

    for (const entry of this.shrineLights) {
      const wave = sampleShrineFlicker(entry.flicker, speed, timeSec)
      const factor = Math.max(SHRINE_FLICKER_MIN_FACTOR, 1 + amount * wave)
      entry.light.intensity = entry.baseIntensity * factor
    }
    for (const entry of this.shrineFlames) {
      const wave = sampleShrineFlicker(entry.flicker, speed, timeSec)
      const factor = Math.max(SHRINE_FLICKER_MIN_FACTOR, 1 + amount * SHRINE_FLAME_FLICKER_SCALE * wave)
      entry.mesh.scale.y = entry.baseScaleY * factor
      entry.mesh.position.y = entry.baseY + (factor - 1) * entry.baseScaleY * 0.5
    }
    return true
  }

  private updateStriders(timeSec: number): boolean {
    if (this.striders.length === 0) return false
    const cfg = FLAVOR_PROPS['flickering-strider']
    const period = cfg?.animPeriod ?? 4.5
    const stepDist = cfg?.stepDistance ?? 0.12
    const invisShare = cfg?.invisibleShare ?? 0.3
    const fadeShare = cfg?.fadeShare ?? 0.12
    const flickerAmp = cfg?.flickerAmp ?? 0.16

    const visibleShare = Math.max(0.05, 1 - invisShare)
    const u = wrap01(timeSec / period)
    const uShifted = wrap01(u + fadeShare)

    let env = 0
    let stepFrac = 0
    if (uShifted < fadeShare) {
      env = smooth01(uShifted / fadeShare)
      stepFrac = 0
    } else if (uShifted < visibleShare) {
      const fadeOutStart = Math.max(fadeShare, visibleShare - fadeShare)
      env = uShifted <= fadeOutStart ? 1 : 1 - smooth01((uShifted - fadeOutStart) / Math.max(1e-4, visibleShare - fadeOutStart))
      stepFrac = (uShifted - fadeShare) / Math.max(1e-4, visibleShare - fadeShare)
    }

    const wave =
      0.6 * Math.sin(2 * Math.PI * 7.3 * timeSec + Math.PI * 0.5) +
      0.4 * Math.sin(2 * Math.PI * 11.9 * timeSec + Math.PI * 0.5)
    const flicker = 1 - flickerAmp * 0.5 * (1 - wave)
    const step = stepDist * stepFrac

    for (const entry of this.striders) {
      entry.material.opacity = Math.min(entry.baseOpacity, entry.baseOpacity * env * flicker)
      const dx = entry.facingX * step
      const dz = entry.facingZ * step
      for (let i = 0; i < entry.meshes.length; i++) {
        const base = entry.basePositions[i]
        entry.meshes[i].position.set(base[0] + dx, base[1], base[2] + dz)
      }
    }
    return true
  }

  private updateBeacon(timeSec: number): boolean {
    if (this.beaconLenses.length === 0 && this.beaconLights.length === 0) return false
    const cfg = FLAVOR_PROPS['survey-beacon']
    const pattern = cfg?.blinkPattern && cfg.blinkPattern.length > 0 ? cfg.blinkPattern : DEFAULT_BEACON_PATTERN
    const stepSec = cfg?.blinkStep ?? 0.35
    const offFactor = cfg?.blinkOffFactor ?? 0.15
    const rawStep = Math.floor(timeSec / stepSec)
    const idx = ((rawStep % pattern.length) + pattern.length) % pattern.length
    const factor = pattern[idx] ? 1 : offFactor

    for (const lens of this.beaconLenses) {
      lens.material.emissive.copy(lens.baseEmissive).multiplyScalar(factor)
    }
    for (const entry of this.beaconLights) {
      entry.light.intensity = entry.baseIntensity * factor
    }
    return true
  }

  private updateBreathingRunes(timeSec: number): boolean {
    if (this.breathingRunes.length === 0) return false
    const cfg = FLAVOR_PROPS['breathing-runes']
    const period = cfg?.animPeriod ?? 5.0
    const minFactor = cfg?.breathMin ?? 0.45
    const omega = (2 * Math.PI) / period

    for (const entry of this.breathingRunes) {
      const wave = 0.5 + 0.5 * Math.sin(omega * timeSec - entry.lag)
      const factor = minFactor + (1 - minFactor) * wave
      entry.material.emissive.copy(entry.baseEmissive).multiplyScalar(factor)
    }
    return true
  }

  private updateGlassShards(timeSec: number): boolean {
    if (this.glassShards.length === 0) return false
    const cfg = FLAVOR_PROPS['hanging-glass']
    const bobAmp = cfg?.bobAmplitude ?? 0.015
    const bobPeriod = cfg?.bobPeriod ?? 4.2
    const omega = (2 * Math.PI) / bobPeriod

    for (const entry of this.glassShards) {
      this.scratchQuat.setFromAxisAngle(WORLD_UP, entry.speed * timeSec)
      entry.mesh.quaternion.copy(this.scratchQuat).multiply(entry.baseQuat)
      entry.mesh.position.y = entry.baseY + bobAmp * Math.sin(omega * timeSec + entry.bobPhase)
    }
    return true
  }

  private updateSparks(timeSec: number): boolean {
    if (this.sparks.length === 0 && this.sparkLights.length === 0) return false
    const cfg = FLAVOR_PROPS['static-sparks']
    const slotSec = cfg?.sparkSlot ?? 0.12
    const chance = cfg?.sparkChance ?? 0.25
    const slot = Math.floor(timeSec / slotSec)

    let visibleCount = 0
    for (let i = 0; i < this.sparks.length; i++) {
      const vis = hashSlot(i, slot) < chance
      this.sparks[i].visible = vis
      if (vis) visibleCount++
    }
    const share = this.sparks.length > 0 ? visibleCount / this.sparks.length : 0
    for (const entry of this.sparkLights) {
      entry.light.intensity = entry.baseIntensity * share
    }
    return true
  }

  private updateDewDrops(timeSec: number): boolean {
    if (this.dewDrops.length === 0) return false
    const cfg = FLAVOR_PROPS['ceiling-grass']
    const speed = cfg?.dewSpeed ?? 0.12
    const fadeShare = cfg?.dewFadeShare ?? 0.15

    for (const entry of this.dewDrops) {
      const span = Math.max(1e-4, entry.maxY - entry.minY)
      const u = wrap01(entry.startFrac + (speed * timeSec) / span)
      entry.mesh.position.y = entry.minY + u * span
      const fade = smooth01(u / fadeShare) * smooth01((1 - u) / fadeShare)
      entry.mesh.scale.set(entry.baseScaleX * fade, entry.baseScaleY * fade, entry.baseScaleZ * fade)
    }
    return true
  }

  private updateMeadowPeels(timeSec: number): boolean {
    if (this.meadowPeels.length === 0) return false
    const cfg = FLAVOR_PROPS['peeling-meadow']
    const period = cfg?.animPeriod ?? 7.0
    const curl = cfg?.curl ?? 0.25
    const omega = (2 * Math.PI) / period

    for (const entry of this.meadowPeels) {
      const angle = curl * Math.sin(omega * timeSec + entry.phase)
      this.scratchQuat.setFromAxisAngle(WORLD_UP, angle)
      entry.mesh.quaternion.copy(this.scratchQuat).multiply(entry.baseQuat)
      this.scratchVec.copy(entry.offsetFromPivot).applyQuaternion(this.scratchQuat)
      entry.mesh.position.set(
        entry.pivotX + this.scratchVec.x,
        entry.pivotY + this.scratchVec.y,
        entry.pivotZ + this.scratchVec.z,
      )
    }
    return true
  }

  private updateFlowerPetals(timeSec: number): boolean {
    if (this.flowerPetals.length === 0) return false
    const cfg = FLAVOR_PROPS['folding-flowers']
    const period = cfg?.animPeriod ?? 9.0
    const foldAmp = cfg?.foldAmplitude ?? 0.3
    const omega = (2 * Math.PI) / period

    for (const entry of this.flowerPetals) {
      const delta = foldAmp * Math.sin(omega * timeSec + entry.phase)
      this.scratchQuat.setFromAxisAngle(LOCAL_X, delta)
      entry.mesh.quaternion.copy(entry.baseQuat).multiply(this.scratchQuat)
      this.scratchVec.copy(entry.localOffsetFromPivot).applyQuaternion(entry.mesh.quaternion)
      entry.mesh.position.set(
        entry.pivotX + this.scratchVec.x,
        entry.pivotY + this.scratchVec.y,
        entry.pivotZ + this.scratchVec.z,
      )
    }
    return true
  }

  /** Free all shared geometries, materials, textures, and lights. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures) t.dispose()
    for (const l of this.lights) l.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.textures.length = 0
    this.lights.length = 0
    this.shrineLights.length = 0
    this.shrineFlames.length = 0
    this.striders.length = 0
    this.beaconLenses.length = 0
    this.beaconLights.length = 0
    this.breathingRunes.length = 0
    this.glassShards.length = 0
    this.sparks.length = 0
    this.sparkLights.length = 0
    this.dewDrops.length = 0
    this.meadowPeels.length = 0
    this.flowerPetals.length = 0
  }
}
