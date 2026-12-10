// Deterministic per-column weathered face parameters: chamfer width and drop,
// slight top tilt and column lean, neighbour-contrasting tone, and chipped corners.
// Pure TypeScript (no three); units: 1 = one 5 ft square.
import map3dData from '../../data/map-3d.json'
import type { Cell } from './lattice'

/** Column category controlling how many drum breaks it receives. */
export type DrumKind = 'walk' | 'wall' | 'block' | 'outside'

/** Tunable real drum-break parameters for basalt column sides. */
export interface DrumsConfig {
  count: Record<DrumKind, [number, number]>
  depth: [number, number]
  minLength: number
  inset: [number, number]
  shift: number
  notch: number
}

/** Tunable horizontal cross-joint parameters for basalt column side faces. */
export interface SideJointsConfig {
  count: [number, number]
  depth: [number, number]
  width: number
  darkness: number
  wobble: number
}

/** One weighted per-column stone tint entry. */
export interface PaverTintEntry {
  weight: number
  color: [number, number, number]
}

/** Tunable per-column stone tint variety and floor cloud patch parameters. */
export interface PaverTintsConfig {
  tints: [PaverTintEntry, PaverTintEntry, PaverTintEntry, PaverTintEntry]
  floorStrength: number
  wallTopStrength: number
  wallSideStrength: number
  cloud: number
  cloudScale: number
}

/** Tunable column face parameters loaded from src/data/map-3d.json. */
export interface FacesConfig {
  chamfer: [number, number]
  chamferDrop: [number, number]
  ringSegments: number
  rimVariation: number
  topTilt: number
  floorTilt: number
  brokenTopChance?: number
  brokenTopTilt?: [number, number]
  lean: number
  /** Shallower chamfer for walkable floor pavers, so the floor reads as one laid surface. */
  walk?: {
    chamfer: [number, number]
    chamferDrop: [number, number]
  }
  block?: {
    topTilt: number
    lean: number
    chamfer: [number, number]
    chamferDrop: [number, number]
    brokenTopChance: number
    brokenTopTilt: [number, number]
  }
  chipChance: number
  floorChipChance: number
  chipDrop: [number, number]
  chipInset: [number, number]
  toneRange: number
  toneMinStep: number
  sideToneRange?: number
  /** Soft low-contrast tone variation around column sides (0 to 1; 0 disables). */
  sideFacetTone?: number
  /** Soft irregular mottling strength on column sides (0 to 1). */
  sideMottle?: number
  /** Broken vertical edge wear brightening on column sides (0 to 1). */
  sideEdgeWear?: number
  lowerDarken: number
  banding: number
  grit: number
  fracture: number
  edgeWear: number
  sideBevel?: [number, number]
  sideChipChance?: number
  sideChipSize?: [number, number]
  sideJoints?: SideJointsConfig
  drums?: DrumsConfig
  /** Top mottling strength (soft blotches, as in the painted pavers). */
  mottle: number
  hueMottle?: number
  edgeVariation?: number
  wearRange?: [number, number]
  topCrackChance?: number
  /** Walkable floor top roughness (lower = glossier). */
  floorRoughness?: number
  /** 5 ft grid line half-width in squares. */
  gridWidth?: number
  /** How strongly the grid line tints the stone (0 to 1). */
  gridStrength?: number
  /** How much of the 5 ft grid draws onto paver chamfers (0 = tops only). */
  gridChamfer?: number
  /** Multiplier on wall column tops and chamfers (linear RGB). */
  wallCapTone?: [number, number, number]
  /** Per-column stone tint variety and soft floor top cloud patches. */
  paverTints?: PaverTintsConfig
  /** Wider, lighter front nosing chamfer on stair tread downhill edges. */
  treadNosing?: {
    width: number
    drop: number
    spread: number
    lighten: number
  }
  secondCrackChance?: number
  sideGrit?: number
  topColor: [number, number, number]
  sideColor: [number, number, number]
  outsideColor: [number, number, number]
  outsideFade: number
}

/** One vertex on a column's subdivided outer chamfer ring. */
export interface RingVertex {
  x: number
  z: number
  inset: number
  drop: number
  nose?: number
}

/** One stacked drum band on a basalt column side. */
export interface Drum {
  /** Depth where this drum starts, measured down from the column top. */
  depth: number
  /** How much narrower this drum is than the column footprint. */
  inset: number
  /** Sideways [x, z] offset of this drum relative to the column footprint. */
  shift: [number, number]
  /** Height of the small chamfered notch at this break (0 for drum 0). */
  notch: number
}

/** Per-column weathered face geometry and tone parameters. */
export interface ColumnFace {
  chamfer: number
  drop: number
  tilt: [number, number]
  lean: [number, number]
  tone: number
  wear: number
  ring: RingVertex[]
  drums: Drum[]
}

/** Default column face configuration from src/data/map-3d.json. */
export const FACES: FacesConfig = map3dData.faces as unknown as FacesConfig

/** Half-gap each column is shrunk by, so dark grout shows between tops (map-3d.json grout.gap). */
export const GAP: number = map3dData.grout.gap
const MAX_INSET_FRAC = 0.22
const MAX_DRUM_INSET_ACROSS_FRAC = 0.15
const DRUM_COUNT_CHANNEL = 800
const DRUM_DEPTH_CHANNEL = 810
const DRUM_STYLE_BASE_CHANNEL = 900
const DRUM_STYLE_STRIDE = 40
const TONE_CANDIDATES = 8
const GOLDEN = 0.6180339887498949

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function hashU(a: number, b: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca77)) | 0
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

function cellSalt(c: Cell): number {
  const a = Math.floor(c.r1 * 0x1000000) | 0
  const b = Math.floor(c.r2 * 0x1000000) | 0
  const d = Math.floor(c.r3 * 0x1000000) | 0
  let h = (Math.imul(c.i | 0, 0x9e3779b1) ^ Math.imul(a, 0x85ebca77)) | 0
  h = (Math.imul(h ^ b, 0xc2b2ae35) ^ d) | 0
  return h | 0
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function unitDir(salt: number, channel: number): [number, number] {
  for (let k = 0; k < 16; k++) {
    const dx = hashU(salt, channel + k * 2) * 2 - 1
    const dz = hashU(salt, channel + k * 2 + 1) * 2 - 1
    const d2 = dx * dx + dz * dz
    if (d2 > 1e-6 && d2 <= 1) {
      const inv = 1 / Math.sqrt(d2)
      return [dx * inv, dz * inv]
    }
  }
  return [1, 0]
}

function shrinkPoly(poly: [number, number][], cx: number, cz: number, d: number): [number, number][] {
  return poly.map(([x, z]) => {
    const dx = x - cx
    const dz = z - cz
    const len = Math.sqrt(dx * dx + dz * dz) || 1
    const f = Math.max(0.05, (len - d) / len)
    return [cx + dx * f, cz + dz * f]
  })
}

function pickTone(salt: number, nbTones: number[], range: number, minStep: number): number {
  if (range <= 0) return 0
  const u0 = hashU(salt, 100)
  let bestCand = (u0 * 2 - 1) * range
  let bestMinDiff = -1

  for (let k = 0; k < TONE_CANDIDATES; k++) {
    const u = (u0 + k * GOLDEN) % 1
    const cand = (u * 2 - 1) * range
    let minDiff = Infinity
    for (let i = 0; i < nbTones.length; i++) {
      const d = Math.abs(cand - nbTones[i])
      if (d < minDiff) minDiff = d
    }
    if (minDiff >= minStep) return cand
    if (minDiff > bestMinDiff) {
      bestMinDiff = minDiff
      bestCand = cand
    }
  }
  return bestCand
}

function planDrums(
  salt: number,
  across: number,
  sizeScale: number,
  kind: DrumKind,
  drumsCfg: DrumsConfig | undefined,
): Drum[] {
  const drums: Drum[] = [{ depth: 0, inset: 0, shift: [0, 0], notch: 0 }]
  if (!drumsCfg) return drums

  const [cMin, cMax] = drumsCfg.count[kind] ?? [0, 0]
  const lo = Math.max(0, Math.round(cMin))
  const hi = Math.max(lo, Math.round(cMax))
  const count = lo >= hi ? lo : Math.min(hi, lo + Math.floor(hashU(salt, DRUM_COUNT_CHANNEL) * (hi - lo + 1)))
  if (count <= 0) return drums

  const rawDepths: number[] = new Array(count)
  for (let k = 0; k < count; k++) {
    rawDepths[k] = lerp(drumsCfg.depth[0], drumsCfg.depth[1], hashU(salt, DRUM_DEPTH_CHANNEL + k))
  }
  rawDepths.sort((a, b) => a - b)

  const maxInset = MAX_DRUM_INSET_ACROSS_FRAC * across
  let prevDepth = 0
  let kept = 0
  for (let k = 0; k < count; k++) {
    const depth = rawDepths[k]
    if (depth - prevDepth < drumsCfg.minLength) continue
    prevDepth = depth

    const base = DRUM_STYLE_BASE_CHANNEL + kept * DRUM_STYLE_STRIDE
    const inset = clamp(
      lerp(drumsCfg.inset[0], drumsCfg.inset[1], hashU(salt, base)) * sizeScale,
      0,
      maxInset,
    )
    const shiftMag = drumsCfg.shift * hashU(salt, base + 1)
    const [sx, sz] = unitDir(salt, base + 2)
    drums.push({
      depth,
      inset,
      shift: [sx * shiftMag, sz * shiftMag],
      notch: drumsCfg.notch,
    })
    kept++
  }

  return drums
}

/**
 * Computes deterministic weathered face geometry and tone for every column,
 * indexed identically to `cells`.
 */
export function columnFaces(
  cells: Cell[],
  walkable: (c: Cell) => boolean,
  cfg: FacesConfig = FACES,
  chips = true,
  kindOf?: (c: Cell) => DrumKind,
  stairDown?: (c: Cell) => [number, number] | null,
): ColumnFace[] {
  const segs = Math.max(1, Math.floor(cfg.ringSegments))
  const rimVar = cfg.rimVariation ?? 0.1
  const edgeVar = cfg.edgeVariation ?? 0
  const wearRange = cfg.wearRange ?? [1, 1]
  const brokenTopChance = cfg.brokenTopChance ?? 0.3
  const brokenTopTilt = cfg.brokenTopTilt ?? [0.18, 0.45]
  const tonesById = new Map<number, number>()
  const out: ColumnFace[] = new Array(cells.length)

  for (let idx = 0; idx < cells.length; idx++) {
    const c = cells[idx]
    const salt = cellSalt(c)
    const isWalk = walkable(c)
    const kind: DrumKind = kindOf ? kindOf(c) : isWalk ? 'walk' : 'wall'
    const blockCfg = kind === 'block' ? cfg.block : undefined
    const walkCfg = kind === 'walk' ? cfg.walk : undefined
    const chamferRange = blockCfg ? blockCfg.chamfer : walkCfg ? walkCfg.chamfer : cfg.chamfer
    const dropRange = blockCfg ? blockCfg.chamferDrop : walkCfg ? walkCfg.chamferDrop : cfg.chamferDrop
    const topTilt = blockCfg ? blockCfg.topTilt : cfg.topTilt
    const leanMax = blockCfg ? blockCfg.lean : cfg.lean
    const colBrokenChance = blockCfg ? blockCfg.brokenTopChance : brokenTopChance
    const colBrokenTilt = blockCfg ? blockCfg.brokenTopTilt : brokenTopTilt
    const sizeScale = clamp(c.across / 0.6, 0.5, 1.3)

    const chamfer = lerp(chamferRange[0], chamferRange[1], hashU(salt, 1)) * sizeScale
    const drop = lerp(dropRange[0], dropRange[1], hashU(salt, 2)) * sizeScale

    const [tx, tz] = unitDir(salt, 10)
    const isBroken = (!isWalk || !!blockCfg) && hashU(salt, 8) < colBrokenChance
    const tiltMag = isBroken
      ? lerp(colBrokenTilt[0], colBrokenTilt[1], hashU(salt, 3))
      : (blockCfg ? topTilt : isWalk ? cfg.floorTilt : topTilt) * hashU(salt, 3)
    const tilt: [number, number] = [tx * tiltMag, tz * tiltMag]

    const [lx, lz] = unitDir(salt, 50)
    const leanMag = leanMax * hashU(salt, 4)
    const lean: [number, number] = [lx * leanMag, lz * leanMag]

    const nbTones: number[] = []
    for (let i = 0; i < c.nb.length; i++) {
      const t = tonesById.get(c.nb[i])
      if (t !== undefined) nbTones.push(t)
    }
    const tone = pickTone(salt, nbTones, cfg.toneRange, cfg.toneMinStep)
    tonesById.set(c.i, tone)
    const wear = lerp(wearRange[0], wearRange[1], hashU(salt, 7))

    const m = c.poly.length
    const ring: RingVertex[] = []
    if (m >= 3) {
      const side = shrinkPoly(c.poly, c.x, c.z, GAP)
      const ringLen = m * segs
      const rawInset: number[] = new Array(ringLen)
      const rawDrop: number[] = new Array(ringLen)
      for (let ri = 0; ri < ringLen; ri++) {
        rawInset[ri] = hashU(salt, 200 + ri * 2) * 2 - 1
        rawDrop[ri] = hashU(salt, 200 + ri * 2 + 1) * 2 - 1
      }
      const edgeFactor: number[] = new Array(m)
      for (let k = 0; k < m; k++) {
        edgeFactor[k] = 1 + (hashU(salt, 600 + k) * 2 - 1) * edgeVar
      }
      for (let k = 0; k < m; k++) {
        const [ax, az] = side[k]
        const [bx, bz] = side[(k + 1) % m]
        const prevEf = edgeFactor[(k - 1 + m) % m]
        const curEf = edgeFactor[k]
        for (let s = 0; s < segs; s++) {
          const t = s / segs
          const ri = k * segs + s
          const prev = (ri - 1 + ringLen) % ringLen
          const next = (ri + 1) % ringLen
          const ef = s === 0 ? (prevEf + curEf) * 0.5 : curEf
          const insetVar = (1 + ((rawInset[prev] + rawInset[ri] + rawInset[next]) / 3) * rimVar) * ef
          const dropVar = (1 + ((rawDrop[prev] + rawDrop[ri] + rawDrop[next]) / 3) * rimVar) * ef
          ring.push({
            x: ax + (bx - ax) * t,
            z: az + (bz - az) * t,
            inset: chamfer * insetVar,
            drop: drop * dropVar,
          })
        }
      }

      if (chips) {
        const chance = isWalk ? cfg.floorChipChance : cfg.chipChance
        for (let k = 0; k < m; k++) {
          if (hashU(salt, 400 + k * 3) >= chance) continue
          const extraDrop = lerp(cfg.chipDrop[0], cfg.chipDrop[1], hashU(salt, 400 + k * 3 + 1)) * sizeScale
          const extraInset = lerp(cfg.chipInset[0], cfg.chipInset[1], hashU(salt, 400 + k * 3 + 2)) * sizeScale
          const ci = k * segs
          const prev = (ci - 1 + ringLen) % ringLen
          const next = (ci + 1) % ringLen
          ring[ci].inset += extraInset
          ring[ci].drop += extraDrop
          ring[prev].inset += extraInset * 0.5
          ring[prev].drop += extraDrop * 0.5
          ring[next].inset += extraInset * 0.5
          ring[next].drop += extraDrop * 0.5
        }
      }

      const downDir = stairDown ? stairDown(c) : null
      const nosing = cfg.treadNosing
      if (downDir && nosing) {
        const denom = Math.max(1e-6, 1 - nosing.spread)
        for (let ri = 0; ri < ringLen; ri++) {
          const v = ring[ri]
          const dx = v.x - c.x
          const dz = v.z - c.z
          const r = Math.sqrt(dx * dx + dz * dz)
          const dot = r > 1e-8 ? (dx * downDir[0] + dz * downDir[1]) / r : 0
          const w = clamp((dot - nosing.spread) / denom, 0, 1)
          v.inset += nosing.width * w
          v.drop += nosing.drop * w
          v.nose = w
        }
      }

      for (let ri = 0; ri < ringLen; ri++) {
        const v = ring[ri]
        const dx = v.x - c.x
        const dz = v.z - c.z
        const r = Math.sqrt(dx * dx + dz * dz)
        const maxInset = r * MAX_INSET_FRAC
        if (v.inset > maxInset) v.inset = maxInset
        if (v.inset < 0) v.inset = 0
      }
    }

    const drums = planDrums(salt, c.across, sizeScale, kind, cfg.drums)

    out[idx] = { chamfer, drop, tilt, lean, tone, wear, ring, drums }
  }

  return out
}
