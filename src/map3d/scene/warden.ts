// The Tessellated Warden: code-built 3D basalt column figure in the silhouette
// of its portrait, with joint pivots, chest lens socket, rune band anchors, and slow idle sway.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import map3dData from '../../data/map-3d.json'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

export interface WardenConfig {
  height: number
  shoulderWidth: number
  hipWidth: number
  waistHeight: number
  torsoRadius: number
  torsoDepth: number
  torsoHeight: number
  legColumns: number
  footStubs: number
  legRadius: [number, number]
  waistColumns: number
  torsoColumns: number
  torsoRadiusRange: [number, number]
  headColumns: number
  headRadius: [number, number]
  headHeight: number
  shoulderColumns: number
  upperArmColumns: number
  forearmColumns: number
  armRadius: [number, number]
  fistColumns: number
  fistRadius: [number, number]
  chamferRatio: number
  tiltJitterDeg: number
  lengthJitter: number
  toneJitter: number
  socketRadius: number
  socketHeight: number
  socketDepth: number
  swayAmpDeg: number
  swayPeriod: number
  bobAmp: number
  turnSpeed: number
}

export const WARDEN = map3dData.warden as unknown as WardenConfig

export interface WardenParts {
  root: THREE.Object3D
  torso: THREE.Object3D
  head: THREE.Object3D
  armL: THREE.Object3D
  armR: THREE.Object3D
  fistL: THREE.Object3D
  fistR: THREE.Object3D
  legL: THREE.Object3D
  legR: THREE.Object3D
}

export interface WardenLensAnchor {
  position: THREE.Vector3
  normal: THREE.Vector3
  radius: number
}

export interface WardenBandAnchor {
  part: string
  position: THREE.Vector3
  axis: THREE.Vector3
  radius: number
}

export interface WardenBody {
  group: THREE.Group
  parts: WardenParts
  anchors: {
    lens: WardenLensAnchor
    bands: WardenBandAnchor[]
  }
  update(nowSec: number, reducedMotion: boolean): void
  dispose(): void
}

const HEX_SIDES = 6
const UP = new THREE.Vector3(0, 1, 0)
const BASE_REF_HEIGHT = 2.6

function lerpRange(range: readonly [number, number], t: number): number {
  return range[0] + (range[1] - range[0]) * t
}

/** Generate concentric hex-packed 2D offsets up to `count` points with spacing `step`. */
function hexRingOffsets(count: number, step: number): [number, number][] {
  const pts: [number, number][] = [[0, 0]]
  if (pts.length >= count) return pts.slice(0, count)

  let ring = 1
  while (pts.length < count) {
    for (let side = 0; side < 6 && pts.length < count; side++) {
      const a0 = (side / 6) * Math.PI * 2 + Math.PI / 6
      const a1 = ((side + 1) / 6) * Math.PI * 2 + Math.PI / 6
      const x0 = Math.cos(a0) * step * ring
      const y0 = Math.sin(a0) * step * ring
      const x1 = Math.cos(a1) * step * ring
      const y1 = Math.sin(a1) * step * ring
      for (let i = 0; i < ring && pts.length < count; i++) {
        const u = i / ring
        pts.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u])
      }
    }
    ring++
  }
  return pts
}

/** Build one non-indexed 6-sided basalt prism along local +Y with a top chamfer and per-vertex tone. */
function makeHexPrism(
  radius: number,
  length: number,
  chamferRatio: number,
  tone: number,
): THREE.BufferGeometry {
  const halfLen = length * 0.5
  const topRadius = radius * (1 - chamferRatio)
  const chamferH = Math.min(length * 0.25, radius * chamferRatio * 1.5)
  const yBot = -halfLen
  const yMid = halfLen - chamferH
  const yTop = halfLen

  const ringOutX: number[] = []
  const ringOutZ: number[] = []
  const ringTopX: number[] = []
  const ringTopZ: number[] = []
  for (let k = 0; k < HEX_SIDES; k++) {
    const a = (k / HEX_SIDES) * Math.PI * 2 + Math.PI / 6
    const c = Math.cos(a)
    const s = Math.sin(a)
    ringOutX.push(c * radius)
    ringOutZ.push(s * radius)
    ringTopX.push(c * topRadius)
    ringTopZ.push(s * topRadius)
  }

  // 36 triangles = 108 vertices: 6 bottom + 12 shaft + 12 chamfer + 6 top.
  const pos: number[] = []
  const col: number[] = []

  const pushTri = (
    ax: number, ay: number, az: number, ca: number,
    bx: number, by: number, bz: number, cb: number,
    cx: number, cy: number, cz: number, cc: number,
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    // Subtle cool basalt tint so chipped chamfers and dark crevices read cleanly.
    col.push(
      ca * 0.94, ca * 0.98, ca * 1.04,
      cb * 0.94, cb * 0.98, cb * 1.04,
      cc * 0.94, cc * 0.98, cc * 1.04,
    )
  }

  const cBot = tone * 0.82
  const cShaftBot = tone * 0.88
  const cShaftTop = tone * 1.0
  const cChamfer = tone * 1.18
  const cTop = tone * 1.06

  for (let k = 0; k < HEX_SIDES; k++) {
    const k1 = (k + 1) % HEX_SIDES
    const ox0 = ringOutX[k]
    const oz0 = ringOutZ[k]
    const ox1 = ringOutX[k1]
    const oz1 = ringOutZ[k1]
    const tx0 = ringTopX[k]
    const tz0 = ringTopZ[k]
    const tx1 = ringTopX[k1]
    const tz1 = ringTopZ[k1]

    // Bottom cap (-Y normal).
    pushTri(0, yBot, 0, cBot, ox0, yBot, oz0, cBot, ox1, yBot, oz1, cBot)

    // Shaft quad (outward normal).
    pushTri(ox0, yBot, oz0, cShaftBot, ox0, yMid, oz0, cShaftTop, ox1, yBot, oz1, cShaftBot)
    pushTri(ox0, yMid, oz0, cShaftTop, ox1, yMid, oz1, cShaftTop, ox1, yBot, oz1, cShaftBot)

    // Top chamfer quad (outward + upward normal).
    pushTri(ox0, yMid, oz0, cShaftTop, tx0, yTop, tz0, cChamfer, ox1, yMid, oz1, cShaftTop)
    pushTri(tx0, yTop, tz0, cChamfer, tx1, yTop, tz1, cChamfer, ox1, yMid, oz1, cShaftTop)

    // Top cap (+Y normal).
    pushTri(0, yTop, 0, cTop, tx1, yTop, tz1, cTop, tx0, yTop, tz0, cTop)
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geom.computeVertexNormals()
  return geom
}

interface PrismCollector {
  geos: THREE.BufferGeometry[]
  add(
    radius: number,
    length: number,
    position: THREE.Vector3,
    direction: THREE.Vector3,
    toneScale?: number,
    tiltScale?: number,
    lengthJitterScale?: number,
  ): void
  merge(material: THREE.Material, name: string, alignMinY?: number): THREE.Mesh
}

function createCollector(
  rnd: () => number,
  cfg: WardenConfig,
  geometriesToDispose: THREE.BufferGeometry[],
): PrismCollector {
  const geos: THREE.BufferGeometry[] = []
  const tmpDir = new THREE.Vector3()
  const tmpQuat = new THREE.Quaternion()
  const tmpTwist = new THREE.Quaternion()
  const tmpTilt = new THREE.Quaternion()
  const tmpEuler = new THREE.Euler()
  const tmpMat = new THREE.Matrix4()
  const tmpScale = new THREE.Vector3(1, 1, 1)
  const tiltRadMax = THREE.MathUtils.degToRad(cfg.tiltJitterDeg)

  return {
    geos,
    add(radius, length, position, direction, toneScale = 1, tiltScale = 1, lengthJitterScale = 1) {
      const len = Math.max(0.03, length * (1 + (rnd() * 2 - 1) * cfg.lengthJitter * lengthJitterScale))
      const tone = Math.max(0.25, (1 + (rnd() * 2 - 1) * cfg.toneJitter) * toneScale)
      const geom = makeHexPrism(radius, len, cfg.chamferRatio, tone)

      tmpDir.copy(direction)
      if (tmpDir.lengthSq() < 1e-8) {
        tmpDir.copy(UP)
      } else {
        tmpDir.normalize()
      }
      tmpQuat.setFromUnitVectors(UP, tmpDir)

      // Seeded twist around the prism axis and small seeded tilt.
      tmpTwist.setFromAxisAngle(UP, rnd() * Math.PI * 2)
      const tx = (rnd() * 2 - 1) * tiltRadMax * tiltScale
      const tz = (rnd() * 2 - 1) * tiltRadMax * tiltScale
      tmpEuler.set(tx, 0, tz)
      tmpTilt.setFromEuler(tmpEuler)
      tmpQuat.multiply(tmpTilt).multiply(tmpTwist)

      tmpMat.compose(position, tmpQuat, tmpScale)
      geom.applyMatrix4(tmpMat)
      geos.push(geom)
    },
    merge(material, name, alignMinY) {
      const merged = mergeGeometries(geos, false)
      for (const g of geos) g.dispose()
      const count = geos.length
      geos.length = 0
      if (!merged) {
        throw new Error(`Failed to merge Warden part "${name}"`)
      }
      if (alignMinY !== undefined) {
        merged.computeBoundingBox()
        if (merged.boundingBox) {
          merged.translate(0, alignMinY - merged.boundingBox.min.y, 0)
        }
      }
      merged.computeBoundingBox()
      merged.computeBoundingSphere()
      geometriesToDispose.push(merged)

      const mesh = new THREE.Mesh(merged, material)
      mesh.name = name
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.userData.prismCount = count
      return mesh
    },
  }
}

/** Add a tight hex bundle of columns spanning from `start` to `end` inside a collector. */
function addBundle(
  col: PrismCollector,
  rnd: () => number,
  start: THREE.Vector3,
  end: THREE.Vector3,
  count: number,
  radiusRange: readonly [number, number],
  bundleRadius: number,
  taperBottom = 1,
  toneScale = 1,
  tight = false,
): void {
  const axis = end.clone().sub(start)
  const totalLen = axis.length()
  if (totalLen < 1e-5) return
  const dir = axis.clone().divideScalar(totalLen)
  const mid = start.clone().add(end).multiplyScalar(0.5)

  // Orthonormal basis perpendicular to `dir`.
  const ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP
  const right = new THREE.Vector3().crossVectors(ref, dir).normalize()
  const fwd = new THREE.Vector3().crossVectors(dir, right).normalize()

  const meanR = (radiusRange[0] + radiusRange[1]) * 0.5
  const rings = count <= 1 ? 0 : count <= 7 ? 1 : count <= 19 ? 2 : 3
  const step = rings > 0 ? Math.min(meanR * (tight ? 1.65 : 1.72), bundleRadius / (rings + 0.35)) : meanR
  const offsets = hexRingOffsets(count, step)

  for (const [ox, oz] of offsets) {
    const pr = lerpRange(radiusRange, rnd())
    const radialDist = Math.hypot(ox, oz)
    const edgeFrac = bundleRadius > 1e-4 ? Math.min(1, radialDist / bundleRadius) : 0
    const len = totalLen * (tight ? 0.98 - edgeFrac * 0.05 : 0.94 - edgeFrac * 0.1)
    const alongShift = (rnd() - 0.5) * totalLen * (tight ? 0.05 : 0.1)
    const spread = 1 + (taperBottom - 1) * 0.35

    const pos = mid
      .clone()
      .addScaledVector(right, ox * spread)
      .addScaledVector(fwd, oz * spread)
      .addScaledVector(dir, alongShift)

    const colDir = dir.clone()
    if (!tight && taperBottom !== 1 && radialDist > 1e-4) {
      const splay = (taperBottom - 1) * 0.12
      colDir.addScaledVector(right, -(ox / Math.max(bundleRadius, 0.1)) * splay)
      colDir.addScaledVector(fwd, -(oz / Math.max(bundleRadius, 0.1)) * splay)
    }

    col.add(pr, len, pos, colDir, toneScale, tight ? 0.22 : 1, tight ? 0.35 : 1)
  }
}

/**
 * Build the Tessellated Warden's 3D basalt column body deterministically from `seed`.
 * Feet rest on y = 0 of the returned group; the chest lens socket faces +Z.
 */
export function buildWarden(seed: number, cfg: WardenConfig = WARDEN): WardenBody {
  const rnd = seeded(seed >>> 0)
  const sY = cfg.height / BASE_REF_HEIGHT
  const geometries: THREE.BufferGeometry[] = []

  const material = makeBasaltMaterial()
  material.vertexColors = true
  material.roughness = 0.86
  material.metalness = 0.05

  const group = new THREE.Group()
  group.name = 'warden'

  const root = new THREE.Group()
  root.name = 'warden-root'
  group.add(root)

  const hipY = cfg.waistHeight * sY
  const hipX = cfg.hipWidth * 0.5
  const torsoH = cfg.torsoHeight * sY
  const waistY = hipY
  const shoulderYLocal = torsoH - 0.18 * sY
  const shoulderX = cfg.shoulderWidth * 0.5

  const bands: WardenBandAnchor[] = []

  // --- Legs (pivoted at hips, feet aligned to y = 0 in group space) ---
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const partName = side < 0 ? 'legL' : 'legR'
    const leg = new THREE.Group()
    leg.name = partName
    leg.position.set(side * hipX, hipY, 0)
    root.add(leg)

    const col = createCollector(rnd, cfg, geometries)
    const footCentre = new THREE.Vector3(side * 0.08, -hipY + 0.04 * sY, 0.03)
    const knee = new THREE.Vector3(side * 0.05, -hipY * 0.48, 0.06)
    const hipTop = new THREE.Vector3(-side * 0.04, 0.1 * sY, 0)

    // Split leg columns into lower shin and upper thigh bundles for a planted, muscular silhouette.
    const shinCount = Math.max(7, Math.ceil(cfg.legColumns * 0.55))
    const thighCount = Math.max(6, cfg.legColumns - shinCount)
    addBundle(col, rnd, footCentre, knee.clone().add(new THREE.Vector3(0, 0.08 * sY, 0)), shinCount, cfg.legRadius, 0.24, 1.15)
    addBundle(col, rnd, knee.clone().add(new THREE.Vector3(0, -0.05 * sY, 0)), hipTop, thighCount, cfg.legRadius, 0.23, 0.95)

    // Uneven short column stubs forming the planted toes/foot base.
    for (let i = 0; i < cfg.footStubs; i++) {
      const frac = cfg.footStubs > 1 ? i / (cfg.footStubs - 1) - 0.5 : 0
      const angle = frac * 1.15 + side * 0.12
      const stubR = lerpRange(cfg.legRadius, rnd()) * 1.05
      const stubH = (0.14 + rnd() * 0.14) * sY
      const reach = 0.2 + (1 - Math.abs(frac) * 0.6) * 0.08
      const pos = new THREE.Vector3(
        footCentre.x + Math.sin(angle) * reach,
        -hipY + stubH * 0.5,
        footCentre.z + Math.cos(angle) * reach,
      )
      const dir = new THREE.Vector3(Math.sin(angle) * 0.18, 1, Math.cos(angle) * 0.22)
      col.add(stubR, stubH, pos, dir, 0.95, 0.6)
    }

    const mesh = col.merge(material, `${partName}-mesh`, -hipY)
    leg.add(mesh)

    // Thigh and shin rune band anchors (local to leg).
    const thighAxis = hipTop.clone().sub(knee).normalize()
    const shinAxis = knee.clone().sub(footCentre).normalize()
    bands.push({
      part: partName,
      position: knee.clone().lerp(hipTop, 0.5),
      axis: thighAxis,
      radius: 0.24,
    })
    bands.push({
      part: partName,
      position: footCentre.clone().lerp(knee, 0.45),
      axis: shinAxis,
      radius: 0.25,
    })

    return leg
  }

  const legL = buildLeg(-1)
  const legR = buildLeg(1)

  // --- Torso (pivoted at waist; vertical waist columns + compact honeycomb barrel + chest socket) ---
  const torso = new THREE.Group()
  torso.name = 'torso'
  torso.position.set(0, waistY, 0)
  root.add(torso)

  const barrelYStart = 0.2 * sY
  const barrelYEnd = torsoH - 0.06 * sY
  const barrelYSpan = Math.max(0.2, barrelYEnd - barrelYStart)
  const barrelScale = (v: number): number => {
    const t = Math.pow(Math.max(0, Math.min(1, v)), 1.05)
    return 0.76 + 0.26 * Math.sin(t * Math.PI * 0.9 + 0.14)
  }

  const socketLocalY = cfg.socketHeight * sY - waistY
  const socketV = Math.max(0, Math.min(1, (socketLocalY - barrelYStart) / barrelYSpan))
  const socketZ = cfg.torsoDepth * barrelScale(socketV) + 0.015
  const torsoCol = createCollector(rnd, cfg, geometries)
  const meanTorsoR = (cfg.torsoRadiusRange[0] + cfg.torsoRadiusRange[1]) * 0.5

  // Waist band of vertical columns bridging the hip/thigh tops smoothly into the barrel torso.
  const waistCoreCount = Math.min(7, cfg.waistColumns)
  const waistOuterCount = Math.max(0, cfg.waistColumns - waistCoreCount)
  const waistRx = Math.max(cfg.torsoRadius * 0.78, hipX + 0.07)
  const waistRz = cfg.torsoDepth * 0.78
  for (const [ox, oz] of hexRingOffsets(waistCoreCount, 1)) {
    const pr = lerpRange(cfg.torsoRadiusRange, rnd()) * 1.25
    const len = (0.4 + rnd() * 0.06) * sY
    const pos = new THREE.Vector3(ox * waistRx * 0.46, 0.12 * sY + (rnd() - 0.5) * 0.03 * sY, oz * waistRz * 0.46)
    torsoCol.add(pr, len, pos, UP, 0.85, 0.25, 0.4)
  }
  for (let i = 0; i < waistOuterCount; i++) {
    const a = (i / waistOuterCount) * Math.PI * 2
    const pr = lerpRange(cfg.torsoRadiusRange, rnd()) * 1.12
    const len = (0.4 + rnd() * 0.06) * sY
    const stepOut = (rnd() - 0.5) * 0.025
    const pos = new THREE.Vector3(
      Math.cos(a) * (waistRx + stepOut),
      0.12 * sY + (rnd() - 0.5) * 0.03 * sY,
      Math.sin(a) * (waistRz + stepOut),
    )
    torsoCol.add(pr, len, pos, UP, 0.95, 0.25, 0.4)
  }

  // Solid dark inner core of vertical hex prisms behind the radial shell (recessed behind the socket).
  const coreMaxFrontZ = socketZ - cfg.socketDepth - 0.01
  for (const [ox, oz] of hexRingOffsets(7, 1)) {
    const prCore = cfg.torsoRadius * 0.3
    const px = ox * cfg.torsoRadius * 0.42
    const pzRaw = oz * cfg.torsoDepth * 0.42
    const pz = pzRaw + prCore > coreMaxFrontZ ? coreMaxFrontZ - prCore : pzRaw
    const pos = new THREE.Vector3(px, torsoH * 0.54, pz)
    torsoCol.add(prCore, torsoH * 0.84, pos, UP, 0.36, 0, 0)
  }
  for (const [ox, oz] of hexRingOffsets(19, 1).slice(7)) {
    const prCore = cfg.torsoRadius * 0.24
    const px = ox * cfg.torsoRadius * 0.31
    const pz = oz * cfg.torsoDepth * 0.31
    if (pz > 0.04 && Math.abs(px) < cfg.socketRadius * 1.08) continue
    const pos = new THREE.Vector3(px, barrelYStart + barrelYSpan * 0.5, pz)
    torsoCol.add(prCore, barrelYSpan * 0.64, pos, UP, 0.36, 0, 0)
  }

  // Compact honeycomb barrel: short radial hex columns packed tightly along the barrel surface normal.
  const tiers = Math.max(7, Math.round(barrelYSpan / (meanTorsoR * 1.48)) + 1)
  const tierIdealCounts: number[] = []
  let idealSum = 0
  for (let ti = 0; ti < tiers; ti++) {
    const v = tiers > 1 ? ti / (tiers - 1) : 0.5
    const sc = barrelScale(v)
    const rx = cfg.torsoRadius * sc
    const rz = cfg.torsoDepth * sc
    const perim = Math.PI * 2 * Math.sqrt(0.5 * (rx * rx + rz * rz))
    const ideal = Math.max(10, Math.round(perim / (meanTorsoR * 1.62)))
    tierIdealCounts.push(ideal)
    idealSum += ideal
  }

  const countScale = idealSum > 0 ? cfg.torsoColumns / idealSum : 1
  for (let ti = 0; ti < tiers; ti++) {
    const v = tiers > 1 ? ti / (tiers - 1) : 0.5
    const y = barrelYStart + v * barrelYSpan
    const sc = barrelScale(v)
    const rx = cfg.torsoRadius * sc
    const rz = cfg.torsoDepth * sc
    const dv = 0.02
    const dScaleDy = (barrelScale(Math.min(1, v + dv)) - barrelScale(Math.max(0, v - dv))) / (2 * dv * barrelYSpan)
    const dRxDy = cfg.torsoRadius * dScaleDy
    const dRzDy = cfg.torsoDepth * dScaleDy

    const rowCount = Math.max(10, Math.round(tierIdealCounts[ti] * countScale))
    const phase = (ti % 2) * (Math.PI / rowCount)

    for (let i = 0; i < rowCount; i++) {
      const a = (i / rowCount) * Math.PI * 2 + phase
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const px = ca * rx
      const pz = sa * rz

      const pr = lerpRange(cfg.torsoRadiusRange, rnd())
      const distToSocket = Math.hypot(px, y - socketLocalY)
      // Leave a clean circular opening for the chest lens socket with no prisms crossing it.
      if (sa > 0.1 && distToSocket < cfg.socketRadius + pr * 1.15) continue

      // True outward surface normal of the elliptical barrel.
      const nxRaw = ca / Math.max(rx, 1e-4)
      const nzRaw = sa / Math.max(rz, 1e-4)
      const nXZLen = Math.hypot(nxRaw, nzRaw) || 1
      const nx = nxRaw / nXZLen
      const nz = nzRaw / nXZLen
      const ny = -(nx * dRxDy * ca + nz * dRzDy * sa)
      const outDir = new THREE.Vector3(nx, ny, nz).normalize()

      const len = cfg.torsoRadius * (0.18 + rnd() * 0.1)
      const stepOffset = (rnd() - 0.5) * 0.05
      const pos = new THREE.Vector3(px, y, pz).addScaledVector(outDir, stepOffset - len * 0.5)
      torsoCol.add(pr, len, pos, outDir, 1.0, 0.25, 0)
    }
  }

  // Upper shoulder/trapezius cap ring closing the top of the barrel around the neck.
  const topCapCount = 12
  const topCapRx = cfg.torsoRadius * 0.54
  const topCapRz = cfg.torsoDepth * 0.54
  for (let i = 0; i < topCapCount; i++) {
    const a = (i / topCapCount) * Math.PI * 2
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const pr = lerpRange(cfg.torsoRadiusRange, rnd()) * 0.95
    const len = cfg.torsoRadius * (0.18 + rnd() * 0.06)
    const outDir = new THREE.Vector3(ca * 0.35, 1, sa * 0.35).normalize()
    const stepOffset = (rnd() - 0.5) * 0.03
    const pos = new THREE.Vector3(ca * topCapRx, torsoH - 0.03 * sY, sa * topCapRz).addScaledVector(
      outDir,
      stepOffset - len * 0.5,
    )
    torsoCol.add(pr, len, pos, outDir, 1.02, 0.25, 0)
  }

  // Dark recessed backing plate inside the circular chest socket.
  const backingLen = 0.08
  const backingZ = socketZ - cfg.socketDepth - backingLen * 0.5
  for (const [ox, oy] of hexRingOffsets(7, cfg.socketRadius * 0.48)) {
    const pr = cfg.socketRadius * 0.38
    const pos = new THREE.Vector3(ox, socketLocalY + oy, backingZ)
    torsoCol.add(pr, backingLen, pos, new THREE.Vector3(0, 0, 1), 0.32, 0, 0)
  }

  // Raised bezel ring of short column ends cleanly framing the circular chest socket.
  const rimCount = 16
  for (let i = 0; i < rimCount; i++) {
    const a = (i / rimCount) * Math.PI * 2
    const pr = meanTorsoR * 0.82
    const rimR = cfg.socketRadius + pr * 0.96
    const rx = Math.cos(a) * rimR
    const ry = socketLocalY + Math.sin(a) * rimR
    const len = 0.14 + (rnd() - 0.5) * 0.025
    const outerZ = socketZ + 0.045 + (rnd() - 0.5) * 0.02
    const dir = new THREE.Vector3(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 1).normalize()
    const pos = new THREE.Vector3(rx, ry, outerZ).addScaledVector(dir, -len * 0.5)
    torsoCol.add(pr, len, pos, dir, 1.12, 0.2, 0)
  }

  const torsoMesh = torsoCol.merge(material, 'torso-mesh')
  torso.add(torsoMesh)

  // Waist rune band anchor (local to torso).
  bands.push({
    part: 'torso',
    position: new THREE.Vector3(0, 0.12 * sY, 0),
    axis: new THREE.Vector3(0, 1, 0),
    radius: waistRx * 1.02,
  })

  // --- Head (pivoted at neck base; cluster of upright chamfered hex columns) ---
  const head = new THREE.Group()
  head.name = 'head'
  head.position.set(0, torsoH, 0.02)
  torso.add(head)

  const headCol = createCollector(rnd, cfg, geometries)
  const meanHeadR = (cfg.headRadius[0] + cfg.headRadius[1]) * 0.5
  const headOffsets = hexRingOffsets(cfg.headColumns, meanHeadR * 1.72)
  const headH = cfg.headHeight * sY
  for (let i = 0; i < headOffsets.length; i++) {
    const [ox, oz] = headOffsets[i]
    const pr = lerpRange(cfg.headRadius, rnd())
    const isCentre = i === 0
    const isFront = oz > meanHeadR * 0.8
    const len = headH * (isCentre ? 1.06 : isFront ? 0.92 : 0.98)
    const yBase = -0.04 * sY
    const pos = new THREE.Vector3(ox, yBase + len * 0.5, oz)
    headCol.add(pr, len, pos, UP, isFront ? 0.9 : 1.04, 0.35)
  }

  const headMesh = headCol.merge(material, 'head-mesh')
  head.add(headMesh)

  // Neck rune band anchor (local to head).
  bands.push({
    part: 'head',
    position: new THREE.Vector3(0, 0.05 * sY, 0),
    axis: new THREE.Vector3(0, 1, 0),
    radius: meanHeadR * 3.1,
  })

  // --- Arms, Forearms (elbow pivot), and Raised Fists ---
  const buildArm = (side: -1 | 1): { arm: THREE.Group; fist: THREE.Group } => {
    const armName = side < 0 ? 'armL' : 'armR'
    const elbowName = side < 0 ? 'elbowL' : 'elbowR'
    const fistName = side < 0 ? 'fistL' : 'fistR'

    const arm = new THREE.Group()
    arm.name = armName
    arm.position.set(side * shoulderX, shoulderYLocal, 0)
    torso.add(arm)

    const elbowOffset = new THREE.Vector3(side * 0.21, -0.34 * sY, 0.06)
    const wristOffset = new THREE.Vector3(side * 0.07, 0.36 * sY, 0.14)

    // Compact dome of short column-end shoulder caps + thick tightly packed upper arm bundle.
    const upperCol = createCollector(rnd, cfg, geometries)
    const capCenter = new THREE.Vector3(side * -0.02, 0.02 * sY, 0)
    const capAxis = new THREE.Vector3(side * 0.72, 0.68, 0.12).normalize()
    const capU = new THREE.Vector3().crossVectors(UP, capAxis).normalize()
    const capV = new THREE.Vector3().crossVectors(capAxis, capU).normalize()
    const capR = 0.21

    const addShoulderCapPrism = (dir: THREE.Vector3) => {
      const pr = lerpRange(cfg.armRadius, rnd()) * 0.96
      const len = 0.11 + rnd() * 0.03
      const outerDist = capR + (rnd() - 0.5) * 0.04
      const pos = capCenter.clone().addScaledVector(dir, outerDist - len * 0.5)
      upperCol.add(pr, len, pos, dir, 1.05, 0.2, 0)
    }

    addShoulderCapPrism(capAxis)
    const innerCapCount = Math.min(6, Math.max(0, cfg.shoulderColumns - 1))
    const outerCapCount = Math.max(0, cfg.shoulderColumns - 1 - innerCapCount)
    for (let i = 0; i < innerCapCount; i++) {
      const a = (i / innerCapCount) * Math.PI * 2
      const theta = 0.44
      const dir = capAxis
        .clone()
        .multiplyScalar(Math.cos(theta))
        .addScaledVector(capU, Math.cos(a) * Math.sin(theta))
        .addScaledVector(capV, Math.sin(a) * Math.sin(theta))
        .normalize()
      addShoulderCapPrism(dir)
    }
    for (let i = 0; i < outerCapCount; i++) {
      const a = ((i + 0.5) / outerCapCount) * Math.PI * 2
      const theta = 0.84
      const dir = capAxis
        .clone()
        .multiplyScalar(Math.cos(theta))
        .addScaledVector(capU, Math.cos(a) * Math.sin(theta))
        .addScaledVector(capV, Math.sin(a) * Math.sin(theta))
        .normalize()
      addShoulderCapPrism(dir)
    }

    const upperStart = new THREE.Vector3(0, 0.02 * sY, 0)
    addBundle(upperCol, rnd, upperStart, elbowOffset, cfg.upperArmColumns, cfg.armRadius, 0.22, 1.0, 1.0, true)
    arm.add(upperCol.merge(material, `${armName}-mesh`))

    // Elbow pivot + thick tightly packed forearm bundle.
    const elbow = new THREE.Group()
    elbow.name = elbowName
    elbow.position.copy(elbowOffset)
    arm.add(elbow)

    const foreCol = createCollector(rnd, cfg, geometries)
    const foreStart = new THREE.Vector3(-side * 0.02, -0.06 * sY, -0.02)
    addBundle(foreCol, rnd, foreStart, wristOffset, cfg.forearmColumns, cfg.armRadius, 0.23, 1.0, 1.0, true)
    elbow.add(foreCol.merge(material, `${elbowName}-mesh`))

    // Wrist pivot + huge raised fist of stacked horizontal hex columns.
    const fist = new THREE.Group()
    fist.name = fistName
    fist.position.copy(wristOffset)
    elbow.add(fist)

    const fistCol = createCollector(rnd, cfg, geometries)
    const fingerCount = Math.max(4, Math.min(cfg.fistColumns - 1, 5))
    const extraCount = Math.max(0, cfg.fistColumns - fingerCount)
    const fingerDir = new THREE.Vector3(side * 0.92, 0.08, -0.36).normalize()

    for (let i = 0; i < fingerCount; i++) {
      const frac = fingerCount > 1 ? i / (fingerCount - 1) : 0.5
      const pr = lerpRange(cfg.fistRadius, rnd())
      const len = 0.32 + (1 - Math.abs(frac - 0.5) * 0.4) * 0.08
      const pos = new THREE.Vector3(
        side * (0.04 + Math.sin(frac * Math.PI) * 0.03),
        (0.08 + frac * 0.34) * sY,
        0.04 + (0.5 - frac) * 0.03,
      )
      fistCol.add(pr, len, pos, fingerDir, 1.04, 0.4)
    }

    // Thumb and heavy knuckle/palm backing columns.
    for (let i = 0; i < extraCount; i++) {
      const pr = lerpRange(cfg.fistRadius, rnd()) * 1.05
      const isThumb = i === 0
      const len = isThumb ? 0.24 : 0.3
      const pos = isThumb
        ? new THREE.Vector3(-side * 0.06, 0.16 * sY, 0.12)
        : new THREE.Vector3(side * 0.02, 0.22 * sY, -0.08)
      const dir = isThumb
        ? new THREE.Vector3(-side * 0.35, 0.78, 0.52).normalize()
        : new THREE.Vector3(side * 0.25, 0.94, -0.22).normalize()
      fistCol.add(pr, len, pos, dir, 0.96, 0.4)
    }

    fist.add(fistCol.merge(material, `${fistName}-mesh`))

    // Upper arm and forearm anchors (local to arm), wrist anchor (local to fist).
    const upperAxis = elbowOffset.clone().sub(upperStart).normalize()
    const foreAxis = wristOffset.clone().sub(foreStart).normalize()
    bands.push({
      part: armName,
      position: upperStart.clone().lerp(elbowOffset, 0.55),
      axis: upperAxis,
      radius: 0.23,
    })
    bands.push({
      part: armName,
      position: elbowOffset.clone().addScaledVector(wristOffset, 0.5),
      axis: foreAxis,
      radius: 0.24,
    })
    bands.push({
      part: fistName,
      position: new THREE.Vector3(0, -0.02 * sY, 0),
      axis: foreAxis,
      radius: 0.24,
    })

    return { arm, fist }
  }

  const { arm: armL, fist: fistL } = buildArm(-1)
  const { arm: armR, fist: fistR } = buildArm(1)

  const parts: WardenParts = {
    root,
    torso,
    head,
    armL,
    armR,
    fistL,
    fistR,
    legL,
    legR,
  }

  const anchors = {
    lens: {
      position: new THREE.Vector3(0, cfg.socketHeight * sY, socketZ),
      normal: new THREE.Vector3(0, 0, 1),
      radius: cfg.socketRadius,
    },
    bands,
  }

  const baseTorsoY = torso.position.y
  const swayAmpRad = THREE.MathUtils.degToRad(cfg.swayAmpDeg)
  const omega = (Math.PI * 2) / Math.max(0.1, cfg.swayPeriod)
  let disposed = false

  const update = (nowSec: number, reducedMotion: boolean): void => {
    if (disposed || reducedMotion) return
    const phase = nowSec * omega
    torso.rotation.z = Math.sin(phase) * swayAmpRad
    torso.rotation.y = Math.sin(phase * 0.5) * swayAmpRad * 0.55
    torso.position.y = baseTorsoY + Math.sin(phase * 2) * cfg.bobAmp
    armL.rotation.z = Math.sin(phase + 0.4) * swayAmpRad * 1.1
    armR.rotation.z = -Math.sin(phase + 0.9) * swayAmpRad * 1.1
    armL.rotation.x = Math.sin(phase * 0.7) * swayAmpRad * 0.45
    armR.rotation.x = Math.sin(phase * 0.7 + 0.5) * swayAmpRad * 0.45
    head.rotation.y = -Math.sin(phase * 0.5) * swayAmpRad * 0.4
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (const g of geometries) g.dispose()
    geometries.length = 0
    material.dispose()
  }

  return { group, parts, anchors, update, dispose }
}
