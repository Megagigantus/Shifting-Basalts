// Pure per-shift column sweep delay and ripple math (no three.js).
import map3dData from '../../data/map-3d.json'
import type { Cell } from '../plan/lattice'
import { MOTION } from './motion'

export type ShiftDir = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export type ShiftSweep = 'edge' | 'linear' | 'centreLine' | 'converge' | 'strips' | 'ring'

export interface ShiftRecipe {
  sweep: ShiftSweep
  speedScale: number
  ripple: number
  dir?: ShiftDir
  axis?: 'ew' | 'ns'
  tilt?: number
  band?: boolean
  shudderSinking?: boolean
}

export interface ShiftMotionParams {
  kind: string
  dir?: ShiftDir
  within?: number
  target?: { x: number; y: number }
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

/** Return the shift sweep recipe for `kind`, falling back to `default`. */
export function recipeFor(kind: string): ShiftRecipe {
  if (kind !== '_note' && Object.hasOwn(rawShifts, kind)) {
    return rawShifts[kind] as ShiftRecipe
  }
  return rawShifts.default as ShiftRecipe
}

/**
 * Compute per-cell wave delays (seconds >= 0) and resting ripples (squares) for a boss shift.
 * `target` and `strips` in `params` use 2D square coordinates; `changedOrigin` uses world XZ.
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

  let convergeTargetX = 0
  let convergeTargetZ = 0
  let convergeMaxR = 0
  if (sweep === 'converge') {
    if (params.target) {
      convergeTargetX = params.target.x - half + 0.5
      convergeTargetZ = params.target.y - half + 0.5
    }
    for (let i = 0; i < count; i++) {
      const c = cells[i]
      const dx = c.x - convergeTargetX
      const dz = c.z - convergeTargetZ
      const r = Math.sqrt(dx * dx + dz * dz)
      if (r > convergeMaxR) convergeMaxR = r
    }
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
      const dx = c.x - convergeTargetX
      const dz = c.z - convergeTargetZ
      d = Math.max(0, convergeMaxR - Math.sqrt(dx * dx + dz * dz))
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
