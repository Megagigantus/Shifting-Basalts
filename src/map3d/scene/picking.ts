// Pure ray/grid picking math and Three.js selection + drag preview overlays for the 3D battle map.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { dims, type Side } from '../../rules/battleMap'
import type { Plan, Sq } from '../plan/layout'
import { normalizeTurn } from './cameraRig'

export type RgbColor = [number, number, number]

export interface PickingConfig {
  liftHeight: number
  selectColor: RgbColor
  targetColor: RgbColor
  lineColor: RgbColor
  lineDash: [number, number]
  outlineWidth: number
}

export const PICKING = map3dData.picking as unknown as PickingConfig

export interface DragPreviewSpec {
  key: string
  from: { x: number; y: number }
  to: { x: number; y: number }
  w: number
  h: number
}

const SELECT_RING_SEGMENTS = 48
const SELECT_RING_LIFT = 0.015
const OUTLINE_LIFT = 0.025
const LINE_LIFT = 0.04
const OUTLINE_FILL_OPACITY = 0.14
const OUTLINE_EDGE_OPACITY = 0.92
const LINE_SAMPLE_STEPS = 20
const PICKING_RENDER_ORDER = 11

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

/** Snap fractional grid coordinates to valid clamped integer top-left square for a piece footprint. */
export function snapTarget(
  piece: { x: number; y: number; size: number; w?: number; h?: number },
  fx: number,
  fy: number,
  n: number,
): { x: number; y: number } {
  const { w, h } = dims(piece)
  const maxX = Math.max(0, n - w)
  const maxY = Math.max(0, n - h)
  return {
    x: Math.min(maxX, Math.max(0, Math.round(fx))),
    y: Math.min(maxY, Math.max(0, Math.round(fy))),
  }
}

/** Standing top height for a plan square (walls and blocks use max(h, top), others h). */
export function squareStandingTop(sq: Sq): number {
  return sq.kind === 'wall' || sq.kind === 'block' ? Math.max(sq.h, sq.top) : sq.h
}

/** Walkable/visible surface height across a footprint, matching token placement. */
export function footprintSurfaceY(plan: Plan, x: number, y: number, w: number, h: number): number {
  const { n, sq } = plan
  let highest = -Infinity
  let onStair = false
  for (let dy = 0; dy < h; dy++) {
    const gy = y + dy
    if (gy < 0 || gy >= n) continue
    for (let dx = 0; dx < w; dx++) {
      const gx = x + dx
      if (gx < 0 || gx >= n) continue
      const cell = sq[gy * n + gx]
      if (!cell) continue
      if (cell.stair) onStair = true
      const stand = squareStandingTop(cell)
      if (stand > highest) highest = stand
    }
  }
  const wx = x + w * 0.5 - n * 0.5
  const wz = y + h * 0.5 - n * 0.5
  if (onStair && plan.stairRise) {
    const stairY = plan.stairRise(wx, wz)
    if (stairY !== null) return stairY
  }
  return Number.isFinite(highest) ? highest : 0
}

function marchGridRay(
  origin: readonly [number, number, number],
  dir: readonly [number, number, number],
  plan: Plan,
): { square: { x: number; y: number }; point: { x: number; y: number } } | null {
  const n = plan.n
  if (n <= 0) return null
  const [ox, oy, oz] = origin
  const [rawDx, rawDy, rawDz] = dir
  if (
    !Number.isFinite(ox) ||
    !Number.isFinite(oy) ||
    !Number.isFinite(oz) ||
    !Number.isFinite(rawDx) ||
    !Number.isFinite(rawDy) ||
    !Number.isFinite(rawDz)
  ) {
    return null
  }

  const len = Math.hypot(rawDx, rawDy, rawDz)
  if (len <= 1e-9) return null
  const dx = rawDx / len
  const dy = rawDy / len
  const dz = rawDz / len

  // Horizontal or upward rays point at the sky and never pick a square.
  if (dy >= -1e-6) return null

  const half = n * 0.5
  const gx0 = ox + half
  const gz0 = oz + half
  const clampGrid = (v: number) => Math.min(n, Math.max(0, v))

  let tMinX = -Infinity
  let tMaxX = Infinity
  if (Math.abs(dx) < 1e-9) {
    if (gx0 < 0 || gx0 >= n) {
      tMinX = 1
      tMaxX = 0
    }
  } else {
    const tx0 = (0 - gx0) / dx
    const tx1 = (n - gx0) / dx
    tMinX = Math.min(tx0, tx1)
    tMaxX = Math.max(tx0, tx1)
  }

  let tMinZ = -Infinity
  let tMaxZ = Infinity
  if (Math.abs(dz) < 1e-9) {
    if (gz0 < 0 || gz0 >= n) {
      tMinZ = 1
      tMaxZ = 0
    }
  } else {
    const tz0 = (0 - gz0) / dz
    const tz1 = (n - gz0) / dz
    tMinZ = Math.min(tz0, tz1)
    tMaxZ = Math.max(tz0, tz1)
  }

  const tStart = Math.max(0, tMinX, tMinZ)
  const tEnd = Math.min(tMaxX, tMaxZ)

  if (tStart < tEnd) {
    let ix: number
    let stepX = 0
    let tDeltaX = Infinity
    let tMaxNextX = Infinity
    if (Math.abs(dx) < 1e-9) {
      ix = Math.min(n - 1, Math.max(0, Math.floor(gx0)))
    } else if (dx > 0) {
      ix = Math.min(n - 1, Math.max(0, Math.floor(gx0 + dx * tStart + 1e-9)))
      stepX = 1
      tDeltaX = 1 / dx
      tMaxNextX = (ix + 1 - gx0) / dx
    } else {
      ix = Math.min(n - 1, Math.max(0, Math.ceil(gx0 + dx * tStart - 1e-9) - 1))
      stepX = -1
      tDeltaX = -1 / dx
      tMaxNextX = (ix - gx0) / dx
    }

    let iz: number
    let stepZ = 0
    let tDeltaZ = Infinity
    let tMaxNextZ = Infinity
    if (Math.abs(dz) < 1e-9) {
      iz = Math.min(n - 1, Math.max(0, Math.floor(gz0)))
    } else if (dz > 0) {
      iz = Math.min(n - 1, Math.max(0, Math.floor(gz0 + dz * tStart + 1e-9)))
      stepZ = 1
      tDeltaZ = 1 / dz
      tMaxNextZ = (iz + 1 - gz0) / dz
    } else {
      iz = Math.min(n - 1, Math.max(0, Math.ceil(gz0 + dz * tStart - 1e-9) - 1))
      stepZ = -1
      tDeltaZ = -1 / dz
      tMaxNextZ = (iz - gz0) / dz
    }

    let tCur = tStart
    const maxSteps = n * 4 + 8
    for (let step = 0; step < maxSteps; step++) {
      if (ix < 0 || ix >= n || iz < 0 || iz >= n || tCur > tEnd) break
      const tNext = Math.max(tCur, Math.min(tMaxNextX, tMaxNextZ, tEnd))
      const sq = plan.sq[iz * n + ix]
      if (sq) {
        const top = squareStandingTop(sq)
        const yEnter = oy + dy * tCur
        const yExit = oy + dy * tNext
        const hit =
          sq.kind === 'void' || sq.kind === 'drop'
            ? yEnter >= top - 1e-6 && yExit <= top + 1e-6
            : yExit <= top + 1e-6
        if (hit) {
          const tHit = yEnter < top ? tCur : Math.max(tCur, Math.min(tNext, (top - oy) / dy))
          return {
            square: { x: ix, y: iz },
            point: { x: clampGrid(gx0 + dx * tHit), y: clampGrid(gz0 + dz * tHit) },
          }
        }
      }

      if (!Number.isFinite(tNext) || tNext >= tEnd) break
      if (tMaxNextX <= tMaxNextZ) {
        tCur = tMaxNextX
        ix += stepX
        tMaxNextX += tDeltaX
      } else {
        tCur = tMaxNextZ
        iz += stepZ
        tMaxNextZ += tDeltaZ
      }
    }
  }

  // Fallback: floor plane (y = 0) hit, clamped to the grid.
  const tFloor = -oy / dy
  if (tFloor < 0) return null
  const fx = gx0 + dx * tFloor
  const fz = gz0 + dz * tFloor
  return {
    square: {
      x: Math.min(n - 1, Math.max(0, Math.floor(fx))),
      y: Math.min(n - 1, Math.max(0, Math.floor(fz))),
    },
    point: {
      x: clampGrid(fx),
      y: clampGrid(fz),
    },
  }
}

/**
 * March a 3D world ray across the grid and return the first square whose standing top
 * it hits (void/drop ignored until their floor), or the floor plane hit clamped to the grid.
 * Returns null if the ray points at the sky or does not descend toward the map.
 */
export function squareUnderRay(
  origin: readonly [number, number, number],
  dir: readonly [number, number, number],
  plan: Plan,
): { x: number; y: number } | null {
  return marchGridRay(origin, dir, plan)?.square ?? null
}

/**
 * March a 3D world ray across the grid and return the hit point in fractional square
 * coordinates (0..n) on the first column top or floor plane, or null for upward/sky rays.
 */
export function pointUnderRay(
  origin: readonly [number, number, number],
  dir: readonly [number, number, number],
  plan: Plan,
): { x: number; y: number } | null {
  return marchGridRay(origin, dir, plan)?.point ?? null
}

/**
 * Map ArrowUp/Down/Left/Right to a grid [dx, dy] step through the camera turn.
 * Turn 0 views from the entrance side as in `cameraPose` (default 'south'), so
 * ArrowUp always moves away from the camera on screen. Returns null for other keys.
 */
export function arrowStep(key: string, turn: number, entrySide: Side = 'south'): [number, number] | null {
  if (key !== 'ArrowUp' && key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') {
    return null
  }
  let dx: number
  let dz: number
  switch (entrySide) {
    case 'north':
      dx = 0
      dz = -1
      break
    case 'east':
      dx = 1
      dz = 0
      break
    case 'west':
      dx = -1
      dz = 0
      break
    default:
      dx = 0
      dz = 1
      break
  }
  const steps = normalizeTurn(turn)
  for (let i = 0; i < steps; i++) {
    const nextDx = -dz
    const nextDz = dx
    dx = nextDx
    dz = nextDz
  }
  const clean = (v: number) => (v === 0 ? 0 : v)
  switch (key) {
    case 'ArrowUp':
      return [clean(-dx), clean(-dz)]
    case 'ArrowDown':
      return [clean(dx), clean(dz)]
    case 'ArrowLeft':
      return [clean(-dz), clean(dx)]
    case 'ArrowRight':
      return [clean(dz), clean(-dx)]
    default:
      return null
  }
}

/** Three.js visual overlay for selected token ring, drag target outline, and path line. */
export class PickingOverlay {
  readonly group = new THREE.Group()
  private readonly ringGeometries = new Map<string, THREE.BufferGeometry>()
  private readonly selectMat: THREE.MeshBasicMaterial
  private readonly edgeMat: THREE.MeshBasicMaterial
  private readonly fillMat: THREE.MeshBasicMaterial
  private readonly lineMat: THREE.LineDashedMaterial
  private readonly selectMesh: THREE.Mesh
  private readonly previewGroup = new THREE.Group()
  private previewGeoms: THREE.BufferGeometry[] = []
  private disposed = false

  constructor() {
    this.selectMat = new THREE.MeshBasicMaterial({
      color: srgbColor(PICKING.selectColor),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.edgeMat = new THREE.MeshBasicMaterial({
      color: srgbColor(PICKING.targetColor),
      transparent: true,
      opacity: OUTLINE_EDGE_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.fillMat = new THREE.MeshBasicMaterial({
      color: srgbColor(PICKING.targetColor),
      transparent: true,
      opacity: OUTLINE_FILL_OPACITY,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    this.lineMat = new THREE.LineDashedMaterial({
      color: srgbColor(PICKING.lineColor),
      dashSize: PICKING.lineDash[0],
      gapSize: PICKING.lineDash[1],
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })

    this.selectMesh = new THREE.Mesh(this.getRingGeom(0.45, 0.5), this.selectMat)
    this.selectMesh.visible = false
    this.selectMesh.userData.noGBuffer = true
    this.selectMesh.renderOrder = PICKING_RENDER_ORDER
    this.group.add(this.selectMesh)

    this.previewGroup.visible = false
    this.group.add(this.previewGroup)
  }

  /** Show or hide the selection ring beneath a token. */
  setSelected(target: { centre: readonly [number, number, number]; baseRadius: number } | null): void {
    if (this.disposed) return
    if (!target) {
      this.selectMesh.visible = false
      return
    }
    const inner = target.baseRadius * 1.06
    const outer = inner + PICKING.outlineWidth * 0.9
    this.selectMesh.geometry = this.getRingGeom(inner, outer)
    this.selectMesh.position.set(target.centre[0], target.centre[1] + SELECT_RING_LIFT, target.centre[2])
    this.selectMesh.visible = true
  }

  /** Show or hide the target footprint outline and dashed path line on the column tops. */
  setDragPreview(preview: Omit<DragPreviewSpec, 'key'> | null, plan: Plan | null): void {
    if (this.disposed) return
    this.clearPreview()
    if (!preview || !plan) {
      this.previewGroup.visible = false
      return
    }

    const { from, to, w, h } = preview
    const half = plan.n * 0.5
    const targetY = footprintSurfaceY(plan, to.x, to.y, w, h) + OUTLINE_LIFT
    const cx = to.x + w * 0.5 - half
    const cz = to.y + h * 0.5 - half

    const bw = Math.min(PICKING.outlineWidth, Math.min(w, h) * 0.4)
    const addBar = (bx: number, bz: number, sx: number, sz: number, mat: THREE.Material) => {
      if (sx <= 0 || sz <= 0) return
      const geom = new THREE.PlaneGeometry(sx, sz)
      geom.rotateX(-Math.PI * 0.5)
      this.previewGeoms.push(geom)
      const mesh = new THREE.Mesh(geom, mat)
      mesh.position.set(cx + bx, targetY, cz + bz)
      mesh.userData.noGBuffer = true
      mesh.renderOrder = PICKING_RENDER_ORDER
      this.previewGroup.add(mesh)
    }

    // 4 non-overlapping edge bars + subtle translucent center fill.
    addBar(0, -h * 0.5 + bw * 0.5, w, bw, this.edgeMat)
    addBar(0, h * 0.5 - bw * 0.5, w, bw, this.edgeMat)
    addBar(-w * 0.5 + bw * 0.5, 0, bw, h - 2 * bw, this.edgeMat)
    addBar(w * 0.5 - bw * 0.5, 0, bw, h - 2 * bw, this.edgeMat)
    addBar(0, 0, w - 2 * bw, h - 2 * bw, this.fillMat)

    if (from.x !== to.x || from.y !== to.y) {
      const x0 = from.x + w * 0.5 - half
      const z0 = from.y + h * 0.5 - half
      const y0 = footprintSurfaceY(plan, from.x, from.y, w, h) + LINE_LIFT
      const x1 = cx
      const z1 = cz
      const y1 = targetY + (LINE_LIFT - OUTLINE_LIFT)

      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= LINE_SAMPLE_STEPS; i++) {
        const t = i / LINE_SAMPLE_STEPS
        const px = x0 + (x1 - x0) * t
        const pz = z0 + (z1 - z0) * t
        const gx = Math.min(plan.n - 1, Math.max(0, Math.floor(px + half)))
        const gz = Math.min(plan.n - 1, Math.max(0, Math.floor(pz + half)))
        const sq = plan.sq[gz * plan.n + gx]
        const surfY = sq ? (sq.stair && plan.stairRise ? (plan.stairRise(px, pz) ?? sq.h) : squareStandingTop(sq)) : 0
        const py = Math.max(y0 + (y1 - y0) * t, surfY + LINE_LIFT)
        pts.push(new THREE.Vector3(px, py, pz))
      }

      const lineGeom = new THREE.BufferGeometry().setFromPoints(pts)
      this.previewGeoms.push(lineGeom)
      const line = new THREE.Line(lineGeom, this.lineMat)
      line.computeLineDistances()
      line.userData.noGBuffer = true
      line.renderOrder = PICKING_RENDER_ORDER + 1
      this.previewGroup.add(line)
    }

    this.previewGroup.visible = true
  }

  /** Dispose overlay geometries and materials. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clearPreview()
    for (const g of this.ringGeometries.values()) g.dispose()
    this.ringGeometries.clear()
    this.selectMat.dispose()
    this.edgeMat.dispose()
    this.fillMat.dispose()
    this.lineMat.dispose()
    this.group.clear()
  }

  private clearPreview(): void {
    this.previewGroup.clear()
    for (const g of this.previewGeoms) g.dispose()
    this.previewGeoms.length = 0
  }

  private getRingGeom(inner: number, outer: number): THREE.BufferGeometry {
    const key = `${inner.toFixed(4)}:${outer.toFixed(4)}`
    const existing = this.ringGeometries.get(key)
    if (existing) return existing
    const geom = new THREE.RingGeometry(inner, outer, SELECT_RING_SEGMENTS)
    geom.rotateX(-Math.PI * 0.5)
    this.ringGeometries.set(key, geom)
    return geom
  }
}
