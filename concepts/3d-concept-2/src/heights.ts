// Column heights from the room plan: walls, corridors beyond each doorway,
// clusters, tiers, pits and the sub-square shapes of terrain features.
import type { Cell } from './field'
import type { Plan, Sq } from './layout'

export interface HeightCtx {
  plan: Plan
  /** Extra raises from boss sections and slams, by square key "x,y". */
  raise: Map<string, number>
  /** Squares whose columns have dropped into the void (pit object). */
  holes: Set<string>
  /** Revealed false wall: its wall square opens. */
  falseWallOpen: boolean
}

const CORRIDOR = 3.5

export function cellTop(c: Cell, ctx: HeightCtx): number {
  const { plan } = ctx
  const n = plan.n
  const half = n / 2
  const j = (k: number) => (c.r1 - 0.5) * k
  if (c.sx < 0) return outside(c, plan)
  const s = plan.sq[c.sy * n + c.sx]
  const key = `${c.sx},${c.sy}`
  if (ctx.holes.has(key)) return -14
  const lx = c.x - (c.sx - half + 0.5), lz = c.z - (c.sy - half + 0.5) // position inside the square, -0.5..0.5
  let h: number
  switch (s.kind) {
    case 'wall': {
      if (s.feature === 'false-wall' && ctx.falseWallOpen) { h = floorAround(plan, c.sx, c.sy) + j(0.05); break }
      const doorNear = plan.doors.some((d) => Math.abs(d.x - c.sx) + Math.abs(d.y - c.sy) === 1) || plan.entry.some((q) => Math.abs(q.x - c.sx) + Math.abs(q.y - c.sy) === 1 && plan.sq[q.y * n + q.x].kind !== 'floor')
      h = floorAround(plan, c.sx, c.sy) + s.top + j(1.2) + (doorNear ? 2.2 : 0)
      break
    }
    case 'block': {
      const edge = Math.max(Math.abs(lx), Math.abs(lz))
      const round = s.feature === 'ring-dais' ? 1 : 1 - Math.max(0, edge - 0.25) * 0.9
      if (s.feature === 'tall-columns' || s.feature === 'tall-column') {
        // One solid pillar in the middle of the square.
        h = Math.hypot(lx, lz) < 0.42 ? s.top + c.r1 * 0.08 : s.h + c.r1 * 0.05
        break
      }
      // Clusters step in a few clean heights, like the art, rather than jittering.
      const step = [0.55, 0.78, 1][Math.floor(c.r2 * 3)]
      h = s.h + (s.top - s.h) * step * (0.75 + 0.25 * round)
      if (s.feature === 'ring-dais') h = Math.hypot(lx, lz) < 0.72 ? 0.35 + j(0.04) : -12
      break
    }
    case 'void': h = -12; break
    case 'drop': h = s.h + j(0.15); break
    default: h = s.h + c.r1 * 0.05
  }
  // Stairs: fine treads (about 2 ft each) that follow the cell's position, not the square.
  if (s.stair && plan.stairRise) {
    const d = plan.stairRise(c.x, c.z)
    if (d !== null) h = Math.round(d / 0.4) * 0.4 + c.r1 * 0.02
  }
  if (s.feature === 'bridge' && s.kind !== 'void') {
    // A narrow raised causeway across the chasm, void on both sides of it.
    const rows = plan.sq.map((q, k) => (q.feature === 'bridge' && q.kind !== 'void' ? Math.floor(k / plan.n) : -1)).filter((r) => r >= 0)
    const mid = rows.length ? (Math.min(...rows) + Math.max(...rows) + 1) / 2 - plan.n / 2 : 0
    h = Math.abs(c.z - mid) < 0.52 ? s.h + 0.3 : -12
  }
  if (s.kind !== 'wall' && s.kind !== 'void' && s.kind !== 'block') h = feature(s, c, lx, lz, h, plan)
  const r = ctx.raise.get(key)
  if (r !== undefined && s.kind !== 'wall') h = s.h + r + c.r1 * 0.04
  return h
}

function feature(s: Sq, c: Cell, lx: number, lz: number, h: number, plan: Plan): number {
  const d = Math.hypot(lx, lz)
  const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
  switch (s.feature) {
    case 'hex-dais': return d < 0.62 ? s.h + 1 : h
    case 'low-columns': return c.r2 < 0.42 && d < 0.48 ? s.h + 0.5 + c.r3 * 0.3 : h
    case 'broken-column-field': return s.h + c.r2 * 0.35
    case 'fissure':
    case 'fissure-run': {
      const across = alongX ? lz : lx
      const along = alongX ? c.x : c.z
      const wob = Math.sin(along * 3.1) * 0.08 + Math.sin(along * 7.3 + 1.7) * 0.05
      return Math.abs(across - wob) < 0.24 ? s.h - 3 : h
    }
    case 'dead-end-alcoves': {
      // Walls on three sides of the square, open toward the room's middle.
      const n = plan.n, cx = c.sx - (n - 1) / 2, cz = c.sy - (n - 1) / 2
      const openX = Math.abs(cx) > Math.abs(cz)
      const open = openX ? (cx > 0 ? lx < -0.28 : lx > 0.28) : (cz > 0 ? lz < -0.28 : lz > 0.28)
      return Math.max(Math.abs(lx), Math.abs(lz)) > 0.28 && !open ? s.h + 2.6 + c.r3 * 0.6 : h
    }
    case 'shrine-to-thils': return d < 0.36 ? s.h + 0.3 + c.r2 * 0.4 : h
    case 'pool-of-raw-stride-energy': return d < 0.46 ? s.h - 0.18 : h
    case 'collapsed-archway': {
      const side = alongX ? Math.abs(lx) : Math.abs(lz)
      return side > 0.36 ? s.h + 1.4 + c.r2 * 1.6 : h
    }
    default: return h
  }
}

function floorAround(plan: Plan, x: number, y: number) {
  const n = plan.n
  let best = 0
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy
    if (nx <= 0 || ny <= 0 || nx >= n - 1 || ny >= n - 1) continue
    const s = plan.sq[ny * n + nx]
    best = Math.max(best, s.kind === 'block' ? s.h : s.kind === 'void' ? 0 : s.h)
  }
  return best
}

/** Beyond the grid: a mass of tall columns, with a corridor leading out of each doorway. */
function outside(c: Cell, plan: Plan): number {
  const n = plan.n, half = n / 2
  const ax = Math.abs(c.x), az = Math.abs(c.z)
  const out = Math.max(ax, az) - half
  const openings = [...plan.doors.map((d) => ({ x: d.x, y: d.y, side: d.side, h: plan.sq[d.y * n + d.x].h })),
    ...plan.entry.filter((q) => q.x === 0 || q.y === 0 || q.x === n - 1 || q.y === n - 1).map((q) => ({ x: q.x, y: q.y, side: plan.entrySide, h: plan.sq[q.y * n + q.x].h }))]
  for (const o of openings) {
    const wx = o.x - half + 0.5, wz = o.y - half + 0.5
    const vertical = o.side === 'north' || o.side === 'south'
    const across = vertical ? Math.abs(c.x - wx) : Math.abs(c.z - wz)
    const dist = o.side === 'north' ? -(c.z - (-half)) : o.side === 'south' ? c.z - half : o.side === 'west' ? -(c.x - (-half)) : c.x - half
    if (dist > -0.1 && dist < CORRIDOR && across < 0.48) return o.h + (c.r1 - 0.5) * 0.06 - Math.max(0, dist - 1.5) * 0.15
    if (dist > -0.1 && dist < CORRIDOR + 0.5 && across < 1.3) return o.h + 4.2 + c.r1 * 1.4
  }
  return 4.6 + Math.min(out, 4) * 0.55 + Math.sin(c.x * 0.7) * Math.cos(c.z * 0.6) * 1.1 + c.r1 * 1.5
}
