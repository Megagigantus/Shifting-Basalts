// Deterministic per-column weathered face parameters: chamfer width and drop,
// slight top tilt and column lean, neighbour-contrasting tone, and chipped corners.
// Pure TypeScript (no three); units: 1 = one 5 ft square.
import map3dData from '../../data/map-3d.json'
import type { Cell } from './lattice'

/** Tunable column face parameters loaded from src/data/map-3d.json. */
export interface FacesConfig {
  chamfer: [number, number]
  chamferDrop: [number, number]
  ringSegments: number
  topTilt: number
  floorTilt: number
  lean: number
  chipChance: number
  floorChipChance: number
  chipDrop: [number, number]
  chipInset: [number, number]
  toneRange: number
  toneMinStep: number
  lowerDarken: number
  banding: number
  grit: number
  fracture: number
  edgeWear: number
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
  ring: RingVertex[]
}

/** Default column face configuration from src/data/map-3d.json. */
export const FACES: FacesConfig = map3dData.faces as unknown as FacesConfig

const GAP = 0.011
const RIM_VARIATION = 0.25
const MIN_INNER_RADIUS_FRAC = 0.35
const TONE_CANDIDATES = 8
const GOLDEN = 0.6180339887498949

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
  const tonesById = new Map<number, number>()
  const out: ColumnFace[] = new Array(cells.length)

  for (let idx = 0; idx < cells.length; idx++) {
    const c = cells[idx]
    const salt = cellSalt(c)
    const isWalk = walkable(c)

    const chamfer = lerp(cfg.chamfer[0], cfg.chamfer[1], hashU(salt, 1))
    const drop = lerp(cfg.chamferDrop[0], cfg.chamferDrop[1], hashU(salt, 2))

    const [tx, tz] = unitDir(salt, 10)
    const tiltMag = (isWalk ? cfg.floorTilt : cfg.topTilt) * hashU(salt, 3)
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

    const m = c.poly.length
    const ring: RingVertex[] = []
    if (m >= 3) {
      const side = shrinkPoly(c.poly, c.x, c.z, GAP)
      const ringLen = m * segs
      for (let k = 0; k < m; k++) {
        const [ax, az] = side[k]
        const [bx, bz] = side[(k + 1) % m]
        for (let s = 0; s < segs; s++) {
          const t = s / segs
          const ri = k * segs + s
          const insetVar = 1 + (hashU(salt, 200 + ri * 2) * 2 - 1) * RIM_VARIATION
          const dropVar = 1 + (hashU(salt, 200 + ri * 2 + 1) * 2 - 1) * RIM_VARIATION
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
          const extraDrop = lerp(cfg.chipDrop[0], cfg.chipDrop[1], hashU(salt, 400 + k * 3 + 1))
          const extraInset = lerp(cfg.chipInset[0], cfg.chipInset[1], hashU(salt, 400 + k * 3 + 2))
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

      const maxFrac = 1 - MIN_INNER_RADIUS_FRAC
      for (let ri = 0; ri < ringLen; ri++) {
        const v = ring[ri]
        const dx = v.x - c.x
        const dz = v.z - c.z
        const r = Math.sqrt(dx * dx + dz * dz)
        const maxInset = r * maxFrac
        if (v.inset > maxInset) v.inset = maxInset
        if (v.inset < 0) v.inset = 0
      }
    }

    out[idx] = { chamfer, drop, tilt, lean, tone, ring }
  }

  return out
}
