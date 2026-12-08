// Pure spatial remapping of column heights across changing room lattices (no three.js).
import type { Cell } from '../plan/lattice'

export type RemapCell = Pick<Cell, 'x' | 'z' | 'sx' | 'sy'>

function clampBucket(v: number, max: number): number {
  if (v < 0) return 0
  if (v > max) return max
  return v
}

function cellBucket(c: RemapCell, dim: number, half: number): [number, number] {
  if (c.sx >= 0 && c.sx < dim && c.sy >= 0 && c.sy < dim) {
    return [c.sx + 1, c.sy + 1]
  }
  const bx = clampBucket(Math.floor(c.x + half) + 1, dim + 1)
  const by = clampBucket(Math.floor(c.z + half) + 1, dim + 1)
  return [bx, by]
}

/**
 * Map each cell in `newCells` to the height in `oldTops` of the nearest cell centre in `oldCells`.
 * Uses a square bucket grid (with an outer edge ring for outside-grid cells) and searches the cell's
 * own bucket and its 8 neighbours first, widening only if all searched buckets are empty.
 */
export function remapTops(
  oldCells: readonly RemapCell[],
  oldTops: ArrayLike<number>,
  newCells: readonly RemapCell[],
  n: number,
): Float32Array {
  const out = new Float32Array(newCells.length)
  if (newCells.length === 0 || oldCells.length === 0) return out

  const dim = Math.max(1, Math.floor(n))
  const half = dim * 0.5
  const stride = dim + 2
  const buckets: number[][] = Array.from({ length: stride * stride }, () => [])

  for (let i = 0; i < oldCells.length; i++) {
    const [bx, by] = cellBucket(oldCells[i], dim, half)
    buckets[by * stride + bx].push(i)
  }

  for (let ni = 0; ni < newCells.length; ni++) {
    const nc = newCells[ni]
    const [bx, by] = cellBucket(nc, dim, half)
    let bestIdx = -1
    let bestDist2 = Infinity

    for (let radius = 1; radius <= stride; radius++) {
      const x0 = Math.max(0, bx - radius)
      const x1 = Math.min(stride - 1, bx + radius)
      const y0 = Math.max(0, by - radius)
      const y1 = Math.min(stride - 1, by + radius)

      for (let gy = y0; gy <= y1; gy++) {
        for (let gx = x0; gx <= x1; gx++) {
          // On widened passes, skip the interior square already checked in the previous pass.
          if (radius > 1 && gx > bx - radius && gx < bx + radius && gy > by - radius && gy < by + radius) {
            continue
          }
          const list = buckets[gy * stride + gx]
          for (let k = 0; k < list.length; k++) {
            const oi = list[k]
            const oc = oldCells[oi]
            const dx = oc.x - nc.x
            const dz = oc.z - nc.z
            const d2 = dx * dx + dz * dz
            if (d2 < bestDist2) {
              bestDist2 = d2
              bestIdx = oi
            }
          }
        }
      }

      if (bestIdx >= 0) break
    }

    out[ni] = bestIdx >= 0 ? (oldTops[bestIdx] ?? 0) : 0
  }

  return out
}

/** Return the index of the cell whose centre is nearest `(x, z)`, or -1 if `cells` is empty. */
export function nearestCellIndex(cells: readonly Pick<Cell, 'x' | 'z'>[], x: number, z: number): number {
  let bestIdx = -1
  let bestDist2 = Infinity
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    const dx = c.x - x
    const dz = c.z - z
    const d2 = dx * dx + dz * dz
    if (d2 < bestDist2) {
      bestDist2 = d2
      bestIdx = i
    }
  }
  return bestIdx
}

/** Indices where `fromTops` and `toTops` differ by more than `eps`. */
export function changedCells(fromTops: ArrayLike<number>, toTops: ArrayLike<number>, eps = 0.01): number[] {
  const len = Math.min(fromTops.length, toTops.length)
  const out: number[] = []
  for (let i = 0; i < len; i++) {
    if (Math.abs(toTops[i] - fromTops[i]) > eps) {
      out.push(i)
    }
  }
  return out
}

/**
 * Midpoint of the room edge (north, south, east, or west at ±n/2) nearest the centroid of `changed` cells.
 * Returns the room centre `{ x: 0, z: 0 }` when no cells changed.
 */
export function waveOrigin(
  cells: readonly Pick<Cell, 'x' | 'z'>[],
  changed: readonly number[],
  n: number,
): { x: number; z: number } {
  if (changed.length === 0) return { x: 0, z: 0 }

  let sumX = 0
  let sumZ = 0
  let count = 0
  for (let i = 0; i < changed.length; i++) {
    const c = cells[changed[i]]
    if (!c) continue
    sumX += c.x
    sumZ += c.z
    count++
  }
  if (count === 0) return { x: 0, z: 0 }

  const cx = sumX / count
  const cz = sumZ / count
  const half = n * 0.5
  const edges: { x: number; z: number }[] = [
    { x: 0, z: -half },
    { x: 0, z: half },
    { x: -half, z: 0 },
    { x: half, z: 0 },
  ]

  let best = edges[0]
  let bestDist2 = Infinity
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    const dx = cx - e.x
    const dz = cz - e.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestDist2) {
      bestDist2 = d2
      best = e
    }
  }
  return best
}

/** Indices (y * n + x) of squares whose kind, heights, or hole status differ between two plans of the same size. */
export function changedSquares(
  oldSq: readonly { kind: string; h: number; top: number }[],
  newSq: readonly { kind: string; h: number; top: number }[],
  oldHoles?: ReadonlySet<string>,
  newHoles?: ReadonlySet<string>,
): Set<number> {
  const out = new Set<number>()
  const len = Math.min(oldSq.length, newSq.length)
  for (let i = 0; i < len; i++) {
    const a = oldSq[i]
    const b = newSq[i]
    if (a.kind !== b.kind || Math.abs(a.h - b.h) > 1e-6 || Math.abs(a.top - b.top) > 1e-6) out.add(i)
  }
  if (oldHoles || newHoles) {
    const n = Math.round(Math.sqrt(len))
    if (n * n === len && n > 0) {
      const addMissing = (holes: ReadonlySet<string> | undefined, other: ReadonlySet<string> | undefined) => {
        if (!holes) return
        for (const key of holes) {
          if (other?.has(key)) continue
          const comma = key.indexOf(',')
          if (comma <= 0) continue
          const x = Number(key.slice(0, comma))
          const y = Number(key.slice(comma + 1))
          if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < n && y >= 0 && y < n) {
            out.add(y * n + x)
          }
        }
      }
      addMissing(oldHoles, newHoles)
      addMissing(newHoles, oldHoles)
    }
  }
  return out
}

/**
 * Keep remapped (old) heights only for cells standing on changed squares; every other
 * cell starts at its final height, so only the stone that really moved animates.
 */
export function keepChangedOnly(
  remapped: Float32Array,
  finalTops: ArrayLike<number>,
  cells: readonly Pick<Cell, 'sx' | 'sy'>[],
  n: number,
  changed: ReadonlySet<number>,
): Float32Array {
  const out = Float32Array.from(remapped)
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    const inside = c.sx >= 0 && c.sy >= 0 && c.sx < n && c.sy < n
    if (!inside || !changed.has(c.sy * n + c.sx)) out[i] = finalTops[i] ?? out[i]
  }
  return out
}
