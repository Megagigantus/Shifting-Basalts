// The Tessellated Warden: code-built 3D basalt column figure in the silhouette
// of its portrait, with joint pivots, gold-veined Archive rune bands, cracked chest
// meadow lens, and slow idle sway.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { artUrl } from '../../art'
import map3dData from '../../data/map-3d.json'
import { inscriptionFor, runeMask } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

export type Vec3Tuple = [number, number, number]

export type WardenMoveKind = 'slam' | 'stamp' | 'pull' | 'brace'

export interface WardenSlamMotion {
  duration: number
  windupShare: number
  strikeShare: number
  holdShare: number
  windupTorsoLeanDeg: number
  windupTorsoTwistDeg: number
  windupArmPitchDeg: number
  windupFistPitchDeg: number
  strikeTorsoLeanDeg: number
  strikeTorsoTwistDeg: number
  strikeArmPitchDeg: number
  strikeArmInwardDeg: number
  strikeFistPitchDeg: number
  offArmCounterPitchDeg: number
  headPitchDeg: number
  bandGlowBoost: number
}

export interface WardenStampMotion {
  duration: number
  liftShare: number
  slamShare: number
  holdShare: number
  legLiftPitchDeg: number
  legLiftOutDeg: number
  torsoLeanBackDeg: number
  torsoTiltDeg: number
  impactDrop: number
  armClenchPitchDeg: number
  armClenchInwardDeg: number
  fistClenchDeg: number
  bandGlowBoost: number
}

export interface WardenPullMotion {
  duration: number
  reachShare: number
  drawShare: number
  holdShare: number
  reachTorsoLeanDeg: number
  reachArmPitchDeg: number
  reachArmInwardDeg: number
  reachFistPitchDeg: number
  drawTorsoLeanDeg: number
  drawArmPitchDeg: number
  drawArmInwardDeg: number
  drawFistPitchDeg: number
  bandGlowBoost: number
}

export interface WardenBraceMotion {
  duration: number
  downShare: number
  holdShare: number
  legPitchDeg: number
  legOutDeg: number
  torsoSink: number
  torsoLeanDeg: number
  headPitchDeg: number
  armSpreadDeg: number
  armPitchDeg: number
  fistPitchDeg: number
  bandGlowBoost: number
}

export interface WardenMotionsConfig {
  slam: WardenSlamMotion
  stamp: WardenStampMotion
  pull: WardenPullMotion
  brace: WardenBraceMotion
}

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
  bandHeight: number
  bandRadiusOffset: number
  bandThickness: number
  bandTexture: [number, number]
  bandStroke: number
  bandMetalColor: Vec3Tuple
  bandMetalness: number
  bandRoughness: number
  bandRuneColor: Vec3Tuple
  bandGlow: [number, number]
  /** Fraction of the rune glow shared by the whole band (not just the script), so it reads as a gold ring on dark stone. */
  bandBaseGlow: number
  bandPulsePeriod: number
  bandPulseStagger: number
  lensRadiusScale: number
  lensBulge: number
  lensDepthOffset: number
  lensCrop: [number, number, number, number]
  lensFallbackSky: Vec3Tuple
  lensFallbackMeadow: Vec3Tuple
  lensRestGlow: number
  lensFlareGlow: number
  lensEmissiveColor: Vec3Tuple
  lensCrackColor: Vec3Tuple
  lensCrackGlow: number
  lensCrackFlareGlow: number
  lensSheenStrength: number
  lensCrackTextureSize: number
  lensGlowColor: Vec3Tuple
  lensGlowOpacity: number
  lensGlowScale: number
  /** Opacity of the lens's soft halo at rest (it grows with a flare), so the meadow reads as a bright spot at play distance. */
  lensRestHalo: number
  /** Multiplier on the stone colour: a slightly lighter body that separates from the dark wall. */
  bodyTone: number
  /** Cool rim light on the body's silhouette edges: linear colour, strength, and the fresnel power (higher = thinner rim). */
  rimColor: Vec3Tuple
  rimStrength: number
  rimPower: number
  bloodiedCrackWidth: number
  bloodiedFlareSeconds: number
  bloodiedFlarePeak: number
  bloodiedFlareRiseShare: number
  reducedMoveGlowBoost: number
  moves: Record<string, WardenMoveKind>
  motions: WardenMotionsConfig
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

export interface WardenLensHandle {
  setCrackWidth(scale: number): void
  flare(strength: number): void
}

export interface WardenOptions {
  onLoad?: () => void
}

export interface WardenBody {
  group: THREE.Group
  parts: WardenParts
  anchors: {
    lens: WardenLensAnchor
    bands: WardenBandAnchor[]
  }
  lens: WardenLensHandle
  playMove(
    motion: WardenMoveKind | string,
    targetWorld: THREE.Vector3 | readonly [number, number, number] | null,
    nowSec: number,
  ): void
  update(nowSec: number, reducedMotion: boolean): boolean
  dispose(): void
}

const HEX_SIDES = 6
const UP = new THREE.Vector3(0, 1, 0)
const BASE_REF_HEIGHT = 2.6
const BAND_RADIAL_SEGMENTS = 32
const LENS_RADIAL_SEGMENTS = 32
const LENS_RING_SEGMENTS = 6
const FALLBACK_TEX_SIZE = 64
const GLOW_TEX_SIZE = 64
const CRACK_Z_OFFSET = 0.004
const GLOW_Z_OFFSET = 0.025
const RUNE_GROOVE_THRESHOLD = 0.45
const RUNE_CORE_THRESHOLD = RUNE_GROOVE_THRESHOLD * 0.4

function linearColor(rgb: readonly [number, number, number]): THREE.Color {
  return new THREE.Color(rgb[0], rgb[1], rgb[2])
}

function linearChannelToSrgbByte(c: number): number {
  const clamped = Math.max(0, Math.min(1, c))
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(srgb * 255)))
}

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

/** Build one non-indexed cylindrical strap ring centered at (0, 0, 0) along +Y, bound to `bandIndex`. */
function makeBandRingGeometry(
  innerR: number,
  outerR: number,
  height: number,
  bandIndex: number,
  heightFrac: number,
): THREE.BufferGeometry {
  const halfH = height * 0.5
  const segs = BAND_RADIAL_SEGMENTS
  const pos: number[] = []
  const norm: number[] = []
  const uvs: number[] = []

  const pushTri = (
    ax: number, ay: number, az: number, anx: number, any: number, anz: number, au: number, av: number,
    bx: number, by: number, bz: number, bnx: number, bny: number, bnz: number, bu: number, bv: number,
    cx: number, cy: number, cz: number, cnx: number, cny: number, cnz: number, cu: number, cv: number,
  ) => {
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    norm.push(anx, any, anz, bnx, bny, bnz, cnx, cny, cnz)
    uvs.push(au, av, bu, bv, cu, cv)
  }

  for (let s = 0; s < segs; s++) {
    const u0 = s / segs
    const u1 = (s + 1) / segs
    const a0 = -Math.PI + u0 * Math.PI * 2
    const a1 = -Math.PI + u1 * Math.PI * 2
    const s0 = Math.sin(a0)
    const c0 = Math.cos(a0)
    const s1 = Math.sin(a1)
    const c1 = Math.cos(a1)

    const ox0 = s0 * outerR
    const oz0 = c0 * outerR
    const ox1 = s1 * outerR
    const oz1 = c1 * outerR
    const ix0 = s0 * innerR
    const iz0 = c0 * innerR
    const ix1 = s1 * innerR
    const iz1 = c1 * innerR

    // Outer face: rune inscription UV with v = 0 at top (+halfH), 1 at bottom (-halfH).
    pushTri(
      ox0, halfH, oz0, s0, 0, c0, u0, 0,
      ox0, -halfH, oz0, s0, 0, c0, u0, 1,
      ox1, halfH, oz1, s1, 0, c1, u1, 0,
    )
    pushTri(
      ox0, -halfH, oz0, s0, 0, c0, u0, 1,
      ox1, -halfH, oz1, s1, 0, c1, u1, 1,
      ox1, halfH, oz1, s1, 0, c1, u1, 0,
    )

    // Inner face, top rim, and bottom rim: bare bronze-gold metal (negative v).
    pushTri(
      ix0, halfH, iz0, -s0, 0, -c0, 0, -1,
      ix1, halfH, iz1, -s1, 0, -c1, 0, -1,
      ix0, -halfH, iz0, -s0, 0, -c0, 0, -1,
    )
    pushTri(
      ix0, -halfH, iz0, -s0, 0, -c0, 0, -1,
      ix1, halfH, iz1, -s1, 0, -c1, 0, -1,
      ix1, -halfH, iz1, -s1, 0, -c1, 0, -1,
    )

    pushTri(
      ix0, halfH, iz0, 0, 1, 0, 0, -1,
      ox0, halfH, oz0, 0, 1, 0, 0, -1,
      ox1, halfH, oz1, 0, 1, 0, 0, -1,
    )
    pushTri(
      ix0, halfH, iz0, 0, 1, 0, 0, -1,
      ox1, halfH, oz1, 0, 1, 0, 0, -1,
      ix1, halfH, iz1, 0, 1, 0, 0, -1,
    )

    pushTri(
      ix0, -halfH, iz0, 0, -1, 0, 0, -1,
      ox1, -halfH, oz1, 0, -1, 0, 0, -1,
      ox0, -halfH, oz0, 0, -1, 0, 0, -1,
    )
    pushTri(
      ix0, -halfH, iz0, 0, -1, 0, 0, -1,
      ix1, -halfH, iz1, 0, -1, 0, 0, -1,
      ox1, -halfH, oz1, 0, -1, 0, 0, -1,
    )
  }

  const vertCount = pos.length / 3
  const skinIndices = new Uint16Array(vertCount * 4)
  const skinWeights = new Float32Array(vertCount * 4)
  const bandAttr = new Float32Array(vertCount * 2)
  for (let i = 0; i < vertCount; i++) {
    skinIndices[i * 4] = bandIndex
    skinWeights[i * 4] = 1
    bandAttr[i * 2] = bandIndex
    bandAttr[i * 2 + 1] = heightFrac
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4))
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4))
  geom.setAttribute('aBand', new THREE.Float32BufferAttribute(bandAttr, 2))
  return geom
}

interface BandUniforms {
  uRuneTex: THREE.IUniform<THREE.DataTexture>
  uRuneColor: THREE.IUniform<THREE.Vector3>
  uGlowMid: THREE.IUniform<number>
  uBaseGlow: THREE.IUniform<number>
  uGlowAmp: THREE.IUniform<number>
  uPulsePhase: THREE.IUniform<number>
  uPulseStagger: THREE.IUniform<number>
  uRowHeight: THREE.IUniform<number>
  uAtlasHeight: THREE.IUniform<number>
}

/** Build one skinned mesh for all Archive rune bands, with one Bone parented under each band's part. */
function buildRuneBands(
  seed: number,
  cfg: WardenConfig,
  group: THREE.Group,
  parts: WardenParts,
  bands: readonly WardenBandAnchor[],
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[],
): { bandUniforms: BandUniforms; skeleton: THREE.Skeleton } {
  const bandTexts = bands.map((_, i) => inscriptionFor(seed, i))
  const [texW, rowH] = cfg.bandTexture
  const rows = Math.max(1, bands.length)
  let atlasH = 1
  while (atlasH < rows * rowH) atlasH *= 2

  const atlasData = new Uint8Array(texW * atlasH)
  atlasData.fill(255)
  for (let i = 0; i < bands.length; i++) {
    const mask = runeMask(bandTexts[i], texW, rowH, cfg.bandStroke)
    atlasData.set(mask, i * rowH * texW)
  }

  const bandAtlasTex = new THREE.DataTexture(atlasData, texW, atlasH, THREE.RedFormat, THREE.UnsignedByteType)
  bandAtlasTex.minFilter = THREE.LinearFilter
  bandAtlasTex.magFilter = THREE.LinearFilter
  bandAtlasTex.generateMipmaps = false
  bandAtlasTex.wrapS = THREE.ClampToEdgeWrapping
  bandAtlasTex.wrapT = THREE.ClampToEdgeWrapping
  bandAtlasTex.flipY = false
  bandAtlasTex.needsUpdate = true
  textures.push(bandAtlasTex)

  const bones: THREE.Bone[] = []
  const axisDir = new THREE.Vector3()
  for (let i = 0; i < bands.length; i++) {
    const anchor = bands[i]
    const bone = new THREE.Bone()
    bone.name = `rune-band-${i}`
    bone.position.copy(anchor.position)
    axisDir.copy(anchor.axis)
    if (axisDir.lengthSq() < 1e-8) {
      axisDir.copy(UP)
    } else {
      axisDir.normalize()
    }
    bone.quaternion.setFromUnitVectors(UP, axisDir)
    bone.userData.bandIndex = i
    bone.userData.bandText = bandTexts[i]
    const partObj = parts[anchor.part as keyof WardenParts]
    partObj.add(bone)
    bones.push(bone)
  }

  group.updateMatrixWorld(true)
  const boneWorldPos = new THREE.Vector3()
  const boneYs: number[] = []
  let minY = Infinity
  let maxY = -Infinity
  for (const bone of bones) {
    boneWorldPos.setFromMatrixPosition(bone.matrixWorld)
    boneYs.push(boneWorldPos.y)
    if (boneWorldPos.y < minY) minY = boneWorldPos.y
    if (boneWorldPos.y > maxY) maxY = boneWorldPos.y
  }
  const ySpan = maxY - minY

  const ringGeos: THREE.BufferGeometry[] = []
  for (let i = 0; i < bands.length; i++) {
    const anchor = bands[i]
    const heightFrac = ySpan > 1e-5 ? (boneYs[i] - minY) / ySpan : 0
    const innerR = anchor.radius + cfg.bandRadiusOffset
    const outerR = innerR + cfg.bandThickness
    const ringGeom = makeBandRingGeometry(innerR, outerR, cfg.bandHeight, i, heightFrac)
    ringGeom.applyMatrix4(bones[i].matrixWorld)
    ringGeos.push(ringGeom)
  }

  const mergedBands = mergeGeometries(ringGeos, false)
  for (const g of ringGeos) g.dispose()
  if (!mergedBands) {
    throw new Error('Failed to merge Warden rune bands')
  }
  mergedBands.computeBoundingBox()
  mergedBands.computeBoundingSphere()
  geometries.push(mergedBands)

  const midGlow = (cfg.bandGlow[0] + cfg.bandGlow[1]) * 0.5
  const bandUniforms: BandUniforms = {
    uRuneTex: { value: bandAtlasTex },
    uRuneColor: { value: new THREE.Vector3(cfg.bandRuneColor[0], cfg.bandRuneColor[1], cfg.bandRuneColor[2]) },
    uGlowMid: { value: midGlow },
    uBaseGlow: { value: cfg.bandBaseGlow },
    uGlowAmp: { value: 0 },
    uPulsePhase: { value: 0 },
    uPulseStagger: { value: cfg.bandPulseStagger },
    uRowHeight: { value: rowH },
    uAtlasHeight: { value: atlasH },
  }

  const bandMat = new THREE.MeshStandardMaterial({
    color: linearColor(cfg.bandMetalColor),
    metalness: cfg.bandMetalness,
    roughness: cfg.bandRoughness,
  })
  bandMat.userData.uniforms = bandUniforms
  bandMat.customProgramCacheKey = () => 'warden-rune-band-v1'
  bandMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, bandUniforms)
    shader.vertexShader =
      /* glsl */ `attribute vec2 aBand;
varying vec2 vBandUv;
varying vec2 vBandMeta;
` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
  vBandUv = uv;
  vBandMeta = aBand;
`,
      )
    shader.fragmentShader =
      /* glsl */ `uniform sampler2D uRuneTex;
uniform vec3 uRuneColor;
uniform float uGlowMid;
uniform float uBaseGlow;
uniform float uGlowAmp;
uniform float uPulsePhase;
uniform float uPulseStagger;
uniform float uRowHeight;
uniform float uAtlasHeight;
varying vec2 vBandUv;
varying vec2 vBandMeta;
` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
  float vLocal = vBandUv.y;
  float bandRuneCore = 0.0;
  if (vLocal >= 0.0) {
    float bandIdx = floor(vBandMeta.x + 0.5);
    float padV = 0.5 / uRowHeight;
    float clampedV = clamp(vLocal, padV, 1.0 - padV);
    float atlasV = (bandIdx * uRowHeight + clampedV * uRowHeight) / uAtlasHeight;
    float runeDist = texture2D(uRuneTex, vec2(clamp(vBandUv.x, 0.0, 1.0), atlasV)).r;
    float runeFw = max(fwidth(runeDist), 1e-4);
    float grooveEdge0 = max(0.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} - runeFw);
    float grooveEdge1 = max(grooveEdge0 + 1e-4, min(1.0, ${RUNE_GROOVE_THRESHOLD.toFixed(2)} + runeFw));
    float runeGroove = 1.0 - smoothstep(grooveEdge0, grooveEdge1, runeDist);
    float coreEdge0 = max(0.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} - runeFw);
    float coreEdge1 = max(coreEdge0 + 1e-4, min(1.0, ${RUNE_CORE_THRESHOLD.toFixed(2)} + runeFw));
    bandRuneCore = 1.0 - smoothstep(coreEdge0, coreEdge1, runeDist);
    diffuseColor.rgb *= mix(1.0, 0.28, runeGroove);
    diffuseColor.rgb = mix(diffuseColor.rgb, uRuneColor * 0.65, bandRuneCore);
  }
`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
  float bandGlow = uGlowMid + uGlowAmp * sin(uPulsePhase - vBandMeta.y * uPulseStagger);
  totalEmissiveRadiance += uRuneColor * bandGlow * max(bandRuneCore, uBaseGlow * step(0.0, vLocal));
`,
        )
  }
  materials.push(bandMat)

  const skeleton = new THREE.Skeleton(bones)
  const bandMesh = new THREE.SkinnedMesh(mergedBands, bandMat)
  bandMesh.name = 'rune-bands'
  bandMesh.castShadow = false
  bandMesh.receiveShadow = true
  bandMesh.frustumCulled = false
  group.add(bandMesh)
  bandMesh.bind(skeleton)

  return { bandUniforms, skeleton }
}

/** Build a slightly convex circular disc facing +Z with UVs mapped into `[uMin, vMin, uMax, vMax]`. */
function makeConvexDiscGeometry(
  radius: number,
  bulge: number,
  uvRect: readonly [number, number, number, number],
): THREE.BufferGeometry {
  const [uMin, vMin, uMax, vMax] = uvRect
  const uMid = (uMin + uMax) * 0.5
  const vMid = (vMin + vMax) * 0.5
  const uSpan = (uMax - uMin) * 0.5
  const vSpan = (vMax - vMin) * 0.5

  const pos: number[] = []
  const uvs: number[] = []

  const pushVert = (nx: number, ny: number, frac: number) => {
    const z = bulge * (1 - frac * frac)
    pos.push(nx * radius, ny * radius, z)
    uvs.push(uMid + nx * uSpan, vMid + ny * vSpan)
  }

  for (let r = 0; r < LENS_RING_SEGMENTS; r++) {
    const f0 = r / LENS_RING_SEGMENTS
    const f1 = (r + 1) / LENS_RING_SEGMENTS
    for (let s = 0; s < LENS_RADIAL_SEGMENTS; s++) {
      const a0 = (s / LENS_RADIAL_SEGMENTS) * Math.PI * 2
      const a1 = ((s + 1) / LENS_RADIAL_SEGMENTS) * Math.PI * 2
      const c0 = Math.cos(a0)
      const s0 = Math.sin(a0)
      const c1 = Math.cos(a1)
      const s1 = Math.sin(a1)

      if (r === 0) {
        pushVert(0, 0, 0)
        pushVert(c0 * f1, s0 * f1, f1)
        pushVert(c1 * f1, s1 * f1, f1)
      } else {
        pushVert(c0 * f0, s0 * f0, f0)
        pushVert(c0 * f1, s0 * f1, f1)
        pushVert(c1 * f1, s1 * f1, f1)

        pushVert(c0 * f0, s0 * f0, f0)
        pushVert(c1 * f1, s1 * f1, f1)
        pushVert(c1 * f0, s1 * f0, f0)
      }
    }
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geom.computeVertexNormals()
  geom.computeBoundingBox()
  geom.computeBoundingSphere()
  return geom
}

/** Build a warm golden gradient fallback texture spanning the lens UV crop until the portrait loads. */
function makeFallbackLensTexture(
  sky: Vec3Tuple,
  meadow: Vec3Tuple,
  crop: readonly [number, number, number, number],
): THREE.DataTexture {
  const size = FALLBACK_TEX_SIZE
  const data = new Uint8Array(size * size * 4)
  const vMin = 1 - crop[3]
  const vMax = 1 - crop[1]
  const uCenter = (crop[0] + crop[2]) * 0.5
  const uHalf = Math.max(1e-4, (crop[2] - crop[0]) * 0.5)
  const vSpan = Math.max(1e-4, vMax - vMin)

  for (let row = 0; row < size; row++) {
    // flipY = true: row 0 is v = 0 (bottom), row size - 1 is v = 1 (top).
    const v = row / (size - 1)
    const t = Math.max(0, Math.min(1, (v - vMin) / vSpan))
    const grad = t * t * (3 - 2 * t)
    for (let col = 0; col < size; col++) {
      const u = col / (size - 1)
      const dx = (u - uCenter) / uHalf
      const dy = (t - 0.55) * 2
      const sunGlow = Math.max(0, 1 - Math.hypot(dx, dy)) * 0.14
      const r = meadow[0] + (sky[0] - meadow[0]) * grad + sunGlow
      const g = meadow[1] + (sky[1] - meadow[1]) * grad + sunGlow * 0.85
      const b = meadow[2] + (sky[2] - meadow[2]) * grad + sunGlow * 0.45
      const idx = (row * size + col) * 4
      data[idx] = linearChannelToSrgbByte(r)
      data[idx + 1] = linearChannelToSrgbByte(g)
      data[idx + 2] = linearChannelToSrgbByte(b)
      data[idx + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.flipY = true
  tex.needsUpdate = true
  return tex
}

/** Draw seeded radial fractures and concentric arcs from an off-centre impact point once per body. */
function makeCrackTexture(seed: number, size: number): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.Texture()
    tex.colorSpace = THREE.NoColorSpace
    return tex
  }

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    const tex = new THREE.Texture()
    tex.colorSpace = THREE.NoColorSpace
    return tex
  }

  const rnd = seeded((seed ^ 0x51f2c9a3) >>> 0)
  const impactAngle = rnd() * Math.PI * 2
  const impactDist = size * (0.14 + rnd() * 0.12)
  const ix = size * 0.5 + Math.cos(impactAngle) * impactDist
  const iy = size * 0.5 + Math.sin(impactAngle) * impactDist

  const rays: [number, number][][] = []
  const rayCount = 8 + Math.floor(rnd() * 4)
  for (let i = 0; i < rayCount; i++) {
    const baseAngle = (i / rayCount) * Math.PI * 2 + (rnd() - 0.5) * 0.35
    const segs = 3 + Math.floor(rnd() * 2)
    const maxLen = size * (0.38 + rnd() * 0.24)
    const pts: [number, number][] = [[ix, iy]]
    let angle = baseAngle
    for (let s = 1; s <= segs; s++) {
      angle += (rnd() - 0.5) * 0.36
      const r = (s / segs) * maxLen
      const px = pts[s - 1][0] + Math.cos(angle) * (r / segs)
      const py = pts[s - 1][1] + Math.sin(angle) * (r / segs)
      pts.push([px, py])
      if (s === 1 && rnd() < 0.45) {
        const branchAngle = angle + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.35)
        const branchLen = size * (0.12 + rnd() * 0.12)
        rays.push([
          [px, py],
          [px + Math.cos(branchAngle) * branchLen, py + Math.sin(branchAngle) * branchLen],
        ])
      }
    }
    rays.push(pts)
  }

  const arcs: { radius: number; start: number; end: number }[] = []
  const arcCount = 2 + Math.floor(rnd() * 2)
  for (let i = 0; i < arcCount; i++) {
    const radius = size * (0.12 + i * 0.1 + rnd() * 0.04)
    const start = rnd() * Math.PI * 2
    const span = 0.65 + rnd() * 0.9
    arcs.push({ radius, start, end: start + span })
  }

  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, size, size)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const passes: [number, string][] = [
    [Math.max(2, size * 0.042), '#262626'],
    [Math.max(1.5, size * 0.025), '#4d4d4d'],
    [Math.max(1, size * 0.014), '#8c8c8c'],
    [Math.max(0.8, size * 0.007), '#ffffff'],
  ]

  for (const [width, stroke] of passes) {
    ctx.lineWidth = width
    ctx.strokeStyle = stroke
    for (const pts of rays) {
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1])
      }
      ctx.stroke()
    }
    for (const arc of arcs) {
      ctx.beginPath()
      ctx.arc(ix, iy, arc.radius, arc.start, arc.end)
      ctx.stroke()
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.NoColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/** Build a soft radial glow texture for the chest lens flare sprite. */
function makeGlowSpriteTexture(): THREE.DataTexture {
  const size = GLOW_TEX_SIZE
  const data = new Uint8Array(size * size * 4)
  const half = (size - 1) * 0.5
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - half, y - half) / Math.max(1, half)
      const falloff = dist >= 1 ? 0 : Math.pow(1 - dist, 2.2)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = 255
      data[idx + 2] = 255
      data[idx + 3] = Math.round(falloff * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

interface ChestLensResult {
  lens: WardenLensHandle
  disposePortrait: () => void
}

function buildChestLens(
  seed: number,
  cfg: WardenConfig,
  torso: THREE.Object3D,
  socketLocalY: number,
  socketZ: number,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  textures: THREE.Texture[],
  isDisposed: () => boolean,
  onLoad?: () => void,
): ChestLensResult {
  const lensRadius = cfg.socketRadius * cfg.lensRadiusScale
  const [x0, y0, x1, y1] = cfg.lensCrop
  const lensUvRect: [number, number, number, number] = [x0, 1 - y1, x1, 1 - y0]
  const lensGeom = makeConvexDiscGeometry(lensRadius, cfg.lensBulge, lensUvRect)
  geometries.push(lensGeom)

  const fallbackTex = makeFallbackLensTexture(cfg.lensFallbackSky, cfg.lensFallbackMeadow, cfg.lensCrop)
  textures.push(fallbackTex)

  const lensMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(1, 1, 1),
    map: fallbackTex,
    emissive: linearColor(cfg.lensEmissiveColor),
    emissiveMap: fallbackTex,
    emissiveIntensity: cfg.lensRestGlow,
    roughness: 0.22,
    metalness: 0.05,
  })
  materials.push(lensMat)

  const lensZ = socketZ + cfg.lensDepthOffset
  const lensMesh = new THREE.Mesh(lensGeom, lensMat)
  lensMesh.name = 'chest-lens'
  lensMesh.position.set(0, socketLocalY, lensZ)
  lensMesh.castShadow = false
  lensMesh.receiveShadow = true
  torso.add(lensMesh)

  const crackGeom = makeConvexDiscGeometry(lensRadius, cfg.lensBulge, [0, 0, 1, 1])
  geometries.push(crackGeom)

  const crackTex = makeCrackTexture(seed, cfg.lensCrackTextureSize)
  textures.push(crackTex)

  const crackUniforms = {
    uCrackTex: { value: crackTex },
    uCrackWidth: { value: 1 },
    uCrackColor: { value: new THREE.Vector3(cfg.lensCrackColor[0], cfg.lensCrackColor[1], cfg.lensCrackColor[2]) },
    uCrackGlow: { value: cfg.lensCrackGlow },
    uSheenStrength: { value: cfg.lensSheenStrength },
  }

  const crackMat = new THREE.MeshStandardMaterial({
    color: linearColor(cfg.lensCrackColor),
    roughness: 0.14,
    metalness: 0.12,
    transparent: true,
    depthWrite: false,
  })
  crackMat.userData.uniforms = crackUniforms
  crackMat.customProgramCacheKey = () => 'warden-lens-cracks-v1'
  crackMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, crackUniforms)
    shader.vertexShader =
      /* glsl */ `varying vec2 vCrackUv;
` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
  vCrackUv = uv;
`,
      )
    shader.fragmentShader =
      /* glsl */ `uniform sampler2D uCrackTex;
uniform float uCrackWidth;
uniform vec3 uCrackColor;
uniform float uCrackGlow;
uniform float uSheenStrength;
varying vec2 vCrackUv;
` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
  float crackField = texture2D(uCrackTex, vCrackUv).r;
  float crackThresh = clamp(0.62 - (uCrackWidth - 1.0) * 0.24, 0.08, 0.92);
  float crackMask = smoothstep(crackThresh - 0.12, crackThresh + 0.08, crackField);
  float rimDist = clamp(length(vCrackUv - vec2(0.5)) * 2.0, 0.0, 1.0);
  float sheen = pow(rimDist, 2.0) * uSheenStrength;
  diffuseColor.rgb = uCrackColor;
  diffuseColor.a *= clamp(max(crackMask * 0.92, sheen), 0.0, 1.0);
`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
  totalEmissiveRadiance += uCrackColor * uCrackGlow * crackMask;
`,
        )
  }
  materials.push(crackMat)

  const crackMesh = new THREE.Mesh(crackGeom, crackMat)
  crackMesh.name = 'chest-lens-cracks'
  crackMesh.position.set(0, socketLocalY, lensZ + CRACK_Z_OFFSET)
  crackMesh.castShadow = false
  crackMesh.receiveShadow = false
  crackMesh.userData.noGBuffer = true
  torso.add(crackMesh)

  const glowTex = makeGlowSpriteTexture()
  textures.push(glowTex)

  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: linearColor(cfg.lensGlowColor),
    transparent: true,
    opacity: cfg.lensRestHalo,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true,
  })
  materials.push(glowMat)

  const baseGlowScale = cfg.socketRadius * cfg.lensGlowScale
  const glowSprite = new THREE.Sprite(glowMat)
  glowSprite.name = 'chest-lens-glow'
  glowSprite.position.set(0, socketLocalY, lensZ + cfg.lensBulge + GLOW_Z_OFFSET)
  glowSprite.scale.set(baseGlowScale, baseGlowScale, 1)
  glowSprite.visible = cfg.lensRestHalo > 0
  glowSprite.userData.noGBuffer = true
  torso.add(glowSprite)

  let portraitTex: THREE.Texture | null = null
  const portraitUrl = artUrl('bosses', 'tessellated-warden')
  if (portraitUrl && typeof document !== 'undefined') {
    const loader = new THREE.TextureLoader()
    const pendingTex = loader.load(
      portraitUrl,
      (loaded) => {
        if (isDisposed()) {
          loaded.dispose()
          return
        }
        loaded.colorSpace = THREE.SRGBColorSpace
        loaded.wrapS = THREE.ClampToEdgeWrapping
        loaded.wrapT = THREE.ClampToEdgeWrapping
        loaded.needsUpdate = true
        portraitTex = loaded
        lensMat.map = loaded
        lensMat.emissiveMap = loaded
        lensMat.needsUpdate = true
        onLoad?.()
      },
      undefined,
      () => {
        if (isDisposed()) return
        pendingTex.dispose()
        if (portraitTex === pendingTex) portraitTex = null
        onLoad?.()
      },
    )
    portraitTex = pendingTex
  }

  const lens: WardenLensHandle = {
    setCrackWidth(scale: number) {
      if (isDisposed()) return
      const clamped = Number.isFinite(scale) ? Math.max(0.1, scale) : 1
      crackUniforms.uCrackWidth.value = clamped
    },
    flare(strength: number) {
      if (isDisposed()) return
      const s = Number.isFinite(strength) ? Math.max(0, strength) : 0
      lensMat.emissiveIntensity = cfg.lensRestGlow + s * cfg.lensFlareGlow
      crackUniforms.uCrackGlow.value = cfg.lensCrackGlow + s * cfg.lensCrackFlareGlow
      if (s > 0) {
        glowSprite.visible = true
        glowMat.opacity = Math.min(1, cfg.lensRestHalo + s * cfg.lensGlowOpacity)
        const sc = baseGlowScale * (0.85 + 0.3 * Math.min(2, s))
        glowSprite.scale.set(sc, sc, 1)
      } else {
        glowSprite.visible = cfg.lensRestHalo > 0
        glowMat.opacity = cfg.lensRestHalo
        glowSprite.scale.set(baseGlowScale, baseGlowScale, 1)
      }
    },
  }

  return {
    lens,
    disposePortrait() {
      if (portraitTex) {
        portraitTex.dispose()
        portraitTex = null
      }
    },
  }
}

/**
 * Build the Tessellated Warden's 3D basalt column body deterministically from `seed`.
 * Feet rest on y = 0 of the returned group; the chest lens socket faces +Z.
 */
export function buildWarden(seed: number, cfg: WardenConfig = WARDEN, opts?: WardenOptions): WardenBody {
  const rnd = seeded(seed >>> 0)
  const sY = cfg.height / BASE_REF_HEIGHT
  const geometries: THREE.BufferGeometry[] = []
  const materials: THREE.Material[] = []
  const textures: THREE.Texture[] = []

  const material = makeBasaltMaterial()
  material.vertexColors = true
  material.roughness = 0.86
  material.metalness = 0.05
  material.color.multiplyScalar(cfg.bodyTone)
  // A cool fresnel rim on the silhouette edges, added to the basalt shader, so the dark body separates from the dark wall.
  const basaltCompile = material.onBeforeCompile
  const rimUniforms = {
    uWardenRimColor: { value: new THREE.Vector3(cfg.rimColor[0], cfg.rimColor[1], cfg.rimColor[2]) },
    uWardenRimStrength: { value: cfg.rimStrength },
    uWardenRimPower: { value: cfg.rimPower },
  }
  material.userData.uniforms = rimUniforms
  material.customProgramCacheKey = () => 'basalt-lintel-stone-v1-warden-rim'
  material.onBeforeCompile = (shader, renderer) => {
    basaltCompile.call(material, shader, renderer)
    Object.assign(shader.uniforms, rimUniforms)
    shader.fragmentShader =
      /* glsl */ `uniform vec3 uWardenRimColor;
uniform float uWardenRimStrength;
uniform float uWardenRimPower;
` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
  float wardenRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), uWardenRimPower);
  totalEmissiveRadiance += uWardenRimColor * uWardenRimStrength * wardenRim;
`,
      )
  }
  materials.push(material)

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

  let disposed = false
  const isDisposed = () => disposed

  const { bandUniforms, skeleton } = buildRuneBands(
    seed,
    cfg,
    group,
    parts,
    bands,
    geometries,
    materials,
    textures,
  )
  const { lens, disposePortrait } = buildChestLens(
    seed,
    cfg,
    torso,
    socketLocalY,
    socketZ,
    geometries,
    materials,
    textures,
    isDisposed,
    opts?.onLoad,
  )

  const baseTorsoY = torso.position.y
  const swayAmpRad = THREE.MathUtils.degToRad(cfg.swayAmpDeg)
  const omega = (Math.PI * 2) / Math.max(0.1, cfg.swayPeriod)
  const bandGlowMid = (cfg.bandGlow[0] + cfg.bandGlow[1]) * 0.5
  const bandGlowAmp = (cfg.bandGlow[1] - cfg.bandGlow[0]) * 0.5
  const bandOmega = (Math.PI * 2) / Math.max(0.1, cfg.bandPulsePeriod)
  const deg = THREE.MathUtils.degToRad

  interface ActiveMove {
    kind: WardenMoveKind
    startSec: number
    duration: number
    slamSide: -1 | 1
    aimYaw: number
  }
  let activeMove: ActiveMove | null = null
  const tmpTarget = new THREE.Vector3()

  const smooth01 = (u: number): number => {
    const c = Math.max(0, Math.min(1, u))
    return c * c * (3 - 2 * c)
  }

  const key4 = (u: number, t1: number, t2: number, t3: number, v1: number, v2: number, v3: number): number => {
    if (u <= t1) return v1 * smooth01(u / Math.max(1e-4, t1))
    if (u <= t2) return v1 + (v2 - v1) * smooth01((u - t1) / Math.max(1e-4, t2 - t1))
    if (u <= t3) return v2 + (v3 - v2) * smooth01((u - t2) / Math.max(1e-4, t3 - t2))
    return v3 * (1 - smooth01((u - t3) / Math.max(1e-4, 1 - t3)))
  }

  const key3 = (u: number, t1: number, t2: number, v1: number, v2: number): number => {
    if (u <= t1) return v1 * smooth01(u / Math.max(1e-4, t1))
    if (u <= t2) return v1 + (v2 - v1) * smooth01((u - t1) / Math.max(1e-4, t2 - t1))
    return v2 * (1 - smooth01((u - t2) / Math.max(1e-4, 1 - t2)))
  }

  const playMove = (
    motion: WardenMoveKind | string,
    targetWorld: THREE.Vector3 | readonly [number, number, number] | null,
    nowSec: number,
  ): void => {
    if (disposed || !Object.hasOwn(cfg.motions, motion)) return
    const kind = motion as WardenMoveKind
    const mCfg = cfg.motions[kind]
    let slamSide: -1 | 1 = 1
    let aimYaw = 0
    if (kind === 'slam' && targetWorld !== null) {
      if (targetWorld instanceof THREE.Vector3) {
        tmpTarget.copy(targetWorld)
      } else {
        tmpTarget.set(targetWorld[0], targetWorld[1], targetWorld[2])
      }
      group.updateMatrixWorld(true)
      group.worldToLocal(tmpTarget)
      slamSide = tmpTarget.x < 0 ? -1 : 1
      aimYaw = Math.max(-0.5, Math.min(0.5, Math.atan2(tmpTarget.x, Math.max(0.5, tmpTarget.z))))
    }
    activeMove = {
      kind,
      startSec: Number.isFinite(nowSec) ? nowSec : 0,
      duration: Math.max(0.05, mCfg.duration),
      slamSide,
      aimYaw,
    }
  }

  const resetJoints = (): void => {
    root.position.set(0, 0, 0)
    root.rotation.set(0, 0, 0)
    torso.position.y = baseTorsoY
    torso.rotation.set(0, 0, 0)
    head.rotation.set(0, 0, 0)
    armL.rotation.set(0, 0, 0)
    armR.rotation.set(0, 0, 0)
    fistL.rotation.set(0, 0, 0)
    fistR.rotation.set(0, 0, 0)
    legL.rotation.set(0, 0, 0)
    legR.rotation.set(0, 0, 0)
  }

  const update = (nowSec: number, reducedMotion: boolean): boolean => {
    if (disposed) return false

    if (activeMove && nowSec - activeMove.startSec >= activeMove.duration) {
      activeMove = null
    }

    if (reducedMotion) {
      resetJoints()
      bandUniforms.uGlowAmp.value = 0
      if (activeMove) {
        const u = Math.max(0, Math.min(1, (nowSec - activeMove.startSec) / activeMove.duration))
        const boost = Math.max(cfg.motions[activeMove.kind].bandGlowBoost, cfg.reducedMoveGlowBoost)
        bandUniforms.uGlowMid.value = bandGlowMid + boost * Math.pow(Math.sin(Math.PI * u), 0.65)
        return true
      }
      bandUniforms.uGlowMid.value = bandGlowMid
      return false
    }

    const phase = nowSec * omega
    let rootY = 0
    let torsoX = 0
    let torsoY = Math.sin(phase * 0.5) * swayAmpRad * 0.55
    let torsoZ = Math.sin(phase) * swayAmpRad
    let torsoPosY = baseTorsoY + Math.sin(phase * 2) * cfg.bobAmp
    let headX = 0
    const headY = -Math.sin(phase * 0.5) * swayAmpRad * 0.4
    let armLX = Math.sin(phase * 0.7) * swayAmpRad * 0.45
    let armLZ = Math.sin(phase + 0.4) * swayAmpRad * 1.1
    let armRX = Math.sin(phase * 0.7 + 0.5) * swayAmpRad * 0.45
    let armRZ = -Math.sin(phase + 0.9) * swayAmpRad * 1.1
    let fistLX = 0
    let fistRX = 0
    let legLX = 0
    let legLZ = 0
    let legRX = 0
    let legRZ = 0
    let glowBoost = 0

    if (activeMove) {
      const u = Math.max(0, Math.min(1, (nowSec - activeMove.startSec) / activeMove.duration))
      const kind = activeMove.kind
      if (kind === 'slam') {
        const m = cfg.motions.slam
        const side = activeMove.slamSide
        const t1 = m.windupShare
        const t2 = m.strikeShare
        const t3 = m.holdShare
        torsoX += key4(u, t1, t2, t3, deg(m.windupTorsoLeanDeg), deg(m.strikeTorsoLeanDeg), deg(m.strikeTorsoLeanDeg))
        const strikeTwist = -side * deg(m.strikeTorsoTwistDeg) + activeMove.aimYaw * 0.35
        torsoY += key4(u, t1, t2, t3, side * deg(m.windupTorsoTwistDeg), strikeTwist, strikeTwist)
        headX += key4(u, t1, t2, t3, -deg(m.headPitchDeg) * 0.4, deg(m.headPitchDeg), deg(m.headPitchDeg))

        const activePitch = key4(u, t1, t2, t3, deg(m.windupArmPitchDeg), deg(m.strikeArmPitchDeg), deg(m.strikeArmPitchDeg))
        const activeZ = key4(u, t1, t2, t3, -side * deg(m.strikeArmInwardDeg) * 0.4, side * deg(m.strikeArmInwardDeg), side * deg(m.strikeArmInwardDeg))
        const activeFist = key4(u, t1, t2, t3, deg(m.windupFistPitchDeg), deg(m.strikeFistPitchDeg), deg(m.strikeFistPitchDeg))
        const offPitch = key4(u, t1, t2, t3, -deg(m.offArmCounterPitchDeg) * 0.5, deg(m.offArmCounterPitchDeg), deg(m.offArmCounterPitchDeg))

        if (side < 0) {
          armLX += activePitch
          armLZ += activeZ
          fistLX += activeFist
          armRX += offPitch
        } else {
          armRX += activePitch
          armRZ += activeZ
          fistRX += activeFist
          armLX += offPitch
        }
        glowBoost = m.bandGlowBoost * Math.pow(Math.sin(Math.PI * u), 0.65)
      } else if (kind === 'stamp') {
        const m = cfg.motions.stamp
        const t1 = m.liftShare
        const t2 = m.slamShare
        const t3 = m.holdShare
        legRX += key4(u, t1, t2, t3, deg(m.legLiftPitchDeg), 0, 0)
        legRZ += key4(u, t1, t2, t3, deg(m.legLiftOutDeg), 0, 0)
        torsoX += key4(u, t1, t2, t3, deg(m.torsoLeanBackDeg), -deg(m.torsoLeanBackDeg) * 0.4, -deg(m.torsoLeanBackDeg) * 0.4)
        torsoZ += key4(u, t1, t2, t3, -deg(m.torsoTiltDeg), 0, 0)
        const drop = key4(u, t1, t2, t3, 0.02, -m.impactDrop, -m.impactDrop)
        torsoPosY += drop
        rootY += drop * 0.4

        const armClench = key4(u, t1, t2, t3, deg(m.armClenchPitchDeg), deg(m.armClenchPitchDeg) * 1.15, deg(m.armClenchPitchDeg) * 1.15)
        const armIn = key4(u, t1, t2, t3, deg(m.armClenchInwardDeg), deg(m.armClenchInwardDeg), deg(m.armClenchInwardDeg))
        const fistClench = key4(u, t1, t2, t3, deg(m.fistClenchDeg), deg(m.fistClenchDeg) * 1.2, deg(m.fistClenchDeg) * 1.2)
        armLX += armClench
        armRX += armClench
        armLZ -= armIn
        armRZ += armIn
        fistLX += fistClench
        fistRX += fistClench
        glowBoost = m.bandGlowBoost * Math.pow(Math.sin(Math.PI * u), 0.65)
      } else if (kind === 'pull') {
        const m = cfg.motions.pull
        const t1 = m.reachShare
        const t2 = m.drawShare
        const t3 = m.holdShare
        torsoX += key4(u, t1, t2, t3, deg(m.reachTorsoLeanDeg), deg(m.drawTorsoLeanDeg), deg(m.drawTorsoLeanDeg))
        const armPitch = key4(u, t1, t2, t3, deg(m.reachArmPitchDeg), deg(m.drawArmPitchDeg), deg(m.drawArmPitchDeg))
        const armIn = key4(u, t1, t2, t3, deg(m.reachArmInwardDeg), deg(m.drawArmInwardDeg), deg(m.drawArmInwardDeg))
        const fistPitch = key4(u, t1, t2, t3, deg(m.reachFistPitchDeg), deg(m.drawFistPitchDeg), deg(m.drawFistPitchDeg))
        armLX += armPitch
        armRX += armPitch
        armLZ -= armIn
        armRZ += armIn
        fistLX += fistPitch
        fistRX += fistPitch
        glowBoost = m.bandGlowBoost * Math.pow(Math.sin(Math.PI * u), 0.65)
      } else if (kind === 'brace') {
        const m = cfg.motions.brace
        const k = key3(u, m.downShare, m.holdShare, 1, 1)
        const legX = deg(m.legPitchDeg) * k
        const legZ = deg(m.legOutDeg) * k
        legLX += legX
        legRX += legX
        legLZ -= legZ
        legRZ += legZ
        // Drop hips to match the angled leg projection so feet stay on y = 0.
        const legAngle = Math.hypot(legX, legZ)
        rootY -= hipY * (1 - Math.cos(legAngle))
        torsoPosY -= m.torsoSink * k
        torsoX += deg(m.torsoLeanDeg) * k
        headX += deg(m.headPitchDeg) * k
        armLX += deg(m.armPitchDeg) * k
        armRX += deg(m.armPitchDeg) * k
        armLZ += deg(m.armSpreadDeg) * k
        armRZ -= deg(m.armSpreadDeg) * k
        fistLX += deg(m.fistPitchDeg) * k
        fistRX += deg(m.fistPitchDeg) * k
        glowBoost = m.bandGlowBoost * Math.pow(Math.sin(Math.PI * u), 0.65)
      }
    }

    root.position.y = rootY
    torso.rotation.set(torsoX, torsoY, torsoZ)
    torso.position.y = torsoPosY
    head.rotation.set(headX, headY, 0)
    armL.rotation.set(armLX, 0, armLZ)
    armR.rotation.set(armRX, 0, armRZ)
    fistL.rotation.set(fistLX, 0, 0)
    fistR.rotation.set(fistRX, 0, 0)
    legL.rotation.set(legLX, 0, legLZ)
    legR.rotation.set(legRX, 0, legRZ)
    bandUniforms.uGlowMid.value = bandGlowMid + glowBoost
    bandUniforms.uGlowAmp.value = bandGlowAmp
    bandUniforms.uPulsePhase.value = nowSec * bandOmega
    return true
  }

  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (const g of geometries) g.dispose()
    geometries.length = 0
    for (const m of materials) m.dispose()
    materials.length = 0
    for (const t of textures) t.dispose()
    textures.length = 0
    skeleton.dispose()
    disposePortrait()
  }

  return { group, parts, anchors, lens, playMove, update, dispose }
}
