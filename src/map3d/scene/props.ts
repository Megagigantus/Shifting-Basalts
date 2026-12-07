// Terrain feature 3D props: pure deterministic layout (propLayout) and shared Three.js meshes (TerrainProps).
// Stone props use carved basalt hex shapes; floor grooves and echoing rings use faint metallic gold lines.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

export type PropShape = 'hexPrism' | 'box' | 'ring' | 'disc'
export type PropMaterial = 'basalt' | 'gold'

export interface PropSpec {
  id: string
  part: string
  shape: PropShape
  centre: [number, number, number]
  size: [number, number, number]
  rotation: [number, number, number]
  material: PropMaterial
  /** Grid square (x, y) this prop belongs to. */
  square: [number, number]
  /** Inner radius for ring shapes (outer radius is size[0] * 0.5). */
  innerRadius?: number
  /** Radial segments override for ring/disc shapes (e.g. 6 for a hexagonal rim). */
  segments?: number
  /** Emissive glow multiplier for gold pieces (kept below 0.6). */
  glow?: number
}

type Range = [number, number]

interface BrokenColumnFieldConfig {
  drums: Range
  drumRadius: Range
  drumLength: Range
  chips: Range
  chipSize: Range
}

interface CollapsedArchwayConfig {
  fallenStones: Range
  stoneSize: Range
  pierRadius: number
  pierHeight: Range
}

interface RotatingColumnRingConfig {
  count: number
  ringRadius: number
  columnRadius: number
  height: Range
  grooveWidth: number
  grooveGlow: number
}

interface EchoingChamberConfig {
  rings: number
  innerRadius: number
  outerRadius: number
  lineWidth: number
  glow: number
}

interface PropsData {
  'broken-column-field'?: BrokenColumnFieldConfig
  'collapsed-archway'?: CollapsedArchwayConfig
  'rotating-column-ring'?: RotatingColumnRingConfig
  'echoing-chamber'?: EchoingChamberConfig
}

const PROPS = map3dData.props as unknown as PropsData
const GOLD_COLOR = map3dData.gold.color as [number, number, number]

const FLOOR_RING_LIFT = 0.03
const MAX_GOLD_GLOW = 0.59
const DEFAULT_RING_SEGMENTS = 32
const SQUARE_HALF_LIMIT = 0.495
const RUBBLE_LIMIT = 0.42
const ARCH_PIER_OFFSET = 0.36
const ARCH_PASSAGE_CLEARANCE = 0.21

function pieceSeed(roomSeed: number, id: string, x: number, y: number): number {
  let h = (roomSeed ^ 0x811c9dc5) >>> 0
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  h ^= Math.imul(x + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h ^= Math.imul(y + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 13), 0x2c1b3c6d)
  return (h ^ (h >>> 16)) >>> 0
}

function randRange(rnd: () => number, [min, max]: Range): number {
  return min + rnd() * (max - min)
}

function randInt(rnd: () => number, [min, max]: Range): number {
  return min + Math.floor(rnd() * (max - min + 1))
}

function layoutBrokenColumnField(
  cfg: BrokenColumnFieldConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const drumCount = randInt(rnd, cfg.drums)
  const baseSector = rnd() * Math.PI * 2

  for (let i = 0; i < drumCount; i++) {
    const r = randRange(rnd, cfg.drumRadius)
    const len = randRange(rnd, cfg.drumLength)
    const d = r * 2
    const yaw = rnd() * Math.PI * 2
    const cosY = Math.abs(Math.cos(yaw))
    const sinY = Math.abs(Math.sin(yaw))
    const halfX = 0.5 * (len * cosY + d * sinY)
    const halfZ = 0.5 * (len * sinY + d * cosY)
    const maxDimHalf = Math.max(len, d) * 0.5
    const limX = Math.max(0, RUBBLE_LIMIT - Math.max(halfX, maxDimHalf))
    const limZ = Math.max(0, RUBBLE_LIMIT - Math.max(halfZ, maxDimHalf))

    const sectorAngle = baseSector + (i / drumCount) * Math.PI * 2 + (rnd() - 0.5) * 0.7
    const radial = 0.35 + rnd() * 0.65
    const ox = Math.cos(sectorAngle) * radial * limX
    const oz = Math.sin(sectorAngle) * radial * limZ

    out.push({
      id: 'broken-column-field',
      part: 'drum',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + r, cz + oz],
      size: [d, len, d],
      rotation: [0, yaw, Math.PI * 0.5],
      material: 'basalt',
      square,
    })
  }

  const chipCount = randInt(rnd, cfg.chips)
  for (let i = 0; i < chipCount; i++) {
    const sx = randRange(rnd, cfg.chipSize)
    const sz = randRange(rnd, cfg.chipSize)
    const sy = randRange(rnd, cfg.chipSize) * (0.55 + rnd() * 0.45)
    const yaw = rnd() * Math.PI * 2
    const halfH = 0.5 * Math.hypot(sx, sz)
    const lim = Math.max(0, RUBBLE_LIMIT - halfH)
    const ox = (rnd() * 2 - 1) * lim
    const oz = (rnd() * 2 - 1) * lim

    out.push({
      id: 'broken-column-field',
      part: 'chip',
      shape: 'box',
      centre: [cx + ox, floorY + sy * 0.5, cz + oz],
      size: [sx, sy, sz],
      rotation: [0, yaw, 0],
      material: 'basalt',
      square,
    })
  }
}

function layoutCollapsedArchway(
  cfg: CollapsedArchwayConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  alongX: boolean,
  rnd: () => number,
  out: PropSpec[],
): void {
  // Across the route is X when entrySide is north/south, else Z.
  const ax = alongX ? 1 : 0
  const az = alongX ? 0 : 1
  const rx = alongX ? 0 : 1
  const rz = alongX ? 1 : 0

  const pierR = cfg.pierRadius
  const pierAcross = Math.min(ARCH_PIER_OFFSET, SQUARE_HALF_LIMIT - pierR)

  for (const side of [-1, 1] as const) {
    const pierH = randRange(rnd, cfg.pierHeight)
    const alongOff = (rnd() - 0.5) * 0.06
    const ox = ax * (side * pierAcross) + rx * alongOff
    const oz = az * (side * pierAcross) + rz * alongOff

    out.push({
      id: 'collapsed-archway',
      part: 'pier',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + pierH * 0.5, cz + oz],
      size: [pierR * 2, pierH, pierR * 2],
      rotation: [(rnd() - 0.5) * 0.12, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.12],
      material: 'basalt',
      square,
    })
  }

  const stoneCount = randInt(rnd, cfg.fallenStones)
  for (let i = 0; i < stoneCount; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const sx = randRange(rnd, cfg.stoneSize)
    const sz = randRange(rnd, cfg.stoneSize)
    const sy = randRange(rnd, cfg.stoneSize) * (0.55 + rnd() * 0.45)
    const yaw = rnd() * Math.PI * 2
    const halfBox = 0.5 * Math.hypot(sx, sz)

    const minAcross = ARCH_PASSAGE_CLEARANCE
    const maxAcross = Math.max(minAcross, SQUARE_HALF_LIMIT - halfBox)
    const acrossDist = minAcross + rnd() * (maxAcross - minAcross)
    const alongLim = Math.max(0.05, 0.46 - halfBox)
    const alongOff = (rnd() * 2 - 1) * alongLim

    const ox = ax * (side * acrossDist) + rx * alongOff
    const oz = az * (side * acrossDist) + rz * alongOff

    out.push({
      id: 'collapsed-archway',
      part: 'fallen-stone',
      shape: 'box',
      centre: [cx + ox, floorY + sy * 0.5, cz + oz],
      size: [sx, sy, sz],
      rotation: [(rnd() - 0.5) * 0.14, yaw, (rnd() - 0.5) * 0.14],
      material: 'basalt',
      square,
    })
  }
}

function layoutRotatingColumnRing(
  cfg: RotatingColumnRingConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  rnd: () => number,
  out: PropSpec[],
): void {
  const baseAngle = rnd() * Math.PI * 2
  const ringR = Math.min(cfg.ringRadius, SQUARE_HALF_LIMIT - cfg.columnRadius)

  for (let i = 0; i < cfg.count; i++) {
    const angle = baseAngle + (i / cfg.count) * Math.PI * 2
    const ox = Math.cos(angle) * ringR
    const oz = Math.sin(angle) * ringR
    const h = randRange(rnd, cfg.height)

    out.push({
      id: 'rotating-column-ring',
      part: 'column',
      shape: 'hexPrism',
      centre: [cx + ox, floorY + h * 0.5, cz + oz],
      size: [cfg.columnRadius * 2, h, cfg.columnRadius * 2],
      rotation: [0, angle, 0],
      material: 'basalt',
      square,
    })
  }

  const outerR = Math.min(SQUARE_HALF_LIMIT, cfg.ringRadius + cfg.grooveWidth * 0.5)
  const innerR = Math.max(0.005, cfg.ringRadius - cfg.grooveWidth * 0.5)
  out.push({
    id: 'rotating-column-ring',
    part: 'groove',
    shape: 'ring',
    centre: [cx, floorY + FLOOR_RING_LIFT, cz],
    size: [outerR * 2, 0, outerR * 2],
    rotation: [0, 0, 0],
    material: 'gold',
    square,
    innerRadius: innerR,
    glow: cfg.grooveGlow,
  })
}

function layoutEchoingChamber(
  cfg: EchoingChamberConfig,
  cx: number,
  cz: number,
  floorY: number,
  square: [number, number],
  out: PropSpec[],
): void {
  for (let i = 0; i < cfg.rings; i++) {
    const t = cfg.rings > 1 ? i / (cfg.rings - 1) : 0.5
    const r = cfg.innerRadius + t * (cfg.outerRadius - cfg.innerRadius)
    const outerR = Math.min(SQUARE_HALF_LIMIT, r + cfg.lineWidth * 0.5)
    const innerR = Math.max(0.005, outerR - cfg.lineWidth)

    out.push({
      id: 'echoing-chamber',
      part: 'ring',
      shape: 'ring',
      centre: [cx, floorY + FLOOR_RING_LIFT, cz],
      size: [outerR * 2, 0, outerR * 2],
      rotation: [0, 0, 0],
      material: 'gold',
      square,
      innerRadius: innerR,
      glow: cfg.glow,
    })
  }
}

export function propLayout(plan: Plan, look: Pick<RoomLook, 'structure'>, seed: number): PropSpec[] {
  const half = plan.n / 2
  const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
  const out: PropSpec[] = []

  for (const piece of look.structure) {
    if (piece.kind !== 'terrain') continue
    if (piece.id === '_note' || !Object.hasOwn(PROPS, piece.id)) continue
    if (piece.x < 0 || piece.y < 0 || piece.x >= plan.n || piece.y >= plan.n) continue

    const sq = plan.sq[piece.y * plan.n + piece.x]
    if (!sq) continue

    const cx = piece.x - half + 0.5
    const cz = piece.y - half + 0.5
    const floorY = sq.h
    const square: [number, number] = [piece.x, piece.y]
    const rnd = seeded(pieceSeed(seed, piece.id, piece.x, piece.y))

    switch (piece.id) {
      case 'broken-column-field':
        if (PROPS['broken-column-field']) {
          layoutBrokenColumnField(PROPS['broken-column-field'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'collapsed-archway':
        if (PROPS['collapsed-archway']) {
          layoutCollapsedArchway(PROPS['collapsed-archway'], cx, cz, floorY, square, alongX, rnd, out)
        }
        break
      case 'rotating-column-ring':
        if (PROPS['rotating-column-ring']) {
          layoutRotatingColumnRing(PROPS['rotating-column-ring'], cx, cz, floorY, square, rnd, out)
        }
        break
      case 'echoing-chamber':
        if (PROPS['echoing-chamber']) {
          layoutEchoingChamber(PROPS['echoing-chamber'], cx, cz, floorY, square, out)
        }
        break
    }
  }

  return out
}

function makeExtrudedRingGeometry(
  innerR: number,
  outerR: number,
  height: number,
  segments: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2
    const x = Math.cos(a) * outerR
    const y = Math.sin(a) * outerR
    if (i === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  }
  shape.closePath()

  const hole = new THREE.Path()
  for (let i = segments - 1; i >= 0; i--) {
    const a = (i / segments) * Math.PI * 2
    const x = Math.cos(a) * innerR
    const y = Math.sin(a) * innerR
    if (i === segments - 1) hole.moveTo(x, y)
    else hole.lineTo(x, y)
  }
  hole.closePath()
  shape.holes.push(hole)

  const geom = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
  geom.rotateX(-Math.PI * 0.5)
  geom.translate(0, -height * 0.5, 0)
  return geom
}

function makeGoldMaterial(glow: number, isFlat: boolean): THREE.MeshStandardMaterial {
  const clampedGlow = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(GOLD_COLOR[0], GOLD_COLOR[1], GOLD_COLOR[2]),
    emissive: new THREE.Color(
      GOLD_COLOR[0] * clampedGlow,
      GOLD_COLOR[1] * clampedGlow,
      GOLD_COLOR[2] * clampedGlow,
    ),
    metalness: 0.8,
    roughness: 0.4,
    ...(isFlat ? { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : {}),
  })
}

/** Three.js meshes for terrain feature props, sharing geometries and materials and disposing all GPU resources. */
export class TerrainProps {
  readonly group = new THREE.Group()
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []
  private disposed = false

  constructor(specs: readonly PropSpec[]) {
    let hexGeom: THREE.CylinderGeometry | null = null
    let boxGeom: THREE.BoxGeometry | null = null
    const ringGeoms = new Map<string, THREE.BufferGeometry>()
    const discGeoms = new Map<number, THREE.CircleGeometry>()

    let basaltMat: THREE.MeshStandardMaterial | null = null
    const goldMats = new Map<string, THREE.MeshStandardMaterial>()

    const getHexGeom = (): THREE.CylinderGeometry => {
      if (!hexGeom) {
        hexGeom = new THREE.CylinderGeometry(0.5, 0.5, 1, 6)
        this.geometries.push(hexGeom)
      }
      return hexGeom
    }

    const getBoxGeom = (): THREE.BoxGeometry => {
      if (!boxGeom) {
        boxGeom = new THREE.BoxGeometry(1, 1, 1)
        this.geometries.push(boxGeom)
      }
      return boxGeom
    }

    const getRingGeom = (innerR: number, outerR: number, height: number, segs: number): THREE.BufferGeometry => {
      const key = `${innerR.toFixed(4)}:${outerR.toFixed(4)}:${height.toFixed(4)}:${segs}`
      let g = ringGeoms.get(key)
      if (!g) {
        if (height > 0) {
          g = makeExtrudedRingGeometry(innerR, outerR, height, segs)
        } else {
          const flat = new THREE.RingGeometry(innerR, outerR, segs)
          flat.rotateX(-Math.PI * 0.5)
          g = flat
        }
        ringGeoms.set(key, g)
        this.geometries.push(g)
      }
      return g
    }

    const getDiscGeom = (segs: number): THREE.CircleGeometry => {
      let g = discGeoms.get(segs)
      if (!g) {
        g = new THREE.CircleGeometry(0.5, segs)
        g.rotateX(-Math.PI * 0.5)
        discGeoms.set(segs, g)
        this.geometries.push(g)
      }
      return g
    }

    const getBasaltMat = (): THREE.MeshStandardMaterial => {
      if (!basaltMat) {
        basaltMat = makeBasaltMaterial()
        this.materials.push(basaltMat)
      }
      return basaltMat
    }

    const getGoldMat = (glow: number, isFlat: boolean): THREE.MeshStandardMaterial => {
      const clamped = Math.min(Math.max(0, glow), MAX_GOLD_GLOW)
      const key = `${clamped.toFixed(4)}:${isFlat ? 1 : 0}`
      let m = goldMats.get(key)
      if (!m) {
        m = makeGoldMaterial(clamped, isFlat)
        goldMats.set(key, m)
        this.materials.push(m)
      }
      return m
    }

    for (const spec of specs) {
      const isFlat = (spec.shape === 'ring' && spec.size[1] <= 0) || spec.shape === 'disc'
      const material =
        spec.material === 'gold' ? getGoldMat(spec.glow ?? 0.3, isFlat) : getBasaltMat()

      let geometry: THREE.BufferGeometry
      let scale: [number, number, number] = [1, 1, 1]

      switch (spec.shape) {
        case 'hexPrism':
          geometry = getHexGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'box':
          geometry = getBoxGeom()
          scale = [spec.size[0], spec.size[1], spec.size[2]]
          break
        case 'ring': {
          const outerR = Math.max(0.01, spec.size[0] * 0.5)
          const innerR = Math.min(outerR - 0.002, Math.max(0.002, spec.innerRadius ?? outerR * 0.85))
          const segs = spec.segments ?? DEFAULT_RING_SEGMENTS
          geometry = getRingGeom(innerR, outerR, spec.size[1], segs)
          break
        }
        case 'disc': {
          const segs = spec.segments ?? DEFAULT_RING_SEGMENTS
          geometry = getDiscGeom(segs)
          scale = [spec.size[0], 1, spec.size[2]]
          break
        }
      }

      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(spec.centre[0], spec.centre[1], spec.centre[2])
      mesh.rotation.set(spec.rotation[0], spec.rotation[1], spec.rotation[2])
      mesh.scale.set(scale[0], scale[1], scale[2])

      if (isFlat) {
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.userData.noGBuffer = true
      } else {
        mesh.castShadow = true
        mesh.receiveShadow = true
      }

      this.group.add(mesh)
    }
  }

  /** Free all shared geometries and materials. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.geometries.length = 0
    this.materials.length = 0
  }
}
