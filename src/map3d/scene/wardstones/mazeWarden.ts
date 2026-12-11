// The Maze Warden: a code-built 3D body in the shape of its portrait, a broad upright stone
// guardian of big smooth pale hex blocks with thin gold seams, a small faceted hex head with no
// eyes, a wide hex chest slab carrying a glowing gold labyrinth emblem, and a huge hex tower
// shield hanging from its left forearm. Built from the shared Wardstone helpers; every
// proportion and count comes from map-3d.json (wardstones.mazeWarden). It is a Large creature.
//
// Left and right follow the other Wardstone bodies: armL and legL sit on the -X side, which is
// the viewer's left from the +Z play camera (as in the portrait), so the shield is on -X.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { makeHexPrism, type PrismCollector } from '../hexKit'
import { addGoldCore, addPlatedShell, capCounts, createWardstoneKit, makeWardstoneBody, WARDSTONE_COMMON } from './common'

type Vec3Tuple = [number, number, number]
type Vec2Tuple = [number, number]

/** Wanted part totals for the Maze Warden (per side for limbs), scaled down to the quality tier's part cap. */
export interface MazeWardenCounts {
  torso: number
  /** The chest slab (1). */
  slab: number
  /** The neck block (1). */
  neck: number
  /** Head blocks (up to the number listed in headBlocks). */
  head: number
  /** The shield's face slab (1). */
  shieldFace: number
  /** The six rim bars; with fewer than six the rim is left out instead of leaving gaps. */
  shieldRim: number
  pauldron: number
  upperArm: number
  forearm: number
  /** Hand blocks per side (1). */
  hand: number
  thigh: number
  shin: number
  /** Foot blocks per side (1). */
  foot: number
}

/** The chest slab and the gold seam hex set behind it. */
export interface MazeWardenChest {
  center: Vec3Tuple
  radius: number
  length: number
  spinDeg: number
  tone: number
  /** Slope of the faceted bevel round the slab face, in degrees. */
  reliefDeg: number
  /** Size of the flat middle (where the emblem sits) as a share of the slab face; 0 makes a pointed hex pyramid. */
  reliefInner: number
  seamGrow: number
  seamLength: number
  seamBack: number
}

/** The labyrinth emblem: thin gold line segments on the chest slab face. */
export interface MazeWardenEmblem {
  offset: Vec2Tuple
  lineWidth: number
  lineDepth: number
  segmentDeg: number
  rings: { radius: number; arcs: Vec2Tuple[] }[]
  bars: Vec3Tuple[]
}

/** One arm's pose. */
export interface MazeWardenArmPose {
  swingDeg: number
  elbowDeg: number
}

/** Maze Warden tuning (map-3d.json wardstones.mazeWarden), in body-local units. */
export interface MazeWardenConfig {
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
  footCenter: Vec3Tuple
  footRadius: number
  footLength: number
  torsoLeanDeg: number
  torsoCenter: Vec3Tuple
  torsoRadii: Vec3Tuple
  plateRadius: number
  plateDepth: number
  neckCenter: Vec3Tuple
  neckRadius: number
  neckLength: number
  chest: MazeWardenChest
  emblem: MazeWardenEmblem
  shoulderX: number
  shoulderY: number
  armOutDeg: number
  armL: MazeWardenArmPose
  armR: MazeWardenArmPose
  pauldronCenter: Vec3Tuple
  pauldronRadii: Vec3Tuple
  pauldronPlateRadius: number
  pauldronPlateDepth: number
  upperArmLength: number
  upperArmCenter: Vec3Tuple
  upperArmRadii: Vec3Tuple
  forearmCenter: Vec3Tuple
  forearmRadii: Vec3Tuple
  armPlateRadius: number
  armPlateDepth: number
  handCenter: Vec3Tuple
  handRadius: number
  handLength: number
  headPos: Vec3Tuple
  headPitchDeg: number
  headStretch: Vec3Tuple
  /** Each block: [x, y, z, dirX, dirY, dirZ, radius, length, tone]. */
  headBlocks: number[][]
  faceReliefDeg: number
  faceSeamGrow: number
  faceSeamLength: number
  faceSeamBack: number
  shieldAcrossFlats: number
  shieldThickness: number
  shieldCenter: Vec3Tuple
  shieldYawDeg: number
  shieldTone: number
  shieldReliefDeg: number
  rimRadius: number
  rimInset: number
  rimTone: number
  outlineInset: number
  outlineWidth: number
  outlineDepth: number
  counts: MazeWardenCounts
}

/** The Maze Warden tuning read from map-3d.json. */
export const MAZE_WARDEN = (map3dData as unknown as { wardstones: { mazeWarden: MazeWardenConfig } }).wardstones
  .mazeWarden

const SIDES = [-1, 1] as const
const UP = new THREE.Vector3(0, 1, 0)
const FORWARD = new THREE.Vector3(0, 0, 1)
const NO_STRETCH: Vec3Tuple = [1, 1, 1]
const HEX_SIDES = 6
/** How far a thin line segment is lengthened so neighbouring segments overlap with no gap. */
const SEGMENT_OVERLAP = 0.5
/** Share of the emblem line depth that sits inside the slab face, so the lines never float. */
const LINE_SINK = 0.15

const deg = THREE.MathUtils.degToRad
const vec = (t: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(t[0], t[1], t[2])

/** The orientation that turns a hex prism (axis +Y, pointy toward local +Z) onto `dir`, then spins it about its own axis. */
function prismFrame(dir: THREE.Vector3, spinDeg: number): THREE.Quaternion {
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize())
  return q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, deg(spinDeg)))
}

/** A gentle faceted relief for a big flat face: how steep it is and how much of the face stays flat in the middle. */
interface Relief {
  deg: number
  inner: number
}

/** Radius of the flat top of a hex block, after its chamfer. */
const topRadius = (radius: number): number => radius * (1 - WARDSTONE_COMMON.chamferRatio)

/** How far a relief rises above the flat top of a block (slope over the sloped band, measured across the flats). */
function reliefHeight(radius: number, relief: Relief): number {
  return Math.tan(deg(relief.deg)) * topRadius(radius) * (1 - relief.inner) * Math.cos(Math.PI / 6)
}

/** Per-facet tone multipliers so neighbouring facets catch the light differently. */
const FACET_TONES = [1.08, 0.98, 1.12, 1.02, 0.95, 1.06]

/**
 * The faceted relief that sits on a hex block's flat top (+Y, local) at height `y`: six sloped facets rising from the
 * top edge to a flat inner hex (or to a point when `relief.inner` is 0). Same vertex colour tint as `makeHexPrism`.
 */
function makeReliefCap(radius: number, y: number, tone: number, relief: Relief): THREE.BufferGeometry {
  const outerR = topRadius(radius)
  const innerR = outerR * relief.inner
  const top = y + reliefHeight(radius, relief)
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
    if (innerR < 1e-4) {
      tri(new THREE.Vector3(0, top, 0), o1, o0, t)
    } else {
      const i0 = ring(innerR, top, k)
      const i1 = ring(innerR, top, k + 1)
      tri(i0, o0, o1, t)
      tri(i0, o1, i1, t)
      tri(new THREE.Vector3(0, top, 0), i1, i0, tone * 1.08)
    }
  }
  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geom.computeVertexNormals()
  return geom
}

/**
 * Add one exactly placed, unjittered big hex block (axis along `dir`) to a collector; it counts as one prism.
 * With `relief` its flat front face (the +Y end) gets a shallow faceted bevel instead of one flat cap.
 */
function addBlock(
  col: PrismCollector,
  rnd: () => number,
  radius: number,
  length: number,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  tone: number,
  spinDeg = 0,
  stretch: Vec3Tuple = NO_STRETCH,
  relief?: Relief,
): void {
  const jitter = 1 + (rnd() * 2 - 1) * WARDSTONE_COMMON.toneJitter
  const blockTone = Math.max(0.25, tone * jitter)
  let geom = makeHexPrism(radius, length, WARDSTONE_COMMON.chamferRatio, blockTone)
  if (relief) {
    const cap = makeReliefCap(radius, length / 2, blockTone * 1.06, relief)
    const merged = mergeGeometries([geom, cap], false)
    geom.dispose()
    cap.dispose()
    if (!merged) throw new Error('Failed to merge a Maze Warden relief face')
    geom = merged
  }
  geom.applyMatrix4(new THREE.Matrix4().compose(pos, prismFrame(dir, spinDeg), vec(stretch)))
  col.geos.push(geom)
}

/** A thin plain hex slab (a gold seam backing), oriented like `addBlock`; not counted as a prism. */
function seamHex(
  geos: THREE.BufferGeometry[],
  radius: number,
  length: number,
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  spinDeg = 0,
  stretch: Vec3Tuple = NO_STRETCH,
): void {
  const geom = new THREE.CylinderGeometry(radius, radius, length, HEX_SIDES, 1)
  geom.applyMatrix4(new THREE.Matrix4().compose(pos, prismFrame(dir, spinDeg), vec(stretch)))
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
 * Build the Maze Warden's 3D body deterministically from `seed`: lowest point on y = 0, facing +Z,
 * torso, head, arms (the shield on the left forearm) and legs as separate pivots, total hex prisms
 * at most `maxParts` (stored in `group.userData.prismCount`).
 */
export const buildMazeWarden: CreatureBuilder = (seed, opts) => mazeWardenBody(seed, opts.maxParts, MAZE_WARDEN)

function mazeWardenBody(seed: number, maxParts: number, cfg: MazeWardenConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit
  const lean = deg(cfg.torsoLeanDeg)
  const stretch = cfg.headStretch

  const wanted: Record<string, number> = {
    torso: cfg.counts.torso,
    slab: cfg.counts.slab,
    neck: cfg.counts.neck,
    head: cfg.counts.head,
    shieldFace: cfg.counts.shieldFace,
    shieldRim: cfg.counts.shieldRim,
  }
  for (const side of SIDES) {
    const s = side < 0 ? 'L' : 'R'
    wanted[`pauldron${s}`] = cfg.counts.pauldron
    wanted[`upperArm${s}`] = cfg.counts.upperArm
    wanted[`forearm${s}`] = cfg.counts.forearm
    wanted[`hand${s}`] = cfg.counts.hand
    wanted[`thigh${s}`] = cfg.counts.thigh
    wanted[`shin${s}`] = cfg.counts.shin
    wanted[`foot${s}`] = cfg.counts.foot
  }
  const n = capCounts(wanted, maxParts)

  const group = new THREE.Group()
  group.name = 'mazeWarden'
  const root = new THREE.Group()
  root.name = 'mazeWarden-root'
  group.add(root)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string): void => {
    const mesh = col.merge(kit.stone, name)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
  }
  /** Merge plain (non-prism) gold geometry into one seam-material mesh under `parent`. */
  const mergeSeams = (geos: THREE.BufferGeometry[], parent: THREE.Object3D, name: string): THREE.Mesh | null => {
    if (geos.length === 0) return null
    const merged = mergeGeometries(geos, false)
    for (const g of geos) g.dispose()
    if (!merged) throw new Error(`Failed to merge the Maze Warden seam geometry "${name}"`)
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
  ): void => {
    addPlatedShell(col, rnd, new THREE.Vector3(mirror * centre[0], centre[1], centre[2]), vec(radii), plateRadius, plateDepth, {
      maxPlates,
      toneScale: cfg.stoneTone,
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
    if (n[`foot${s}`] >= 1) {
      addBlock(col, rnd, cfg.footRadius, cfg.footLength, vec(cfg.footCenter), UP, cfg.stoneTone * 1.05)
    }
    mergeInto(col, leg, `${name}-mesh`)
    addGoldCore(leg, kit, vec(cfg.thighCenter), vec(cfg.thighRadii), `${name}-thigh-core`)
    addGoldCore(leg, kit, vec(cfg.shinCenter), vec(cfg.shinRadii), `${name}-shin-core`)
  }

  // Torso: a plated ellipsoid over a gold core, a short neck, and one big flat hex chest slab on the front.
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.set(0, cfg.hipHeight, 0)
  torso.rotation.x = lean
  root.add(torso)

  const chest = cfg.chest
  const chestCentre = vec(chest.center)
  const slabFrontZ = chestCentre.z + chest.length / 2
  const torsoCol = kit.collector()
  shell(torsoCol, cfg.torsoCenter, cfg.torsoRadii, cfg.plateRadius, cfg.plateDepth, n.torso)
  if (n.neck >= 1) {
    addBlock(torsoCol, rnd, cfg.neckRadius, cfg.neckLength, vec(cfg.neckCenter), UP, cfg.stoneTone)
  }
  if (n.slab >= 1) {
    addBlock(torsoCol, rnd, chest.radius, chest.length, chestCentre, FORWARD, cfg.stoneTone * chest.tone, chest.spinDeg, NO_STRETCH, {
      deg: chest.reliefDeg,
      inner: chest.reliefInner,
    })
  }
  mergeInto(torsoCol, torso, 'torso-mesh')
  addGoldCore(torso, kit, vec(cfg.torsoCenter), vec(cfg.torsoRadii), 'torso-core')

  if (n.slab >= 1) {
    // A thin gold hex just behind the slab edge, so a gold line shows all the way round it.
    const seamGeos: THREE.BufferGeometry[] = []
    const seamPos = chestCentre.clone().addScaledVector(FORWARD, -chest.seamBack)
    seamHex(seamGeos, chest.radius + chest.seamGrow, chest.seamLength, seamPos, FORWARD, chest.spinDeg)
    mergeSeams(seamGeos, torso, 'torso-seams')

    // The labyrinth emblem: broken concentric rings and radial bars of thin gold line, just proud of the slab face.
    const em = cfg.emblem
    const plateauZ = slabFrontZ + reliefHeight(chest.radius, { deg: chest.reliefDeg, inner: chest.reliefInner })
    const lineZ = plateauZ + em.lineDepth * (0.5 - LINE_SINK)
    const centre = new THREE.Vector3(chestCentre.x + em.offset[0], chestCentre.y + em.offset[1], lineZ)
    const at = (radius: number, angleDeg: number): THREE.Vector3 =>
      new THREE.Vector3(
        centre.x + Math.cos(deg(angleDeg)) * radius,
        centre.y + Math.sin(deg(angleDeg)) * radius,
        lineZ,
      )
    const lineGeos: THREE.BufferGeometry[] = []
    for (const ring of em.rings) {
      for (const [from, to] of ring.arcs) {
        const steps = Math.max(1, Math.ceil(Math.abs(to - from) / em.segmentDeg))
        for (let i = 0; i < steps; i++) {
          const a0 = from + ((to - from) * i) / steps
          const a1 = from + ((to - from) * (i + 1)) / steps
          lineSegment(lineGeos, at(ring.radius, a0), at(ring.radius, a1), FORWARD, em.lineWidth, em.lineDepth)
        }
      }
    }
    for (const [angle, r0, r1] of em.bars) {
      lineSegment(lineGeos, at(r0, angle), at(r1, angle), FORWARD, em.lineWidth, em.lineDepth)
    }
    const emblem = mergeSeams(lineGeos, torso, 'emblem')
    if (emblem) emblem.castShadow = false
  }

  // Arms: pauldron, upper arm and a forearm pivot ending in a blocky hand. The left arm carries the shield.
  const arms = {} as Record<'L' | 'R', { arm: THREE.Group; forearm: THREE.Group }>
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
    shell(upperCol, cfg.pauldronCenter, cfg.pauldronRadii, cfg.pauldronPlateRadius, cfg.pauldronPlateDepth, n[`pauldron${s}`], side)
    shell(upperCol, cfg.upperArmCenter, cfg.upperArmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`upperArm${s}`])
    mergeInto(upperCol, arm, `${name}-mesh`)
    addGoldCore(arm, kit, mirrored(cfg.pauldronCenter, side), vec(cfg.pauldronRadii), `${name}-pauldron-core`)
    addGoldCore(arm, kit, vec(cfg.upperArmCenter), vec(cfg.upperArmRadii), `${name}-upperArm-core`)

    const forearm = new THREE.Group()
    forearm.name = `${name}-forearm`
    forearm.position.set(0, -cfg.upperArmLength, 0)
    forearm.rotation.x = -deg(pose.elbowDeg)
    arm.add(forearm)

    const lowerCol = kit.collector()
    shell(lowerCol, cfg.forearmCenter, cfg.forearmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`forearm${s}`])
    if (n[`hand${s}`] >= 1) {
      addBlock(lowerCol, rnd, cfg.handRadius, cfg.handLength, vec(cfg.handCenter), UP, cfg.stoneTone * 1.05)
    }
    mergeInto(lowerCol, forearm, `${name}-forearm-mesh`)
    addGoldCore(forearm, kit, vec(cfg.forearmCenter), vec(cfg.forearmRadii), `${name}-forearm-core`)
    arms[s] = { arm, forearm }
  }

  // Shield: a thick hex slab with a raised rim of six hex bars and a thin gold outline inside the rim,
  // hanging from the left forearm (child of it) but placed in torso space so it covers the left front quarter.
  const shield = new THREE.Group()
  shield.name = 'shield'
  {
    const apothem = cfg.shieldAcrossFlats / 2
    const radius = apothem / Math.cos(Math.PI / 6)
    const half = cfg.shieldThickness / 2
    const shieldCol = kit.collector()
    if (n.shieldFace >= 1) {
      addBlock(shieldCol, rnd, radius, cfg.shieldThickness, new THREE.Vector3(), FORWARD, cfg.stoneTone * cfg.shieldTone, 0, NO_STRETCH, {
        deg: cfg.shieldReliefDeg,
        inner: 0,
      })
    }
    const rimOn = n.shieldFace >= 1 && n.shieldRim >= HEX_SIDES
    // Hex corners point up and down (a tower shield); edge k runs between corners at 90 + 60k and 150 + 60k degrees.
    const edge = (k: number, apo: number): { mid: THREE.Vector3; tangent: THREE.Vector3; a: THREE.Vector3; b: THREE.Vector3 } => {
      const circ = apo / Math.cos(Math.PI / 6)
      const a0 = deg(90 + 60 * k)
      const a1 = deg(150 + 60 * k)
      const a = new THREE.Vector3(Math.cos(a0) * circ, Math.sin(a0) * circ, 0)
      const b = new THREE.Vector3(Math.cos(a1) * circ, Math.sin(a1) * circ, 0)
      return { mid: a.clone().add(b).multiplyScalar(0.5), tangent: b.clone().sub(a).normalize(), a, b }
    }
    if (rimOn) {
      const rimApothem = apothem - cfg.rimInset
      for (let k = 0; k < HEX_SIDES; k++) {
        const e = edge(k, rimApothem)
        const length = e.a.distanceTo(e.b)
        const pos = e.mid.clone()
        pos.z = half
        addBlock(shieldCol, rnd, cfg.rimRadius, length, pos, e.tangent, cfg.stoneTone * cfg.rimTone)
      }
    }
    mergeInto(shieldCol, shield, 'shield-mesh')

    if (rimOn) {
      const outlineGeos: THREE.BufferGeometry[] = []
      const outlineApothem = apothem - cfg.outlineInset
      const z = half + cfg.outlineDepth * (0.5 - LINE_SINK)
      for (let k = 0; k < HEX_SIDES; k++) {
        const e = edge(k, outlineApothem)
        e.a.z = z
        e.b.z = z
        lineSegment(outlineGeos, e.a, e.b, FORWARD, cfg.outlineWidth, cfg.outlineDepth)
      }
      mergeSeams(outlineGeos, shield, 'shield-seams')
    }

    // Place the shield by where it should sit in torso space, then express that relative to the forearm.
    const { arm, forearm } = arms.L
    arm.updateMatrix()
    forearm.updateMatrix()
    const forearmInTorso = new THREE.Matrix4().multiplyMatrices(arm.matrix, forearm.matrix)
    const wanted = new THREE.Matrix4().compose(
      vec(cfg.shieldCenter),
      new THREE.Quaternion().setFromAxisAngle(UP, deg(cfg.shieldYawDeg)),
      new THREE.Vector3(1, 1, 1),
    )
    forearmInTorso.invert().multiply(wanted).decompose(shield.position, shield.quaternion, shield.scale)
    forearm.add(shield)
  }

  // Head: a few big faceted hex blocks (a skull, a flat face plate with a thin gold seam behind it, a crown), no eyes.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.copy(vec(cfg.headPos))
  head.rotation.x = -lean + deg(cfg.headPitchDeg)
  torso.add(head)

  const headCol = kit.collector()
  const blocks = cfg.headBlocks.slice(0, Math.max(0, n.head))
  blocks.forEach(([x, y, z, dx, dy, dz, radius, length, tone], i) => {
    const relief = i === 1 ? { deg: cfg.faceReliefDeg, inner: 0 } : undefined
    addBlock(headCol, rnd, radius, length, new THREE.Vector3(x, y, z), new THREE.Vector3(dx, dy, dz), cfg.stoneTone * tone, 0, stretch, relief)
  })
  if (blocks.length > 0) mergeInto(headCol, head, 'head-mesh')
  if (blocks.length > 1) {
    const [x, y, z, dx, dy, dz, radius] = cfg.headBlocks[1]
    const dir = new THREE.Vector3(dx, dy, dz).normalize()
    const pos = new THREE.Vector3(x, y, z).addScaledVector(dir, -cfg.faceSeamBack)
    const seamGeos: THREE.BufferGeometry[] = []
    seamHex(seamGeos, radius + cfg.faceSeamGrow, cfg.faceSeamLength, pos, dir, 0, stretch)
    mergeSeams(seamGeos, head, 'head-seams')
  }

  // Lift the whole body so its lowest point (the feet) is exactly the ground.
  group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(group)
  root.position.y -= box.min.y

  group.userData.prismCount = prismTotal
  return makeWardstoneBody({ kit, group, height: cfg.height, torso, head })
}
