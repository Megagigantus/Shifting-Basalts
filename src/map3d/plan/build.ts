// One call that raises a room's stone from its public look: the square plan,
// the column lattice (with height seams) and each column's resting height.
// Pure and deterministic, so every device builds the identical room.
import type { RoomLook } from '../../rules/map3dLook'
import { cellTop, heightSeams, sizeLimit, type HeightCtx } from './heights'
import { makeCells, type Cell } from './lattice'
import { makePlan, type Plan } from './layout'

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
  const cells = makeCells(look.squares, look.seed, { limit: sizeLimit(plan), seams: heightSeams(plan) })
  const ctx: HeightCtx = { plan, raise: dynamic.raise ?? new Map(), holes: dynamic.holes ?? new Set() }
  const tops = new Float32Array(cells.length)
  for (let i = 0; i < cells.length; i++) tops[i] = cellTop(cells[i], ctx)
  return { plan, cells, tops, seed: look.seed }
}
