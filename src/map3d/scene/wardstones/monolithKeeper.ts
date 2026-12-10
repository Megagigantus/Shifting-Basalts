// The Monolith Keeper: a code-built 3D body in the shape of its portrait, not a humanoid but a solid
// stepped mound of tightly packed pale hex basalt columns (on a hex lattice, rising toward the middle)
// with chipped, tilted flat tops, and on top in the middle a "head" of two stacked fat hex blocks with a
// thin gold seam between them. Gold shows only as thin vertical slivers deep in the narrow gaps between
// columns. Built from the shared Wardstone helpers and the hex kit; every proportion and count comes from
// map-3d.json (wardstones.monolithKeeper). It is a Large creature.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { makeHexPrism, type PrismCollector } from '../hexKit'
import { capCounts, createWardstoneKit, makeWardstoneBody, WARDSTONE_COMMON } from './common'

type Range = [number, number]

/** Monolith Keeper tuning (map-3d.json wardstones.monolithKeeper), in body-local units. */
export interface MonolithKeeperConfig {
  height: number
  stoneTone: number
  columnRadius: number
  gap: number
  footprintLimit: number
  heights: { centre: number; edge: number; curve: number; variation: number }
  tone: Range
  leanDeg: Range
  capTiltDeg: Range
  chipDepth: Range
  seams: { thickness: number; bottom: number; recess: number }
  neck: { radius: number; length: number; baseY: number; tone: number }
  headBlock: { radius: number; length: number; yawDeg: number; gap: number; tone: number }
  seamInset: number
  counts: { columns: number; neck: number; head: number }
}

/** The Monolith Keeper tuning read from map-3d.json. */
export const MONOLITH_KEEPER = (map3dData as unknown as { wardstones: { monolithKeeper: MonolithKeeperConfig } })
  .wardstones.monolithKeeper

/** One lattice cell of the mound. */
interface Cell {
  q: number
  r: number
  x: number
  z: number
  dist: number
  /** True when at least one of the six neighbouring cells is missing (the outer ring). */
  outer: boolean
  height: number
}

const UP = new THREE.Vector3(0, 1, 0)
const HEX_SIDES = 6
/** Share of a column's top edge radius over which a chipped corner pulls its neighbours down. */
const CHIP_REACH = 1.05
/** Growth per step while a part cap forces a coarser lattice. */
const GROW_STEP = 1.03
const MAX_GROW_STEPS = 80
/** Hex lattice neighbour steps (axial). Hex prisms spin 0 have flat sides facing +X and its 60 degree turns. */
const NEIGHBOURS: [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]
/** Half of the neighbour steps, so each shared gap is visited once. */
const HALF_NEIGHBOURS = NEIGHBOURS.slice(0, 3)

const deg = THREE.MathUtils.degToRad
const lerpRange = (r: Range, t: number): number => r[0] + (r[1] - r[0]) * t
const cellKey = (q: number, r: number): string => `${q},${r}`

/** The lattice cells of columns of corner radius `radius` whose whole column stays inside the footprint. */
function latticeCells(cfg: MonolithKeeperConfig, radius: number): Cell[] {
  const step = Math.sqrt(3) * radius + cfg.gap
  const maxLean = Math.max(cfg.leanDeg[0], cfg.leanDeg[1])
  const leanReach = (cfg.heights.edge + cfg.heights.variation) * Math.sin(deg(maxLean))
  const discRadius = Math.max(0, cfg.footprintLimit - radius - leanReach)
  const span = Math.ceil(discRadius / step) + 2
  const cells: Cell[] = []
  for (let q = -span; q <= span; q++) {
    for (let r = -span; r <= span; r++) {
      const x = step * (q + r / 2)
      const z = step * ((Math.sqrt(3) / 2) * r)
      const dist = Math.hypot(x, z)
      if (dist <= discRadius + 1e-9) cells.push({ q, r, x, z, dist, outer: false, height: 0 })
    }
  }
  const present = new Set(cells.map((c) => cellKey(c.q, c.r)))
  for (const c of cells) c.outer = NEIGHBOURS.some(([dq, dr]) => !present.has(cellKey(c.q + dq, c.r + dr)))
  return cells
}

/**
 * Build the Monolith Keeper's 3D body deterministically from `seed`: lowest point on y = 0, facing +Z,
 * a mound pivot of all the lattice columns and a head pivot (neck block and head block, child of the mound),
 * total hex prisms at most `maxParts` (stored in `group.userData.prismCount`).
 */
export const buildMonolithKeeper: CreatureBuilder = (seed, opts) => monolithKeeperBody(seed, opts.maxParts, MONOLITH_KEEPER)

function monolithKeeperBody(seed: number, maxParts: number, cfg: MonolithKeeperConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit

  // Part cap: the full lattice if it fits, otherwise fewer, fatter columns on a coarser lattice (never holes).
  let columnRadius = cfg.columnRadius
  let cells = latticeCells(cfg, columnRadius)
  const wanted = { columns: Math.min(cells.length, cfg.counts.columns), neck: cfg.counts.neck, head: cfg.counts.head }
  const allowed = capCounts(wanted, maxParts).columns
  for (let i = 0; i < MAX_GROW_STEPS && (cells.length > allowed || cells.length > cfg.counts.columns); i++) {
    columnRadius *= GROW_STEP
    cells = latticeCells(cfg, columnRadius)
  }
  if (cells.length === 0) cells = [{ q: 0, r: 0, x: 0, z: 0, dist: 0, outer: false, height: 0 }]
  const n = capCounts({ columns: cells.length, neck: cfg.counts.neck, head: cfg.counts.head }, maxParts)
  // A part cap below three blocks leaves no room for the head; the columns come first.
  const showNeck = n.neck >= 1 && cells.length + 1 <= maxParts
  const showHead = showNeck && cells.length + 2 <= maxParts

  const group = new THREE.Group()
  group.name = 'monolithKeeper'
  const root = new THREE.Group()
  root.name = 'monolithKeeper-root'
  group.add(root)
  const mound = new THREE.Group()
  mound.name = 'mound'
  root.add(mound)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string): void => {
    const mesh = col.merge(kit.stone, name)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
  }

  /**
   * One hex prism whose flat top is tilted a little and has one corner chipped off, so tops catch the light
   * differently. Its bottom face centre sits at `base`; `leanRad` tips it from there toward `leanAxisAngle`
   * (in the ground plane), and `spinRad` turns it about its own axis (0 keeps the flat sides facing +X).
   */
  const addColumn = (
    col: PrismCollector,
    radius: number,
    length: number,
    base: THREE.Vector3,
    leanAxisAngle: number,
    leanRad: number,
    tone: number,
    spinRad: number,
  ): void => {
    const jitter = 1 + (rnd() * 2 - 1) * WARDSTONE_COMMON.toneJitter
    const geom = makeHexPrism(radius, length, WARDSTONE_COMMON.chamferRatio, Math.max(0.25, tone * jitter))
    const pos = geom.getAttribute('position') as THREE.BufferAttribute
    const yTop = length / 2
    const topR = radius * (1 - WARDSTONE_COMMON.chamferRatio)
    const slope = Math.tan(deg(lerpRange(cfg.capTiltDeg, rnd())))
    const slopeAngle = rnd() * Math.PI * 2
    const chipCorner = Math.floor(rnd() * HEX_SIDES)
    const chipAngle = (chipCorner / HEX_SIDES) * Math.PI * 2 + Math.PI / 6
    const chipX = Math.cos(chipAngle) * topR
    const chipZ = Math.sin(chipAngle) * topR
    const chipDepth = lerpRange(cfg.chipDepth, rnd())
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      if (y < yTop - 1e-5) continue
      const x = pos.getX(i)
      const z = pos.getZ(i)
      let dy = slope * (x * Math.cos(slopeAngle) + z * Math.sin(slopeAngle))
      const d = Math.hypot(x - chipX, z - chipZ)
      const reach = topR * CHIP_REACH
      if (d < reach) dy -= chipDepth * (1 - d / reach)
      pos.setY(i, y + dy)
    }
    geom.computeVertexNormals()

    const axis = new THREE.Vector3(Math.sin(leanRad) * Math.cos(leanAxisAngle), Math.cos(leanRad), Math.sin(leanRad) * Math.sin(leanAxisAngle))
    const q = new THREE.Quaternion().setFromUnitVectors(UP, axis)
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, spinRad))
    const centre = base.clone().addScaledVector(axis, length / 2)
    geom.applyMatrix4(new THREE.Matrix4().compose(centre, q, new THREE.Vector3(1, 1, 1)))
    col.geos.push(geom)
  }

  // Heights rise from the outer ring to the middle, with a seeded variation (the middle column keeps its height).
  const reachMax = Math.max(...cells.map((c) => c.dist), 1e-6)
  const hcfg = cfg.heights
  const neck = cfg.neck
  for (const c of cells) {
    const t = Math.min(1, c.dist / reachMax)
    const base = hcfg.edge + (hcfg.centre - hcfg.edge) * Math.pow(1 - t, hcfg.curve)
    const variation = c.dist < 1e-9 ? 0 : (rnd() * 2 - 1) * hcfg.variation
    c.height = base + variation
    // The neck block sits straight on the columns under it, so those never stop short of its base.
    if (c.dist <= neck.radius) c.height = Math.max(c.height, neck.baseY + 0.02)
  }

  const moundCol = kit.collector()
  for (const c of cells) {
    const t = Math.min(1, c.dist / reachMax)
    const tone = cfg.stoneTone * lerpRange(cfg.tone, 1 - t)
    const lean = c.outer && c.dist > 1e-9 ? deg(lerpRange(cfg.leanDeg, rnd())) : 0
    addColumn(moundCol, columnRadius, c.height, new THREE.Vector3(c.x, 0, c.z), Math.atan2(c.z, c.x), lean, tone, 0)
  }
  mergeInto(moundCol, mound, 'mound-mesh')

  // Gold: a thin vertical sliver in each gap between neighbouring columns, recessed below the lower column top.
  const byKey = new Map(cells.map((c) => [cellKey(c.q, c.r), c]))
  const slivers: THREE.BufferGeometry[] = []
  for (const a of cells) {
    for (const [dq, dr] of HALF_NEIGHBOURS) {
      const b = byKey.get(cellKey(a.q + dq, a.r + dr))
      if (!b) continue
      const top = Math.min(a.height, b.height) - cfg.seams.recess
      const bottom = cfg.seams.bottom
      if (top - bottom < 0.04) continue
      const geometry = new THREE.BoxGeometry(columnRadius, top - bottom, cfg.seams.thickness)
      geometry.rotateY(Math.atan2(b.x - a.x, b.z - a.z))
      geometry.translate((a.x + b.x) / 2, (top + bottom) / 2, (a.z + b.z) / 2)
      slivers.push(geometry)
    }
  }
  if (slivers.length > 0) {
    const merged = mergeGeometries(slivers, false)
    for (const g of slivers) g.dispose()
    if (!merged) throw new Error('Failed to merge the Monolith Keeper gold slivers')
    kit.geometries.push(merged)
    const seams = new THREE.Mesh(merged, kit.seam)
    seams.name = 'mound-seams'
    mound.add(seams)
  }

  // Head: a neck block and a head block stacked on the centre columns, with a thin gold seam in the slit between them.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.set(0, neck.baseY, 0)
  mound.add(head)
  const headCol = kit.collector()
  const block = cfg.headBlock
  if (showNeck) addColumn(headCol, neck.radius, neck.length, new THREE.Vector3(), 0, 0, cfg.stoneTone * neck.tone, 0)
  if (showHead) {
    addColumn(headCol, block.radius, block.length, new THREE.Vector3(0, neck.length + block.gap, 0), 0, 0, cfg.stoneTone * block.tone, deg(block.yawDeg))
  }
  if (headCol.geos.length > 0) mergeInto(headCol, head, 'head-mesh')
  if (showHead) {
    const seamRadius = neck.radius - cfg.seamInset
    const geometry = new THREE.CylinderGeometry(seamRadius, seamRadius, block.gap + 0.004, HEX_SIDES, 1)
    kit.geometries.push(geometry)
    const seam = new THREE.Mesh(geometry, kit.seam)
    seam.name = 'head-seam'
    seam.position.y = neck.length + block.gap / 2
    seam.rotation.y = deg(block.yawDeg / 2)
    head.add(seam)
  }

  // Lift the whole body so its lowest point (the foot of the leaning columns) is exactly the ground.
  group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(group)
  root.position.y -= box.min.y

  group.userData.prismCount = prismTotal
  return makeWardstoneBody({ kit, group, height: cfg.height, torso: mound, head })
}
