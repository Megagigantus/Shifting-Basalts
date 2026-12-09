// Public map area overlays (rule zones such as golden meadow, shattered stone,
// Blinding Zenith, Total Umbra, mirrors, tracks, portals, raised sections, pits,
// and chasms) draped onto column tops matching the 2D battle map's look.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { artUrl, type ArtKind } from '../../art'
import { areaArtOf } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { addColumnRideAttributes, applyColumnRideShader } from './columnRide'
import { columnIndexAt, columnRideEntry, isWallSquare, surfaceHeightAt, type ColumnSurface } from './templates'

export type RgbColor = [number, number, number]

export interface ZoneStyle {
  outline?: RgbColor
  outlineOpacity?: number
  /** Width of this kind's outline ribbon in squares; the top-level outlineWidth when absent (raised sections use a thin gold line). */
  outlineWidth?: number
  fill?: RgbColor
  fillOpacity?: number
  art?: true
  soft?: true
  outside?: true
  shape?: 'rect' | 'ellipse'
  /** Sunken area (a pit): the fill also paints its dropped squares, at their lowered height, so the pit reads darker and lower. */
  sunk?: true
  /**
   * Raised area: a soft dark contact shadow on the floor round its base, `width` squares wide and `opacity` dark at the
   * foot, fading outward, so the height reads from above.
   */
  baseShadow?: {
    width: number
    opacity: number
    color: RgbColor
    /**
     * Round 4: a drop shadow that is widest and darkest on the sides facing `dir` (plan x east, y south; e.g. [1, 1] is the south
     * and east sides), `boost` times wider there, and `fade` (0 to 1) lighter on the sides facing away, so height reads from above.
     */
    bias?: { dir: [number, number]; boost: number; fade: number }
  }
  /**
   * Raised area: a soft additive glow just inside its outline, `width` squares wide and `opacity` bright at the outline,
   * fading inward, so the raised top reads as a lit plate from straight above.
   */
  edgeGlow?: { width: number; opacity: number; color: RgbColor }
}

export interface ZonesConfig {
  lift: number
  outlineWidth: number
  softEdge: number
  fadeSeconds: number
  renderOrder: number
  default: ZoneStyle
  kinds: Record<string, ZoneStyle>
}

export const ZONES = map3dData.zones as unknown as ZonesConfig

export interface ZoneBox {
  x: number
  y: number
  w: number
  h: number
}

export interface ZoneSquare {
  x: number
  y: number
}

export interface ZoneOutlinePath {
  points: [number, number][]
  closed: boolean
}

export interface ZoneSpec {
  kind: string
  style: ZoneStyle
  box: ZoneBox
  fillSquares: ZoneSquare[]
  outline: [number, number][]
  outlinePaths: ZoneOutlinePath[]
}

export interface ZonesOptions {
  onLoad?: () => void
}

/** Plan square kinds a zone fill paints (walkable stone); walls, blocks, voids and drops stay bare. */
const ZONE_FILL_KINDS: ReadonlySet<string> = new Set(['floor', 'door', 'entry'])
/** A sunken zone (a pit) also paints its dropped squares. */
const ZONE_FILL_SUNK_KINDS: ReadonlySet<string> = new Set(['floor', 'door', 'entry', 'drop'])
const BASE_SHADOW_LIFT_FACTOR = 1.2
const BASE_SHADOW_PROBE = 0.02
const BASE_SHADOW_RENDER_STEP = 1
const ELLIPSE_SEGMENTS = 32
const OUTLINE_SAMPLE_STEP = 0.25
const SOFT_GRID_POINTS = 4
const OUTLINE_LIFT_FACTOR = 1.5
const OUTLINE_COLUMN_EPSILON = 0.005
/** Largest step up an outline takes onto a neighbouring column; taller columns are jambs or wall edges. */
const OUTLINE_MAX_CLIMB = 0.6
const OBSTACLE_KINDS: ReadonlySet<string> = new Set(['wall', 'block'])

function isObstacleSquare(plan: Pick<Plan, 'n' | 'sq'>, sx: number, sy: number): boolean {
  const { n, sq } = plan
  if (n <= 0 || sq.length === 0) return false
  const gx = Math.min(n - 1, Math.max(0, Math.floor(sx)))
  const gy = Math.min(n - 1, Math.max(0, Math.floor(sy)))
  return OBSTACLE_KINDS.has(sq[gy * n + gx]?.kind ?? '')
}
const MAX_MITER_SCALE = 2.5
const MIN_MITER_DOT = 0.35
const INWARD_NUDGE = 1e-5

interface ClipEdge {
  ax: number
  ay: number
  nx: number
  ny: number
}

interface MaterialEntry {
  mat: THREE.MeshBasicMaterial
  baseOpacity: number
}

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function resolveZoneStyle(kind: string): ZoneStyle {
  const kindEntry = Object.hasOwn(ZONES.kinds, kind) ? ZONES.kinds[kind] : undefined
  return kindEntry ? { ...ZONES.default, ...kindEntry } : { ...ZONES.default }
}

function ellipsePoints(box: ZoneBox): [number, number][] {
  const cx = box.x + box.w * 0.5
  const cy = box.y + box.h * 0.5
  const rx = box.w * 0.5
  const ry = box.h * 0.5
  const pts: [number, number][] = []
  for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
    const theta = (i / ELLIPSE_SEGMENTS) * Math.PI * 2
    pts.push([cx + rx * Math.cos(theta), cy + ry * Math.sin(theta)])
  }
  return pts
}

// Unit edge directions in square space (+x right, +y down) with the covered square on the right:
// 0 = +x (top edge), 1 = +y (right edge), 2 = -x (bottom edge), 3 = -y (left edge).
type EdgeDir = 0 | 1 | 2 | 3

interface UnitEdge {
  ax: number
  ay: number
  bx: number
  by: number
  dir: EdgeDir
}

function isCollinearForward(
  a: readonly [number, number],
  b: readonly [number, number],
  c: readonly [number, number],
): boolean {
  const dx1 = b[0] - a[0]
  const dy1 = b[1] - a[1]
  const dx2 = c[0] - b[0]
  const dy2 = c[1] - b[1]
  return dx1 * dy2 - dy1 * dx2 === 0 && dx1 * dx2 + dy1 * dy2 > 0
}

function mergeCollinearPoints(raw: readonly [number, number][], closed: boolean): [number, number][] {
  if (closed) {
    const pts = raw.slice(0, -1)
    if (pts.length < 3) return pts.map((p) => [p[0], p[1]])
    const out: [number, number][] = []
    const m = pts.length
    for (let i = 0; i < m; i++) {
      const prev = pts[(i - 1 + m) % m]
      const curr = pts[i]
      const next = pts[(i + 1) % m]
      if (!isCollinearForward(prev, curr, next)) {
        out.push([curr[0], curr[1]])
      }
    }
    return out
  }

  if (raw.length < 2) return raw.map((p) => [p[0], p[1]])
  const out: [number, number][] = [[raw[0][0], raw[0][1]]]
  for (let i = 1; i < raw.length - 1; i++) {
    if (!isCollinearForward(out[out.length - 1], raw[i], raw[i + 1])) {
      out.push([raw[i][0], raw[i][1]])
    }
  }
  const last = raw[raw.length - 1]
  out.push([last[0], last[1]])
  return out
}

function collectBoundaryEdges(
  covered: ReadonlySet<number>,
  n: number,
  holes: ReadonlySet<string>,
): UnitEdge[] {
  const edges: UnitEdge[] = []
  for (const sqKey of covered) {
    const ax = sqKey % n
    const ay = (sqKey - ax) / n
    const aHole = holes.has(`${ax},${ay}`)

    const checkNeighbour = (
      bx: number,
      by: number,
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      dir: EdgeDir,
    ) => {
      const inBounds = bx >= 0 && bx < n && by >= 0 && by < n
      if (inBounds && covered.has(by * n + bx)) return
      if (inBounds && aHole && holes.has(`${bx},${by}`)) return
      edges.push({ ax: x0, ay: y0, bx: x1, by: y1, dir })
    }

    checkNeighbour(ax, ay - 1, ax, ay, ax + 1, ay, 0)
    checkNeighbour(ax + 1, ay, ax + 1, ay, ax + 1, ay + 1, 1)
    checkNeighbour(ax, ay + 1, ax + 1, ay + 1, ax, ay + 1, 2)
    checkNeighbour(ax - 1, ay, ax, ay + 1, ax, ay, 3)
  }
  return edges
}

function chainBoundaryEdges(edges: readonly UnitEdge[], n: number): ZoneOutlinePath[] {
  if (edges.length === 0) return []
  const stride = n + 1
  const outEdges = new Map<number, UnitEdge[]>()
  const outCount = new Map<number, number>()
  const inCount = new Map<number, number>()

  for (const edge of edges) {
    const aKey = edge.ay * stride + edge.ax
    const bKey = edge.by * stride + edge.bx
    let list = outEdges.get(aKey)
    if (!list) {
      list = []
      outEdges.set(aKey, list)
    }
    list.push(edge)
    outCount.set(aKey, (outCount.get(aKey) ?? 0) + 1)
    inCount.set(bKey, (inCount.get(bKey) ?? 0) + 1)
  }

  for (const list of outEdges.values()) {
    list.sort((a, b) => a.dir - b.dir)
  }

  // Vertex keys y * (n + 1) + x sort naturally by lowest y, then lowest x.
  const startKeys = Array.from(outEdges.keys()).sort((a, b) => a - b)

  const takeNextEdge = (vKey: number, prevDir: EdgeDir | null): UnitEdge | null => {
    const list = outEdges.get(vKey)
    if (!list || list.length === 0) return null
    let idx = 0
    if (prevDir !== null) {
      // Prefer straight, then turning right (keeps covered side on the inside of the turn), then left.
      const order: EdgeDir[] = [
        prevDir,
        ((prevDir + 1) % 4) as EdgeDir,
        ((prevDir + 3) % 4) as EdgeDir,
        ((prevDir + 2) % 4) as EdgeDir,
      ]
      idx = -1
      for (const d of order) {
        const found = list.findIndex((e) => e.dir === d)
        if (found >= 0) {
          idx = found
          break
        }
      }
      if (idx < 0) idx = 0
    }
    const [edge] = list.splice(idx, 1)
    const aKey = edge.ay * stride + edge.ax
    const bKey = edge.by * stride + edge.bx
    outCount.set(aKey, (outCount.get(aKey) ?? 1) - 1)
    inCount.set(bKey, (inCount.get(bKey) ?? 1) - 1)
    return edge
  }

  const traceFrom = (startKey: number): ZoneOutlinePath => {
    const sx = startKey % stride
    const sy = (startKey - sx) / stride
    const raw: [number, number][] = [[sx, sy]]
    let currKey = startKey
    let prevDir: EdgeDir | null = null
    let closed = false

    while (true) {
      const edge = takeNextEdge(currKey, prevDir)
      if (!edge) break
      raw.push([edge.bx, edge.by])
      prevDir = edge.dir
      currKey = edge.by * stride + edge.bx
      if (currKey === startKey) {
        closed = true
        break
      }
    }

    return { points: mergeCollinearPoints(raw, closed), closed }
  }

  const paths: ZoneOutlinePath[] = []

  // Open chains first (vertices with more outgoing than incoming edges).
  while (true) {
    const openStart = startKeys.find((k) => (outCount.get(k) ?? 0) > (inCount.get(k) ?? 0))
    if (openStart === undefined) break
    const path = traceFrom(openStart)
    if (path.points.length >= (path.closed ? 3 : 2)) {
      paths.push(path)
    }
  }

  // Remaining edges all have balanced in/out degree and form closed loops.
  for (const k of startKeys) {
    while ((outCount.get(k) ?? 0) > 0) {
      const path = traceFrom(k)
      if (path.points.length >= (path.closed ? 3 : 2)) {
        paths.push(path)
      }
    }
  }

  return paths
}

/**
 * Compute pure layout specs for the public map areas of the look (already the current phase), clamping boxes to the map,
 * skipping wall and hole squares, and resolving styles, fill squares, and outlines.
 */
export function zoneLayout(
  plan: Pick<Plan, 'n' | 'sq'>,
  holes: ReadonlySet<string>,
  areas: readonly RoomLook['areas'][number][],
): ZoneSpec[] {
  const { n, sq } = plan
  if (n <= 0 || sq.length === 0 || areas.length === 0) return []

  const specs: ZoneSpec[] = []
  const wholeGroups = new Map<string, { firstIdx: number; covered: Set<number> }>()

  for (const area of areas) {
    if (
      !Number.isFinite(area.x) ||
      !Number.isFinite(area.y) ||
      !Number.isFinite(area.w) ||
      !Number.isFinite(area.h)
    ) {
      continue
    }

    const x0 = Math.max(0, area.x)
    const y0 = Math.max(0, area.y)
    const x1 = Math.min(n, area.x + area.w)
    const y1 = Math.min(n, area.y + area.h)
    if (x1 <= x0 || y1 <= y0) continue

    const box: ZoneBox = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
    const style = resolveZoneStyle(area.kind)

    const hasFill = Boolean((style.fill && (style.fillOpacity ?? 0) > 0) || style.art)
    const fillKinds = style.sunk ? ZONE_FILL_SUNK_KINDS : ZONE_FILL_KINDS
    const fillSquares: ZoneSquare[] = []
    if (hasFill) {
      if (style.outside) {
        for (let gy = 0; gy < n; gy++) {
          for (let gx = 0; gx < n; gx++) {
            const insideBox = gx + 0.5 >= x0 && gx + 0.5 < x1 && gy + 0.5 >= y0 && gy + 0.5 < y1
            if (insideBox) continue
            if (holes.has(`${gx},${gy}`)) continue
            const s = sq[gy * n + gx]
            if (!s || !fillKinds.has(s.kind)) continue
            fillSquares.push({ x: gx, y: gy })
          }
        }
      } else {
        const gxStart = Math.max(0, Math.floor(x0))
        const gxEnd = Math.min(n - 1, Math.ceil(x1) - 1)
        const gyStart = Math.max(0, Math.floor(y0))
        const gyEnd = Math.min(n - 1, Math.ceil(y1) - 1)
        for (let gy = gyStart; gy <= gyEnd; gy++) {
          for (let gx = gxStart; gx <= gxEnd; gx++) {
            const insideBox = gx + 0.5 >= x0 && gx + 0.5 < x1 && gy + 0.5 >= y0 && gy + 0.5 < y1
            if (!insideBox) continue
            if (holes.has(`${gx},${gy}`)) continue
            const s = sq[gy * n + gx]
            if (!s || !fillKinds.has(s.kind)) continue
            fillSquares.push({ x: gx, y: gy })
          }
        }
      }
    }

    const hasOutline = Boolean(style.outline && (style.outlineOpacity ?? 0) > 0)
    const outline: [number, number][] = !hasOutline
      ? []
      : style.shape === 'ellipse'
        ? ellipsePoints(box)
        : [
            [x0, y0],
            [x1, y0],
            [x1, y1],
            [x0, y1],
          ]

    const isWholeRect =
      hasOutline &&
      style.shape !== 'ellipse' &&
      Number.isInteger(x0) &&
      Number.isInteger(y0) &&
      Number.isInteger(x1) &&
      Number.isInteger(y1)

    const outlinePaths: ZoneOutlinePath[] =
      !isWholeRect && outline.length >= 3 ? [{ points: outline, closed: true }] : []

    const specIdx = specs.length
    specs.push({
      kind: area.kind,
      style,
      box,
      fillSquares,
      outline,
      outlinePaths,
    })

    if (isWholeRect) {
      let group = wholeGroups.get(area.kind)
      if (!group) {
        group = { firstIdx: specIdx, covered: new Set<number>() }
        wholeGroups.set(area.kind, group)
      }
      for (let gy = y0; gy < y1; gy++) {
        for (let gx = x0; gx < x1; gx++) {
          group.covered.add(gy * n + gx)
        }
      }
    }
  }

  for (const group of wholeGroups.values()) {
    const edges = collectBoundaryEdges(group.covered, n, holes)
    specs[group.firstIdx].outlinePaths = chainBoundaryEdges(edges, n)
  }

  return specs
}

function softAlpha(sx: number, sy: number, box: ZoneBox, softEdge: number): number {
  if (softEdge <= 0) return 1
  const d = Math.min(sx - box.x, box.x + box.w - sx, sy - box.y, box.y + box.h - sy)
  if (d <= 0) return 0
  if (d >= softEdge) return 1
  return d / softEdge
}

function resolveAreaArtUrl(art: string): string | null {
  const colon = art.indexOf(':')
  if (colon <= 0) return null
  const folder = art.slice(0, colon) as ArtKind
  const file = art.slice(colon + 1)
  return artUrl(folder, file)
}

function clipPolygonToHalfPlane(poly: readonly [number, number][], edge: ClipEdge): [number, number][] {
  const out: [number, number][] = []
  const count = poly.length
  if (count === 0) return out

  const signedDist = (p: readonly [number, number]) => (p[0] - edge.ax) * edge.nx + (p[1] - edge.ay) * edge.ny
  const eps = -1e-7

  for (let i = 0; i < count; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % count]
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

function ellipseClipEdges(box: ZoneBox): ClipEdge[] {
  const poly = ellipsePoints(box)
  const edges: ClipEdge[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const len = Math.hypot(ex, ey)
    if (len < 1e-8) continue
    edges.push({
      ax: a[0],
      ay: a[1],
      nx: -ey / len,
      ny: ex / len,
    })
  }
  return edges
}

function pushVertexAttributes(
  sx: number,
  sy: number,
  y: number,
  half: number,
  box: ZoneBox,
  uvTileSquares: number | null,
  isSoft: boolean,
  positions: number[],
  uvs: number[],
  colors: number[],
  surface?: ColumnSurface,
  rideCells?: number[],
  rideBases?: number[],
): void {
  const wx = sx - half
  const wz = sy - half
  positions.push(wx, y, wz)
  if (uvTileSquares !== null) {
    if (uvTileSquares > 0) {
      uvs.push((sx - box.x) / uvTileSquares, 1 - (sy - box.y) / uvTileSquares)
    } else {
      uvs.push(box.w > 0 ? (sx - box.x) / box.w : 0, box.h > 0 ? 1 - (sy - box.y) / box.h : 0)
    }
  }
  if (isSoft) {
    colors.push(1, 1, 1, softAlpha(sx, sy, box, ZONES.softEdge))
  }
  if (surface && rideCells && rideBases) {
    const [rideCell, rideBase] = columnRideEntry(surface, columnIndexAt(surface, wx, wz))
    rideCells.push(rideCell)
    rideBases.push(rideBase)
  }
}

/**
 * Build merged flat fill geometry for a zone spec.
 * `uvTileSquares`: null = no UVs, 0 = stretched over box, >0 = tiled every N squares.
 */
function buildFillGeometry(
  spec: ZoneSpec,
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  uvTileSquares: number | null,
  surface?: ColumnSurface,
): THREE.BufferGeometry | null {
  if (spec.fillSquares.length === 0) return null

  const half = plan.n * 0.5
  const box = spec.box
  const isSoft = Boolean(spec.style.soft)
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const rideCells: number[] = []
  const rideBases: number[] = []
  const indices: number[] = []

  if (spec.style.shape === 'ellipse') {
    const edges = ellipseClipEdges(box)
    for (const sq of spec.fillSquares) {
      let clipped: [number, number][] = [
        [sq.x, sq.y],
        [sq.x + 1, sq.y],
        [sq.x + 1, sq.y + 1],
        [sq.x, sq.y + 1],
      ]
      for (const edge of edges) {
        clipped = clipPolygonToHalfPlane(clipped, edge)
        if (clipped.length < 3) break
      }
      if (clipped.length < 3) continue

      const y = surfaceHeightAt(plan, sq.x + 0.5, sq.y + 0.5) + ZONES.lift
      const base = positions.length / 3
      for (const p of clipped) {
        pushVertexAttributes(
          p[0],
          p[1],
          y,
          half,
          box,
          uvTileSquares,
          isSoft,
          positions,
          uvs,
          colors,
          surface,
          rideCells,
          rideBases,
        )
      }
      for (let k = 1; k < clipped.length - 1; k++) {
        indices.push(base, base + k, base + k + 1)
      }
    }
  } else {
    const grid = isSoft ? SOFT_GRID_POINTS : 2
    for (const sq of spec.fillSquares) {
      const y = surfaceHeightAt(plan, sq.x + 0.5, sq.y + 0.5) + ZONES.lift
      const base = positions.length / 3
      for (let iy = 0; iy < grid; iy++) {
        const sy = sq.y + iy / (grid - 1)
        for (let ix = 0; ix < grid; ix++) {
          const sx = sq.x + ix / (grid - 1)
          pushVertexAttributes(
            sx,
            sy,
            y,
            half,
            box,
            uvTileSquares,
            isSoft,
            positions,
            uvs,
            colors,
            surface,
            rideCells,
            rideBases,
          )
        }
      }
      for (let iy = 0; iy < grid - 1; iy++) {
        for (let ix = 0; ix < grid - 1; ix++) {
          const a = base + iy * grid + ix
          const b = a + 1
          const c = a + grid
          const d = c + 1
          indices.push(a, c, b, b, c, d)
        }
      }
    }
  }

  if (indices.length === 0) return null
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  if (uvTileSquares !== null) {
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  }
  if (isSoft) {
    geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  }
  if (surface) {
    addColumnRideAttributes(geom, new Float32Array(rideCells), new Float32Array(rideBases))
  }
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

function drapeClosedOutline(
  outline: readonly [number, number][],
  closed: boolean,
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  surface?: ColumnSurface,
): [number, number, number][] {
  if (outline.length < (closed ? 3 : 2)) return []
  const half = plan.n * 0.5
  const lift = ZONES.lift * OUTLINE_LIFT_FACTOR
  const out: [number, number, number][] = []
  const segCount = closed ? outline.length : outline.length - 1

  for (let i = 0; i < segCount; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dist = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(dist / OUTLINE_SAMPLE_STEP))
    const endS = !closed && i === segCount - 1 ? steps : steps - 1
    const tx = dist > 1e-8 ? dx / dist : 0
    const ty = dist > 1e-8 ? dy / dist : 0
    // Right-hand normal (-ty, tx) points to the covered side for clockwise/merged outlines.
    const nx = -ty
    const ny = tx
    const endNudgeT = dist > 1e-8 ? Math.min(0.25, INWARD_NUDGE / dist) : 0

    for (let s = 0; s <= endS; s++) {
      const t = s / steps
      const sx = a[0] + dx * t
      const sy = a[1] + dy * t
      // Sit on the higher side of the edge, so a pit or chasm rim keeps its outline at floor level
      // and a raised section keeps it on its top.
      const tProbe = s === 0 ? endNudgeT : s === steps ? 1 - endNudgeT : t
      const px = a[0] + dx * tProbe
      const py = a[1] + dy * tProbe
      const inside = surfaceHeightAt(plan, px + nx * INWARD_NUDGE, py + ny * INWARD_NUDGE)
      const ox = px - nx * INWARD_NUDGE
      const oy = py - ny * INWARD_NUDGE
      // Walls and blocks beside an area are obstacles, not ground the outline should climb onto.
      const outside = isObstacleSquare(plan, ox, oy) ? inside : surfaceHeightAt(plan, ox, oy)
      const wx = sx - half
      const wz = sy - half
      let baseH = Math.max(inside, outside)
      if (surface && !isWallSquare(plan, sx, sy)) {
        const colIdx = columnIndexAt(surface, wx, wz, { skipWall: true })
        if (colIdx >= 0) {
          const top = surface.tops[colIdx]
          const colTop = Number.isFinite(top) ? top : 0
          // A tall neighbour (door jamb, wall edge) spilling over the edge must not pull the outline up.
          if (colTop <= baseH + OUTLINE_MAX_CLIMB) baseH = Math.max(baseH, colTop + OUTLINE_COLUMN_EPSILON)
        }
      }
      const wy = baseH + lift
      out.push([wx, wy, wz])
    }
  }
  return out
}

/**
 * A soft dark strip on the floor just outside each closed outline: full `opacity` at the foot of the area, fading to nothing
 * `width` squares out, at the floor height of the stone it lies on. Outlines run with the covered square on their right, so
 * outside is their left.
 */
function buildBaseShadowGeometry(
  paths: readonly ZoneOutlinePath[],
  width: number,
  opacity: number,
  color: RgbColor,
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  surface?: ColumnSurface,
  opts?: { inside?: boolean; bias?: { dir: [number, number]; boost: number; fade: number } },
): THREE.BufferGeometry | null {
  if (width <= 0 || opacity <= 0) return null
  // `inside` lays the strip just inside the outline (the area's own top) instead of outside it.
  const sign = opts?.inside ? -1 : 1
  const bias = opts?.inside ? undefined : opts?.bias
  const biasLen = bias ? Math.hypot(bias.dir[0], bias.dir[1]) || 1 : 1
  const half = plan.n * 0.5
  const rgb = srgbColor(color)
  const positions: number[] = []
  const colors: number[] = []
  const rideCells: number[] = []
  const rideBases: number[] = []
  const indices: number[] = []
  const lift = ZONES.lift * BASE_SHADOW_LIFT_FACTOR

  for (const path of paths) {
    if (!path.closed || path.points.length < 3) continue
    // Sample each edge so the strip follows height changes along it.
    const pts: [number, number][] = []
    const m0 = path.points.length
    for (let i = 0; i < m0; i++) {
      const a = path.points[i]
      const b = path.points[(i + 1) % m0]
      const dist = Math.hypot(b[0] - a[0], b[1] - a[1])
      const steps = Math.max(1, Math.ceil(dist / OUTLINE_SAMPLE_STEP))
      for (let s = 0; s < steps; s++) {
        const t = s / steps
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    }
    const m = pts.length
    const base = positions.length / 3
    for (let i = 0; i < m; i++) {
      const prev = pts[(i - 1 + m) % m]
      const curr = pts[i]
      const next = pts[(i + 1) % m]
      let t1x = curr[0] - prev[0]
      let t1y = curr[1] - prev[1]
      const l1 = Math.hypot(t1x, t1y) || 1
      t1x /= l1
      t1y /= l1
      let t2x = next[0] - curr[0]
      let t2y = next[1] - curr[1]
      const l2 = Math.hypot(t2x, t2y) || 1
      t2x /= l2
      t2y /= l2
      // Outward (left of travel) normals of both edges, then their mitred average.
      let ox = t1y + t2y
      let oy = -t1x - t2x
      const ol = Math.hypot(ox, oy)
      if (ol < 1e-6) {
        ox = t2y
        oy = -t2x
      } else {
        ox /= ol
        oy /= ol
      }
      const dot = ox * t2y + oy * -t2x
      const miter = Math.min(MAX_MITER_SCALE, 1 / Math.max(MIN_MITER_DOT, dot))
      // How strongly this part of the outline faces the bias direction (0 to 1): wider and darker there.
      const facing = bias ? Math.max(0, (ox * bias.dir[0] + oy * bias.dir[1]) / biasLen) : 0
      const stripWidth = bias ? width * (1 + bias.boost * facing) : width
      const stripAlpha = bias ? opacity * (1 - bias.fade * (1 - facing)) : opacity
      ox *= sign
      oy *= sign
      // Walls and blocks beside the area are not ground: the strip stays at their base, hidden in the stone.
      const groundAt = (sx: number, sy: number): number => {
        const gx = Math.min(plan.n - 1, Math.max(0, Math.floor(sx)))
        const gy = Math.min(plan.n - 1, Math.max(0, Math.floor(sy)))
        return isObstacleSquare(plan, sx, sy) ? (plan.sq[gy * plan.n + gx]?.h ?? 0) : surfaceHeightAt(plan, sx, sy)
      }
      const innerY = groundAt(curr[0] + ox * BASE_SHADOW_PROBE, curr[1] + oy * BASE_SHADOW_PROBE)
      const outerX = curr[0] + ox * stripWidth * miter
      const outerY = curr[1] + oy * stripWidth * miter
      const outerH = groundAt(outerX, outerY)
      positions.push(curr[0] - half, innerY + lift, curr[1] - half, outerX - half, outerH + lift, outerY - half)
      colors.push(rgb.r, rgb.g, rgb.b, stripAlpha, rgb.r, rgb.g, rgb.b, 0)
      if (surface) {
        // The strip lies on the floor outside the area, so it rides the floor columns there.
        for (const [wx, wz] of [
          [curr[0] - half, curr[1] - half],
          [outerX - half, outerY - half],
        ] as const) {
          const [cell, baseH] = columnRideEntry(surface, columnIndexAt(surface, wx, wz, { skipWall: true }))
          rideCells.push(cell)
          rideBases.push(baseH)
        }
      }
    }
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const a = base + 2 * i
      const c = base + 2 * j
      indices.push(a, a + 1, c, a + 1, c + 1, c)
    }
  }
  if (indices.length === 0) return null
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  if (surface) addColumnRideAttributes(geom, new Float32Array(rideCells), new Float32Array(rideBases))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

function buildRibbonGeometry(
  draped: readonly [number, number, number][],
  width: number,
  closed: boolean,
  plan: Pick<Plan, 'n' | 'sq'>,
  surface?: ColumnSurface,
): THREE.BufferGeometry | null {
  if (draped.length < (closed ? 3 : 2) || width <= 0) return null
  const pts: [number, number, number][] = []
  for (const p of draped) {
    const prev = pts[pts.length - 1]
    if (!prev || Math.hypot(p[0] - prev[0], p[2] - prev[2]) > 1e-6) {
      pts.push(p)
    }
  }
  if (closed && pts.length > 1) {
    const first = pts[0]
    const last = pts[pts.length - 1]
    if (Math.hypot(last[0] - first[0], last[2] - first[2]) <= 1e-6) {
      pts.pop()
    }
  }
  const m = pts.length
  if (m < (closed ? 3 : 2)) return null

  const positions = new Float32Array(m * 2 * 3)
  const rideCells = surface ? new Float32Array(m * 2) : null
  const rideBases = surface ? new Float32Array(m * 2) : null
  const indices: number[] = []
  const halfW = width * 0.5
  const half = plan.n * 0.5

  for (let i = 0; i < m; i++) {
    const curr = pts[i]
    let mx: number
    let mz: number
    let off = halfW

    if (!closed && i === 0) {
      const next = pts[1]
      const tx = next[0] - curr[0]
      const tz = next[2] - curr[2]
      const l = Math.hypot(tx, tz) || 1
      mx = -tz / l
      mz = tx / l
    } else if (!closed && i === m - 1) {
      const prev = pts[m - 2]
      const tx = curr[0] - prev[0]
      const tz = curr[2] - prev[2]
      const l = Math.hypot(tx, tz) || 1
      mx = -tz / l
      mz = tx / l
    } else {
      const prev = pts[(i - 1 + m) % m]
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

      mx = nx1 + nx2
      mz = nz1 + nz2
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
      off = halfW * miter
    }

    const v0 = i * 6
    const x0 = curr[0] - mx * off
    const z0 = curr[2] - mz * off
    const x1 = curr[0] + mx * off
    const z1 = curr[2] + mz * off
    positions[v0] = x0
    positions[v0 + 1] = curr[1]
    positions[v0 + 2] = z0
    positions[v0 + 3] = x1
    positions[v0 + 4] = curr[1]
    positions[v0 + 5] = z1

    if (surface && rideCells && rideBases) {
      if (isWallSquare(plan, curr[0] + half, curr[2] + half)) {
        rideCells[2 * i] = 0
        rideBases[2 * i] = 0
        rideCells[2 * i + 1] = 0
        rideBases[2 * i + 1] = 0
      } else {
        const [c0, b0] = columnRideEntry(surface, columnIndexAt(surface, x0, z0, { skipWall: true }))
        const [c1, b1] = columnRideEntry(surface, columnIndexAt(surface, x1, z1, { skipWall: true }))
        rideCells[2 * i] = c0
        rideBases[2 * i] = b0
        rideCells[2 * i + 1] = c1
        rideBases[2 * i + 1] = b1
      }
    }

    if (closed || i < m - 1) {
      const j = (i + 1) % m
      const a = 2 * i
      const b = 2 * i + 1
      const c = 2 * j
      const d = 2 * j + 1
      indices.push(a, b, c, b, d, c)
    }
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

/** Three.js renderer for public map area fills, soft-edged art overlays, and draped outlines. */
export class Zones {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private readonly textures: THREE.Texture[] = []
  private readonly materialEntries: MaterialEntry[] = []
  private opacityScale = 1
  private disposed = false

  constructor(
    specs: readonly ZoneSpec[],
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    opts?: ZonesOptions,
    surface?: ColumnSurface,
  ) {
    if (specs.length === 0) return

    // TextureLoader uses HTML Image elements via document; guard for non-DOM test environments.
    const loader = typeof document !== 'undefined' ? new THREE.TextureLoader() : null

    for (const spec of specs) {
      if (spec.fillSquares.length > 0) {
        const artCfg = spec.style.art ? areaArtOf(spec.kind) : undefined
        const artAssetUrl = artCfg ? resolveAreaArtUrl(artCfg.art) : null
        const tileArt = Boolean(artCfg?.tile)
        const uvTileSquares =
          artAssetUrl !== null
            ? tileArt
              ? artCfg?.tileSquares && artCfg.tileSquares > 0
                ? artCfg.tileSquares
                : 2
              : 0
            : null

        const fillGeom = buildFillGeometry(spec, plan, uvTileSquares, surface)
        if (fillGeom) {
          this.geometries.push(fillGeom)
          const fillColor = spec.style.fill ?? [1, 1, 1]
          const plainOpacity = spec.style.fillOpacity ?? 1
          const mat = new THREE.MeshBasicMaterial({
            color: srgbColor(fillColor),
            transparent: true,
            opacity: plainOpacity * this.opacityScale,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
            vertexColors: Boolean(spec.style.soft),
          })
          if (surface) applyColumnRideShader(mat)
          const entry: MaterialEntry = { mat, baseOpacity: plainOpacity }
          this.materials.push(mat)
          this.materialEntries.push(entry)

          if (artAssetUrl && loader) {
            const artOpacity = artCfg?.opacity ?? 1
            const tex = loader.load(artAssetUrl, (loaded) => {
              if (this.disposed) return
              loaded.colorSpace = THREE.SRGBColorSpace
              loaded.wrapS = tileArt ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
              loaded.wrapT = tileArt ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
              loaded.needsUpdate = true
              mat.map = loaded
              mat.color.setRGB(1, 1, 1)
              entry.baseOpacity = artOpacity
              mat.opacity = artOpacity * this.opacityScale
              mat.needsUpdate = true
              opts?.onLoad?.()
            })
            this.textures.push(tex)
          }

          const fillMesh = new THREE.Mesh(fillGeom, mat)
          fillMesh.renderOrder = ZONES.renderOrder
          fillMesh.userData.noGBuffer = true
          this.group.add(fillMesh)
        }
      }

      const baseShadow = spec.style.baseShadow
      if (baseShadow && spec.outlinePaths.length > 0) {
        const shadowGeom = buildBaseShadowGeometry(
          spec.outlinePaths,
          baseShadow.width,
          baseShadow.opacity,
          baseShadow.color,
          plan,
          surface,
          { bias: baseShadow.bias },
        )
        if (shadowGeom) {
          this.geometries.push(shadowGeom)
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(1, 1, 1),
            vertexColors: true,
            transparent: true,
            opacity: this.opacityScale,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          })
          if (surface) applyColumnRideShader(mat)
          this.materials.push(mat)
          this.materialEntries.push({ mat, baseOpacity: 1 })
          const shadowMesh = new THREE.Mesh(shadowGeom, mat)
          shadowMesh.name = 'zone-base-shadow'
          shadowMesh.renderOrder = ZONES.renderOrder - BASE_SHADOW_RENDER_STEP
          shadowMesh.userData.noGBuffer = true
          shadowMesh.raycast = () => {}
          this.group.add(shadowMesh)
        }
      }

      if (spec.outlinePaths.length > 0 && spec.style.outline && (spec.style.outlineOpacity ?? 0) > 0) {
        for (const path of spec.outlinePaths) {
          const minPoints = path.closed ? 3 : 2
          if (path.points.length < minPoints) continue
          const draped = drapeClosedOutline(path.points, path.closed, plan, surface)
          const ribbonGeom = buildRibbonGeometry(draped, spec.style.outlineWidth ?? ZONES.outlineWidth, path.closed, plan, surface)
          if (!ribbonGeom) continue
          this.geometries.push(ribbonGeom)
          const outlineOpacity = spec.style.outlineOpacity!
          const mat = new THREE.MeshBasicMaterial({
            color: srgbColor(spec.style.outline),
            transparent: true,
            opacity: outlineOpacity * this.opacityScale,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          })
          if (surface) applyColumnRideShader(mat)
          this.materials.push(mat)
          this.materialEntries.push({ mat, baseOpacity: outlineOpacity })

          const outlineMesh = new THREE.Mesh(ribbonGeom, mat)
          outlineMesh.renderOrder = ZONES.renderOrder + 1
          outlineMesh.userData.noGBuffer = true
          this.group.add(outlineMesh)
        }
      }

      // Round 4: a soft additive gold glow just inside a raised section's outline, so it reads as a lit plate from above.
      const edgeGlow = spec.style.edgeGlow
      if (edgeGlow && spec.outlinePaths.length > 0) {
        const glowGeom = buildBaseShadowGeometry(
          spec.outlinePaths,
          edgeGlow.width,
          edgeGlow.opacity,
          edgeGlow.color,
          plan,
          surface,
          { inside: true },
        )
        if (glowGeom) {
          this.geometries.push(glowGeom)
          const mat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(1, 1, 1),
            vertexColors: true,
            transparent: true,
            opacity: this.opacityScale,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          })
          if (surface) applyColumnRideShader(mat)
          this.materials.push(mat)
          this.materialEntries.push({ mat, baseOpacity: 1 })
          const glowMesh = new THREE.Mesh(glowGeom, mat)
          glowMesh.name = 'zone-edge-glow'
          glowMesh.renderOrder = ZONES.renderOrder + BASE_SHADOW_RENDER_STEP + 1
          glowMesh.userData.noGBuffer = true
          glowMesh.raycast = () => {}
          this.group.add(glowMesh)
        }
      }
    }
  }

  /** Scale every zone material's opacity by `k` in [0, 1] for post-shift fade-ins. */
  setOpacity(k: number): void {
    if (this.disposed) return
    const clamped = Number.isFinite(k) ? Math.min(1, Math.max(0, k)) : 1
    this.opacityScale = clamped
    this.group.visible = clamped > 0
    for (const entry of this.materialEntries) {
      entry.mat.opacity = entry.baseOpacity * clamped
    }
  }

  /** Free all zone geometries, materials, and loaded textures. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    this.materialEntries.length = 0
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    for (const t of this.textures) t.dispose()
    this.geometries.length = 0
    this.materials.length = 0
    this.textures.length = 0
  }
}
