// One call that raises a room's stone from its public look: the square plan,
// the column lattice (with height seams) and each column's resting height.
// Pure and deterministic, so every device builds the identical room.
import type { RoomLook } from '../../rules/map3dLook'
import { applyAreaHeights } from './areaHeights'
import { cellTop, heightSeams, pillarColumns, sizeLimit, wallAcross, type HeightCtx } from './heights'
import { makeCells, type Cell } from './lattice'
import { makePlan, type Plan } from './layout'

export interface Stone {
  plan: Plan
  cells: Cell[]
  /** The room seed from the look (for seeded decoration such as gold veins). */
  seed: number
  /** True for a boss arena (the look has an arena), which gets the denser, brighter gold of `gold.boss`. */
  boss?: boolean
  /** Resting top height of each column, indexed like `cells`. */
  tops: Float32Array
  /** Hole square keys ("x,y") from area heights and dynamic state. */
  holes: Set<string>
}

export function buildStone(look: RoomLook, dynamic: Partial<Pick<HeightCtx, 'raise' | 'holes'>> = {}): Stone {
  const plan = makePlan(look)
  const holes = applyAreaHeights(plan, look.areas ?? [])
  if (dynamic.holes) {
    for (const k of dynamic.holes) holes.add(k)
  }
  const limit = sizeLimit(plan)
  const n = plan.n
  const half = n / 2
  const squareAt = (x: number, z: number) => {
    const sx = Math.floor(x + half)
    const sy = Math.floor(z + half)
    if (sx < 0 || sy < 0 || sx >= n || sy >= n) return null
    return plan.sq[sy * n + sx]
  }
  const paver = (x: number, z: number): boolean => {
    const s = squareAt(x, z)
    if (!s || (s.kind !== 'floor' && s.kind !== 'door' && s.kind !== 'entry')) return false
    return !s.feature && !s.stair
  }
  const pillar = (x: number, z: number): boolean => {
    const s = squareAt(x, z)
    return !!s && s.kind === 'block' && !s.wallish && !s.feature
  }
  const lowEdge = (x: number, z: number): boolean => {
    const s = squareAt(x, z)
    return !!s && s.kind === 'drop'
  }
  const cells = makeCells(look.squares, look.seed, {
    limit,
    across: wallAcross(plan, look.seed),
    seams: heightSeams(plan),
    paver,
    pillar,
    columns: pillarColumns(plan),
    lowEdge,
  })
  const ctx: HeightCtx = { plan, raise: dynamic.raise ?? new Map(), holes }
  const tops = new Float32Array(cells.length)
  for (let i = 0; i < cells.length; i++) tops[i] = cellTop(cells[i], ctx)
  return { plan, cells, tops, seed: look.seed, holes, boss: Boolean(look.arena) }
}
