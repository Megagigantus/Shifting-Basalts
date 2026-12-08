// Deterministic per-column weathered face parameters: chamfer width and drop,
// slight top tilt and column lean, neighbour-contrasting tone, and chipped corners.
// Pure TypeScript (no three); units: 1 = one 5 ft square.
import map3dData from '../../data/map-3d.json'
import type { Cell } from './lattice'

/** Tunable horizontal cross-joint parameters for basalt column side faces. */
export interface SideJointsConfig {
  count: [number, number]
  depth: [number, number]
  width: number
  darkness: number
  wobble: number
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
  /** Multiplier on wall column tops and chamfers (linear RGB). */
  wallCapTone?: [number, number, number]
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
}

/** Default column face configuration from src/data/map-3d.json. */
export const FACES: FacesConfig = map3dData.faces as unknown as FacesConfig

/** Half-gap each column is shrunk by, so dark grout shows between tops (map-3d.json grout.gap). */
export const GAP: number = map3dData.grout.gap
const MAX_INSET_FRAC = 0.22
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

/**
 * Computes deterministic weathered face geometry and tone for every column,
 * indexed identically to `cells`.
 */
export function columnFaces(
  cells: Cell[],
  walkable: (c: Cell) => boolean,
  cfg: FacesConfig = FACES,
  chips = true,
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
    const sizeScale = clamp(c.across / 0.6, 0.5, 1.3)

    const chamfer = lerp(cfg.chamfer[0], cfg.chamfer[1], hashU(salt, 1)) * sizeScale
    const drop = lerp(cfg.chamferDrop[0], cfg.chamferDrop[1], hashU(salt, 2)) * sizeScale

    const [tx, tz] = unitDir(salt, 10)
    const isBroken = !isWalk && hashU(salt, 8) < brokenTopChance
    const tiltMag = isBroken
      ? lerp(brokenTopTilt[0], brokenTopTilt[1], hashU(salt, 3))
      : (isWalk ? cfg.floorTilt : cfg.topTilt) * hashU(salt, 3)
    const tilt: [number, number] = [tx * tiltMag, tz * tiltMag]

    const [lx, lz] = unitDir(salt, 50)
    const leanMag = cfg.lean * hashU(salt, 4)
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

    out[idx] = { chamfer, drop, tilt, lean, tone, wear, ring }
  }

  return out
}
