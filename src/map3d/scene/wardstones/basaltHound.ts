// The Basalt Hound: a code-built 3D body in the shape of its portrait, a lean, deep-chested hound of dark
// hex-plated stone over a gold seam core, standing on four blocky-pawed legs with its head raised high on a
// thick neck, jaw wide open, tall pointed ears, and a pale icy cyan-teal glow in its mouth and eyes (its
// force breath). Built from the shared Wardstone helpers; every proportion and count comes from
// map-3d.json (wardstones.basaltHound).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { linearColor, type PrismCollector } from '../hexKit'
import { addGoldCore, addPlatedShell, capCounts, createWardstoneKit, makeWardstoneBody } from './common'

type Vec3Tuple = [number, number, number]

/** Wanted part totals for the Basalt Hound (per leg or per ear for the limbs), scaled down to the quality tier's part cap. */
export interface BasaltHoundCounts {
  chest: number
  belly: number
  haunch: number
  neck: number
  skull: number
  snout: number
  /** Brow bars over the eyes (up to 2 prisms). */
  brow: number
  /** Upper fangs (up to 4 prisms). */
  fangsUpper: number
  jaw: number
  /** Lower fangs (up to 4 prisms). */
  fangsLower: number
  /** Prisms stacked per ear (up to 3). */
  ear: number
  frontThigh: number
  frontShin: number
  hindThigh: number
  hindShin: number
  /** Paw prisms per leg: the block first, then toes. */
  paw: number
  tailBase: number
  tailTip: number
}

/** One pair of legs' tuning (front or hind); the other side is mirrored. */
export interface BasaltHoundLeg {
  hip: Vec3Tuple
  thighLength: number
  /** How far the thigh swings forward from straight down, in degrees. */
  thighDeg: number
  shinLength: number
  /** How far the shin points back from straight down in the world, in degrees. */
  shinDeg: number
  thighRadiusX: number
  thighRadiusZ: number
  shinRadiusX: number
  shinRadiusZ: number
  /** How far the whole leg is swung outward from the hip, in degrees. */
  splayDeg: number
}

/** Basalt Hound tuning (map-3d.json wardstones.basaltHound), in body-local units. */
export interface BasaltHoundConfig {
  height: number
  /** Default turn of the whole body about the vertical axis, so the play camera sees it in three-quarter view. */
  poseYawDeg: number
  torsoPos: Vec3Tuple
  torsoPitchDeg: number
  chestCenter: Vec3Tuple
  chestRadii: Vec3Tuple
  bellyCenter: Vec3Tuple
  bellyRadii: Vec3Tuple
  haunchCenter: Vec3Tuple
  haunchRadii: Vec3Tuple
  plateRadius: number
  plateDepth: number
  neckBase: Vec3Tuple
  neckTiltDeg: number
  neckLength: number
  neckRadiusX: number
  neckRadiusZ: number
  neckPlateRadius: number
  headAttach: number
  headPitchDeg: number
  skullCenter: Vec3Tuple
  skullRadii: Vec3Tuple
  snoutCenter: Vec3Tuple
  snoutRadii: Vec3Tuple
  headPlateRadius: number
  headPlateDepth: number
  headTone: number
  jawHinge: Vec3Tuple
  jawOpenDeg: number
  jawCenter: Vec3Tuple
  jawRadii: Vec3Tuple
  jawPlateRadius: number
  mouthCenter: Vec3Tuple
  mouthRadii: Vec3Tuple
  tongueCenter: Vec3Tuple
  tongueRadii: Vec3Tuple
  fangRadius: number
  fangLength: number
  fangTone: number
  fangX: number
  upperFangZ: number[]
  lowerFangZ: number[]
  browRadius: number
  browLength: number
  browX: number
  browY: number
  browZ: number
  eyeX: number
  eyeY: number
  eyeWidth: number
  eyeHeight: number
  eyeDepth: number
  eyeSlantDeg: number
  earX: number
  earY: number
  earZ: number
  earOutDeg: number
  earBackDeg: number
  earCurveDeg: number
  earRadius: number[]
  earLength: number[]
  glowColor: Vec3Tuple
  glowIntensity: number
  glowBloodiedBoost: number
  frontLeg: BasaltHoundLeg
  hindLeg: BasaltHoundLeg
  legPlateRadius: number
  legPlateDepth: number
  pawBlockRadius: number
  pawBlockLength: number
  pawZ: number
  pawLift: number
  /** How far each paw turns outward from straight ahead, in degrees. */
  pawSplayDeg: number
  toeRadius: number
  toeLength: number
  toeSpacing: number
  tailPos: Vec3Tuple
  tailDownDeg: number
  tailBaseCenter: Vec3Tuple
  tailBaseRadii: Vec3Tuple
  tailTipCenter: Vec3Tuple
  tailTipRadii: Vec3Tuple
  tailPlateRadius: number
  tailPlateDepth: number
  counts: BasaltHoundCounts
}

/** The Basalt Hound tuning read from map-3d.json. */
export const BASALT_HOUND = (map3dData as unknown as { wardstones: { basaltHound: BasaltHoundConfig } }).wardstones
  .basaltHound

const SIDES = [-1, 1] as const
const GLOW_ROUGHNESS = 0.5
const GLOW_WIDTH_SEGMENTS = 16
const GLOW_HEIGHT_SEGMENTS = 10
/** Smallest value kept under the square root when finding the surface height under a fang. */
const MIN_SURFACE = 0.1
/** Feet are placed this far (share of a paw block radius) above the shin end so the block sits under it. */
const FOOT_SINK = 0.5

const vec = (t: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(t[0], t[1], t[2])

/**
 * Build the Basalt Hound's 3D body deterministically from `seed`: lowest point on y = 0, facing +Z, with
 * torso, head, jaw, four legs and tail as separate pivots, total hex prisms at most `maxParts`
 * (stored in `group.userData.prismCount`).
 */
export const buildBasaltHound: CreatureBuilder = (seed, opts) => basaltHoundBody(seed, opts.maxParts, BASALT_HOUND)

function basaltHoundBody(seed: number, maxParts: number, cfg: BasaltHoundConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit
  const deg = THREE.MathUtils.degToRad

  const legNames = ['legFL', 'legFR', 'legBL', 'legBR'] as const
  const wanted: Record<string, number> = {
    chest: cfg.counts.chest,
    belly: cfg.counts.belly,
    haunch: cfg.counts.haunch,
    neck: cfg.counts.neck,
    skull: cfg.counts.skull,
    snout: cfg.counts.snout,
    brow: cfg.counts.brow,
    fangsUpper: cfg.counts.fangsUpper,
    jaw: cfg.counts.jaw,
    fangsLower: cfg.counts.fangsLower,
    tailBase: cfg.counts.tailBase,
    tailTip: cfg.counts.tailTip,
  }
  for (const s of ['L', 'R']) {
    wanted[`ear${s}`] = cfg.counts.ear
    wanted[`frontThigh${s}`] = cfg.counts.frontThigh
    wanted[`frontShin${s}`] = cfg.counts.frontShin
    wanted[`hindThigh${s}`] = cfg.counts.hindThigh
    wanted[`hindShin${s}`] = cfg.counts.hindShin
  }
  for (const name of legNames) wanted[`paw${name}`] = cfg.counts.paw
  const n = capCounts(wanted, maxParts)

  const group = new THREE.Group()
  group.name = 'basaltHound'
  const root = new THREE.Group()
  root.name = 'basaltHound-root'
  group.add(root)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string): void => {
    const mesh = col.merge(kit.stone, name)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
  }

  // The pale cyan-teal glow of the force breath, shared by the mouth interior and the eyes.
  const glowMaterial = new THREE.MeshStandardMaterial({
    color: linearColor([cfg.glowColor[0] * 0.2, cfg.glowColor[1] * 0.2, cfg.glowColor[2] * 0.2]),
    emissive: linearColor(cfg.glowColor),
    emissiveIntensity: cfg.glowIntensity,
    roughness: GLOW_ROUGHNESS,
    metalness: 0,
  })
  kit.materials.push(glowMaterial)
  const glowEllipsoid = (parent: THREE.Object3D, centre: Vec3Tuple, radii: Vec3Tuple, name: string): THREE.Mesh => {
    const geometry = new THREE.SphereGeometry(1, GLOW_WIDTH_SEGMENTS, GLOW_HEIGHT_SEGMENTS)
    kit.geometries.push(geometry)
    const mesh = new THREE.Mesh(geometry, glowMaterial)
    mesh.name = name
    mesh.position.copy(vec(centre))
    mesh.scale.copy(vec(radii))
    parent.add(mesh)
    return mesh
  }

  /** Height of an ellipsoid's surface at (x, z) on its upper (+1) or lower (-1) side. */
  const surfaceY = (centre: Vec3Tuple, radii: Vec3Tuple, x: number, z: number, sign: 1 | -1): number => {
    const nx = (x - centre[0]) / radii[0]
    const nz = (z - centre[2]) / radii[2]
    return centre[1] + sign * radii[1] * Math.sqrt(Math.max(MIN_SURFACE, 1 - nx * nx - nz * nz))
  }

  // Legs: thigh swings forward from the hip, shin runs down (and back for the hind legs) to a blocky pawed foot.
  const buildLeg = (name: (typeof legNames)[number], leg: BasaltHoundLeg, side: -1 | 1, shell: { thigh: number; shin: number; paw: number }): void => {
    const pivot = new THREE.Group()
    pivot.name = name
    pivot.position.set(side * leg.hip[0], leg.hip[1], leg.hip[2])
    pivot.rotation.z = side * deg(leg.splayDeg)
    root.add(pivot)

    const thighAngle = -deg(leg.thighDeg)
    const shinAngle = deg(leg.shinDeg)

    const thigh = new THREE.Group()
    thigh.name = `${name}-thigh`
    thigh.rotation.x = thighAngle
    pivot.add(thigh)
    const thighCol = kit.collector()
    const thighCentre = new THREE.Vector3(0, -leg.thighLength * 0.5, 0)
    const thighRadii = new THREE.Vector3(leg.thighRadiusX, leg.thighLength * 0.55, leg.thighRadiusZ)
    addPlatedShell(thighCol, rnd, thighCentre, thighRadii, cfg.legPlateRadius, cfg.legPlateDepth, { maxPlates: shell.thigh })
    addGoldCore(thigh, kit, thighCentre, thighRadii, `${name}-thigh-core`)
    mergeInto(thighCol, thigh, `${name}-thigh-mesh`)

    const shin = new THREE.Group()
    shin.name = `${name}-shin`
    shin.position.set(0, -leg.thighLength, 0)
    shin.rotation.x = shinAngle - thighAngle
    thigh.add(shin)
    const shinCol = kit.collector()
    const shinCentre = new THREE.Vector3(0, -leg.shinLength * 0.5, 0)
    const shinRadii = new THREE.Vector3(leg.shinRadiusX, leg.shinLength * 0.55, leg.shinRadiusZ)
    addPlatedShell(shinCol, rnd, shinCentre, shinRadii, cfg.legPlateRadius * 0.9, cfg.legPlateDepth, { maxPlates: shell.shin })
    addGoldCore(shin, kit, shinCentre, shinRadii, `${name}-shin-core`)
    mergeInto(shinCol, shin, `${name}-shin-mesh`)

    // Paw: a blocky plate under the end of the shin with a few toe prisms fanned across its front (leg-pivot frame).
    const knee = new THREE.Vector3(0, -Math.cos(thighAngle) * leg.thighLength, -Math.sin(thighAngle) * leg.thighLength)
    const foot = knee.add(new THREE.Vector3(0, -Math.cos(shinAngle) * leg.shinLength, -Math.sin(shinAngle) * leg.shinLength))
    const centre = new THREE.Vector3(0, foot.y + cfg.pawBlockRadius * FOOT_SINK + cfg.pawLift, foot.z + cfg.pawZ)
    const pawCol = kit.collector()
    if (shell.paw >= 1) {
      // The paw points straight ahead turned outward by pawSplayDeg; toes fan across its front.
      const splay = side * deg(cfg.pawSplayDeg)
      const ahead = new THREE.Vector3(Math.sin(splay), 0, Math.cos(splay))
      const across = new THREE.Vector3(Math.cos(splay), 0, -Math.sin(splay))
      pawCol.add(cfg.pawBlockRadius, cfg.pawBlockLength, centre, ahead, 1, 0.3, 0.3)
      const toes = shell.paw - 1
      for (let i = 0; i < toes; i++) {
        const offset = (i - (toes - 1) / 2) * cfg.toeSpacing
        const pos = centre
          .clone()
          .addScaledVector(across, offset)
          .addScaledVector(ahead, cfg.pawBlockLength * 0.5 + cfg.toeLength * 0.4)
        pos.y -= cfg.pawBlockRadius * 0.2
        pawCol.add(cfg.toeRadius, cfg.toeLength, pos, ahead.clone().add(new THREE.Vector3(0, -0.12, 0)), 1, 0.3, 0.3)
      }
    }
    mergeInto(pawCol, pivot, `${name}-paw-mesh`)
  }
  buildLeg('legFL', cfg.frontLeg, -1, { thigh: n.frontThighL, shin: n.frontShinL, paw: n.pawlegFL })
  buildLeg('legFR', cfg.frontLeg, 1, { thigh: n.frontThighR, shin: n.frontShinR, paw: n.pawlegFR })
  buildLeg('legBL', cfg.hindLeg, -1, { thigh: n.hindThighL, shin: n.hindShinL, paw: n.pawlegBL })
  buildLeg('legBR', cfg.hindLeg, 1, { thigh: n.hindThighR, shin: n.hindShinR, paw: n.pawlegBR })

  // Torso: three plated shells (deep chest, tucked belly, strong haunches) over gold cores, pitched up a little at the front.
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.copy(vec(cfg.torsoPos))
  torso.rotation.x = -deg(cfg.torsoPitchDeg)
  root.add(torso)

  const torsoCol = kit.collector()
  const torsoShells: [string, Vec3Tuple, Vec3Tuple, number][] = [
    ['chest', cfg.chestCenter, cfg.chestRadii, n.chest],
    ['belly', cfg.bellyCenter, cfg.bellyRadii, n.belly],
    ['haunch', cfg.haunchCenter, cfg.haunchRadii, n.haunch],
  ]
  for (const [part, centre, radii, maxPlates] of torsoShells) {
    addPlatedShell(torsoCol, rnd, vec(centre), vec(radii), cfg.plateRadius, cfg.plateDepth, { maxPlates })
    addGoldCore(torso, kit, vec(centre), vec(radii), `${part}-core`)
  }
  mergeInto(torsoCol, torso, 'torso-mesh')

  // Neck: a thick plated ellipsoid rising forward from the chest to the head.
  const neck = new THREE.Group()
  neck.name = 'neck'
  neck.position.copy(vec(cfg.neckBase))
  neck.rotation.x = deg(cfg.neckTiltDeg)
  torso.add(neck)
  const neckCol = kit.collector()
  const neckCentre = new THREE.Vector3(0, cfg.neckLength * 0.5, 0)
  const neckRadii = new THREE.Vector3(cfg.neckRadiusX, cfg.neckLength * 0.55, cfg.neckRadiusZ)
  addPlatedShell(neckCol, rnd, neckCentre, neckRadii, cfg.neckPlateRadius, cfg.plateDepth, { maxPlates: n.neck })
  addGoldCore(neck, kit, neckCentre, neckRadii, 'neck-core')
  mergeInto(neckCol, neck, 'neck-mesh')

  // Head: raised high at the top of the neck, a skull and a long snout of big plates in a slightly lighter stone.
  const head = new THREE.Group()
  head.name = 'head'
  const tilt = deg(cfg.neckTiltDeg)
  head.position.set(
    cfg.neckBase[0],
    cfg.neckBase[1] + Math.cos(tilt) * cfg.neckLength * cfg.headAttach,
    cfg.neckBase[2] + Math.sin(tilt) * cfg.neckLength * cfg.headAttach,
  )
  head.rotation.x = -deg(cfg.headPitchDeg)
  torso.add(head)

  const headCol = kit.collector()
  const headShells: [string, Vec3Tuple, Vec3Tuple, number][] = [
    ['skull', cfg.skullCenter, cfg.skullRadii, n.skull],
    ['snout', cfg.snoutCenter, cfg.snoutRadii, n.snout],
  ]
  for (const [part, centre, radii, maxPlates] of headShells) {
    addPlatedShell(headCol, rnd, vec(centre), vec(radii), cfg.headPlateRadius, cfg.headPlateDepth, {
      maxPlates,
      toneScale: cfg.headTone,
    })
    addGoldCore(head, kit, vec(centre), vec(radii), `${part}-core`)
  }
  // Brow bars: outer ends lifted for a snarl.
  const brows: [THREE.Vector3, THREE.Vector3][] = SIDES.map((side) => [
    new THREE.Vector3(side * cfg.browX, cfg.browY, cfg.browZ),
    new THREE.Vector3(side, 0.35, 0),
  ])
  for (const [pos, dir] of brows.slice(0, n.brow)) headCol.add(cfg.browRadius, cfg.browLength, pos, dir, cfg.headTone, 0.3, 0.3)
  // Upper fangs hang from the underside of the snout.
  const upperFangs: THREE.Vector3[] = []
  for (const z of cfg.upperFangZ) {
    for (const side of SIDES) {
      const x = side * cfg.fangX
      const y = surfaceY(cfg.snoutCenter, cfg.snoutRadii, x, z, -1) - cfg.fangLength * 0.3
      upperFangs.push(new THREE.Vector3(x, y, z))
    }
  }
  for (const pos of upperFangs.slice(0, n.fangsUpper)) headCol.add(cfg.fangRadius, cfg.fangLength, pos, new THREE.Vector3(0, -1, 0.2), cfg.fangTone, 0.2, 0.2)
  mergeInto(headCol, head, 'head-mesh')

  // Ears: tall pointed stacks of thin faceted prisms, leaning out and back, tapering to a point.
  const earCol = kit.collector()
  for (const side of SIDES) {
    const s = side < 0 ? 'L' : 'R'
    const out = deg(cfg.earOutDeg)
    let back = deg(cfg.earBackDeg)
    const pos = new THREE.Vector3(side * cfg.earX, cfg.earY, cfg.earZ)
    const segments = Math.min(n[`ear${s}`], cfg.earRadius.length, cfg.earLength.length)
    for (let i = 0; i < segments; i++) {
      const dir = new THREE.Vector3(side * Math.sin(out), Math.cos(out) * Math.cos(back), -Math.cos(out) * Math.sin(back)).normalize()
      const length = cfg.earLength[i]
      earCol.add(cfg.earRadius[i], length, pos.clone().addScaledVector(dir, length * 0.5), dir, cfg.headTone, 0.3, 0.3)
      pos.addScaledVector(dir, length * 0.9)
      back += deg(cfg.earCurveDeg)
    }
  }
  mergeInto(earCol, head, 'ears-mesh')

  // Mouth interior: the palate/throat glow (in the head) and the tongue glow (in the jaw), all in the force-breath colour.
  glowEllipsoid(head, cfg.mouthCenter, cfg.mouthRadii, 'mouthGlow')

  // Jaw: hinged under the skull and swung wide open.
  const jaw = new THREE.Group()
  jaw.name = 'jaw'
  jaw.position.copy(vec(cfg.jawHinge))
  jaw.rotation.x = deg(cfg.jawOpenDeg)
  head.add(jaw)
  const jawCol = kit.collector()
  addPlatedShell(jawCol, rnd, vec(cfg.jawCenter), vec(cfg.jawRadii), cfg.jawPlateRadius, cfg.headPlateDepth, {
    maxPlates: n.jaw,
    toneScale: cfg.headTone,
  })
  addGoldCore(jaw, kit, vec(cfg.jawCenter), vec(cfg.jawRadii), 'jaw-core')
  const lowerFangs: THREE.Vector3[] = []
  for (const z of cfg.lowerFangZ) {
    for (const side of SIDES) {
      const x = side * cfg.fangX
      const y = surfaceY(cfg.jawCenter, cfg.jawRadii, x, z, 1) + cfg.fangLength * 0.3
      lowerFangs.push(new THREE.Vector3(x, y, z))
    }
  }
  for (const pos of lowerFangs.slice(0, n.fangsLower)) jawCol.add(cfg.fangRadius, cfg.fangLength, pos, new THREE.Vector3(0, 1, 0.15), cfg.fangTone, 0.2, 0.2)
  mergeInto(jawCol, jaw, 'jaw-mesh')
  glowEllipsoid(jaw, cfg.tongueCenter, cfg.tongueRadii, 'tongueGlow')

  // Eyes: slanted glowing slits sitting just proud of the skull, outer ends raised.
  const skullRadii = vec(cfg.skullRadii)
  const skullCentre = vec(cfg.skullCenter)
  const eyeGeos: THREE.BufferGeometry[] = []
  for (const side of SIDES) {
    const box = new THREE.BoxGeometry(cfg.eyeWidth, cfg.eyeHeight, cfg.eyeDepth)
    const nx = cfg.eyeX / skullRadii.x
    const ny = (cfg.eyeY - skullCentre.y) / skullRadii.y
    const frontZ = skullCentre.z + skullRadii.z * Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny))
    box.rotateZ(side * deg(cfg.eyeSlantDeg))
    box.translate(side * cfg.eyeX, cfg.eyeY, frontZ - cfg.eyeDepth * 0.3)
    eyeGeos.push(box)
  }
  const eyeGeometry = mergeGeometries(eyeGeos, false)
  for (const g of eyeGeos) g.dispose()
  if (!eyeGeometry) throw new Error('Failed to merge the Basalt Hound eyes')
  kit.geometries.push(eyeGeometry)
  const eyes = new THREE.Mesh(eyeGeometry, glowMaterial)
  eyes.name = 'eyes'
  head.add(eyes)

  // Tail: short and tapered, pointing back and down from the haunches.
  const tail = new THREE.Group()
  tail.name = 'tail'
  tail.position.copy(vec(cfg.tailPos))
  tail.rotation.x = -deg(cfg.tailDownDeg)
  torso.add(tail)
  const tailCol = kit.collector()
  addPlatedShell(tailCol, rnd, vec(cfg.tailBaseCenter), vec(cfg.tailBaseRadii), cfg.tailPlateRadius, cfg.tailPlateDepth, {
    maxPlates: n.tailBase,
  })
  addPlatedShell(tailCol, rnd, vec(cfg.tailTipCenter), vec(cfg.tailTipRadii), cfg.tailPlateRadius * 0.85, cfg.tailPlateDepth, {
    maxPlates: n.tailTip,
  })
  addGoldCore(tail, kit, vec(cfg.tailBaseCenter), vec(cfg.tailBaseRadii), 'tail-base-core')
  addGoldCore(tail, kit, vec(cfg.tailTipCenter), vec(cfg.tailTipRadii), 'tail-tip-core')
  mergeInto(tailCol, tail, 'tail-mesh')

  // Turn the body to its default three-quarter pose, then centre it on the base footprint and lift it so its
  // lowest point (a paw) is exactly the ground.
  root.rotation.y = deg(cfg.poseYawDeg)
  group.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(group)
  const middle = box.getCenter(new THREE.Vector3())
  root.position.set(-middle.x, -box.min.y, -middle.z)

  group.userData.prismCount = prismTotal

  // Wrap the shared body so the mouth and eyes also brighten when Bloodied.
  const base = makeWardstoneBody({ kit, group, height: cfg.height, torso, head })
  let bloodied = false
  const applyGlow = (): void => {
    glowMaterial.emissiveIntensity = cfg.glowIntensity * (bloodied ? cfg.glowBloodiedBoost : 1)
  }
  applyGlow()
  return {
    group: base.group,
    height: base.height,
    setBloodied(b) {
      bloodied = b
      base.setBloodied(b)
      applyGlow()
    },
    update(nowSec, reducedMotion) {
      const animating = base.update(nowSec, reducedMotion)
      applyGlow()
      return animating
    },
    dispose: () => base.dispose(),
  }
}
