// One call that raises a room's stone from its public look: the square plan,
// the column lattice (with height seams) and each column's resting height.
// Pure and deterministic, so every device builds the identical room.
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { cellTop, heightSeams, sizeLimit, type HeightCtx } from './heights'
import { makeCells, type Cell } from './lattice'
import { makePlan, type Plan } from './layout'

const PAVERS = map3dData.pavers

export interface Stone {
  plan: Plan
  cells: Cell[]
  /** The room seed from the look (for seeded decoration such as gold veins). */
  seed: number
  /** Resting top height of each column, indexed like `cells`. */
  tops: Float32Array
}

export function buildStone(look: RoomLook, dynamic: Partial<Pick<HeightCtx, 'raise' | 'holes'>> = {}): Stone {
  const plan = makePlan(look)
  const limit = sizeLimit(plan)
  const n = plan.n
  const half = n / 2
  const paver = (x: number, z: number): boolean => {
    const sx = Math.floor(x + half)
    const sy = Math.floor(z + half)
    if (sx < 0 || sy < 0 || sx >= n || sy >= n) return false
    const s = plan.sq[sy * n + sx]
    if (s.kind !== 'floor' && s.kind !== 'door' && s.kind !== 'entry') return false
    if (s.feature || s.stair) return false
    return limit(x, z) >= PAVERS.across
  }
  const cells = makeCells(look.squares, look.seed, { limit, seams: heightSeams(plan), paver })
  const ctx: HeightCtx = { plan, raise: dynamic.raise ?? new Map(), holes: dynamic.holes ?? new Set() }
  const tops = new Float32Array(cells.length)
  for (let i = 0; i < cells.length; i++) tops[i] = cellTop(cells[i], ctx)
  return { plan, cells, tops, seed: look.seed }
}
