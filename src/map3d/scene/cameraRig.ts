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
  const d = Math.max(n * 1.25 + 5, fitDist)
  const targetOffset = isBoss ? -n * 0.1 : 0.6
  const targetY = isBoss ? 0.8 : 0.4
  const baseTarget: Vec3 = [dx * targetOffset, targetY, dz * targetOffset]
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
