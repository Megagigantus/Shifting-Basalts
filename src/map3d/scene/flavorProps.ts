// Decorative 3D props for rolled floor 1 to 4 room flavor details.
// Pure and deterministic: reads only Plan, public RoomLook, seed, and map-3d.json.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { flavorDraws } from './flavorLook'
import type { PropMaterial, PropShape, PropSpec, RgbColor, RuneStrokeSpec } from './props'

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
  shaftSegments: Range
  shaftWobble: number
  headLength: Range
  lineWidth: Range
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

interface BreathingRunesConfig {
  glyphs: Range
  glyphSize: number
  strokeWidth: number
  strokeHeight: number
  veins: Range
  veinLength: Range
  veinWidth: number
  veinHeight: number
  glow: number
}

interface HangingGlassConfig {
  squares: Range
  count: Range
  length: Range
  radius: Range
  heightAboveFloor: Range
}

interface QuantumVeinsConfig {
  faces: Range
  strips: Range
  nubs: Range
  heightAboveFloor: Range
  stripWidth: number
  stripDepth: number
  nubSize: Range
}

interface RivetedStrutsConfig {
  faces: Range
  strutSize: [number, number, number]
  rivetRows: number
  missingRivets: Range
  rivetRadius: number
  rivetHeight: number
  patches: Range
  patchColor: RgbColor
  schematicColor: RgbColor
  schematicGlow: number
  schematicStroke: number
}

interface StaticSparksConfig {
  spots: Range
  sparks: Range
  sparkLength: Range
  sparkWidth: Range
  heightAboveFloor: Range
  sparkColor: RgbColor
  glow: number
  lightColor: RgbColor
  lightIntensity: number
  lightDistance: number
}

interface FoldingFlowersConfig {
  squares: Range
  flowers: Range
  stemHeight: Range
  stemRadius: number
  stemColor: RgbColor
  petalLength: Range
  petalWidth: Range
  petalThickness: number
  fold: number
  flowerColors: RgbColor[]
}

interface CeilingGrassConfig {
  squares: Range
  top: number
  lowest: number
  matSpan: Range
  matThickness: number
  matLobes: number
  blades: Range
  bladeLength: Range
  bladeWidth: Range
  dewDrops: Range
  dewSize: Range
  dewHeight: Range
}

interface PeelingMeadowConfig {
  panelSize: [number, number, number]
  heightAboveFloor: Range
  skyColor: RgbColor
  sunColor: RgbColor
  sunRadius: number
  hillColors: RgbColor[]
  flowerColors: RgbColor[]
  flowers: Range
  flowerRadius: Range
  peels: Range
  peelSize: [number, number, number]
  peelAngle: Range
  peelColor: RgbColor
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
  'breathing-runes'?: BreathingRunesConfig
  'hanging-glass'?: HangingGlassConfig
  'quantum-veins'?: QuantumVeinsConfig
  'riveted-struts'?: RivetedStrutsConfig
  'static-sparks'?: StaticSparksConfig
  'folding-flowers'?: FoldingFlowersConfig
  'ceiling-grass'?: CeilingGrassConfig
  'peeling-meadow'?: PeelingMeadowConfig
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
  grass: RgbColor
  grassDeep: RgbColor
  quantumGlow: number
}
const IRON_COLOR = PROP_MATERIALS.iron
const FLOWER_LEAF_COLOR = PROP_MATERIALS.flowerLeaf
const PLACARD_INSET_COLOR = PROP_MATERIALS.placardInset
const BEACON_LENS_COLOR = PROP_MATERIALS.beaconLens
const GRASS_COLOR = PROP_MATERIALS.grass
const GRASS_DEEP_COLOR = PROP_MATERIALS.grassDeep
const QUANTUM_GLOW = PROP_MATERIALS.quantumGlow
const SQUARE_HALF_LIMIT = 0.495

// Normalized [x0, y0, x1, y1] stroke segments in [-0.5, 0.5] x [-0.5, 0.5] for abstract rune glyphs (2 to 4 strokes each).
const RUNE_PATTERNS: readonly (readonly [number, number, number, number])[][] = [
  [
    [0, -0.5, 0, 0.5],
    [0, 0.05, 0.48, 0.45],
    [0, -0.25, 0.48, 0.15],
  ],
  [
    [-0.2, -0.5, -0.2, 0.5],
    [-0.2, 0.48, 0.45, 0.12],
    [-0.2, 0.1, 0.45, -0.25],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.4, 0.15],
    [0.4, 0.15, -0.25, -0.05],
    [-0.1, -0.02, 0.45, -0.5],
  ],
  [
    [0, -0.5, 0, 0.5],
    [0, 0.05, -0.48, 0.48],
    [0, 0.05, 0.48, 0.48],
  ],
  [
    [0, -0.5, 0, 0.5],
    [-0.45, 0.15, 0, 0.5],
    [0.45, 0.15, 0, 0.5],
  ],
  [
    [-0.4, 0.1, 0, 0.5],
    [0.4, 0.1, 0, 0.5],
    [-0.4, 0.1, 0.35, -0.5],
    [0.4, 0.1, -0.35, -0.5],
  ],
  [
    [-0.2, -0.5, -0.2, 0.5],
    [-0.2, 0.25, 0.42, 0],
    [-0.2, -0.25, 0.42, 0],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.4, 0.15],
  ],
  [
    [-0.42, -0.5, 0.42, 0.5],
    [-0.42, 0.5, 0.42, -0.5],
    [0, -0.5, 0, 0.5],
  ],
  [
    [-0.25, -0.5, -0.25, 0.5],
    [-0.25, 0.5, 0.35, 0.25],
    [0.35, 0.25, -0.25, 0],
    [-0.25, -0.5, 0.35, -0.2],
  ],
  [
    [0, -0.5, 0, 0.5],
    [0, 0.5, 0.4, 0.25],
    [0, -0.5, -0.4, -0.25],
  ],
  [
    [-0.35, 0.5, 0.35, 0.05],
    [0.35, 0.05, -0.35, -0.05],
    [-0.35, -0.05, 0.35, -0.5],
  ],
]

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
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const randRange = (rnd: () => number, [min, max]: Range): number => min + rnd() * (max - min)
const randInt = (rnd: () => number, [min, max]: Range): number => min + Math.floor(rnd() * (max - min + 1))

function boxHalfExtents(size: readonly [number, number, number], rot: readonly [number, number, number]): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
  const e = m.elements
  const hx = size[0] * 0.5
  const hy = size[1] * 0.5
  const hz = size[2] * 0.5
  return [
    Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
    Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
    Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
  ]
}

function prismHalfExtents(radius: number, height: number, rot: readonly [number, number, number]): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
  const e = m.elements
  const h = height * 0.5
  return [
    h * Math.abs(e[4]) + radius * Math.hypot(e[0], e[8]),
    h * Math.abs(e[5]) + radius * Math.hypot(e[1], e[9]),
    h * Math.abs(e[6]) + radius * Math.hypot(e[2], e[10]),
  ]
}

function wallWorldPos(face: WallFace, along: number, y: number, normOff: number): [number, number, number] {
  return [
    face.faceX + face.axisX * along + face.normX * normOff,
    y,
    face.faceZ + face.axisZ * along + face.normZ * normOff,
  ]
}

function normHalfExtent(face: WallFace, hx: number, hz: number): number {
  return Math.abs(face.normX) * hx + Math.abs(face.normZ) * hz
}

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
    const face = cand.faces[0]
    const square: [number, number] = [cand.gx, cand.gy]
    const dirAngle = angles[i]
    const shaftLen = randRange(rnd, cfg.shaftLength)
    const segCount = Math.max(2, randInt(rnd, cfg.shaftSegments))
    const lineH = cfg.lineHeight
    const chalkY = cand.floorY + FLOOR_RING_LIFT

    const fx = Math.cos(dirAngle)
    const fz = Math.sin(dirAngle)
    const px = -fz
    const pz = fx
    const toLocal = (along: number, perp: number): [number, number] => [
      fx * along + px * perp,
      fz * along + pz * perp,
    ]

    const pts: [number, number][] = [[-shaftLen * 0.5, 0]]
    for (let k = 1; k < segCount; k++) {
      const t = k / segCount
      const along = lerp(-shaftLen * 0.5, shaftLen * 0.5, t) + (rnd() - 0.5) * 0.02
      const sign = (i + k) % 2 === 0 ? 1 : -1
      const perp = sign * (0.007 + rnd() * cfg.shaftWobble)
      pts.push([along, perp])
    }
    pts.push([shaftLen * 0.5, 0])

    interface ChalkStroke {
      part: 'chalk-shaft' | 'chalk-head'
      lx: number
      lz: number
      len: number
      w: number
      angle: number
    }
    const strokes: ChalkStroke[] = []

    for (let k = 0; k < segCount; k++) {
      const [a0, p0] = pts[k]
      const [a1, p1] = pts[k + 1]
      const ma = (a0 + a1) * 0.5 + (rnd() - 0.5) * 0.006
      const mp = (p0 + p1) * 0.5 + (rnd() - 0.5) * 0.006
      const [lx, lz] = toLocal(ma, mp)
      const segLen = Math.hypot(a1 - a0, p1 - p0) * (0.94 + rnd() * 0.12)
      const segAngle = dirAngle + Math.atan2(p1 - p0, a1 - a0) + (rnd() - 0.5) * 0.04
      strokes.push({
        part: 'chalk-shaft',
        lx,
        lz,
        len: segLen,
        w: randRange(rnd, cfg.lineWidth),
        angle: segAngle,
      })
    }

    let lenA = randRange(rnd, cfg.headLength)
    let lenB = randRange(rnd, cfg.headLength)
    if (Math.abs(lenA - lenB) < 0.018) {
      const [minH, maxH] = cfg.headLength
      const span = Math.max(0.02, maxH - minH)
      const shortH = minH + rnd() * span * 0.3
      const longH = maxH - rnd() * span * 0.3
      if (rnd() < 0.5) {
        lenA = shortH
        lenB = longH
      } else {
        lenA = longH
        lenB = shortH
      }
    }

    for (const [idx, side] of [
      [0, -1],
      [1, 1],
    ] as const) {
      const hLen = idx === 0 ? lenA : lenB
      const spread = 0.52 + rnd() * 0.24
      const headAngle = dirAngle + Math.PI + side * spread
      const tipA = shaftLen * 0.5 + (rnd() - 0.5) * 0.01
      const tipP = (rnd() - 0.5) * 0.008
      const [tx, tz] = toLocal(tipA, tipP)
      strokes.push({
        part: 'chalk-head',
        lx: tx + Math.cos(headAngle) * hLen * 0.5,
        lz: tz + Math.sin(headAngle) * hLen * 0.5,
        len: hLen,
        w: randRange(rnd, cfg.lineWidth),
        angle: headAngle,
      })
    }

    let minLx = Infinity
    let maxLx = -Infinity
    let minLz = Infinity
    let maxLz = -Infinity
    for (const s of strokes) {
      const hx = 0.5 * (s.len * Math.abs(Math.cos(s.angle)) + s.w * Math.abs(Math.sin(s.angle)))
      const hz = 0.5 * (s.len * Math.abs(Math.sin(s.angle)) + s.w * Math.abs(Math.cos(s.angle)))
      minLx = Math.min(minLx, s.lx - hx)
      maxLx = Math.max(maxLx, s.lx + hx)
      minLz = Math.min(minLz, s.lz - hz)
      maxLz = Math.max(maxLz, s.lz + hz)
    }

    const oxMin = -SQUARE_HALF_LIMIT - minLx
    const oxMax = SQUARE_HALF_LIMIT - maxLx
    const ozMin = -SQUARE_HALF_LIMIT - minLz
    const ozMax = SQUARE_HALF_LIMIT - maxLz

    let targetOx = (rnd() * 2 - 1) * 0.14
    let targetOz = (rnd() * 2 - 1) * 0.14
    if (face) {
      const alongWall = (rnd() * 2 - 1) * 0.14
      const towardWall = -(0.12 + rnd() * 0.1)
      targetOx = face.axisX * alongWall + face.normX * towardWall
      targetOz = face.axisZ * alongWall + face.normZ * towardWall
    }
    const ox = oxMin <= oxMax ? clamp(targetOx, oxMin, oxMax) : (oxMin + oxMax) * 0.5
    const oz = ozMin <= ozMax ? clamp(targetOz, ozMin, ozMax) : (ozMin + ozMax) * 0.5

    for (const s of strokes) {
      out.push({
        id: 'chalk-arrows',
        part: s.part,
        shape: 'box',
        centre: [cand.cx + ox + s.lx, chalkY, cand.cz + oz + s.lz],
        size: [s.len, lineH, s.w],
        rotation: [0, -s.angle, 0],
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

  const alongLim = Math.max(0.05, SQUARE_HALF_LIMIT - 0.16 * scale)
  const normLim = Math.max(0.05, SQUARE_HALF_LIMIT - 0.115 * scale)
  const limX = Math.abs(face.normX) > 0.5 ? normLim : alongLim
  const limZ = Math.abs(face.normZ) > 0.5 ? normLim : alongLim
  const along = (rnd() * 2 - 1) * Math.min(0.18, alongLim)
  const fromWall = clamp((0.12 + rnd() * 0.04) * scale, 0.115 * scale, 0.18)
  const bx = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - limX, cand.cx + limX)
  const bz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - limZ, cand.cz + limZ)

  const alongWallYaw = Math.atan2(face.axisX, face.axisZ)
  const yaw = alongWallYaw + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.6
  const facing: [number, number, number] = [Math.sin(yaw), 0, Math.cos(yaw)]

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
      facing,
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

function nearestWallAngle(plan: Plan, cand: CandidateSquare): number {
  const face = cand.faces[0]
  if (face) return Math.atan2(-face.normZ, -face.normX)

  let bestDistSq = Infinity
  let bestDx = 0
  let bestDz = -1
  for (let y = 0; y < plan.n; y++) {
    for (let x = 0; x < plan.n; x++) {
      const sq = plan.sq[y * plan.n + x]
      if (!sq || (sq.kind !== 'wall' && !(sq.kind === 'block' && sq.wallish))) continue
      const dx = x - cand.gx
      const dz = y - cand.gy
      const dSq = dx * dx + dz * dz
      if (dSq < bestDistSq) {
        bestDistSq = dSq
        bestDx = dx
        bestDz = dz
      }
    }
  }
  return Math.atan2(bestDz, bestDx)
}

function layoutBreathingRunes(
  cfg: BreathingRunesConfig,
  plan: Plan,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const desiredGlyphs = randInt(rnd, cfg.glyphs)
  const glyphSquares = pickSquares(candidates, used, desiredGlyphs, rnd)
  if (glyphSquares.length === 0) return

  const glyphTall = cfg.glyphSize
  const glyphWide = glyphTall * 0.62
  const strokeW = cfg.strokeWidth
  const strokeH = cfg.strokeHeight
  const glyphBound = Math.hypot(glyphWide, glyphTall) + strokeW
  const glyphOffsetLim = Math.max(0.02, SQUARE_HALF_LIMIT - glyphBound * 0.5 - 0.01)
  const veinLim = Math.max(0.05, SQUARE_HALF_LIMIT - cfg.veinWidth * 0.5 - 0.002)
  const maxVeinLen = Math.min(0.35, cfg.veinLength[1])

  const emitVeinSegment = (
    cand: CandidateSquare,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
  ): void => {
    const dx = x1 - x0
    const dz = z1 - z0
    const len = Math.hypot(dx, dz)
    if (len < 0.01) return
    const angle = Math.atan2(dz, dx)
    out.push({
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'box',
      centre: [(x0 + x1) * 0.5, cand.floorY + FLOOR_RING_LIFT - 0.0005, (z0 + z1) * 0.5],
      size: [len, cfg.veinHeight, cfg.veinWidth],
      rotation: [0, -angle, 0],
      material: 'rune',
      square: [cand.gx, cand.gy],
      glow: cfg.glow,
      noGBuffer: true,
    })
  }

  const clipRayInSquare = (
    cand: CandidateSquare,
    x0: number,
    z0: number,
    dirAngle: number,
    targetLen: number,
  ): number => {
    const cxMin = cand.cx - veinLim
    const cxMax = cand.cx + veinLim
    const czMin = cand.cz - veinLim
    const czMax = cand.cz + veinLim
    const dx = Math.cos(dirAngle)
    const dz = Math.sin(dirAngle)
    let maxT = targetLen
    if (dx > 1e-6) maxT = Math.min(maxT, (cxMax - x0) / dx)
    else if (dx < -1e-6) maxT = Math.min(maxT, (cxMin - x0) / dx)
    if (dz > 1e-6) maxT = Math.min(maxT, (czMax - z0) / dz)
    else if (dz < -1e-6) maxT = Math.min(maxT, (czMin - z0) / dz)
    return Math.max(0, maxT)
  }

  for (const cand of glyphSquares) {
    const square: [number, number] = [cand.gx, cand.gy]
    const face = cand.faces[0]
    let gx: number
    let gz: number
    if (face) {
      const along = (rnd() * 2 - 1) * Math.min(0.16, glyphOffsetLim)
      const fromWall = 0.28 + rnd() * 0.1
      gx = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - glyphOffsetLim, cand.cx + glyphOffsetLim)
      gz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - glyphOffsetLim, cand.cz + glyphOffsetLim)
    } else {
      gx = cand.cx + (rnd() * 2 - 1) * Math.min(0.14, glyphOffsetLim)
      gz = cand.cz + (rnd() * 2 - 1) * Math.min(0.14, glyphOffsetLim)
    }
    const glyphY = cand.floorY + FLOOR_RING_LIFT

    const yaw = rnd() * Math.PI * 2
    const pattern = RUNE_PATTERNS[Math.floor(rnd() * RUNE_PATTERNS.length)]
    const flip = rnd() < 0.5 ? -1 : 1
    const strokes: RuneStrokeSpec[] = pattern.map(([x0, y0, x1, y1]) => {
      const px0 = flip * x0 * glyphWide
      const pz0 = y0 * glyphTall
      const px1 = flip * x1 * glyphWide
      const pz1 = y1 * glyphTall
      const dx = px1 - px0
      const dz = pz1 - pz0
      return {
        offset: [(px0 + px1) * 0.5, 0, (pz0 + pz1) * 0.5],
        size: [Math.hypot(dx, dz) + strokeW * 0.35, strokeH, strokeW],
        rotation: [0, -Math.atan2(dz, dx), 0],
      }
    })

    out.push({
      id: 'breathing-runes',
      part: 'rune-breath',
      shape: 'glyph',
      centre: [gx, glyphY, gz],
      size: [glyphBound, strokeH, glyphBound],
      rotation: [0, yaw, 0],
      material: 'rune',
      square,
      glow: cfg.glow,
      noGBuffer: true,
      strokes,
    })

    // 1 to 3 short branching gold strips radiating from the glyph toward the nearest wall inside this square.
    const wallDir = nearestWallAngle(plan, cand)
    const veinCount = clamp(randInt(rnd, cfg.veins), 1, 3)
    const a0 = wallDir + (rnd() - 0.5) * 0.4
    const startR = glyphTall * 0.35
    const sx0 = clamp(gx + Math.cos(a0) * startR, cand.cx - veinLim, cand.cx + veinLim)
    const sz0 = clamp(gz + Math.sin(a0) * startR, cand.cz - veinLim, cand.cz + veinLim)
    const target0 = Math.min(maxVeinLen, randRange(rnd, cfg.veinLength))
    const len0 = clipRayInSquare(cand, sx0, sz0, a0, target0)
    const ex0 = sx0 + Math.cos(a0) * len0
    const ez0 = sz0 + Math.sin(a0) * len0
    emitVeinSegment(cand, sx0, sz0, ex0, ez0)

    if (veinCount >= 2 && len0 >= 0.04) {
      const branchSign = rnd() < 0.5 ? 1 : -1
      const t1 = 0.35 + rnd() * 0.3
      const bx1 = lerp(sx0, ex0, t1)
      const bz1 = lerp(sz0, ez0, t1)
      const a1 = a0 + branchSign * (0.42 + rnd() * 0.38)
      const target1 = Math.min(maxVeinLen, randRange(rnd, cfg.veinLength) * (0.55 + rnd() * 0.25))
      const len1 = clipRayInSquare(cand, bx1, bz1, a1, target1)
      if (len1 >= 0.02) {
        emitVeinSegment(cand, bx1, bz1, bx1 + Math.cos(a1) * len1, bz1 + Math.sin(a1) * len1)
      }

      if (veinCount >= 3) {
        const t2 = 0.25 + rnd() * 0.45
        const bx2 = lerp(sx0, ex0, t2)
        const bz2 = lerp(sz0, ez0, t2)
        const a2 = a0 - branchSign * (0.42 + rnd() * 0.42)
        const target2 = Math.min(maxVeinLen, randRange(rnd, cfg.veinLength) * (0.5 + rnd() * 0.25))
        const len2 = clipRayInSquare(cand, bx2, bz2, a2, target2)
        if (len2 >= 0.02) {
          emitVeinSegment(cand, bx2, bz2, bx2 + Math.cos(a2) * len2, bz2 + Math.sin(a2) * len2)
        }
      }
    }
  }
}

function layoutHangingGlass(
  cfg: HangingGlassConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const sqCount = randInt(rnd, cfg.squares)
  let picked = pickSquares(candidates, used, sqCount, rnd, { wallOnly: true })
  if (picked.length === 0) {
    picked = pickSquares(candidates, used, sqCount, rnd)
  }
  if (picked.length === 0) return

  const total = randInt(rnd, cfg.count)
  for (let i = 0; i < total; i++) {
    const cand = picked[i % picked.length]
    const face = cand.faces[0]
    const square: [number, number] = [cand.gx, cand.gy]

    const len = randRange(rnd, cfg.length)
    const r = randRange(rnd, cfg.radius)
    const sides = 4 + Math.floor(rnd() * 3)
    const rot: [number, number, number] = [
      (rnd() - 0.5) * Math.PI * 0.85,
      rnd() * Math.PI * 2,
      (rnd() - 0.5) * Math.PI * 0.85,
    ]
    const [hx, hy, hz] = prismHalfExtents(r, len, rot)

    const minY = cand.floorY + cfg.heightAboveFloor[0] + hy
    const maxY = cand.floorY + cfg.heightAboveFloor[1] - hy
    const cy = minY <= maxY ? minY + rnd() * (maxY - minY) : cand.floorY + (cfg.heightAboveFloor[0] + cfg.heightAboveFloor[1]) * 0.5

    const limX = Math.max(0.01, SQUARE_HALF_LIMIT - hx)
    const limZ = Math.max(0.01, SQUARE_HALF_LIMIT - hz)
    let px: number
    let pz: number
    if (face) {
      const along = (rnd() * 2 - 1) * 0.28
      const fromWall = Math.max(hx + 0.04, Math.max(hz + 0.04, 0.12 + rnd() * 0.22))
      px = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - limX, cand.cx + limX)
      pz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - limZ, cand.cz + limZ)
    } else {
      px = cand.cx + (rnd() * 2 - 1) * Math.min(0.28, limX)
      pz = cand.cz + (rnd() * 2 - 1) * Math.min(0.28, limZ)
    }

    out.push({
      id: 'hanging-glass',
      part: 'glass-turn',
      shape: 'cone',
      centre: [px, cy, pz],
      size: [r * 2, len, r * 2],
      rotation: rot,
      material: 'glass',
      square,
      segments: sides,
    })
  }
}

function layoutQuantumVeins(
  cfg: QuantumVeinsConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const faceCount = randInt(rnd, cfg.faces)
  const picked = pickSquares(candidates, used, faceCount, rnd, { wallOnly: true, preferPilaster: true })
  if (picked.length === 0) return

  for (const cand of picked) {
    const face = cand.faces[0]
    const square: [number, number] = [cand.gx, cand.gy]
    const stripCount = randInt(rnd, cfg.strips)
    const minH = cfg.heightAboveFloor[0]
    const maxH = face.isPilaster ? cfg.heightAboveFloor[1] : Math.min(cfg.heightAboveFloor[1], 0.85)

    const hasBranch = stripCount >= 4
    const mainCount = hasBranch ? stripCount - 1 : stripCount
    const hStart = minH + rnd() * Math.min(0.22, (maxH - minH) * 0.25)
    const hEnd = maxH - rnd() * Math.min(0.22, (maxH - minH) * 0.25)
    const baseAlong = (rnd() * 2 - 1) * 0.08
    let zigSign = rnd() < 0.5 ? 1 : -1

    const nodes: [number, number][] = []
    for (let i = 0; i <= mainCount; i++) {
      const t = i / mainCount
      const a = clamp(baseAlong + zigSign * (0.04 + rnd() * 0.07), -0.22, 0.22)
      const h = lerp(hStart, hEnd, t) + (i > 0 && i < mainCount ? (rnd() - 0.5) * 0.08 : 0)
      nodes.push([a, clamp(h, minH, maxH)])
      zigSign *= -1
    }

    const segments: [[number, number], [number, number]][] = []
    for (let i = 0; i < mainCount; i++) {
      segments.push([nodes[i], nodes[i + 1]])
    }
    if (hasBranch) {
      const branchIdx = Math.max(1, Math.min(nodes.length - 2, Math.floor(nodes.length * 0.5)))
      const [ba, bh] = nodes[branchIdx]
      const branchDir = ba >= baseAlong ? -1 : 1
      const tip: [number, number] = [
        clamp(ba + branchDir * (0.08 + rnd() * 0.06), -0.24, 0.24),
        clamp(bh + 0.14 + rnd() * 0.12, minH, maxH),
      ]
      segments.push([[ba, bh], tip])
      nodes.push(tip)
    }

    for (const [[a0, h0], [a1, h1]] of segments) {
      const da = a1 - a0
      const dy = h1 - h0
      const len = Math.hypot(da, dy)
      if (len < 0.01) continue
      const roll = Math.atan2(dy, da)
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, roll, 'YXZ'))
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
      const rot: [number, number, number] = [e.x, e.y, e.z]
      const size: [number, number, number] = [len + cfg.stripWidth * 0.35, cfg.stripWidth, cfg.stripDepth]
      const [hx, , hz] = boxHalfExtents(size, rot)
      const normOff = Math.max(cfg.stripDepth * 0.5 + 0.003, normHalfExtent(face, hx, hz) + 0.002)

      out.push({
        id: 'quantum-veins',
        part: 'quantum-vein',
        shape: 'box',
        centre: wallWorldPos(face, (a0 + a1) * 0.5, cand.floorY + (h0 + h1) * 0.5, normOff),
        size,
        rotation: rot,
        material: 'quantum',
        glow: QUANTUM_GLOW,
        square,
      })
    }

    const nubCount = Math.min(nodes.length, randInt(rnd, cfg.nubs))
    const nubNodes = shuffle([...nodes], rnd).slice(0, nubCount)
    for (let i = 0; i < nubNodes.length; i++) {
      const [na, nh] = nubNodes[i]
      const d = randRange(rnd, cfg.nubSize)
      const h = d * (0.95 + rnd() * 0.4)
      const upDir = new THREE.Vector3(
        face.normX + face.axisX * (rnd() - 0.5) * 0.45,
        (rnd() - 0.5) * 0.55,
        face.normZ + face.axisZ * (rnd() - 0.5) * 0.45,
      ).normalize()
      const rot = eulerForUpAxis(upDir)
      const [hx, , hz] = prismHalfExtents(d * 0.5, h, rot)
      const normOff = Math.max(h * 0.35 + 0.003, normHalfExtent(face, hx, hz) + 0.002)

      out.push({
        id: 'quantum-veins',
        part: 'quantum-nub',
        shape: i % 2 === 0 ? 'hexPrism' : 'octPrism',
        centre: wallWorldPos(face, na, cand.floorY + nh, normOff),
        size: [d, h, d],
        rotation: rot,
        material: 'quantum',
        glow: QUANTUM_GLOW,
        square,
      })
    }
  }
}

function layoutRivetedStruts(
  cfg: RivetedStrutsConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const faceCount = randInt(rnd, cfg.faces)
  const picked = pickSquares(candidates, used, faceCount, rnd, { wallOnly: true, preferPilaster: true })
  if (picked.length === 0) return

  const [sw, sh, st] = cfg.strutSize
  for (const cand of picked) {
    const face = cand.faces[0]
    const square: [number, number] = [cand.gx, cand.gy]
    const along = (rnd() * 2 - 1) * 0.08
    const baseY = cand.floorY + 0.06
    const midY = baseY + sh * 0.5
    const plateNorm = st * 0.5 + 0.002
    const plateRot: [number, number, number] = [0, face.yaw, 0]

    const onPlate = (lx: number, ly: number, extraNorm: number): [number, number, number] =>
      wallWorldPos(face, along + lx, midY + ly, plateNorm + extraNorm)

    out.push({
      id: 'riveted-struts',
      part: 'strut-plate',
      shape: 'box',
      centre: onPlate(0, 0, 0),
      size: [sw, sh, st],
      rotation: plateRot,
      material: 'cable',
      color: IRON_COLOR,
      square,
    })

    // Slightly darker wear patches so the plate reads as manufactured and old.
    const patchCount = randInt(rnd, cfg.patches)
    const patchT = 0.004
    for (let p = 0; p < patchCount; p++) {
      const pw = sw * (0.48 + rnd() * 0.24)
      const ph = sh * (0.09 + rnd() * 0.07)
      const lx = (rnd() * 2 - 1) * Math.max(0, sw * 0.42 - pw * 0.5)
      const ly = ((p + 0.5) / patchCount - 0.5) * (sh * 0.72) + (rnd() - 0.5) * 0.08
      out.push({
        id: 'riveted-struts',
        part: 'strut-patch',
        shape: 'box',
        centre: onPlate(lx, ly, st * 0.5 + patchT * 0.5),
        size: [pw, ph, patchT],
        rotation: plateRot,
        material: 'cable',
        color: cfg.patchColor,
        square,
      })
    }

    // Rows of brass rivets down both edges, with a couple of missing rivets.
    const totalRivets = cfg.rivetRows * 2
    const missingCount = Math.min(Math.max(1, totalRivets - 2), randInt(rnd, cfg.missingRivets))
    const slotOrder = shuffle(
      Array.from({ length: totalRivets }, (_, idx) => idx),
      rnd,
    )
    const skipped = new Set(slotOrder.slice(0, missingCount))
    const normRot = eulerForUpAxis(new THREE.Vector3(face.normX, 0, face.normZ))

    for (let row = 0; row < cfg.rivetRows; row++) {
      const ly = lerp(-sh * 0.44, sh * 0.44, cfg.rivetRows > 1 ? row / (cfg.rivetRows - 1) : 0.5)
      for (const [edgeIdx, edgeSign] of [
        [0, -1],
        [1, 1],
      ] as const) {
        const slot = row * 2 + edgeIdx
        if (skipped.has(slot)) continue
        out.push({
          id: 'riveted-struts',
          part: 'strut-rivet',
          shape: 'cylinder',
          centre: onPlate(edgeSign * sw * 0.38, ly, st * 0.5 + cfg.rivetHeight * 0.35),
          size: [cfg.rivetRadius * 2, cfg.rivetHeight, cfg.rivetRadius * 2],
          rotation: normRot,
          material: 'brass',
          square,
        })
      }
    }

    // Abstract engraved stridegate schematic (circles and connecting lines, never letters).
    const schemZ = st * 0.5 + patchT + 0.002
    const mainR = sw * 0.25
    const nodeR = sw * 0.13
    const strokeW = cfg.schematicStroke
    const mainCy = sh * 0.06
    const topCy = sh * 0.24
    const botCy = -sh * 0.12

    for (const [lx, ly, r] of [
      [0, mainCy, mainR],
      [0, topCy, nodeR],
      [-sw * 0.13, botCy, nodeR * 0.85],
    ] as const) {
      out.push({
        id: 'riveted-struts',
        part: 'strut-schematic',
        shape: 'ring',
        centre: onPlate(lx, ly, schemZ),
        size: [r * 2, 0, r * 2],
        rotation: normRot,
        material: 'beaconLens',
        color: cfg.schematicColor,
        glow: cfg.schematicGlow,
        innerRadius: Math.max(0.003, r - strokeW),
        segments: 20,
        noGBuffer: true,
        square,
      })
    }

    const lines: [[number, number], [number, number]][] = [
      [
        [0, topCy - nodeR],
        [0, mainCy + mainR],
      ],
      [
        [0, mainCy - mainR],
        [-sw * 0.13, botCy + nodeR * 0.85],
      ],
      [
        [-sw * 0.26, mainCy],
        [sw * 0.26, mainCy],
      ],
      [
        [0, botCy + 0.02],
        [sw * 0.2, botCy - 0.12],
      ],
    ]
    for (const [[x0, y0], [x1, y1]] of lines) {
      const len = Math.hypot(x1 - x0, y1 - y0)
      const angle = Math.atan2(y1 - y0, x1 - x0)
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, angle, 'YXZ'))
      const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
      out.push({
        id: 'riveted-struts',
        part: 'strut-schematic',
        shape: 'box',
        centre: onPlate((x0 + x1) * 0.5, (y0 + y1) * 0.5, schemZ),
        size: [len, strokeW, 0.003],
        rotation: [e.x, e.y, e.z],
        material: 'beaconLens',
        color: cfg.schematicColor,
        glow: cfg.schematicGlow,
        noGBuffer: true,
        square,
      })
    }
  }
}

function layoutStaticSparks(
  cfg: StaticSparksConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const spotCount = randInt(rnd, cfg.spots)
  const metalKeys = new Set<string>()
  for (const s of out) {
    if (s.material === 'cable' || s.material === 'brass') {
      metalKeys.add(`${s.square[0]},${s.square[1]}`)
    }
  }

  // Prefer wall-base spots adjacent to metal props if any exist; otherwise normal wall-base spots.
  const freeWall = candidates.filter((c) => !used.has(`${c.gx},${c.gy}`) && c.faces.length > 0)
  const nearMetal = shuffle(
    freeWall.filter((c) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => metalKeys.has(`${c.gx + dx},${c.gy + dy}`)),
    ),
    rnd,
  )
  const picked: CandidateSquare[] = []
  for (const c of nearMetal) {
    if (picked.length >= spotCount) break
    picked.push(c)
    used.add(`${c.gx},${c.gy}`)
  }
  if (picked.length < spotCount) {
    const rest = pickSquares(candidates, used, spotCount - picked.length, rnd, { wallOnly: true })
    picked.push(...rest)
  }
  if (picked.length === 0) {
    picked.push(...pickSquares(candidates, used, spotCount, rnd))
  }
  if (picked.length === 0) return

  const sparkCount = randInt(rnd, cfg.sparks)
  for (let i = 0; i < sparkCount; i++) {
    const cand = picked[i % picked.length]
    const face = cand.faces[0]
    const square: [number, number] = [cand.gx, cand.gy]

    const len = randRange(rnd, cfg.sparkLength)
    const w = randRange(rnd, cfg.sparkWidth)
    const rot: [number, number, number] = [
      (rnd() - 0.5) * Math.PI,
      rnd() * Math.PI * 2,
      (rnd() - 0.5) * Math.PI,
    ]
    const shape: PropShape = i % 2 === 0 ? 'box' : 'cone'
    const size: [number, number, number] = [w, len, w]
    const [hx, hy, hz] = shape === 'box' ? boxHalfExtents(size, rot) : prismHalfExtents(w * 0.5, len, rot)

    const minY = cand.floorY + cfg.heightAboveFloor[0] + hy
    const maxY = cand.floorY + cfg.heightAboveFloor[1] - hy
    const cy = minY <= maxY ? minY + rnd() * (maxY - minY) : cand.floorY + (cfg.heightAboveFloor[0] + cfg.heightAboveFloor[1]) * 0.5

    const limX = Math.max(0.01, SQUARE_HALF_LIMIT - hx)
    const limZ = Math.max(0.01, SQUARE_HALF_LIMIT - hz)
    let px: number
    let pz: number
    if (face) {
      const along = (rnd() * 2 - 1) * 0.24
      const fromWall = Math.max(hx + 0.03, Math.max(hz + 0.03, 0.06 + rnd() * 0.22))
      px = clamp(face.faceX + face.axisX * along + face.normX * fromWall, cand.cx - limX, cand.cx + limX)
      pz = clamp(face.faceZ + face.axisZ * along + face.normZ * fromWall, cand.cz - limZ, cand.cz + limZ)
    } else {
      px = cand.cx + (rnd() * 2 - 1) * Math.min(0.24, limX)
      pz = cand.cz + (rnd() * 2 - 1) * Math.min(0.24, limZ)
    }

    out.push({
      id: 'static-sparks',
      part: 'spark',
      shape,
      centre: [px, cy, pz],
      size,
      rotation: rot,
      material: 'strideCrackle',
      color: cfg.sparkColor,
      glow: cfg.glow,
      noGBuffer: true,
      square,
    })
  }

  const lightCand = picked[0]
  const lightFace = lightCand.faces[0]
  const lx = lightFace ? clamp(lightFace.faceX + lightFace.normX * 0.16, lightCand.cx - 0.35, lightCand.cx + 0.35) : lightCand.cx
  const lz = lightFace ? clamp(lightFace.faceZ + lightFace.normZ * 0.16, lightCand.cz - 0.35, lightCand.cz + 0.35) : lightCand.cz
  out.push({
    id: 'static-sparks',
    part: 'spark-light',
    shape: 'light',
    centre: [lx, lightCand.floorY + 0.32, lz],
    size: [0, 0, 0],
    rotation: [0, 0, 0],
    material: 'stride',
    color: cfg.lightColor,
    lightIntensity: cfg.lightIntensity,
    lightDistance: cfg.lightDistance,
    square: [lightCand.gx, lightCand.gy],
  })
}

function layoutFoldingFlowers(
  cfg: FoldingFlowersConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const sqCount = randInt(rnd, cfg.squares)
  const picked = pickSquares(candidates, used, sqCount, rnd)
  if (picked.length === 0) return

  const palette = cfg.flowerColors.length > 0 ? cfg.flowerColors : ([[0.9, 0.82, 0.45]] as RgbColor[])
  const surfaceBase = FLOOR_JITTER
  const tilt = clamp(Math.PI * 0.5 - cfg.fold, 0.08, Math.PI * 0.48)

  for (const cand of picked) {
    const square: [number, number] = [cand.gx, cand.gy]
    const surfaceY = cand.floorY + surfaceBase
    const flowerCount = randInt(rnd, cfg.flowers)
    const baseFlowerAngle = rnd() * Math.PI * 2
    const lim = Math.max(0.05, SQUARE_HALF_LIMIT - 0.06)

    for (let i = 0; i < flowerCount; i++) {
      const fa = baseFlowerAngle + (i / Math.max(1, flowerCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.45
      const fr = 0.16 + rnd() * Math.max(0.02, Math.min(0.14, lim - 0.16))
      const fx = clamp(cand.cx + Math.cos(fa) * fr, cand.cx - lim, cand.cx + lim)
      const fz = clamp(cand.cz + Math.sin(fa) * fr, cand.cz - lim, cand.cz + lim)

      const stemH = randRange(rnd, cfg.stemHeight)
      const stemDiam = cfg.stemRadius * 2
      out.push({
        id: 'folding-flowers',
        part: 'flower-stem',
        shape: 'cylinder',
        centre: [fx, surfaceY + stemH * 0.5, fz],
        size: [stemDiam, stemH, stemDiam],
        rotation: [0, 0, 0],
        material: 'flower',
        color: cfg.stemColor,
        square,
      })

      const petalCount = 4 + Math.floor(rnd() * 2)
      const petalLen = randRange(rnd, cfg.petalLength)
      const petalW = randRange(rnd, cfg.petalWidth)
      const petalT = cfg.petalThickness
      const bloomY = surfaceY + stemH
      const color = palette[(i + Math.floor(rnd() * palette.length)) % palette.length]
      const basePetalYaw = rnd() * Math.PI * 2
      const attachR = cfg.stemRadius * 0.8

      for (let p = 0; p < petalCount; p++) {
        const yaw = basePetalYaw + (p / petalCount) * Math.PI * 2 + (rnd() - 0.5) * 0.18
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ'))
        const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
        const dirY = new THREE.Vector3(0, 1, 0).applyQuaternion(q)
        const baseX = fx + Math.sin(yaw) * attachR
        const baseY = bloomY - 0.003
        const baseZ = fz + Math.cos(yaw) * attachR

        out.push({
          id: 'folding-flowers',
          part: 'flower-petal',
          shape: 'cone',
          centre: [
            baseX + dirY.x * (petalLen * 0.5),
            baseY + dirY.y * (petalLen * 0.5),
            baseZ + dirY.z * (petalLen * 0.5),
          ],
          size: [petalW, petalLen, petalT],
          rotation: [e.x, e.y, e.z],
          material: 'flower',
          color,
          segments: 6,
          square,
          pivot: [baseX, baseY, baseZ],
        })
      }
    }
  }
}

function layoutCeilingGrass(
  cfg: CeilingGrassConfig,
  candidates: readonly CandidateSquare[],
  used: Set<string>,
  rnd: () => number,
  out: PropSpec[],
): void {
  const sqCount = randInt(rnd, cfg.squares)
  const picked = pickSquares(candidates, used, sqCount, rnd)
  if (picked.length === 0) return

  const bladeT = [0, 0.25, 0.55, 0.8, 1.0]
  const patchInfo: { cand: CandidateSquare; ox: number; oz: number; rad: number }[] = []

  for (const cand of picked) {
    const square: [number, number] = [cand.gx, cand.gy]
    const topY = cand.floorY + cfg.top
    const minY = cand.floorY + cfg.lowest
    const maxSpan = Math.max(0.05, cfg.top - cfg.lowest)

    const matW = clamp(randRange(rnd, cfg.matSpan), 0.08, 0.6)
    const matD = clamp(randRange(rnd, cfg.matSpan), 0.08, 0.6)
    const matR = Math.min(matW, matD) * 0.5
    const matThick = cfg.matThickness
    const matYaw = rnd() * Math.PI * 2
    const safeOff = Math.max(0, 0.32 - Math.max(matW, matD) * 0.5)
    const matOx = (rnd() * 2 - 1) * Math.min(0.08, safeOff)
    const matOz = (rnd() * 2 - 1) * Math.min(0.08, safeOff)

    out.push({
      id: 'ceiling-grass',
      part: 'root-mat',
      shape: 'octPrism',
      centre: [cand.cx + matOx, Math.max(minY + matThick * 0.5, topY), cand.cz + matOz],
      size: [matW, matThick, matD],
      rotation: [0, matYaw, 0],
      material: 'rootMat',
      square,
    })

    for (let l = 0; l < cfg.matLobes; l++) {
      const lobeAngle = matYaw + (l / Math.max(1, cfg.matLobes)) * Math.PI * 2 + (rnd() - 0.5) * 0.6
      const lobeW = matW * (0.48 + rnd() * 0.16)
      const lobeD = matD * (0.44 + rnd() * 0.16)
      const lobeThick = matThick * (0.75 + rnd() * 0.3)
      const lobeR = Math.max(lobeW, lobeD) * 0.5
      const lim = Math.max(0, SQUARE_HALF_LIMIT - lobeR - 0.005)
      const dist = matR * (0.45 + rnd() * 0.35)
      out.push({
        id: 'ceiling-grass',
        part: 'root-mat',
        shape: 'octPrism',
        centre: [
          cand.cx + clamp(matOx + Math.cos(lobeAngle) * dist, -lim, lim),
          Math.max(minY + lobeThick * 0.5, topY + (rnd() - 0.5) * 0.01),
          cand.cz + clamp(matOz + Math.sin(lobeAngle) * dist, -lim, lim),
        ],
        size: [lobeW, lobeThick, lobeD],
        rotation: [0, lobeAngle + rnd() * 0.5, 0],
        material: 'rootMat',
        square,
      })
    }

    const bladeCount = randInt(rnd, cfg.blades)
    for (let i = 0; i < bladeCount; i++) {
      const width = randRange(rnd, cfg.bladeWidth)
      const halfW = width * 0.5
      const lim = Math.max(0, SQUARE_HALF_LIMIT - halfW - 0.005)
      const angle = (i / Math.max(1, bladeCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.4
      const radialFrac = 0.25 + 0.75 * Math.pow(rnd(), 0.5)
      const r0 = Math.min(matR, lim - 0.06) * radialFrac
      const ox0 = clamp(matOx + Math.cos(angle) * r0, -lim + 0.05, lim - 0.05)
      const oz0 = clamp(matOz + Math.sin(angle) * r0, -lim + 0.05, lim - 0.05)

      const outAngle = angle + (rnd() - 0.5) * 0.55
      const dirX = Math.cos(outAngle)
      const dirZ = Math.sin(outAngle)
      const targetLen = Math.min(randRange(rnd, cfg.bladeLength), maxSpan)
      const startY = topY - matThick * (0.2 + rnd() * 0.3)
      const availDrop = Math.max(0.05, startY - minY)

      const roomX = dirX > 1e-4 ? (lim - ox0) / dirX : dirX < -1e-4 ? (-lim - ox0) / dirX : lim
      const roomZ = dirZ > 1e-4 ? (lim - oz0) / dirZ : dirZ < -1e-4 ? (-lim - oz0) / dirZ : lim
      const maxOut = Math.max(0.04, Math.min(roomX, roomZ))
      const horizReach = Math.min(maxOut * 0.85, Math.max(0.08, targetLen * (0.22 + rnd() * 0.14)))
      const vertDrop = Math.min(availDrop * 0.94, targetLen * 0.92)

      const rawPts: [number, number, number][] = bladeT.map((t) => [
        dirX * horizReach * Math.sin(t * Math.PI * 0.5),
        -vertDrop * Math.pow(t, 2.0),
        dirZ * horizReach * Math.sin(t * Math.PI * 0.5),
      ])
      let rawLen = 0
      for (let k = 1; k < rawPts.length; k++) {
        rawLen += Math.hypot(
          rawPts[k][0] - rawPts[k - 1][0],
          rawPts[k][1] - rawPts[k - 1][1],
          rawPts[k][2] - rawPts[k - 1][2],
        )
      }
      const lenScale = Math.min(
        targetLen / Math.max(1e-6, rawLen),
        availDrop / Math.max(1e-6, vertDrop),
        maxOut / Math.max(1e-6, horizReach),
      )
      const pts: [number, number, number][] = rawPts.map(([dx, dy, dz]) => [
        cand.cx + clamp(ox0 + dx * lenScale, -lim, lim),
        Math.max(minY, startY + dy * lenScale),
        cand.cz + clamp(oz0 + dz * lenScale, -lim, lim),
      ])

      const xs = pts.map((p) => p[0])
      const zs = pts.map((p) => p[2])
      out.push({
        id: 'ceiling-grass',
        part: 'grass-blade',
        shape: 'ribbon',
        centre: [
          (Math.min(...xs) + Math.max(...xs)) * 0.5,
          (pts[0][1] + pts[pts.length - 1][1]) * 0.5,
          (Math.min(...zs) + Math.max(...zs)) * 0.5,
        ],
        size: [width, Math.max(0.01, pts[0][1] - pts[pts.length - 1][1]), 0.004],
        rotation: [0, 0, 0],
        material: 'grass',
        square,
        points: pts,
        color: GRASS_COLOR,
        baseColor: GRASS_DEEP_COLOR,
      })
    }

    patchInfo.push({ cand, ox: matOx, oz: matOz, rad: matR })
  }

  // Tiny pale dew drops placed between 0.3 and 1.8 above the floor under the grass.
  const dewCount = randInt(rnd, cfg.dewDrops)
  for (let i = 0; i < dewCount; i++) {
    const patch = patchInfo[i % patchInfo.length]
    const { cand, ox, oz, rad } = patch
    const w = randRange(rnd, cfg.dewSize)
    const h = w * 1.45
    const hy = h * 0.5
    const minDewY = cand.floorY + cfg.dewHeight[0] + hy
    const maxDewY = cand.floorY + cfg.dewHeight[1] - hy
    const dy = minDewY <= maxDewY ? minDewY + rnd() * (maxDewY - minDewY) : cand.floorY + (cfg.dewHeight[0] + cfg.dewHeight[1]) * 0.5

    const a = rnd() * Math.PI * 2
    const d = rnd() * rad * 0.9
    const lim = Math.max(0.02, SQUARE_HALF_LIMIT - w * 0.5 - 0.005)
    out.push({
      id: 'ceiling-grass',
      part: 'dew',
      shape: 'ellipsoid',
      centre: [
        cand.cx + clamp(ox + Math.cos(a) * d, -lim, lim),
        dy,
        cand.cz + clamp(oz + Math.sin(a) * d, -lim, lim),
      ],
      size: [w, h, w],
      rotation: [0, 0, 0],
      material: 'dew',
      noGBuffer: true,
      square: [cand.gx, cand.gy],
      heightRange: [minDewY, maxDewY],
    })
  }
}

function layoutPeelingMeadow(
  cfg: PeelingMeadowConfig,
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
  const [pw, ph, pt] = cfg.panelSize
  const baseY = cand.floorY + cfg.heightAboveFloor[0]
  const topY = cand.floorY + cfg.heightAboveFloor[1]
  const panelH = Math.min(ph, Math.max(0.2, topY - baseY))
  const midY = (baseY + topY) * 0.5
  const along = (rnd() * 2 - 1) * 0.04
  const panelNorm = pt * 0.5 + 0.003
  const panelRot: [number, number, number] = [0, face.yaw, 0]
  const discRot = eulerForUpAxis(new THREE.Vector3(face.normX, 0, face.normZ))

  const onPanel = (lx: number, ly: number, extraNorm: number): [number, number, number] =>
    wallWorldPos(face, along + lx, midY + ly, panelNorm + extraNorm)

  // Soft sky-meadow backdrop panel.
  out.push({
    id: 'peeling-meadow',
    part: 'meadow-panel',
    shape: 'box',
    centre: onPanel(0, 0, 0),
    size: [pw, panelH, pt],
    rotation: panelRot,
    material: 'paint',
    color: cfg.skyColor,
    square,
  })

  // Painted sun disc in the upper sky.
  const sunSide = rnd() < 0.5 ? 1 : -1
  out.push({
    id: 'peeling-meadow',
    part: 'meadow-sun',
    shape: 'disc',
    centre: onPanel(sunSide * pw * 0.22, panelH * 0.25, pt * 0.5 + 0.002),
    size: [cfg.sunRadius * 2, 0, cfg.sunRadius * 2],
    rotation: discRot,
    material: 'paint',
    color: cfg.sunColor,
    segments: 20,
    square,
  })

  // Simple hill bands in soft greens and golds.
  const hills = cfg.hillColors
  const hillDefs: readonly { lx: number; ly: number; w: number; h: number; tilt: number; lz: number; color: RgbColor }[] = [
    {
      lx: -pw * 0.03,
      ly: -panelH * 0.1,
      w: pw * 0.9,
      h: panelH * 0.24,
      tilt: 0.07,
      lz: pt * 0.5 + 0.002,
      color: hills[1] ?? hills[0] ?? [0.46, 0.58, 0.28],
    },
    {
      lx: 0,
      ly: -panelH * 0.28,
      w: pw * 0.95,
      h: panelH * 0.28,
      tilt: -0.04,
      lz: pt * 0.5 + 0.0035,
      color: hills[0] ?? [0.32, 0.46, 0.24],
    },
    {
      lx: pw * 0.04,
      ly: -panelH * 0.19,
      w: pw * 0.86,
      h: panelH * 0.09,
      tilt: 0.03,
      lz: pt * 0.5 + 0.0045,
      color: hills[2] ?? hills[0] ?? [0.72, 0.62, 0.28],
    },
  ]
  for (const band of hillDefs) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, face.yaw, band.tilt, 'YXZ'))
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
    out.push({
      id: 'peeling-meadow',
      part: 'meadow-hill',
      shape: 'box',
      centre: onPanel(band.lx, band.ly, band.lz),
      size: [band.w, band.h, 0.002],
      rotation: [e.x, e.y, e.z],
      material: 'paint',
      color: band.color,
      square,
    })
  }

  // Painted flower dots across the meadow hills.
  const flowerCount = randInt(rnd, cfg.flowers)
  const fPalette = cfg.flowerColors.length > 0 ? cfg.flowerColors : ([[0.9, 0.84, 0.58]] as RgbColor[])
  for (let i = 0; i < flowerCount; i++) {
    const fr = randRange(rnd, cfg.flowerRadius)
    const lx = lerp(-pw * 0.34, pw * 0.34, flowerCount > 1 ? i / (flowerCount - 1) : 0.5) + (rnd() - 0.5) * 0.05
    const ly = -panelH * (0.1 + rnd() * 0.26)
    out.push({
      id: 'peeling-meadow',
      part: 'meadow-flower',
      shape: 'disc',
      centre: onPanel(lx, ly, pt * 0.5 + 0.006),
      size: [fr * 2, 0, fr * 2],
      rotation: discRot,
      material: 'paint',
      color: fPalette[i % fPalette.length],
      segments: 12,
      square,
    })
  }

  // 2 or 3 curled peeling flaps at the edges, rotated away from the face.
  const peelCount = randInt(rnd, cfg.peels)
  const [flapW, flapH, flapT] = cfg.peelSize
  const peelAnchors: readonly [number, number][] = [
    [1, panelH * 0.22],
    [-1, -panelH * 0.04],
    [1, -panelH * 0.24],
  ]
  for (let i = 0; i < peelCount; i++) {
    const [side, ly] = peelAnchors[i % peelAnchors.length]
    const curlAngle = randRange(rnd, cfg.peelAngle)
    const pitch = (rnd() - 0.5) * 0.2
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, face.yaw - side * curlAngle, 0, 'YXZ'))
    const e = new THREE.Euler().setFromQuaternion(q, 'XYZ')
    const rot: [number, number, number] = [e.x, e.y, e.z]
    const [hx, , hz] = boxHalfExtents([flapW, flapH, flapT], rot)

    const localX = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
    const hingeAlong = side * (pw * 0.5 - flapW * 0.85)
    const hingeNorm = Math.max(pt * 0.5 + flapT * 0.5 + 0.004, normHalfExtent(face, hx, hz) - Math.abs(face.normX * localX.x + face.normZ * localX.z) * (flapW * 0.5) + 0.003)
    const [hxPos, hyPos, hzPos] = onPanel(hingeAlong, ly, hingeNorm)

    out.push({
      id: 'peeling-meadow',
      part: 'meadow-peel',
      shape: 'box',
      centre: [
        hxPos + localX.x * (side * flapW * 0.5),
        hyPos + localX.y * (side * flapW * 0.5),
        hzPos + localX.z * (side * flapW * 0.5),
      ],
      size: [flapW, flapH, flapT],
      rotation: rot,
      material: 'paint',
      color: cfg.peelColor,
      square,
      pivot: [hxPos, hyPos, hzPos],
    })
  }
}

/** Pure, deterministic layout of decorative 3D props for rolled floor 1 to 4 flavor details. */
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
      case 'breathing-runes':
        if (FLAVOR_PROPS['breathing-runes']) {
          layoutBreathingRunes(FLAVOR_PROPS['breathing-runes'], plan, candidates, used, rnd, out)
        }
        break
      case 'hanging-glass':
        if (FLAVOR_PROPS['hanging-glass']) {
          layoutHangingGlass(FLAVOR_PROPS['hanging-glass'], candidates, used, rnd, out)
        }
        break
      case 'quantum-veins':
        if (FLAVOR_PROPS['quantum-veins']) {
          layoutQuantumVeins(FLAVOR_PROPS['quantum-veins'], candidates, used, rnd, out)
        }
        break
      case 'riveted-struts':
        if (FLAVOR_PROPS['riveted-struts']) {
          layoutRivetedStruts(FLAVOR_PROPS['riveted-struts'], candidates, used, rnd, out)
        }
        break
      case 'static-sparks':
        if (FLAVOR_PROPS['static-sparks']) {
          layoutStaticSparks(FLAVOR_PROPS['static-sparks'], candidates, used, rnd, out)
        }
        break
      case 'folding-flowers':
        if (FLAVOR_PROPS['folding-flowers']) {
          layoutFoldingFlowers(FLAVOR_PROPS['folding-flowers'], candidates, used, rnd, out)
        }
        break
      case 'ceiling-grass':
        if (FLAVOR_PROPS['ceiling-grass']) {
          layoutCeilingGrass(FLAVOR_PROPS['ceiling-grass'], candidates, used, rnd, out)
        }
        break
      case 'peeling-meadow':
        if (FLAVOR_PROPS['peeling-meadow']) {
          layoutPeelingMeadow(FLAVOR_PROPS['peeling-meadow'], candidates, used, rnd, out)
        }
        break
    }
  }

  return out
}
