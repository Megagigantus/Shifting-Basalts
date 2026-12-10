// The Column Sentinel: a code-built 3D body in the shape of its portrait, a crouched gargoyle of
// dark hex-plated stone over a gold seam core, with a faceted mask head low between hunched
// shoulders, long arms down to blocky clawed hands, bent legs, and two folded wings made of
// rows of long thin hex columns. Built from the shared Wardstone helpers; every proportion and
// count comes from map-3d.json (wardstones.columnSentinel).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { linearColor, type PrismCollector } from '../hexKit'
import { addGoldCore, addPlatedShell, capCounts, createWardstoneKit, makeWardstoneBody } from './common'

type Vec3Tuple = [number, number, number]

/** Wanted part totals for the Column Sentinel (per side for limbs), scaled down to the quality tier's part cap. */
export interface ColumnSentinelCounts {
  torso: number
  hump: number
  head: number
  /** Brow bars and the muzzle block (up to 3 prisms). */
  headFeatures: number
  pauldron: number
  upperArm: number
  forearm: number
  /** Hand prisms per side: the block first, then claws. */
  hand: number
  thigh: number
  shin: number
  /** Foot prisms per side: the block first, then toes. */
  foot: number
}

/** One folded wing's tuning (mirrored for the other side). */
export interface ColumnSentinelWing {
  rootX: number
  rootY: number
  rootZ: number
  backTiltDeg: number
  /** Feather angle from vertical for the innermost and outermost feather. */
  innerDeg: number
  outerDeg: number
  /** Length of the outermost feather in the first row; `innerLength` is the innermost's. */
  length: number
  innerLength: number
  lengthCurve: number
  rowCounts: number[]
  rowShorten: number
  rowStep: number
  featherRadius: number
  baseSpread: number
  seamWidth: number
  seamDepth: number
}

/** Column Sentinel tuning (map-3d.json wardstones.columnSentinel), in body-local units. */
export interface ColumnSentinelConfig {
  height: number
  hipHeight: number
  hipX: number
  thighOutDeg: number
  thighLength: number
  thighCenter: Vec3Tuple
  thighRadii: Vec3Tuple
  thighPlateRadius: number
  shinInDeg: number
  shinLength: number
  shinCenter: Vec3Tuple
  shinRadii: Vec3Tuple
  legPlateRadius: number
  legPlateDepth: number
  footBlockRadius: number
  footBlockLength: number
  footBlockZ: number
  toeRadius: number
  toeLength: number
  toeSpacing: number
  torsoLeanDeg: number
  torsoCenter: Vec3Tuple
  torsoRadii: Vec3Tuple
  plateRadius: number
  plateDepth: number
  humpCenter: Vec3Tuple
  humpRadii: Vec3Tuple
  humpPlateRadius: number
  shoulderX: number
  shoulderY: number
  shoulderZ: number
  armInDeg: number
  pauldronCenter: Vec3Tuple
  pauldronRadii: Vec3Tuple
  pauldronPlateRadius: number
  pauldronPlateDepth: number
  upperArmCenter: Vec3Tuple
  upperArmRadii: Vec3Tuple
  forearmCenter: Vec3Tuple
  forearmRadii: Vec3Tuple
  armPlateRadius: number
  armPlateDepth: number
  handCenter: Vec3Tuple
  handBlockRadius: number
  handBlockLength: number
  clawRadius: number
  clawLength: number
  clawSpacing: number
  headPos: Vec3Tuple
  headPitchDeg: number
  headRadii: Vec3Tuple
  headPlateRadius: number
  headPlateDepth: number
  headTone: number
  browRadius: number
  browLength: number
  browY: number
  browZ: number
  muzzleRadius: number
  muzzleLength: number
  muzzleY: number
  muzzleZ: number
  eyeX: number
  eyeY: number
  eyeWidth: number
  eyeHeight: number
  eyeDepth: number
  eyeSlantDeg: number
  eyeColor: Vec3Tuple
  wing: ColumnSentinelWing
  counts: ColumnSentinelCounts
}

/** The Column Sentinel tuning read from map-3d.json. */
export const COLUMN_SENTINEL = (map3dData as unknown as { wardstones: { columnSentinel: ColumnSentinelConfig } })
  .wardstones.columnSentinel

const SIDES = [-1, 1] as const
const FORWARD = new THREE.Vector3(0, 0, 1)
const EYE_ROUGHNESS = 0.95
/** Feather tone scale: slightly darker than the body so the wings read as a separate layer. */
const FEATHER_TONE = 0.92

const vec = (t: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(t[0], t[1], t[2])

/**
 * Build the Column Sentinel's 3D body deterministically from `seed`: lowest point on y = 0, facing +Z,
 * torso, head, arms, legs and wings as separate pivots, total hex prisms at most `maxParts`
 * (stored in `group.userData.prismCount`).
 */
export const buildColumnSentinel: CreatureBuilder = (seed, opts) => columnSentinelBody(seed, opts.maxParts, COLUMN_SENTINEL)

function columnSentinelBody(seed: number, maxParts: number, cfg: ColumnSentinelConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit
  const deg = THREE.MathUtils.degToRad
  const lean = deg(cfg.torsoLeanDeg)

  const wanted: Record<string, number> = {
    torso: cfg.counts.torso,
    hump: cfg.counts.hump,
    head: cfg.counts.head,
    headFeatures: cfg.counts.headFeatures,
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
    cfg.wing.rowCounts.forEach((count, r) => {
      wanted[`wing${s}${r}`] = count
    })
  }
  const n = capCounts(wanted, maxParts)

  const group = new THREE.Group()
  group.name = 'columnSentinel'
  const root = new THREE.Group()
  root.name = 'columnSentinel-root'
  group.add(root)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string): void => {
    const mesh = col.merge(kit.stone, name)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
  }

  /** A block plus up to `count - 1` claws or toes fanned across the front of it (parent-local, +Z forward). */
  const addPaw = (
    col: PrismCollector,
    count: number,
    centre: THREE.Vector3,
    blockRadius: number,
    blockLength: number,
    clawRadius: number,
    clawLength: number,
    spacing: number,
  ): void => {
    if (count < 1) return
    col.add(blockRadius, blockLength, centre, FORWARD, 1, 0.3, 0.3)
    const claws = count - 1
    for (let i = 0; i < claws; i++) {
      const x = (i - (claws - 1) / 2) * spacing
      const pos = new THREE.Vector3(centre.x + x, centre.y - blockRadius * 0.2, centre.z + blockLength * 0.5 + clawLength * 0.4)
      col.add(clawRadius, clawLength, pos, new THREE.Vector3(0, -0.12, 1), 1, 0.3, 0.3)
    }
  }

  // Legs: thigh out and a little up from the hip, shin down and inward from the knee to an upright blocky foot.
  const buildLeg = (side: -1 | 1): void => {
    const s = side < 0 ? 'L' : 'R'
    const name = `leg${s}`
    const leg = new THREE.Group()
    leg.name = name
    leg.position.set(side * cfg.hipX, cfg.hipHeight, 0)
    root.add(leg)

    const thighRot = deg(cfg.thighOutDeg)
    const shinWorldRot = -deg(cfg.shinInDeg)

    const thigh = new THREE.Group()
    thigh.name = `${name}-thigh`
    thigh.rotation.z = side * thighRot
    leg.add(thigh)
    const thighCol = kit.collector()
    addPlatedShell(thighCol, rnd, vec(cfg.thighCenter), vec(cfg.thighRadii), cfg.thighPlateRadius, cfg.legPlateDepth, {
      maxPlates: n[`thigh${s}`],
    })
    addGoldCore(thigh, kit, vec(cfg.thighCenter), vec(cfg.thighRadii), `${name}-thigh-core`)
    mergeInto(thighCol, thigh, `${name}-thigh-mesh`)

    const shin = new THREE.Group()
    shin.name = `${name}-shin`
    shin.position.set(0, -cfg.thighLength, 0)
    shin.rotation.z = side * (shinWorldRot - thighRot)
    thigh.add(shin)
    const shinCol = kit.collector()
    addPlatedShell(shinCol, rnd, vec(cfg.shinCenter), vec(cfg.shinRadii), cfg.legPlateRadius, cfg.legPlateDepth, {
      maxPlates: n[`shin${s}`],
    })
    addGoldCore(shin, kit, vec(cfg.shinCenter), vec(cfg.shinRadii), `${name}-shin-core`)
    mergeInto(shinCol, shin, `${name}-shin-mesh`)

    // Foot: upright in the leg pivot's frame, at the end of the shin.
    const knee = new THREE.Vector3(
      side * Math.sin(thighRot) * cfg.thighLength,
      -Math.cos(thighRot) * cfg.thighLength,
      0,
    )
    const foot = knee.add(
      new THREE.Vector3(side * Math.sin(shinWorldRot) * cfg.shinLength, -Math.cos(shinWorldRot) * cfg.shinLength, 0),
    )
    foot.z += cfg.footBlockZ
    const footCol = kit.collector()
    addPaw(footCol, n[`foot${s}`], foot, cfg.footBlockRadius, cfg.footBlockLength, cfg.toeRadius, cfg.toeLength, cfg.toeSpacing)
    mergeInto(footCol, leg, `${name}-foot-mesh`)
  }
  buildLeg(-1)
  buildLeg(1)

  // Torso: a hunched plated ellipsoid over a gold core, leaning forward from the hips, with a plated hump over the shoulders.
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.set(0, cfg.hipHeight, 0)
  torso.rotation.x = lean
  root.add(torso)

  const torsoCol = kit.collector()
  addPlatedShell(torsoCol, rnd, vec(cfg.torsoCenter), vec(cfg.torsoRadii), cfg.plateRadius, cfg.plateDepth, {
    maxPlates: n.torso,
  })
  addPlatedShell(torsoCol, rnd, vec(cfg.humpCenter), vec(cfg.humpRadii), cfg.humpPlateRadius, cfg.plateDepth, {
    maxPlates: n.hump,
  })
  mergeInto(torsoCol, torso, 'torso-mesh')
  addGoldCore(torso, kit, vec(cfg.torsoCenter), vec(cfg.torsoRadii), 'torso-core')
  addGoldCore(torso, kit, vec(cfg.humpCenter), vec(cfg.humpRadii), 'hump-core')

  // Arms: counter-leaned so they hang straight down in the world: pauldron, upper arm, forearm, blocky clawed hand.
  const buildArm = (side: -1 | 1): void => {
    const s = side < 0 ? 'L' : 'R'
    const name = `arm${s}`
    const arm = new THREE.Group()
    arm.name = name
    arm.position.set(side * cfg.shoulderX, cfg.shoulderY, cfg.shoulderZ)
    arm.rotation.set(-lean, 0, -side * deg(cfg.armInDeg))
    torso.add(arm)

    const mirror = (c: Vec3Tuple): THREE.Vector3 => new THREE.Vector3(side * c[0], c[1], c[2])
    const col = kit.collector()
    const shells: [string, Vec3Tuple, Vec3Tuple, number, number, number][] = [
      ['pauldron', cfg.pauldronCenter, cfg.pauldronRadii, cfg.pauldronPlateRadius, cfg.pauldronPlateDepth, n[`pauldron${s}`]],
      ['upperArm', cfg.upperArmCenter, cfg.upperArmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`upperArm${s}`]],
      ['forearm', cfg.forearmCenter, cfg.forearmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`forearm${s}`]],
    ]
    for (const [part, centre, radii, plateRadius, plateDepth, maxPlates] of shells) {
      addPlatedShell(col, rnd, mirror(centre), vec(radii), plateRadius, plateDepth, { maxPlates })
      addGoldCore(arm, kit, mirror(centre), vec(radii), `${name}-${part}-core`)
    }
    addPaw(
      col,
      n[`hand${s}`],
      mirror(cfg.handCenter),
      cfg.handBlockRadius,
      cfg.handBlockLength,
      cfg.clawRadius,
      cfg.clawLength,
      cfg.clawSpacing,
    )
    mergeInto(col, arm, `${name}-mesh`)
  }
  buildArm(-1)
  buildArm(1)

  // Head: low and forward between the shoulders; a few big pale angular plates with a pointed V brow, a muzzle block and dark eye slits.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.copy(vec(cfg.headPos))
  head.rotation.x = -lean + deg(cfg.headPitchDeg)
  torso.add(head)

  const headRadii = vec(cfg.headRadii)
  const headCol = kit.collector()
  addPlatedShell(headCol, rnd, new THREE.Vector3(), headRadii, cfg.headPlateRadius, cfg.headPlateDepth, {
    maxPlates: n.head,
    toneScale: cfg.headTone,
  })
  const features: [THREE.Vector3, THREE.Vector3, number, number][] = [
    [new THREE.Vector3(0, cfg.muzzleY, cfg.muzzleZ), new THREE.Vector3(0, -0.35, 1), cfg.muzzleRadius, cfg.muzzleLength],
    [new THREE.Vector3(-cfg.browLength * 0.45, cfg.browY, cfg.browZ), new THREE.Vector3(-1, 0.3, -0.2), cfg.browRadius, cfg.browLength],
    [new THREE.Vector3(cfg.browLength * 0.45, cfg.browY, cfg.browZ), new THREE.Vector3(1, 0.3, -0.2), cfg.browRadius, cfg.browLength],
  ]
  for (const [pos, dir, radius, length] of features.slice(0, n.headFeatures)) {
    headCol.add(radius, length, pos, dir, cfg.headTone, 0.3, 0.3)
  }
  mergeInto(headCol, head, 'head-mesh')
  addGoldCore(head, kit, new THREE.Vector3(), headRadii, 'head-core')

  // Dark, non-emissive slanted eye slits sitting just proud of the face.
  const eyeMaterial = new THREE.MeshStandardMaterial({
    color: linearColor(cfg.eyeColor),
    roughness: EYE_ROUGHNESS,
    metalness: 0,
  })
  kit.materials.push(eyeMaterial)
  const eyeGeos: THREE.BufferGeometry[] = []
  for (const side of SIDES) {
    const box = new THREE.BoxGeometry(cfg.eyeWidth, cfg.eyeHeight, cfg.eyeDepth)
    const nx = cfg.eyeX / headRadii.x
    const ny = cfg.eyeY / headRadii.y
    const frontZ = headRadii.z * Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny))
    box.rotateZ(-side * deg(cfg.eyeSlantDeg))
    box.translate(side * cfg.eyeX, cfg.eyeY, frontZ - cfg.eyeDepth * 0.3)
    eyeGeos.push(box)
  }
  const eyeGeometry = mergeGeometries(eyeGeos, false)
  for (const g of eyeGeos) g.dispose()
  if (!eyeGeometry) throw new Error('Failed to merge the Column Sentinel eye slits')
  kit.geometries.push(eyeGeometry)
  const eyes = new THREE.Mesh(eyeGeometry, eyeMaterial)
  eyes.name = 'eyes'
  head.add(eyes)

  // Wings: children of the torso, tilted back; each a fan of rows of long thin hex feathers radiating from the shoulder joint.
  const wcfg = cfg.wing
  const buildWing = (side: -1 | 1): void => {
    const s = side < 0 ? 'L' : 'R'
    const name = `wing${s}`
    const wing = new THREE.Group()
    wing.name = name
    wing.position.set(side * wcfg.rootX, wcfg.rootY, wcfg.rootZ)
    // Counter-lean so the fan plane is upright in the world, then tip it back.
    wing.rotation.x = -lean - deg(wcfg.backTiltDeg)
    torso.add(wing)

    const col = kit.collector()
    const seamGeos: THREE.BufferGeometry[] = []
    const basis = new THREE.Matrix4()
    wcfg.rowCounts.forEach((wantedCount, r) => {
      const m = n[`wing${s}${r}`]
      // Fewer feathers under a part cap are fatter, so the row keeps its fan and has no gaps.
      const radius = (wcfg.featherRadius * wantedCount) / m
      const rowScale = 1 - r * wcfg.rowShorten
      const depth = r * wcfg.rowStep
      const stagger = r % 2 === 0 ? 0.25 : 0.75
      const feathers: { base: THREE.Vector3; dir: THREE.Vector3; perp: THREE.Vector3; len: number }[] = []
      for (let j = 0; j < m; j++) {
        const t = (j + stagger) / m
        const phi = deg(wcfg.innerDeg + (wcfg.outerDeg - wcfg.innerDeg) * t)
        const len = (wcfg.innerLength + (wcfg.length - wcfg.innerLength) * Math.pow(t, wcfg.lengthCurve)) * rowScale
        const dir = new THREE.Vector3(side * Math.sin(phi), Math.cos(phi), 0)
        const perp = new THREE.Vector3(side * Math.cos(phi), -Math.sin(phi), 0)
        const base = perp.clone().multiplyScalar((j - (m - 1) / 2) * radius * wcfg.baseSpread)
        base.z += depth
        const centre = base.clone().addScaledVector(dir, len * 0.5)
        col.add(radius, len, centre, dir, FEATHER_TONE, 0.4, 0.5)
        feathers.push({ base, dir, perp, len })
      }

      // A thin gold strip in each gap between neighbouring feathers, so gold shows only as thin lines.
      for (let j = 0; j + 1 < m; j++) {
        const a = feathers[j]
        const b = feathers[j + 1]
        const mid = a.base
          .clone()
          .addScaledVector(a.dir, a.len * 0.45)
          .add(b.base.clone().addScaledVector(b.dir, b.len * 0.45))
          .multiplyScalar(0.5)
        const dir = a.dir.clone().add(b.dir).normalize()
        const perp = a.perp.clone().add(b.perp).normalize()
        const length = Math.min(a.len, b.len) * 0.7
        const strip = new THREE.BoxGeometry(wcfg.seamWidth, length, wcfg.seamDepth)
        basis.makeBasis(perp, dir, new THREE.Vector3().crossVectors(perp, dir))
        basis.setPosition(mid)
        strip.applyMatrix4(basis)
        seamGeos.push(strip)
      }
    })
    mergeInto(col, wing, `${name}-mesh`)

    const seamGeometry = mergeGeometries(seamGeos, false)
    for (const g of seamGeos) g.dispose()
    if (!seamGeometry) throw new Error('Failed to merge the Column Sentinel wing seams')
    kit.geometries.push(seamGeometry)
    const seams = new THREE.Mesh(seamGeometry, kit.seam)
    seams.name = `${name}-seams`
    wing.add(seams)
  }
  buildWing(-1)
  buildWing(1)

  // Lift the whole body so its lowest point (feet or hands) is exactly the ground.
  group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(group)
  root.position.y -= box.min.y

  group.userData.prismCount = prismTotal
  return makeWardstoneBody({ kit, group, height: cfg.height, torso, head })
}
