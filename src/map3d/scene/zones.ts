// Public map area overlays (rule zones such as golden meadow, shattered stone,
// Blinding Zenith, Total Umbra, mirrors, tracks, portals, raised sections, pits,
// and chasms) draped onto column tops matching the 2D battle map's look.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { artUrl, type ArtKind } from '../../art'
import { areaArtOf } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { surfaceHeightAt } from './templates'

export type RgbColor = [number, number, number]

export interface ZoneStyle {
  outline?: RgbColor
  outlineOpacity?: number
  fill?: RgbColor
  fillOpacity?: number
  art?: true
  soft?: true
  outside?: true
  shape?: 'rect' | 'ellipse'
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

export interface ZoneSpec {
  kind: string
  style: ZoneStyle
  box: ZoneBox
  fillSquares: ZoneSquare[]
  outline: [number, number][]
}

export interface ZonesOptions {
  onLoad?: () => void
}

/** Plan square kinds a zone fill paints (walkable stone); walls, blocks, voids and drops stay bare. */
const ZONE_FILL_KINDS: ReadonlySet<string> = new Set(['floor', 'door', 'entry'])
const ELLIPSE_SEGMENTS = 32
const OUTLINE_SAMPLE_STEP = 0.25
const SOFT_GRID_POINTS = 4
const OUTLINE_LIFT_FACTOR = 1.5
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

/**
 * Compute pure layout specs for public unphased map areas, clamping boxes to the map,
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
  for (const area of areas) {
    if (area.phase !== undefined) continue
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
    const fillSquares: ZoneSquare[] = []
    if (hasFill) {
      if (style.outside) {
        for (let gy = 0; gy < n; gy++) {
          for (let gx = 0; gx < n; gx++) {
            const insideBox = gx + 0.5 >= x0 && gx + 0.5 < x1 && gy + 0.5 >= y0 && gy + 0.5 < y1
            if (insideBox) continue
            if (holes.has(`${gx},${gy}`)) continue
            const s = sq[gy * n + gx]
            if (!s || !ZONE_FILL_KINDS.has(s.kind)) continue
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
            if (!s || !ZONE_FILL_KINDS.has(s.kind)) continue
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

    specs.push({
      kind: area.kind,
      style,
      box,
      fillSquares,
      outline,
    })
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
): void {
  positions.push(sx - half, y, sy - half)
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
}

/**
 * Build merged flat fill geometry for a zone spec.
 * `uvTileSquares`: null = no UVs, 0 = stretched over box, >0 = tiled every N squares.
 */
function buildFillGeometry(
  spec: ZoneSpec,
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  uvTileSquares: number | null,
): THREE.BufferGeometry | null {
  if (spec.fillSquares.length === 0) return null

  const half = plan.n * 0.5
  const box = spec.box
  const isSoft = Boolean(spec.style.soft)
  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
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
        pushVertexAttributes(p[0], p[1], y, half, box, uvTileSquares, isSoft, positions, uvs, colors)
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
          pushVertexAttributes(sx, sy, y, half, box, uvTileSquares, isSoft, positions, uvs, colors)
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
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return geom
}

function drapeClosedOutline(
  outline: readonly [number, number][],
  box: ZoneBox,
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
): [number, number, number][] {
  if (outline.length < 3) return []
  const half = plan.n * 0.5
  const cx = box.x + box.w * 0.5
  const cy = box.y + box.h * 0.5
  const lift = ZONES.lift * OUTLINE_LIFT_FACTOR
  const out: [number, number, number][] = []

  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]
    const b = outline[(i + 1) % outline.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const dist = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(dist / OUTLINE_SAMPLE_STEP))
    for (let s = 0; s < steps; s++) {
      const t = s / steps
      const sx = a[0] + dx * t
      const sy = a[1] + dy * t
      // Sit on the higher side of the edge, so a pit or chasm rim keeps its outline at floor level
      // and a raised section keeps it on its top.
      const inside = surfaceHeightAt(plan, sx + (cx - sx) * INWARD_NUDGE, sy + (cy - sy) * INWARD_NUDGE)
      const outside = surfaceHeightAt(plan, sx - (cx - sx) * INWARD_NUDGE, sy - (cy - sy) * INWARD_NUDGE)
      const wy = Math.max(inside, outside) + lift
      out.push([sx - half, wy, sy - half])
    }
  }
  return out
}

function buildRibbonGeometry(draped: readonly [number, number, number][], width: number): THREE.BufferGeometry | null {
  if (draped.length < 3 || width <= 0) return null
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
  const indices: number[] = []
  const halfW = width * 0.5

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

    const j = (i + 1) % m
    const a = 2 * i
    const b = 2 * i + 1
    const c = 2 * j
    const d = 2 * j + 1
    indices.push(a, b, c, b, d, c)
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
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

        const fillGeom = buildFillGeometry(spec, plan, uvTileSquares)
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

      if (spec.outline.length >= 3 && spec.style.outline && (spec.style.outlineOpacity ?? 0) > 0) {
        const draped = drapeClosedOutline(spec.outline, spec.box, plan)
        const ribbonGeom = buildRibbonGeometry(draped, ZONES.outlineWidth)
        if (ribbonGeom) {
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
          this.materials.push(mat)
          this.materialEntries.push({ mat, baseOpacity: outlineOpacity })

          const outlineMesh = new THREE.Mesh(ribbonGeom, mat)
          outlineMesh.renderOrder = ZONES.renderOrder + 1
          outlineMesh.userData.noGBuffer = true
          this.group.add(outlineMesh)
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
