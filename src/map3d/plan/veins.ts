// Deterministic gold vein network and 2D distance field for basalt column tops.
// Pure TypeScript (no three, no trig); units: 1 = one 5 ft square.
import map3dData from '../../data/map-3d.json'
import type { Stone } from './build'
import type { Cell } from './lattice'
import { seeded } from './seeded'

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
}

/** One straight segment of a gold vein with its half-width in squares. */
export interface VeinSegment {
  x0: number
  z0: number
  x1: number
  z1: number
  w: number
}

/** Default gold vein configuration from src/data/map-3d.json. */
export const GOLD: GoldConfig = map3dData.gold as unknown as GoldConfig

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
export function veinNetwork(stone: Stone, cfg: GoldConfig = GOLD): VeinSegment[] {
  if (cfg.density <= 0) return []
  const { plan, cells } = stone
  const n = plan.n
  const halfN = n * 0.5
  const extent = halfN + cfg.margin
  const rnd = seeded((stone.seed ^ 0x5eed601d) | 0)

  const inRoom: Cell[] = []
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]
    if (c.sx >= 0 && c.sy >= 0 && c.sx < n && c.sy < n && plan.sq[c.sy * n + c.sx].kind !== 'void') {
      inRoom.push(c)
    }
  }
  if (inRoom.length === 0) return []

  const isValidPoint = (x: number, z: number): boolean => {
    if (Math.abs(x) > extent || Math.abs(z) > extent) return false
    const sx = Math.floor(x + halfN)
    const sy = Math.floor(z + halfN)
    if (sx >= 0 && sy >= 0 && sx < n && sy < n && plan.sq[sy * n + sx].kind === 'void') {
      return false
    }
    return true
  }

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
