// Magical darkness volumes: world-space footprints from public RoomLook objects
// and sharp-edged, unlit translucent box meshes that are skipped by the GTAO G-buffer.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'

export interface DarknessConfig {
  objectId: string
  maxPatches: number
  height: number
  opacity: number
  color: [number, number, number]
  stoneDarken: number
  gridKeep: number
  edgeWidth: number
}

export const DARKNESS = map3dData.darkness as unknown as DarknessConfig

export interface DarknessRect {
  x0: number
  z0: number
  x1: number
  z1: number
}

const DARKNESS_FLOOR_REACH = 0.5
const DARKNESS_RENDER_ORDER = 1

/** Return deterministically sorted, capped world-space XZ rectangles for public Magical darkness objects. */
export function darknessRects(look: Pick<RoomLook, 'squares' | 'structure'>): DarknessRect[] {
  const half = look.squares / 2
  const rects: DarknessRect[] = []
  for (const item of look.structure) {
    if (item.kind !== 'object' || item.id !== DARKNESS.objectId) continue
    const x0 = item.x - half
    const z0 = item.y - half
    rects.push({
      x0,
      z0,
      x1: x0 + item.w,
      z1: z0 + item.h,
    })
  }
  rects.sort((a, b) => a.z0 - b.z0 || a.x0 - b.x0 || a.z1 - b.z1 || a.x1 - b.x1)
  if (rects.length > DARKNESS.maxPatches) {
    rects.length = DARKNESS.maxPatches
  }
  return rects
}

function rectVerticalSpan(
  r: DarknessRect,
  plan?: Pick<Plan, 'n' | 'sq'>,
): { bottomY: number; topY: number } {
  let minFloor = 0
  let maxFloor = 0
  if (plan) {
    const n = plan.n
    const half = n / 2
    const xStart = Math.max(0, Math.floor(r.x0 + half))
    const xEnd = Math.min(n - 1, Math.ceil(r.x1 + half) - 1)
    const yStart = Math.max(0, Math.floor(r.z0 + half))
    const yEnd = Math.min(n - 1, Math.ceil(r.z1 + half) - 1)
    let hasFloor = false
    for (let gy = yStart; gy <= yEnd; gy++) {
      for (let gx = xStart; gx <= xEnd; gx++) {
        const s = plan.sq[gy * n + gx]
        if (!s) continue
        if (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') {
          if (!hasFloor) {
            minFloor = Math.min(0, s.h)
            maxFloor = s.h
            hasFloor = true
          } else {
            if (s.h < minFloor) minFloor = s.h
            if (s.h > maxFloor) maxFloor = s.h
          }
        } else if (s.kind === 'drop') {
          if (s.h < minFloor) minFloor = s.h
        }
      }
    }
  }
  return {
    bottomY: minFloor - DARKNESS_FLOOR_REACH,
    topY: maxFloor + DARKNESS.height,
  }
}

/** Flat, unlit, sharp-edged translucent volumes over each Magical darkness footprint. */
export class DarknessVolumes {
  readonly group = new THREE.Group()
  private readonly geometry: THREE.BoxGeometry
  private readonly material: THREE.MeshBasicMaterial
  private disposed = false

  constructor(rects: readonly DarknessRect[], plan?: Pick<Plan, 'n' | 'sq'>) {
    this.geometry = new THREE.BoxGeometry(1, 1, 1)
    const color = new THREE.Color().setRGB(
      DARKNESS.color[0],
      DARKNESS.color[1],
      DARKNESS.color[2],
      THREE.SRGBColorSpace,
    )
    this.material = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: DARKNESS.opacity,
      depthWrite: false,
      fog: false,
    })

    for (const r of rects) {
      const w = r.x1 - r.x0
      const d = r.z1 - r.z0
      if (w <= 0 || d <= 0) continue

      const { bottomY, topY } = rectVerticalSpan(r, plan)
      const h = topY - bottomY
      if (h <= 0) continue

      const mesh = new THREE.Mesh(this.geometry, this.material)
      mesh.position.set((r.x0 + r.x1) * 0.5, (bottomY + topY) * 0.5, (r.z0 + r.z1) * 0.5)
      mesh.scale.set(w, h, d)
      mesh.renderOrder = DARKNESS_RENDER_ORDER
      mesh.userData.noGBuffer = true
      this.group.add(mesh)
    }
  }

  /** Free shared GPU geometry and material. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    this.geometry.dispose()
    this.material.dispose()
  }
}
