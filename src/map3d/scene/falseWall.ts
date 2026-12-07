// Revealed false wall 3D overlay: pure deterministic layout (falseWallLayout)
// returning PropSpec entries built by TerrainProps without modifying the room's stone.
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import type { PropSpec, RgbColor } from './props'

type Range = [number, number]

interface FalseWallConfig {
  openingWidth: number
  openingHeight: number
  openingDepth: number
  openingColor: RgbColor
  innerColor: RgbColor
  innerWidthScale: number
  innerHeightScale: number
  innerInset: number
  jambRadius: number
  jambSegments: Range
  jambMaxTilt: number
  lintelHeight: number
  fallenStones: Range
  stoneSize: Range
  stoneLengthScale: Range
}

interface InnerFace {
  side: Side
  nx: number
  ny: number
  faceX: number
  faceZ: number
  normX: number
  normZ: number
  axisX: number
  axisZ: number
}

const FALSE_WALL = map3dData.falseWall as unknown as FalseWallConfig
const MAX_STONE_HEIGHT = 0.28
const MAX_STONE_DIST_FROM_FACE = 0.25
const STONE_INSET = 0.002
const ALONG_EDGE_INSET = 0.005

function squareSeed(x: number, y: number): number {
  let h = 0x811c9dc5
  h = Math.imul(h ^ (x + 1), 0x01000193)
  h = Math.imul(h ^ (y + 1), 0x01000193)
  return h >>> 0
}

function randRange(rnd: () => number, [min, max]: Range): number {
  return min + rnd() * (max - min)
}

function randInt(rnd: () => number, [min, max]: Range): number {
  return min + Math.floor(rnd() * (max - min + 1))
}

function worldSize(
  axisX: number,
  axisZ: number,
  normX: number,
  normZ: number,
  along: number,
  height: number,
  depth: number,
): [number, number, number] {
  return [
    Math.abs(axisX) * along + Math.abs(normX) * depth,
    height,
    Math.abs(axisZ) * along + Math.abs(normZ) * depth,
  ]
}

function innerFacesFor(n: number, x: number, y: number): InnerFace[] {
  const half = n / 2
  const faces: InnerFace[] = []
  if (x === 0) {
    faces.push({
      side: 'west',
      nx: 1,
      ny: y,
      faceX: -half + 1,
      faceZ: y - half + 0.5,
      normX: 1,
      normZ: 0,
      axisX: 0,
      axisZ: 1,
    })
  }
  if (x === n - 1) {
    faces.push({
      side: 'east',
      nx: n - 2,
      ny: y,
      faceX: half - 1,
      faceZ: y - half + 0.5,
      normX: -1,
      normZ: 0,
      axisX: 0,
      axisZ: 1,
    })
  }
  if (y === 0) {
    faces.push({
      side: 'north',
      nx: x,
      ny: 1,
      faceX: x - half + 0.5,
      faceZ: -half + 1,
      normX: 0,
      normZ: 1,
      axisX: 1,
      axisZ: 0,
    })
  }
  if (y === n - 1) {
    faces.push({
      side: 'south',
      nx: x,
      ny: n - 2,
      faceX: x - half + 0.5,
      faceZ: half - 1,
      normX: 0,
      normZ: -1,
      axisX: 1,
      axisZ: 0,
    })
  }
  return faces
}

/** Pure, deterministic layout of the revealed false wall passage, frame, and fallen stones. */
export function falseWallLayout(plan: Plan, square: { x: number; y: number } | null): PropSpec[] {
  if (!square) return []
  const { x, y } = square
  const n = plan.n
  if (n < 3 || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
    return []
  }

  const wallSq = plan.sq[y * n + x]
  if (!wallSq) return []

  const faces = innerFacesFor(n, x, y)
  if (faces.length === 0) return []

  const preferred = faces.length > 1 ? faces.filter((f) => f.side !== plan.entrySide) : faces
  const face = preferred.find((f) => plan.sq[f.ny * n + f.nx]?.kind === 'floor')
  if (!face) return []

  const neighbourSq = plan.sq[face.ny * n + face.nx]
  const floorY = neighbourSq.h
  const openingH = Math.min(FALSE_WALL.openingHeight, Math.max(0, wallSq.top - floorY))
  if (openingH <= 0) return []

  const { nx, ny, faceX, faceZ, normX, normZ, axisX, axisZ } = face
  const wallSquare: [number, number] = [x, y]
  const neighbourSquare: [number, number] = [nx, ny]
  const out: PropSpec[] = []

  // Dark passage opening centred on the inner face, plus a recessed lighter navy depth box.
  out.push({
    id: 'false-wall',
    part: 'opening',
    shape: 'box',
    centre: [faceX, floorY + openingH * 0.5, faceZ],
    size: worldSize(axisX, axisZ, normX, normZ, FALSE_WALL.openingWidth, openingH, FALSE_WALL.openingDepth),
    rotation: [0, 0, 0],
    material: 'opening',
    square: wallSquare,
    color: FALSE_WALL.openingColor,
  })

  const innerW = FALSE_WALL.openingWidth * FALSE_WALL.innerWidthScale
  const innerH = openingH * FALSE_WALL.innerHeightScale
  out.push({
    id: 'false-wall',
    part: 'opening-inner',
    shape: 'box',
    centre: [
      faceX - normX * FALSE_WALL.innerInset,
      floorY + innerH * 0.5,
      faceZ - normZ * FALSE_WALL.innerInset,
    ],
    size: worldSize(axisX, axisZ, normX, normZ, innerW, innerH, FALSE_WALL.openingDepth),
    rotation: [0, 0, 0],
    material: 'opening',
    square: wallSquare,
    color: FALSE_WALL.innerColor,
  })

  // Stacked basalt hex jamb drums flanking the opening and a hexPrism lintel across the top.
  const rnd = seeded(squareSeed(x, y))
  const frameOffsetN = Math.max(0, FALSE_WALL.openingDepth * 0.5 - FALSE_WALL.jambRadius * 0.4)
  const jambAlong = Math.min(0.5 - FALSE_WALL.jambRadius, FALSE_WALL.openingWidth * 0.5 + FALSE_WALL.jambRadius)
  const jambYaw = axisX !== 0 ? Math.PI / 6 : 0

  for (const side of [-1, 1] as const) {
    const along = side * jambAlong
    const segCount = randInt(rnd, FALSE_WALL.jambSegments)
    const weights: number[] = []
    let weightSum = 0
    for (let k = 0; k < segCount; k++) {
      const w = 0.75 + rnd() * 0.5
      weights.push(w)
      weightSum += w
    }

    let curY = floorY
    for (let k = 0; k < segCount; k++) {
      const segH = openingH * (weights[k] / weightSum)
      const segR = FALSE_WALL.jambRadius * (0.91 + rnd() * 0.08)
      const tiltX = (rnd() * 2 - 1) * FALSE_WALL.jambMaxTilt
      const tiltZ = (rnd() * 2 - 1) * FALSE_WALL.jambMaxTilt
      const segYaw = jambYaw + (rnd() - 0.5) * 0.35
      const halfAlongBound = segR + segH * 0.5 * (Math.abs(tiltX) + Math.abs(tiltZ))
      const maxAlong = Math.max(0, 0.5 - halfAlongBound - 0.002)
      const segAlong = Math.max(-maxAlong, Math.min(maxAlong, along + (rnd() - 0.5) * 0.016))
      const segNormOff = frameOffsetN + (rnd() - 0.5) * 0.014

      out.push({
        id: 'false-wall',
        part: 'jamb',
        shape: 'hexPrism',
        centre: [
          faceX + axisX * segAlong + normX * segNormOff,
          curY + segH * 0.5,
          faceZ + axisZ * segAlong + normZ * segNormOff,
        ],
        size: [segR * 2, segH, segR * 2],
        rotation: [tiltX, segYaw, tiltZ],
        material: 'basalt',
        square: wallSquare,
      })
      curY += segH
    }
  }

  const lintelWidth = Math.min(1, FALSE_WALL.openingWidth + FALSE_WALL.jambRadius * 4)
  const lintelDiam = FALSE_WALL.lintelHeight
  const lintelYaw = axisX !== 0 ? 0 : Math.PI * 0.5
  out.push({
    id: 'false-wall',
    part: 'lintel',
    shape: 'hexPrism',
    centre: [
      faceX + normX * frameOffsetN,
      floorY + openingH + lintelDiam * 0.5,
      faceZ + normZ * frameOffsetN,
    ],
    size: [lintelDiam, lintelWidth, lintelDiam],
    rotation: [0, lintelYaw, Math.PI * 0.5],
    material: 'basalt',
    square: wallSquare,
  })

  // Low fallen basalt column chunks hugging the wall inside the inward neighbour square.
  const stoneCount = randInt(rnd, FALSE_WALL.fallenStones)
  for (let i = 0; i < stoneCount; i++) {
    const d = Math.min(MAX_STONE_HEIGHT, randRange(rnd, FALSE_WALL.stoneSize))
    const len = d * randRange(rnd, FALSE_WALL.stoneLengthScale)
    const yaw = rnd() * Math.PI * 2
    const cosY = Math.abs(Math.cos(yaw))
    const sinY = Math.abs(Math.sin(yaw))
    const halfX = 0.5 * (len * cosY + d * sinY)
    const halfZ = 0.5 * (len * sinY + d * cosY)
    const halfAlong = Math.abs(axisX) * halfX + Math.abs(axisZ) * halfZ
    const halfNorm = Math.abs(normX) * halfX + Math.abs(normZ) * halfZ

    const alongLim = Math.max(
      0,
      Math.min(FALSE_WALL.openingWidth * 0.5 + FALSE_WALL.jambRadius * 2, 0.5 - halfAlong - ALONG_EDGE_INSET),
    )
    const alongOff = (rnd() * 2 - 1) * alongLim
    const minDist = halfNorm + STONE_INSET
    const maxDist = Math.max(minDist, MAX_STONE_DIST_FROM_FACE - halfNorm - STONE_INSET)
    const distFromFace = minDist + rnd() * (maxDist - minDist)

    out.push({
      id: 'false-wall',
      part: 'fallen-stone',
      shape: 'hexPrism',
      centre: [
        faceX + axisX * alongOff + normX * distFromFace,
        floorY + d * 0.5,
        faceZ + axisZ * alongOff + normZ * distFromFace,
      ],
      size: [d, len, d],
      rotation: [0, yaw, Math.PI * 0.5],
      material: 'basalt',
      square: neighbourSquare,
    })
  }

  return out
}
