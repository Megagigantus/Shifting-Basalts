// The Hexling: a code-built 3D body in the shape of its portrait, a squat animated suit of
// armour made of dark hex plates over a gold seam core, with a wide bucket helm of large hex
// blocks and a T-shaped pitch-dark visor. Built from the shared Wardstone helpers; every
// proportion and count comes from map-3d.json (wardstones.hexling).
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../../data/map-3d.json'
import type { CreatureBody, CreatureBuilder } from '../creatureBody'
import { lerpRange, linearColor, type PrismCollector } from '../hexKit'
import {
  addGoldCore,
  addPlatedShell,
  capCounts,
  createWardstoneKit,
  makeWardstoneBody,
  WARDSTONE_COMMON,
} from './common'

type Vec3Tuple = [number, number, number]

/** Wanted part totals for the Hexling (per side unless noted), scaled down to the quality tier's part cap. */
export interface HexlingCounts {
  /** Back half of the torso shell and its flatter chest half (torso is two half shells). */
  torsoBack: number
  torsoFront: number
  pauldron: number
  upperArm: number
  forearm: number
  fist: number
  thigh: number
  shin: number
  foot: number
  /** Helm prisms in total (the block pieces after the visor cuts). */
  helm: number
}

/** Hexling tuning (map-3d.json wardstones.hexling), in body-local units. */
export interface HexlingConfig {
  height: number
  hipHeight: number
  hipWidth: number
  thighCenter: Vec3Tuple
  thighRadii: Vec3Tuple
  shinCenter: Vec3Tuple
  shinRadii: Vec3Tuple
  legPlateRadius: number
  legPlateDepth: number
  footStubs: number
  footStubRadius: [number, number]
  footStubHeight: [number, number]
  footReach: number
  torsoCenter: Vec3Tuple
  /** Radii of the torso's back half; the chest (front) half uses the same x and y with this shallower z radius. */
  torsoRadii: Vec3Tuple
  torsoFrontDepth: number
  plateRadius: number
  plateDepth: number
  shoulderX: number
  shoulderY: number
  armOutDeg: number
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
  fistCenter: Vec3Tuple
  fistRadii: Vec3Tuple
  fistPlateRadius: number
  fistPlateDepth: number
  helmNeckY: number
  helmHeight: number
  /** Each helm block as [x, z, radius] (head-local, +Z is the front). */
  helmBlocks: [number, number, number][]
  helmPieceMax: number
  helmSeamGap: number
  helmCrownJitter: number
  helmCoreRadii: [number, number]
  visorEyeY: number
  visorEyeWidth: number
  visorEyeHeight: number
  visorVerticalWidth: number
  visorVerticalHeight: number
  visorCutZ: number
  visorDepth: number
  visorColor: Vec3Tuple
  counts: HexlingCounts
}

/** The Hexling tuning read from map-3d.json. */
export const HEXLING = (map3dData as unknown as { wardstones: { hexling: HexlingConfig } }).wardstones.hexling

const UP = new THREE.Vector3(0, 1, 0)
/** Shortest helm prism worth drawing; thinner leftovers beside a visor cut are dropped. */
const MIN_SEGMENT = 0.04
const VISOR_ROUGHNESS = 0.95
const SIDES = [-1, 1] as const

interface HelmPiece {
  x: number
  z: number
  radius: number
  y0: number
  y1: number
  /** True for the piece that reaches the crown (it takes the block's crown height variation). */
  top: boolean
  /** Index of the helm block the piece belongs to. */
  block: number
}

const vec = (t: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(t[0], t[1], t[2])

/** Split [0, top] around the cut intervals and keep the pieces long enough to draw. */
function segmentsAround(top: number, cuts: [number, number][]): [number, number][] {
  const sorted = [...cuts].sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  let cursor = 0
  for (const [a, b] of sorted) {
    if (a > cursor) out.push([cursor, Math.min(a, top)])
    cursor = Math.max(cursor, b)
  }
  if (cursor < top) out.push([cursor, top])
  return out.filter(([a, b]) => b - a >= MIN_SEGMENT)
}

/** Cut [a, b] into equal stacked pieces no longer than `maxLen`, with a thin gap between them for the gold seam. */
function stackPieces(a: number, b: number, maxLen: number, gap: number): [number, number][] {
  const n = Math.max(1, Math.ceil((b - a) / Math.max(0.05, maxLen)))
  const len = (b - a - (n - 1) * gap) / n
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const y0 = a + i * (len + gap)
    out.push([y0, i === n - 1 ? b : y0 + len])
  }
  return out
}

/** Which helm pieces remain after the T-shaped visor cut, and where the visor opening sits. */
function planHelm(cfg: HexlingConfig) {
  const eyeCentre = cfg.helmHeight * cfg.visorEyeY
  const eyeBottom = eyeCentre - cfg.visorEyeHeight * 0.5
  const eyeTop = eyeCentre + cfg.visorEyeHeight * 0.5
  const verticalBottom = eyeBottom - cfg.visorVerticalHeight

  // Front blocks first, so a tight part cap keeps the face and drops the back of the helm.
  const order = cfg.helmBlocks
    .map(([x, z, radius], block) => ({ x, z, radius, block }))
    .sort((a, b) => b.z - a.z || Math.abs(a.x) - Math.abs(b.x) || a.block - b.block)
  const pieces: HelmPiece[] = []
  let frontFace = 0
  for (const b of order) {
    frontFace = Math.max(frontFace, b.z + b.radius)
    const cuts: [number, number][] = []
    if (b.z >= cfg.visorCutZ) {
      if (Math.abs(b.x) <= cfg.visorEyeWidth * 0.5) cuts.push([eyeBottom, eyeTop])
      if (Math.abs(b.x) <= cfg.visorVerticalWidth * 0.5) cuts.push([verticalBottom, eyeBottom])
    }
    for (const [a, c] of segmentsAround(cfg.helmHeight, cuts)) {
      for (const [y0, y1] of stackPieces(a, c, cfg.helmPieceMax, cfg.helmSeamGap)) {
        pieces.push({ x: b.x, z: b.z, radius: b.radius, y0, y1, top: c >= cfg.helmHeight && y1 === c, block: b.block })
      }
    }
  }
  return { pieces, eyeBottom, eyeTop, verticalBottom, plateZ: frontFace - cfg.visorDepth }
}

/**
 * Build the Hexling's 3D body deterministically from `seed`: feet on y = 0, facing +Z, torso, head, arms and
 * legs as separate pivots, total hex prisms at most `maxParts` (stored in `group.userData.prismCount`).
 */
export const buildHexling: CreatureBuilder = (seed, opts) => hexlingBody(seed, opts.maxParts, HEXLING)

function hexlingBody(seed: number, maxParts: number, cfg: HexlingConfig): CreatureBody {
  const kit = createWardstoneKit(seed)
  const { rnd } = kit
  const deg = THREE.MathUtils.degToRad

  const wanted: Record<string, number> = {
    torsoBack: cfg.counts.torsoBack,
    torsoFront: cfg.counts.torsoFront,
    helm: cfg.counts.helm,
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
  group.name = 'hexling'
  const root = new THREE.Group()
  root.name = 'hexling-root'
  group.add(root)

  let prismTotal = 0
  const mergeInto = (col: PrismCollector, parent: THREE.Object3D, name: string, alignMinY?: number): void => {
    const mesh = col.merge(kit.stone, name, alignMinY)
    prismTotal += mesh.userData.prismCount as number
    parent.add(mesh)
  }

  const hipY = cfg.hipHeight

  // Legs: short chunky plated thigh and shin over gold cores, on flat blocky foot plates (pivoted at the hips).
  const buildLeg = (side: -1 | 1): void => {
    const s = side < 0 ? 'L' : 'R'
    const name = `leg${s}`
    const leg = new THREE.Group()
    leg.name = name
    leg.position.set(side * cfg.hipWidth * 0.5, hipY, 0)
    root.add(leg)

    const col = kit.collector()
    const shells: [string, Vec3Tuple, Vec3Tuple, number][] = [
      ['thigh', cfg.thighCenter, cfg.thighRadii, n[`thigh${s}`]],
      ['shin', cfg.shinCenter, cfg.shinRadii, n[`shin${s}`]],
    ]
    for (const [part, centre, radii, maxPlates] of shells) {
      addPlatedShell(col, rnd, vec(centre), vec(radii), cfg.legPlateRadius, cfg.legPlateDepth, { maxPlates })
      addGoldCore(leg, kit, vec(centre), vec(radii), `${name}-${part}-core`)
    }

    const feet = n[`foot${s}`]
    for (let i = 0; i < feet; i++) {
      const frac = feet > 1 ? i / (feet - 1) - 0.5 : 0
      const angle = frac * 1.3
      const stubH = lerpRange(cfg.footStubHeight, rnd())
      const pos = new THREE.Vector3(
        Math.sin(angle) * cfg.footReach,
        -hipY + stubH * 0.5,
        0.04 + Math.cos(angle) * cfg.footReach,
      )
      col.add(lerpRange(cfg.footStubRadius, rnd()), stubH, pos, UP, 0.95, 0.6)
    }

    // Aligned so the lowest point of the foot is exactly the ground.
    mergeInto(col, leg, `${name}-mesh`, -hipY)
  }
  buildLeg(-1)
  buildLeg(1)

  // Torso: hex plates over an ellipsoid with a gold core just inside (pivoted at the hips).
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.set(0, hipY, 0)
  root.add(torso)

  const torsoCentre = new THREE.Vector3(cfg.torsoCenter[0], cfg.torsoCenter[1] - hipY, cfg.torsoCenter[2])
  // Two half shells with the same width and height: a rounded back and a shallower, flatter chest.
  const backRadii = vec(cfg.torsoRadii)
  const chestRadii = new THREE.Vector3(backRadii.x, backRadii.y, cfg.torsoFrontDepth)
  const torsoCol = kit.collector()
  addPlatedShell(torsoCol, rnd, torsoCentre, backRadii, cfg.plateRadius, cfg.plateDepth, {
    zMax: 0,
    maxPlates: n.torsoBack,
  })
  addPlatedShell(torsoCol, rnd, torsoCentre, chestRadii, cfg.plateRadius, cfg.plateDepth, {
    zMin: 0,
    maxPlates: n.torsoFront,
  })
  mergeInto(torsoCol, torso, 'torso-mesh')
  // One gold core spanning the deep back and the shallow chest, so it stays inside both halves.
  const coreCentre = torsoCentre.clone().add(new THREE.Vector3(0, 0, (cfg.torsoFrontDepth - backRadii.z) * 0.5))
  const coreRadii = new THREE.Vector3(backRadii.x, backRadii.y, (backRadii.z + cfg.torsoFrontDepth) * 0.5)
  addGoldCore(torso, kit, coreCentre, coreRadii, 'torso-core')

  // Arms: a flat wide pauldron on top of the shoulder, then upper arm, forearm and a blocky fist.
  const buildArm = (side: -1 | 1): void => {
    const s = side < 0 ? 'L' : 'R'
    const name = `arm${s}`
    const arm = new THREE.Group()
    arm.name = name
    arm.position.set(side * cfg.shoulderX, cfg.shoulderY - hipY, 0)
    arm.rotation.z = side * deg(cfg.armOutDeg)
    torso.add(arm)

    const mirror = (c: Vec3Tuple): THREE.Vector3 => new THREE.Vector3(side * c[0], c[1], c[2])
    const col = kit.collector()
    const shells: [string, Vec3Tuple, Vec3Tuple, number, number, number][] = [
      ['pauldron', cfg.pauldronCenter, cfg.pauldronRadii, cfg.pauldronPlateRadius, cfg.pauldronPlateDepth, n[`pauldron${s}`]],
      ['upperArm', cfg.upperArmCenter, cfg.upperArmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`upperArm${s}`]],
      ['forearm', cfg.forearmCenter, cfg.forearmRadii, cfg.armPlateRadius, cfg.armPlateDepth, n[`forearm${s}`]],
      ['fist', cfg.fistCenter, cfg.fistRadii, cfg.fistPlateRadius, cfg.fistPlateDepth, n[`fist${s}`]],
    ]
    for (const [part, centre, radii, plateRadius, plateDepth, maxPlates] of shells) {
      addPlatedShell(col, rnd, mirror(centre), vec(radii), plateRadius, plateDepth, { maxPlates })
      addGoldCore(arm, kit, mirror(centre), vec(radii), `${name}-${part}-core`)
    }
    mergeInto(col, arm, `${name}-mesh`)
  }
  buildArm(-1)
  buildArm(1)

  // Head: a wide bucket of large hex blocks on the neck with a T-shaped visor opening.
  const head = new THREE.Group()
  head.name = 'head'
  head.position.set(0, cfg.helmNeckY - hipY, 0)
  torso.add(head)

  const plan = planHelm(cfg)
  const helmCol = kit.collector()
  const crownByBlock = new Map<number, number>()
  for (const piece of plan.pieces.slice(0, n.helm)) {
    if (!crownByBlock.has(piece.block)) crownByBlock.set(piece.block, 1 + (rnd() - 0.5) * cfg.helmCrownJitter)
    // Only the piece that reaches the crown changes height, so the top of the helm is slightly uneven.
    const y1 = piece.top ? cfg.helmHeight * (crownByBlock.get(piece.block) as number) : piece.y1
    const pos = new THREE.Vector3(piece.x, (piece.y0 + y1) * 0.5, piece.z)
    helmCol.add(piece.radius, y1 - piece.y0, pos, UP, 1, 0.25, 0.25)
  }
  mergeInto(helmCol, head, 'helm-mesh')

  // Gold core inside the helm, kept behind the dark visor face so the opening stays black.
  const helmCoreRadii = new THREE.Vector3(
    cfg.helmCoreRadii[0],
    cfg.helmCoreRadii[1],
    Math.max(0.05, plan.plateZ - 0.02 + WARDSTONE_COMMON.seamInset),
  )
  addGoldCore(head, kit, new THREE.Vector3(0, cfg.helmHeight * 0.5, 0), helmCoreRadii, 'helm-core')

  // Near-black, non-emissive faces filling the eye slit and the vertical slit, recessed behind the blocks.
  const visorMaterial = new THREE.MeshStandardMaterial({
    color: linearColor(cfg.visorColor),
    roughness: VISOR_ROUGHNESS,
    metalness: 0,
  })
  kit.materials.push(visorMaterial)
  const slitBox = (width: number, y0: number, y1: number): THREE.BufferGeometry => {
    const box = new THREE.BoxGeometry(width, y1 - y0, plan.plateZ)
    box.translate(0, (y0 + y1) * 0.5, plan.plateZ * 0.5)
    return box
  }
  const eyeBox = slitBox(cfg.visorEyeWidth, plan.eyeBottom, plan.eyeTop)
  const verticalBox = slitBox(cfg.visorVerticalWidth, plan.verticalBottom, plan.eyeBottom)
  const visorGeometry = mergeGeometries([eyeBox, verticalBox], false)
  eyeBox.dispose()
  verticalBox.dispose()
  if (!visorGeometry) throw new Error('Failed to merge the Hexling visor')
  kit.geometries.push(visorGeometry)
  const visor = new THREE.Mesh(visorGeometry, visorMaterial)
  visor.name = 'visor'
  head.add(visor)

  group.userData.prismCount = prismTotal
  return makeWardstoneBody({ kit, group, height: cfg.height, torso, head })
}
