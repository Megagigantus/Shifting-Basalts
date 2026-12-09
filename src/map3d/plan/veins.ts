// Deterministic gold vein network and 2D distance field for basalt column tops.
// Pure TypeScript (no three, no trig); units: 1 = one 5 ft square.
import map3dData from '../../data/map-3d.json'
import type { Stone } from './build'
import type { Cell } from './lattice'
import type { Plan, Sq } from './layout'
import { seeded } from './seeded'

/** Floor grout gold parameters loaded from `gold.floor` in src/data/map-3d.json. */
export interface GoldFloorConfig {
  runsPer100: number
  runLength: [number, number]
  branchChance: number
  branchLength: [number, number]
  maxCellEdges: number
  minRunLength: number
  minFloorShare: number
}

/** Tunable gold vein parameters loaded from src/data/map-3d.json. */
export interface GoldConfig {
  density: number
  length: [number, number]
  step: number
  jitterDeg: number
  seamShare: number
  branchChance: number
  branchLength: [number, number]
  branchAngleDeg: [number, number]
  width: number
  widthVariation: number
  branchWidth: number
  color: [number, number, number]
  restGlow: number
  flareGlow: number
  halo: number
  textureSize: number
  margin: number
  floor?: GoldFloorConfig
  /** Boss arenas: no vein may start on, cross or end on a wall square or outside the room, so none overshoots the floor edge into the walls. */
  keepToFloor?: boolean
}

/** One straight segment of a gold vein with its half-width in squares. */
export interface VeinSegment {
  x0: number
  z0: number
  x1: number
  z1: number
  w: number
}

/** One cell polygon side marked for grout gold (both sharing sides are emitted). */
export interface GroutEdge {
  cell: number
  edge: number
}

/** Default gold vein configuration from src/data/map-3d.json. */
export const GOLD: GoldConfig = map3dData.gold as unknown as GoldConfig

/** Multipliers that make boss arenas' gold denser and brighter (`gold.boss` in map-3d.json); ordinary rooms never use them. */
export interface GoldBossConfig {
  /** Vein networks per 100 squares, and floor grout runs per 100 walkable squares. */
  densityMult: number
  floorRunsMult: number
  /** Vein width, and the share of wall column sides that carry vertical veins. */
  widthMult: number
  sideChanceMult: number
  /** Resting glow of veins, and the glow of grout gold on the floor. */
  glowMult: number
  groutGlowMult: number
  /** Chance each step follows a paver seam (replaces gold.seamShare in a boss arena), so veins trace the paving instead of scribbling across it. */
  seamShare: number
}

/** The boss multipliers from src/data/map-3d.json, or null when the data has none. */
export const GOLD_BOSS: GoldBossConfig | null = (GOLD as unknown as { boss?: GoldBossConfig }).boss ?? null

/** The gold settings for a room: the ordinary ones, or in a boss arena those with the `gold.boss` multipliers applied. */
export function goldConfigFor(stone: Pick<Stone, 'boss'>): GoldConfig {
  const boost = GOLD_BOSS
  if (!stone.boss || !boost) return GOLD
  return {
    ...GOLD,
    density: GOLD.density * boost.densityMult,
    width: GOLD.width * boost.widthMult,
    branchWidth: GOLD.branchWidth * boost.widthMult,
    restGlow: GOLD.restGlow * boost.glowMult,
    seamShare: boost.seamShare,
    keepToFloor: true,
    ...(GOLD.floor ? { floor: { ...GOLD.floor, runsPer100: GOLD.floor.runsPer100 * boost.floorRunsMult } } : {}),
  }
}

const VERTEX_EPS = 1e-3
const VERTEX_EPS2 = VERTEX_EPS * VERTEX_EPS
const DEG_TO_HALF_RAD = Math.PI / 360
const TURN_ANGLES = [45, -45, 90, -90, 135, -135] as const
const MAX_MAIN_TRIES = 6

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Rotate a unit 2D direction by `deg` degrees without trig functions. */
function rotateDir(dx: number, dz: number, deg: number): [number, number] {
  while (deg > 90) {
    const nx = -dz
    dz = dx
    dx = nx
    deg -= 90
  }
  while (deg < -90) {
    const nx = dz
    dz = -dx
    dx = nx
    deg += 90
  }
  const u = deg * DEG_TO_HALF_RAD
  const u2 = u * u
  // Polynomial approximation of tan(u) = u + u^3/3 + 2u^5/15, accurate for |deg| <= 90.
  const t = u * (1 + u2 * (1 / 3 + u2 * (2 / 15)))
  const t2 = t * t
  const inv = 1 / (1 + t2)
  const c = (1 - t2) * inv
  const s = 2 * t * inv
  const rx = dx * c - dz * s
  const rz = dx * s + dz * c
  const len = Math.sqrt(rx * rx + rz * rz) || 1
  return [rx / len, rz / len]
}

/** Random unit direction via unit-disk rejection sampling (no trig). */
function randomDir(rnd: () => number): [number, number] {
  for (;;) {
    const dx = rnd() * 2 - 1
    const dz = rnd() * 2 - 1
    const d2 = dx * dx + dz * dz
    if (d2 > 1e-6 && d2 <= 1) {
      const inv = 1 / Math.sqrt(d2)
      return [dx * inv, dz * inv]
    }
  }
}

/** Point-in-polygon test using ray casting (works for any winding). */
function pointInPoly(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false
  const m = poly.length
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const [xi, zi] = poly[i]
    const [xj, zj] = poly[j]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Find the cell containing (x, z), checking hintCell and its neighbourhood first. */
function findCell(x: number, z: number, hint: Cell, cells: Cell[]): Cell {
  if (pointInPoly(x, z, hint.poly)) return hint
  for (let i = 0; i < hint.nb.length; i++) {
    const nb = cells[hint.nb[i]]
    if (nb && pointInPoly(x, z, nb.poly)) return nb
  }
  for (let i = 0; i < hint.nb.length; i++) {
    const nb = cells[hint.nb[i]]
    if (!nb) continue
    for (let j = 0; j < nb.nb.length; j++) {
      const nb2 = cells[nb.nb[j]]
      if (nb2 && pointInPoly(x, z, nb2.poly)) return nb2
    }
  }
  let best = hint
  let bestD2 = Infinity
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    const dx = c.x - x
    const dz = c.z - z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = c
    }
  }
  return best
}

/** Index of a polygon vertex within VERTEX_EPS of (x, z), or -1 if none. */
function nearVertexIndex(x: number, z: number, poly: [number, number][]): number {
  let bestIdx = -1
  let bestD2 = VERTEX_EPS2
  for (let i = 0; i < poly.length; i++) {
    const dx = poly[i][0] - x
    const dz = poly[i][1] - z
    const d2 = dx * dx + dz * dz
    if (d2 <= bestD2) {
      bestD2 = d2
      bestIdx = i
    }
  }
  return bestIdx
}

/** Raycast from (px, pz) in direction (hx, hz) to the nearest forward intersection on poly. */
function raycastPoly(
  px: number,
  pz: number,
  hx: number,
  hz: number,
  poly: [number, number][],
): { x: number; z: number; ax: number; az: number; bx: number; bz: number; t: number } | null {
  const m = poly.length
  let best: { x: number; z: number; ax: number; az: number; bx: number; bz: number; t: number } | null = null
  for (let i = 0; i < m; i++) {
    const [ax, az] = poly[i]
    const [bx, bz] = poly[(i + 1) % m]
    const ex = bx - ax
    const ez = bz - az
    const denom = hx * ez - hz * ex
    if (Math.abs(denom) < 1e-9) continue
    const apx = ax - px
    const apz = az - pz
    const t = (apx * ez - apz * ex) / denom
    const u = (apx * hz - apz * hx) / denom
    if (t >= -1e-4 && u >= -1e-4 && u <= 1 + 1e-4) {
      const tc = t < 0 ? 0 : t
      if (!best || tc < best.t) {
        best = { x: px + hx * tc, z: pz + hz * tc, ax, az, bx, bz, t: tc }
      }
    }
  }
  return best
}

/**
 * Generates a deterministic sparse network of branching gold vein segments
 * that alternate between following column grout seams and crossing column tops.
 */
export function veinNetwork(stone: Stone, cfg: GoldConfig = goldConfigFor(stone)): VeinSegment[] {
  if (cfg.density <= 0) return []
  const { plan, cells } = stone
  const n = plan.n
  const halfN = n * 0.5
  const extent = halfN + cfg.margin
  const rnd = seeded((stone.seed ^ 0x5eed601d) | 0)

  const keepToFloor = cfg.keepToFloor === true
  const isBlockedKind = (kind: Sq['kind']): boolean => kind === 'void' || kind === 'drop' || (keepToFloor && kind === 'wall')

  const isValidPoint = (x: number, z: number): boolean => {
    if (Math.abs(x) > extent || Math.abs(z) > extent) return false
    if (keepToFloor && (Math.abs(x) > halfN || Math.abs(z) > halfN)) return false
    const sx = Math.floor(x + halfN)
    const sy = Math.floor(z + halfN)
    if (sx >= 0 && sy >= 0 && sx < n && sy < n && isBlockedKind(plan.sq[sy * n + sx].kind)) {
      return false
    }
    return true
  }

  const inRoom: Cell[] = []
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    if (
      c.sx >= 0 &&
      c.sy >= 0 &&
      c.sx < n &&
      c.sy < n &&
      !isBlockedKind(plan.sq[c.sy * n + c.sx].kind) &&
      isValidPoint(c.x, c.z)
    ) {
      inRoom.push(c)
    }
  }
  if (inRoom.length === 0) return []

  const segments: VeinSegment[] = []
  const netCount = Math.max(1, Math.round((cfg.density * n * n) / 100))

  const growCrack = (
    startX: number,
    startZ: number,
    startCell: Cell,
    startHx: number,
    startHz: number,
    targetLen: number,
    baseWidth: number,
    taper: boolean,
    allowBranch: boolean,
  ): number => {
    let px = startX
    let pz = startZ
    let curCell = startCell
    let hx = startHx
    let hz = startHz
    let traveled = 0
    let seamStalls = 0
    const maxSteps = Math.max(4, Math.ceil(targetLen / Math.max(cfg.step * 0.25, 0.02)) + 8)

    const widthAt = (dist: number): number => {
      if (!taper) return baseWidth
      const f = targetLen > 0 ? Math.min(1, Math.max(0, dist / targetLen)) : 0
      return baseWidth * (1 - 0.4 * f)
    }

    /** Emit a segment from (px, pz) to (tx, tz), subdividing long edges to ~cfg.step. */
    const advanceTo = (tx: number, tz: number, subdivide: boolean): 'ok' | 'done' | 'blocked' => {
      const dx = tx - px
      const dz = tz - pz
      const totalD = Math.sqrt(dx * dx + dz * dz)
      if (totalD < 1e-5) return 'ok'

      const pieces = subdivide ? Math.max(1, Math.round(totalD / Math.max(cfg.step, 0.05))) : 1
      for (let p = 1; p <= pieces; p++) {
        let nx = px + (tx - px) * (1 / (pieces - p + 1))
        let nz = pz + (tz - pz) * (1 / (pieces - p + 1))
        const segDx = nx - px
        const segDz = nz - pz
        const segLen = Math.sqrt(segDx * segDx + segDz * segDz)
        if (segLen < 1e-5) continue

        let hitTarget = false
        if (traveled + segLen > targetLen && targetLen - traveled > 1e-4) {
          const clampF = (targetLen - traveled) / segLen
          nx = px + segDx * clampF
          nz = pz + segDz * clampF
          hitTarget = true
        }

        const mx = (px + nx) * 0.5
        const mz = (pz + nz) * 0.5
        if (!isValidPoint(nx, nz) || !isValidPoint(mx, mz)) {
          return 'blocked'
        }

        const actualLen = Math.sqrt((nx - px) * (nx - px) + (nz - pz) * (nz - pz))
        segments.push({
          x0: px,
          z0: pz,
          x1: nx,
          z1: nz,
          w: widthAt(traveled + actualLen * 0.5),
        })
        px = nx
        pz = nz
        traveled += actualLen
        if (hitTarget || traveled >= targetLen - 1e-4) {
          return 'done'
        }
      }
      return 'ok'
    }

    for (let step = 0; step < maxSteps && traveled < targetLen - 1e-4; step++) {
      const jitter = (rnd() * 2 - 1) * cfg.jitterDeg
      const [nhx, nhz] = rotateDir(hx, hz, jitter)
      hx = nhx
      hz = nhz

      let status: 'ok' | 'done' | 'blocked' = 'ok'
      let didSeam = false

      if (rnd() < cfg.seamShare) {
        const startStepX = px
        const startStepZ = pz
        const vi = nearVertexIndex(px, pz, curCell.poly)
        if (vi !== -1) {
          // At a polygon vertex: pick the most forward-aligned outgoing edge across curCell and neighbours.
          const best: { dot: number; tx: number; tz: number; cell: Cell | null } = {
            dot: 0.1,
            tx: 0,
            tz: 0,
            cell: null,
          }

          const considerCell = (c: Cell, vIdx: number): void => {
            const poly = c.poly
            const m = poly.length
            if (m < 3) return
            for (const dir of [1, -1]) {
              const [tx, tz] = poly[(vIdx + dir + m) % m]
              const ex = tx - px
              const ez = tz - pz
              const len = Math.sqrt(ex * ex + ez * ez)
              if (len < 1e-4) continue
              const dot = (ex * hx + ez * hz) / len
              if (dot > best.dot) {
                best.dot = dot
                best.tx = tx
                best.tz = tz
                best.cell = c
              }
            }
          }

          considerCell(curCell, vi)
          for (let ni = 0; ni < curCell.nb.length; ni++) {
            const nb = cells[curCell.nb[ni]]
            if (!nb) continue
            const nvi = nearVertexIndex(px, pz, nb.poly)
            if (nvi !== -1) considerCell(nb, nvi)
          }

          if (best.cell) {
            didSeam = true
            status = advanceTo(best.tx, best.tz, true)
            if (status !== 'blocked') {
              curCell = best.cell
            }
          }
        } else {
          // Inside a cell: raycast forward to the grout boundary, then follow that edge to its forward vertex.
          const hit = raycastPoly(px, pz, hx, hz, curCell.poly)
          if (hit) {
            didSeam = true
            if (hit.t > VERTEX_EPS) {
              status = advanceTo(hit.x, hit.z, false)
            }
            if (status === 'ok' && traveled < targetLen - 1e-4) {
              const adx = hit.ax - px
              const adz = hit.az - pz
              const aLen = Math.sqrt(adx * adx + adz * adz)
              const bdx = hit.bx - px
              const bdz = hit.bz - pz
              const bLen = Math.sqrt(bdx * bdx + bdz * bdz)
              const aDot = aLen > 1e-4 ? (adx * hx + adz * hz) / aLen : -2
              const bDot = bLen > 1e-4 ? (bdx * hx + bdz * hz) / bLen : -2
              if (aDot >= bDot && aLen > 1e-4) {
                status = advanceTo(hit.ax, hit.az, true)
              } else if (bLen > 1e-4) {
                status = advanceTo(hit.bx, hit.bz, true)
              }
            }
          }
        }

        if (didSeam && status === 'ok') {
          const moved = Math.sqrt((px - startStepX) * (px - startStepX) + (pz - startStepZ) * (pz - startStepZ))
          if (moved < 1e-3) {
            seamStalls++
            if (seamStalls >= 2) {
              didSeam = false
              seamStalls = 0
            }
          } else {
            seamStalls = 0
          }
        } else {
          seamStalls = 0
        }
      } else {
        seamStalls = 0
      }

      if (!didSeam) {
        const stepLen = Math.min(cfg.step * (0.85 + rnd() * 0.3), Math.max(targetLen - traveled, cfg.step * 0.25))
        const tx = px + hx * stepLen
        const tz = pz + hz * stepLen
        status = advanceTo(tx, tz, false)
        if (status !== 'blocked') {
          curCell = findCell(px, pz, curCell, cells)
        }
      }

      if (status === 'blocked') {
        let recovered = false
        for (let ti = 0; ti < TURN_ANGLES.length; ti++) {
          const [thx, thz] = rotateDir(hx, hz, TURN_ANGLES[ti])
          const tx = px + thx * cfg.step
          const tz = pz + thz * cfg.step
          const retryStatus = advanceTo(tx, tz, false)
          if (retryStatus !== 'blocked') {
            hx = thx
            hz = thz
            curCell = findCell(px, pz, curCell, cells)
            status = retryStatus
            recovered = true
            break
          }
        }
        if (!recovered) break
      }

      if (status === 'done') break

      if (allowBranch && traveled < targetLen - 1e-4 && rnd() < cfg.branchChance) {
        const side = rnd() < 0.5 ? 1 : -1
        const bAngle = side * lerp(cfg.branchAngleDeg[0], cfg.branchAngleDeg[1], rnd())
        const [bhx, bhz] = rotateDir(hx, hz, bAngle)
        const bLen = lerp(cfg.branchLength[0], cfg.branchLength[1], rnd())
        const bMark = segments.length
        const bTraveled = growCrack(px, pz, curCell, bhx, bhz, bLen, cfg.branchWidth, false, false)
        if (bTraveled < bLen * 0.5) {
          segments.length = bMark
        }
      }
    }

    return traveled
  }

  for (let ni = 0; ni < netCount; ni++) {
    for (let attempt = 0; attempt < MAX_MAIN_TRIES; attempt++) {
      const mark = segments.length
      const startCell = inRoom[Math.floor(rnd() * inRoom.length)]
      const [hx, hz] = randomDir(rnd)
      const len = lerp(cfg.length[0], cfg.length[1], rnd())
      const traveled = growCrack(startCell.x, startCell.z, startCell, hx, hz, len, cfg.width, true, true)
      if (traveled >= len * 0.6) break
      segments.length = mark
    }
  }

  return segments
}

/**
 * Rasterises a 2D unsigned-byte distance field for the vein segments over [-extent, +extent]^2.
 * Each texel stores the distance from its centre to the nearest segment centreline offset by
 * `cfg.width - seg.w` (clamped to [0, cfg.halo]), mapped linearly so 0 -> 0 and `cfg.halo` -> 255.
 */
export function veinDistanceField(
  segments: VeinSegment[],
  n: number,
  cfg: GoldConfig = GOLD,
): { data: Uint8Array; size: number; extent: number } {
  const size = cfg.textureSize
  const extent = n * 0.5 + cfg.margin
  const data = new Uint8Array(size * size)
  data.fill(255)

  if (segments.length === 0 || size <= 0) {
    return { data, size, extent }
  }

  const halo = cfg.halo
  const invHalo = halo > 0 ? 255 / halo : 0
  const span = extent * 2
  const texel = span / size
  const invTexel = size / span

  for (let si = 0; si < segments.length; si++) {
    const seg = segments[si]
    const widthOffset = cfg.width - seg.w
    const pad = halo + Math.max(0, -widthOffset)
    const minX = Math.min(seg.x0, seg.x1) - pad
    const maxX = Math.max(seg.x0, seg.x1) + pad
    const minZ = Math.min(seg.z0, seg.z1) - pad
    const maxZ = Math.max(seg.z0, seg.z1) + pad

    const ix0 = Math.max(0, Math.floor((minX + extent) * invTexel))
    const ix1 = Math.min(size - 1, Math.ceil((maxX + extent) * invTexel))
    const iz0 = Math.max(0, Math.floor((minZ + extent) * invTexel))
    const iz1 = Math.min(size - 1, Math.ceil((maxZ + extent) * invTexel))
    if (ix0 > ix1 || iz0 > iz1) continue

    const dx = seg.x1 - seg.x0
    const dz = seg.z1 - seg.z0
    const len2 = dx * dx + dz * dz

    for (let iz = iz0; iz <= iz1; iz++) {
      const wz = -extent + (iz + 0.5) * texel
      const pz = wz - seg.z0
      const row = iz * size
      for (let ix = ix0; ix <= ix1; ix++) {
        const wx = -extent + (ix + 0.5) * texel
        const px = wx - seg.x0
        let t = len2 > 1e-12 ? (px * dx + pz * dz) / len2 : 0
        if (t < 0) t = 0
        else if (t > 1) t = 1
        const cx = px - t * dx
        const cz = pz - t * dz
        const d = Math.sqrt(cx * cx + cz * cz) + widthOffset
        if (d < halo) {
          const val = d <= 0 ? 0 : Math.min(255, Math.round(d * invHalo))
          const idx = row + ix
          if (val < data[idx]) data[idx] = val
        }
      }
    }
  }

  return { data, size, extent }
}

const GROUT_SALT = 0x601df100
const VERTEX_GRID_STRIDE = 0x1000000
const VERTEX_GRID_OFFSET = 0x800000

function isWalkableFloorSquare(s: Sq | undefined): boolean {
  if (!s) return false
  if (s.kind !== 'floor' && s.kind !== 'door' && s.kind !== 'entry') return false
  return !s.feature && !s.stair
}

function isWalkableFloorCell(c: Cell, plan: Plan): boolean {
  const n = plan.n
  if (c.sx < 0 || c.sy < 0 || c.sx >= n || c.sy >= n) return false
  return isWalkableFloorSquare(plan.sq[c.sy * n + c.sx])
}

function dist2(ax: number, az: number, bx: number, bz: number): number {
  const dx = ax - bx
  const dz = az - bz
  return dx * dx + dz * dz
}

/**
 * Generates a deterministic branching network of shared polygon edges on walkable floor
 * cells for grout-line gold rendering. Emits both sharing sides for every walked edge.
 */
export function groutGold(stone: Stone, cfg: GoldConfig = goldConfigFor(stone)): GroutEdge[] {
  const floorCfg = cfg.floor
  if (!floorCfg || floorCfg.runsPer100 <= 0) return []

  const { plan, cells } = stone
  let walkableSquares = 0
  for (let i = 0; i < plan.sq.length; i++) {
    if (isWalkableFloorSquare(plan.sq[i])) walkableSquares++
  }

  interface GraphVertex {
    x: number
    z: number
    edges: number[]
  }

  interface GraphEdge {
    u: number
    v: number
    ux: number
    uz: number
    len: number
    sides: [GroutEdge, GroutEdge]
    used: boolean
  }

  const verts: GraphVertex[] = []
  const vertexBuckets = new Map<number, number[]>()
  const gridKey = (gx: number, gz: number): number => gx * VERTEX_GRID_STRIDE + (gz + VERTEX_GRID_OFFSET)

  const getVertex = (x: number, z: number): number => {
    const gx = Math.floor(x / VERTEX_EPS)
    const gz = Math.floor(z / VERTEX_EPS)
    let bestVi = -1
    let bestD2 = VERTEX_EPS2
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = vertexBuckets.get(gridKey(gx + dx, gz + dz))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          const vi = bucket[i]
          const v = verts[vi]
          const d2 = dist2(v.x, v.z, x, z)
          if (d2 < bestD2) {
            bestD2 = d2
            bestVi = vi
          }
        }
      }
    }
    if (bestVi !== -1) return bestVi
    const vi = verts.length
    verts.push({ x, z, edges: [] })
    const key = gridKey(gx, gz)
    let bucket = vertexBuckets.get(key)
    if (!bucket) {
      bucket = []
      vertexBuckets.set(key, bucket)
    }
    bucket.push(vi)
    return vi
  }

  const sideMap = new Map<string, { cell: number; edge: number; va: number; vb: number }[]>()
  for (let ci = 0; ci < cells.length; ci++) {
    const c = cells[ci]
    if (!isWalkableFloorCell(c, plan)) continue
    const poly = c.poly
    const m = poly.length
    if (m < 3) continue
    for (let k = 0; k < m; k++) {
      const [ax, az] = poly[k]
      const [bx, bz] = poly[(k + 1) % m]
      const va = getVertex(ax, az)
      const vb = getVertex(bx, bz)
      if (va === vb) continue
      const lo = va < vb ? va : vb
      const hi = va < vb ? vb : va
      const key = `${lo}:${hi}`
      let list = sideMap.get(key)
      if (!list) {
        list = []
        sideMap.set(key, list)
      }
      list.push({ cell: ci, edge: k, va: lo, vb: hi })
    }
  }

  const graphEdges: GraphEdge[] = []
  for (const sides of sideMap.values()) {
    if (sides.length !== 2) continue
    const [s0, s1] = sides
    if (s0.cell === s1.cell) continue
    const c0 = cells[s0.cell]
    const c1 = cells[s1.cell]
    const a0 = c0.poly[s0.edge]
    const a1 = c0.poly[(s0.edge + 1) % c0.poly.length]
    const b0 = c1.poly[s1.edge]
    const b1 = c1.poly[(s1.edge + 1) % c1.poly.length]
    const directMatch = dist2(a0[0], a0[1], b0[0], b0[1]) < VERTEX_EPS2 && dist2(a1[0], a1[1], b1[0], b1[1]) < VERTEX_EPS2
    const reverseMatch = dist2(a0[0], a0[1], b1[0], b1[1]) < VERTEX_EPS2 && dist2(a1[0], a1[1], b0[0], b0[1]) < VERTEX_EPS2
    if (!directMatch && !reverseMatch) continue

    const u = s0.va
    const v = s0.vb
    const dx = verts[v].x - verts[u].x
    const dz = verts[v].z - verts[u].z
    const len = Math.sqrt(dx * dx + dz * dz)
    if (len < 1e-6) continue

    const ei = graphEdges.length
    graphEdges.push({
      u,
      v,
      ux: dx / len,
      uz: dz / len,
      len,
      sides: [
        { cell: s0.cell, edge: s0.edge },
        { cell: s1.cell, edge: s1.edge },
      ],
      used: false,
    })
    verts[u].edges.push(ei)
    verts[v].edges.push(ei)
  }

  if (graphEdges.length === 0) return []

  const graphVerts: number[] = []
  for (let vi = 0; vi < verts.length; vi++) {
    if (verts[vi].edges.length > 0) graphVerts.push(vi)
  }

  const rnd = seeded((stone.seed ^ GROUT_SALT) | 0)
  const runCount = Math.max(1, Math.round((floorCfg.runsPer100 * walkableSquares) / 100))
  const cellEdgeCounts = new Int32Array(cells.length)
  const visitedVerts = new Set<number>()

  const canTakeEdge = (ei: number, fromV: number): boolean => {
    const e = graphEdges[ei]
    if (e.used) return false
    const nextV = e.u === fromV ? e.v : e.u
    if (visitedVerts.has(nextV)) return false
    return (
      cellEdgeCounts[e.sides[0].cell] < floorCfg.maxCellEdges &&
      cellEdgeCounts[e.sides[1].cell] < floorCfg.maxCellEdges
    )
  }

  const pickNextEdge = (
    vi: number,
    hx: number,
    hz: number,
  ): { ei: number; nextV: number; ux: number; uz: number } | null => {
    const incident = verts[vi].edges
    const candidates: { ei: number; nextV: number; ux: number; uz: number; dot: number }[] = []
    for (let i = 0; i < incident.length; i++) {
      const ei = incident[i]
      if (!canTakeEdge(ei, vi)) continue
      const e = graphEdges[ei]
      const forward = e.u === vi
      const nextV = forward ? e.v : e.u
      const ux = forward ? e.ux : -e.ux
      const uz = forward ? e.uz : -e.uz
      candidates.push({ ei, nextV, ux, uz, dot: ux * hx + uz * hz })
    }
    if (candidates.length === 0) return null
    if (candidates.length === 1) return candidates[0]
    candidates.sort((a, b) => b.dot - a.dot || a.ei - b.ei)
    return rnd() < 0.7 ? candidates[0] : candidates[1]
  }

  const walkChain = (
    startV: number,
    startHx: number,
    startHz: number,
    targetLen: number,
    allowBranch: boolean,
    runEdges: GraphEdge[],
  ): void => {
    let curV = startV
    let hx = startHx
    let hz = startHz
    let traveled = 0

    while (traveled < targetLen - 1e-4) {
      const picked = pickNextEdge(curV, hx, hz)
      if (!picked) break

      const edge = graphEdges[picked.ei]
      edge.used = true
      cellEdgeCounts[edge.sides[0].cell]++
      cellEdgeCounts[edge.sides[1].cell]++
      visitedVerts.add(picked.nextV)
      runEdges.push(edge)
      traveled += edge.len

      if (allowBranch && traveled < targetLen - 1e-4 && rnd() < floorCfg.branchChance) {
        const branchLen = lerp(floorCfg.branchLength[0], floorCfg.branchLength[1], rnd())
        // Claiming `edge.used = true` above forces the branch onto a different unused edge at `curV`.
        walkChain(curV, hx, hz, branchLen, false, runEdges)
      }

      curV = picked.nextV
      hx = picked.ux
      hz = picked.uz
    }
  }

  const runs: GraphEdge[][] = []
  for (let ri = 0; ri < runCount; ri++) {
    const availableVerts = graphVerts.filter(
      (vi) => !visitedVerts.has(vi) && verts[vi].edges.some((ei) => canTakeEdge(ei, vi)),
    )
    if (availableVerts.length === 0) break
    const startV = availableVerts[Math.floor(rnd() * availableVerts.length)]
    visitedVerts.add(startV)
    const [hx, hz] = randomDir(rnd)
    const targetLen = lerp(floorCfg.runLength[0], floorCfg.runLength[1], rnd())
    const runEdges: GraphEdge[] = []
    walkChain(startV, hx, hz, targetLen, true, runEdges)
    runs.push(runEdges)
  }

  const out: GroutEdge[] = []
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i]
    let runLen = 0
    for (let j = 0; j < run.length; j++) runLen += run[j].len
    if (runLen < floorCfg.minRunLength) continue
    for (let j = 0; j < run.length; j++) {
      const [s0, s1] = run[j].sides
      out.push(s0, s1)
    }
  }
  return out
}

/**
 * Computes the share of a room's total gold length lying on walkable floor squares
 * (counting each shared grout edge once, plus top crack segments whose midpoint is walkable).
 */
export function floorGoldShare(stone: Stone, segments: VeinSegment[], grout: GroutEdge[]): number {
  const { plan, cells } = stone
  const n = plan.n
  const halfN = n * 0.5

  let groutSideSum = 0
  for (let i = 0; i < grout.length; i++) {
    const g = grout[i]
    const c = cells[g.cell]
    if (!c || g.edge < 0 || g.edge >= c.poly.length) continue
    const [ax, az] = c.poly[g.edge]
    const [bx, bz] = c.poly[(g.edge + 1) % c.poly.length]
    groutSideSum += Math.sqrt(dist2(ax, az, bx, bz))
  }
  const groutLen = groutSideSum * 0.5

  let floorSegLen = 0
  let totalSegLen = 0
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    const len = Math.sqrt(dist2(s.x0, s.z0, s.x1, s.z1))
    totalSegLen += len
    const mx = (s.x0 + s.x1) * 0.5
    const mz = (s.z0 + s.z1) * 0.5
    const sx = Math.floor(mx + halfN)
    const sy = Math.floor(mz + halfN)
    if (sx >= 0 && sy >= 0 && sx < n && sy < n && isWalkableFloorSquare(plan.sq[sy * n + sx])) {
      floorSegLen += len
    }
  }

  const total = groutLen + totalSegLen
  if (total <= 0) return 0
  return (groutLen + floorSegLen) / total
}
