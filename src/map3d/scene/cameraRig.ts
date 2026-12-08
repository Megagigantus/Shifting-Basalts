// Pure camera pose math and limit clamping for the 3D basalt battle map.
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'

export type CameraMode = 'play' | 'top' | 'low'

export type Vec3 = [number, number, number]

export interface CameraConfig {
  playTiltDeg: number
  playFov: number
  topFov: number
  minPitchDeg: number
  maxZoom: number
  wheelStep: number
  buttonZoomStep: number
  turnMs: number
  dragThresholdPx: number
  panMarginSquares: number
  portraitMarginSquares: number
}

export const CAMERA_CONFIG = map3dData.camera as unknown as CameraConfig

const LOW_FOV = 40
const LOW_HEIGHT = 1.6
const LOW_INSET = 1.5
const LOW_PITCH_RAD = (14 * Math.PI) / 180

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function entryXZ(side: Side): [number, number] {
  switch (side) {
    case 'north':
      return [0, -1]
    case 'east':
      return [1, 0]
    case 'west':
      return [-1, 0]
    default:
      return [0, 1]
  }
}

/** Normalize an integer 90-degree turn count into [0, 3] clockwise steps seen from above. */
export function normalizeTurn(turn: number): number {
  if (!Number.isFinite(turn)) return 0
  const t = Math.trunc(turn)
  return ((t % 4) + 4) % 4
}

/** Clamp a zoom factor into [1, camera.maxZoom]. */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1
  return clamp(zoom, 1, CAMERA_CONFIG.maxZoom)
}

/** Maximum horizontal pan offset (squares) from the room centre in either axis. */
export function panLimit(n: number): number {
  return Math.max(0, n / 2 - CAMERA_CONFIG.panMarginSquares)
}

/** Clamp a world XZ pan offset to the room bounds minus panMarginSquares. */
export function clampPan(pan: readonly [number, number], n: number): [number, number] {
  const limit = panLimit(n)
  const px = Number.isFinite(pan[0]) ? clamp(pan[0], -limit, limit) : 0
  const pz = Number.isFinite(pan[1]) ? clamp(pan[1], -limit, limit) : 0
  return [px, pz]
}

export interface CameraPoseArgs {
  mode: CameraMode
  n: number
  aspect: number
  entrySide: Side
  isBoss: boolean
  turn?: number
  zoom?: number
  pan?: readonly [number, number]
}

export interface CameraPoseResult {
  pos: Vec3
  target: Vec3
  fov: number
}

/** Project a world point into normalized device coordinates [-1, 1]^2, or null if behind the camera. */
export function projectToNdc(pose: CameraPoseResult, aspect: number, p: Vec3): [number, number] | null {
  if (!Number.isFinite(aspect) || aspect <= 0) return null
  if (!Number.isFinite(pose.fov) || pose.fov <= 0 || pose.fov >= 180) return null

  const fx0 = pose.target[0] - pose.pos[0]
  const fy0 = pose.target[1] - pose.pos[1]
  const fz0 = pose.target[2] - pose.pos[2]
  const fLen = Math.hypot(fx0, fy0, fz0)
  if (fLen === 0) return null
  const fx = fx0 / fLen
  const fy = fy0 / fLen
  const fz = fz0 / fLen

  // Right = normalize(forward x (0, 1, 0)) = normalize((-fz, 0, fx)).
  let rx = -fz
  let ry = 0
  let rz = fx
  const rLen = Math.hypot(rx, ry, rz)
  if (rLen < 1e-12) {
    rx = 1
    ry = 0
    rz = 0
  } else {
    rx /= rLen
    ry /= rLen
    rz /= rLen
  }

  const ux = ry * fz - rz * fy
  const uy = rz * fx - rx * fz
  const uz = rx * fy - ry * fx

  const vx = p[0] - pose.pos[0]
  const vy = p[1] - pose.pos[1]
  const vz = p[2] - pose.pos[2]

  const depth = vx * fx + vy * fy + vz * fz
  if (depth <= 0) return null

  const camX = vx * rx + vy * ry + vz * rz
  const camY = vx * ux + vy * uy + vz * uz

  const tanHalf = Math.tan(degToRad(pose.fov) / 2)
  const ndcX = camX / (depth * tanHalf * aspect)
  const ndcY = camY / (depth * tanHalf)
  return [ndcX || 0, ndcY || 0]
}

/** Compute world camera position, target, and vertical FOV for a room and view state. */
export function cameraPose(args: CameraPoseArgs): CameraPoseResult {
  const { mode, n, aspect, entrySide, isBoss } = args
  const [entryDx, entryDz] = entryXZ(entrySide)

  if (mode === 'low') {
    const scale = n / 2 - LOW_INSET
    const pos: Vec3 = [entryDx * scale, LOW_HEIGHT, entryDz * scale]
    const horizDist = LOW_HEIGHT / Math.tan(LOW_PITCH_RAD)
    const target: Vec3 = [pos[0] - entryDx * horizDist, 0, pos[2] - entryDz * horizDist]
    return { pos, target, fov: LOW_FOV }
  }

  let dx = entryDx
  let dz = entryDz
  const steps = normalizeTurn(args.turn ?? 0)
  for (let i = 0; i < steps; i++) {
    const nextDx = -dz
    const nextDz = dx
    dx = nextDx
    dz = nextDz
  }

  const zoom = clampZoom(args.zoom ?? 1)
  const [px, pz] = zoom <= 1 ? [0, 0] : clampPan(args.pan ?? [0, 0], n)
  const halfSpan = n / 2 + 0.65
  const fitAspect = Math.min(1, aspect > 0 && Number.isFinite(aspect) ? aspect : 1)

  if (mode === 'top') {
    const tanHalf = Math.tan(degToRad(CAMERA_CONFIG.topFov) / 2)
    const dist = halfSpan / (tanHalf * fitAspect)
    const basePos: Vec3 = [dx * 0.02, dist, dz * 0.02]
    const invZoom = 1 / zoom
    const pos: Vec3 =
      zoom === 1
        ? [basePos[0] + px, basePos[1], basePos[2] + pz]
        : [basePos[0] * invZoom + px, basePos[1] * invZoom, basePos[2] * invZoom + pz]
    return {
      pos,
      target: [px, 0, pz],
      fov: CAMERA_CONFIG.topFov,
    }
  }

  const tiltDeg = Math.max(CAMERA_CONFIG.playTiltDeg, CAMERA_CONFIG.minPitchDeg)
  const tiltRad = degToRad(tiltDeg)
  const tanHalf = Math.tan(degToRad(CAMERA_CONFIG.playFov) / 2)
  const fitDist = halfSpan / (tanHalf * fitAspect) + (n / 2) * Math.cos(tiltRad)
  const baseD = Math.max(n * 1.25 + 5, fitDist)
  const targetOffset = isBoss ? -n * 0.1 : 0.6
  const targetY = isBoss ? 0.8 : 0.4
  const unshiftedTarget: Vec3 = [dx * targetOffset, targetY, dz * targetOffset]
  let baseTarget: Vec3 = unshiftedTarget

  let d = baseD
  const safeAspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1
  if (safeAspect < 1) {
    const cornerSpan = n / 2 + CAMERA_CONFIG.portraitMarginSquares
    const corners: readonly Vec3[] = [
      [-cornerSpan, 0, -cornerSpan],
      [cornerSpan, 0, -cornerSpan],
      [-cornerSpan, 0, cornerSpan],
      [cornerSpan, 0, cornerSpan],
    ]
    const cosTilt = Math.cos(tiltRad)
    const sinTilt = Math.sin(tiltRad)
    const poseAt = (target: Vec3, dist: number): CameraPoseResult => ({
      pos: [target[0] + dx * cosTilt * dist, sinTilt * dist, target[2] + dz * cosTilt * dist],
      target,
      fov: CAMERA_CONFIG.playFov,
    })
    const midNdcY = (target: Vec3, dist: number): number => {
      const pose = poseAt(target, dist)
      let minY = Infinity
      let maxY = -Infinity
      for (const corner of corners) {
        const ndc = projectToNdc(pose, safeAspect, corner)
        if (!ndc) return -Infinity
        if (ndc[1] < minY) minY = ndc[1]
        if (ndc[1] > maxY) maxY = ndc[1]
      }
      return (minY + maxY) * 0.5
    }
    const centerTarget = (dist: number): Vec3 => {
      let lo = -n / 2
      let hi = n / 2
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) * 0.5
        const candidate: Vec3 = [unshiftedTarget[0] - dx * mid, unshiftedTarget[1], unshiftedTarget[2] - dz * mid]
        if (midNdcY(candidate, dist) > 0) lo = mid
        else hi = mid
      }
      const s = (lo + hi) * 0.5
      return [unshiftedTarget[0] - dx * s, unshiftedTarget[1], unshiftedTarget[2] - dz * s]
    }
    const fits = (target: Vec3, dist: number): boolean => {
      const pose = poseAt(target, dist)
      for (const corner of corners) {
        const ndc = projectToNdc(pose, safeAspect, corner)
        if (!ndc || Math.abs(ndc[0]) > 1 || Math.abs(ndc[1]) > 1) return false
      }
      return true
    }

    const centeredBase = centerTarget(baseD)
    if (fits(centeredBase, baseD)) {
      let lo = baseD * 0.4
      let hi = baseD
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) * 0.5
        if (fits(centeredBase, mid)) hi = mid
        else lo = mid
      }
      d = hi
    }
    baseTarget = centerTarget(d)
  }

  const basePos: Vec3 = [
    baseTarget[0] + dx * Math.cos(tiltRad) * d,
    Math.sin(tiltRad) * d,
    baseTarget[2] + dz * Math.cos(tiltRad) * d,
  ]

  if (zoom === 1) {
    return {
      pos: basePos,
      target: baseTarget,
      fov: CAMERA_CONFIG.playFov,
    }
  }

  const invZoom = 1 / zoom
  return {
    pos: [
      baseTarget[0] + (basePos[0] - baseTarget[0]) * invZoom + px,
      baseTarget[1] + (basePos[1] - baseTarget[1]) * invZoom,
      baseTarget[2] + (basePos[2] - baseTarget[2]) * invZoom + pz,
    ],
    target: [baseTarget[0] + px, baseTarget[1], baseTarget[2] + pz],
    fov: CAMERA_CONFIG.playFov,
  }
}
