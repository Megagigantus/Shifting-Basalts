// Deterministic Voronoi lattice of mixed-size basalt column tops.
// Pure TypeScript using d3-delaunay and seeded PRNG; units: 1 = one 5 ft square.
import { Delaunay } from 'd3-delaunay'
import map3dData from '../../data/map-3d.json'
import { seeded } from './seeded'

export interface Cell {
  i: number
  x: number
  z: number
  poly: [number, number][]
  nb: number[]
  /** Square the column stands in, or -1 outside the grid. */
  sx: number
  sy: number
  /** Flat-to-flat column width in squares: sqrt((2 * area) / sqrt(3)). */
  across: number
  r1: number
  r2: number
  r3: number
}

const LATTICE = map3dData.lattice
const SQRT3 = Math.sqrt(3)
const DEGENERATE_AREA = 1e-9

/**
 * Generates a seeded Voronoi column lattice spanning [-n/2 - margin, n/2 + margin]^2.
 * Column sizes come from a skewed value-noise field clamped by `opts.limit`,
 * sampled via variable-radius Bridson Poisson-disk placement and Lloyd-relaxed.
 */
export function makeCells(n: number, seed: number, opts?: { limit?: (x: number, z: number) => number }): Cell[] {
  const rnd = seeded(seed ^ 0x9e3779b9)
  const noiseSalt = (seed ^ 0x85ebca6b) | 0
  const halfN = n * 0.5
  const bound = halfN + LATTICE.margin

  const targetRadius = (x: number, z: number): number => {
    const raw = smooth(x * LATTICE.noiseScale, z * LATTICE.noiseScale, noiseSalt)
    const [nMin, nMax] = LATTICE.noiseRange
    const t = clamp01((raw - nMin) / (nMax - nMin))
    const skewed = t * (1 - LATTICE.skew + LATTICE.skew * t)
    const base = LATTICE.minAcross + (LATTICE.maxAcross - LATTICE.minAcross) * skewed
    const lim = opts?.limit ? opts.limit(x, z) : LATTICE.maxAcross
    const clamped = Math.max(LATTICE.minAcross * 0.5, Math.min(base, lim))
    const out = Math.max(Math.abs(x), Math.abs(z)) - halfN
    const outsideScale =
      out > LATTICE.outsideStart
        ? Math.min(LATTICE.outsideMaxScale, 1 + (out - LATTICE.outsideStart) * LATTICE.outsideGrowRate)
        : 1
    return clamped * outsideScale * LATTICE.spacingFactor
  }

  let xy = samplePoissonDisk(bound, targetRadius, rnd)
  const bounds: [number, number, number, number] = [-bound, -bound, bound, bound]

  for (let it = 0; it < LATTICE.relaxIterations; it++) {
    const v = Delaunay.from(xy).voronoi(bounds)
    xy = xy.map((p, i) => {
      const poly = v.cellPolygon(i)
      if (!poly || poly.length < 3) return p
      const { x, z } = polygonStats(poly)
      return [x, z]
    })
  }

  const del = Delaunay.from(xy)
  const vor = del.voronoi(bounds)
  const cells: Cell[] = []
  const pointToCell = new Int32Array(xy.length).fill(-1)
  const cellPointIdx: number[] = []

  for (let i = 0; i < xy.length; i++) {
    const poly = vor.cellPolygon(i)
    if (!poly || poly.length < 4) continue
    poly.pop() // remove closing vertex from ring
    const { x, z, across } = polygonStats(poly)
    const sxRaw = Math.floor(x + halfN)
    const syRaw = Math.floor(z + halfN)
    const inGrid = sxRaw >= 0 && syRaw >= 0 && sxRaw < n && syRaw < n
    const cellIdx = cells.length
    pointToCell[i] = cellIdx
    cellPointIdx.push(i)
    cells.push({
      i: cellIdx,
      x,
      z,
      poly,
      nb: [],
      sx: inGrid ? sxRaw : -1,
      sy: inGrid ? syRaw : -1,
      across,
      r1: rnd(),
      r2: rnd(),
      r3: rnd(),
    })
  }

  for (let ci = 0; ci < cells.length; ci++) {
    const nb: number[] = []
    for (const pj of del.neighbors(cellPointIdx[ci])) {
      const cj = pointToCell[pj]
      if (cj !== -1 && cj !== ci && !nb.includes(cj)) {
        nb.push(cj)
      }
    }
    cells[ci].nb = nb
  }

  return cells
}

/** Grid-accelerated variable-radius Bridson Poisson-disk sampler over [-bound, bound]^2. */
function samplePoissonDisk(
  bound: number,
  targetRadius: (x: number, z: number) => number,
  rnd: () => number,
): [number, number][] {
  const spanSize = bound * 2
  const cellSize = LATTICE.maxAcross * LATTICE.spacingFactor * 0.5
  const gridW = Math.ceil(spanSize / cellSize)
  const gridHead = new Int32Array(gridW * gridW).fill(-1)
  const nextPt: number[] = []
  const pts: [number, number][] = []
  const radii: number[] = []
  const active: number[] = []
  let maxR = 0

  const cellCoord = (v: number): number => Math.min(gridW - 1, Math.max(0, Math.floor((v + bound) / cellSize)))

  const fits = (x: number, z: number, r: number): boolean => {
    if (x < -bound || x > bound || z < -bound || z > bound) return false
    const reach = Math.ceil((0.5 * (r + maxR)) / cellSize)
    const cx = cellCoord(x)
    const cz = cellCoord(z)
    const x0 = Math.max(0, cx - reach)
    const x1 = Math.min(gridW - 1, cx + reach)
    const z0 = Math.max(0, cz - reach)
    const z1 = Math.min(gridW - 1, cz + reach)
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * gridW
      for (let gx = x0; gx <= x1; gx++) {
        let idx = gridHead[row + gx]
        while (idx !== -1) {
          const dx = x - pts[idx][0]
          const dz = z - pts[idx][1]
          const minD = 0.5 * (r + radii[idx])
          if (dx * dx + dz * dz < minD * minD) return false
          idx = nextPt[idx]
        }
      }
    }
    return true
  }

  const addPoint = (x: number, z: number, r: number): void => {
    const idx = pts.length
    pts.push([x, z])
    radii.push(r)
    if (r > maxR) maxR = r
    const g = cellCoord(z) * gridW + cellCoord(x)
    nextPt.push(gridHead[g])
    gridHead[g] = idx
    active.push(idx)
  }

  // Rejection sampling in unit disk avoids trig calls.
  const randomDir = (): [number, number] => {
    for (;;) {
      const dx = rnd() * 2 - 1
      const dz = rnd() * 2 - 1
      const d2 = dx * dx + dz * dz
      if (d2 > 0 && d2 <= 1) {
        const inv = 1 / Math.sqrt(d2)
        return [dx * inv, dz * inv]
      }
    }
  }

  const drainActive = (): void => {
    while (active.length > 0) {
      const ai = Math.floor(rnd() * active.length)
      const pi = active[ai]
      const [px, pz] = pts[pi]
      const rp = radii[pi]
      let placed = false
      for (let k = 0; k < LATTICE.samplerAttempts; k++) {
        const [ux, uz] = randomDir()
        const f = 1 + rnd()
        const probeR = targetRadius(px + ux * rp * f, pz + uz * rp * f)
        const dist = 0.5 * (rp + probeR) * f
        const cx = px + ux * dist
        const cz = pz + uz * dist
        if (cx < -bound || cx > bound || cz < -bound || cz > bound) continue
        const rc = targetRadius(cx, cz)
        if (fits(cx, cz, rc)) {
          addPoint(cx, cz, rc)
          placed = true
          break
        }
      }
      if (!placed) {
        active[ai] = active[active.length - 1]
        active.pop()
      }
    }
  }

  const sx0 = (rnd() - 0.5) * cellSize
  const sz0 = (rnd() - 0.5) * cellSize
  addPoint(sx0, sz0, targetRadius(sx0, sz0))
  drainActive()

  // Fixed-order grid sweep fills any pocket isolated by strict limit boundaries.
  for (let gz = 0; gz < gridW; gz++) {
    for (let gx = 0; gx < gridW; gx++) {
      const cx = -bound + (gx + 0.5) * cellSize
      const cz = -bound + (gz + 0.5) * cellSize
      if (cx > bound || cz > bound) continue
      const rc = targetRadius(cx, cz)
      if (fits(cx, cz, rc)) {
        addPoint(cx, cz, rc)
        drainActive()
      }
    }
  }

  return pts
}

/** Shoelace centroid and flat-to-flat hex width of a polygon. */
function polygonStats(poly: [number, number][]): { x: number; z: number; across: number } {
  let a = 0
  let cx = 0
  let cz = 0
  const m = poly.length
  for (let i = 0; i < m; i++) {
    const [x0, z0] = poly[i]
    const [x1, z1] = poly[(i + 1) % m]
    const f = x0 * z1 - x1 * z0
    a += f
    cx += (x0 + x1) * f
    cz += (z0 + z1) * f
  }
  if (Math.abs(a) < DEGENERATE_AREA) return { x: poly[0][0], z: poly[0][1], across: 0 }
  const area = Math.abs(a) * 0.5
  return {
    x: cx / (3 * a),
    z: cz / (3 * a),
    across: Math.sqrt((2 * area) / SQRT3),
  }
}

/** Smooth value noise driven by an integer-hashed lattice. */
function smooth(x: number, z: number, salt: number): number {
  const hash2 = (a: number, b: number): number => {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(salt | 0, 1442695041)) | 0
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const xi = Math.floor(x)
  const zi = Math.floor(z)
  const xf = x - xi
  const zf = z - zi
  const u = xf * xf * (3 - 2 * xf)
  const v = zf * zf * (3 - 2 * zf)
  const a = hash2(xi, zi)
  const b = hash2(xi + 1, zi)
  const c = hash2(xi, zi + 1)
  const d = hash2(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}
