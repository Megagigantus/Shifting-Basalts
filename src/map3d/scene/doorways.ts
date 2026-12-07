// Exit doorways for the 3D basalt map: deterministic lintel/arch-ring layout,
// carved rune inscriptions, warm threshold lamps, exit floor spill, and player-safe state.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Door, Plan } from '../plan/layout'
import { inscriptionFor, runeMask } from '../plan/runes'

export type ExitState = { trueExit: number | null; revealed: boolean; dm: boolean }

export type Vec2Tuple = [number, number]
export type Vec3Tuple = [number, number, number]

export interface DoorwayBox {
  centre: Vec3Tuple
  size: Vec3Tuple
  roll?: number
}

export interface DoorwaySpec {
  exit: number
  centre: { x: number; z: number }
  floor: number
  side: Door['side']
  normal: Vec2Tuple
  axis: Vec2Tuple
  arch: boolean
  brokenSide: -1 | 0 | 1
  lintel: DoorwayBox
  stones: DoorwayBox[]
  spandrels: DoorwayBox[]
  jambs: DoorwayBox[]
  inscription: string
}

export interface PlaqueSpec {
  side: Door['side']
  /** Unit XZ direction the plaque faces (into the room, down the climb). */
  normal: Vec2Tuple
  /** Unit XZ direction along the wall (left-to-right when viewed from inside the room). */
  axis: Vec2Tuple
  floor: number
  centre: Vec3Tuple
  slab: DoorwayBox
  borders: DoorwayBox[]
  light: {
    position: Vec3Tuple
    color: Vec3Tuple
    intensity: number
    distance: number
  }
  inscription: string
}

interface DoorwaysConfig {
  lintelHeight: number
  lintelThickness: number
  lintelDepth: number
  lintelOverhang: number
  archChance: number
  archSegments: number
  archRise: number
  archRing: number
  brokenSideChance: number
  brokenStones: number
  jambWidth: number
  jambProud: number
  inscriptionTexture: [number, number]
  inscriptionStroke: number
  inscriptionGlow: number
  inscriptionColor: Vec3Tuple
  lampColor: Vec3Tuple
  lampIntensity: number
  lampDistance: number
  trueExitColor: Vec3Tuple
  trueExitGlow: number
  trueExitLampBoost: number
  trueExitSpill: number
  spillLength: number
  dmMarkerColor: Vec3Tuple
  dmMarkerGlow: number
}

interface PlaqueConfig {
  size: Vec3Tuple
  proud: number
  centreHeight: number
  overDoor: boolean
  overDoorHeight: number
  doorClearance: number
  borderWidth: number
  borderDepth: number
  plaqueSalt: number
  runeTexture: [number, number]
  runeStroke: number
  glow: number
  color: Vec3Tuple
  plateColor: Vec3Tuple
  plateMetalness: number
  plateRoughness: number
  frameColor: Vec3Tuple
  frameMetalness: number
  frameRoughness: number
  lightColor: Vec3Tuple
  lightIntensity: number
  lightDistance: number
  lightOffset: number
}

const DOORWAYS = map3dData.doorways as unknown as DoorwaysConfig
const PLAQUE = map3dData.plaque as unknown as PlaqueConfig
const SIDE_COLOR = map3dData.faces.sideColor as Vec3Tuple

const INNER_WALL_OFFSET = 0.5
const LAMP_ROOM_INSET = 0.9
const LAMP_INSET = INNER_WALL_OFFSET + LAMP_ROOM_INSET
const LAMP_HEIGHT_FACTOR = 0.35
const REVEAL_WALL_INSET = 0.15
const REVEAL_CENTRE_OFFSET = -(INNER_WALL_OFFSET - REVEAL_WALL_INSET)
const REVEAL_GLOW_SCALE = 0.35
const SPILL_FLOOR_OFFSET = 0.02
const ARCH_HALF_WIDTH = 0.5
const ARCH_SAMPLES = 128
const ARCH_STONE_OVERLAP = 1.2
const ARCH_DEPTH_FACTOR = 0.88
const SPANDREL_DEPTH_FACTOR = 0.7
const SPANDREL_SPLIT_X = 0.42
const SPANDREL_INNER_X = 0.22

const BASALT_DARKEN = 0.75
const BASALT_NOISE_SCALE = 1.8
const BASALT_NOISE_RANGE = 0.2
const LINTEL_BORDER_INSET = 0.04
const LINTEL_BORDER_HALF_WIDTH = 0.012
const LINTEL_BORDER_DARKEN = 0.45
const RUNE_GROOVE_THRESHOLD = 0.45
const RUNE_GROOVE_DARKEN = 0.25
const RUNE_CORE_THRESHOLD = RUNE_GROOVE_THRESHOLD * 0.4
const REVEALED_RUNE_GLOW_CAP = 0.9
const LINTEL_VISIBLE_WIDTH = 1.05

function hashUnit(seed: number, exit: number, salt: number): number {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(exit | 0, 0x85ebca77) ^ Math.imul(salt | 0, 0x2c1b3c6d)) | 0
  h = Math.imul(h ^ (h >>> 16), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function sideBasis(side: Door['side']): { normal: Vec2Tuple; axis: Vec2Tuple } {
  switch (side) {
    case 'north':
      return { normal: [0, -1], axis: [1, 0] }
    case 'south':
      return { normal: [0, 1], axis: [-1, 0] }
    case 'east':
      return { normal: [1, 0], axis: [0, 1] }
    case 'west':
      return { normal: [-1, 0], axis: [0, -1] }
  }
}

function oppositeSide(side: Door['side']): Door['side'] {
  switch (side) {
    case 'north':
      return 'south'
    case 'south':
      return 'north'
    case 'east':
      return 'west'
    case 'west':
      return 'east'
  }
}

function worldSize(axis: Vec2Tuple, normal: Vec2Tuple, along: number, height: number, depth: number): Vec3Tuple {
  return [
    Math.abs(axis[0]) * along + Math.abs(normal[0]) * depth,
    height,
    Math.abs(axis[1]) * along + Math.abs(normal[1]) * depth,
  ]
}

function roomFaceIndex(side: Door['side']): number {
  switch (side) {
    case 'west':
      return 0
    case 'east':
      return 1
    case 'north':
      return 4
    case 'south':
      return 5
  }
}

function linearColor(rgb: Vec3Tuple): THREE.Color {
  return new THREE.Color(rgb[0], rgb[1], rgb[2])
}

function taylorSin(x: number): number {
  const x2 = x * x
  return x * (1 - (x2 / 6) * (1 - (x2 / 20) * (1 - (x2 / 42) * (1 - (x2 / 72) * (1 - x2 / 110)))))
}

function taylorCos(x: number): number {
  const x2 = x * x
  return 1 - (x2 / 2) * (1 - (x2 / 12) * (1 - (x2 / 30) * (1 - (x2 / 56) * (1 - (x2 / 90) * (1 - x2 / 132)))))
}

/** Deterministic sine and cosine on [0, PI] via quarter-turn reduction. */
function sinCosHalfTurn(theta: number): [number, number] {
  const halfPi = Math.PI * 0.5
  const quarterPi = Math.PI * 0.25
  if (theta <= halfPi) {
    if (theta <= quarterPi) return [taylorSin(theta), taylorCos(theta)]
    const phi = halfPi - theta
    return [taylorCos(phi), taylorSin(phi)]
  }
  const alpha = Math.PI - theta
  if (alpha <= quarterPi) return [taylorSin(alpha), -taylorCos(alpha)]
  const phi = halfPi - alpha
  return [taylorCos(phi), -taylorSin(phi)]
}

function buildArchStones(
  cx: number,
  cz: number,
  lintelBottom: number,
  axis: Vec2Tuple,
  normal: Vec2Tuple,
  brokenSide: -1 | 0 | 1,
): DoorwayBox[] {
  const segments = DOORWAYS.archSegments
  const ring = DOORWAYS.archRing
  const rise = DOORWAYS.archRise
  const rx = ARCH_HALF_WIDTH
  const ry = Math.max(0.02, rise - ring * 0.5)
  const springY = lintelBottom - rise
  const depth = DOORWAYS.lintelDepth * ARCH_DEPTH_FACTOR

  const px = new Float64Array(ARCH_SAMPLES + 1)
  const py = new Float64Array(ARCH_SAMPLES + 1)
  const arc = new Float64Array(ARCH_SAMPLES + 1)

  for (let k = 0; k <= ARCH_SAMPLES; k++) {
    const t = (k / ARCH_SAMPLES) * Math.PI
    const [s, c] = sinCosHalfTurn(t)
    px[k] = -rx * c
    py[k] = springY + ry * s
    if (k > 0) {
      const dx = px[k] - px[k - 1]
      const dy = py[k] - py[k - 1]
      arc[k] = arc[k - 1] + Math.sqrt(dx * dx + dy * dy)
    }
  }

  const totalArc = arc[ARCH_SAMPLES]
  const stoneLen = (totalArc / segments) * ARCH_STONE_OVERLAP
  const mid = Math.floor(segments / 2)
  const dropped = new Set<number>()
  if (brokenSide !== 0) {
    for (let d = 0; d < DOORWAYS.brokenStones; d++) {
      const idx = mid + brokenSide * d
      if (idx >= 0 && idx < segments) dropped.add(idx)
    }
  }

  const stones: DoorwayBox[] = []
  let sampleIdx = 1
  for (let i = 0; i < segments; i++) {
    const target = ((i + 0.5) / segments) * totalArc
    while (sampleIdx < ARCH_SAMPLES && arc[sampleIdx] < target) sampleIdx++
    if (dropped.has(i)) continue

    const prevArc = arc[sampleIdx - 1]
    const span = arc[sampleIdx] - prevArc
    const frac = span > 1e-9 ? (target - prevArc) / span : 0
    const t = ((sampleIdx - 1 + frac) / ARCH_SAMPLES) * Math.PI
    const [s, c] = sinCosHalfTurn(t)
    const along = -rx * c
    const cy = springY + ry * s
    const roll = Math.atan2(-ry * c, rx * s)

    stones.push({
      centre: [cx + axis[0] * along, cy, cz + axis[1] * along],
      size: worldSize(axis, normal, stoneLen, ring, depth),
      roll,
    })
  }
  return stones
}

function buildSpandrels(
  cx: number,
  cz: number,
  lintelBottom: number,
  axis: Vec2Tuple,
  normal: Vec2Tuple,
  brokenSide: -1 | 0 | 1,
): DoorwayBox[] {
  const rise = DOORWAYS.archRise
  const ring = DOORWAYS.archRing
  const ry = Math.max(0.02, rise - ring * 0.5)
  const springY = lintelBottom - rise
  const depth = DOORWAYS.lintelDepth * SPANDREL_DEPTH_FACTOR
  const spandrels: DoorwayBox[] = []

  const ellipseYAt = (absAlong: number): number => {
    const u = Math.min(1, absAlong / ARCH_HALF_WIDTH)
    return springY + ry * Math.sqrt(Math.max(0, 1 - u * u))
  }

  const pushCornerBox = (side: -1 | 1, innerX: number, outerX: number, bottomY: number) => {
    const w = outerX - innerX
    const h = lintelBottom - bottomY
    if (w <= 0.005 || h <= 0.005) return
    const along = side * (innerX + w * 0.5)
    spandrels.push({
      centre: [cx + axis[0] * along, bottomY + h * 0.5, cz + axis[1] * along],
      size: worldSize(axis, normal, w, h, depth),
    })
  }

  const sideLimit = Math.ceil(DOORWAYS.archSegments / 2)
  for (const s of [-1, 1] as const) {
    const isBroken = brokenSide === s
    if (!isBroken || DOORWAYS.brokenStones < sideLimit) {
      pushCornerBox(s, SPANDREL_SPLIT_X, ARCH_HALF_WIDTH, ellipseYAt(SPANDREL_SPLIT_X))
    }
    if (!isBroken || DOORWAYS.brokenStones <= 1) {
      const innerBottom = Math.max(springY, ellipseYAt(SPANDREL_INNER_X) - ring * 0.25)
      pushCornerBox(s, SPANDREL_INNER_X, SPANDREL_SPLIT_X, innerBottom)
    }
  }
  return spandrels
}

/** Pure, deterministic layout of lintels, arch stones, spandrels, jambs, and rune inscriptions. */
export function doorwayLayout(plan: Plan, seed: number): DoorwaySpec[] {
  const half = plan.n / 2
  const lintelLength = 1 + 2 * DOORWAYS.lintelOverhang
  const lintelThick = DOORWAYS.lintelThickness
  const lintelDepth = DOORWAYS.lintelDepth

  return plan.doors.map((door) => {
    const cx = door.x - half + 0.5
    const cz = door.y - half + 0.5
    const floor = plan.sq[door.y * plan.n + door.x]?.h ?? 0
    const { normal, axis } = sideBasis(door.side)

    const arch = hashUnit(seed, door.exit, 1) < DOORWAYS.archChance
    let brokenSide: -1 | 0 | 1 = 0
    if (arch && DOORWAYS.brokenStones > 0 && hashUnit(seed, door.exit, 2) < DOORWAYS.brokenSideChance) {
      brokenSide = hashUnit(seed, door.exit, 3) < 0.5 ? -1 : 1
    }

    const lintelBottom = floor + DOORWAYS.lintelHeight
    const lintel: DoorwayBox = {
      centre: [cx, lintelBottom + lintelThick * 0.5, cz],
      size: worldSize(axis, normal, lintelLength, lintelThick, lintelDepth),
    }

    const stones = arch ? buildArchStones(cx, cz, lintelBottom, axis, normal, brokenSide) : []
    const spandrels = arch ? buildSpandrels(cx, cz, lintelBottom, axis, normal, brokenSide) : []

    const jambAlong = 0.5 + DOORWAYS.jambWidth * 0.5
    const jambCentreY = floor + DOORWAYS.lintelHeight * 0.5
    const jambOffsetN = -DOORWAYS.jambProud
    const jambSize = worldSize(axis, normal, DOORWAYS.jambWidth, DOORWAYS.lintelHeight, lintelDepth)
    const jambs: DoorwayBox[] = ([-1, 1] as const).map((s) => ({
      centre: [
        cx + axis[0] * (s * jambAlong) + normal[0] * jambOffsetN,
        jambCentreY,
        cz + axis[1] * (s * jambAlong) + normal[1] * jambOffsetN,
      ],
      size: jambSize,
    }))

    return {
      exit: door.exit,
      centre: { x: cx, z: cz },
      floor,
      side: door.side,
      normal,
      axis,
      arch,
      brokenSide,
      lintel,
      stones,
      spandrels,
      jambs,
      inscription: inscriptionFor(seed, door.exit),
    }
  })
}

type PlaqueSpan = [number, number]

function plaqueCentreSpans(
  plan: Plan,
  side: Door['side'],
  isNS: boolean,
  wallFixed: number,
  floorFixed: number,
  half: number,
  halfW: number,
  allowDoor?: Door,
): PlaqueSpan[] {
  const n = plan.n
  const wallSpans: PlaqueSpan[] = []
  let spanStart: number | null = null
  for (let i = 1; i < n - 1; i++) {
    const wallSq = isNS ? plan.sq[wallFixed * n + i] : plan.sq[i * n + wallFixed]
    const innerSq = isNS ? plan.sq[floorFixed * n + i] : plan.sq[i * n + floorFixed]
    const isAllowedDoor =
      allowDoor !== undefined && wallSq?.kind === 'door' && (isNS ? allowDoor.x : allowDoor.y) === i
    const ok = (wallSq?.kind === 'wall' || isAllowedDoor) && innerSq?.kind === 'floor'
    const lo = i - half
    if (ok) {
      if (spanStart === null) spanStart = lo
    } else if (spanStart !== null) {
      wallSpans.push([spanStart, lo])
      spanStart = null
    }
  }
  if (spanStart !== null) wallSpans.push([spanStart, n - 1 - half])

  const centreSpans: PlaqueSpan[] = []
  for (const [lo, hi] of wallSpans) {
    const cLo = lo + halfW
    const cHi = hi - halfW
    if (cLo <= cHi + 1e-9) centreSpans.push([cLo, cHi])
  }
  return centreSpans
}

function excludeDoorSpans(
  spans: PlaqueSpan[],
  doors: readonly Door[],
  side: Door['side'],
  isNS: boolean,
  half: number,
  forbidHalf: number,
  skipDoor?: Door,
): PlaqueSpan[] {
  let result = spans
  for (const door of doors) {
    if (door.side !== side || door === skipDoor) continue
    const doorU = (isNS ? door.x : door.y) - half + 0.5
    const exclLo = doorU - forbidHalf
    const exclHi = doorU + forbidHalf
    const next: PlaqueSpan[] = []
    for (const [lo, hi] of result) {
      if (exclHi <= lo || exclLo >= hi) {
        next.push([lo, hi])
      } else {
        if (lo < exclLo - 1e-9) next.push([lo, exclLo])
        if (exclHi < hi - 1e-9) next.push([exclHi, hi])
      }
    }
    result = next
  }
  return result
}

/** Pure, deterministic layout for the stair-top carved rune plaque, or null if none fits. */
export function plaqueLayout(plan: Plan, seed: number): PlaqueSpec | null {
  if (!plan.stairRise || plan.n < 3) return null

  const n = plan.n
  const half = n / 2
  const side = oppositeSide(plan.entrySide)
  const { normal: outNormal, axis } = sideBasis(side)
  const normal: Vec2Tuple = [-outNormal[0], -outNormal[1]]
  const isNS = side === 'north' || side === 'south'
  const wallFixed = side === 'north' || side === 'west' ? 0 : n - 1
  const floorFixed = side === 'north' || side === 'west' ? 1 : n - 2
  const faceFixed = side === 'north' || side === 'west' ? -half + 1 : half - 1

  let stairSum = 0
  let stairCount = 0
  for (let i = 1; i < n - 1; i++) {
    const innerSq = isNS ? plan.sq[floorFixed * n + i] : plan.sq[i * n + floorFixed]
    if (innerSq?.stair) {
      stairSum += i - half + 0.5
      stairCount++
    }
  }
  if (stairCount === 0) {
    for (let gy = 1; gy < n - 1; gy++) {
      for (let gx = 1; gx < n - 1; gx++) {
        if (plan.sq[gy * n + gx]?.stair) {
          stairSum += (isNS ? gx : gy) - half + 0.5
          stairCount++
        }
      }
    }
  }
  const targetU = stairCount > 0 ? stairSum / stairCount : 0

  const [plaqueW, plaqueH, plaqueD] = PLAQUE.size
  const halfW = plaqueW * 0.5
  const doorHalfSpan = 0.5 + Math.max(DOORWAYS.lintelOverhang, DOORWAYS.jambWidth)
  const forbidHalf = doorHalfSpan + halfW + PLAQUE.doorClearance

  let overDoor: Door | null = null
  let overDoorU = 0
  if (PLAQUE.overDoor) {
    let bestDoorDist = Infinity
    for (const door of plan.doors) {
      if (door.side !== side) continue
      const doorU = (isNS ? door.x : door.y) - half + 0.5
      const dist = Math.abs(doorU - targetU)
      if (dist <= 1 + 1e-9 && dist < bestDoorDist - 1e-9) {
        bestDoorDist = dist
        overDoor = door
        overDoorU = doorU
      }
    }
  }

  let placedOverDoor: Door | null = null
  let bestU = 0
  if (overDoor) {
    const overCentreSpans = excludeDoorSpans(
      plaqueCentreSpans(plan, side, isNS, wallFixed, floorFixed, half, halfW, overDoor),
      plan.doors,
      side,
      isNS,
      half,
      forbidHalf,
      overDoor,
    )
    if (overCentreSpans.some(([lo, hi]) => overDoorU >= lo - 1e-9 && overDoorU <= hi + 1e-9)) {
      placedOverDoor = overDoor
      bestU = overDoorU
    }
  }

  if (!placedOverDoor) {
    const centreSpans = excludeDoorSpans(
      plaqueCentreSpans(plan, side, isNS, wallFixed, floorFixed, half, halfW),
      plan.doors,
      side,
      isNS,
      half,
      forbidHalf,
    )
    if (centreSpans.length === 0) return null

    let bestDist = Infinity
    for (const [lo, hi] of centreSpans) {
      const candU = Math.max(lo, Math.min(hi, targetU))
      const dist = Math.abs(candU - targetU)
      if (dist < bestDist - 1e-9) {
        bestDist = dist
        bestU = candU
      }
    }
  }

  const iMin = Math.max(1, Math.floor(bestU - halfW + half + 1e-6))
  const iMax = Math.min(n - 2, Math.floor(bestU + halfW + half - 1e-6))
  let floor = -Infinity
  for (let i = iMin; i <= iMax; i++) {
    const innerSq = isNS ? plan.sq[floorFixed * n + i] : plan.sq[i * n + floorFixed]
    if (innerSq) floor = Math.max(floor, innerSq.h)
  }
  if (!Number.isFinite(floor)) floor = 0

  const faceX = isNS ? bestU : faceFixed
  const faceZ = isNS ? faceFixed : bestU
  let cy = floor + (placedOverDoor ? PLAQUE.overDoorHeight : PLAQUE.centreHeight)
  if (placedOverDoor) {
    const doorFloor = plan.sq[placedOverDoor.y * n + placedOverDoor.x]?.h ?? floor
    const lintelTop = doorFloor + DOORWAYS.lintelHeight + DOORWAYS.lintelThickness
    if (cy - plaqueH * 0.5 <= lintelTop) {
      cy = lintelTop + plaqueH * 0.5 + PLAQUE.doorClearance
    }
  }
  const slabOffset = PLAQUE.proud - plaqueD * 0.5
  const centre: Vec3Tuple = [
    faceX + normal[0] * slabOffset,
    cy,
    faceZ + normal[1] * slabOffset,
  ]

  const slab: DoorwayBox = {
    centre,
    size: worldSize(axis, normal, plaqueW, plaqueH, plaqueD),
  }

  const bw = PLAQUE.borderWidth
  const bd = PLAQUE.borderDepth
  const bx = faceX + normal[0] * PLAQUE.proud
  const bz = faceZ + normal[1] * PLAQUE.proud
  const horizSize = worldSize(axis, normal, plaqueW, bw, bd)
  const vertSize = worldSize(axis, normal, bw, plaqueH - 2 * bw, bd)
  const yOffset = (plaqueH - bw) * 0.5
  const xOffset = (plaqueW - bw) * 0.5
  const borders: DoorwayBox[] = [
    { centre: [bx, cy + yOffset, bz], size: horizSize },
    { centre: [bx, cy - yOffset, bz], size: horizSize },
    { centre: [bx - axis[0] * xOffset, cy, bz - axis[1] * xOffset], size: vertSize },
    { centre: [bx + axis[0] * xOffset, cy, bz + axis[1] * xOffset], size: vertSize },
  ]

  const lightOffset = PLAQUE.proud + PLAQUE.lightOffset
  return {
    side,
    normal,
    axis,
    floor,
    centre,
    slab,
    borders,
    light: {
      position: [faceX + normal[0] * lightOffset, cy, faceZ + normal[1] * lightOffset],
      color: [...PLAQUE.lightColor],
      intensity: PLAQUE.lightIntensity,
      distance: PLAQUE.lightDistance,
    },
    inscription: inscriptionFor(seed, PLAQUE.plaqueSalt),
  }
}

interface DoorwayEntry {
  spec: DoorwaySpec
  lintelMesh: THREE.Mesh
  stoneMeshes: THREE.Mesh[]
  spandrelMeshes: THREE.Mesh[]
  jambMeshes: THREE.Mesh[]
  revealMesh: THREE.Mesh
  spillMesh: THREE.Mesh
  lamp: THREE.PointLight
  runeMat: THREE.MeshStandardMaterial
  runeTex: THREE.DataTexture
  runeColorUniform: THREE.IUniform<THREE.Vector3>
  runeGlowUniform: THREE.IUniform<number>
  /** Inscription glow before the room's rune-light boost. */
  baseGlow: number
  cutAway: boolean
  revealActive: boolean
}

interface PlaqueEntry {
  spec: PlaqueSpec
  slabMesh: THREE.Mesh
  borderMeshes: THREE.Mesh[]
  light: THREE.PointLight
  runeMat: THREE.MeshStandardMaterial
  runeGlowUniform: THREE.IUniform<number>
  frameMat: THREE.MeshStandardMaterial
  runeTex: THREE.DataTexture
  cutAway: boolean
}

export function makeRuneTexture(text: string, [texW, texH]: [number, number], stroke: number): THREE.DataTexture {
  const mask = runeMask(text, texW, texH, stroke)
  const tex = new THREE.DataTexture(mask, texW, texH, THREE.RedFormat, THREE.UnsignedByteType)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

const BASALT_VERTEX_PREAMBLE = /* glsl */ `
varying vec3 vBasaltWorldPos;
`

const BASALT_VERTEX_BODY = /* glsl */ `#include <begin_vertex>
  vBasaltWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`

const BASALT_FRAGMENT_PREAMBLE = /* glsl */ `
varying vec3 vBasaltWorldPos;

float basaltHash3(vec3 p) {
  vec3 q = fract((p + vec3(1.3, 2.7, 4.1)) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float basaltValueNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(basaltHash3(i + vec3(0.0, 0.0, 0.0)), basaltHash3(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(basaltHash3(i + vec3(0.0, 1.0, 0.0)), basaltHash3(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
    mix(mix(basaltHash3(i + vec3(0.0, 0.0, 1.0)), basaltHash3(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(basaltHash3(i + vec3(0.0, 1.0, 1.0)), basaltHash3(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
    u.z
  );
}
`

const BASALT_COLOR_CHUNK = /* glsl */ `#include <color_fragment>
  float basaltTone = ${BASALT_DARKEN.toFixed(2)} * (${(1 - BASALT_NOISE_RANGE * 0.5).toFixed(2)} + ${BASALT_NOISE_RANGE.toFixed(2)} * basaltValueNoise(vBasaltWorldPos * ${BASALT_NOISE_SCALE.toFixed(2)}));
  diffuseColor.rgb *= basaltTone;
`

/** Carved basalt stone; props pass their own stone colour so they match the lit floor. */
export function makeBasaltMaterial(color?: THREE.Color): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: color ?? linearColor(SIDE_COLOR),
    roughness: 0.85,
    metalness: 0.05,
  })
  mat.customProgramCacheKey = () => 'basalt-lintel-stone-v1'
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      BASALT_VERTEX_PREAMBLE +
      s.vertexShader.replace('#include <begin_vertex>', BASALT_VERTEX_BODY)
    s.fragmentShader =
      BASALT_FRAGMENT_PREAMBLE +
      s.fragmentShader.replace('#include <color_fragment>', BASALT_COLOR_CHUNK)
  }
  return mat
}

function makeRuneMaterial(
  runeTex: THREE.DataTexture,
  axis: Vec2Tuple,
  boxWidth: number,
  boxHeight: number,
  visibleWidth: number,
  visibleHeight: number,
  borderGrooveScale: number,
  runeColorUniform: THREE.IUniform<THREE.Vector3>,
  runeGlowUniform: THREE.IUniform<number>,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: linearColor(SIDE_COLOR),
    roughness: 0.85,
    metalness: 0.05,
  })

  const uniforms: Record<string, THREE.IUniform> = {
    uRuneTex: { value: runeTex },
    uRuneAxis: { value: new THREE.Vector2(axis[0], axis[1]) },
    uLintelLength: { value: boxWidth },
    uLintelThickness: { value: boxHeight },
    uRuneVisibleSize: { value: new THREE.Vector2(visibleWidth, visibleHeight) },
    uBorderGrooveScale: { value: borderGrooveScale },
    uRuneColor: runeColorUniform,
    uRuneGlow: runeGlowUniform,
  }

  mat.customProgramCacheKey = () => 'basalt-lintel-rune-v3'
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      BASALT_VERTEX_PREAMBLE +
      /* glsl */ `
uniform vec2 uRuneAxis;
uniform float uLintelLength;
uniform float uLintelThickness;
varying vec2 vRuneUv;
` +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        BASALT_VERTEX_BODY +
          /* glsl */ `  vRuneUv = vec2(dot(position.xz, uRuneAxis) / uLintelLength + 0.5, 0.5 - position.y / uLintelThickness);
`,
      )

    s.fragmentShader =
      BASALT_FRAGMENT_PREAMBLE +
      /* glsl */ `
uniform sampler2D uRuneTex;
uniform float uLintelLength;
uniform float uLintelThickness;
uniform vec2 uRuneVisibleSize;
uniform float uBorderGrooveScale;
uniform vec3 uRuneColor;
uniform float uRuneGlow;
varying vec2 vRuneUv;
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          BASALT_COLOR_CHUNK +
            /* glsl */ `  float borderDistX = (0.5 - abs(vRuneUv.x - 0.5)) * uLintelLength;
  float borderDistY = (0.5 - abs(vRuneUv.y - 0.5)) * uLintelThickness;
  float borderDist = min(borderDistX, borderDistY);
  float borderFw = max(fwidth(borderDist), 1e-4);
  float borderEdge0 = max(0.0, ${LINTEL_BORDER_HALF_WIDTH.toFixed(3)} - borderFw);
  float borderEdge1 = max(borderEdge0 + 1e-4, ${LINTEL_BORDER_HALF_WIDTH.toFixed(3)} + borderFw);
  float borderGroove = (1.0 - smoothstep(borderEdge0, borderEdge1, abs(borderDist - ${LINTEL_BORDER_INSET.toFixed(2)}))) * uBorderGrooveScale;
  diffuseColor.rgb *= mix(1.0, ${LINTEL_BORDER_DARKEN.toFixed(2)}, borderGroove);

  // Fit the inscription to the visible opening or framed face.
  vec2 runeUv = vec2(
    (vRuneUv.x - 0.5) * uLintelLength / uRuneVisibleSize.x + 0.5,
    (vRuneUv.y - 0.5) * uLintelThickness / uRuneVisibleSize.y + 0.5
  );
  float runeDist = texture2D(uRuneTex, clamp(runeUv, 0.0, 1.0)).r;
  float runeFw = max(fwidth(runeDist), 1e-4);
  float runeEdge0 = max(0.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} - runeFw);
  float runeEdge1 = max(runeEdge0 + 1e-4, min(1.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} + runeFw));
  float runeGroove = 1.0 - smoothstep(runeEdge0, runeEdge1, runeDist);
  float coreEdge0 = max(0.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} - runeFw);
  float coreEdge1 = max(coreEdge0 + 1e-4, min(1.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} + runeFw));
  float runeCore = 1.0 - smoothstep(coreEdge0, coreEdge1, runeDist);
  diffuseColor.rgb *= mix(1.0, ${RUNE_GROOVE_DARKEN.toFixed(2)}, runeGroove);
`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += uRuneColor * uRuneGlow * runeCore;
`,
        )
  }
  return mat
}

function makeBoxMesh(
  box: DoorwayBox,
  material: THREE.Material | THREE.Material[],
  normal?: Vec2Tuple,
): THREE.Mesh {
  const geom = new THREE.BoxGeometry(box.size[0], box.size[1], box.size[2])
  const mesh = new THREE.Mesh(geom, material)
  mesh.position.set(box.centre[0], box.centre[1], box.centre[2])
  if (box.roll && normal) {
    mesh.quaternion.setFromAxisAngle(new THREE.Vector3(normal[0], 0, normal[1]), box.roll)
  }
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function makeRevealMaterial(color: Vec3Tuple, glow: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: {
        value: new THREE.Vector3(color[0], color[1], color[2]).multiplyScalar(glow * REVEAL_GLOW_SCALE),
      },
    },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float horiz = smoothstep(0.0, 0.3, vUv.x) * smoothstep(0.0, 0.3, 1.0 - vUv.x);
  float vert = 1.0 - smoothstep(0.0, 1.0, vUv.y);
  float alpha = horiz * vert;
  gl_FragColor = vec4(uColor, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.DoubleSide,
  })
}

function revealRotationY(side: Door['side']): number {
  switch (side) {
    case 'north':
      return 0
    case 'south':
      return Math.PI
    case 'east':
      return -Math.PI / 2
    case 'west':
      return Math.PI / 2
  }
}

function buildRevealSheet(
  spec: DoorwaySpec,
  geometry: THREE.PlaneGeometry,
  material: THREE.ShaderMaterial,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(
    spec.centre.x + spec.normal[0] * REVEAL_CENTRE_OFFSET,
    spec.floor + DOORWAYS.lintelHeight * 0.5,
    spec.centre.z + spec.normal[1] * REVEAL_CENTRE_OFFSET,
  )
  mesh.rotation.y = revealRotationY(spec.side)
  mesh.userData.noGBuffer = true
  mesh.visible = false
  return mesh
}

function makeSpillMaterial(color: Vec3Tuple, spill: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: {
        value: new THREE.Vector3(color[0], color[1], color[2]).multiplyScalar(spill),
      },
    },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float distAlong = 1.0 - vUv.y;
  float forward = 1.0 - smoothstep(0.0, 1.0, distAlong);
  float sideDist = abs(vUv.x - 0.5) * 2.0;
  float across = 1.0 - smoothstep(0.15, 1.0, sideDist);
  float alpha = forward * forward * across;
  gl_FragColor = vec4(uColor, alpha);
}
`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  })
}

function buildSpillSheet(
  spec: DoorwaySpec,
  geometry: THREE.PlaneGeometry,
  material: THREE.ShaderMaterial,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material)
  const centreOffset = -(INNER_WALL_OFFSET + DOORWAYS.spillLength * 0.5)
  mesh.position.set(
    spec.centre.x + spec.normal[0] * centreOffset,
    spec.floor + SPILL_FLOOR_OFFSET,
    spec.centre.z + spec.normal[1] * centreOffset,
  )
  mesh.rotation.y = revealRotationY(spec.side)
  mesh.userData.noGBuffer = true
  mesh.visible = false
  return mesh
}

/** Three.js doorway meshes, stair rune plaque, carved runes, warm lamps, and exit-state controls for a Plan. */
export class Doorways {
  readonly group = new THREE.Group()
  private readonly entries: DoorwayEntry[] = []
  private plaque: PlaqueEntry | null = null
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly basaltMaterial: THREE.MeshStandardMaterial
  private readonly revealMaterial: THREE.ShaderMaterial
  private readonly spillMaterial: THREE.ShaderMaterial
  private disposed = false
  private runeLight = 0

  constructor(plan: Plan, seed: number) {
    this.basaltMaterial = makeBasaltMaterial()

    this.revealMaterial = makeRevealMaterial(DOORWAYS.trueExitColor, DOORWAYS.trueExitGlow)
    this.spillMaterial = makeSpillMaterial(DOORWAYS.trueExitColor, DOORWAYS.trueExitSpill)

    const revealGeometry = new THREE.PlaneGeometry(1, DOORWAYS.lintelHeight)
    this.geometries.push(revealGeometry)

    const spillGeometry = new THREE.PlaneGeometry(1 + 2 * DOORWAYS.jambWidth, DOORWAYS.spillLength)
    spillGeometry.rotateX(-Math.PI / 2)
    this.geometries.push(spillGeometry)

    const lintelLength = 1 + 2 * DOORWAYS.lintelOverhang
    const specs = doorwayLayout(plan, seed)

    for (const spec of specs) {
      const runeTex = makeRuneTexture(spec.inscription, DOORWAYS.inscriptionTexture, DOORWAYS.inscriptionStroke)

      const runeColorUniform: THREE.IUniform<THREE.Vector3> = {
        value: new THREE.Vector3(
          DOORWAYS.inscriptionColor[0],
          DOORWAYS.inscriptionColor[1],
          DOORWAYS.inscriptionColor[2],
        ),
      }
      const runeGlowUniform: THREE.IUniform<number> = { value: DOORWAYS.inscriptionGlow }

      const runeMat = makeRuneMaterial(
        runeTex,
        spec.axis,
        lintelLength,
        DOORWAYS.lintelThickness,
        LINTEL_VISIBLE_WIDTH,
        DOORWAYS.lintelThickness,
        1.0,
        runeColorUniform,
        runeGlowUniform,
      )

      const lintelMats: THREE.Material[] = [
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
      ]
      lintelMats[roomFaceIndex(spec.side)] = runeMat

      const lintelMesh = makeBoxMesh(spec.lintel, lintelMats)
      this.geometries.push(lintelMesh.geometry)
      this.group.add(lintelMesh)

      const stoneMeshes: THREE.Mesh[] = []
      for (const stone of spec.stones) {
        const stoneMesh = makeBoxMesh(stone, this.basaltMaterial, spec.normal)
        this.geometries.push(stoneMesh.geometry)
        stoneMeshes.push(stoneMesh)
        this.group.add(stoneMesh)
      }

      const spandrelMeshes: THREE.Mesh[] = []
      for (const spandrel of spec.spandrels) {
        const spandrelMesh = makeBoxMesh(spandrel, this.basaltMaterial)
        this.geometries.push(spandrelMesh.geometry)
        spandrelMeshes.push(spandrelMesh)
        this.group.add(spandrelMesh)
      }

      const jambMeshes: THREE.Mesh[] = []
      for (const jamb of spec.jambs) {
        const jambMesh = makeBoxMesh(jamb, this.basaltMaterial)
        this.geometries.push(jambMesh.geometry)
        jambMeshes.push(jambMesh)
        this.group.add(jambMesh)
      }

      const revealMesh = buildRevealSheet(spec, revealGeometry, this.revealMaterial)
      this.group.add(revealMesh)

      const spillMesh = buildSpillSheet(spec, spillGeometry, this.spillMaterial)
      this.group.add(spillMesh)

      const lamp = new THREE.PointLight(
        linearColor(DOORWAYS.lampColor),
        DOORWAYS.lampIntensity,
        DOORWAYS.lampDistance,
      )
      lamp.castShadow = false
      lamp.position.set(
        spec.centre.x - spec.normal[0] * LAMP_INSET,
        spec.floor + DOORWAYS.lintelHeight * LAMP_HEIGHT_FACTOR,
        spec.centre.z - spec.normal[1] * LAMP_INSET,
      )
      this.group.add(lamp)

      this.entries.push({
        spec,
        lintelMesh,
        stoneMeshes,
        spandrelMeshes,
        jambMeshes,
        revealMesh,
        spillMesh,
        lamp,
        runeMat,
        runeTex,
        runeColorUniform,
        runeGlowUniform,
        baseGlow: DOORWAYS.inscriptionGlow,
        cutAway: false,
        revealActive: false,
      })
    }

    const plaqueSpec = plaqueLayout(plan, seed)
    if (plaqueSpec) {
      const runeTex = makeRuneTexture(plaqueSpec.inscription, PLAQUE.runeTexture, PLAQUE.runeStroke)
      const runeColorUniform: THREE.IUniform<THREE.Vector3> = {
        value: new THREE.Vector3(PLAQUE.color[0], PLAQUE.color[1], PLAQUE.color[2]),
      }
      const runeGlowUniform: THREE.IUniform<number> = { value: PLAQUE.glow }
      const runeMat = makeRuneMaterial(
        runeTex,
        plaqueSpec.axis,
        PLAQUE.size[0],
        PLAQUE.size[1],
        PLAQUE.size[0] - 2 * PLAQUE.borderWidth,
        PLAQUE.size[1] - 2 * PLAQUE.borderWidth,
        0.0,
        runeColorUniform,
        runeGlowUniform,
      )
      // Brass-gold plate so the plaque stands apart from the basalt doorway lintels.
      runeMat.color = linearColor(PLAQUE.plateColor)
      runeMat.metalness = PLAQUE.plateMetalness
      runeMat.roughness = PLAQUE.plateRoughness
      const frameMat = new THREE.MeshStandardMaterial({
        color: linearColor(PLAQUE.frameColor),
        metalness: PLAQUE.frameMetalness,
        roughness: PLAQUE.frameRoughness,
      })

      const slabMats: THREE.Material[] = [
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
        this.basaltMaterial,
      ]
      slabMats[roomFaceIndex(plaqueSpec.side)] = runeMat

      const slabMesh = makeBoxMesh(plaqueSpec.slab, slabMats)
      this.geometries.push(slabMesh.geometry)
      this.group.add(slabMesh)

      const borderMeshes: THREE.Mesh[] = []
      for (const border of plaqueSpec.borders) {
        const borderMesh = makeBoxMesh(border, frameMat)
        this.geometries.push(borderMesh.geometry)
        borderMeshes.push(borderMesh)
        this.group.add(borderMesh)
      }

      const light = new THREE.PointLight(
        linearColor(plaqueSpec.light.color),
        plaqueSpec.light.intensity,
        plaqueSpec.light.distance,
      )
      light.castShadow = false
      light.position.set(plaqueSpec.light.position[0], plaqueSpec.light.position[1], plaqueSpec.light.position[2])
      this.group.add(light)

      this.plaque = {
        spec: plaqueSpec,
        slabMesh,
        borderMeshes,
        light,
        runeMat,
        runeGlowUniform,
        frameMat,
        runeTex,
        cutAway: false,
      }
    }
  }

  /** Room rune-light boost (lighting.runeGlow): inscriptions and the plaque glow (1 + boost) times brighter. */
  setRuneLight(boost: number): void {
    if (this.disposed) return
    this.runeLight = Math.max(0, boost)
    for (const entry of this.entries) {
      if (!entry.revealActive) entry.runeGlowUniform.value = entry.baseGlow * (1 + this.runeLight)
    }
    if (this.plaque) this.plaque.runeGlowUniform.value = PLAQUE.glow * (1 + this.runeLight)
  }

  /** Apply exit reveal or DM-only marker state without leaking hidden data into the public room look. */
  setExitState(state: ExitState | null): void {
    if (this.disposed) return
    const trueExit = state?.trueExit ?? null
    const revealed = Boolean(state?.revealed) && trueExit !== null
    const dm = Boolean(state?.dm) && !revealed && trueExit !== null

    for (const entry of this.entries) {
      const isTrue = trueExit !== null && entry.spec.exit === trueExit
      const isRevealed = isTrue && revealed
      const isDm = isTrue && dm

      const [color, glow, lampIntensity] = isRevealed
        ? [
            DOORWAYS.trueExitColor,
            Math.min(DOORWAYS.trueExitGlow, REVEALED_RUNE_GLOW_CAP),
            DOORWAYS.lampIntensity * DOORWAYS.trueExitLampBoost,
          ]
        : isDm
          ? [DOORWAYS.dmMarkerColor, DOORWAYS.dmMarkerGlow, DOORWAYS.lampIntensity]
          : [DOORWAYS.inscriptionColor, DOORWAYS.inscriptionGlow, DOORWAYS.lampIntensity]

      entry.runeColorUniform.value.set(color[0], color[1], color[2])
      // The revealed true exit keeps its own capped glow; other inscriptions follow the room's rune-light.
      entry.baseGlow = glow
      entry.runeGlowUniform.value = isRevealed ? glow : glow * (1 + this.runeLight)
      entry.lamp.intensity = lampIntensity
      entry.revealActive = isRevealed
      this.applyVisibility(entry)
    }
  }

  /** Hide camera-side doorway masonry and markers (keeping lamps) to match the wall cutaway. */
  updateCutaway(camDirXZ: THREE.Vector2, cut: number, halfN: number): void {
    if (this.disposed) return
    const activeCut = cut > 0.5
    const threshold = halfN - 1.6

    for (const entry of this.entries) {
      const along = entry.spec.centre.x * camDirXZ.x + entry.spec.centre.z * camDirXZ.y
      entry.cutAway = activeCut && along > threshold
      this.applyVisibility(entry)
    }

    if (this.plaque) {
      const along = this.plaque.spec.centre[0] * camDirXZ.x + this.plaque.spec.centre[2] * camDirXZ.y
      this.plaque.cutAway = activeCut && along > threshold
      const show = !this.plaque.cutAway
      this.plaque.slabMesh.visible = show
      for (const border of this.plaque.borderMeshes) border.visible = show
    }
  }

  /** Release all doorway and plaque geometries, materials, rune textures, and point lights. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    for (const geom of this.geometries) geom.dispose()
    this.geometries.length = 0

    this.basaltMaterial.dispose()
    this.revealMaterial.dispose()
    this.spillMaterial.dispose()

    for (const entry of this.entries) {
      entry.runeMat.dispose()
      entry.runeTex.dispose()
      entry.lamp.dispose()
    }
    this.entries.length = 0

    if (this.plaque) {
      this.plaque.runeMat.dispose()
      this.plaque.frameMat.dispose()
      this.plaque.runeTex.dispose()
      this.plaque.light.dispose()
      this.plaque = null
    }

    this.group.clear()
  }

  private applyVisibility(entry: DoorwayEntry): void {
    const show = !entry.cutAway
    entry.lintelMesh.visible = show
    for (const stone of entry.stoneMeshes) stone.visible = show
    for (const spandrel of entry.spandrelMeshes) spandrel.visible = show
    for (const jamb of entry.jambMeshes) jamb.visible = show
    entry.revealMesh.visible = show && entry.revealActive
    entry.spillMesh.visible = show && entry.revealActive
  }
}
