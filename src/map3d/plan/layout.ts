// Turns a player-safe RoomLook into a height plan per 5 ft square:
// walls, doorways, the shape's architecture, elevation, terrain features,
// and a guaranteed route from the entrance to every exit.
// Units: 1 = one 5 ft square. Heights are the walkable top of each square.
import map3dData from '../../data/map-3d.json'
import { avoidSquares, doorSquares, type Side } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import { seeded } from './seeded'

export type Kind = 'floor' | 'wall' | 'block' | 'void' | 'drop' | 'door' | 'entry'

export interface Sq {
  kind: Kind
  /** Walkable height (floor top) for floor-like kinds; base height under walls and blocks. */
  h: number
  /** Top of a wall or block cluster. */
  top: number
  /** Built by the shape (switchback walls, honeycomb ridges, clusters): the route may lower it. */
  arch: boolean
  /** Terrain feature or object id on this square. */
  feature?: string
  /** Trick id on this square (drawn later as an overlay, never set by the public planner). */
  trick?: string
  /** Part of a stair or ramp. */
  stair?: boolean
  /** Crossable by a jump (fissure): passable for the route, at a cost. */
  jump?: boolean
  /** Acts as a wall (hex hall and ring outer walls): cut away on the camera side. */
  wallish?: boolean
  /** Raised by a public "raised" area (a Piston Floor section): its columns keep the floor's small hex size. */
  raised?: boolean
}

export interface Door {
  x: number
  y: number
  side: Side
  exit: number
}

export interface Plan {
  n: number
  sq: Sq[]
  doors: Door[]
  entry: { x: number; y: number }[]
  entrySide: Side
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

type Range = [number, number]

type ShapeConfig =
  | { builder: 'avoid-blocks'; blockTop: Range; skewed?: boolean }
  | {
      builder: 'hanging-vault'
      blockTop: Range
      hangingPerSquare: number
      hangingMargin: number
      hangingBottom: Range
      hangingRadius: Range
    }
  | { builder: 'chasm-bridge'; voidDepth: number; bridgeFeature: string }
  | {
      builder: 'ring-pit'
      voidDepth: number
      daisRadius: number
      daisTop: number
      daisFeature: string
      wallRadiusOffset: number
      wallTop: Range
    }
  | { builder: 'hex-walls'; radiusOffset: number; flatRatio: number; slopeRatio: number; wallTop: Range }
  | { builder: 'switchback-walls'; minSquares: number; twoWallMinSquares: number; gapSquares: number; blockTop: Range }
  | {
      builder: 'honeycomb-ridges'
      largeMinSquares: number
      cellSpacingSmall: number
      cellSpacingLarge: number
      gridRange: number
      rowHeightRatio: number
      edgeThreshold: number
      gapRadius: number
      blockTop: Range
    }
  | { builder: 'stair-tiers'; largeMinSquares: number; tiersSmall: number; tiersLarge: number; stairHalfWidth: number }

type ElevationConfig =
  | { builder: 'ledge'; edgeFraction: number; stairMargin: number; stairWidth: number; stepFractions: [number, number] }
  | { builder: 'stepped-patches'; noiseScale: number; threshold: number; amplitude: number; stepSize: number }
  | { builder: 'pit'; largeMinSquares: number; sizeSmall: number; sizeLarge: number; minEntryDist: number; maxTries: number }

type FeatureConfig =
  | { effect: 'climb-column'; top: Range; relativeToFloor?: boolean; climbCost: number }
  | { effect: 'jump-line'; runFeature: string }
  | { effect: 'catwalk'; dropDepth: number; dropFeature: string }

interface PlanContext {
  look: RoomLook
  variant: number
  n: number
  c: number
  rnd: () => number
  sq: Sq[]
  doors: Door[]
  entry: { x: number; y: number }[]
  hanging: Plan['hanging']
  at: (x: number, y: number) => Sq
  free: (x: number, y: number) => boolean
  setBlock: (x: number, y: number, top: number, arch?: boolean, wallish?: boolean) => void
  toEntry: (x: number, y: number) => number
  across: (x: number, y: number) => number
}

const TIER = map3dData.tierHeight
const STEP_OK = map3dData.stepLimit
const WALL_TOP = map3dData.wallTop as Range
const PIT_DEPTH = map3dData.pitDepth
const ROUTE = map3dData.route
const SHAPES = map3dData.shapes as unknown as Record<string, ShapeConfig>
const ELEVATIONS = map3dData.elevation as unknown as Record<string, ElevationConfig>
const FEATURES = map3dData.features as unknown as Record<string, FeatureConfig>

const dist = (dx: number, dy: number) => Math.sqrt(dx * dx + dy * dy)

function randRange(rnd: () => number, [min, max]: Range, skewed = false): number {
  const u = rnd()
  // Skewed distribution u * sqrt(u) matches exponent 1.5 without non-deterministic transcendentals.
  const t = skewed ? u * Math.sqrt(u) : u
  return min + t * (max - min)
}

function buildAvoidBlocks(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'avoid-blocks' }>) {
  for (const q of avoidSquares(ctx.look.shape, ctx.n)) {
    ctx.setBlock(q.x, q.y, randRange(ctx.rnd, cfg.blockTop, cfg.skewed), true)
  }
}

function buildHangingVault(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'hanging-vault' }>) {
  for (const q of avoidSquares(ctx.look.shape, ctx.n)) {
    ctx.setBlock(q.x, q.y, randRange(ctx.rnd, cfg.blockTop), true)
  }
  const count = ctx.n * cfg.hangingPerSquare
  const span = ctx.n - cfg.hangingMargin
  for (let i = 0; i < count; i++) {
    ctx.hanging.push({
      x: (ctx.rnd() - 0.5) * span,
      z: (ctx.rnd() - 0.5) * span,
      bottom: randRange(ctx.rnd, cfg.hangingBottom),
      r: randRange(ctx.rnd, cfg.hangingRadius),
    })
  }
}

function buildChasmBridge(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'chasm-bridge' }>) {
  const avoid = avoidSquares(ctx.look.shape, ctx.n)
  for (const q of avoid) {
    Object.assign(ctx.at(q.x, q.y), { kind: 'void', h: -cfg.voidDepth, top: -cfg.voidDepth })
  }
  const cols = new Set(avoid.map((q) => q.x))
  for (let y = 1; y < ctx.n - 1; y++) {
    for (const x of cols) {
      const s = ctx.at(x, y)
      if (s.kind !== 'void') s.feature = cfg.bridgeFeature
    }
  }
}

function buildRingPit(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'ring-pit' }>) {
  const avoid = avoidSquares(ctx.look.shape, ctx.n)
  for (const q of avoid) {
    Object.assign(ctx.at(q.x, q.y), { kind: 'void', h: -cfg.voidDepth, top: -cfg.voidDepth })
  }
  for (const q of avoid) {
    if (dist(q.x - ctx.c, q.y - ctx.c) < cfg.daisRadius) {
      Object.assign(ctx.at(q.x, q.y), { kind: 'block', h: 0, top: cfg.daisTop, arch: false, feature: cfg.daisFeature })
    }
  }
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      if (dist(x - ctx.c, y - ctx.c) > ctx.c + cfg.wallRadiusOffset && ctx.free(x, y)) {
        ctx.setBlock(x, y, randRange(ctx.rnd, cfg.wallTop), true, true)
      }
    }
  }
}

function buildHexWalls(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'hex-walls' }>) {
  const R = ctx.c + cfg.radiusOffset
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      const dx = Math.abs(x - ctx.c)
      const dz = Math.abs(y - ctx.c)
      if (dz > R * cfg.flatRatio || dx + dz * cfg.slopeRatio > R) {
        ctx.setBlock(x, y, randRange(ctx.rnd, cfg.wallTop), true, true)
      }
    }
  }
}

function buildSwitchbackWalls(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'switchback-walls' }>) {
  if (ctx.n < cfg.minSquares) return
  const rows =
    ctx.n >= cfg.twoWallMinSquares
      ? [Math.round(ctx.n / 3), Math.round((2 * ctx.n) / 3) - 1]
      : [Math.floor(ctx.n / 2)]
  rows.forEach((ry, i) => {
    const fromWest = i % 2 === 0
    for (let x = 1; x < ctx.n - 1; x++) {
      const gap = fromWest ? x >= ctx.n - 1 - cfg.gapSquares : x <= cfg.gapSquares
      if (!gap) ctx.setBlock(x, ry, randRange(ctx.rnd, cfg.blockTop), true)
    }
  })
}

function buildHoneycombRidges(ctx: PlanContext, cfg: Extract<ShapeConfig, { builder: 'honeycomb-ridges' }>) {
  const s = ctx.n >= cfg.largeMinSquares ? cfg.cellSpacingLarge : cfg.cellSpacingSmall
  const cells: [number, number][] = []
  for (let j = -cfg.gridRange; j <= cfg.gridRange; j++) {
    for (let i = -cfg.gridRange; i <= cfg.gridRange; i++) {
      cells.push([ctx.c + i * s + (j & 1 ? s / 2 : 0), ctx.c + j * s * cfg.rowHeightRatio])
    }
  }
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      const d = cells.map(([cx, cy]) => ({ cx, cy, d: dist(x - cx, y - cy) })).sort((a, b) => a.d - b.d)
      const edge = (d[1].d - d[0].d) / 2
      const mx = (d[0].cx + d[1].cx) / 2
      const my = (d[0].cy + d[1].cy) / 2
      if (edge < cfg.edgeThreshold && dist(x - mx, y - my) > cfg.gapRadius) {
        ctx.setBlock(x, y, randRange(ctx.rnd, cfg.blockTop), true)
      }
    }
  }
}

function buildTieredStair(
  ctx: PlanContext,
  cfg: Extract<ShapeConfig, { builder: 'stair-tiers' }>,
): Plan['stairRise'] {
  const tiers = ctx.n >= cfg.largeMinSquares ? cfg.tiersLarge : cfg.tiersSmall
  const rows = (ctx.n - 2) / tiers
  const maxH = (tiers - 1) * TIER
  const stairRise: Plan['stairRise'] = (wx, wz) => {
    const gx = wx + ctx.n / 2
    const gy = wz + ctx.n / 2
    const d = ctx.toEntry(gx - 0.5, gy - 0.5) - 1
    return Math.max(0, Math.min(maxH, (d * TIER) / rows))
  }
  const mid = Math.floor(ctx.c)
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      const d = ctx.toEntry(x, y) - 1
      const t = Math.min(tiers - 1, Math.floor(d / rows))
      const s = ctx.at(x, y)
      const stairCol = Math.abs(ctx.across(x, y) - mid - 0.5) <= cfg.stairHalfWidth
      s.h = stairCol ? Math.min(maxH, (d * TIER) / rows) : t * TIER
      if (stairCol) s.stair = true
    }
  }
  return stairRise
}

function buildLedge(ctx: PlanContext, cfg: Extract<ElevationConfig, { builder: 'ledge' }>) {
  const edge = Math.floor((ctx.n - 2) * cfg.edgeFraction)
  const stairAt = cfg.stairMargin + Math.floor(ctx.rnd() * Math.max(1, ctx.n - (cfg.stairMargin * 2 + 1)))
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      const d = ctx.toEntry(x, y) - 1
      const s = ctx.at(x, y)
      if (d >= edge) s.h = TIER
      const a = ctx.across(x, y)
      if (a >= stairAt && a < stairAt + cfg.stairWidth) {
        if (d === edge - 2) {
          s.h = TIER * cfg.stepFractions[0]
          s.stair = true
        } else if (d === edge - 1) {
          s.h = TIER * cfg.stepFractions[1]
          s.stair = true
        }
      }
    }
  }
}

function buildSteppedPatches(ctx: PlanContext, cfg: Extract<ElevationConfig, { builder: 'stepped-patches' }>) {
  const salt = (Math.imul(ctx.look.seed, 7) + ctx.variant) | 0
  for (let y = 1; y < ctx.n - 1; y++) {
    for (let x = 1; x < ctx.n - 1; x++) {
      const v = smooth(x * cfg.noiseScale, y * cfg.noiseScale, salt)
      ctx.at(x, y).h = Math.max(0, Math.round((v - cfg.threshold) * cfg.amplitude) * cfg.stepSize)
    }
  }
}

function buildPit(ctx: PlanContext, cfg: Extract<ElevationConfig, { builder: 'pit' }>): Plan['pit'] {
  const size = ctx.n >= cfg.largeMinSquares ? cfg.sizeLarge : cfg.sizeSmall
  const spots: { x: number; y: number }[] = []
  for (let y = 1; y <= ctx.n - 1 - size; y++) {
    for (let x = 1; x <= ctx.n - 1 - size; x++) {
      let ok = true
      for (let dy = 0; dy < size && ok; dy++) {
        for (let dx = 0; dx < size && ok; dx++) {
          const s = ctx.at(x + dx, y + dy)
          if (!ctx.free(x + dx, y + dy) || s.kind !== 'floor' || ctx.toEntry(x + dx, y + dy) < cfg.minEntryDist) {
            ok = false
          }
        }
      }
      if (ok) spots.push({ x, y })
    }
  }
  for (let tries = 0; tries < cfg.maxTries && spots.length; tries++) {
    const p = spots.splice(Math.floor(ctx.rnd() * spots.length), 1)[0]
    const saved: { s: Sq; kind: Kind; h: number; top: number }[] = []
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const s = ctx.at(p.x + dx, p.y + dy)
        saved.push({ s, kind: s.kind, h: s.h, top: s.top })
        Object.assign(s, { kind: 'drop', h: -PIT_DEPTH, top: -PIT_DEPTH })
      }
    }
    const probe: Plan = {
      n: ctx.n,
      sq: ctx.sq,
      doors: ctx.doors,
      entry: ctx.entry,
      entrySide: ctx.look.entrance,
      routes: {},
      unreachable: [],
      carved: 0,
      hanging: ctx.hanging,
    }
    if (ctx.doors.every((d) => findRoute(probe, d, true))) {
      return { x: p.x, y: p.y, w: size, h: size }
    }
    for (const r of saved) Object.assign(r.s, { kind: r.kind, h: r.h, top: r.top })
  }
  return undefined
}

const SHAPE_BUILDERS: Record<string, (ctx: PlanContext, cfg: never) => void> = {
  'avoid-blocks': buildAvoidBlocks,
  'hanging-vault': buildHangingVault,
  'chasm-bridge': buildChasmBridge,
  'ring-pit': buildRingPit,
  'hex-walls': buildHexWalls,
  'switchback-walls': buildSwitchbackWalls,
  'honeycomb-ridges': buildHoneycombRidges,
}

const ELEVATION_BUILDERS: Record<string, (ctx: PlanContext, cfg: never) => Plan['pit'] | void> = {
  ledge: buildLedge,
  'stepped-patches': buildSteppedPatches,
  pit: buildPit,
}

/** Build a deterministic per-square height plan from a player-safe RoomLook. */
export function makePlan(look: RoomLook, variant = 0): Plan {
  const n = look.squares
  const rnd = seeded((look.seed ^ Math.imul(variant + 1, 0x9e3779b1)) >>> 0)
  const sq: Sq[] = Array.from({ length: n * n }, () => ({ kind: 'floor', h: 0, top: 0, arch: false }))
  const at = (x: number, y: number) => sq[y * n + x]
  const inside = (x: number, y: number) => x > 0 && y > 0 && x < n - 1 && y < n - 1
  const isBoss = Boolean(look.arena)

  // Squares that must stay standable floor: exits, door squares, and public structure footprints.
  const entry = doorSquares(look)
  const pieceSq = new Set<string>()
  for (const q of entry) pieceSq.add(`${q.x},${q.y}`)
  for (const e of look.exits) pieceSq.add(`${e.x},${e.y}`)
  for (const p of look.structure) {
    for (let dy = 0; dy < p.h; dy++) {
      for (let dx = 0; dx < p.w; dx++) pieceSq.add(`${p.x + dx},${p.y + dy}`)
    }
  }
  const free = (x: number, y: number) => inside(x, y) && !pieceSq.has(`${x},${y}`)

  // 1. Wall ring with doorways and the entrance.
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!inside(x, y)) Object.assign(at(x, y), { kind: 'wall', top: randRange(rnd, WALL_TOP) })
    }
  }
  for (const q of entry) at(q.x, q.y).kind = 'entry'
  const doors: Door[] = []
  for (const e of look.exits) {
    const side: Side = e.y === 0 ? 'north' : e.y === n - 1 ? 'south' : e.x === 0 ? 'west' : 'east'
    at(e.x, e.y).kind = 'door'
    doors.push({ x: e.x, y: e.y, side, exit: e.exit })
  }
  const entrySide = look.entrance

  const c = (n - 1) / 2
  const setBlock = (x: number, y: number, top: number, arch = true, wallish = false) => {
    if (!inside(x, y) || pieceSq.has(`${x},${y}`)) return
    Object.assign(at(x, y), { kind: 'block', top, arch, wallish })
  }
  const toEntry = (x: number, y: number) => {
    if (entrySide === 'south') return n - 1 - y
    if (entrySide === 'north') return y
    if (entrySide === 'east') return n - 1 - x
    return x
  }
  const across = (x: number, y: number) => (entrySide === 'south' || entrySide === 'north' ? x : y)
  const hanging: Plan['hanging'] = []
  const ctx: PlanContext = {
    look,
    variant,
    n,
    c,
    rnd,
    sq,
    doors,
    entry,
    hanging,
    at,
    free,
    setBlock,
    toEntry,
    across,
  }

  // 2. Shape architecture.
  const shapeCfg = SHAPES[look.shape]
  if (!isBoss && shapeCfg && shapeCfg.builder !== 'stair-tiers') {
    SHAPE_BUILDERS[shapeCfg.builder]?.(ctx, shapeCfg as never)
  }

  // 3. Elevation (the stair-tiers builder builds its own tiers instead).
  let pit: Plan['pit']
  let stairRise: Plan['stairRise']
  if (!isBoss && shapeCfg?.builder === 'stair-tiers') {
    stairRise = buildTieredStair(ctx, shapeCfg)
  } else if (!isBoss) {
    const elevCfg = ELEVATIONS[String(look.elevation)]
    if (elevCfg) {
      const builtPit = ELEVATION_BUILDERS[elevCfg.builder]?.(ctx, elevCfg as never)
      if (builtPit) pit = builtPit
    }
  }

  // 4. Public terrain and object features from look.structure.
  for (const p of look.structure) {
    const cfg = FEATURES[p.id]
    const topOffset = cfg?.effect === 'climb-column' ? randRange(rnd, cfg.top) : 0
    for (let dy = 0; dy < p.h; dy++) {
      for (let dx = 0; dx < p.w; dx++) {
        const gx = p.x + dx
        const gy = p.y + dy
        if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue
        const s = at(gx, gy)
        if (p.kind === 'terrain' || cfg) s.feature = p.id
        if (cfg?.effect === 'climb-column') {
          const base = cfg.relativeToFloor ? s.h : 0
          Object.assign(s, { kind: 'block', top: base + topOffset, arch: false })
        }
      }
    }
  }

  const alongX = entrySide === 'south' || entrySide === 'north'
  for (const p of look.structure) {
    const cfg = FEATURES[p.id]
    if (cfg?.effect !== 'jump-line') continue
    for (let k = 1; k < n - 1; k++) {
      const x = alongX ? k : p.x
      const y = alongX ? p.y : k
      const s = at(x, y)
      if (s.kind === 'floor' && !s.stair) Object.assign(s, { jump: true, feature: s.feature ?? cfg.runFeature })
    }
    if (p.x >= 0 && p.y >= 0 && p.x < n && p.y < n) at(p.x, p.y).jump = true
  }

  for (const p of look.structure) {
    const cfg = FEATURES[p.id]
    if (cfg?.effect !== 'catwalk') continue
    const changed: { s: Sq; kind: Kind; h: number; top: number; feature?: string }[] = []
    for (const d of [-1, 1]) {
      for (const e of [-1, 0, 1]) {
        const x = p.x + (alongX ? d : e)
        const y = p.y + (alongX ? e : d)
        if (free(x, y) && at(x, y).kind === 'floor' && !at(x, y).feature) {
          const s = at(x, y)
          changed.push({ s, kind: s.kind, h: s.h, top: s.top, feature: s.feature })
          Object.assign(s, { kind: 'drop', h: -cfg.dropDepth, top: -cfg.dropDepth, feature: cfg.dropFeature })
        }
      }
    }
    const probe: Plan = { n, sq, doors, entry, entrySide, routes: {}, unreachable: [], carved: 0, hanging, pit }
    if (!doors.every((d) => findRoute(probe, d, true))) {
      for (const r of changed) Object.assign(r.s, { kind: r.kind, h: r.h, top: r.top, feature: r.feature })
    }
  }

  // 5. The route: every exit reachable from the entrance.
  const plan: Plan = { n, sq, doors, entry, entrySide, routes: {}, unreachable: [], carved: 0, hanging, pit, stairRise }
  for (const d of doors) {
    const path = findRoute(plan, d, true)
    if (!path) {
      plan.unreachable.push(d.exit)
      continue
    }
    for (const q of path) {
      const s = at(q.x, q.y)
      if (s.kind === 'block' && s.arch) {
        s.kind = 'floor'
        s.top = 0
        s.arch = false
        plan.carved++
      }
    }
    // Smooth any step that is still too tall along the path.
    for (let i = 1; i < path.length; i++) {
      const a = at(path[i - 1].x, path[i - 1].y)
      const b = at(path[i].x, path[i].y)
      if (b.kind === 'floor' && b.h - a.h > STEP_OK) {
        b.h = a.h + 1
        b.stair = true
        plan.carved++
      }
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

/** Dijkstra route from the entrance to a door; when `carve`, may lower arch blocks and climb tall steps. */
export function findRoute(plan: Plan, door: Door, carve: boolean): { x: number; y: number }[] | null {
  const { n, sq } = plan
  const at = (x: number, y: number) => sq[y * n + x]
  const cost = (x: number, y: number): number => {
    const s = at(x, y)
    if (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') return s.jump ? ROUTE.jumpCost : ROUTE.floorCost
    if (carve && s.kind === 'block' && s.arch) return ROUTE.carveCost
    const feat = s.feature ? FEATURES[s.feature] : undefined
    if (s.kind === 'block' && feat?.effect === 'climb-column') return feat.climbCost
    return Infinity
  }
  const distGrid = new Float64Array(n * n).fill(Infinity)
  const prev = new Int32Array(n * n).fill(-1)
  const open: number[] = []
  for (const q of plan.entry) {
    const i = q.y * n + q.x
    if (cost(q.x, q.y) < Infinity) {
      distGrid[i] = 0
      open.push(i)
    }
  }
  const target = door.y * n + door.x
  while (open.length) {
    let bi = 0
    for (let k = 1; k < open.length; k++) if (distGrid[open[k]] < distGrid[open[bi]]) bi = k
    const i = open.splice(bi, 1)[0]
    if (i === target) break
    const x = i % n
    const y = (i / n) | 0
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue
      const c = cost(nx, ny)
      if (c === Infinity) continue
      const a = at(x, y)
      const b = at(nx, ny)
      const step = Math.abs(effH(b) - effH(a))
      if (step > STEP_OK && b.kind !== 'block' && !carve) continue
      const extra = step > STEP_OK ? ROUTE.stepCost : 0
      const j = ny * n + nx
      const nd = distGrid[i] + c + extra
      if (nd < distGrid[j]) {
        distGrid[j] = nd
        prev[j] = i
        if (!open.includes(j)) open.push(j)
      }
    }
  }
  if (distGrid[target] === Infinity) return null
  const out: { x: number; y: number }[] = []
  for (let i = target; i !== -1; i = prev[i]) out.push({ x: i % n, y: (i / n) | 0 })
  return out.reverse()
}

const effH = (s: Sq) => (s.kind === 'block' ? s.top : s.h)

/** Smooth value noise driven by an integer-hashed lattice. */
function smooth(x: number, y: number, salt: number) {
  const hash2 = (a: number, b: number) => {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
