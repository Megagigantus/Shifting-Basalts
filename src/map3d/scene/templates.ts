// Spell area template overlays and DM drag handles for the 3D basalt battle map:
// pure outline & draping math (templateOutline, drapeOutline) plus Three.js meshes (Templates).
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { SpellTemplate } from '../../rules/rooms'
import { LINE_WIDTH_FEET } from '../../rules/templates'
import type { Cell } from '../plan/lattice'
import type { Plan } from '../plan/layout'
import { addColumnRideAttributes, applyColumnRideShader } from './columnRide'

export type RgbColor = [number, number, number]

export interface TemplatesConfig {
  lift: number
  sampleStep: number
  fillCell: number
  fillInset: number
  circleSegments: number
  strokeColor: RgbColor
  strokeOpacity: number
  fillColor: RgbColor
  fillOpacity: number
  ribbonWidth: number
  handleRadius: number
  handleColor: RgbColor
}

/** Voronoi column top surface in world coordinates (`cells`, `tops`, and optional `wall` flag). */
export interface ColumnSurface {
  cells: readonly (Pick<Cell, 'x' | 'z' | 'poly' | 'sx'> & Partial<Pick<Cell, 'i'>>)[]
  tops: ArrayLike<number>
  wall?: ArrayLike<number>
}

export const TEMPLATES = map3dData.templates as unknown as TemplatesConfig

const LINE_WIDTH_SQUARES = LINE_WIDTH_FEET / 5
const DEFAULT_FILL_CELL = 0.25
/** Largest step up a stroke takes onto a neighbouring column; taller columns are jambs or wall edges. */
const STROKE_MAX_CLIMB = 0.6
export const FILL_LIFT_FACTOR = 0.6
const HANDLE_LIFT_EXTRA = 0.005
const HANDLE_SEGMENTS = 24
const HANDLE_DISC_SCALE = 0.72
const HANDLE_DISC_OPACITY = 0.45
const HANDLE_RING_OPACITY = 0.95
const HANDLE_SELECT_INNER = 1.15
const HANDLE_SELECT_OUTER = 1.38
export const TEMPLATE_FILL_RENDER_ORDER = 9
export const TEMPLATE_STROKE_RENDER_ORDER = 10
export const TEMPLATE_HANDLE_RENDER_ORDER = 11
const MAX_MITER_SCALE = 2.5
const MIN_MITER_DOT = 0.35
const MAX_FILL_CELLS_PER_AXIS = 200
const MAX_BUCKET_GRID_CELLS = 65536

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

/**
 * Compute the closed 2D outline of a spell template in square coordinates,
 * matching the 2D SVG shapes and clockwise-from-east rotation in BattleBoard.
 */
export function templateOutline(
  t: SpellTemplate,
  lineWidthSquares: number,
  segments: number,
): [number, number][] {
  const len = t.size / 5
  if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(t.x) || !Number.isFinite(t.y) || !Number.isFinite(t.angle)) {
    return []
  }

  const rad = (t.angle * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const rot = (dx: number, dy: number): [number, number] => [
    t.x + dx * cos - dy * sin,
    t.y + dx * sin + dy * cos,
  ]

  switch (t.shape) {
    case 'circle': {
      const count = Math.max(3, Math.round(segments))
      const pts: [number, number][] = []
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2
        pts.push([t.x + len * Math.cos(theta), t.y + len * Math.sin(theta)])
      }
      pts.push([pts[0][0], pts[0][1]])
      return pts
    }
    case 'cube': {
      const h = len * 0.5
      const c0 = rot(-h, -h)
      return [c0, rot(h, -h), rot(h, h), rot(-h, h), [c0[0], c0[1]]]
    }
    case 'line': {
      const hw = lineWidthSquares * 0.5
      if (!Number.isFinite(hw) || hw <= 0) return []
      const c0 = rot(0, -hw)
      return [c0, rot(len, -hw), rot(len, hw), rot(0, hw), [c0[0], c0[1]]]
    }
    case 'cone': {
      const origin: [number, number] = [t.x, t.y]
      return [origin, rot(len, -len * 0.5), rot(len, len * 0.5), [origin[0], origin[1]]]
    }
    default:
      return []
  }
}

/** Whether the clamped square under fractional `(sx, sy)` is a `'wall'` square. */
export function isWallSquare(plan: Pick<Plan, 'n' | 'sq'>, sx: number, sy: number): boolean {
  const { n, sq } = plan
  if (n <= 0 || sq.length === 0) return false
  const gx = Math.min(n - 1, Math.max(0, Math.floor(sx)))
  const gy = Math.min(n - 1, Math.max(0, Math.floor(sy)))
  return sq[gy * n + gx]?.kind === 'wall'
}

/**
 * Draping surface height under fractional square coordinates (sx, sy).
 * Walls count at base height `h`, blocks keep `max(h, top)`, void/drop use `h`,
 * and stairs use `stairRise` when non-null.
 */
export function surfaceHeightAt(plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>, sx: number, sy: number): number {
  const { n, sq } = plan
  if (n <= 0 || sq.length === 0) return 0
  const gx = Math.min(n - 1, Math.max(0, Math.floor(sx)))
  const gy = Math.min(n - 1, Math.max(0, Math.floor(sy)))
  const cell = sq[gy * n + gx]
  if (!cell) return 0
  if (cell.stair && plan.stairRise) {
    const half = n * 0.5
    const stairY = plan.stairRise(sx - half, sy - half)
    if (stairY !== null) return stairY
  }
  return cell.kind === 'block' ? Math.max(cell.h, cell.top) : cell.h
}

interface SurfaceBucketGrid {
  minBx: number
  maxBx: number
  minBz: number
  maxBz: number
  strideX: number
  buckets: (number[] | undefined)[] | null
  validIndices: number[]
}

const surfaceBuckets = new WeakMap<ColumnSurface, SurfaceBucketGrid>()

function getSurfaceBucketGrid(surface: ColumnSurface): SurfaceBucketGrid {
  const cached = surfaceBuckets.get(surface)
  if (cached) return cached

  let minBx = Infinity
  let maxBx = -Infinity
  let minBz = Infinity
  let maxBz = -Infinity
  const validIndices: number[] = []

  for (let i = 0; i < surface.cells.length; i++) {
    const cell = surface.cells[i]
    if (cell.sx < 0 || !Number.isFinite(cell.x) || !Number.isFinite(cell.z)) continue
    validIndices.push(i)
    const bx = Math.floor(cell.x)
    const bz = Math.floor(cell.z)
    if (bx < minBx) minBx = bx
    if (bx > maxBx) maxBx = bx
    if (bz < minBz) minBz = bz
    if (bz > maxBz) maxBz = bz
  }

  let strideX = 0
  let buckets: (number[] | undefined)[] | null = null
  if (validIndices.length > 0) {
    strideX = maxBx - minBx + 1
    const strideZ = maxBz - minBz + 1
    if (strideX * strideZ <= MAX_BUCKET_GRID_CELLS) {
      buckets = new Array<number[] | undefined>(strideX * strideZ)
      for (const idx of validIndices) {
        const cell = surface.cells[idx]
        const bx = Math.floor(cell.x) - minBx
        const bz = Math.floor(cell.z) - minBz
        const bIdx = bz * strideX + bx
        let list = buckets[bIdx]
        if (!list) {
          list = []
          buckets[bIdx] = list
        }
        list.push(idx)
      }
    }
  }

  const grid: SurfaceBucketGrid = { minBx, maxBx, minBz, maxBz, strideX, buckets, validIndices }
  surfaceBuckets.set(surface, grid)
  return grid
}

/**
 * Index into `surface.cells` of the valid column (`sx >= 0`) whose centre is nearest to world `(wx, wz)`,
 * using a cached 1 × 1 world bucket grid per surface. Returns -1 when there are no matching cells.
 */
export function columnIndexAt(
  surface: ColumnSurface,
  wx: number,
  wz: number,
  opts?: { skipWall?: boolean },
): number {
  if (!Number.isFinite(wx) || !Number.isFinite(wz)) return -1
  const grid = getSurfaceBucketGrid(surface)
  if (grid.validIndices.length === 0) return -1

  const skipWall = Boolean(opts?.skipWall && surface.wall)
  let bestIdx = -1
  let bestDist2 = Infinity

  const checkCell = (idx: number) => {
    if (skipWall && surface.wall![idx]) return
    const c = surface.cells[idx]
    const dx = c.x - wx
    const dz = c.z - wz
    const d2 = dx * dx + dz * dz
    if (d2 < bestDist2) {
      bestDist2 = d2
      bestIdx = idx
    }
  }

  const qx = Math.floor(wx)
  const qz = Math.floor(wz)
  const { minBx, maxBx, minBz, maxBz, strideX, buckets } = grid

  if (!buckets || qx < minBx - 2 || qx > maxBx + 2 || qz < minBz - 2 || qz > maxBz + 2) {
    for (const idx of grid.validIndices) checkCell(idx)
    return bestIdx
  }

  const maxSpan = Math.max(
    Math.abs(qx - minBx),
    Math.abs(maxBx - qx),
    Math.abs(qz - minBz),
    Math.abs(maxBz - qz),
    1,
  )

  for (let radius = 1; radius <= maxSpan; radius++) {
    const x0 = Math.max(minBx, qx - radius)
    const x1 = Math.min(maxBx, qx + radius)
    const z0 = Math.max(minBz, qz - radius)
    const z1 = Math.min(maxBz, qz + radius)

    for (let gz = z0; gz <= z1; gz++) {
      const rowOffset = (gz - minBz) * strideX
      for (let gx = x0; gx <= x1; gx++) {
        if (radius > 1 && gx > qx - radius && gx < qx + radius && gz > qz - radius && gz < qz + radius) {
          continue
        }
        const list = buckets[rowOffset + (gx - minBx)]
        if (!list) continue
        for (let k = 0; k < list.length; k++) {
          checkCell(list[k])
        }
      }
    }

    if (bestIdx >= 0) {
      const minOutDist = Math.min(
        wx - (qx - radius),
        qx + radius + 1 - wx,
        wz - (qz - radius),
        qz + radius + 1 - wz,
      )
      if (bestDist2 <= minOutDist * minOutDist) break
    }
    if (qx - radius <= minBx && qx + radius >= maxBx && qz - radius <= minBz && qz + radius >= maxBz) {
      break
    }
  }

  return bestIdx
}

/** Extract `(cell.i + 1, tops[idx])` for a surface cell index, or `(0, 0)` when out of range. */
export function columnRideEntry(surface: ColumnSurface, idx: number): [number, number] {
  if (idx < 0) return [0, 0]
  const cell = surface.cells[idx]
  const rideCell = cell && typeof cell.i === 'number' && Number.isFinite(cell.i) && cell.i >= 0 ? cell.i + 1 : 0
  const top = surface.tops[idx]
  const rideBase = Number.isFinite(top) ? top : 0
  return [rideCell, rideBase]
}

/**
 * Top height of the column (`sx >= 0`) whose centre is nearest to world `(wx, wz)`,
 * using a cached 1 × 1 world bucket grid per surface. Returns 0 when there are no matching cells.
 */
export function columnTopAt(
  surface: ColumnSurface,
  wx: number,
  wz: number,
  opts?: { skipWall?: boolean },
): number {
  const idx = columnIndexAt(surface, wx, wz, opts)
  const top = idx >= 0 ? surface.tops[idx] : 0
  return Number.isFinite(top) ? top : 0
}

/**
 * Resample a square-coordinate outline every `sampleStep` squares and drape each point
 * onto world coordinates `[wx, wy, wz]` at the standing height under it plus `lift`.
 */
export function drapeOutline(
  points: readonly [number, number][],
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  sampleStep: number,
  lift = TEMPLATES.lift,
  heightAt?: (sx: number, sy: number) => number,
): [number, number, number][] {
  if (points.length === 0) return []
  const half = plan.n * 0.5
  const step = Math.max(1e-4, sampleStep)
  const sampleY = heightAt ?? ((sx: number, sy: number) => surfaceHeightAt(plan, sx, sy))
  const toWorld = (sx: number, sy: number): [number, number, number] => [
    sx - half,
    sampleY(sx, sy) + lift,
    sy - half,
  ]

  if (points.length === 1) {
    return [toWorld(points[0][0], points[0][1])]
  }

  const out: [number, number, number][] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dist = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(dist / step))
    const start = i === 0 ? 0 : 1
    for (let s = start; s <= steps; s++) {
      if (s === steps) {
        out.push(toWorld(b[0], b[1]))
      } else {
        const t = s / steps
        out.push(toWorld(a[0] + dx * t, a[1] + dy * t))
      }
    }
  }
  return out
}

function buildRibbonGeometry(
  draped: readonly [number, number, number][],
  width: number,
  surface?: ColumnSurface,
  plan?: Pick<Plan, 'n' | 'sq'>,
): THREE.BufferGeometry | null {
  if (draped.length < 3) return null
  const pts: [number, number, number][] = []
  for (const p of draped) {
    const prev = pts[pts.length - 1]
    if (!prev || Math.hypot(p[0] - prev[0], p[2] - prev[2]) > 1e-6) {
      pts.push(p)
    }
  }
  if (pts.length > 1) {
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (Math.hypot(last[0] - first[0], last[2] - first[2]) <= 1e-6) {
      pts.pop()
    }
  }
  const m = pts.length
  if (m < 3) return null

  const positions = new Float32Array(m * 2 * 3)
  const rideCells = surface ? new Float32Array(m * 2) : null
  const rideBases = surface ? new Float32Array(m * 2) : null
  const indices: number[] = []
  const halfW = width * 0.5
  const half = plan ? plan.n * 0.5 : 0

  for (let i = 0; i < m; i++) {
    const prev = pts[(i - 1 + m) % m]
    const curr = pts[i]
    const next = pts[(i + 1) % m]

    let tx1 = curr[0] - prev[0]
    let tz1 = curr[2] - prev[2]
    const l1 = Math.hypot(tx1, tz1) || 1
    tx1 /= l1
    tz1 /= l1

    let tx2 = next[0] - curr[0]
    let tz2 = next[2] - curr[2]
    const l2 = Math.hypot(tx2, tz2) || 1
    tx2 /= l2
    tz2 /= l2

    const nx1 = -tz1
    const nz1 = tx1
    const nx2 = -tz2
    const nz2 = tx2

    let mx = nx1 + nx2
    let mz = nz1 + nz2
    const ml = Math.hypot(mx, mz)
    if (ml < 1e-6) {
      mx = nx2
      mz = nz2
    } else {
      mx /= ml
      mz /= ml
    }

    const dot = mx * nx2 + mz * nz2
    const miter = Math.min(MAX_MITER_SCALE, 1 / Math.max(MIN_MITER_DOT, dot))
    const off = halfW * miter

    const v0 = i * 6
    positions[v0] = curr[0] - mx * off
    positions[v0 + 1] = curr[1]
    positions[v0 + 2] = curr[2] - mz * off
    positions[v0 + 3] = curr[0] + mx * off
    positions[v0 + 4] = curr[1]
    positions[v0 + 5] = curr[2] + mz * off

    if (surface && rideCells && rideBases) {
      const onWall = plan ? isWallSquare(plan, curr[0] + half, curr[2] + half) : false
      const [rideCell, rideBase] = onWall
        ? [0, 0]
        : columnRideEntry(surface, columnIndexAt(surface, curr[0], curr[2], { skipWall: true }))
      rideCells[2 * i] = rideCell
      rideCells[2 * i + 1] = rideCell
      rideBases[2 * i] = rideBase
      rideBases[2 * i + 1] = rideBase
    }

    const j = (i + 1) % m
    const a = 2 * i
    const b = 2 * i + 1
    const c = 2 * j
    const d = 2 * j + 1
    indices.push(a, b, c, b, d, c)
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  if (rideCells && rideBases) {
    addColumnRideAttributes(geom, rideCells, rideBases)
  }
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

interface ClipEdge {
  ax: number
  ay: number
  nx: number
  ny: number
}

function clipPolygonToHalfPlane(poly: readonly [number, number][], edge: ClipEdge): [number, number][] {
  const out: [number, number][] = []
  const n = poly.length
  if (n === 0) return out

  const signedDist = (p: readonly [number, number]) => (p[0] - edge.ax) * edge.nx + (p[1] - edge.ay) * edge.ny
  const eps = -1e-7

  for (let i = 0; i < n; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % n]
    const da = signedDist(a)
    const db = signedDist(b)
    const inA = da >= eps
    const inB = db >= eps
    if (inA && inB) {
      out.push(b)
    } else if (inA && !inB) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    } else if (!inA && inB) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b)
    }
  }
  return out
}

interface PreparedOutline {
  edges: ClipEdge[]
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function prepareOutlineClip(outline: readonly [number, number][], offset = 0): PreparedOutline | null {
  if (outline.length < 3) return null
  const poly: [number, number][] = outline.map(([x, y]) => [x - offset, y - offset])
  if (poly.length > 1) {
    const first = poly[0]
    const last = poly[poly.length - 1]
    if (Math.hypot(last[0] - first[0], last[1] - first[1]) <= 1e-6) {
      poly.pop()
    }
  }
  if (poly.length < 3) return null

  let area2 = 0
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area2 += a[0] * b[1] - b[0] * a[1]
    if (a[0] < minX) minX = a[0]
    if (a[0] > maxX) maxX = a[0]
    if (a[1] < minY) minY = a[1]
    if (a[1] > maxY) maxY = a[1]
  }
  if (Math.abs(area2) < 1e-8) return null
  const windingSign = area2 > 0 ? 1 : -1

  const edges: ClipEdge[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const elen = Math.hypot(ex, ey)
    if (elen < 1e-8) continue
    edges.push({
      ax: a[0],
      ay: a[1],
      nx: (-ey * windingSign) / elen,
      ny: (ex * windingSign) / elen,
    })
  }
  if (edges.length < 3) return null
  return { edges, minX, maxX, minY, maxY }
}

function clipPolyToEdges(poly: readonly [number, number][], edges: readonly ClipEdge[]): [number, number][] | null {
  let clipped: [number, number][] = poly as [number, number][]
  for (const edge of edges) {
    clipped = clipPolygonToHalfPlane(clipped, edge)
    if (clipped.length < 3) return null
  }
  let clipArea2 = 0
  for (let i = 0; i < clipped.length; i++) {
    const a = clipped[i]
    const b = clipped[(i + 1) % clipped.length]
    clipArea2 += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(clipArea2) < 1e-10) return null
  return clipped
}

/**
 * Build flat spell-template fill geometry on each column's own top polygon (`sx >= 0`),
 * shrunk toward its centre by `inset` and clipped to the convex template outline.
 */
export function buildColumnFillGeometry(
  outline: readonly [number, number][],
  n: number,
  surface: ColumnSurface,
  lift = TEMPLATES.lift,
  inset = TEMPLATES.fillInset,
): THREE.BufferGeometry | null {
  if (n <= 0 || surface.cells.length === 0) return null
  const prepared = prepareOutlineClip(outline, n * 0.5)
  if (!prepared) return null

  const { edges, minX, maxX, minY: minZ, maxY: maxZ } = prepared
  const safeInset = Number.isFinite(inset) && inset > 0 ? inset : 0
  const fillLift = lift * FILL_LIFT_FACTOR
  const verts: number[] = []
  const rideCells: number[] = []
  const rideBases: number[] = []
  const indices: number[] = []

  for (let i = 0; i < surface.cells.length; i++) {
    const cell = surface.cells[i]
    if (cell.sx < 0 || cell.poly.length < 3) continue

    let cMinX = Infinity
    let cMaxX = -Infinity
    let cMinZ = Infinity
    let cMaxZ = -Infinity
    for (let p = 0; p < cell.poly.length; p++) {
      const [px, pz] = cell.poly[p]
      if (px < cMinX) cMinX = px
      if (px > cMaxX) cMaxX = px
      if (pz < cMinZ) cMinZ = pz
      if (pz > cMaxZ) cMaxZ = pz
    }
    if (cMaxX < minX || cMinX > maxX || cMaxZ < minZ || cMinZ > maxZ) continue

    const insetPoly: [number, number][] = safeInset > 0
      ? cell.poly.map(([px, pz]) => {
          const dx = cell.x - px
          const dz = cell.z - pz
          const dist = Math.hypot(dx, dz)
          if (dist <= 1e-12) return [px, pz]
          const scale = Math.min(safeInset, dist) / dist
          return [px + dx * scale, pz + dz * scale]
        })
      : cell.poly.map(([px, pz]) => [px, pz])

    const clipped = clipPolyToEdges(insetPoly, edges)
    if (!clipped) continue

    const [rideCell, rideBase] = columnRideEntry(surface, i)
    const wy = rideBase + fillLift
    const base = verts.length / 3
    for (const p of clipped) {
      verts.push(p[0], wy, p[1])
      rideCells.push(rideCell)
      rideBases.push(rideBase)
    }
    for (let k = 1; k < clipped.length - 1; k++) {
      indices.push(base, base + k, base + k + 1)
    }
  }

  if (indices.length === 0) return null
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  addColumnRideAttributes(geom, new Float32Array(rideCells), new Float32Array(rideBases))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

function buildFillGeometry(
  outline: readonly [number, number][],
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  lift: number,
  fillCell = TEMPLATES.fillCell,
): THREE.BufferGeometry | null {
  if (plan.n <= 0) return null
  const prepared = prepareOutlineClip(outline)
  if (!prepared) return null

  const { edges, minX, maxX, minY, maxY } = prepared
  const spanX = maxX - minX
  const spanY = maxY - minY
  const cellSize = Number.isFinite(fillCell) && fillCell > 0 ? fillCell : DEFAULT_FILL_CELL
  const stepX = Math.max(cellSize, spanX / MAX_FILL_CELLS_PER_AXIS)
  const stepY = Math.max(cellSize, spanY / MAX_FILL_CELLS_PER_AXIS)
  const startX = Math.floor(minX / stepX) * stepX
  const startY = Math.floor(minY / stepY) * stepY
  const cols = Math.ceil((maxX - startX) / stepX)
  const rows = Math.ceil((maxY - startY) / stepY)

  const n = plan.n
  const half = n * 0.5
  const fillLift = lift * FILL_LIFT_FACTOR
  const verts: number[] = []
  const indices: number[] = []

  for (let r = 0; r < rows; r++) {
    const cy0 = startY + r * stepY
    const cy1 = cy0 + stepY
    for (let c = 0; c < cols; c++) {
      const cx0 = startX + c * stepX
      const cx1 = cx0 + stepX
      const clipped = clipPolyToEdges(
        [
          [cx0, cy0],
          [cx1, cy0],
          [cx1, cy1],
          [cx0, cy1],
        ],
        edges,
      )
      if (!clipped) continue

      let sumX = 0
      let sumY = 0
      for (let i = 0; i < clipped.length; i++) {
        sumX += clipped[i][0]
        sumY += clipped[i][1]
      }

      const centerX = sumX / clipped.length
      const centerY = sumY / clipped.length
      const gx = Math.min(n - 1, Math.max(0, Math.floor(centerX)))
      const gy = Math.min(n - 1, Math.max(0, Math.floor(centerY)))
      const sq = plan.sq[gy * n + gx]
      const isStair = Boolean(sq?.stair && plan.stairRise)
      const flatH = surfaceHeightAt(plan, centerX, centerY)

      const base = verts.length / 3
      for (const p of clipped) {
        const wx = p[0] - half
        const wz = p[1] - half
        const wy =
          (isStair
            ? surfaceHeightAt(plan, p[0] + (centerX - p[0]) * 1e-5, p[1] + (centerY - p[1]) * 1e-5)
            : flatH) + fillLift
        verts.push(wx, wy, wz)
      }
      for (let k = 1; k < clipped.length - 1; k++) {
        indices.push(base, base + k, base + k + 1)
      }
    }
  }

  if (indices.length === 0) return null
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

function sameTemplate(a: SpellTemplate, b: SpellTemplate): boolean {
  return (
    a.id === b.id &&
    a.shape === b.shape &&
    a.size === b.size &&
    a.x === b.x &&
    a.y === b.y &&
    a.angle === b.angle
  )
}

interface TemplateEntry {
  template: SpellTemplate
  n: number
  plan: Plan
  surface: ColumnSurface | undefined
  group: THREE.Group
  geometries: THREE.BufferGeometry[]
  handleGroup: THREE.Group | null
  selectRing: THREE.Mesh | null
  handlePickables: THREE.Object3D[]
}

/** Three.js renderer for draped spell area templates and optional DM origin handles. */
export class Templates {
  readonly group = new THREE.Group()
  private readonly entries = new Map<string, TemplateEntry>()
  private readonly fillMat: THREE.MeshBasicMaterial
  private readonly strokeMat: THREE.MeshBasicMaterial
  private readonly handleDiscMat: THREE.MeshBasicMaterial
  private readonly handleRingMat: THREE.MeshBasicMaterial
  private readonly handleSelectMat: THREE.MeshBasicMaterial
  private readonly handleDiscGeom: THREE.CircleGeometry
  private readonly handleRingGeom: THREE.RingGeometry
  private readonly handleSelectGeom: THREE.RingGeometry
  private editable = false
  private selectedId: string | null = null
  private disposed = false

  constructor() {
    this.fillMat = new THREE.MeshBasicMaterial({
      color: srgbColor(TEMPLATES.fillColor),
      transparent: true,
      opacity: TEMPLATES.fillOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    applyColumnRideShader(this.fillMat)
    this.strokeMat = new THREE.MeshBasicMaterial({
      color: srgbColor(TEMPLATES.strokeColor),
      transparent: true,
      opacity: TEMPLATES.strokeOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    applyColumnRideShader(this.strokeMat)
    const handleColor = srgbColor(TEMPLATES.handleColor)
    this.handleDiscMat = new THREE.MeshBasicMaterial({
      color: handleColor,
      transparent: true,
      opacity: HANDLE_DISC_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    this.handleRingMat = new THREE.MeshBasicMaterial({
      color: handleColor,
      transparent: true,
      opacity: HANDLE_RING_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })
    this.handleSelectMat = new THREE.MeshBasicMaterial({
      color: handleColor,
      transparent: true,
      opacity: HANDLE_RING_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    })

    const innerR = TEMPLATES.handleRadius * HANDLE_DISC_SCALE
    this.handleDiscGeom = new THREE.CircleGeometry(innerR, HANDLE_SEGMENTS)
    this.handleDiscGeom.rotateX(-Math.PI * 0.5)
    this.handleRingGeom = new THREE.RingGeometry(innerR, TEMPLATES.handleRadius, HANDLE_SEGMENTS)
    this.handleRingGeom.rotateX(-Math.PI * 0.5)
    this.handleSelectGeom = new THREE.RingGeometry(
      TEMPLATES.handleRadius * HANDLE_SELECT_INNER,
      TEMPLATES.handleRadius * HANDLE_SELECT_OUTER,
      HANDLE_SEGMENTS,
    )
    this.handleSelectGeom.rotateX(-Math.PI * 0.5)
  }

  /** Sync active templates on the stage, updating by id without rebuilding unchanged ones. */
  setTemplates(
    list: readonly SpellTemplate[],
    n: number,
    plan: Plan,
    editable = false,
    surface?: ColumnSurface,
  ): void {
    if (this.disposed) return
    this.editable = editable

    const nextIds = new Set<string>()
    for (const t of list) {
      nextIds.add(t.id)
      const existing = this.entries.get(t.id)
      if (
        existing &&
        existing.n === n &&
        existing.plan === plan &&
        existing.surface === surface &&
        sameTemplate(existing.template, t)
      ) {
        this.syncHandle(existing, editable)
        continue
      }
      if (existing) {
        this.removeEntry(t.id, existing)
      }
      const entry = this.buildEntry(t, n, plan, editable, surface)
      this.entries.set(t.id, entry)
      this.group.add(entry.group)
    }

    for (const [id, entry] of this.entries) {
      if (!nextIds.has(id)) {
        this.removeEntry(id, entry)
      }
    }
  }

  /** Highlight the selected template handle, or pass null to clear. */
  setSelected(id: string | null): void {
    if (this.disposed) return
    this.selectedId = id
    for (const entry of this.entries.values()) {
      if (entry.selectRing) {
        entry.selectRing.visible = this.editable && entry.template.id === id
      }
    }
  }

  /** Raycast origin handles and return the hit template id, or null when none/not editable. */
  pickHandle(raycaster: THREE.Raycaster): string | null {
    if (this.disposed || !this.editable || this.entries.size === 0) return null
    const targets: THREE.Object3D[] = []
    for (const entry of this.entries.values()) {
      for (const obj of entry.handlePickables) targets.push(obj)
    }
    if (targets.length === 0) return null
    this.group.updateMatrixWorld(true)
    const hits = raycaster.intersectObjects(targets, false)
    for (const hit of hits) {
      const id = hit.object.userData.templateHandleId
      if (typeof id === 'string') return id
    }
    return null
  }

  /** Dispose all template geometries and shared materials. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const [id, entry] of this.entries) {
      this.removeEntry(id, entry)
    }
    this.entries.clear()
    this.group.clear()
    this.handleDiscGeom.dispose()
    this.handleRingGeom.dispose()
    this.handleSelectGeom.dispose()
    this.fillMat.dispose()
    this.strokeMat.dispose()
    this.handleDiscMat.dispose()
    this.handleRingMat.dispose()
    this.handleSelectMat.dispose()
  }

  private buildEntry(
    t: SpellTemplate,
    n: number,
    plan: Plan,
    editable: boolean,
    surface?: ColumnSurface,
  ): TemplateEntry {
    const entryGroup = new THREE.Group()
    entryGroup.name = `template:${t.id}`
    const geometries: THREE.BufferGeometry[] = []

    const outline = templateOutline(t, LINE_WIDTH_SQUARES, TEMPLATES.circleSegments)
    if (outline.length >= 3) {
      const fillGeom = surface
        ? buildColumnFillGeometry(outline, n, surface, TEMPLATES.lift, TEMPLATES.fillInset)
        : buildFillGeometry(outline, plan, TEMPLATES.lift, TEMPLATES.fillCell)
      if (fillGeom) {
        geometries.push(fillGeom)
        const fillMesh = new THREE.Mesh(fillGeom, this.fillMat)
        fillMesh.renderOrder = TEMPLATE_FILL_RENDER_ORDER
        fillMesh.userData.noGBuffer = true
        entryGroup.add(fillMesh)
      }

      const half = n * 0.5
      const heightAt = surface
        ? (sx: number, sy: number) => {
            const squareH = surfaceHeightAt(plan, sx, sy)
            if (isWallSquare(plan, sx, sy)) return squareH
            const colTop = columnTopAt(surface, sx - half, sy - half, { skipWall: true })
            // A tall neighbour (door jamb, wall edge) spilling over this square must not pull the stroke up.
            return colTop > squareH + STROKE_MAX_CLIMB ? squareH : colTop
          }
        : undefined
      const draped = drapeOutline(outline, plan, TEMPLATES.sampleStep, TEMPLATES.lift, heightAt)
      const ribbonGeom = buildRibbonGeometry(draped, TEMPLATES.ribbonWidth, surface, plan)
      if (ribbonGeom) {
        geometries.push(ribbonGeom)
        const strokeMesh = new THREE.Mesh(ribbonGeom, this.strokeMat)
        strokeMesh.renderOrder = TEMPLATE_STROKE_RENDER_ORDER
        strokeMesh.userData.noGBuffer = true
        entryGroup.add(strokeMesh)
      }
    }

    const entry: TemplateEntry = {
      template: { ...t },
      n,
      plan,
      surface,
      group: entryGroup,
      geometries,
      handleGroup: null,
      selectRing: null,
      handlePickables: [],
    }
    this.syncHandle(entry, editable)
    return entry
  }

  private syncHandle(entry: TemplateEntry, editable: boolean): void {
    if (!editable) {
      if (entry.handleGroup) {
        entry.group.remove(entry.handleGroup)
        entry.handleGroup.clear()
        entry.handleGroup = null
        entry.selectRing = null
        entry.handlePickables = []
      }
      return
    }

    if (!entry.handleGroup) {
      const { template, n, plan } = entry
      const half = n * 0.5
      const handleGroup = new THREE.Group()
      handleGroup.name = `template-handle:${template.id}`
      const hy =
        (entry.surface
          ? columnTopAt(entry.surface, template.x - half, template.y - half)
          : surfaceHeightAt(plan, template.x, template.y)) +
        TEMPLATES.lift +
        HANDLE_LIFT_EXTRA
      handleGroup.position.set(template.x - half, hy, template.y - half)

      const disc = new THREE.Mesh(this.handleDiscGeom, this.handleDiscMat)
      disc.renderOrder = TEMPLATE_HANDLE_RENDER_ORDER
      disc.userData.noGBuffer = true
      disc.userData.templateHandleId = template.id

      const ring = new THREE.Mesh(this.handleRingGeom, this.handleRingMat)
      ring.renderOrder = TEMPLATE_HANDLE_RENDER_ORDER
      ring.userData.noGBuffer = true
      ring.userData.templateHandleId = template.id

      const selectRing = new THREE.Mesh(this.handleSelectGeom, this.handleSelectMat)
      selectRing.renderOrder = TEMPLATE_HANDLE_RENDER_ORDER
      selectRing.userData.noGBuffer = true
      selectRing.visible = template.id === this.selectedId

      handleGroup.add(disc, ring, selectRing)
      entry.group.add(handleGroup)
      entry.handleGroup = handleGroup
      entry.selectRing = selectRing
      entry.handlePickables = [disc, ring]
    } else if (entry.selectRing) {
      entry.selectRing.visible = entry.template.id === this.selectedId
    }
  }

  private removeEntry(id: string, entry: TemplateEntry): void {
    this.group.remove(entry.group)
    entry.group.clear()
    for (const g of entry.geometries) g.dispose()
    entry.geometries.length = 0
    entry.handleGroup = null
    entry.selectRing = null
    entry.handlePickables = []
    this.entries.delete(id)
  }
}
