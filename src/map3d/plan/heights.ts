// Per-column heights and size limits from the room plan: walls, corridors
// beyond each doorway, clusters, tiers, pits and sub-square terrain shapes.
import map3dData from '../../data/map-3d.json'
import type { Cell } from './lattice'
import type { Plan, Sq } from './layout'

export interface HeightCtx {
  plan: Plan
  /** Extra raises from boss sections and slams, by square key "x,y". */
  raise: Map<string, number>
  /** Squares whose columns have dropped into the void (pit object). */
  holes: Set<string>
}

type ProfileConfig =
  | { profile: 'disc'; radius: number; height: number; jitter: number; limit?: number }
  | { profile: 'scatter'; chance: number; radius: number; height: number; jitter: number; limit?: number }
  | { profile: 'rubble'; jitter: number; limit?: number }
  | { profile: 'groove'; halfWidth: number; depth: number; wobbleScale: number; wobbleAmp: number; limit?: number }
  | { profile: 'alcove'; inner: number; height: number; jitter: number; limit?: number }
  | { profile: 'sides'; edge: number; height: number; jitter: number; limit?: number }
  | { profile: 'pillar'; radius: number; topJitter: number; baseJitter: number; limit?: number; hexAcross?: number }
  | { profile: 'disc-over-void'; radius: number; height: number; jitter: number; limit?: number }
  | {
      profile: 'causeway'
      raise: number
      parapetWidth: number
      parapetHeight: number
      postSize: number
      postHeight: number
      limit?: number
    }

const HEIGHTS = map3dData.heights
const WALLS = map3dData.walls
const RIM = map3dData.void.rim
const DROP_RIM = map3dData.void.dropRim
const DROP_WALL = map3dData.void.dropWall
const CHASM_WALL = map3dData.void.chasmWall
const PROFILES = map3dData.profiles as unknown as Record<string, ProfileConfig>

const FISSURE_NOISE_SALT = 0x2c1b3c6d
const OUTSIDE_NOISE_SALT = 0x517cc1b7
const WALL_BREAK_SALT = 0x7f4a7c15
const WALL_BUNDLE_SALT = 0x6c078965
const WALL_CROWN_SALT = 0x3c6ef372
const CLUSTER_GROUP_SALT = 0x4b9e2d87
const STAIR_EDGE_MARGIN = 0.02

const dist = (dx: number, dz: number): number => Math.sqrt(dx * dx + dz * dz)

const isPlainBlock = (s: Sq): boolean => s.kind === 'block' && !s.wallish && !s.feature

const isFloorLike = (s: Sq): boolean =>
  s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop'

const causewayRaise = (s: Sq): number | null => {
  if (s.kind === 'void' || s.kind === 'wall' || s.kind === 'block' || !s.feature) return null
  const prof = PROFILES[s.feature]
  return prof?.profile === 'causeway' ? prof.raise : null
}

const baseHeight = (s: Sq): number => (s.kind === 'wall' || s.kind === 'block' ? s.top : s.h)

const isVoidOrDrop = (s: Sq): boolean => s.kind === 'void' || s.kind === 'drop'

const squaresDiffer = (a: Sq, b: Sq): boolean => {
  if (isVoidOrDrop(a) !== isVoidOrDrop(b)) return true
  const ra = causewayRaise(a)
  const rb = causewayRaise(b)
  if ((ra !== null) !== (rb !== null)) return true
  const ba = baseHeight(a)
  const bb = baseHeight(b)
  if (Math.abs(ba - bb) > HEIGHTS.edgeTolerance) return true
  return Math.abs(ba + (ra ?? 0) - (bb + (rb ?? 0))) > HEIGHTS.edgeTolerance
}

/** Top height of one Voronoi column from the room plan and dynamic state. */
export function cellTop(c: Cell, ctx: HeightCtx): number {
  const { plan } = ctx
  if (c.sx < 0) return outside(c, plan)
  const n = plan.n
  const half = n / 2
  const s = plan.sq[c.sy * n + c.sx]
  const key = `${c.sx},${c.sy}`
  if (ctx.holes.has(key)) return rimLedge(c, plan, ctx.holes) ?? HEIGHTS.holeDepth

  const j = (k: number) => (c.r1 - 0.5) * k
  const lx = c.x - (c.sx - half + 0.5)
  const lz = c.z - (c.sy - half + 0.5)
  const prof = s.feature ? PROFILES[s.feature] : undefined

  let h: number
  switch (s.kind) {
    case 'wall':
      h = wallHeight(c, s, lx, lz, plan)
      break
    case 'block': {
      if (prof?.profile === 'pillar') {
        h = dist(lx, lz) < prof.radius ? s.top + c.r1 * prof.topJitter : s.h + c.r1 * prof.baseJitter
        break
      }
      if (prof?.profile === 'disc-over-void') {
        h = dist(lx, lz) < prof.radius ? prof.height + j(prof.jitter) : HEIGHTS.voidDepth
        break
      }
      if (s.wallish) {
        h = wallHeight(c, s, lx, lz, plan)
        break
      }
      h = blockClusterHeight(c, s, plan)
      break
    }
    case 'void':
      h = chasmWallHeight(c, plan, ctx.holes)
      break
    case 'drop':
      h = dropWallHeight(c, s, lx, lz, plan, ctx.holes)
      break
    default:
      h = s.h + c.r1 * HEIGHTS.floorJitter - dropLip(c, s, plan, ctx.holes)
  }

  // Stairs: fine treads that follow the cell's position, not the square.
  if (s.stair && plan.stairRise) {
    const d = plan.stairRise(c.x, c.z)
    if (d !== null) {
      h = Math.round(d / HEIGHTS.stairTread) * HEIGHTS.stairTread + c.r1 * HEIGHTS.stairJitter
    }
  }

  if (prof?.profile === 'causeway' && s.kind !== 'void') {
    h = causewayHeight(c, s, plan, prof)
  }

  if (s.kind !== 'wall' && s.kind !== 'void' && s.kind !== 'block' && prof) {
    h = applyProfile(c, lx, lz, s.h, h, plan, prof)
  }

  const r = ctx.raise.get(key)
  if (r !== undefined && s.kind !== 'wall') h = s.h + r + c.r1 * HEIGHTS.raiseJitter
  return h
}

/** Axis-aligned unit seam segments where adjacent squares differ in height or meet the outside mass. */
export function heightSeams(plan: Plan): { x0: number; z0: number; x1: number; z1: number }[] {
  const { n, sq } = plan
  const half = n / 2
  const seams: { x0: number; z0: number; x1: number; z1: number }[] = []
  const isOpening = (s: Sq): boolean => s.kind === 'door' || s.kind === 'entry'
  // Plain obstacle blocks in one cluster share one hex lattice, so no seams cut between them.
  const cut = (a: Sq, b: Sq): boolean => !(a.stair && b.stair) && !(isPlainBlock(a) && isPlainBlock(b)) && squaresDiffer(a, b)

  for (let y = 0; y <= n; y++) {
    const z = y - half
    for (let x = 0; x <= n; x++) {
      const wx = x - half
      if (x < n) {
        let emitH = false
        if (y === 0) {
          emitH = !isOpening(sq[x])
        } else if (y === n) {
          emitH = !isOpening(sq[(n - 1) * n + x])
        } else {
          const a = sq[(y - 1) * n + x]
          const b = sq[y * n + x]
          emitH = cut(a, b)
        }
        if (emitH) seams.push({ x0: wx, z0: z, x1: wx + 1, z1: z })
      }
      if (y < n) {
        let emitV = false
        if (x === 0) {
          emitV = !isOpening(sq[y * n])
        } else if (x === n) {
          emitV = !isOpening(sq[y * n + (n - 1)])
        } else {
          const a = sq[y * n + (x - 1)]
          const b = sq[y * n + x]
          emitV = cut(a, b)
        }
        if (emitV) seams.push({ x0: wx, z0: z, x1: wx, z1: z + 1 })
      }
    }
  }

  const causeways = new Set<string>()
  for (const q of sq) {
    if (q.kind !== 'void' && q.feature && PROFILES[q.feature]?.profile === 'causeway') {
      causeways.add(q.feature)
    }
  }
  for (const featureId of causeways) {
    const prof = PROFILES[featureId]
    if (prof?.profile !== 'causeway') continue
    const b = causewayBounds(plan, featureId)
    if (!b) continue
    const pw = prof.parapetWidth
    const ps = prof.postSize
    if (b.voidMinZ) seams.push({ x0: b.minX, z0: b.minZ + pw, x1: b.maxX, z1: b.minZ + pw })
    if (b.voidMaxZ) seams.push({ x0: b.minX, z0: b.maxZ - pw, x1: b.maxX, z1: b.maxZ - pw })
    if (b.voidMinX) seams.push({ x0: b.minX + pw, z0: b.minZ, x1: b.minX + pw, z1: b.maxZ })
    if (b.voidMaxX) seams.push({ x0: b.maxX - pw, z0: b.minZ, x1: b.maxX - pw, z1: b.maxZ })
    const addPost = (x0: number, z0: number, x1: number, z1: number) => {
      seams.push(
        { x0, z0, x1, z1: z0 },
        { x0, z0: z1, x1, z1 },
        { x0, z0, x1: x0, z1 },
        { x0: x1, z0, x1, z1 },
      )
    }
    if (b.voidMinZ || b.voidMinX) addPost(b.minX, b.minZ, b.minX + ps, b.minZ + ps)
    if (b.voidMinZ || b.voidMaxX) addPost(b.maxX - ps, b.minZ, b.maxX, b.minZ + ps)
    if (b.voidMaxZ || b.voidMinX) addPost(b.minX, b.maxZ - ps, b.minX + ps, b.maxZ)
    if (b.voidMaxZ || b.voidMaxX) addPost(b.maxX - ps, b.maxZ - ps, b.maxX, b.maxZ)
  }

  addStairTreadSeams(plan, seams)

  return seams
}

/** World positions inside (c0 + 0.02, c1 - 0.02) where a clamped-linear rise crosses (k + 0.5) * stairTread. */
function stairTreadCrossings(sample: (c: number) => number | null, c0: number, c1: number): number[] {
  const v0 = sample(c0)
  const v1 = sample(c1)
  if (v0 === null || v1 === null || Math.abs(v1 - v0) < 1e-9) return []

  const vm = sample((c0 + c1) * 0.5)
  if (vm === null) return []

  let refC = c0
  let refV = v0
  let slope = v1 - v0
  if (Math.abs(vm - (v0 + v1) * 0.5) >= 1e-9) {
    // One end of the square is clamped; measure the linear slope from the unclamped end.
    if (Math.abs(v1 - vm) > Math.abs(vm - v0)) {
      const vNear = sample(c1 - STAIR_EDGE_MARGIN)
      if (vNear === null || Math.abs(vNear - v0) < 1e-9) return []
      refC = c1
      refV = v1
      slope = (v1 - vNear) / STAIR_EDGE_MARGIN
    } else {
      const vNear = sample(c0 + STAIR_EDGE_MARGIN)
      if (vNear === null || Math.abs(vNear - v1) < 1e-9) return []
      slope = (vNear - v0) / STAIR_EDGE_MARGIN
    }
  }
  if (Math.abs(slope) < 1e-9) return []

  const step = HEIGHTS.stairTread
  const lo = Math.min(v0, v1)
  const hi = Math.max(v0, v1)
  const kMin = Math.floor(lo / step - 0.5)
  const kMax = Math.ceil(hi / step - 0.5)
  const crossings: number[] = []
  for (let k = kMin; k <= kMax; k++) {
    const target = (k + 0.5) * step
    if (target <= lo || target >= hi) continue
    const c = refC + (target - refV) / slope
    if (c - c0 > STAIR_EDGE_MARGIN && c1 - c > STAIR_EDGE_MARGIN) {
      crossings.push(c)
    }
  }
  return crossings
}

/** Axis-aligned tread boundary seams across each maximal run of stair squares. */
function addStairTreadSeams(plan: Plan, seams: { x0: number; z0: number; x1: number; z1: number }[]): void {
  const rise = plan.stairRise
  if (!rise) return
  const { n, sq } = plan
  const half = n / 2
  const climbZ = plan.entrySide === 'north' || plan.entrySide === 'south'

  for (let climb = 0; climb < n; climb++) {
    const c0 = climb - half
    const c1 = c0 + 1
    let across = 0
    while (across < n) {
      const idx = climbZ ? climb * n + across : across * n + climb
      if (!sq[idx].stair) {
        across++
        continue
      }
      const runStart = across
      while (across < n) {
        const cur = climbZ ? climb * n + across : across * n + climb
        if (!sq[cur].stair) break
        across++
      }
      const a0 = runStart - half
      const a1 = across - half
      const aMid = a0 + 0.5
      const sample = climbZ ? (c: number) => rise(aMid, c) : (c: number) => rise(c, aMid)
      for (const pos of stairTreadCrossings(sample, c0, c1)) {
        if (climbZ) seams.push({ x0: a0, z0: pos, x1: a1, z1: pos })
        else seams.push({ x0: pos, z0: a0, x1: pos, z1: a1 })
      }
    }
  }
}

/**
 * Centres of the single-square raised columns (tall-column, pillar, low-column squares with a pillar profile that sets
 * `hexAcross`), in world units from the room centre, so the lattice can make each one a single hex column.
 */
export function pillarColumns(plan: Plan): { x: number; z: number; across: number }[] {
  const half = plan.n / 2
  const out: { x: number; z: number; across: number }[] = []
  for (let y = 0; y < plan.n; y++) {
    for (let x = 0; x < plan.n; x++) {
      const s = plan.sq[y * plan.n + x]
      if (s.kind !== 'block' || s.wallish || !s.feature) continue
      const prof = PROFILES[s.feature]
      if (prof?.profile !== 'pillar' || prof.hexAcross === undefined) continue
      out.push({ x: x - half + 0.5, z: y - half + 0.5, across: prof.hexAcross })
    }
  }
  return out
}

/** Column width limit at a world point so large columns never hide height edges or features. */
export function sizeLimit(plan: Plan): (x: number, z: number) => number {
  const n = plan.n
  const half = n / 2
  const band = HEIGHTS.edgeBand
  return (x: number, z: number): number => {
    const sx = Math.floor(x + half)
    const sy = Math.floor(z + half)
    if (sx < 0 || sy < 0 || sx >= n || sy >= n) return HEIGHTS.noLimit

    const s = plan.sq[sy * n + sx]
    let lim = HEIGHTS.noLimit
    if (s.feature) {
      const prof = PROFILES[s.feature]
      if (prof?.limit !== undefined) lim = Math.min(lim, prof.limit)
    }
    if (s.kind === 'void' && nearestFloorFace(plan, x, z, sx, sy).dist < CHASM_WALL.width) {
      lim = Math.min(lim, CHASM_WALL.across)
    }
    // A raised section's top keeps the floor's small hex size instead of a few big flat plates.
    if (s.raised) lim = Math.min(lim, HEIGHTS.raisedLimit)
    if (s.kind === 'drop') {
      // Small pit floor columns keep each square centre flat (clearRadius) and the wall band continuous.
      lim = Math.min(lim, DROP_WALL.floorAcross)
      if (nearestDropRim(plan, x, z, sx, sy, s).dist < DROP_WALL.width) lim = Math.min(lim, DROP_WALL.across)
    }

    for (let dy = -1; dy <= 1; dy++) {
      const ny = sy + dy
      if (ny < 0 || ny >= n) continue
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const nx = sx + dx
        if (nx < 0 || nx >= n) continue
        const nb = plan.sq[ny * n + nx]
        if (!squaresDiffer(s, nb)) continue
        const rx = nx - half
        const rz = ny - half
        const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
        const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
        if (dist(cx, cz) < band) lim = Math.min(lim, HEIGHTS.edgeLimit)
      }
    }
    return lim
  }
}

/** Mixed column widths on wall squares (and wallish blocks) via a seeded coarse grid, or null elsewhere. */
export function wallAcross(plan: Plan, seed: number): (x: number, z: number) => number | null {
  const n = plan.n
  const half = n / 2
  const { cell, chance, wide, narrow } = map3dData.lattice.wallBundles
  const pickSalt = (seed ^ WALL_BUNDLE_SALT) | 0
  const valSalt = (seed ^ (WALL_BUNDLE_SALT + 1)) | 0
  return (x: number, z: number): number | null => {
    const sx = Math.floor(x + half)
    const sy = Math.floor(z + half)
    if (sx < 0 || sy < 0 || sx >= n || sy >= n) return null
    const s = plan.sq[sy * n + sx]
    if (s.kind !== 'wall' && !s.wallish) return null
    const gx = Math.floor(x / cell)
    const gz = Math.floor(z / cell)
    const [lo, hi] = hash2(gx, gz, pickSalt) < chance ? wide : narrow
    return lo + (hi - lo) * hash2(gx, gz, valSalt)
  }
}

function applyProfile(
  c: Cell,
  lx: number,
  lz: number,
  baseH: number,
  h: number,
  plan: Plan,
  prof: ProfileConfig,
): number {
  const d = dist(lx, lz)
  const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
  switch (prof.profile) {
    case 'disc':
      return d < prof.radius ? baseH + prof.height + c.r2 * prof.jitter : h
    case 'scatter':
      return c.r2 < prof.chance && d < prof.radius ? baseH + prof.height + c.r3 * prof.jitter : h
    case 'rubble':
      return baseH + c.r2 * prof.jitter
    case 'groove': {
      const across = alongX ? lz : lx
      const along = alongX ? c.x : c.z
      const wob = (noise2(along * prof.wobbleScale, 0, FISSURE_NOISE_SALT) * 2 - 1) * prof.wobbleAmp
      return Math.abs(across - wob) < prof.halfWidth ? baseH - prof.depth : h
    }
    case 'alcove': {
      const n = plan.n
      const cx = c.sx - (n - 1) / 2
      const cz = c.sy - (n - 1) / 2
      const openX = Math.abs(cx) > Math.abs(cz)
      const open = openX
        ? cx > 0
          ? lx < -prof.inner
          : lx > prof.inner
        : cz > 0
          ? lz < -prof.inner
          : lz > prof.inner
      return Math.max(Math.abs(lx), Math.abs(lz)) > prof.inner && !open
        ? baseH + prof.height + c.r3 * prof.jitter
        : h
    }
    case 'sides': {
      const side = alongX ? Math.abs(lx) : Math.abs(lz)
      return side > prof.edge ? baseH + prof.height + c.r2 * prof.jitter : h
    }
    default:
      return h
  }
}

interface CausewayBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  voidMinX: boolean
  voidMaxX: boolean
  voidMinZ: boolean
  voidMaxZ: boolean
}

/** World bounding box of non-void causeway squares and which bbox edges border void. */
function causewayBounds(plan: Plan, featureId: string): CausewayBounds | null {
  const { n, sq } = plan
  const half = n / 2
  let minCol = Infinity
  let maxCol = -Infinity
  let minRow = Infinity
  let maxRow = -Infinity
  for (let k = 0; k < sq.length; k++) {
    const q = sq[k]
    if (q.feature === featureId && q.kind !== 'void') {
      const col = k % n
      const row = (k / n) | 0
      if (col < minCol) minCol = col
      if (col > maxCol) maxCol = col
      if (row < minRow) minRow = row
      if (row > maxRow) maxRow = row
    }
  }
  if (minCol > maxCol) return null

  let voidMinX = false
  let voidMaxX = false
  let voidMinZ = false
  let voidMaxZ = false
  for (let row = minRow; row <= maxRow; row++) {
    if (minCol > 0 && sq[row * n + (minCol - 1)].kind === 'void') voidMinX = true
    if (maxCol + 1 < n && sq[row * n + (maxCol + 1)].kind === 'void') voidMaxX = true
  }
  for (let col = minCol; col <= maxCol; col++) {
    if (minRow > 0 && sq[(minRow - 1) * n + col].kind === 'void') voidMinZ = true
    if (maxRow + 1 < n && sq[(maxRow + 1) * n + col].kind === 'void') voidMaxZ = true
  }

  return {
    minX: minCol - half,
    maxX: maxCol + 1 - half,
    minZ: minRow - half,
    maxZ: maxRow + 1 - half,
    voidMinX,
    voidMaxX,
    voidMinZ,
    voidMaxZ,
  }
}

/** Column top height for a bridge square: full raised deck, void-side parapets, and corner posts. */
function causewayHeight(
  c: Cell,
  s: Sq,
  plan: Plan,
  prof: Extract<ProfileConfig, { profile: 'causeway' }>,
): number {
  const b = causewayBounds(plan, s.feature!)
  let extra = prof.raise
  if (b) {
    const ps = prof.postSize
    const pw = prof.parapetWidth
    const inPost =
      ((b.voidMinZ || b.voidMinX) && c.x - b.minX < ps && c.z - b.minZ < ps) ||
      ((b.voidMinZ || b.voidMaxX) && b.maxX - c.x < ps && c.z - b.minZ < ps) ||
      ((b.voidMaxZ || b.voidMinX) && c.x - b.minX < ps && b.maxZ - c.z < ps) ||
      ((b.voidMaxZ || b.voidMaxX) && b.maxX - c.x < ps && b.maxZ - c.z < ps)
    const inParapet =
      (b.voidMinZ && c.z - b.minZ < pw) ||
      (b.voidMaxZ && b.maxZ - c.z < pw) ||
      (b.voidMinX && c.x - b.minX < pw) ||
      (b.voidMaxX && b.maxX - c.x < pw)
    if (inPost) extra += prof.postHeight
    else if (inParapet) extra += prof.parapetHeight
  }
  return s.h + extra + c.r1 * HEIGHTS.floorJitter
}

/** Distance and floor height of the nearest matching neighbour square within `reach` squares. */
function nearestSquare(
  plan: Plan,
  x: number,
  z: number,
  sx: number,
  sy: number,
  reach: number,
  match: (nb: Sq, nx: number, ny: number) => boolean,
): { dist: number; h: number } {
  const n = plan.n
  const half = n / 2
  let best = Infinity
  let bestH = 0
  for (let dy = -reach; dy <= reach; dy++) {
    const ny = sy + dy
    if (ny < 0 || ny >= n) continue
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx === 0 && dy === 0) continue
      const nx = sx + dx
      if (nx < 0 || nx >= n) continue
      const nb = plan.sq[ny * n + nx]
      if (!match(nb, nx, ny)) continue
      const rx = nx - half
      const rz = ny - half
      const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
      const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
      const d = dist(cx, cz)
      if (d < best) {
        best = d
        bestH = nb.h
      }
    }
  }
  return { dist: best, h: bestH }
}

/** Distance and floor height of the nearest non-hole floor-like square within 2 squares. */
function nearestFloorFace(
  plan: Plan,
  x: number,
  z: number,
  sx: number,
  sy: number,
  holes?: Set<string>,
): { dist: number; h: number } {
  return nearestSquare(
    plan,
    x,
    z,
    sx,
    sy,
    2,
    (nb, nx, ny) => !holes?.has(`${nx},${ny}`) && isFloorLike(nb),
  )
}

interface RimBandConfig {
  width: number
  drops: number[][]
  gapChance: number
}

/** Stepped ledge height from a rim band config and distance to the rim floor, or null for a sheer drop. */
function ledgeFromRim(c: Cell, d: number, ref: number, cfg: RimBandConfig): number | null {
  if (d >= cfg.width || c.r2 < cfg.gapChance) return null
  const [lo, hi] = d < cfg.width / 2 || cfg.drops.length < 2 ? cfg.drops[0] : cfg.drops[1]
  const top = ref - (lo + (hi - lo) * c.r1)
  return Math.min(top, ref - cfg.drops[0][0])
}

/** Steep falling upper chasm wall inside a walkable void edge, dropping to voidDepth beyond width. */
function chasmWallHeight(c: Cell, plan: Plan, holes: Set<string>): number {
  const { width, topDrop, bottomDrop, curve, jitter } = CHASM_WALL
  const { dist: d, h: ref } = nearestFloorFace(plan, c.x, c.z, c.sx, c.sy, holes)
  if (d >= width) return HEIGHTS.voidDepth
  const drop = topDrop + (bottomDrop - topDrop) * (d / width) ** curve
  const h = ref - drop - c.r1 * jitter
  return Math.max(HEIGHTS.voidDepth, Math.min(ref - topDrop, h))
}

/** Broken stepped ledge height near a walkable edge of a void or pit hole, or null for a sheer drop. */
function rimLedge(c: Cell, plan: Plan, holes: Set<string>, cfg: RimBandConfig = RIM): number | null {
  const { dist: d, h: ref } = nearestFloorFace(plan, c.x, c.z, c.sx, c.sy, holes)
  return ledgeFromRim(c, d, ref, cfg)
}

/** Distance and floor height of the nearest non-hole walkable non-drop square above `s.h` within 1 square. */
function nearestDropRim(
  plan: Plan,
  x: number,
  z: number,
  sx: number,
  sy: number,
  s: Sq,
  holes?: Set<string>,
): { dist: number; h: number } {
  return nearestSquare(
    plan,
    x,
    z,
    sx,
    sy,
    1,
    (nb, nx, ny) => !holes?.has(`${nx},${ny}`) && isFloorLike(nb) && nb.kind !== 'drop' && nb.h > s.h,
  )
}

/** Steep falling wall band and broken hex rim inside a drop square, flattening to pit floor beyond width. */
function dropWallHeight(c: Cell, s: Sq, lx: number, lz: number, plan: Plan, holes: Set<string>): number {
  const { width, topDrop, curve, jitter, rimWidth, rimChance, rimDrop, clearRadius } = DROP_WALL
  // The square centre stays flat pit floor so a fallen token always lands on floor.
  if (dist(lx, lz) <= clearRadius) return s.h + (c.r1 - 0.5) * HEIGHTS.dropJitter
  const { dist: d, h: ref } = nearestDropRim(plan, c.x, c.z, c.sx, c.sy, s, holes)
  if (d >= width) return s.h + (c.r1 - 0.5) * HEIGHTS.dropJitter
  if (d < rimWidth && c.r2 < rimChance) {
    return ref - (rimDrop[0] + (rimDrop[1] - rimDrop[0]) * c.r3)
  }
  const drop = topDrop + (ref - s.h - topDrop) * (d / width) ** curve
  return Math.max(s.h, ref - drop - c.r1 * jitter)
}

/** Sink distance for a walkable non-drop column chipped along a lower drop pit edge. */
function dropLip(c: Cell, s: Sq, plan: Plan, holes: Set<string>): number {
  if (c.r1 >= DROP_RIM.lipChance) return 0
  const { dist: d } = nearestSquare(
    plan,
    c.x,
    c.z,
    c.sx,
    c.sy,
    1,
    (nb, nx, ny) => !holes.has(`${nx},${ny}`) && nb.kind === 'drop' && nb.h < s.h,
  )
  if (d >= DROP_RIM.lipWidth) return 0
  const [lo, hi] = DROP_RIM.lipDrop
  return lo + (hi - lo) * c.r3
}

/** Distance in squares from (x, z) to the nearest edge of a non-plain-block square (or outside grid) in a 5x5 window, or 2.5 if none. */
function clusterEdgeDist(plan: Plan, x: number, z: number, sx: number, sy: number): number {
  const n = plan.n
  const half = n / 2
  let best = Infinity
  for (let dy = -2; dy <= 2; dy++) {
    const ny = sy + dy
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue
      const nx = sx + dx
      if (nx >= 0 && ny >= 0 && nx < n && ny < n && isPlainBlock(plan.sq[ny * n + nx])) continue
      const rx = nx - half
      const rz = ny - half
      const cx = x < rx ? rx - x : x > rx + 1 ? x - (rx + 1) : 0
      const cz = z < rz ? rz - z : z > rz + 1 ? z - (rz + 1) : 0
      const d = dist(cx, cz)
      if (d < best) best = d
    }
  }
  return best === Infinity ? 2.5 : best
}

/** Stepped level height for a plain obstacle block column, grouped across seeded coarse cells. */
function blockClusterHeight(c: Cell, s: Sq, plan: Plan): number {
  const d = clusterEdgeDist(plan, c.x, c.z, c.sx, c.sy)
  const { ringWidth, groupSize, offset } = HEIGHTS.clusterGroup
  const steps = HEIGHTS.clusterSteps
  const gx = Math.floor(c.x / groupSize)
  const gz = Math.floor(c.z / groupSize)
  const g = hash2(gx, gz, CLUSTER_GROUP_SALT)
  const raw = Math.floor(d / ringWidth + g * offset)
  const k = raw < 0 ? 0 : raw >= steps.length ? steps.length - 1 : raw
  return s.h + (s.top - s.h) * steps[k]
}

/** Distance from a world point on square (sx, sy) to the nearest edge of a floor-like square within 2 squares. */
export function wallFaceDepth(plan: Plan, x: number, z: number, sx: number, sy: number): number {
  return nearestFloorFace(plan, x, z, sx, sy).dist
}

function wallHeight(c: Cell, s: Sq, lx: number, lz: number, plan: Plan): number {
  const n = plan.n
  const isWall = s.kind === 'wall'
  const base = isWall ? floorAround(plan, c.sx, c.sy) : s.h
  const d = wallFaceDepth(plan, c.x, c.z, c.sx, c.sy)
  const stepCount = WALLS.steps.length
  const pilasterShaft = isWall && inPilasterShaft(c, lx, lz, n)
  // A pilaster comes down over the stepped base, so it reads as an engaged column.
  if (d < stepCount * WALLS.stepWidth && !pilasterShaft) {
    const stepIdx = Math.min(stepCount - 1, Math.floor(d / WALLS.stepWidth))
    // Broken stepped base: some columns skip their step and rise with the wall body, the rest vary in height.
    if (c.r3 >= WALLS.stepSkipChance) {
      const h = base + WALLS.steps[stepIdx] + (c.r1 - 0.5) * WALLS.stepJitter
      return Math.max(h, base + WALLS.steps[0] * 0.5)
    }
  }

  let crownOffset = 0
  if (!pilasterShaft) {
    const { size, steps, jitter } = WALLS.crown
    const cx = Math.floor(c.x / size)
    const cz = Math.floor(c.z / size)
    const sqSalt = (WALL_CROWN_SALT ^ Math.imul(c.sx, 73856093) ^ Math.imul(c.sy, 19349663)) | 0
    const k = Math.min(steps.length - 1, Math.floor(hash2(cx, cz, sqSalt) * steps.length))
    crownOffset = steps[k] + (c.r2 - 0.5) * jitter
  }
  let h = base + s.top + crownOffset + (c.r1 - 0.5) * WALLS.bodyJitter * (pilasterShaft ? 0.3 : 1)
  if (isWall) {
    const doorNear =
      plan.doors.some((door) => Math.abs(door.x - c.sx) + Math.abs(door.y - c.sy) === 1) ||
      plan.entry.some(
        (q) =>
          Math.abs(q.x - c.sx) + Math.abs(q.y - c.sy) === 1 &&
          plan.sq[q.y * n + q.x].kind !== 'floor',
      )
    if (doorNear) h += HEIGHTS.doorSideRaise
  }

  const isPilasterSq = isWall && isPilasterSquare(c, n)
  if (pilasterShaft) h += WALLS.pilasterRaise

  if (!isPilasterSq && hash2(c.sx, c.sy, WALL_BREAK_SALT) < WALLS.brokenChance) {
    const t = hash2(c.sx, c.sy, WALL_BREAK_SALT + 1)
    const drop = WALLS.brokenDrop[0] + (WALLS.brokenDrop[1] - WALLS.brokenDrop[0]) * t
    h += -drop + (c.r2 - 0.5) * WALLS.brokenJitter
  }

  return Math.max(h, base + (isWall ? 2.0 : 1.0))
}

/** A non-corner grid-border wall square on the regular pilaster rhythm. */
function isPilasterSquare(c: Cell, n: number): boolean {
  const onNS = c.sy === 0 || c.sy === n - 1
  const onWE = c.sx === 0 || c.sx === n - 1
  if (onNS === onWE) return false
  const along = onNS ? c.sx : c.sy
  return along % WALLS.pilasterSpacing === Math.floor(WALLS.pilasterSpacing / 2)
}

/** Within the pilaster band of a pilaster square (measured along the wall from the square centre). */
function inPilasterShaft(c: Cell, lx: number, lz: number, n: number): boolean {
  if (!isPilasterSquare(c, n)) return false
  const onNS = c.sy === 0 || c.sy === n - 1
  return (onNS ? Math.abs(lx) : Math.abs(lz)) < WALLS.pilasterWidth / 2
}

function floorAround(plan: Plan, x: number, y: number): number {
  const n = plan.n
  let best = 0
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nx = x + dx
    const ny = y + dy
    if (nx <= 0 || ny <= 0 || nx >= n - 1 || ny >= n - 1) continue
    const s = plan.sq[ny * n + nx]
    best = Math.max(best, s.kind === 'void' ? 0 : s.h)
  }
  return best
}

/** Beyond the grid: a mass of tall columns, with a corridor leading out of each doorway. */
function outside(c: Cell, plan: Plan): number {
  const n = plan.n
  const half = n / 2
  const ax = Math.abs(c.x)
  const az = Math.abs(c.z)
  const out = Math.max(ax, az) - half
  const openings = [
    ...plan.doors.map((d) => ({ x: d.x, y: d.y, side: d.side, h: plan.sq[d.y * n + d.x].h })),
    ...plan.entry
      .filter((q) => q.x === 0 || q.y === 0 || q.x === n - 1 || q.y === n - 1)
      .map((q) => ({ x: q.x, y: q.y, side: plan.entrySide, h: plan.sq[q.y * n + q.x].h })),
  ]
  for (const o of openings) {
    const wx = o.x - half + 0.5
    const wz = o.y - half + 0.5
    const vertical = o.side === 'north' || o.side === 'south'
    const across = vertical ? Math.abs(c.x - wx) : Math.abs(c.z - wz)
    const distOut =
      o.side === 'north'
        ? -half - c.z
        : o.side === 'south'
          ? c.z - half
          : o.side === 'west'
            ? -half - c.x
            : c.x - half
    if (distOut > HEIGHTS.corridorStart && distOut < HEIGHTS.corridorLength && across < HEIGHTS.corridorHalfWidth) {
      return (
        o.h +
        (c.r1 - 0.5) * HEIGHTS.corridorJitter -
        Math.max(0, distOut - HEIGHTS.corridorDropStart) * HEIGHTS.corridorDropSlope
      )
    }
    if (
      distOut > HEIGHTS.corridorStart &&
      distOut < HEIGHTS.corridorLength + HEIGHTS.corridorWallLengthExtra &&
      across < HEIGHTS.corridorWallHalfWidth
    ) {
      return o.h + HEIGHTS.corridorWallHeight + c.r1 * HEIGHTS.corridorWallJitter
    }
  }
  const wave =
    (noise2(c.x * HEIGHTS.outsideWaveScale, c.z * HEIGHTS.outsideWaveScale, OUTSIDE_NOISE_SALT) * 2 - 1) *
    HEIGHTS.outsideWaveAmp
  return (
    HEIGHTS.outsideBase +
    Math.min(out, HEIGHTS.outsideMaxDist) * HEIGHTS.outsideSlope +
    wave +
    c.r1 * HEIGHTS.outsideJitter
  )
}

function hash2(a: number, b: number, salt: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function noise2(x: number, z: number, salt: number): number {
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = hash2(xi, zi, salt)
  const b = hash2(xi + 1, zi, salt)
  const c = hash2(xi, zi + 1, salt)
  const d = hash2(xi + 1, zi + 1, salt)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
