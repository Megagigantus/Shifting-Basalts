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
  | { profile: 'pillar'; radius: number; topJitter: number; baseJitter: number; limit?: number }
  | { profile: 'disc-over-void'; radius: number; height: number; jitter: number; limit?: number }
  | { profile: 'causeway'; halfWidth: number; raise: number; limit?: number }

const HEIGHTS = map3dData.heights
const WALLS = map3dData.walls
const RIM = map3dData.void.rim
const PROFILES = map3dData.profiles as unknown as Record<string, ProfileConfig>

const FISSURE_NOISE_SALT = 0x2c1b3c6d
const OUTSIDE_NOISE_SALT = 0x517cc1b7
const WALL_BREAK_SALT = 0x7f4a7c15

const dist = (dx: number, dz: number): number => Math.sqrt(dx * dx + dz * dz)

const isFloorLike = (s: Sq): boolean =>
  s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop'

const effHeight = (s: Sq): number => (s.kind === 'wall' || s.kind === 'block' ? s.top : s.h)

const isVoidOrDrop = (s: Sq): boolean => s.kind === 'void' || s.kind === 'drop'

const squaresDiffer = (a: Sq, b: Sq): boolean =>
  isVoidOrDrop(a) !== isVoidOrDrop(b) || Math.abs(effHeight(a) - effHeight(b)) > HEIGHTS.edgeTolerance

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
      const edge = Math.max(Math.abs(lx), Math.abs(lz))
      const round = 1 - Math.max(0, edge - HEIGHTS.blockEdgeStart) * HEIGHTS.blockEdgeSlope
      const steps = HEIGHTS.clusterSteps
      const step = steps[Math.min(steps.length - 1, Math.floor(c.r2 * steps.length))]
      h = s.h + (s.top - s.h) * step * (HEIGHTS.clusterBase + HEIGHTS.clusterRoundScale * round)
      break
    }
    case 'void':
      h = (RIM.voidLedges ? rimLedge(c, plan, ctx.holes) : null) ?? HEIGHTS.voidDepth
      break
    case 'drop':
      h = s.h + j(HEIGHTS.dropJitter)
      break
    default:
      h = s.h + c.r1 * HEIGHTS.floorJitter
  }

  // Stairs: fine treads that follow the cell's position, not the square.
  if (s.stair && plan.stairRise) {
    const d = plan.stairRise(c.x, c.z)
    if (d !== null) {
      h = Math.round(d / HEIGHTS.stairTread) * HEIGHTS.stairTread + c.r1 * HEIGHTS.stairJitter
    }
  }

  if (prof?.profile === 'causeway' && s.kind !== 'void') {
    const mid = causewayMidZ(plan, s.feature!)
    h = Math.abs(c.z - mid) < prof.halfWidth ? s.h + prof.raise : HEIGHTS.voidDepth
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
          emitH = !(a.stair && b.stair) && squaresDiffer(a, b)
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
          emitV = !(a.stair && b.stair) && squaresDiffer(a, b)
        }
        if (emitV) seams.push({ x0: wx, z0: z, x1: wx, z1: z + 1 })
      }
    }
  }
  return seams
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

function causewayMidZ(plan: Plan, featureId: string): number {
  let minRow = Infinity
  let maxRow = -Infinity
  for (let k = 0; k < plan.sq.length; k++) {
    const q = plan.sq[k]
    if (q.feature === featureId && q.kind !== 'void') {
      const row = Math.floor(k / plan.n)
      if (row < minRow) minRow = row
      if (row > maxRow) maxRow = row
    }
  }
  return minRow <= maxRow ? (minRow + maxRow + 1) / 2 - plan.n / 2 : 0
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
  const n = plan.n
  const half = n / 2
  let best = Infinity
  let bestH = 0
  for (let dy = -2; dy <= 2; dy++) {
    const ny = sy + dy
    if (ny < 0 || ny >= n) continue
    for (let dx = -2; dx <= 2; dx++) {
      if (dx === 0 && dy === 0) continue
      const nx = sx + dx
      if (nx < 0 || nx >= n) continue
      if (holes?.has(`${nx},${ny}`)) continue
      const nb = plan.sq[ny * n + nx]
      if (!isFloorLike(nb)) continue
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

/** Broken stepped ledge height near a walkable edge of a void or pit hole, or null for a sheer drop. */
function rimLedge(c: Cell, plan: Plan, holes: Set<string>): number | null {
  const { dist: d, h: ref } = nearestFloorFace(plan, c.x, c.z, c.sx, c.sy, holes)
  if (d >= RIM.width || c.r2 < RIM.gapChance) return null
  const [lo, hi] = d < RIM.width / 2 || RIM.drops.length < 2 ? RIM.drops[0] : RIM.drops[1]
  const top = ref - (lo + (hi - lo) * c.r1)
  return Math.min(top, ref - RIM.drops[0][0])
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
    const h = base + WALLS.steps[stepIdx] + (c.r1 - 0.5) * 0.06
    return Math.max(h, base + WALLS.steps[0] - 0.05)
  }

  let h = base + s.top + (c.r1 - 0.5) * WALLS.bodyJitter * (pilasterShaft ? 0.3 : 1)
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
