// Shared hex-column building kit for Wardstone creatures and the Tessellated Warden:
// chamfered basalt prisms, seeded prism collectors and bundles, skinned Archive rune
// bands, fresnel-rimmed stone material, and lens/glow helpers.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { inscriptionFor, runeMask } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { makeBasaltMaterial } from './doorways'

/** Jitter and chamfer tuning shared by hex-prism collectors. */
export interface HexJitterConfig {
  tiltJitterDeg: number
  lengthJitter: number
  toneJitter: number
  chamferRatio: number
}

/** Attachment point for a rune band ring on a named body part. */
export interface HexBandAnchor {
  part: string
  position: THREE.Vector3
  axis: THREE.Vector3
  radius: number
}

/** Band appearance and geometry tuning consumed by `buildRuneBands`. */
export interface RuneBandConfig {
  bandTexture: readonly [number, number]
  bandStroke: number
  bandRadiusOffset: number
  bandThickness: number
  bandHeight: number
  bandGlow: readonly [number, number]
  bandBaseGlow: number
  bandRuneColor: readonly [number, number, number]
  bandPulseStagger: number
  bandMetalColor: readonly [number, number, number]
  bandMetalness: number
  bandRoughness: number
}

/** Collector that accumulates transformed hex prisms and merges them into one mesh. */
export interface PrismCollector {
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

/** Shader uniforms driving the Archive rune band atlas and pulse glow. */
export interface BandUniforms {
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

/** Options for constructing a fresnel-rimmed dark basalt material. */
export interface RimStoneMaterialOptions {
  bodyTone: number
  rimColor: readonly [number, number, number]
  rimStrength: number
  rimPower: number
  cacheKey: string
}

const HEX_SIDES = 6
const UP = new THREE.Vector3(0, 1, 0)
const BAND_RADIAL_SEGMENTS = 32
const LENS_RADIAL_SEGMENTS = 32
const LENS_RING_SEGMENTS = 6
const GLOW_TEX_SIZE = 64
const RUNE_GROOVE_THRESHOLD = 0.45
const RUNE_CORE_THRESHOLD = RUNE_GROOVE_THRESHOLD * 0.4

/** Construct a `THREE.Color` from a linear RGB tuple. */
export function linearColor(rgb: readonly [number, number, number]): THREE.Color {
  return new THREE.Color(rgb[0], rgb[1], rgb[2])
}

/** Convert a linear `[0, 1]` colour channel into an 8-bit sRGB byte. */
export function linearChannelToSrgbByte(c: number): number {
  const clamped = Math.max(0, Math.min(1, c))
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055
  return Math.max(0, Math.min(255, Math.round(srgb * 255)))
}

/** Linearly interpolate between `[min, max]` by `t`. */
export function lerpRange(range: readonly [number, number], t: number): number {
  return range[0] + (range[1] - range[0]) * t
}

/** Generate concentric hex-packed 2D offsets up to `count` points with spacing `step`. */
export function hexRingOffsets(count: number, step: number): [number, number][] {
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
export function makeHexPrism(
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

/** Create a seeded collector that transforms hex prisms and merges them into one shadow-casting mesh. */
export function createCollector(
  rnd: () => number,
  cfg: HexJitterConfig,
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
        throw new Error(`Failed to merge hex part "${name}"`)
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
export function addBundle(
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
export function makeBandRingGeometry(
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

/** Build one skinned mesh for all Archive rune bands, with one Bone parented under each band's part. */
export function buildRuneBands(
  seed: number,
  cfg: RuneBandConfig,
  group: THREE.Group,
  parts: Record<string, THREE.Object3D>,
  bands: readonly HexBandAnchor[],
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
    const partObj = parts[anchor.part]
    if (!partObj) {
      throw new Error(`Unknown rune band part "${anchor.part}"`)
    }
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
    throw new Error('Failed to merge rune bands')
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
export function makeConvexDiscGeometry(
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

/** Draw seeded radial fractures and concentric arcs from an off-centre impact point once per body. */
export function makeCrackTexture(seed: number, size: number): THREE.Texture {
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

/** Build a soft radial glow texture for additive flare sprites. */
export function makeGlowSpriteTexture(): THREE.DataTexture {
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

/** Build a vertex-colored dark basalt material with a fresnel silhouette rim glow. */
export function makeRimStoneMaterial(opts: RimStoneMaterialOptions): THREE.MeshStandardMaterial {
  const material = makeBasaltMaterial()
  material.vertexColors = true
  material.roughness = 0.86
  material.metalness = 0.05
  material.color.multiplyScalar(opts.bodyTone)
  // A cool fresnel rim on the silhouette edges, added to the basalt shader, so the dark body separates from the dark wall.
  const basaltCompile = material.onBeforeCompile
  const rimUniforms = {
    uWardenRimColor: { value: new THREE.Vector3(opts.rimColor[0], opts.rimColor[1], opts.rimColor[2]) },
    uWardenRimStrength: { value: opts.rimStrength },
    uWardenRimPower: { value: opts.rimPower },
  }
  material.userData.uniforms = rimUniforms
  material.customProgramCacheKey = () => opts.cacheKey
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
  return material
}
