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

export interface Seam {
  x0: number
  z0: number
  x1: number
  z1: number
}

interface FixedPoint {
  x: number
  z: number
  r: number
}

interface PreparedSeam extends Seam {
  dx: number
  dz: number
  len: number
  len2: number
  ux: number
  uz: number
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  axisX: boolean
  axisZ: boolean
  posPaver: boolean
  negPaver: boolean
}

type BBox = [number, number, number, number]

const LATTICE = map3dData.lattice
const PAVERS = map3dData.pavers
const PAVER_SALT = 0x517cc1b7
const PILLAR_SALT = 0x3c6ef372
const SQRT3 = Math.sqrt(3)
const DEGENERATE_AREA = 1e-9
/** Unit directions to the six neighbours of a hexagonal column (no trig needed). */
const HEX_RING: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.5, SQRT3 * 0.5],
  [-0.5, SQRT3 * 0.5],
  [-1, 0],
  [-0.5, -SQRT3 * 0.5],
  [0.5, -SQRT3 * 0.5],
]
/** True when the offset (dx, dz) is shorter than `r`. */
function within(dx: number, dz: number, r: number): boolean {
  return dx * dx + dz * dz < r * r
}
/** Other fixed points within this share of a column's width of its centre are dropped. */
const COLUMN_CLEAR = 0.95
/** Spacing radius of a column's fixed points, as a share of its width. */
const COLUMN_SPACING = 1
/** A ring point this close (share of the width) to another column's centre is left to that column. */
const COLUMN_NEIGHBOUR = 0.6

/**
 * Generates a seeded Voronoi column lattice spanning [-n/2 - margin, n/2 + margin]^2.
 * Column sizes come from a skewed value-noise field clamped by `opts.limit`,
 * sampled via variable-radius Bridson Poisson-disk placement and Lloyd-relaxed.
 * Optional `opts.across` overrides the noise width and `opts.limit` wherever it returns a number.
 * Optional `opts.seams` pre-seeds mirrored fixed pairs and clips cells along each seam.
 * Optional `opts.paver` seeds a jittered hex lattice as fixed points inside walkable floor areas.
 * Optional `opts.lowEdge` marks pit and chasm squares: seams facing them keep the plain seam treatment.
 * Optional `opts.pillar` seeds a jittered hex lattice as fixed points inside plain obstacle block areas.
 * Optional `opts.columns` makes each listed single-square column one hexagonal cell: a fixed point at its centre ringed by
 * six at `across`, with other fixed points near it dropped, so its Voronoi cell is a regular hexagon of about `across` wide.
 */
export function makeCells(
  n: number,
  seed: number,
  opts?: {
    limit?: (x: number, z: number) => number
    across?: (x: number, z: number) => number | null
    seams?: Seam[]
    paver?: (x: number, z: number) => boolean
    pillar?: (x: number, z: number) => boolean
    lowEdge?: (x: number, z: number) => boolean
    columns?: { x: number; z: number; across: number }[]
  },
): Cell[] {
  const rnd = seeded(seed ^ 0x9e3779b9)
  const noiseSalt = (seed ^ 0x85ebca6b) | 0
  const halfN = n * 0.5
  const bound = halfN + LATTICE.margin

  const targetRadius = (x: number, z: number): number => {
    const customAcross = opts?.across?.(x, z) ?? null
    let clamped: number
    if (customAcross !== null) {
      clamped = customAcross
    } else {
      const raw = smooth(x * LATTICE.noiseScale, z * LATTICE.noiseScale, noiseSalt)
      const [nMin, nMax] = LATTICE.noiseRange
      const t = clamp01((raw - nMin) / (nMax - nMin))
      const skewed = t * (1 - LATTICE.skew + LATTICE.skew * t)
      const base = LATTICE.minAcross + (LATTICE.maxAcross - LATTICE.minAcross) * skewed
      const lim = opts?.limit ? opts.limit(x, z) : LATTICE.maxAcross
      clamped = Math.max(LATTICE.minAcross * 0.5, Math.min(base, lim))
    }
    const out = Math.max(Math.abs(x), Math.abs(z)) - halfN
    const outsideScale =
      out > LATTICE.outsideStart
        ? Math.min(LATTICE.outsideMaxScale, 1 + (out - LATTICE.outsideStart) * LATTICE.outsideGrowRate)
        : 1
    return clamped * outsideScale * LATTICE.spacingFactor
  }

  const rawSeams = opts?.seams
  const paver = opts?.paver
  const pillar = opts?.pillar
  const seams = rawSeams && rawSeams.length > 0 ? prepareSeams(mergeSeams(rawSeams), paver, opts?.lowEdge) : []
  const fixedPts = seams.length > 0 ? seedSeamPoints(seams, bound, targetRadius, paver) : []
  const paverSeams = seams.filter((s) => s.posPaver || s.negPaver)
  const insidePaver = paver ? withMargin(paver, halfN) : undefined
  const insidePillar = pillar ? withMargin(pillar, halfN) : undefined
  if (insidePaver) {
    const paverPts = generatePaverPoints(halfN, seed, insidePaver, PAVERS.across, PAVERS.jitter, PAVER_SALT)
    if (paverSeams.length > 0) {
      for (const pt of paverPts) {
        if (!nearAnyPaverSeam(pt.x, pt.z, paverSeams)) fixedPts.push(pt)
      }
    } else {
      fixedPts.push(...paverPts)
    }
  }
  if (insidePillar) {
    const pillarPts = generatePaverPoints(halfN, seed, insidePillar, PAVERS.blockAcross, PAVERS.blockJitter, PILLAR_SALT)
    // Block hexes beside paver floor leave the seam's guard band to the mirrored paver row.
    const guard = 2 * PAVERS.seamRow * PAVERS.across
    for (const pt of pillarPts) {
      if (paverSeams.length === 0 || !nearSeamBand(pt.x, pt.z, paverSeams, guard, 0, false)) fixedPts.push(pt)
    }
  }
  const insideBase =
    insidePaver && insidePillar
      ? (x: number, z: number): boolean => insidePaver(x, z) || insidePillar(x, z)
      : insidePaver ?? insidePillar
  const nearPaverSeamGuard =
    paverSeams.length > 0
      ? (x: number, z: number): boolean => nearSeamBand(x, z, paverSeams, 2 * PAVERS.seamRow * PAVERS.across, 0, false)
      : undefined
  const insideFixed = nearPaverSeamGuard
    ? insideBase
      ? (x: number, z: number): boolean => insideBase(x, z) || nearPaverSeamGuard(x, z)
      : nearPaverSeamGuard
    : insideBase
  const columns = opts?.columns ?? []
  if (columns.length > 0) {
    // Clear the other fixed points off each column, then seed its hexagon.
    const kept = fixedPts.filter((p) => !columns.some((c) => within(p.x - c.x, p.z - c.z, c.across * COLUMN_CLEAR)))
    fixedPts.length = 0
    fixedPts.push(...kept)
    const hex: FixedPoint[] = []
    for (const c of columns) {
      const r = c.across * COLUMN_SPACING
      hex.push({ x: c.x, z: c.z, r })
      for (const [ux, uz] of HEX_RING) {
        const x = c.x + ux * c.across
        const z = c.z + uz * c.across
        // Beside another column, the ring point would sit on its centre: leave it to that column.
        if (columns.some((o) => o !== c && within(x - o.x, z - o.z, c.across * COLUMN_NEIGHBOUR))) continue
        hex.push({ x, z, r })
      }
    }
    fixedPts.unshift(...hex)
  }
  const sampled = samplePoissonDisk(bound, targetRadius, rnd, fixedPts, insideFixed)
  let xy = sampled.pts
  const fixedCount = sampled.fixedCount
  const bounds: [number, number, number, number] = [-bound, -bound, bound, bound]

  for (let it = 0; it < LATTICE.relaxIterations; it++) {
    const v = Delaunay.from(xy).voronoi(bounds)
    xy = xy.map((p, i) => {
      if (i < fixedCount) return p
      const poly = v.cellPolygon(i)
      if (!poly || poly.length < 3) return p
      const { x, z } = polygonStats(poly)
      // Relaxing must not pull a point into a paver seam's guard band either.
      if (nearPaverSeamGuard && nearPaverSeamGuard(x, z)) return p
      return [x, z]
    })
  }

  const del = Delaunay.from(xy)
  const vor = del.voronoi(bounds)
  const cells: Cell[] = []

  if (seams.length === 0) {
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

  const pointToParent = new Int32Array(xy.length).fill(-1)
  const parents: { pointIdx: number; pieces: number[]; wasSplit: boolean }[] = []
  const bboxes: BBox[] = []

  for (let i = 0; i < xy.length; i++) {
    const poly = vor.cellPolygon(i)
    if (!poly || poly.length < 4) continue
    poly.pop() // remove closing vertex from ring
    const r1 = rnd()
    const r2 = rnd()
    const r3 = rnd()
    const { pieces, wasSplit } = splitPolyBySeams(poly, seams, LATTICE.minPieceArea)
    const parentIdx = parents.length
    pointToParent[i] = parentIdx
    const pieceIds: number[] = []
    for (const piece of pieces) {
      const { x, z, across } = polygonStats(piece)
      const sxRaw = Math.floor(x + halfN)
      const syRaw = Math.floor(z + halfN)
      const inGrid = sxRaw >= 0 && syRaw >= 0 && sxRaw < n && syRaw < n
      const cellIdx = cells.length
      pieceIds.push(cellIdx)
      bboxes.push(polyBBox(piece))
      cells.push({
        i: cellIdx,
        x,
        z,
        poly: piece,
        nb: [],
        sx: inGrid ? sxRaw : -1,
        sy: inGrid ? syRaw : -1,
        across,
        r1,
        r2,
        r3,
      })
    }
    parents.push({ pointIdx: i, pieces: pieceIds, wasSplit })
  }

  const addNeighbor = (a: number, b: number): void => {
    if (!cells[a].nb.includes(b)) cells[a].nb.push(b)
    if (!cells[b].nb.includes(a)) cells[b].nb.push(a)
  }

  for (let pA = 0; pA < parents.length; pA++) {
    const parA = parents[pA]
    for (const pj of del.neighbors(parA.pointIdx)) {
      const pB = pointToParent[pj]
      if (pB === -1 || pB === pA) continue
      const parB = parents[pB]
      if (!parA.wasSplit && !parB.wasSplit) {
        if (parA.pieces.length === 1 && parB.pieces.length === 1) {
          addNeighbor(parA.pieces[0], parB.pieces[0])
        }
        continue
      }
      for (const ci of parA.pieces) {
        for (const cj of parB.pieces) {
          if (sharedEdge(cells[ci].poly, bboxes[ci], cells[cj].poly, bboxes[cj]) !== null) {
            addNeighbor(ci, cj)
          }
        }
      }
    }

    if (parA.pieces.length > 1) {
      for (let a = 0; a < parA.pieces.length; a++) {
        for (let b = a + 1; b < parA.pieces.length; b++) {
          const ci = parA.pieces[a]
          const cj = parA.pieces[b]
          const edge = sharedEdge(cells[ci].poly, bboxes[ci], cells[cj].poly, bboxes[cj])
          if (edge !== null && !edgeOnAnySeam(edge, seams)) {
            addNeighbor(ci, cj)
          }
        }
      }
    }
  }

  return cells
}

/** Grid-accelerated variable-radius Bridson Poisson-disk sampler over [-bound, bound]^2. */
function samplePoissonDisk(
  bound: number,
  targetRadius: (x: number, z: number) => number,
  rnd: () => number,
  fixedPts: FixedPoint[] = [],
  insideFixed?: (x: number, z: number) => boolean,
): { pts: [number, number][]; fixedCount: number } {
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
    if (insideFixed && insideFixed(x, z)) return false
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

  const tooClose = (x: number, z: number, minDist: number): boolean => {
    const reach = Math.ceil(minDist / cellSize)
    const cx = cellCoord(x)
    const cz = cellCoord(z)
    const x0 = Math.max(0, cx - reach)
    const x1 = Math.min(gridW - 1, cx + reach)
    const z0 = Math.max(0, cz - reach)
    const z1 = Math.min(gridW - 1, cz + reach)
    const minD2 = minDist * minDist
    for (let gz = z0; gz <= z1; gz++) {
      const row = gz * gridW
      for (let gx = x0; gx <= x1; gx++) {
        let idx = gridHead[row + gx]
        while (idx !== -1) {
          const dx = x - pts[idx][0]
          const dz = z - pts[idx][1]
          if (dx * dx + dz * dz < minD2) return true
          idx = nextPt[idx]
        }
      }
    }
    return false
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

  let fixedCount = 0
  if (fixedPts.length > 0) {
    for (const fp of fixedPts) {
      if (fp.x < -bound || fp.x > bound || fp.z < -bound || fp.z > bound) continue
      if (!tooClose(fp.x, fp.z, fp.r * 0.2)) {
        addPoint(fp.x, fp.z, fp.r)
        fixedCount++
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
        const [ux, uz] = randomUnitDir(rnd)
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
  const r0 = targetRadius(sx0, sz0)
  if (fits(sx0, sz0, r0)) addPoint(sx0, sz0, r0)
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

  return { pts, fixedCount }
}

/** Rejection sampling in unit disk avoids non-deterministic trig calls. */
function randomUnitDir(rnd: () => number): [number, number] {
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

/** Shrinks a region predicate by `PAVERS.margin` inside [-halfN, halfN]^2 using a 9-point check. */
function withMargin(pred: (x: number, z: number) => boolean, halfN: number): (x: number, z: number) => boolean {
  const m = PAVERS.margin
  const md = m * Math.SQRT1_2
  return (x: number, z: number): boolean =>
    Math.abs(x) <= halfN &&
    Math.abs(z) <= halfN &&
    pred(x, z) &&
    pred(x + m, z) &&
    pred(x - m, z) &&
    pred(x, z + m) &&
    pred(x, z - m) &&
    pred(x + md, z + md) &&
    pred(x - md, z + md) &&
    pred(x + md, z - md) &&
    pred(x - md, z - md)
}

/** Seeded jittered hex lattice points covering [-halfN, halfN]^2 inside a region. */
function generatePaverPoints(
  halfN: number,
  seed: number,
  inside: (x: number, z: number) => boolean,
  across: number,
  jitter: number,
  salt: number,
): FixedPoint[] {
  const paverRnd = seeded((seed ^ salt) | 0)
  const driftSaltX = (seed ^ 0x2c1b3c6d) | 0
  const driftSaltZ = (seed ^ 0x7f4a7c15) | 0
  const [ux, uz] = randomUnitDir(paverRnd)
  const a = across
  const rowStep = a * SQRT3 * 0.5
  const amp = PAVERS.drift / (2 * PAVERS.driftScale)
  const coverR = halfN * Math.SQRT2 + a * 2 + amp
  const jMax = Math.ceil(coverR / rowStep)
  const iMax = Math.ceil(coverR / a) + 1
  const eps = 0.05

  const warpX = (x: number, z: number): number =>
    x + (smooth(x * PAVERS.driftScale, z * PAVERS.driftScale, driftSaltX) * 2 - 1) * amp
  const warpZ = (x: number, z: number): number =>
    z + (smooth(x * PAVERS.driftScale, z * PAVERS.driftScale, driftSaltZ) * 2 - 1) * amp

  const pts: FixedPoint[] = []
  for (let j = -jMax; j <= jMax; j++) {
    const v = j * rowStep
    const rowOff = (j & 1) !== 0 ? 0.5 : 0
    for (let i = -iMax; i <= iMax; i++) {
      const u = (i + rowOff) * a
      const x0 = u * ux - v * uz
      const z0 = u * uz + v * ux
      if (Math.abs(x0) > halfN + a * 2 + amp || Math.abs(z0) > halfN + a * 2 + amp) continue

      const wx = warpX(x0, z0)
      const wz = warpZ(x0, z0)
      const dwx = (warpX(x0 + eps, z0) - warpX(x0 - eps, z0)) / (2 * eps)
      const dwz = (warpZ(x0, z0 + eps) - warpZ(x0, z0 - eps)) / (2 * eps)
      const rawScale = Math.sqrt(Math.max(0.25, dwx * dwz))
      const scale = Math.max(1 - PAVERS.drift, Math.min(1 + PAVERS.drift, rawScale))
      const sp = a * scale

      const [jx, jz] = randomUnitDir(paverRnd)
      const jDist = paverRnd() * jitter * sp
      const px = wx + jx * jDist
      const pz = wz + jz * jDist

      if (!inside(px, pz)) continue
      pts.push({ x: px, z: pz, r: sp * LATTICE.spacingFactor })
    }
  }
  return pts
}

/** Merge touching or overlapping collinear horizontal/vertical seams deterministically. */
function mergeSeams(seams: Seam[]): Seam[] {
  const horiz = new Map<number, { z: number; x0: number; x1: number }[]>()
  const vert = new Map<number, { x: number; z0: number; z1: number }[]>()
  const other: Seam[] = []

  for (const s of seams) {
    const dx = s.x1 - s.x0
    const dz = s.z1 - s.z0
    if (dx * dx + dz * dz < 1e-16) continue
    if (Math.abs(dz) < 1e-9) {
      const z = s.z0 === 0 ? 0 : s.z0
      const key = Math.round(z * 1e6) || 0
      let list = horiz.get(key)
      if (!list) {
        list = []
        horiz.set(key, list)
      }
      list.push({ z, x0: Math.min(s.x0, s.x1), x1: Math.max(s.x0, s.x1) })
    } else if (Math.abs(dx) < 1e-9) {
      const x = s.x0 === 0 ? 0 : s.x0
      const key = Math.round(x * 1e6) || 0
      let list = vert.get(key)
      if (!list) {
        list = []
        vert.set(key, list)
      }
      list.push({ x, z0: Math.min(s.z0, s.z1), z1: Math.max(s.z0, s.z1) })
    } else {
      other.push(s)
    }
  }

  const out: Seam[] = []
  for (const key of [...horiz.keys()].sort((a, b) => a - b)) {
    const segs = horiz.get(key)!.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1)
    let cur = { ...segs[0] }
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].x0 <= cur.x1 + 1e-9) {
        if (segs[i].x1 > cur.x1) cur.x1 = segs[i].x1
      } else {
        out.push({ x0: cur.x0, z0: cur.z, x1: cur.x1, z1: cur.z })
        cur = { ...segs[i] }
      }
    }
    out.push({ x0: cur.x0, z0: cur.z, x1: cur.x1, z1: cur.z })
  }

  for (const key of [...vert.keys()].sort((a, b) => a - b)) {
    const segs = vert.get(key)!.sort((a, b) => a.z0 - b.z0 || a.z1 - b.z1)
    let cur = { ...segs[0] }
    for (let i = 1; i < segs.length; i++) {
      if (segs[i].z0 <= cur.z1 + 1e-9) {
        if (segs[i].z1 > cur.z1) cur.z1 = segs[i].z1
      } else {
        out.push({ x0: cur.x, z0: cur.z0, x1: cur.x, z1: cur.z1 })
        cur = { ...segs[i] }
      }
    }
    out.push({ x0: cur.x, z0: cur.z0, x1: cur.x, z1: cur.z1 })
  }

  for (const s of other) out.push(s)
  return out
}

function isPaverSide(
  x0: number,
  z0: number,
  dx: number,
  dz: number,
  nx: number,
  nz: number,
  paver: (x: number, z: number) => boolean,
  lowEdge?: (x: number, z: number) => boolean,
): boolean {
  const dist = PAVERS.seamRow * PAVERS.across
  let hits = 0
  let low = 0
  for (const frac of [0.25, 0.5, 0.75]) {
    const mx = x0 + dx * frac
    const mz = z0 + dz * frac
    if (paver(mx + nx * dist, mz + nz * dist)) hits++
    if (lowEdge && lowEdge(mx - nx * dist, mz - nz * dist)) low++
  }
  // Pit and chasm edges keep their broken rim and chipped lip instead of a paver row.
  return hits >= 2 && low < 2
}

function nearSeamBand(
  x: number,
  z: number,
  seams: PreparedSeam[],
  maxPerp: number,
  endPad: number,
  inclusive: boolean,
): boolean {
  const boxPad = maxPerp + endPad
  for (const s of seams) {
    if (x < s.minX - boxPad || x > s.maxX + boxPad || z < s.minZ - boxPad || z > s.maxZ + boxPad) continue
    const dx = x - s.x0
    const dz = z - s.z0
    const along = dx * s.ux + dz * s.uz
    if (along < -endPad || along > s.len + endPad) continue
    const perp = Math.abs(-s.uz * dx + s.ux * dz)
    if (inclusive ? perp <= maxPerp : perp < maxPerp) return true
  }
  return false
}

function nearAnyPaverSeam(x: number, z: number, seams: PreparedSeam[]): boolean {
  return nearSeamBand(x, z, seams, PAVERS.seamClear * PAVERS.across, PAVERS.across * 0.5, true)
}

/**
 * Merged seams can run along a whole wall line that borders paver floor only in part.
 * Cut each one into whole-square steps, judge each step's paver sides, and re-join
 * neighbouring steps that agree, so each run gets the right edge treatment.
 */
function splitByPaverSide(seams: Seam[], paver: (x: number, z: number) => boolean, lowEdge?: (x: number, z: number) => boolean): Seam[] {
  const out: Seam[] = []
  for (const s of seams) {
    const dx = s.x1 - s.x0
    const dz = s.z1 - s.z0
    const len = Math.sqrt(dx * dx + dz * dz)
    const steps = Math.round(len)
    if ((dx !== 0 && dz !== 0) || steps < 2 || Math.abs(len - steps) > 1e-6) {
      out.push(s)
      continue
    }
    const sx = dx / steps
    const sz = dz / steps
    const sides = (k: number): string => {
      const x0 = s.x0 + sx * k
      const z0 = s.z0 + sz * k
      return `${isPaverSide(x0, z0, sx, sz, -sz, sx, paver, lowEdge)}|${isPaverSide(x0, z0, sx, sz, sz, -sx, paver, lowEdge)}`
    }
    let start = 0
    let key = sides(0)
    for (let k = 1; k <= steps; k++) {
      const next = k < steps ? sides(k) : ''
      if (next === key) continue
      out.push({ ...s, x0: s.x0 + sx * start, z0: s.z0 + sz * start, x1: s.x0 + sx * k, z1: s.z0 + sz * k })
      start = k
      key = next
    }
  }
  return out
}

function prepareSeams(seams: Seam[], paver?: (x: number, z: number) => boolean, lowEdge?: (x: number, z: number) => boolean): PreparedSeam[] {
  const out: PreparedSeam[] = []
  for (const s of paver ? splitByPaverSide(seams, paver, lowEdge) : seams) {
    const dx = s.x1 - s.x0
    const dz = s.z1 - s.z0
    const len2 = dx * dx + dz * dz
    if (len2 < 1e-16) continue
    const len = Math.sqrt(len2)
    const ux = dx / len
    const uz = dz / len
    const nx = -uz
    const nz = ux
    out.push({
      ...s,
      dx,
      dz,
      len,
      len2,
      ux,
      uz,
      minX: Math.min(s.x0, s.x1),
      maxX: Math.max(s.x0, s.x1),
      minZ: Math.min(s.z0, s.z1),
      maxZ: Math.max(s.z0, s.z1),
      axisX: s.x0 === s.x1,
      axisZ: s.z0 === s.z1,
      posPaver: paver ? isPaverSide(s.x0, s.z0, dx, dz, nx, nz, paver, lowEdge) : false,
      negPaver: paver ? isPaverSide(s.x0, s.z0, dx, dz, -nx, -nz, paver, lowEdge) : false,
    })
  }
  return out
}

/** Generate mirrored fixed point pairs straddling non-paver seams, and aligned paver rows (mirrored on one-sided seams). */
function seedSeamPoints(
  seams: PreparedSeam[],
  bound: number,
  targetRadius: (x: number, z: number) => number,
  paver?: (x: number, z: number) => boolean,
): FixedPoint[] {
  const pts: FixedPoint[] = []
  const rowDist = PAVERS.seamRow * PAVERS.across
  const rowStep = PAVERS.across
  const rowRadius = rowStep * LATTICE.spacingFactor
  const dedupDist = 0.6 * rowStep
  const dedupDist2 = dedupDist * dedupDist
  const rowPts: { x: number; z: number }[] = []
  const mirrorPts: { x: number; z: number }[] = []
  const paverSeams = seams.filter((s) => s.posPaver || s.negPaver)
  const guard = 2 * rowDist

  const inBound = (x: number, z: number): boolean => x >= -bound && x <= bound && z >= -bound && z <= bound
  const nearPoint = (x: number, z: number, list: { x: number; z: number }[]): boolean => {
    for (const q of list) {
      const dx = x - q.x
      const dz = z - q.z
      if (dx * dx + dz * dz <= dedupDist2) return true
    }
    return false
  }

  for (const s of seams) {
    const nx = -s.uz
    const nz = s.ux
    if (!s.posPaver && !s.negPaver) {
      const sStart = targetRadius(s.x0, s.z0)
      let t = Math.min(s.len * 0.5, sStart * 0.5)
      let placedOnSeam = false
      while (t <= s.len - 1e-6) {
        const mx = s.x0 + s.ux * t
        const mz = s.z0 + s.uz * t
        const sp = targetRadius(mx, mz)
        if (placedOnSeam && t > s.len - 0.25 * sp) break
        const halfSp = sp * 0.5
        for (const sign of [1, -1] as const) {
          const px = mx + sign * nx * halfSp
          const pz = mz + sign * nz * halfSp
          // Where this seam meets a paver edge (a T-junction), leave the paver row's guard band
          // to the mirrored row, or these points pull the border into the floor.
          if (inBound(px, pz) && !nearSeamBand(px, pz, paverSeams, guard, 0, false)) {
            pts.push({ x: px, z: pz, r: sp })
          }
        }
        placedOnSeam = true
        t += sp
      }
      continue
    }

    if (!paver) continue
    const oneSided = s.posPaver !== s.negPaver
    for (const [isPaver, sign] of [
      [s.posPaver, 1],
      [s.negPaver, -1],
    ] as const) {
      if (!isPaver) continue
      for (let t = rowStep * 0.5; t <= s.len - 1e-6; t += rowStep) {
        const cx = s.x0 + s.ux * t
        const cz = s.z0 + s.uz * t
        const px = cx + sign * nx * rowDist
        const pz = cz + sign * nz * rowDist
        if (!inBound(px, pz) || !paver(px, pz)) continue
        if (nearPoint(px, pz, rowPts)) continue
        pts.push({ x: px, z: pz, r: rowRadius })
        rowPts.push({ x: px, z: pz })

        // Mirror across one-sided seams so the Voronoi border lands on the seam.
        if (oneSided) {
          const mx = cx - sign * nx * rowDist
          const mz = cz - sign * nz * rowDist
          if (inBound(mx, mz) && !paver(mx, mz) && !nearPoint(mx, mz, rowPts) && !nearPoint(mx, mz, mirrorPts)) {
            pts.push({ x: mx, z: mz, r: rowRadius })
            mirrorPts.push({ x: mx, z: mz })
          }
        }
      }
    }
  }
  return pts
}

function polyBBox(poly: [number, number][]): BBox {
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const [x, z] of poly) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return [minX, maxX, minZ, maxZ]
}

function polyCrossesSeam(poly: [number, number][], bbox: BBox, seam: PreparedSeam): boolean {
  if (
    bbox[1] < seam.minX - 1e-6 ||
    bbox[0] > seam.maxX + 1e-6 ||
    bbox[3] < seam.minZ - 1e-6 ||
    bbox[2] > seam.maxZ + 1e-6
  ) {
    return false
  }
  const { x0, z0, dx, dz, len, len2 } = seam
  const epsF = 1e-9 * len
  let minF = Infinity
  let maxF = -Infinity
  for (const [vx, vz] of poly) {
    const f = dx * (vz - z0) - dz * (vx - x0)
    if (f < minF) minF = f
    if (f > maxF) maxF = f
  }
  if (minF >= -epsF || maxF <= epsF) return false

  let tMin = Infinity
  let tMax = -Infinity
  const m = poly.length
  for (let k = 0; k < m; k++) {
    const [ax, az] = poly[k]
    const [bx, bz] = poly[(k + 1) % m]
    const fa = dx * (az - z0) - dz * (ax - x0)
    const fb = dx * (bz - z0) - dz * (bx - x0)
    if (Math.abs(fa) <= epsF) {
      const t = ((ax - x0) * dx + (az - z0) * dz) / len2
      if (t < tMin) tMin = t
      if (t > tMax) tMax = t
    }
    if ((fa > epsF && fb < -epsF) || (fa < -epsF && fb > epsF)) {
      const alpha = fa / (fa - fb)
      const ix = ax + alpha * (bx - ax)
      const iz = az + alpha * (bz - az)
      const t = ((ix - x0) * dx + (iz - z0) * dz) / len2
      if (t < tMin) tMin = t
      if (t > tMax) tMax = t
    }
  }
  return (Math.min(tMax, 1) - Math.max(tMin, 0)) * len > 1e-7
}

function clipHalfPlane(poly: [number, number][], seam: PreparedSeam, keepLeft: boolean): [number, number][] {
  const { x0, z0, dx, dz, axisX, axisZ } = seam
  const out: [number, number][] = []
  const m = poly.length
  const side = (px: number, pz: number): number => dx * (pz - z0) - dz * (px - x0)

  const pushPt = (x: number, z: number): void => {
    const prev = out[out.length - 1]
    if (prev && Math.abs(prev[0] - x) < 1e-10 && Math.abs(prev[1] - z) < 1e-10) return
    out.push([x, z])
  }

  for (let k = 0; k < m; k++) {
    const [ax, az] = poly[k]
    const [bx, bz] = poly[(k + 1) % m]
    const fa = side(ax, az)
    const fb = side(bx, bz)
    const inA = keepLeft ? fa >= 0 : fa <= 0
    const inB = keepLeft ? fb >= 0 : fb <= 0

    if (inA && inB) {
      pushPt(bx, bz)
    } else if (inA && !inB) {
      const t = fa / (fa - fb)
      pushPt(axisX ? x0 : ax + t * (bx - ax), axisZ ? z0 : az + t * (bz - az))
    } else if (!inA && inB) {
      const t = fa / (fa - fb)
      pushPt(axisX ? x0 : ax + t * (bx - ax), axisZ ? z0 : az + t * (bz - az))
      pushPt(bx, bz)
    }
  }

  if (out.length > 1) {
    const first = out[0]
    const last = out[out.length - 1]
    if (Math.abs(first[0] - last[0]) < 1e-10 && Math.abs(first[1] - last[1]) < 1e-10) {
      out.pop()
    }
  }
  return out
}

function splitPolyBySeams(
  poly: [number, number][],
  seams: PreparedSeam[],
  minArea: number,
): { pieces: [number, number][][]; wasSplit: boolean } {
  let pieces: { poly: [number, number][]; bbox: BBox }[] = [{ poly, bbox: polyBBox(poly) }]
  let wasSplit = false

  for (const seam of seams) {
    const next: { poly: [number, number][]; bbox: BBox }[] = []
    for (const item of pieces) {
      if (!polyCrossesSeam(item.poly, item.bbox, seam)) {
        next.push(item)
        continue
      }
      wasSplit = true
      for (const keepLeft of [true, false]) {
        const clipped = clipHalfPlane(item.poly, seam, keepLeft)
        if (clipped.length >= 3 && polygonStats(clipped).area >= minArea) {
          next.push({ poly: clipped, bbox: polyBBox(clipped) })
        }
      }
    }
    pieces = next
    if (pieces.length === 0) break
  }

  return { pieces: pieces.map((p) => p.poly), wasSplit }
}

function sharedEdge(
  polyA: [number, number][],
  bboxA: BBox,
  polyB: [number, number][],
  bboxB: BBox,
): [[number, number], [number, number]] | null {
  const eps = 1e-5
  if (
    bboxA[1] < bboxB[0] - eps ||
    bboxB[1] < bboxA[0] - eps ||
    bboxA[3] < bboxB[2] - eps ||
    bboxB[3] < bboxA[2] - eps
  ) {
    return null
  }
  const ma = polyA.length
  const mb = polyB.length
  for (let i = 0; i < ma; i++) {
    const [a0x, a0z] = polyA[i]
    const [a1x, a1z] = polyA[(i + 1) % ma]
    const adx = a1x - a0x
    const adz = a1z - a0z
    const la2 = adx * adx + adz * adz
    if (la2 < 1e-16) continue
    const la = Math.sqrt(la2)
    const ux = adx / la
    const uz = adz / la

    for (let j = 0; j < mb; j++) {
      const [b0x, b0z] = polyB[j]
      const [b1x, b1z] = polyB[(j + 1) % mb]
      const d0 = Math.abs(ux * (b0z - a0z) - uz * (b0x - a0x))
      const d1 = Math.abs(ux * (b1z - a0z) - uz * (b1x - a0x))
      if (d0 > 1e-6 || d1 > 1e-6) continue

      const t0 = ux * (b0x - a0x) + uz * (b0z - a0z)
      const t1 = ux * (b1x - a0x) + uz * (b1z - a0z)
      const lo = Math.max(0, Math.min(t0, t1))
      const hi = Math.min(la, Math.max(t0, t1))
      if (hi - lo > 1e-5) {
        return [
          [a0x + ux * lo, a0z + uz * lo],
          [a0x + ux * hi, a0z + uz * hi],
        ]
      }
    }
  }
  return null
}

function edgeOnAnySeam(edge: [[number, number], [number, number]], seams: PreparedSeam[]): boolean {
  const [[px, pz], [qx, qz]] = edge
  const minX = Math.min(px, qx)
  const maxX = Math.max(px, qx)
  const minZ = Math.min(pz, qz)
  const maxZ = Math.max(pz, qz)

  for (const s of seams) {
    if (maxX < s.minX - 1e-6 || minX > s.maxX + 1e-6 || maxZ < s.minZ - 1e-6 || minZ > s.maxZ + 1e-6) {
      continue
    }
    const dp = Math.abs(s.ux * (pz - s.z0) - s.uz * (px - s.x0))
    const dq = Math.abs(s.ux * (qz - s.z0) - s.uz * (qx - s.x0))
    if (dp > 1e-6 || dq > 1e-6) continue
    const tp = s.ux * (px - s.x0) + s.uz * (pz - s.z0)
    const tq = s.ux * (qx - s.x0) + s.uz * (qz - s.z0)
    const lo = Math.max(0, Math.min(tp, tq))
    const hi = Math.min(s.len, Math.max(tp, tq))
    if (hi - lo > 1e-7) return true
  }
  return false
}

/** Shoelace centroid, area, and flat-to-flat hex width of a polygon. */
function polygonStats(poly: [number, number][]): { x: number; z: number; area: number; across: number } {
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
  if (Math.abs(a) < DEGENERATE_AREA) return { x: poly[0][0], z: poly[0][1], area: 0, across: 0 }
  const area = Math.abs(a) * 0.5
  return {
    x: cx / (3 * a),
    z: cz / (3 * a),
    area,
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
