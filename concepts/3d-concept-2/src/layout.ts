// Turns a room and its battle map into a height plan per 5 ft square:
// walls, doorways, the shape's architecture, elevation, terrain features,
// and a guaranteed route from the entrance to every exit.
// Units: 1 = one 5 ft square. Heights are the walkable top of each square.
import { avoidSquares, doorSquares, type BattleMap } from '../../../src/rules/battleMap'
import type { Room } from '../../../src/rules/rooms'
import { seeded } from './rooms'

export type Kind = 'floor' | 'wall' | 'block' | 'void' | 'drop' | 'door' | 'entry'

export interface Sq {
  kind: Kind
  /** Walkable height (floor top) for floor-like kinds; base height under walls and blocks. */
  h: number
  /** Top of a wall or block cluster. */
  top: number
  /** Built by the shape (switchback walls, honeycomb ridges, clusters): the route may lower it. */
  arch: boolean
  /** Terrain feature or trick id on this square. */
  feature?: string
  trick?: string
  /** Part of a stair or ramp. */
  stair?: boolean
  /** Crossable by a jump (fissure): passable for the route, at a cost. */
  jump?: boolean
  /** Acts as a wall (hex hall and ring outer walls): cut away on the camera side. */
  wallish?: boolean
}

export interface Door { x: number; y: number; side: 'north' | 'south' | 'east' | 'west'; exit: number }

export interface Plan {
  n: number
  sq: Sq[]
  doors: Door[]
  entry: { x: number; y: number }[]
  entrySide: 'north' | 'south' | 'east' | 'west'
  /** Square paths from the entrance to each door, by exit number. */
  routes: Record<number, { x: number; y: number }[]>
  /** Exits the route could not reach (should be empty). */
  unreachable: number[]
  /** Squares the route had to open up. */
  carved: number
  /** Extra hanging columns (twisted vault). */
  hanging: { x: number; z: number; bottom: number; r: number }[]
  /** Continuous height along a stair, by world position (null off the stair). */
  stairRise?: (x: number, z: number) => number | null
  /** Elevation pit, if any (square rectangle). */
  pit?: { x: number; y: number; w: number; h: number }
}

const TIER = 2 // 10 ft
const STEP_OK = 1.05

export function makePlan(room: Room, map: BattleMap, variant = 0): Plan {
  const n = map.squares
  const rnd = seeded(hashSeed(room, variant))
  const sq: Sq[] = Array.from({ length: n * n }, () => ({ kind: 'floor', h: 0, top: 0, arch: false }))
  const at = (x: number, y: number) => sq[y * n + x]
  const inside = (x: number, y: number) => x > 0 && y > 0 && x < n - 1 && y < n - 1
  const isBoss = Boolean(map.arena)

  // Pieces the app placed: their squares must stay standable floor.
  const pieceSq = new Set<string>()
  for (const p of map.pieces) {
    const w = p.w ?? Math.max(1, Math.ceil(p.size)), h = p.h ?? Math.max(1, Math.ceil(p.size))
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) pieceSq.add(`${p.x + dx},${p.y + dy}`)
  }
  const free = (x: number, y: number) => inside(x, y) && !pieceSq.has(`${x},${y}`)

  // 1. Wall ring with doorways and the entrance.
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!inside(x, y)) Object.assign(at(x, y), { kind: 'wall', top: 4.5 + rnd() * 2 })
  const entry = doorSquares(map)
  for (const q of entry) at(q.x, q.y).kind = 'entry'
  const doors: Door[] = []
  for (const p of map.pieces) {
    if (p.kind !== 'exit') continue
    const side = p.y === 0 ? 'north' : p.y === n - 1 ? 'south' : p.x === 0 ? 'west' : 'east'
    at(p.x, p.y).kind = 'door'
    doors.push({ x: p.x, y: p.y, side, exit: Number(p.id) })
  }
  const entrySide = map.entrance

  // 2. Shape architecture.
  const shape = room.shape
  const c = (n - 1) / 2
  const setBlock = (x: number, y: number, top: number, arch = true, wallish = false) => {
    if (!inside(x, y) || pieceSq.has(`${x},${y}`)) return
    Object.assign(at(x, y), { kind: 'block', top, arch, wallish })
  }
  const hanging: Plan['hanging'] = []
  if (!isBoss) {
    const avoid = avoidSquares(shape, n)
    if (shape === 'column-forest') for (const q of avoid) setBlock(q.x, q.y, 0.7 + Math.pow(rnd(), 1.5) * 2.4, true)
    if (shape === 'twisted-vault') {
      for (const q of avoid) setBlock(q.x, q.y, 3.5 + rnd() * 2.5, true)
      for (let i = 0; i < n * 2; i++) hanging.push({ x: (rnd() - 0.5) * (n - 2), z: (rnd() - 0.5) * (n - 2), bottom: 2.6 + rnd() * 2.4, r: 0.25 + rnd() * 0.25 })
    }
    if (shape === 'split-chamber' || shape === 'ring') for (const q of avoid) Object.assign(at(q.x, q.y), { kind: 'void', h: -12, top: -12 })
    if (shape === 'split-chamber') {
      // The bridge: squares in the chasm's columns that the chasm leaves standing.
      const cols = new Set(avoid.map((q) => q.x))
      for (let y = 1; y < n - 1; y++) for (const x of cols) if (at(x, y).kind !== 'void') at(x, y).feature = 'bridge'
    }
    if (shape === 'ring') {
      // A dais pillar in the middle of the central pit.
      for (const q of avoid) if (Math.hypot(q.x - c, q.y - c) < 0.8) Object.assign(at(q.x, q.y), { kind: 'block', h: 0, top: 0.35, arch: false, feature: 'ring-dais' })
      // Round outer wall.
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) if (Math.hypot(x - c, y - c) > c + 0.15 && free(x, y)) setBlock(x, y, 3.5 + rnd() * 2, true, true)
    }
    if (shape === 'hex-hall') {
      const R = c + 0.6
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
        const dx = Math.abs(x - c), dz = Math.abs(y - c)
        if (dz > R * 0.9 || dx + dz * 0.577 > R) setBlock(x, y, 3.8 + rnd() * 2, true, true)
      }
    }
    if (shape === 'switchback' && n >= 6) {
      const rows = n >= 10 ? [Math.round(n / 3), Math.round((2 * n) / 3) - 1] : [Math.floor(n / 2)]
      rows.forEach((ry, i) => {
        const fromWest = i % 2 === 0
        for (let x = 1; x < n - 1; x++) {
          const gap = fromWest ? x >= n - 3 : x <= 2
          if (!gap) setBlock(x, ry, 2.6 + rnd() * 0.8, true)
        }
      })
    }
    if (shape === 'honeycomb') {
      const s = n >= 10 ? 3.4 : 2.6
      const cells: [number, number][] = []
      for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) cells.push([c + i * s + (j & 1 ? s / 2 : 0), c + j * s * 0.866])
      for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
        const d = cells.map(([cx, cy]) => ({ cx, cy, d: Math.hypot(x - cx, y - cy) })).sort((a, b) => a.d - b.d)
        const edge = (d[1].d - d[0].d) / 2
        const mx = (d[0].cx + d[1].cx) / 2, my = (d[0].cy + d[1].cy) / 2
        if (edge < 0.45 && Math.hypot(x - mx, y - my) > 0.9) setBlock(x, y, 1.6 + rnd() * 0.9, true)
      }
    }
  }

  // 3. Elevation (tiered stair builds its own tiers).
  const toEntry = (x: number, y: number) => {
    // 0 at the entrance edge, rising toward the far edge.
    if (entrySide === 'south') return n - 1 - y
    if (entrySide === 'north') return y
    if (entrySide === 'east') return n - 1 - x
    return x
  }
  const across = (x: number, y: number) => (entrySide === 'south' || entrySide === 'north' ? x : y)
  let pit: Plan['pit']
  let stairRise: Plan['stairRise']
  if (!isBoss && shape === 'tiered-stair') {
    const tiers = n >= 10 ? 4 : 3
    const rows = (n - 2) / tiers
    stairRise = (wx, wz) => {
      const gx = wx + n / 2, gy = wz + n / 2
      const d = toEntry(gx - 0.5, gy - 0.5) - 1
      return Math.max(0, Math.min((tiers - 1) * TIER, (d * TIER) / rows))
    }
    const mid = Math.floor(c)
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const d = toEntry(x, y) - 1
      const t = Math.min(tiers - 1, Math.floor(d / rows))
      const s = at(x, y)
      const stairCol = Math.abs(across(x, y) - mid - 0.5) <= 1
      s.h = stairCol ? Math.min((tiers - 1) * TIER, (d * TIER) / rows) : t * TIER
      if (stairCol) s.stair = true
    }
  } else if (!isBoss && room.elevation === 2) {
    // One 10 ft ledge across the far third, with a stair up to it.
    const edge = Math.floor((n - 2) * 0.62)
    const stairAt = 2 + Math.floor(rnd() * Math.max(1, n - 5))
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const d = toEntry(x, y) - 1
      const s = at(x, y)
      if (d >= edge) s.h = TIER
      const a = across(x, y)
      if ((a === stairAt || a === stairAt + 1) && (d === edge - 1 || d === edge - 2)) {
        s.h = d === edge - 1 ? TIER * 0.66 : TIER * 0.33
        s.stair = true
      }
    }
  } else if (!isBoss && room.elevation === 3) {
    // Columns of varied heights: stepped patches to climb.
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
      const v = smooth(rnd, x * 0.45, y * 0.45, room.room * 7 + variant)
      at(x, y).h = Math.max(0, Math.round((v - 0.45) * 5) * 0.5)
    }
  } else if (!isBoss && room.elevation === 4) {
    // A 20 ft pit somewhere off the entrance.
    const size = n >= 10 ? 3 : 2
    const spots: { x: number; y: number }[] = []
    for (let y = 1; y <= n - 1 - size; y++) for (let x = 1; x <= n - 1 - size; x++) {
      let ok = true
      for (let dy = 0; dy < size && ok; dy++) for (let dx = 0; dx < size && ok; dx++) {
        const s = at(x + dx, y + dy)
        if (!free(x + dx, y + dy) || s.kind !== 'floor' || toEntry(x + dx, y + dy) < 3) ok = false
      }
      if (ok) spots.push({ x, y })
    }
    // Try spots until one leaves every doorway reachable.
    for (let tries = 0; tries < 12 && spots.length; tries++) {
      const p = spots.splice(Math.floor(rnd() * spots.length), 1)[0]
      const saved = [] as { s: Sq; kind: Kind; h: number; top: number }[]
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
        const s = at(p.x + dx, p.y + dy)
        saved.push({ s, kind: s.kind, h: s.h, top: s.top })
        Object.assign(s, { kind: 'drop', h: -4, top: -4 })
      }
      const probe: Plan = { n, sq, doors, entry, entrySide: map.entrance, routes: {}, unreachable: [], carved: 0, hanging, pit }
      if (doors.every((d) => findRoute(probe, d, true))) { pit = { x: p.x, y: p.y, w: size, h: size }; break }
      for (const r of saved) Object.assign(r.s, { kind: r.kind, h: r.h, top: r.top })
    }
  }

  // 4. Terrain features and tricks the app placed.
  for (const p of map.pieces) {
    if (p.kind === 'terrain' || p.kind === 'trick') {
      if (p.x < 0 || p.y < 0 || p.x >= n || p.y >= n) continue
      const s = at(p.x, p.y)
      if (p.kind === 'trick') s.trick = p.id
      else s.feature = p.id
      if (p.id === 'tall-columns') Object.assign(s, { kind: 'block', top: s.h + 3 + rnd() * 1.2, arch: false })
    }
    if (p.kind === 'object' && p.id === 'tall-column') Object.assign(at(p.x, p.y), { kind: 'block', top: 4 + rnd() * 1.5, arch: false, feature: 'tall-column' })
  }
  // A fissure runs across the room along its row (or column), jumpable.
  for (const p of map.pieces) {
    if (p.kind !== 'terrain' || p.id !== 'fissure') continue
    const alongX = entrySide === 'south' || entrySide === 'north'
    for (let k = 1; k < n - 1; k++) {
      const x = alongX ? k : p.x, y = alongX ? p.y : k
      const s = at(x, y)
      if (s.kind === 'floor' && !s.stair) Object.assign(s, { jump: true, feature: s.feature ?? 'fissure-run' })
    }
    at(p.x, p.y).jump = true
  }
  // A narrow catwalk: drops on both sides of the piece's square, kept only if every doorway stays reachable.
  for (const p of map.pieces) {
    if (p.kind !== 'terrain' || p.id !== 'narrow-catwalk') continue
    const alongX = entrySide === 'south' || entrySide === 'north'
    const changed: { s: Sq; kind: Kind; h: number; top: number; feature?: string }[] = []
    for (const d of [-1, 1]) for (const e of [-1, 0, 1]) {
      const x = p.x + (alongX ? d : e), y = p.y + (alongX ? e : d)
      if (free(x, y) && at(x, y).kind === 'floor' && !at(x, y).feature) {
        const s = at(x, y)
        changed.push({ s, kind: s.kind, h: s.h, top: s.top, feature: s.feature })
        Object.assign(s, { kind: 'drop', h: -4, top: -4, feature: 'catwalk-drop' })
      }
    }
    const probe: Plan = { n, sq, doors, entry, entrySide, routes: {}, unreachable: [], carved: 0, hanging, pit }
    if (!doors.every((d) => findRoute(probe, d, true))) for (const r of changed) Object.assign(r.s, { kind: r.kind, h: r.h, top: r.top, feature: r.feature })
  }

  // 5. The route: every exit reachable from the entrance.
  const plan: Plan = { n, sq, doors, entry, entrySide, routes: {}, unreachable: [], carved: 0, hanging, pit, stairRise }
  for (const d of doors) {
    const path = findRoute(plan, d, true)
    if (!path) { plan.unreachable.push(d.exit); continue }
    for (const q of path) {
      const s = at(q.x, q.y)
      if (s.kind === 'block' && s.arch) { s.kind = 'floor'; s.top = 0; s.arch = false; plan.carved++ }
    }
    // Smooth any step that is still too tall along the path.
    for (let i = 1; i < path.length; i++) {
      const a = at(path[i - 1].x, path[i - 1].y), b = at(path[i].x, path[i].y)
      if (b.kind === 'floor' && b.h - a.h > STEP_OK) { b.h = a.h + 1; b.stair = true; plan.carved++ }
    }
    plan.routes[d.exit] = findRoute(plan, d, false) ?? path
  }
  // Doorways stand at the height of the floor just inside them.
  for (const d of doors) {
    const ix = d.side === 'west' ? 1 : d.side === 'east' ? n - 2 : d.x
    const iy = d.side === 'north' ? 1 : d.side === 'south' ? n - 2 : d.y
    at(d.x, d.y).h = Math.max(0, at(ix, iy).h)
  }
  for (const q of entry) {
    const s = at(q.x, q.y)
    if (s.kind === 'entry' && inside(q.x, q.y)) s.kind = 'floor'
  }
  return plan
}

/** Breadth-first (or cheapest, when `carve`) route from the entrance to a door. */
export function findRoute(plan: Plan, door: Door, carve: boolean): { x: number; y: number }[] | null {
  const { n, sq } = plan
  const at = (x: number, y: number) => sq[y * n + x]
  const cost = (x: number, y: number): number => {
    const s = at(x, y)
    if (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') return s.jump ? 3 : 1
    if (carve && s.kind === 'block' && s.arch) return 8
    // Tall columns the app placed can be climbed (DC 12 Athletics).
    if (s.kind === 'block' && (s.feature === 'tall-columns' || s.feature === 'tall-column')) return 6
    return Infinity
  }
  const dist = new Float64Array(n * n).fill(Infinity)
  const prev = new Int32Array(n * n).fill(-1)
  const open: number[] = []
  for (const q of plan.entry) { const i = q.y * n + q.x; if (cost(q.x, q.y) < Infinity) { dist[i] = 0; open.push(i) } }
  const target = door.y * n + door.x
  while (open.length) {
    let bi = 0
    for (let k = 1; k < open.length; k++) if (dist[open[k]] < dist[open[bi]]) bi = k
    const i = open.splice(bi, 1)[0]
    if (i === target) break
    const x = i % n, y = (i / n) | 0
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue
      const c = cost(nx, ny)
      if (c === Infinity) continue
      const a = at(x, y), b = at(nx, ny)
      const step = Math.abs(effH(b) - effH(a))
      if (step > STEP_OK && b.kind !== 'block') {
        if (!carve) continue
      }
      const extra = step > STEP_OK ? 6 : 0
      const j = ny * n + nx
      const nd = dist[i] + c + extra
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; if (!open.includes(j)) open.push(j) }
    }
  }
  if (dist[target] === Infinity) return null
  const out: { x: number; y: number }[] = []
  for (let i = target; i !== -1; i = prev[i]) out.push({ x: i % n, y: (i / n) | 0 })
  return out.reverse()
}

const effH = (s: Sq) => (s.kind === 'block' ? s.top : s.h)

function hashSeed(room: Room, variant: number) {
  let h = 2166136261
  const str = `${room.floor}:${room.room}:${room.shape}:${room.size}:${room.elevation}:${room.terrain.join(',')}:${variant}`
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Smooth value noise driven by a seeded lattice. */
function smooth(_r: () => number, x: number, y: number, salt: number) {
  const hsh = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + salt * 17.3) * 43758.5453; return s - Math.floor(s) }
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
  const a = hsh(xi, yi), b = hsh(xi + 1, yi), c = hsh(xi, yi + 1), d = hsh(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
