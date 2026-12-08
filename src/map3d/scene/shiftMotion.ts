// Pure per-shift column sweep delay and ripple math (no three.js).
import map3dData from '../../data/map-3d.json'
import type { Cell } from '../plan/lattice'
import { MOTION } from './motion'

export type ShiftDir = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export type ShiftSweep =
  | 'edge'
  | 'linear'
  | 'centreLine'
  | 'converge'
  | 'radiate'
  | 'spots'
  | 'strips'
  | 'ring'

export interface ShiftRecipe {
  sweep: ShiftSweep
  speedScale: number
  ripple: number
  dir?: ShiftDir
  axis?: 'ew' | 'ns'
  tilt?: number
  band?: boolean
  spotRadius?: number
  shudderSinking?: boolean
}

export interface ShiftMotionParams {
  kind: string
  dir?: ShiftDir
  within?: number
  target?: { x: number; y: number }
  targets?: { x: number; y: number; w: number; h: number }[]
  strips?: { x: number; w: number; dy: -1 | 1 }[]
}

export type ShiftCell = Pick<Cell, 'x' | 'z' | 'sx' | 'sy' | 'r1' | 'r2' | 'r3'>

const INV_SQRT2 = 1 / Math.sqrt(2)
const TWO_PI = Math.PI * 2

const DIR_VECTORS: Record<ShiftDir, readonly [number, number]> = {
  N: [0, -1],
  NE: [INV_SQRT2, -INV_SQRT2],
  E: [1, 0],
  SE: [INV_SQRT2, INV_SQRT2],
  S: [0, 1],
  SW: [-INV_SQRT2, INV_SQRT2],
  W: [-1, 0],
  NW: [-INV_SQRT2, -INV_SQRT2],
}

const rawShifts = map3dData.shifts as unknown as Record<string, unknown>

function clamp(v: number, lo: number, hi: number): number {
  if (v < lo) return lo
  if (v > hi) return hi
  return v
}

function edgeDistance(x: number, z: number, origin: { x: number; z: number }): number {
  const dx = x - origin.x
  const dz = z - origin.z
  return Math.sqrt(dx * dx + dz * dz)
}

function targetWorld(target: { x: number; y: number }, half: number): { x: number; z: number } {
  return { x: target.x - half + 0.5, z: target.y - half + 0.5 }
}

/** Return the shift sweep recipe for `kind`, falling back to `default`. */
export function recipeFor(kind: string): ShiftRecipe {
  if (kind !== '_note' && Object.hasOwn(rawShifts, kind)) {
    return rawShifts[kind] as ShiftRecipe
  }
  return rawShifts.default as ShiftRecipe
}

/**
 * Compute per-cell wave delays (seconds >= 0) and resting ripples (squares) for a boss shift.
 * `target`, `targets`, and `strips` in `params` use 2D square coordinates; `changedOrigin` uses world XZ.
 */
export function shiftWavePlan(
  cells: readonly ShiftCell[],
  n: number,
  params: ShiftMotionParams,
  changedOrigin?: { x: number; z: number },
): { delay: Float32Array; ripple: Float32Array } {
  const count = cells.length
  const delay = new Float32Array(count)
  const ripple = new Float32Array(count)
  if (count === 0) return { delay, ripple }

  const recipe = recipeFor(params.kind)
  const origin = changedOrigin ?? { x: 0, z: 0 }
  const half = n * 0.5
  const speed = MOTION.wave.speed * recipe.speedScale
  const jitter = MOTION.wave.jitter

  let sweep = recipe.sweep
  let dirVec: readonly [number, number] | null = null
  if (sweep === 'linear') {
    const dir = params.dir ?? recipe.dir
    if (dir && Object.hasOwn(DIR_VECTORS, dir)) {
      dirVec = DIR_VECTORS[dir]
    } else {
      sweep = 'edge'
    }
  }

  const strips = sweep === 'strips' && params.strips && params.strips.length > 0 ? params.strips : null
  if (sweep === 'strips' && !strips) {
    sweep = 'edge'
  }

  const convergeOrigin = params.target ? targetWorld(params.target, half) : { x: 0, z: 0 }
  let convergeMaxR = 0
  if (sweep === 'converge') {
    for (let i = 0; i < count; i++) {
      const c = cells[i]
      const r = edgeDistance(c.x, c.z, convergeOrigin)
      if (r > convergeMaxR) convergeMaxR = r
    }
  }

  const radiateOrigin = sweep === 'radiate' && params.target ? targetWorld(params.target, half) : null
  if (sweep === 'radiate' && !radiateOrigin) {
    sweep = 'edge'
  }

  const spots =
    sweep === 'spots' && params.targets && params.targets.length > 0
      ? params.targets.map((b) => ({
          x0: b.x - half,
          x1: b.x + b.w - half,
          z0: b.y - half,
          z1: b.y + b.h - half,
        }))
      : null
  if (sweep === 'spots' && !spots) {
    sweep = 'edge'
  }

  for (let i = 0; i < count; i++) {
    const c = cells[i]
    let d = 0
    let cellRipple = recipe.ripple * (0.4 + 0.6 * c.r3)

    if (sweep === 'linear' && dirVec) {
      const [ux, uz] = dirVec
      const proj = c.x * ux + c.z * uz
      d = Math.max(0, proj + half * (Math.abs(ux) + Math.abs(uz)))
      if (recipe.tilt !== undefined) {
        const norm = half > 0 ? clamp(proj / half, -1, 1) : 0
        const signed = -recipe.tilt * norm
        cellRipple = signed === 0 ? 0 : signed
      }
    } else if (sweep === 'centreLine') {
      d = recipe.axis === 'ns' ? Math.abs(c.x) : Math.abs(c.z)
    } else if (sweep === 'converge') {
      d = Math.max(0, convergeMaxR - edgeDistance(c.x, c.z, convergeOrigin))
    } else if (sweep === 'radiate' && radiateOrigin) {
      d = edgeDistance(c.x, c.z, radiateOrigin)
    } else if (sweep === 'spots' && spots) {
      let minDist = Infinity
      for (let j = 0; j < spots.length; j++) {
        const b = spots[j]
        const dx = c.x < b.x0 ? b.x0 - c.x : c.x > b.x1 ? c.x - b.x1 : 0
        const dz = c.z < b.z0 ? b.z0 - c.z : c.z > b.z1 ? c.z - b.z1 : 0
        const dist = Math.sqrt(dx * dx + dz * dz)
        if (dist < minDist) minDist = dist
      }
      d = minDist
      if (d > (recipe.spotRadius ?? 0)) {
        cellRipple = 0
      }
    } else if (sweep === 'strips' && strips) {
      const strip = strips.find((s) => c.sx >= s.x && c.sx < s.x + s.w)
      if (strip) {
        d = Math.max(0, strip.dy === 1 ? c.z + half : half - c.z)
      } else {
        d = edgeDistance(c.x, c.z, origin)
        cellRipple = 0
      }
    } else if (sweep === 'ring') {
      let a = Math.atan2(c.z, c.x) + Math.PI / 2
      if (a < 0) a += TWO_PI
      if (a >= TWO_PI) a -= TWO_PI
      d = ((a / TWO_PI) * Math.PI * n) / 2
    } else {
      d = edgeDistance(c.x, c.z, origin)
    }

    if (recipe.band && params.within !== undefined) {
      if (Math.max(Math.abs(c.x), Math.abs(c.z)) < half - params.within) {
        cellRipple = 0
      }
    }

    delay[i] = d * speed + c.r2 * jitter
    ripple[i] = cellRipple
  }

  return { delay, ripple }
}
