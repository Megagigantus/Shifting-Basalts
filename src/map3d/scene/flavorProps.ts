// Decorative 3D props for rolled floor 1 and floor 2 room flavor details.
// Pure and deterministic: reads only Plan, public RoomLook, seed, and map-3d.json.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { flavorDraws } from './flavorLook'
import type { PropMaterial, PropShape, PropSpec, RgbColor } from './props'

type Range = [number, number]

interface WaxFlowersConfig {
  squares: Range
  waxDrips: Range
  dripRadius: Range
  dripHeight: Range
  flowers: Range
  flowerSize: Range
  flowerColors: RgbColor[]
  petalHeight: number
  leafHeight: number
}

interface ChalkArrowsConfig {
  squares: Range
  shaftLength: Range
  headLength: Range
  lineWidth: number
  lineHeight: number
  minAngleDeg: number
}

interface SwallowedPlacardConfig {
  placardSize: [number, number, number]
  insetScale: [number, number, number]
  strokes: Range
  strokeHeight: number
  strokeThickness: number
  tiltRad: Range
  rollRad: Range
  yawTwistRad: Range
  sinkY: number
  wallOffset: number
}

interface SurveyBeaconConfig {
  radius: number
  height: number
  tiltDeg: Range
  bandHeight: number
  dentScale: number
  dentHeight: number
  lensRadius: number
  lensHeight: number
  lensGlow: number
  lightIntensity: number
  lightDistance: number
}

interface LodgeTagConfig {
  tagSize: [number, number, number]
  heightAboveFloor: Range
  maxRollRad: number
  nailRadius: number
  nailHeight: number
  strokes: Range
  strokeHeight: number
  strokeThickness: number
  inkColor: RgbColor
}

interface FlickeringStriderConfig {
  height: number
  opacity: number
  glow: number
  stepAngle: number
  torsoLean: number
}

interface AbandonedGearConfig {
  squares: Range
  lanternSize: number
  crackWidth: number
  bedrollRadius: number
  bedrollLength: number
  strapWidth: number
  bootSize: [number, number, number]
  bootShaftHeight: number
  bootShaftFlare: number
  soleColor: RgbColor
}

interface ScratchedTalliesConfig {
  groups: Range
  marksPerGroup: number
  heightAboveFloor: Range
  markHeight: number
  markWidth: number
  markDepth: number
  markSpacing: number
  groupGap: number
}

interface FlavorPropsData {
  'wax-flowers'?: WaxFlowersConfig
  'chalk-arrows'?: ChalkArrowsConfig
  'swallowed-placard'?: SwallowedPlacardConfig
  'survey-beacon'?: SurveyBeaconConfig
  'lodge-tag'?: LodgeTagConfig
  'flickering-strider'?: FlickeringStriderConfig
  'abandoned-gear'?: AbandonedGearConfig
  'scratched-tallies'?: ScratchedTalliesConfig
}

const FLAVOR_PROPS = map3dData.flavorProps as unknown as FlavorPropsData
const FLOOR_JITTER = map3dData.heights.floorJitter
const FLOOR_RING_LIFT = FLOOR_JITTER + 0.02
const PILASTER_SPACING = map3dData.walls.pilasterSpacing
const PROP_MATERIALS = map3dData.propMaterials as unknown as {
  iron: RgbColor
  flowerLeaf: RgbColor
  placardInset: RgbColor
  beaconLens: RgbColor
}
const IRON_COLOR = PROP_MATERIALS.iron
const FLOWER_LEAF_COLOR = PROP_MATERIALS.flowerLeaf
const PLACARD_INSET_COLOR = PROP_MATERIALS.placardInset
const BEACON_LENS_COLOR = PROP_MATERIALS.beaconLens
const SQUARE_HALF_LIMIT = 0.495

interface WallFace {
  side: Side
  faceX: number
  faceZ: number
  normX: number
  normZ: number
  axisX: number
  axisZ: number
  yaw: number
  isPilaster: boolean
  isFrontWall: boolean
  isWallish: boolean
}

interface CandidateSquare {
  gx: number
  gy: number
  cx: number
  cz: number
  floorY: number
  faces: WallFace[]
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const randRange = (rnd: () => number, [min, max]: Range): number => min + rnd() * (max - min)
const randInt = (rnd: () => number, [min, max]: Range): number => min + Math.floor(rnd() * (max - min + 1))

function flavorSeed(roomSeed: number, kind: string): number {
  let h = (roomSeed ^ 0x811c9dc5) >>> 0
  for (let i = 0; i < kind.length; i++) {
    h ^= kind.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

function shuffle<T>(items: T[], rnd: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
  return items
}

function eulerForUpAxis(upDir: THREE.Vector3): [number, number, number] {
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), upDir.clone().normalize())
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
  return [e.x, e.y, e.z]
}

function rotY(lx: number, lz: number, yaw: number): [number, number] {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [lx * c + lz * s, -lx * s + lz * c]
}

function isPilasterWallSquare(wx: number, wy: number, n: number): boolean {
  const onNS = wy === 0 || wy === n - 1
  const onWE = wx === 0 || wx === n - 1
  if (onNS === onWE) return false
  const along = onNS ? wx : wy
  return along % PILASTER_SPACING === Math.floor(PILASTER_SPACING / 2)
}

function faceScore(face: WallFace): number {
  return (face.isWallish ? 8 : 0) + (face.isFrontWall ? 4 : 0) + (face.isPilaster ? 0 : 1)
}

function collectCandidates(
  plan: Plan,
  look: Pick<RoomLook, 'structure' | 'exits'>,
): CandidateSquare[] {
  const n = plan.n
  const half = n / 2
  const blocked = new Set<string>()

  for (const route of Object.values(plan.routes)) {
    for (const q of route) blocked.add(`${q.x},${q.y}`)
  }
  for (const piece of look.structure) {
    for (let dy = 0; dy < piece.h; dy++) {
      for (let dx = 0; dx < piece.w; dx++) {
        blocked.add(`${piece.x + dx},${piece.y + dy}`)
      }
    }
  }
  for (const exit of look.exits) blocked.add(`${exit.x},${exit.y}`)
  for (const door of plan.doors) blocked.add(`${door.x},${door.y}`)
  for (const q of plan.entry) blocked.add(`${q.x},${q.y}`)
  if (plan.pit) {
    for (let dy = 0; dy < plan.pit.h; dy++) {
      for (let dx = 0; dx < plan.pit.w; dx++) {
        blocked.add(`${plan.pit.x + dx},${plan.pit.y + dy}`)
      }
    }
  }

  const dirs: readonly { dx: number; dy: number; side: Side; normX: number; normZ: number; axisX: number; axisZ: number }[] = [
    { dx: 0, dy: -1, side: 'north', normX: 0, normZ: 1, axisX: 1, axisZ: 0 },
    { dx: 0, dy: 1, side: 'south', normX: 0, normZ: -1, axisX: -1, axisZ: 0 },
    { dx: -1, dy: 0, side: 'west', normX: 1, normZ: 0, axisX: 0, axisZ: -1 },
    { dx: 1, dy: 0, side: 'east', normX: -1, normZ: 0, axisX: 0, axisZ: 1 },
  ]

  const candidates: CandidateSquare[] = []
  for (let gy = 1; gy < n - 1; gy++) {
    for (let gx = 1; gx < n - 1; gx++) {
      const sq = plan.sq[gy * n + gx]
      if (!sq || sq.kind !== 'floor' || sq.jump || sq.feature) continue
      if (blocked.has(`${gx},${gy}`)) continue

      const cx = gx - half + 0.5
      const cz = gy - half + 0.5
      const faces: WallFace[] = []

      for (const dir of dirs) {
        const wx = gx + dir.dx
        const wy = gy + dir.dy
        const nb = plan.sq[wy * n + wx]
        if (!nb) continue
        const isWall = nb.kind === 'wall'
        const isWallish = nb.kind === 'block' && Boolean(nb.wallish)
        if (!isWall && !isWallish) continue

        faces.push({
          side: dir.side,
          faceX: cx + dir.dx * 0.5,
          faceZ: cz + dir.dy * 0.5,
          normX: dir.normX,
          normZ: dir.normZ,
          axisX: dir.axisX,
          axisZ: dir.axisZ,
          yaw: Math.atan2(dir.normX, dir.normZ),
          isPilaster: isWall && isPilasterWallSquare(wx, wy, n),
          isFrontWall: dir.side === plan.entrySide,
          isWallish,
        })
      }

      faces.sort((a, b) => faceScore(a) - faceScore(b))
      candidates.push({ gx, gy, cx, cz, floorY: sq.h, faces })
    }
  }

  // Sort wall-adjacent squares first.
  candidates.sort((a, b) => (a.faces.length > 0 ? 0 : 1) - (b.faces.length > 0 ? 0 : 1))
  return candidates
}

function pickSquares(
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  count: number,
  rnd: () => number,
  opts: { wallOnly?: boolean; preferPilaster?: boolean } = {},
): CandidateSquare[] {
  const free = candidates.filter((c) => !used.has(`${c.gx},${c.gy}`))
  const wallAdj = free.filter((c) => c.faces.length > 0)
  const interior = opts.wallOnly ? [] : free.filter((c) => c.faces.length === 0)

  let orderedWall: CandidateSquare[]
  if (opts.preferPilaster) {
    const pilasterVisible = shuffle(
      wallAdj.filter((c) => !c.faces[0].isWallish && !c.faces[0].isFrontWall && c.faces[0].isPilaster),
      rnd,
    )
    const visible = shuffle(
      wallAdj.filter((c) => !c.faces[0].isWallish && !c.faces[0].isFrontWall && !c.faces[0].isPilaster),
      rnd,
    )
    const otherWall = shuffle(
      wallAdj.filter((c) => c.faces[0].isWallish || c.faces[0].isFrontWall),
      rnd,
    )
    orderedWall = [...pilasterVisible, ...visible, ...otherWall]
  } else {
    const visible = shuffle(
      wallAdj.filter((c) => !c.faces[0].isWallish && !c.faces[0].isFrontWall),
      rnd,
    )
    const otherWall = shuffle(
      wallAdj.filter((c) => c.faces[0].isWallish || c.faces[0].isFrontWall),
      rnd,
    )
    orderedWall = [...visible, ...otherWall]
  }

  const ordered = [...orderedWall, ...shuffle(interior, rnd)]
  const picked = ordered.slice(0, count)
  for (const c of picked) used.add(`${c.gx},${c.gy}`)
  return picked
}

function layoutWaxFlowers(
  cfg: WaxFlowersConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const sqCount = randInt(rnd, cfg.squares)
  const picked = pickSquares(candidates, used, sqCount, rnd)
  if (picked.length === 0) return

  const palette = cfg.flowerColors.length > 0 ? cfg.flowerColors : ([[0.72, 0.16, 0.14]] as RgbColor[])
  const surfaceBase = FLOOR_JITTER

  for (const cand of picked) {
    const square: [number, number] = [cand.gx, cand.gy]
    const face = cand.faces[0]
    const surfaceY = cand.floorY + surfaceBase

    const spotInSquare = (margin: number): [number, number] => {
      const lim = Math.max(0.02, SQUARE_HALF_LIMIT - margin)
      if (face) {
        const along = (rnd() * 2 - 1) * lim
        const fromWall = margin + 0.04 + rnd() * 0.3
        const wx = face.faceX + face.axisX * along + face.normX * fromWall
        const wz = face.faceZ + face.axisZ * along + face.normZ * fromWall
        return [clamp(wx, cand.cx - lim, cand.cx + lim), clamp(wz, cand.cz - lim, cand.cz + lim)]
      }
      return [
        cand.cx + (rnd() * 2 - 1) * Math.min(0.38, lim),
        cand.cz + (rnd() * 2 - 1) * Math.min(0.38, lim),
      ]
    }

    const dripCount = randInt(rnd, cfg.waxDrips)
    for (let i = 0; i < dripCount; i++) {
      const r = randRange(rnd, cfg.dripRadius)
      const h = Math.min(0.028, randRange(rnd, cfg.dripHeight))
      const [wx, wz] = spotInSquare(r)
      out.push({
        id: 'wax-flowers',
        part: 'wax-drip',
        shape: 'cylinder',
        centre: [wx, surfaceY + h * 0.5, wz],
        size: [r * 2, h, r * 2],
        rotation: [0, rnd() * Math.PI * 2, 0],
        material: 'wax',
        square,
      })
    }

    const flowerCount = randInt(rnd, cfg.flowers)
    for (let i = 0; i < flowerCount; i++) {
      const span = randRange(rnd, cfg.flowerSize)
      const bloomR = span * 0.5
      const [fx, fz] = spotInSquare(bloomR * 1.12 + 0.01)
      const color = palette[(i + Math.floor(rnd() * palette.length)) % palette.length]
      const petalCount = 4 + Math.floor(rnd() * 2)
      const petalDiam = span * 0.52
      const petalOffset = bloomR - petalDiam * 0.5
      const petalH = Math.min(0.025, cfg.petalHeight)
      const baseAngle = rnd() * Math.PI * 2

      for (let p = 0; p < petalCount; p++) {
        const pa = baseAngle + (p / petalCount) * Math.PI * 2 + (rnd() - 0.5) * 0.3
        out.push({
          id: 'wax-flowers',
          part: 'flower',
          shape: 'cone',
          centre: [
            fx + Math.cos(pa) * petalOffset,
            surfaceY + petalH * 0.5 + 0.002,
            fz + Math.sin(pa) * petalOffset,
          ],
          size: [petalDiam, petalH, petalDiam * 0.82],
          rotation: [0, -pa, 0],
          material: 'flower',
          square,
          segments: 6,
          color,
        })
      }

      const leafLen = span * 0.44
      const leafW = span * 0.16
      const leafH = Math.min(0.02, cfg.leafHeight)
      const leafOffset = bloomR * 0.65
      for (let l = 0; l < 2; l++) {
        const la = baseAngle + ((l + 0.5) / 2) * Math.PI * 2 + (rnd() - 0.5) * 0.4
        out.push({
          id: 'wax-flowers',
          part: 'flower-leaf',
          shape: 'box',
          centre: [fx + Math.cos(la) * leafOffset, surfaceY + leafH * 0.5 + 0.001, fz + Math.sin(la) * leafOffset],
          size: [leafLen, leafH, leafW],
          rotation: [0, -la, 0],
          material: 'flower',
          square,
          color: FLOWER_LEAF_COLOR,
        })
      }
    }
  }
}

function pickArrowAngles(count: number, minAngleDeg: number, rnd: () => number): number[] {
  if (count <= 0) return []
  const sector = (Math.PI * 2) / count
  const minRad = (minAngleDeg * Math.PI) / 180
  const maxJitter = Math.max(0, (sector - minRad) * 0.42)
  const base = rnd() * Math.PI * 2
  const angles: number[] = []
  for (let i = 0; i < count; i++) {
    angles.push((base + i * sector + (rnd() * 2 - 1) * maxJitter + Math.PI * 2) % (Math.PI * 2))
  }
  return shuffle(angles, rnd)
}

function layoutChalkArrows(
  cfg: ChalkArrowsConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const count = randInt(rnd, cfg.squares)
  const picked = pickSquares(candidates, used, count, rnd)
  if (picked.length === 0) return

  const angles = pickArrowAngles(picked.length, cfg.minAngleDeg, rnd)

  for (let i = 0; i < picked.length; i++) {
    const cand = picked[i]
    const square: [number, number] = [cand.gx, cand.gy]
    const dirAngle = angles[i]
    const shaftLen = randRange(rnd, cfg.shaftLength)
    const headLen = randRange(rnd, cfg.headLength)
    const lineW = cfg.lineWidth
    const lineH = cfg.lineHeight
    const chalkY = cand.floorY + FLOOR_RING_LIFT

    const fx = Math.cos(dirAngle)
    const fz = Math.sin(dirAngle)
    const headSpread = 0.65
    const endShaftX = fx * shaftLen * 0.5
    const endShaftZ = fz * shaftLen * 0.5
    let minLx = Math.min(-endShaftX, endShaftX)
    let maxLx = Math.max(-endShaftX, endShaftX)
    let minLz = Math.min(-endShaftZ, endShaftZ)
    let maxLz = Math.max(-endShaftZ, endShaftZ)

    const tipRelX = fx * shaftLen * 0.5
    const tipRelZ = fz * shaftLen * 0.5
    for (const side of [-1, 1] as const) {
      const headAngle = dirAngle + Math.PI + side * headSpread
      const endX = tipRelX + Math.cos(headAngle) * headLen
      const endZ = tipRelZ + Math.sin(headAngle) * headLen
      minLx = Math.min(minLx, tipRelX, endX)
      maxLx = Math.max(maxLx, tipRelX, endX)
      minLz = Math.min(minLz, tipRelZ, endZ)
      maxLz = Math.max(maxLz, tipRelZ, endZ)
    }

    const pad = lineW * 0.6
    const oxMin = -SQUARE_HALF_LIMIT + pad - minLx
    const oxMax = SQUARE_HALF_LIMIT - pad - maxLx
    const ozMin = -SQUARE_HALF_LIMIT + pad - minLz
    const ozMax = SQUARE_HALF_LIMIT - pad - maxLz
    const ox = oxMin <= oxMax ? clamp((rnd() * 2 - 1) * 0.14, oxMin, oxMax) : (oxMin + oxMax) * 0.5
    const oz = ozMin <= ozMax ? clamp((rnd() * 2 - 1) * 0.14, ozMin, ozMax) : (ozMin + ozMax) * 0.5

    out.push({
      id: 'chalk-arrows',
      part: 'chalk-shaft',
      shape: 'box',
      centre: [cand.cx + ox, chalkY, cand.cz + oz],
      size: [shaftLen, lineH, lineW],
      rotation: [0, -dirAngle, 0],
      material: 'chalk',
      square,
    })

    const tipX = cand.cx + ox + tipRelX
    const tipZ = cand.cz + oz + tipRelZ
    for (const side of [-1, 1] as const) {
      const headAngle = dirAngle + Math.PI + side * headSpread
      out.push({
        id: 'chalk-arrows',
        part: 'chalk-head',
        shape: 'box',
        centre: [
          tipX + Math.cos(headAngle) * headLen * 0.5,
          chalkY,
          tipZ + Math.sin(headAngle) * headLen * 0.5,
        ],
        size: [headLen, lineH, lineW],
        rotation: [0, -headAngle, 0],
        material: 'chalk',
        square,
      })
    }
  }
}

function layoutSwallowedPlacard(
  cfg: SwallowedPlacardConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const picked = pickSquares(candidates, used, 1, rnd, { wallOnly: true })
  if (picked.length === 0) return

  const cand = picked[0]
  const face = cand.faces[0]
  const square: [number, number] = [cand.gx, cand.gy]
  const [pw, ph, pt] = cfg.placardSize

  const tilt = randRange(rnd, cfg.tiltRad)
  const roll = (rnd() < 0.5 ? 1 : -1) * randRange(rnd, cfg.rollRad)
  const yawTwist = (rnd() < 0.5 ? 1 : -1) * randRange(rnd, cfg.yawTwistRad)
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, face.yaw + yawTwist, roll, 'YXZ'))
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
  const rot: [number, number, number] = [e.x, e.y, e.z]

  const localX = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
  const localY = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
  const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(q)

  const along = (rnd() * 2 - 1) * 0.2
  const px = face.faceX + face.axisX * along + face.normX * cfg.wallOffset
  const py = cand.floorY + ph * 0.5 - cfg.sinkY
  const pz = face.faceZ + face.axisZ * along + face.normZ * cfg.wallOffset

  out.push({
    id: 'swallowed-placard',
    part: 'placard',
    shape: 'box',
    centre: [px, py, pz],
    size: [pw, ph, pt],
    rotation: rot,
    material: 'brass',
    square,
  })

  const [iwScale, ihScale, it] = cfg.insetScale
  const insetW = pw * iwScale
  const insetH = ph * ihScale
  const insetOff = pt * 0.5 + it * 0.5 - 0.001
  out.push({
    id: 'swallowed-placard',
    part: 'placard-inset',
    shape: 'box',
    centre: [px + localZ.x * insetOff, py + localZ.y * insetOff, pz + localZ.z * insetOff],
    size: [insetW, insetH, it],
    rotation: rot,
    material: 'brass',
    color: PLACARD_INSET_COLOR,
    square,
  })

  // Unreadable raised strokes across the exposed upper part of the inset.
  const strokeCount = randInt(rnd, cfg.strokes)
  const strokeOff = pt * 0.5 + it + cfg.strokeThickness * 0.4
  for (let i = 0; i < strokeCount; i++) {
    const t = strokeCount > 1 ? i / (strokeCount - 1) : 0.5
    const ly = insetH * (0.04 + t * 0.28)
    const strokeW = insetW * (0.28 + rnd() * 0.36)
    const lx = (rnd() * 2 - 1) * (insetW * 0.36 - strokeW * 0.5)
    out.push({
      id: 'swallowed-placard',
      part: 'placard-stroke',
      shape: 'box',
      centre: [
        px + localX.x * lx + localY.x * ly + localZ.x * strokeOff,
        py + localX.y * lx + localY.y * ly + localZ.y * strokeOff,
        pz + localX.z * lx + localY.z * ly + localZ.z * strokeOff,
      ],
      size: [strokeW, cfg.strokeHeight, cfg.strokeThickness],
      rotation: rot,
      material: 'brass',
      square,
    })
  }
}

function layoutSurveyBeacon(
  cfg: SurveyBeaconConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const picked = pickSquares(candidates, used, 1, rnd, { wallOnly: true })
  if (picked.length === 0) return

  const cand = picked[0]
  const face = cand.faces[0]
  const square: [number, number] = [cand.gx, cand.gy]
  const r = cfg.radius
  const h = cfg.height

  const tiltRad = (randRange(rnd, cfg.tiltDeg) * Math.PI) / 180
  const azimuth = rnd() * Math.PI * 2
  const upDir = new THREE.Vector3(
    Math.cos(azimuth) * Math.sin(tiltRad),
    Math.cos(tiltRad),
    Math.sin(azimuth) * Math.sin(tiltRad),
  ).normalize()
  const rot = eulerForUpAxis(upDir)

  const horizReach = r + (h + cfg.lensHeight) * Math.sin(tiltRad)
  const lim = Math.max(0.02, SQUARE_HALF_LIMIT - horizReach - 0.01)
  const along = (rnd() * 2 - 1) * Math.min(0.22, lim)
  const fromWall = Math.max(horizReach + 0.03, 0.22 + rnd() * 0.06)
  const bx = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - lim, cand.cx + lim)
  const bz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - lim, cand.cz + lim)

  const baseY = cand.floorY + r * Math.sin(tiltRad)
  const pointAlong = (s: number): [number, number, number] => [
    bx + upDir.x * s,
    baseY + upDir.y * s,
    bz + upDir.z * s,
  ]

  const lowerH = h * 0.44
  const upperH = h * 0.44
  out.push({
    id: 'survey-beacon',
    part: 'beacon-body',
    shape: 'cylinder',
    centre: pointAlong(lowerH * 0.5),
    size: [r * 2, lowerH, r * 2],
    rotation: rot,
    material: 'cable',
    color: IRON_COLOR,
    square,
  })
  out.push({
    id: 'survey-beacon',
    part: 'beacon-body',
    shape: 'cylinder',
    centre: pointAlong(h - upperH * 0.5),
    size: [r * 2, upperH, r * 2],
    rotation: rot,
    material: 'cable',
    color: IRON_COLOR,
    square,
  })

  // Small dent: slightly inset ring around the waist between the lower and upper halves.
  const dentR = r * cfg.dentScale
  out.push({
    id: 'survey-beacon',
    part: 'beacon-dent',
    shape: 'ring',
    centre: pointAlong(h * 0.5),
    size: [dentR * 2, cfg.dentHeight, dentR * 2],
    rotation: rot,
    material: 'cable',
    color: IRON_COLOR,
    innerRadius: dentR * 0.45,
    segments: 16,
    square,
  })

  // Two brass bands.
  const bandD = r * 1.05 * 2
  for (const frac of [0.24, 0.78]) {
    out.push({
      id: 'survey-beacon',
      part: 'beacon-band',
      shape: 'cylinder',
      centre: pointAlong(h * frac),
      size: [bandD, cfg.bandHeight, bandD],
      rotation: rot,
      material: 'brass',
      square,
    })
  }

  // Cyan lens on top (noGBuffer).
  out.push({
    id: 'survey-beacon',
    part: 'beacon-lens',
    shape: 'cylinder',
    centre: pointAlong(h + cfg.lensHeight * 0.5),
    size: [cfg.lensRadius * 2, cfg.lensHeight, cfg.lensRadius * 2],
    rotation: rot,
    material: 'beaconLens',
    glow: cfg.lensGlow,
    noGBuffer: true,
    square,
  })

  // Faint cyan point light.
  out.push({
    id: 'survey-beacon',
    part: 'beacon-light',
    shape: 'light',
    centre: pointAlong(h + cfg.lensHeight + 0.02),
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'beaconLens',
    color: BEACON_LENS_COLOR,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
    square,
  })
}

function layoutLodgeTag(
  cfg: LodgeTagConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const picked = pickSquares(candidates, used, 1, rnd, { wallOnly: true, preferPilaster: true })
  if (picked.length === 0) return

  const cand = picked[0]
  const face = cand.faces[0]
  const square: [number, number] = [cand.gx, cand.gy]
  const [tagW, tagH, tagT] = cfg.tagSize

  const tagY = cand.floorY + randRange(rnd, cfg.heightAboveFloor)
  const along = (rnd() * 2 - 1) * 0.18
  const normOff = tagT * 0.5 + 0.004
  const roll = (rnd() < 0.5 ? 1 : -1) * (0.04 + rnd() * Math.max(0.01, cfg.maxRollRad - 0.04))

  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, roll, 'YXZ'))
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
  const rot: [number, number, number] = [e.x, e.y, e.z]

  const localX = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
  const localY = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
  const localZ = new THREE.Vector3(0, 0, 1).applyQuaternion(q)

  const px = face.faceX + face.axisX * along + face.normX * normOff
  const pz = face.faceZ + face.axisZ * along + face.normZ * normOff

  out.push({
    id: 'lodge-tag',
    part: 'lodge-tag',
    shape: 'box',
    centre: [px, tagY, pz],
    size: [tagW, tagH, tagT],
    rotation: rot,
    material: 'paper',
    square,
  })

  // Dark iron nail head near the top center of the tag.
  const nailLocalY = tagH * 0.36
  const nailLocalZ = tagT * 0.5 + cfg.nailHeight * 0.35
  const nailRot = eulerForUpAxis(new THREE.Vector3(face.normX, 0, face.normZ))
  out.push({
    id: 'lodge-tag',
    part: 'tag-nail',
    shape: 'cylinder',
    centre: [
      px + localY.x * nailLocalY + localZ.x * nailLocalZ,
      tagY + localY.y * nailLocalY + localZ.y * nailLocalZ,
      pz + localY.z * nailLocalY + localZ.z * nailLocalZ,
    ],
    size: [cfg.nailRadius * 2, cfg.nailHeight, cfg.nailRadius * 2],
    rotation: nailRot,
    material: 'cable',
    color: IRON_COLOR,
    square,
  })

  // 2 or 3 faded ink strokes across the paper tag.
  const strokeCount = randInt(rnd, cfg.strokes)
  const strokeOffZ = tagT * 0.5 + cfg.strokeThickness * 0.5
  for (let i = 0; i < strokeCount; i++) {
    const t = strokeCount > 1 ? i / (strokeCount - 1) : 0.5
    const ly = tagH * (0.12 - t * 0.38)
    const strokeW = tagW * (0.38 + rnd() * 0.32)
    const lx = (rnd() * 2 - 1) * (tagW * 0.34 - strokeW * 0.5)
    out.push({
      id: 'lodge-tag',
      part: 'tag-stroke',
      shape: 'box',
      centre: [
        px + localX.x * lx + localY.x * ly + localZ.x * strokeOffZ,
        tagY + localX.y * lx + localY.y * ly + localZ.y * strokeOffZ,
        pz + localX.z * lx + localY.z * ly + localZ.z * strokeOffZ,
      ],
      size: [strokeW, cfg.strokeHeight, cfg.strokeThickness],
      rotation: rot,
      material: 'paper',
      color: cfg.inkColor,
      square,
    })
  }
}

function layoutFlickeringStrider(
  cfg: FlickeringStriderConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const picked = pickSquares(candidates, used, 1, rnd, { wallOnly: true })
  if (picked.length === 0) return

  const cand = picked[0]
  const face = cand.faces[0]
  const square: [number, number] = [cand.gx, cand.gy]
  const scale = cfg.height / 0.55

  const lim = Math.max(0.05, SQUARE_HALF_LIMIT - 0.16 * scale)
  const along = (rnd() * 2 - 1) * Math.min(0.24, lim)
  const fromWall = 0.24 + rnd() * 0.08
  const bx = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - lim, cand.cx + lim)
  const bz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - lim, cand.cz + lim)

  const alongWallYaw = Math.atan2(face.axisX, face.axisZ)
  const yaw = alongWallYaw + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.6

  const addLimb = (
    lx: number,
    ly: number,
    lz: number,
    size: [number, number, number],
    pitch: number,
  ): void => {
    const [wx, wz] = rotY(lx * scale, lz * scale, yaw)
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'))
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
    out.push({
      id: 'flickering-strider',
      part: 'strider-body',
      shape: 'ellipsoid',
      centre: [bx + wx, cand.floorY + ly * scale, bz + wz],
      size: [size[0] * scale, size[1] * scale, size[2] * scale],
      rotation: [e.x, e.y, e.z],
      material: 'stride',
      opacity: cfg.opacity,
      glow: cfg.glow,
      noGBuffer: true,
      square,
    })
  }

  const legZ = 0.5 * 0.27 * Math.sin(cfg.stepAngle)
  const armZ = 0.5 * 0.2 * Math.sin(cfg.stepAngle * 0.9)

  // Torso
  addLimb(0, 0.355, 0, [0.13, 0.19, 0.08], cfg.torsoLean)
  // Head
  addLimb(0, 0.5025, 0.02, [0.085, 0.095, 0.085], cfg.torsoLean * 0.5)
  // Two legs (mid-step: one forward, one back)
  addLimb(0.038, 0.14, legZ, [0.055, 0.27, 0.055], -cfg.stepAngle)
  addLimb(-0.038, 0.14, -legZ, [0.055, 0.27, 0.055], cfg.stepAngle)
  // Two arms (counter-swinging)
  addLimb(0.085, 0.33, -armZ, [0.042, 0.2, 0.042], cfg.stepAngle * 0.9)
  addLimb(-0.085, 0.33, armZ, [0.042, 0.2, 0.042], -cfg.stepAngle * 0.9)
}

function addCrackedLantern(
  cfg: AbandonedGearConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  yaw: number,
  out: PropSpec[],
): void {
  const cylD = cfg.lanternSize * 0.78
  const cylL = cfg.lanternSize
  const baseCapD = cylD * 1.04
  const midY = floorY + baseCapD * 0.5
  const axisX = -Math.cos(yaw)
  const axisZ = Math.sin(yaw)

  const addCyl = (part: string, along: number, diam: number, len: number, material: PropMaterial) => {
    out.push({
      id: 'abandoned-gear',
      part,
      shape: 'cylinder',
      centre: [cx + axisX * along, midY, cz + axisZ * along],
      size: [diam, len, diam],
      rotation: [0, yaw, Math.PI * 0.5],
      material,
      square,
    })
  }

  addCyl('lantern', 0, cylD * 0.76, cylL * 0.84, 'brass')
  addCyl('lantern-glass', 0, cylD * 0.9, cylL * 0.5, 'lanternGlass')
  addCyl('lantern-base', -cylL * 0.39, baseCapD, cylL * 0.22, 'brass')
  addCyl('lantern-cap', cylL * 0.36, cylD, cylL * 0.18, 'brass')
  addCyl('lantern-chimney', cylL * 0.48, cylD * 0.62, cylL * 0.1, 'brass')

  // Darker crack line across the glass globe.
  out.push({
    id: 'abandoned-gear',
    part: 'lantern-crack',
    shape: 'box',
    centre: [cx, midY + cylD * 0.44, cz],
    size: [cylL * 0.44, cfg.crackWidth, cfg.crackWidth],
    rotation: [0, yaw + 0.52, 0.18],
    material: 'cable',
    color: IRON_COLOR,
    square,
  })

  for (const side of [-1, 1] as const) {
    const [gx, gz] = rotY(0, side * cylD * 0.25, yaw)
    out.push({
      id: 'abandoned-gear',
      part: 'lantern-guard',
      shape: 'box',
      centre: [cx + gx, midY + cylD * 0.42, cz + gz],
      size: [cylL * 0.56, 0.008, 0.008],
      rotation: [0, yaw, 0],
      material: 'brass',
      square,
    })
  }

  const handleTubeR = 0.006
  const handleMajorR = cylD * 0.32
  const handleOffset = cylL * 0.53 + handleMajorR * 0.7
  out.push({
    id: 'abandoned-gear',
    part: 'lantern-handle',
    shape: 'torus',
    centre: [cx + axisX * handleOffset, midY, cz + axisZ * handleOffset],
    size: [(handleMajorR + handleTubeR) * 2, handleTubeR * 2, (handleMajorR + handleTubeR) * 2],
    rotation: [0, 0, 0],
    material: 'brass',
    square,
    torusTubeRadius: handleTubeR,
  })
}

function addBedroll(
  cfg: AbandonedGearConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  yaw: number,
  out: PropSpec[],
): void {
  const diam = cfg.bedrollRadius * 2
  const len = cfg.bedrollLength
  const strapDiam = diam * 1.05
  const midY = floorY + strapDiam * 0.5
  const axisX = -Math.cos(yaw)
  const axisZ = Math.sin(yaw)

  out.push({
    id: 'abandoned-gear',
    part: 'bedroll',
    shape: 'cylinder',
    centre: [cx, midY, cz],
    size: [diam, len, diam],
    rotation: [0, yaw, Math.PI * 0.5],
    material: 'blanket',
    square,
  })

  for (const sign of [-1, 1] as const) {
    const along = sign * len * 0.28
    out.push({
      id: 'abandoned-gear',
      part: 'bedroll-strap',
      shape: 'cylinder',
      centre: [cx + axisX * along, midY, cz + axisZ * along],
      size: [strapDiam, cfg.strapWidth, strapDiam],
      rotation: [0, yaw, Math.PI * 0.5],
      material: 'leather',
      square,
    })
  }
}

function addSingleBoot(
  cfg: AbandonedGearConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  yaw: number,
  out: PropSpec[],
): void {
  const [bl, bh, bw] = cfg.bootSize
  const shaftH = cfg.bootShaftHeight
  const soleH = bh * 0.2
  const heelH = bh * 0.3
  const footH = bh * 0.56
  const shaftBaseD = bw * 0.84
  const dirX = [Math.cos(yaw), -Math.sin(yaw)] as const
  const rot: [number, number, number] = [0, yaw, 0]

  const emitBootPart = (
    part: string,
    shape: PropShape,
    lx: number,
    ly: number,
    size: [number, number, number],
    opts: { color?: RgbColor; topScale?: number } = {},
  ) => {
    out.push({
      id: 'abandoned-gear',
      part,
      shape,
      centre: [cx + dirX[0] * lx, floorY + ly, cz + dirX[1] * lx],
      size,
      rotation: rot,
      material: 'leather',
      square,
      ...(opts.color ? { color: opts.color } : {}),
      ...(opts.topScale !== undefined ? { topScale: opts.topScale } : {}),
    })
  }

  emitBootPart('boot-heel', 'box', -bl * 0.32, heelH * 0.5, [bl * 0.32, heelH, bw * 1.04], { color: cfg.soleColor })
  emitBootPart('boot-sole', 'box', bl * 0.08, soleH * 0.5, [bl * 0.72, soleH, bw * 1.06], { color: cfg.soleColor })
  emitBootPart('boot-foot', 'ellipsoid', -bl * 0.1, heelH * 0.75 + footH * 0.5, [bl * 0.62, footH * 1.04, bw * 0.98])
  emitBootPart('boot-toe', 'ellipsoid', bl * 0.22, soleH + footH * 0.38, [bl * 0.54, footH * 0.82, bw * 0.96])
  emitBootPart(
    'boot-shaft',
    'cylinder',
    -bl * 0.24,
    heelH * 0.75 + footH * 0.55 + shaftH * 0.5,
    [shaftBaseD, shaftH, shaftBaseD],
    { topScale: cfg.bootShaftFlare },
  )
}

function layoutAbandonedGear(
  cfg: AbandonedGearConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const desired = randInt(rnd, cfg.squares)
  const picked = pickSquares(candidates, used, desired, rnd, { wallOnly: true })
  if (picked.length < 2) {
    const extra = pickSquares(candidates, used, desired - picked.length, rnd)
    picked.push(...extra)
  }
  if (picked.length === 0) return

  const spotInCand = (cand: CandidateSquare, margin: number, alongBias = 0): [number, number] => {
    const lim = Math.max(0.02, SQUARE_HALF_LIMIT - margin)
    const face = cand.faces[0]
    if (face) {
      const along = clamp(alongBias + (rnd() * 2 - 1) * 0.16, -lim, lim)
      const fromWall = Math.max(margin + 0.03, 0.2 + rnd() * 0.1)
      return [
        clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - lim, cand.cx + lim),
        clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - lim, cand.cz + lim),
      ]
    }
    return [
      cand.cx + clamp(alongBias + (rnd() * 2 - 1) * 0.16, -lim, lim),
      cand.cz + (rnd() * 2 - 1) * Math.min(0.24, lim),
    ]
  }

  const sq0 = picked[0]
  const sq1 = picked[1 % picked.length]
  const sq2 = picked[2 % picked.length]

  const [lx, lz] = spotInCand(sq0, cfg.lanternSize * 0.75, picked.length === 1 ? -0.18 : 0)
  addCrackedLantern(cfg, lx, lz, sq0.floorY, [sq0.gx, sq0.gy], rnd() * Math.PI * 2, out)

  const [bx, bz] = spotInCand(sq1, cfg.bedrollLength * 0.52)
  const bedrollYaw = (sq1.faces[0]?.yaw ?? 0) + (rnd() - 0.5) * 0.5
  addBedroll(cfg, bx, bz, sq1.floorY, [sq1.gx, sq1.gy], bedrollYaw, out)

  const [kx, kz] = spotInCand(sq2, cfg.bootSize[0] * 0.55, picked.length < 3 ? 0.18 : 0)
  addSingleBoot(cfg, kx, kz, sq2.floorY, [sq2.gx, sq2.gy], rnd() * Math.PI * 2, out)
}

function layoutScratchedTallies(
  cfg: ScratchedTalliesConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const picked = pickSquares(candidates, used, 1, rnd, { wallOnly: true, preferPilaster: true })
  if (picked.length === 0) return

  const cand = picked[0]
  const face = cand.faces[0]
  const square: [number, number] = [cand.gx, cand.gy]

  const groupCount = randInt(rnd, cfg.groups)
  const marksPerGroup = cfg.marksPerGroup
  const markH = cfg.markHeight
  const markW = cfg.markWidth
  const markD = cfg.markDepth
  const spacing = cfg.markSpacing
  const gap = cfg.groupGap

  const groupWidth = (marksPerGroup - 1) * spacing + markW
  const groupStep = groupWidth + gap
  const totalWidth = (groupCount - 1) * groupStep + groupWidth
  const maxOffset = Math.max(0, 0.48 - totalWidth * 0.5)
  const centerAlong = (rnd() * 2 - 1) * Math.min(0.03, maxOffset)
  const startAlong = centerAlong - totalWidth * 0.5 + groupWidth * 0.5

  const minCenterY = cfg.heightAboveFloor[0] + markH * 0.5 + 0.01
  const maxHeightAllowed = face.isPilaster ? cfg.heightAboveFloor[1] : Math.min(cfg.heightAboveFloor[1], 0.88)
  const maxCenterY = Math.max(minCenterY, maxHeightAllowed - markH * 0.5 - 0.01)
  const baseY = cand.floorY + minCenterY + rnd() * (maxCenterY - minCenterY)

  for (let g = 0; g < groupCount; g++) {
    const isLast = g === groupCount - 1
    const count = isLast ? 1 + Math.floor(rnd() * Math.max(1, marksPerGroup - 1)) : marksPerGroup
    const groupCenterAlong = startAlong + g * groupStep
    const groupStartAlong = groupCenterAlong - ((marksPerGroup - 1) * spacing) * 0.5

    for (let m = 0; m < count; m++) {
      const a = groupStartAlong + m * spacing + (rnd() - 0.5) * 0.002
      const y = baseY + (rnd() - 0.5) * 0.01
      const h = markH * (0.88 + rnd() * 0.22)
      const tilt = (rnd() - 0.5) * 0.1
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, tilt, 'YXZ'))
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
      const normOff = markD * 0.5 + 0.002

      out.push({
        id: 'scratched-tallies',
        part: 'tally-mark',
        shape: 'box',
        centre: [
          face.faceX + face.axisX * a + face.normX * normOff,
          y,
          face.faceZ + face.axisZ * a + face.normZ * normOff,
        ],
        size: [markW, h, markD],
        rotation: [e.x, e.y, e.z],
        material: 'scratch',
        square,
      })
    }

    if (!isLast) {
      const span = (marksPerGroup - 1) * spacing + markW * 0.5
      const slashLen = Math.hypot(span, markH * 0.85)
      const slashAngle = Math.atan2(span, markH * 0.85)
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, slashAngle, 'YXZ'))
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
      const normOff = markD + 0.002

      out.push({
        id: 'scratched-tallies',
        part: 'tally-slash',
        shape: 'box',
        centre: [
          face.faceX + face.axisX * groupCenterAlong + face.normX * normOff,
          baseY,
          face.faceZ + face.axisZ * groupCenterAlong + face.normZ * normOff,
        ],
        size: [markW, slashLen, markD],
        rotation: [e.x, e.y, e.z],
        material: 'scratch',
        square,
      })
    }
  }
}

/** Pure, deterministic layout of decorative 3D props for rolled floor 1 and floor 2 flavor details. */
export function flavorLayout(
  plan: Plan,
  look: Pick<RoomLook, 'flavorFloor' | 'flavor' | 'structure' | 'exits'>,
  seed: number,
): PropSpec[] {
  const draws = flavorDraws(look)
  if (draws.length === 0) return []

  const candidates = collectCandidates(plan, look)
  if (candidates.length === 0) return []

  const used = new Set<string>()
  const out: PropSpec[] = []

  for (const draw of draws) {
    const rnd = seeded(flavorSeed(seed, draw.kind))
    switch (draw.kind) {
      case 'wax-flowers':
        if (FLAVOR_PROPS['wax-flowers']) {
          layoutWaxFlowers(FLAVOR_PROPS['wax-flowers'], candidates, used, rnd, out)
        }
        break
      case 'chalk-arrows':
        if (FLAVOR_PROPS['chalk-arrows']) {
          layoutChalkArrows(FLAVOR_PROPS['chalk-arrows'], candidates, used, rnd, out)
        }
        break
      case 'swallowed-placard':
        if (FLAVOR_PROPS['swallowed-placard']) {
          layoutSwallowedPlacard(FLAVOR_PROPS['swallowed-placard'], candidates, used, rnd, out)
        }
        break
      case 'survey-beacon':
        if (FLAVOR_PROPS['survey-beacon']) {
          layoutSurveyBeacon(FLAVOR_PROPS['survey-beacon'], candidates, used, rnd, out)
        }
        break
      case 'lodge-tag':
        if (FLAVOR_PROPS['lodge-tag']) {
          layoutLodgeTag(FLAVOR_PROPS['lodge-tag'], candidates, used, rnd, out)
        }
        break
      case 'flickering-strider':
        if (FLAVOR_PROPS['flickering-strider']) {
          layoutFlickeringStrider(FLAVOR_PROPS['flickering-strider'], candidates, used, rnd, out)
        }
        break
      case 'abandoned-gear':
        if (FLAVOR_PROPS['abandoned-gear']) {
          layoutAbandonedGear(FLAVOR_PROPS['abandoned-gear'], candidates, used, rnd, out)
        }
        break
      case 'scratched-tallies':
        if (FLAVOR_PROPS['scratched-tallies']) {
          layoutScratchedTallies(FLAVOR_PROPS['scratched-tallies'], candidates, used, rnd, out)
        }
        break
    }
  }

  return out
}
