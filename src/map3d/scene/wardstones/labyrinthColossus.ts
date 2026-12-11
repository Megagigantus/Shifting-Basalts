// The Labyrinth Colossus: a code-built 3D body in the shape of its portrait, a massive humanoid
// colossus of dark charcoal basalt blocks with thin gold seams, a tall blocky carved head with a
// stern face (brow ridge, dark eye recesses, nose ridge, square jaw), a neck of small stacked
// blocks, huge rounded plated shoulders, two big pectoral slabs and two rows of abdominal slabs
// each engraved with a glowing gold square-spiral meander, hanging block-fisted arms and thick
// legs. Built from the shared Wardstone helpers; every proportion and count comes from
// map-3d.json (wardstones.labyrinthColossus). It is a Large creature.
//
// Left and right follow the other Wardstone bodies: armL and legL sit on the -X side, which is
// the viewer's left from the +Z play camera (as in the portrait).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { linearColor, makeHexPrism, type PrismCollector } from '../hexKit'
import { addGoldCore, addPlatedShell, capCounts, createWardstoneKit, makeWardstoneBody, WARDSTONE_COMMON } from './common'

type Vec3Tuple = [number, number, number]
type Vec2Tuple = [number, number]

/** Wanted part totals for the Labyrinth Colossus (per side for limbs), scaled down to the quality tier's part cap. */
export interface LabyrinthColossusCounts {
  torso: number
  /** Chest slabs: the two pectorals first, then the abdominal rows (up to the number listed in chest.slabs). */
  slab: number
  /** Stacked neck blocks. */
  neck: number
  /** Head blocks (up to the number listed in headBlocks). */
  head: number
  /** The big chest backing block (1). */
  backing: number
  /** Shoulder blocks per side (up to the number listed in pauldronBlocks). */
  pauldron: number
  /** Upper arm blocks per side (up to the number in upperArmBlocks). */
  upperArm: number
  /** Forearm blocks per side (up to the number in forearmBlocks). */
  forearm: number
  /** Fist blocks per side (1). */
  fist: number
  thigh: number
  shin: number
  /** Foot blocks per side (1). */
  foot: number
}

/** A box-like faceted block: size, optional taper of the top and bottom faces, and a narrowed front face (a ridge). */
export interface ColossusBlock {
  center: Vec3Tuple
  size: Vec3Tuple
  /** Scale of the top face [x, z] relative to the full size; default [1, 1]. */
  top?: Vec2Tuple
  /** Scale of the bottom face [x, z]; default [1, 1]. */
  bottom?: Vec2Tuple
  /** Scale of the front (+Z) face width; a small number makes a ridge; default 1. */
  frontX?: number
  /** Turn about the block's own centre, in degrees (x, y, z); default none. */
  rotDeg?: Vec3Tuple
  /** Chamfer every edge, as a share of the block's smallest size (about 0.15 to 0.2 makes a rough boulder); default none. */
  bevel?: number
  /** Chamfer the vertical edges of the front [x inset, z inset] (a shallow z inset makes angled cheek planes); default none. */
  chamferFront?: Vec2Tuple
  /** Chamfer the vertical edges of the back [x inset, z inset]; defaults to chamferFront. */
  chamferBack?: Vec2Tuple
  /** Extra seeded turn about each axis, up to this many degrees either way, so stacked stones sit a little irregular. */
  jitterDeg?: number
  tone: number
}

/** A gold core ellipsoid just inside a blocky limb part, so gold shows only through thin gaps. */
export interface ColossusCore {
  center: Vec3Tuple
  radii: Vec3Tuple
}

/** One chest slab with its meander. */
export interface ColossusChestSlab {
  center: Vec3Tuple
  radius: number
  length: number
  tone: number
  /** Turns of the square-spiral meander (2.5 to 3). */
  turns: number
  /** Distance between neighbouring lines of the meander. */
  pitch: number
  /** Mirror the spiral left to right. */
  mirror: boolean
}

/** The chest slabs and the gold seam hexes and meander lines that go with them. */
export interface ColossusChest {
  spinDeg: number
  /** Slope of the faceted bevel round each slab face, in degrees. */
  reliefDeg: number
  /** Size of the flat middle (where the meander sits) as a share of the slab face. */
  reliefInner: number
  seamGrow: number
  seamLength: number
  /** How far the gold seam hexes' front sits proud of the backing's front face. */
  seamProud: number
  /** The dark stone block behind the slabs, so only thin gaps show between them (never the gold core). */
  backing: ColossusBlock
  lineWidth: number
  lineDepth: number
  slabs: ColossusChestSlab[]
}

/** The neck: a stack of small hex blocks over a thin gold core. */
export interface ColossusNeck {
  center: Vec3Tuple
  radius: number
  pieceLength: number
  gap: number
  twistDeg: number
  tone: number
  coreInset: number
}

/** The two dark eye recesses on the face. */
export interface ColossusEyes {
  x: number
  y: number
  z: number
  width: number
  height: number
  depth: number
  color: Vec3Tuple
}

/** One arm's pose. */
export interface ColossusArmPose {
  swingDeg: number
  elbowDeg: number
}

/** Labyrinth Colossus tuning (map-3d.json wardstones.labyrinthColossus), in body-local units. */
export interface LabyrinthColossusConfig {
  height: number
  stoneTone: number
  hipHeight: number
  hipX: number
  thighCenter: Vec3Tuple
  thighRadii: Vec3Tuple
  shinCenter: Vec3Tuple
  shinRadii: Vec3Tuple
  legPlateRadius: number
  legPlateDepth: number
  foot: ColossusBlock
  torsoLeanDeg: number
  torsoCenter: Vec3Tuple
  torsoRadii: Vec3Tuple
  /** Torso plates are left out in front of this z (relative to the torso centre), where the chest slabs cover. */
  torsoFrontCut: number
  plateRadius: number
  plateDepth: number
  neck: ColossusNeck
  chest: ColossusChest
  shoulderX: number
  shoulderY: number
  armOutDeg: number
  armL: ColossusArmPose
  armR: ColossusArmPose
  /** Shoulder blocks for the +X arm, local to the shoulder pivot (mirrored for the other arm), biggest first. */
  pauldronBlocks: ColossusBlock[]
  upperArmLength: number
  /** Upper arm blocks, local to the shoulder pivot, biggest first. */
  upperArmBlocks: ColossusBlock[]
  /** Forearm blocks, local to the elbow pivot, biggest first. */
  forearmBlocks: ColossusBlock[]
  pauldronCore: ColossusCore
  upperArmCore: ColossusCore
  forearmCore: ColossusCore
  /** The fist block, local to the elbow pivot, attached to the end of the forearm. */
  fist: ColossusBlock
  headPos: Vec3Tuple
  headPitchDeg: number
  /** Scale of the whole head about its centre, per axis [x, y, z]. */
  headScale: Vec3Tuple
  /** Head blocks in priority order (the first ones survive a tight part cap). */
  headBlocks: ColossusBlock[]
  eyes: ColossusEyes
  counts: LabyrinthColossusCounts
}

/** The Labyrinth Colossus tuning read from map-3d.json. */
export const LABYRINTH_COLOSSUS = (
  map3dData as unknown as { wardstones: { labyrinthColossus: LabyrinthColossusConfig } }
).wardstones.labyrinthColossus

const SIDES = [-1, 1] as const
const UP = new THREE.Vector3(0, 1, 0)
const FORWARD = new THREE.Vector3(0, 0, 1)
const HEX_SIDES = 6
/** How far a thin line segment is lengthened so neighbouring segments overlap with no gap. */
const SEGMENT_OVERLAP = 0.5
/** Share of the meander line depth that sits inside the slab face, so the lines never float. */
const LINE_SINK = 0.15
const EYE_ROUGHNESS = 0.95
/** Shade of each face of a faceted block, so the facets catch the light differently. */
const FACE_TONE = { front: 1, back: 0.8, top: 1.12, bottom: 0.7, left: 0.9, right: 0.84 }
/** Facets of a chest slab relief: per-facet tone multipliers. */
const FACET_TONES = [1.08, 0.98, 1.12, 1.02, 0.95, 1.06]
/** Meander start: the spiral runs right, up, left, down, with legs 1, 1, 2, 2, 3, 3 ... pitches long. */
const SPIRAL_DIRECTIONS: Vec2Tuple[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

const deg = THREE.MathUtils.degToRad
const vec = (t: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(t[0], t[1], t[2])

/** The orientation that turns a hex prism (axis +Y, pointy toward local +Z) onto `dir`, then spins it about its own axis. */
function prismFrame(dir: THREE.Vector3, spinDeg: number): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())
  return q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, deg(spinDeg)))
}

/** Radius of the flat top of a hex block, after its chamfer. */
const topRadius = (radius: number): number => radius * (1 - WARDSTONE_COMMON.chamferRatio)

/** How far a relief rises above the flat top of a block (slope over the sloped band, measured across the flats). */
function reliefHeight(radius: number, relDeg: number, inner: number): number {
  return Math.tan(deg(relDeg)) * topRadius(radius) * (1 - inner) * Math.cos(Math.PI / 6)
}

/** The faceted relief that sits on a hex block's flat top (+Y, local) at height `y`: six sloped facets rising to a flat inner hex. */
function makeReliefCap(radius: number, y: number, tone: number, relDeg: number, inner: number): THREE.BufferGeometry {
  const outerR = topRadius(radius)
  const innerR = outerR * inner
  const top = y + reliefHeight(radius, relDeg, inner)
  const ring = (r: number, h: number, k: number): THREE.Vector3 => {
    const a = (k / HEX_SIDES) * Math.PI * 2 + Math.PI / 6
    return new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r)
  }
  const pos: number[] = []
  const col: number[] = []
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, t: number): void => {
    // Keep every facet facing up and out, whichever way round the corners were given.
    const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a))
    const pts = normal.y >= 0 ? [a, b, c] : [a, c, b]
    for (const p of pts) {
      pos.push(p.x, p.y, p.z)
      col.push(t * 0.94, t * 0.98, t * 1.04)
    }
  }
  for (let k = 0; k < HEX_SIDES; k++) {
    const t = tone * FACET_TONES[k % FACET_TONES.length]
    const o0 = ring(outerR, y, k)
    const o1 = ring(outerR, y, k + 1)
    const i0 = ring(innerR, top, k)
    const i1 = ring(innerR, top, k + 1)
    tri(i0, o0, o1, t)
    tri(i0, o1, i1, t)
    tri(new THREE.Vector3(0, top, 0), i1, i0, tone * 1.08)
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geom.computeVertexNormals()
  return geom
}

/** Add one exactly placed, unjittered hex block (axis along `dir`) to a collector; with `relief` its +Y face gets a faceted bevel. */
function addHexBlock(
  col: PrismCollector,
  rnd: () => number,
  radius: number,
  length: number,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  tone: number,
  spinDeg: number,
  relief?: { deg: number; inner: number },
): void {
  const jitter = 1 + (rnd() * 2 - 1) * WARDSTONE_COMMON.toneJitter
  const blockTone = Math.max(0.25, tone * jitter)
  let geom = makeHexPrism(radius, length, WARDSTONE_COMMON.chamferRatio, blockTone)
  if (relief) {
    const cap = makeReliefCap(radius, length / 2, blockTone * 1.06, relief.deg, relief.inner)
    const merged = mergeGeometries([geom, cap], false)
    geom.dispose()
    cap.dispose()
    if (!merged) throw new Error('Failed to merge a Labyrinth Colossus relief face')
    geom = merged
  }
  geom.applyMatrix4(new THREE.Matrix4().compose(pos, prismFrame(dir, spinDeg), new THREE.Vector3(1, 1, 1)))
  col.geos.push(geom)
}

/** One flat face of a faceted block, as a loop of corner points. */
type Facet = THREE.Vector3[]

/** Light hint of a face from its (outward, block-local) normal: a mix of the per-direction tones in FACE_TONE. */
function facetTone(normal: THREE.Vector3): number {
  const ax = Math.abs(normal.x)
  const ay = Math.abs(normal.y)
  const az = Math.abs(normal.z)
  const total = ax + ay + az
  if (total < 1e-9) return 1
  const tx = normal.x >= 0 ? FACE_TONE.right : FACE_TONE.left
  const ty = normal.y >= 0 ? FACE_TONE.top : FACE_TONE.bottom
  const tz = normal.z >= 0 ? FACE_TONE.front : FACE_TONE.back
  return (ax * tx + ay * ty + az * tz) / total
}

/** Scale the x and z of a point by the block's top and bottom taper, by height. */
function taperPoint(p: THREE.Vector3, block: ColossusBlock): THREE.Vector3 {
  const top = block.top ?? [1, 1]
  const bottom = block.bottom ?? [1, 1]
  const t = THREE.MathUtils.clamp(p.y / block.size[1] + 0.5, 0, 1)
  p.x *= THREE.MathUtils.lerp(bottom[0], top[0], t)
  p.z *= THREE.MathUtils.lerp(bottom[1], top[1], t)
  return p
}

/** The flat faces of a plain box (corners tapered, front face optionally narrowed into a ridge). */
function plainFacets(block: ColossusBlock): Facet[] {
  const [w, h, d] = block.size
  const frontX = block.frontX ?? 1
  const corner = (sx: number, sy: number, sz: number): THREE.Vector3 => {
    const p = taperPoint(new THREE.Vector3((sx * w) / 2, (sy * h) / 2, (sz * d) / 2), block)
    if (sz > 0) p.x *= frontX
    return p
  }
  return [
    [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)],
    [corner(-1, -1, -1), corner(1, -1, -1), corner(1, 1, -1), corner(-1, 1, -1)],
    [corner(-1, 1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(-1, 1, 1)],
    [corner(-1, -1, -1), corner(1, -1, -1), corner(1, -1, 1), corner(-1, -1, 1)],
    [corner(-1, -1, -1), corner(-1, 1, -1), corner(-1, 1, 1), corner(-1, -1, 1)],
    [corner(1, -1, -1), corner(1, 1, -1), corner(1, 1, 1), corner(1, -1, 1)],
  ]
}

/** The faces of a box with all 12 edges chamfered: 6 flat faces, 12 bevel strips and 8 corner triangles. */
function bevelFacets(block: ColossusBlock, bevel: number): Facet[] {
  const [hx, hy, hz] = block.size.map((v) => v / 2)
  const b = bevel * Math.min(...block.size)
  const SIGNS = [-1, 1]
  // Each box corner becomes three points, one on each of its three faces.
  const A = (sx: number, sy: number, sz: number): THREE.Vector3 =>
    taperPoint(new THREE.Vector3(sx * hx, sy * (hy - b), sz * (hz - b)), block)
  const B = (sx: number, sy: number, sz: number): THREE.Vector3 =>
    taperPoint(new THREE.Vector3(sx * (hx - b), sy * hy, sz * (hz - b)), block)
  const C = (sx: number, sy: number, sz: number): THREE.Vector3 =>
    taperPoint(new THREE.Vector3(sx * (hx - b), sy * (hy - b), sz * hz), block)
  const faces: Facet[] = []
  for (const s of SIGNS) {
    faces.push([A(s, -1, -1), A(s, 1, -1), A(s, 1, 1), A(s, -1, 1)])
    faces.push([B(-1, s, -1), B(1, s, -1), B(1, s, 1), B(-1, s, 1)])
    faces.push([C(-1, -1, s), C(1, -1, s), C(1, 1, s), C(-1, 1, s)])
  }
  for (const s of SIGNS) {
    for (const t of SIGNS) {
      faces.push([A(s, t, -1), A(s, t, 1), B(s, t, 1), B(s, t, -1)])
      faces.push([A(s, -1, t), A(s, 1, t), C(s, 1, t), C(s, -1, t)])
      faces.push([B(-1, s, t), B(1, s, t), C(1, s, t), C(-1, s, t)])
      for (const u of SIGNS) faces.push([A(s, t, u), B(s, t, u), C(s, t, u)])
    }
  }
  return faces
}

/** The faces of an upright prism whose vertical edges are chamfered (an octagon-like section), with taper. */
function chamferFacets(block: ColossusBlock): Facet[] {
  const [w, h, d] = block.size
  const hx = w / 2
  const hz = d / 2
  const front = block.chamferFront ?? [0, 0]
  const back = block.chamferBack ?? front
  const outline: Vec2Tuple[] = [
    [-(hx - front[0]), hz],
    [hx - front[0], hz],
    [hx, hz - front[1]],
    [hx, -(hz - back[1])],
    [hx - back[0], -hz],
    [-(hx - back[0]), -hz],
    [-hx, -(hz - back[1])],
    [-hx, hz - front[1]],
  ]
  const at = (i: number, sy: number): THREE.Vector3 =>
    taperPoint(new THREE.Vector3(outline[i % outline.length][0], (sy * h) / 2, outline[i % outline.length][1]), block)
  const faces: Facet[] = [outline.map((_, i) => at(i, 1)), outline.map((_, i) => at(i, -1))]
  for (let i = 0; i < outline.length; i++) faces.push([at(i, -1), at(i + 1, -1), at(i + 1, 1), at(i, 1)])
  return faces
}

/**
 * A faceted block with one flat tone per face, counted as one prism: a plain box (optionally tapered, or with a
 * narrowed front ridge), a box with every edge chamfered (a rough boulder), or an upright prism with chamfered
 * vertical edges. `extraTurnDeg` is added to the block's own turn about its centre.
 */
function makeFacetBox(block: ColossusBlock, tone: number, extraTurnDeg: Vec3Tuple = [0, 0, 0]): THREE.BufferGeometry {
  const facets = block.bevel
    ? bevelFacets(block, block.bevel)
    : block.chamferFront || block.chamferBack
      ? chamferFacets(block)
      : plainFacets(block)
  const middle = new THREE.Vector3()
  let count = 0
  for (const f of facets) {
    for (const p of f) {
      middle.add(p)
      count++
    }
  }
  middle.divideScalar(count)

  const rot = block.rotDeg ?? [0, 0, 0]
  const turn = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(deg(rot[0] + extraTurnDeg[0]), deg(rot[1] + extraTurnDeg[1]), deg(rot[2] + extraTurnDeg[2])),
  )
  const pivot = vec(block.center)
  const place = (p: THREE.Vector3): THREE.Vector3 => p.clone().applyQuaternion(turn).add(pivot)

  const pos: number[] = []
  const col: number[] = []
  for (const f of facets) {
    const centroid = f.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(f.length)
    for (let i = 1; i < f.length - 1; i++) {
      const [a, c1, c2] = [f[0], f[i], f[i + 1]]
      let normal = new THREE.Vector3().crossVectors(c1.clone().sub(a), c2.clone().sub(a))
      if (normal.lengthSq() < 1e-14) continue
      normal.normalize()
      // Keep every facet facing away from the middle of the block, whichever way round the corners were given.
      const outward = normal.dot(centroid.clone().sub(middle)) >= 0
      if (!outward) normal = normal.negate()
      const t = tone * facetTone(normal)
      const pts = outward ? [a, c1, c2] : [a, c2, c1]
      for (const p of pts) {
        const q = place(p)
        pos.push(q.x, q.y, q.z)
        col.push(t * 0.94, t * 0.98, t * 1.04)
      }
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geom.computeVertexNormals()
  return geom
}

/** The same block on the other side of the body (x flipped, turns about y and z reversed). */
function mirrorBlock(block: ColossusBlock, side: number): ColossusBlock {
  if (side > 0) return block
  const rot = block.rotDeg
  return {
    ...block,
    center: [-block.center[0], block.center[1], block.center[2]],
    rotDeg: rot ? [rot[0], -rot[1], -rot[2]] : undefined,
  }
}

/** Add one faceted block to a collector, with the same seeded tone jitter as the hex blocks and an optional seeded extra turn. */
function addFacetBlock(col: PrismCollector, rnd: () => number, block: ColossusBlock, stoneTone: number): void {
  const jitter = 1 + (rnd() * 2 - 1) * WARDSTONE_COMMON.toneJitter
  const amount = block.jitterDeg ?? 0
  const turn: Vec3Tuple = amount > 0 ? [(rnd() * 2 - 1) * amount, (rnd() * 2 - 1) * amount, (rnd() * 2 - 1) * amount] : [0, 0, 0]
  col.geos.push(makeFacetBox(block, Math.max(0.25, stoneTone * block.tone * jitter), turn))
}

/** A thin plain hex slab (a gold seam backing); not counted as a prism. */
function seamHex(geos: THREE.BufferGeometry[], radius: number, length: number, pos: THREE.Vector3, dir: THREE.Vector3, spinDeg: number): void {
  const geom = new THREE.CylinderGeometry(radius, radius, length, HEX_SIDES, 1)
  geom.applyMatrix4(new THREE.Matrix4().compose(pos, prismFrame(dir, spinDeg), new THREE.Vector3(1, 1, 1)))
  geos.push(geom)
}

/** A thin box from `a` to `b` lying on a surface with the given normal (a gold line segment). */
function lineSegment(
  geos: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  normal: THREE.Vector3,
  width: number,
  depth: number,
): void {
  const along = b.clone().sub(a)
  const length = along.length()
  if (length < 1e-6) return
  along.divideScalar(length)
  const across = new THREE.Vector3().crossVectors(normal, along).normalize()
  const geom = new THREE.BoxGeometry(length + width * SEGMENT_OVERLAP, width, depth)
  const basis = new THREE.Matrix4().makeBasis(along, across, normal.clone().normalize())
  basis.setPosition(a.clone().add(b).multiplyScalar(0.5))
  geom.applyMatrix4(basis)
  geos.push(geom)
}

/**
 * The corner points of a square spiral that starts at its middle and winds outward for `turns` turns
 * (leg lengths 1, 1, 2, 2, 3, 3 ... times `pitch`), re-centred on its bounding box and optionally mirrored.
 */
function spiralPoints(turns: number, pitch: number, mirror: boolean): Vec2Tuple[] {
  const legs = Math.max(1, Math.round(turns * 4))
  const pts: Vec2Tuple[] = [[0, 0]]
  let x = 0
  let y = 0
  for (let i = 0; i < legs; i++) {
    const [dx, dy] = SPIRAL_DIRECTIONS[i % SPIRAL_DIRECTIONS.length]
    const length = (Math.floor(i / 2) + 1) * pitch
    x += dx * length
    y += dy * length
    pts.push([x, y])
  }
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2
  return pts.map(([px, py]) => [(mirror ? -1 : 1) * (px - cx), py - cy])
}

/**
 * Build the Labyrinth Colossus's 3D body deterministically from `seed`: lowest point on y = 0, facing +Z,
 * torso, head, arms and legs as separate pivots, total prisms at most `maxParts` (stored in
 * `group.userData.prismCount`).
 */
export const buildLabyrinthColossus: CreatureBuilder = (seed, opts) =>
  labyrinthColossusBody(seed, opts.maxParts, LABYRINTH_COLOSSUS)

function labyrinthColossusBody(seed: number, maxParts: number, cfg: LabyrinthColossusConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit
  const lean = deg(cfg.torsoLeanDeg)

  const wanted: Record<string, number> = {
    torso: cfg.counts.torso,
    slab: cfg.counts.slab,
    backing: cfg.counts.backing,
    neck: cfg.counts.neck,
    head: cfg.counts.head,
  }
  for (const side of SIDES) {
    const s = side < 0 ? 'L' : 'R'
    wanted[`pauldron${s}`] = cfg.counts.pauldron
    wanted[`upperArm${s}`] = cfg.counts.upperArm
    wanted[`forearm${s}`] = cfg.counts.forearm
    wanted[`fist${s}`] = cfg.counts.fist
    wanted[`thigh${s}`] = cfg.counts.thigh
    wanted[`shin${s}`] = cfg.counts.shin
    wanted[`foot${s}`] = cfg.counts.foot
  }
  const n = capCounts(wanted, maxParts)

  const group = new THREE.Group()
  group.name = 'labyrinthColossus'
  const root = new THREE.Group()
  root.name = 'labyrinthColossus-root'
  group.add(root)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string): THREE.Mesh | null => {
    if (col.geos.length === 0) return null
    const mesh = col.merge(kit.stone, name)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
    return mesh
  }
  /** Merge plain (non-prism) gold geometry into one seam-material mesh under `parent`. */
  const mergeSeams = (geos: THREE.BufferGeometry[], parent: THREE.Object3D, name: string): THREE.Mesh | null => {
    if (geos.length === 0) return null
    const merged = mergeGeometries(geos, false)
    for (const g of geos) g.dispose()
    if (!merged) throw new Error(`Failed to merge the Labyrinth Colossus seam geometry "${name}"`)
    kit.geometries.push(merged)
    const mesh = new THREE.Mesh(merged, kit.seam)
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  const shell = (
    col: PrismCollector,
    centre: Vec3Tuple,
    radii: Vec3Tuple,
    plateRadius: number,
    plateDepth: number,
    maxPlates: number,
    mirror = 1,
    zMax?: number,
  ): void => {
    addPlatedShell(col, rnd, new THREE.Vector3(mirror * centre[0], centre[1], centre[2]), vec(radii), plateRadius, plateDepth, {
      maxPlates,
      toneScale: cfg.stoneTone,
      zMax,
    })
  }
  const mirrored = (c: Vec3Tuple, side: number): THREE.Vector3 => new THREE.Vector3(side * c[0], c[1], c[2])

  // Legs: thick plated columns (thigh and shin shells over gold cores) ending in a flat blocky foot.
  for (const side of SIDES) {
    const s = side < 0 ? 'L' : 'R'
    const name = `leg${s}`
    const leg = new THREE.Group()
    leg.name = name
    leg.position.set(side * cfg.hipX, cfg.hipHeight, 0)
    root.add(leg)

    const col = kit.collector()
    shell(col, cfg.thighCenter, cfg.thighRadii, cfg.legPlateRadius, cfg.legPlateDepth, n[`thigh${s}`])
    shell(col, cfg.shinCenter, cfg.shinRadii, cfg.legPlateRadius, cfg.legPlateDepth, n[`shin${s}`])
    if (n[`foot${s}`] >= 1) addFacetBlock(col, rnd, cfg.foot, cfg.stoneTone)
    mergeInto(col, leg, `${name}-mesh`)
    addGoldCore(leg, kit, vec(cfg.thighCenter), vec(cfg.thighRadii), `${name}-thigh-core`)
    addGoldCore(leg, kit, vec(cfg.shinCenter), vec(cfg.shinRadii), `${name}-shin-core`)
  }

  // Torso: a plated ellipsoid over a gold core (plates left out where the slabs cover the front),
  // a neck of small stacked blocks, and the chest slabs with their gold meanders.
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.set(0, cfg.hipHeight, 0)
  torso.rotation.x = lean
  root.add(torso)

  const torsoCol = kit.collector()
  shell(torsoCol, cfg.torsoCenter, cfg.torsoRadii, cfg.plateRadius, cfg.plateDepth, n.torso, 1, cfg.torsoFrontCut)
  // A dark stone block behind the chest slabs, in front of the gold core, so the gaps between slabs show stone.
  if (n.backing >= 1) addFacetBlock(torsoCol, rnd, cfg.chest.backing, cfg.stoneTone)
  const backingFront = cfg.chest.backing.center[2] + cfg.chest.backing.size[2] / 2
  const neck = cfg.neck
  const neckPieceY: number[] = []
  if (n.neck >= 1) {
    const span = n.neck * neck.pieceLength + (n.neck - 1) * neck.gap
    for (let i = 0; i < n.neck; i++) {
      const y = neck.center[1] - span / 2 + neck.pieceLength / 2 + i * (neck.pieceLength + neck.gap)
      neckPieceY.push(y)
      addHexBlock(
        torsoCol,
        rnd,
        neck.radius,
        neck.pieceLength,
        new THREE.Vector3(neck.center[0], y, neck.center[2]),
        UP,
        cfg.stoneTone * neck.tone,
        (i % 2 === 0 ? 1 : -1) * neck.twistDeg,
      )
    }
  }
  mergeInto(torsoCol, torso, 'torso-mesh')
  addGoldCore(torso, kit, vec(cfg.torsoCenter), vec(cfg.torsoRadii), 'torso-core')

  if (neckPieceY.length > 0) {
    // A thin gold column just inside the neck blocks, so the gaps between them read as thin gold lines.
    const first = neckPieceY[0] - neck.pieceLength / 2
    const last = neckPieceY[neckPieceY.length - 1] + neck.pieceLength / 2
    const geos: THREE.BufferGeometry[] = []
    seamHex(
      geos,
      Math.max(0.02, neck.radius - neck.coreInset),
      last - first,
      new THREE.Vector3(neck.center[0], (first + last) / 2, neck.center[2]),
      UP,
      0,
    )
    mergeSeams(geos, torso, 'neck-core')
  }

  const chest = cfg.chest
  const slabs = chest.slabs.slice(0, Math.max(0, n.slab))
  if (slabs.length > 0) {
    const slabCol = kit.collector()
    const seamGeos: THREE.BufferGeometry[] = []
    const lineGeos: THREE.BufferGeometry[] = []
    const relief = { deg: chest.reliefDeg, inner: chest.reliefInner }
    for (const slab of slabs) {
      const centre = vec(slab.center)
      addHexBlock(slabCol, rnd, slab.radius, slab.length, centre, FORWARD, cfg.stoneTone * slab.tone, chest.spinDeg, relief)

      // A thin gold hex just behind the slab edge, so a gold line shows all the way round it.
      seamHex(
        seamGeos,
        slab.radius + chest.seamGrow,
        chest.seamLength,
        new THREE.Vector3(centre.x, centre.y, backingFront + chest.seamProud - chest.seamLength / 2),
        FORWARD,
        chest.spinDeg,
      )

      // The meander: a square spiral of thin gold line, just proud of the flat middle of the slab face.
      const plateauZ = centre.z + slab.length / 2 + reliefHeight(slab.radius, chest.reliefDeg, chest.reliefInner)
      const lineZ = plateauZ + chest.lineDepth * (0.5 - LINE_SINK)
      const points = spiralPoints(slab.turns, slab.pitch, slab.mirror).map(
        ([px, py]) => new THREE.Vector3(centre.x + px, centre.y + py, lineZ),
      )
      for (let i = 0; i < points.length - 1; i++) {
        lineSegment(lineGeos, points[i], points[i + 1], FORWARD, chest.lineWidth, chest.lineDepth)
      }
    }
    mergeInto(slabCol, torso, 'chest-slabs')
    mergeSeams(seamGeos, torso, 'chest-seams')
    const meander = mergeSeams(lineGeos, torso, 'meander')
    if (meander) meander.castShadow = false
  }

  // Arms: big blocky shoulder boulders, upper arm blocks, and a forearm pivot of blocks ending in a lighter block fist.
  for (const side of SIDES) {
    const s = side < 0 ? 'L' : 'R'
    const pose = side < 0 ? cfg.armL : cfg.armR
    const name = `arm${s}`
    const arm = new THREE.Group()
    arm.name = name
    arm.position.set(side * cfg.shoulderX, cfg.shoulderY, 0)
    arm.rotation.set(-deg(pose.swingDeg), 0, side * deg(cfg.armOutDeg))
    torso.add(arm)

    const upperCol = kit.collector()
    cfg.pauldronBlocks.slice(0, Math.max(0, n[`pauldron${s}`])).forEach((b) => addFacetBlock(upperCol, rnd, mirrorBlock(b, side), cfg.stoneTone))
    cfg.upperArmBlocks.slice(0, Math.max(0, n[`upperArm${s}`])).forEach((b) => addFacetBlock(upperCol, rnd, mirrorBlock(b, side), cfg.stoneTone))
    mergeInto(upperCol, arm, `${name}-mesh`)
    addGoldCore(arm, kit, mirrored(cfg.pauldronCore.center, side), vec(cfg.pauldronCore.radii), `${name}-pauldron-core`)
    addGoldCore(arm, kit, vec(cfg.upperArmCore.center), vec(cfg.upperArmCore.radii), `${name}-upperArm-core`)

    const forearm = new THREE.Group()
    forearm.name = `${name}-forearm`
    forearm.position.set(0, -cfg.upperArmLength, 0)
    forearm.rotation.x = -deg(pose.elbowDeg)
    arm.add(forearm)

    const lowerCol = kit.collector()
    cfg.forearmBlocks.slice(0, Math.max(0, n[`forearm${s}`])).forEach((b) => addFacetBlock(lowerCol, rnd, mirrorBlock(b, side), cfg.stoneTone))
    if (n[`fist${s}`] >= 1) addFacetBlock(lowerCol, rnd, mirrorBlock(cfg.fist, side), cfg.stoneTone)
    mergeInto(lowerCol, forearm, `${name}-forearm-mesh`)
    addGoldCore(forearm, kit, vec(cfg.forearmCore.center), vec(cfg.forearmCore.radii), `${name}-forearm-core`)
  }

  // Head: a tall block head of a few big facets (a flat-topped skull, brow ridge slab, nose ridge, square jaw) with
  // two dark eye recesses; the face facets are lighter so the face reads from the front.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.copy(vec(cfg.headPos))
  head.rotation.x = -lean + deg(cfg.headPitchDeg)
  head.scale.set(cfg.headScale[0], cfg.headScale[1], cfg.headScale[2])
  torso.add(head)

  const headCol = kit.collector()
  const blocks = cfg.headBlocks.slice(0, Math.max(0, n.head))
  for (const block of blocks) addFacetBlock(headCol, rnd, block, cfg.stoneTone)
  mergeInto(headCol, head, 'head-mesh')

  if (blocks.length >= 2) {
    // Near-black, non-emissive faces just in front of the skull, under the brow ridge.
    const eyes = cfg.eyes
    const eyeMaterial = new THREE.MeshStandardMaterial({ color: linearColor(eyes.color), roughness: EYE_ROUGHNESS, metalness: 0 })
    kit.materials.push(eyeMaterial)
    const eyeGeos: THREE.BufferGeometry[] = []
    for (const side of SIDES) {
      const box = new THREE.BoxGeometry(eyes.width, eyes.height, eyes.depth)
      box.translate(side * eyes.x, eyes.y, eyes.z)
      eyeGeos.push(box)
    }
    const eyeGeometry = mergeGeometries(eyeGeos, false)
    for (const g of eyeGeos) g.dispose()
    if (!eyeGeometry) throw new Error('Failed to merge the Labyrinth Colossus eye recesses')
    kit.geometries.push(eyeGeometry)
    const eyeMesh = new THREE.Mesh(eyeGeometry, eyeMaterial)
    eyeMesh.name = 'eyes'
    head.add(eyeMesh)
  }

  // Lift the whole body so its lowest point (the feet) is exactly the ground.
  group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(group)
  root.position.y -= box.min.y

  group.userData.prismCount = prismTotal
  return makeWardstoneBody({ kit, group, height: cfg.height, torso, head })
}
