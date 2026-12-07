// Static basalt column field mesh: one merged BufferGeometry with per-column
// state stored in three float DataTextures read via texelFetch in custom shaders.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Stone } from '../plan/build'
import { columnFaces, FACES, type ColumnFace } from '../plan/faces'
import type { Cell } from '../plan/lattice'
import { GOLD, veinDistanceField, veinNetwork } from '../plan/veins'
import { DARKNESS } from './darkness'
import type { QualitySettings } from './quality'

export const CHAMFER = 0.045
const TEXW = 1024
const BOTTOM = 9
const GROUT = map3dData.grout
const VOID = map3dData.void
const ATMOSPHERE = map3dData.atmosphere

/** Lowest walkable floor height in a room plan (ignoring void, wall, and block squares). */
export function voidLine(plan: Stone['plan']): number {
  let min = Infinity
  for (const s of plan.sq) {
    if (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop') {
      if (s.h < min) min = s.h
    }
  }
  return min === Infinity ? 0 : min
}

/** Lowest walkable non-drop height above a pit or catwalk drop, or null when no drop sits below it. */
export function pitRimLine(plan: Stone['plan']): number | null {
  let hasDrop = false
  let minNonDrop = Infinity
  for (const s of plan.sq) {
    if (s.kind === 'drop') {
      hasDrop = true
    } else if (s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry') {
      if (s.h < minNonDrop) minNonDrop = s.h
    }
  }
  if (!hasDrop || minNonDrop === Infinity) return null
  return minNonDrop > voidLine(plan) ? minNonDrop : null
}

const DEFAULT_DETAIL: QualitySettings['detail'] = {
  surface: true,
  chips: true,
  grout: true,
  gold: true,
}

const NOISE_GLSL = /* glsl */ `
vec3 m289(vec3 x){return x-floor(x*(1./289.))*289.;}vec4 m289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 prm(vec4 x){return m289(((x*34.)+1.)*x);}vec4 tis(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
i=m289(i);vec4 p=prm(prm(prm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
vec4 nm=tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));p0*=nm.x;p1*=nm.y;p2*=nm.z;p3*=nm.w;
vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
`

const VERT_HEAD = /* glsl */ `
uniform sampler2D uCellA; uniform sampler2D uCellB; uniform sampler2D uCellC; uniform float uTime; uniform vec2 uCam; uniform float uCut; uniform float uHalfN;
attribute float aK; attribute float aCell; attribute vec2 aCtr; attribute float aDy; attribute vec2 aLean; attribute float aTone; attribute vec3 aWear;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed; flat varying float vTone; varying vec3 vWear; varying float vGrout; varying vec2 vTopXz;
`

const VERT_BODY = /* glsl */ `
  int ci = int(aCell + 0.5);
  ivec2 tc = ivec2(ci % ${TEXW}, ci / ${TEXW});
  vec4 A = texelFetch(uCellA, tc, 0);
  vec4 B = texelFetch(uCellB, tc, 0);
  vec4 C = texelFetch(uCellC, tc, 0);
  float off = aK < 0.5 ? aDy : (aK < 1.5 ? aDy : -A.y);
  // Cutaway: walls between the camera and the room drop to knee height.
  float isWall = step(1.5, B.w);
  float along = dot(aCtr, uCam);
  float cut = isWall * uCut * smoothstep(uHalfN - 1.6, uHalfN - 0.6, along);
  float topY = mix(A.x, min(A.x, 0.55 + fract(sin(aCell * 12.9898) * 43758.5) * 0.35), cut);
  transformed.y = topY + off;
  if (A.z > 0.5) transformed.xz += vec2(sin(uTime * 61.0 + aCell), cos(uTime * 53.0 + aCell * 1.7)) * 0.025;
  vTopXz = transformed.xz;
  transformed.xz += aLean * (topY - transformed.y);
  vA = A; vB = B; vC = C; vDepth = max(0.0, -off); vCtr = aCtr; vCut = cut; vSeed = fract(sin(aCell * 0.1731 + 1.3) * 43758.5453);
  vTone = aTone; vWear = aWear; vGrout = clamp(aK, 0.0, 1.0);
  vWp = transformed; vNo = normal;
`

interface VertexSpec {
  x: number
  z: number
  k: number
  dy: number
  rim: number
  chip: number
}

function isPlayableCell(c: Cell, plan: Stone['plan']): boolean {
  const { n, sq } = plan
  const s = c.sx >= 0 && c.sy >= 0 ? sq[c.sy * n + c.sx] : null
  return (
    s !== null &&
    s.kind !== 'wall' &&
    s.kind !== 'void' &&
    !(s.kind === 'block' && s.top - s.h > 1.2) &&
    c.sx > 0 &&
    c.sy > 0 &&
    c.sx < n - 1 &&
    c.sy < n - 1
  )
}

function buildGeometry(cells: Cell[], faces: ColumnFace[]): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const kind: number[] = []
  const cid: number[] = []
  const ctr: number[] = []
  const dyAttr: number[] = []
  const leanAttr: number[] = []
  const toneAttr: number[] = []
  const wearAttr: number[] = []

  // Compute face normal from real local positions and ensure front-facing winding along the hint normal.
  const tri = (
    v0: VertexSpec,
    v1: VertexSpec,
    v2: VertexSpec,
    hx: number,
    hy: number,
    hz: number,
    c: Cell,
    face: ColumnFace,
  ) => {
    const lx = face.lean[0]
    const lz = face.lean[1]
    const pts = [v0, v1, v2]
    const local = pts.map((v) => {
      const off = v.k < 2 ? v.dy : -1
      return [v.x - lx * off, off, v.z - lz * off] as const
    })
    const [a, b, d] = local
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const uz = b[2] - a[2]
    const vx = d[0] - a[0]
    const vy = d[1] - a[1]
    const vz = d[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const flip = nx * hx + ny * hy + nz * hz < 0
    if (flip) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
    const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz)
    if (nLen > 1e-8) {
      nx /= nLen
      ny /= nLen
      nz /= nLen
    } else {
      const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1
      nx = hx / hLen
      ny = hy / hLen
      nz = hz / hLen
    }
    const order = flip ? [0, 2, 1] : [0, 1, 2]
    for (const o of order) {
      const v = pts[o]
      pos.push(v.x, 0, v.z)
      nor.push(nx, ny, nz)
      kind.push(v.k)
      cid.push(c.i)
      ctr.push(c.x, c.z)
      dyAttr.push(v.dy)
      leanAttr.push(lx, lz)
      toneAttr.push(face.tone)
      wearAttr.push(v.rim, v.chip, face.wear)
    }
  }

  for (let idx = 0; idx < cells.length; idx++) {
    const c = cells[idx]
    const face = faces[idx]
    const ring = face.ring
    const m = ring.length
    if (m < 3) continue

    const tx = face.tilt[0]
    const tz = face.tilt[1]
    const plainDropLimit = face.drop * 1.25
    const inner: VertexSpec[] = new Array(m)
    const outerTop: VertexSpec[] = new Array(m)
    const outerBot: VertexSpec[] = new Array(m)
    let rSum = 0

    for (let i = 0; i < m; i++) {
      const rv = ring[i]
      const dx = rv.x - c.x
      const dz = rv.z - c.z
      const r = Math.sqrt(dx * dx + dz * dz) || 1
      rSum += r
      const f = Math.max(0.35, (r - rv.inset) / r)
      const ix = c.x + dx * f
      const iz = c.z + dz * f
      const dyTop = tx * (ix - c.x) + tz * (iz - c.z)
      const dyCham = tx * dx + tz * dz - rv.drop
      const chip = Math.max(0, Math.min(1, (rv.drop - plainDropLimit) / 0.08))

      inner[i] = { x: ix, z: iz, k: 0, dy: dyTop, rim: 0, chip: chip * 0.65 }
      outerTop[i] = { x: rv.x, z: rv.z, k: 1, dy: dyCham, rim: 0, chip }
      outerBot[i] = { x: rv.x, z: rv.z, k: 2, dy: 0, rim: 0, chip: 0 }
    }

    const rAvg = rSum / m
    const centerV: VertexSpec = {
      x: c.x,
      z: c.z,
      k: 0,
      dy: 0,
      rim: rAvg / Math.max(face.chamfer, 1e-4),
      chip: 0,
    }

    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      tri(centerV, inner[i], inner[j], 0, 1, 0, c, face)

      const ex = ring[j].x - ring[i].x
      const ez = ring[j].z - ring[i].z
      const len = Math.sqrt(ex * ex + ez * ez) || 1
      let ox = ez / len
      let oz = -ex / len
      const mx = (ring[i].x + ring[j].x) * 0.5 - c.x
      const mz = (ring[i].z + ring[j].z) * 0.5 - c.z
      if (ox * mx + oz * mz < 0) {
        ox = -ox
        oz = -oz
      }
      tri(inner[i], outerTop[i], outerTop[j], ox, 1, oz, c, face)
      tri(inner[i], outerTop[j], inner[j], ox, 1, oz, c, face)
      tri(outerTop[i], outerBot[i], outerBot[j], ox, 0, oz, c, face)
      tri(outerTop[i], outerBot[j], outerTop[j], ox, 0, oz, c, face)
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aK', new THREE.Float32BufferAttribute(kind, 1))
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cid, 1))
  g.setAttribute('aCtr', new THREE.Float32BufferAttribute(ctr, 2))
  g.setAttribute('aDy', new THREE.Float32BufferAttribute(dyAttr, 1))
  g.setAttribute('aLean', new THREE.Float32BufferAttribute(leanAttr, 2))
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(toneAttr, 1))
  g.setAttribute('aWear', new THREE.Float32BufferAttribute(wearAttr, 3))
  return g
}

function injectFieldVertex(
  mat: THREE.Material,
  cacheKey: string,
  uniforms: Record<string, THREE.IUniform>,
  fragmentHook?: (s: THREE.WebGLProgramParametersWithUniforms) => void,
): void {
  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader =
      VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
    fragmentHook?.(s)
  }
}

function makeMaterial(
  uniforms: Record<string, THREE.IUniform>,
  detail: QualitySettings['detail'],
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0x59616b, roughness: 0.82, metalness: 0.05 })
  const defines: Record<string, number> = {
    DARK_MAX: DARKNESS.maxPatches,
  }
  if (detail.surface) defines.DETAIL_SURFACE = 1
  if (detail.chips) defines.DETAIL_CHIPS = 1
  if (detail.grout) defines.DETAIL_GROUT = 1
  if (detail.gold) defines.DETAIL_GOLD = 1
  mat.defines = { ...(mat.defines ?? {}), ...defines }

  const cacheKey = `basalt-field-v12-d${DARKNESS.maxPatches}-${detail.surface ? 1 : 0}${detail.chips ? 1 : 0}${detail.grout ? 1 : 0}${detail.gold ? 1 : 0}`
  injectFieldVertex(mat, cacheKey, uniforms, (s) => {
    s.fragmentShader =
      /* glsl */ `
uniform float uTime, uPulse, uGrid, uHalf, uVein, uSeam, uHalfN, uLowerDarken, uBanding, uGrit, uSideGrit, uFracture, uEdgeWear, uOutsideFade, uMottle, uHueMottle, uTopCrackChance, uSecondCrackChance;
uniform float uVeinExtent, uGroutEdge, uGroutDepthFade, uGoldWidth, uGoldWidthVar, uGoldRestGlow, uGoldFlareGlow, uGoldHalo, uGoldMargin;
uniform float uVoidLine, uVisibleDepth, uFadeDepth, uHazeShare, uContactHeight, uContactStrength, uUplight, uUplightHeight;
uniform float uPitRimLine, uPitActive, uPitVisibleDepth, uPitFadeDepth, uPitWallHaze, uPitFloorHaze, uPitGridKeep;
uniform float uIslandStart, uIslandFade;
uniform vec3 uGroutColor, uGoldColor, uTopColor, uSideColor, uOutsideColor, uHazeColor, uUplightColor, uIslandColor;
uniform sampler2D uVeinTex;
uniform vec4 uDark[DARK_MAX];
uniform int uDarkCount;
uniform float uDarkStone, uDarkGridKeep, uDarkEdge;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed; flat varying float vTone; varying vec3 vWear; varying float vGrout; varying vec2 vTopXz;
float veinLineF; float veinSpecF; float groutF; vec3 veinEmF; float voidFadeF; float voidBlackF; float pitHazeF;
${NOISE_GLSL}
#ifdef DETAIL_SURFACE
vec3 triWeights(vec3 n) {
  vec3 w = abs(n);
  w = max(w - 0.2, 0.0);
  return w / max(w.x + w.y + w.z, 1e-4);
}
float triNoise(vec3 p, vec3 w) {
  return snoise(vec3(p.yz, 0.0)) * w.x
       + snoise(vec3(p.xz, 13.7)) * w.y
       + snoise(vec3(p.xy, 27.3)) * w.z;
}
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * t);
}
float topChordDist(vec2 tp, float s) {
  float a1 = hash11(s * 73.1 + 1.9) * 6.2831853;
  float a2 = a1 + 1.4 + hash11(s * 89.7 + 5.3) * 3.48;
  float r1 = 0.22 + 0.16 * hash11(s * 59.3 + 2.1);
  float r2 = 0.22 + 0.16 * hash11(s * 67.9 + 8.4);
  vec2 pA = vec2(cos(a1), sin(a1)) * r1;
  vec2 pB = vec2(cos(a2), sin(a2)) * r2;
  vec2 ab = pB - pA;
  vec2 perp = vec2(-ab.y, ab.x) / max(length(ab), 1e-4);
  float midOff = (hash11(s * 113.7 + 9.1) * 2.0 - 1.0) * length(ab) * 0.18;
  vec2 pM = (pA + pB) * 0.5 + perp * midOff;
  return min(segDist(tp, pA, pM), segDist(tp, pM, pB));
}
#endif
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
  veinLineF = 0.0;
  veinSpecF = 0.0;
  groutF = 0.0;
  veinEmF = vec3(0.0);
  float below = uVoidLine - vWp.y;
  voidFadeF = smoothstep(uVisibleDepth, uVisibleDepth + max(uFadeDepth, 1e-4), below);
  float voidHazeF = smoothstep(0.0, max(uHazeShare, 1e-4), voidFadeF);
  voidBlackF = smoothstep(min(uHazeShare, 0.9999), 1.0, voidFadeF);
  float isTop = step(0.95, vNo.y);
  float isCham = step(0.08, vNo.y) * (1.0 - isTop);
  float isSide = 1.0 - isTop - isCham;
  float seed = vSeed;
  float wallF = step(1.5, vB.w);
  float floorF = step(0.5, vB.w) * (1.0 - wallF);
  // Slate tops and muted basalt sides; per-column tone; darker lower down.
  float tone = 1.0 + vTone * 2.2;
  vec3 col = mix(uSideColor, uTopColor, isTop + isCham) * tone;
  col *= mix(clamp(1.0 - vDepth * uLowerDarken, 0.3, 1.0), 1.0, isTop + isCham);
#ifdef DETAIL_SURFACE
  vec3 colOff = vec3(seed * 37.1, seed * 19.3, seed * 53.7);
  vec3 tw = triWeights(vNo);
  // Sides: per-facet tone offset plus very fine straight vertical streaks.
  vec2 sideN = mix(vec2(1.0, 0.0), vNo.xz, isSide);
  float facetId = floor(atan(sideN.y, sideN.x) * 3.0);
  float facetTone = hash12(vec2(seed * 97.3, facetId + 17.0)) * 2.0 - 1.0;
  vec2 sideTan = vec2(-sideN.y, sideN.x) / max(length(sideN), 1e-4);
  float faceU = dot(vTopXz - vCtr, sideTan);
  vec2 streakP = vec2(faceU * 22.0 + seed * 31.7 + facetId * 7.3, vWp.y * 0.8 + seed * 13.1);
  float streakFade = 1.0 - smoothstep(0.3, 1.1, length(fwidth(streakP)));
  float streak = snoise(vec3(streakP, facetId * 0.37)) * streakFade;
  float sideBand = facetTone * 0.5 + streak * 0.05;
  col *= mix(1.0, 1.0 + sideBand * uBanding, isSide);
  // Tops: soft two-octave blotchy mottling, low-frequency teal/violet hue drift, and darker blotches.
  vec3 mp = vWp + colOff * 0.15;
  float mott = snoise(vec3(mp.xz * 1.4, seed * 3.0)) * 0.6 + snoise(vec3(mp.xz * 3.6, seed * 7.0 + 4.1)) * 0.3;
  float blotch = smoothstep(-0.35, -0.75, mott);
  col *= mix(1.0, (1.0 + uMottle * mott) * (1.0 - 0.15 * blotch), isTop);
  float hueN = clamp(snoise(vec3(vWp.xz * 0.6, 5.7)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 hueTint = mix(vec3(0.9, 1.02, 1.1), vec3(1.05, 0.95, 1.1), hueN);
  col *= mix(vec3(1.0), hueTint, clamp(uHueMottle / 0.08, 0.0, 1.0) * isTop);
  // All faces: fine soft grit faded out at distance with fwidth; calmer on side faces.
  vec3 gp = (vWp + colOff) * 14.0;
  float gFade = 1.0 - smoothstep(0.35, 1.2, length(fwidth(gp)));
  float grit = triNoise(gp, tw) * gFade;
  col *= 1.0 + grit * uGrit * mix(1.0, uSideGrit, isSide);
  // Sides: near-vertical jagged cracks from 1D cells along faceU with y-wobble.
  float uScaled = faceU * 6.0;
  float uCell = floor(uScaled);
  float uLocal = fract(uScaled);
  float sHash = hash12(vec2(uCell + facetId * 13.0, seed * 71.3));
  float crackPos = 0.25 + 0.5 * hash12(vec2(uCell * 5.7 + facetId * 19.0, seed * 43.1));
  float yStep = vWp.y * 2.2 + sHash * 19.7;
  float yi = floor(yStep);
  float yf = fract(yStep);
  float w0 = hash12(vec2(yi, uCell * 3.1 + seed * 53.0)) - 0.5;
  float w1 = hash12(vec2(yi + 1.0, uCell * 3.1 + seed * 53.0)) - 0.5;
  float wobble = mix(w0, w1, yf) * 0.22;
  float sDist = abs(uLocal - (crackPos + wobble));
  float sFw = max(fwidth(uScaled), 1e-4);
  float sFade = (1.0 - smoothstep(0.18, 0.65, sFw)) * step(0.62, sHash);
  float sOuter = (1.0 - smoothstep(0.025, 0.025 + sFw * 1.4 + 0.025, sDist)) * sFade;
  float sCore = (1.0 - smoothstep(0.0, sFw * 0.9 + 0.014, sDist)) * sFade;
  // Tops: one or two polyline crack chords across most tops.
  vec2 tp = vWp.xz - vCtr;
  float hasTopCrack = 1.0 - step(uTopCrackChance, hash11(seed * 41.3 + 3.7));
  float hasSecondCrack = hasTopCrack * (1.0 - step(uSecondCrackChance, hash11(seed * 53.9 + 11.3)));
  float tDist1 = topChordDist(tp, seed);
  float tDist2 = topChordDist(tp, seed * 1.73 + 0.41);
  float tDist = mix(tDist1, min(tDist1, tDist2), hasSecondCrack);
  float tFw = max(length(fwidth(tp)), 1e-4);
  float tFade = (1.0 - smoothstep(0.03, 0.1, tFw)) * hasTopCrack;
  float tOuter = (1.0 - smoothstep(0.006, 0.006 + tFw * 1.4 + 0.006, tDist)) * tFade;
  float tCore = (1.0 - smoothstep(0.0, tFw * 0.9 + 0.004, tDist)) * tFade;
  float outerLine = sOuter * isSide + tOuter * isTop;
  float coreLine = sCore * isSide + tCore * isTop;
  float paleEdge = max(0.0, outerLine - coreLine);
  col = mix(col, col * 1.18 + vec3(0.018, 0.022, 0.025), paleEdge * uFracture);
  col = mix(col, col * 0.68, coreLine * uFracture);
#endif
  col = mix(col, col * vec3(0.9, 1.03, 1.05), vB.y * isTop);
  // Edge wear (always on): pale worn chamfer and tight top outer rim, modulated per column and along the rim, plus paler freshly broken chips.
  float wearNoise = mix(0.4, 1.0, clamp(snoise(vec3(vWp.xz * 3.0, 23.1)) * 0.5 + 0.5, 0.0, 1.0));
  float wearAmt = uEdgeWear * vWear.z * wearNoise;
  float topRim = (1.0 - smoothstep(0.0, 0.5, vWear.x)) * isTop;
  float rimWear = clamp(isCham + topRim * 0.75, 0.0, 1.0) * mix(1.0, 0.5, floorF * (isTop + isCham));
  col = mix(col, col * (1.0 + wearAmt * 1.35) + vec3(0.04, 0.048, 0.052) * wearAmt, rimWear);
  float chipFresh = clamp(vWear.y * (isCham + isSide * 0.5 + isTop * 0.3), 0.0, 1.0);
  col = mix(col, col * 1.18 + vec3(0.02, 0.024, 0.028), chipFresh * 0.75);
  // Walls sit darker than the floor so the walkable stone reads first.
  col *= mix(vec3(1.0), vec3(0.24, 0.29, 0.36), wallF * (isTop + isCham));
#ifdef DETAIL_GROUT
  float chamGrout = isCham * smoothstep(1.0 - uGroutEdge, 1.0, vGrout);
  float sideGrout = isSide * (1.0 - smoothstep(0.05, max(uGroutDepthFade, 0.06), vDepth));
  groutF = clamp(chamGrout + sideGrout, 0.0, 1.0);
  col = mix(col, uGroutColor, groutF);
#endif
  // Beyond the room the stone falls away into darkness.
  float outD = max(abs(vCtr.x), abs(vCtr.y)) - uHalfN;
  float outFade = smoothstep(0.0, uOutsideFade, outD);
  col = mix(col, uOutsideColor, outFade);
  col *= 1.0 - 0.6 * vCut;
  // Contact shading on tops (B.x) and column feet on side faces (C.x).
  col *= mix(1.0, vB.x, isTop + isCham * 0.7);
  float foot = 1.0 - smoothstep(0.0, max(uContactHeight, 1e-4), vWp.y - vC.x);
  col *= 1.0 - uContactStrength * foot * (1.0 - voidFadeF) * isSide;
  // Golden uplight rising from the cracks on side faces, plus faint grout glow on tops.
  float rise = clamp(1.0 - smoothstep(0.0, max(uUplightHeight, 1e-4), vWp.y - vC.x), 0.0, 1.0);
  // Only cracks near the room floor glow, so tall walls do not stack bands up their faces.
  rise *= 1.0 - smoothstep(uUplightHeight, uUplightHeight * 3.0, vWp.y - uVoidLine);
  col *= mix(vec3(1.0), uUplightColor * 0.5 + vec3(0.6), rise * clamp(uUplight, 0.0, 1.0) * 0.25 * isSide * (1.0 - outFade) * (1.0 - voidFadeF));
  veinEmF += col * uUplightColor * uUplight * rise * rise * 0.7 * (1.0 - voidFadeF) * isSide;
  veinEmF += uUplightColor * uUplight * 0.15 * groutF * (isTop + isCham) * (1.0 - wallF);
  float rimD = length(vWp.xz - vCtr);
#ifdef DETAIL_GOLD
  vec2 veinXz = vWp.xz;
  vec2 veinUv = (veinXz + uVeinExtent) / (2.0 * uVeinExtent);
  float vd = texture2D(uVeinTex, veinUv).r * uGoldHalo;
  float vaa = max(fwidth(vd), 1e-4);
  vec2 vFw = fwidth(veinXz);
  float vPx = max(max(vFw.x, vFw.y), 1e-5);
  float vWidthN = clamp(snoise(vec3(veinXz * 2.5, 11.3)), -1.0, 1.0);
  float wv = uGoldWidth * (1.0 + uGoldWidthVar * vWidthN);
  float vCov = clamp((2.0 * uGoldWidth) / vPx, 0.0, 1.0);
  float vLine = (1.0 - smoothstep(wv - vaa, wv + vaa, vd)) * vCov;
  float vSurf = clamp(isTop + isCham, 0.0, 1.0) * (1.0 - wallF);
  float vInExt = 1.0 - smoothstep(uVeinExtent - 0.15, uVeinExtent, max(abs(veinXz.x), abs(veinXz.y)));
  float vRoom = 1.0 - smoothstep(0.0, max(uGoldMargin, 0.1), outD);
  float vMask = vSurf * vInExt * vRoom * step(-8.0, vA.x);
  veinLineF = vLine * uVein * vMask;
  veinSpecF = veinLineF * vCov;
  col = mix(col, uGoldColor, veinLineF);
  float vHalo = (1.0 - smoothstep(0.0, max(uGoldHalo, 1e-4), vd)) * uPulse * 0.15 * uVein * vMask;
  float goldEmScale = mix(1.0, 0.3, wallF);
  veinEmF += uGoldColor * (veinLineF * (uGoldRestGlow * uSeam * 0.3 + uPulse * uGoldFlareGlow) + vHalo) * goldEmScale;
#endif
  // Pit depth haze: walls sink into dark navy haze below the rim; drop floors stay dimly visible.
  float pitBelow = uPitRimLine - vWp.y;
  float pitWallRamp = smoothstep(uPitVisibleDepth, uPitVisibleDepth + max(uPitFadeDepth, 1e-4), pitBelow);
  float isDrop = step(0.5, vC.y);
  float pitWallF = uPitActive * (1.0 - isTop) * pitWallRamp * uPitWallHaze;
  float pitFloorF = uPitActive * isTop * isDrop * step(0.0, pitBelow) * uPitFloorHaze;
  pitHazeF = max(pitWallF, pitFloorF);
  col = mix(col, uHazeColor, pitHazeF);
  veinEmF *= 1.0 - pitHazeF;
  veinSpecF *= 1.0 - pitHazeF;
  // Magical darkness: inside a patch, light simply stops.
  float inside = 0.0;
  vec2 darkFw = max(fwidth(vWp.xz), vec2(1e-4));
  vec2 darkW = max(vec2(uDarkEdge), 1e-4) + darkFw;
  for (int k = 0; k < DARK_MAX; k++) {
    if (k >= uDarkCount) break;
    vec4 d = uDark[k];
    vec2 dc = (d.xy + d.zw) * 0.5;
    vec2 de = (d.zw - d.xy) * 0.5;
    vec2 dp = abs(vWp.xz - dc) - de;
    vec2 boxCov = 1.0 - smoothstep(-darkW, vec2(0.0), dp);
    inside = max(inside, boxCov.x * boxCov.y);
  }
  col *= 1.0 - inside * uDarkStone;
  veinEmF *= 1.0 - inside;
  veinSpecF *= 1.0 - inside;
  // The 5 ft grid, lying on the column tops inside the room only.
  vec2 g = abs(fract(vWp.xz + 0.5 + uHalf) - 0.5);
  vec2 gw = fwidth(vWp.xz) * 1.1;
  float gl = max(1.0 - smoothstep(0.012, 0.012 + gw.x, g.x), 1.0 - smoothstep(0.012, 0.012 + gw.y, g.y));
  float pitGridScale = mix(1.0, max(1.0 - pitHazeF, uPitGridKeep), uPitActive * isDrop * step(0.0, pitBelow));
  float gridA = gl * (isTop + isCham * 0.6) * uGrid * floorF * (1.0 - outFade) * mix(1.0, uDarkGridKeep, inside) * pitGridScale;
  col = mix(col, vec3(0.92, 0.88, 0.74), gridA * 0.11);
  veinEmF += vec3(0.4, 0.35, 0.25) * gridA * 0.02;
  // Highlight (route, telegraph): a warm rim on the top.
  veinEmF += vec3(1.0, 0.74, 0.32) * vA.w * (0.25 + 0.75 * smoothstep(0.15, 0.4, rimD)) * (isTop + isCham);
  veinEmF *= 1.0 - outFade;
  // Void depth fade: stone sinks through dark navy haze into pure black.
  col = mix(col, uHazeColor, voidHazeF);
  col = mix(col, vec3(0.0), voidBlackF);
  veinEmF *= 1.0 - voidFadeF;
  diffuseColor.rgb = col * mix(1.0, 0.08, outFade);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = 0.9; roughnessFactor = mix(roughnessFactor, 0.78, step(0.95, vNo.y) * (1.0 - step(1.5, vB.w))); roughnessFactor = mix(roughnessFactor, 0.7, step(0.08, vNo.y) * (1.0 - step(0.95, vNo.y))); roughnessFactor = mix(roughnessFactor, 0.38, vB.z * step(0.95, vNo.y)); roughnessFactor = mix(roughnessFactor, 0.95, groutF); roughnessFactor = mix(roughnessFactor, 0.32, veinSpecF); roughnessFactor = mix(roughnessFactor, 1.0, max(max(max(inside, outFade), voidFadeF), pitHazeF));',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.9, veinSpecF) * (1.0 - voidFadeF) * (1.0 - pitHazeF);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += veinEmF;',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight *= 1.0 - voidBlackF;\n#include <opaque_fragment>',
        )
        .replace(
          '#include <fog_fragment>',
          /* glsl */ `float islandOutside = max(abs(vWp.x), abs(vWp.z)) - (uHalfN + uIslandStart);
gl_FragColor.rgb = mix(gl_FragColor.rgb, uIslandColor, smoothstep(0.0, max(uIslandFade, 1e-4), islandOutside));
#include <fog_fragment>
gl_FragColor.rgb *= 1.0 - voidBlackF;
if (voidFadeF >= 1.0) discard;`,
        )
  })
  return mat
}

function makeDepthMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  injectFieldVertex(m, 'basalt-field-depth-v4', uniforms)
  return m
}

function makeNormalMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshNormalMaterial {
  const m = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending })
  injectFieldVertex(m, 'basalt-field-normal-v4', uniforms)
  return m
}

/** Static merged basalt column field built from a deterministic Stone layout. */
export class ColumnField {
  readonly mesh: THREE.Mesh
  readonly normalMaterial: THREE.MeshNormalMaterial
  readonly detail: QualitySettings['detail']
  private readonly cells: Cell[]
  private readonly topByIndex: Float32Array
  private readonly dataA: Float32Array
  private readonly dataB: Float32Array
  private readonly dataC: Float32Array
  private readonly texA: THREE.DataTexture
  private readonly texB: THREE.DataTexture
  private readonly texC: THREE.DataTexture
  private readonly texVein: THREE.DataTexture
  private readonly geometry: THREE.BufferGeometry
  private readonly material: THREE.MeshStandardMaterial
  private readonly depthMaterial: THREE.MeshDepthMaterial

  constructor(
    stone: Stone,
    uniforms: Record<string, THREE.IUniform>,
    detail: QualitySettings['detail'] = DEFAULT_DETAIL,
  ) {
    this.detail = { ...detail }
    this.cells = stone.cells
    let maxIdx = -1
    for (const c of stone.cells) {
      if (c.i > maxIdx) maxIdx = c.i
    }
    const count = Math.max(1, maxIdx + 1)
    const rows = Math.max(1, Math.ceil(count / TEXW))

    this.topByIndex = new Float32Array(count)
    this.dataA = new Float32Array(TEXW * rows * 4)
    this.dataB = new Float32Array(TEXW * rows * 4)
    this.dataC = new Float32Array(TEXW * rows * 4)

    this.texA = new THREE.DataTexture(this.dataA, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    this.texB = new THREE.DataTexture(this.dataB, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    this.texC = new THREE.DataTexture(this.dataC, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    for (const t of [this.texA, this.texB, this.texC]) {
      t.magFilter = THREE.NearestFilter
      t.minFilter = THREE.NearestFilter
      t.needsUpdate = true
    }

    this.initLook(stone)

    let veinExtent = stone.plan.n * 0.5 + GOLD.margin
    if (this.detail.gold) {
      const segs = veinNetwork(stone, GOLD)
      const df = veinDistanceField(segs, stone.plan.n, GOLD)
      veinExtent = df.extent
      this.texVein = new THREE.DataTexture(df.data, df.size, df.size, THREE.RedFormat, THREE.UnsignedByteType)
    } else {
      this.texVein = new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType)
    }
    this.texVein.minFilter = THREE.LinearFilter
    this.texVein.magFilter = THREE.LinearFilter
    this.texVein.generateMipmaps = false
    this.texVein.wrapS = THREE.ClampToEdgeWrapping
    this.texVein.wrapT = THREE.ClampToEdgeWrapping
    this.texVein.flipY = false
    this.texVein.needsUpdate = true

    const islandCol = new THREE.Color().setRGB(
      ATMOSPHERE.islandColor[0],
      ATMOSPHERE.islandColor[1],
      ATMOSPHERE.islandColor[2],
      THREE.SRGBColorSpace,
    )
    const rimLine = pitRimLine(stone.plan)
    const fieldUniforms: Record<string, THREE.IUniform> = {
      uUplight: { value: 0 },
      uUplightColor: { value: new THREE.Vector3(1, 0.48, 0.07) },
      uUplightHeight: { value: 1.4 },
      uIslandStart: { value: ATMOSPHERE.islandStart },
      uIslandFade: { value: ATMOSPHERE.islandFade },
      uIslandColor: { value: new THREE.Vector3(islandCol.r, islandCol.g, islandCol.b) },
      uDark: { value: Array.from({ length: DARKNESS.maxPatches }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uDarkCount: { value: 0 },
      uDarkStone: { value: DARKNESS.stoneDarken },
      uDarkGridKeep: { value: DARKNESS.gridKeep },
      uDarkEdge: { value: DARKNESS.edgeWidth },
      ...uniforms,
      uCellA: { value: this.texA },
      uCellB: { value: this.texB },
      uCellC: { value: this.texC },
      uVeinTex: { value: this.texVein },
      uVeinExtent: { value: veinExtent },
      uVoidLine: { value: voidLine(stone.plan) },
      uVisibleDepth: { value: VOID.visibleDepth },
      uFadeDepth: { value: VOID.fadeDepth },
      uHazeColor: { value: new THREE.Vector3(VOID.hazeColor[0], VOID.hazeColor[1], VOID.hazeColor[2]) },
      uHazeShare: { value: VOID.hazeShare },
      uContactHeight: { value: VOID.contactHeight },
      uContactStrength: { value: VOID.contactStrength },
      uPitRimLine: { value: rimLine ?? 0 },
      uPitActive: { value: rimLine !== null ? 1 : 0 },
      uPitVisibleDepth: { value: VOID.pitVisibleDepth },
      uPitFadeDepth: { value: VOID.pitFadeDepth },
      uPitWallHaze: { value: VOID.pitWallHaze },
      uPitFloorHaze: { value: VOID.pitFloorHaze },
      uPitGridKeep: { value: VOID.pitGridKeep },
      uLowerDarken: { value: FACES.lowerDarken },
      uBanding: { value: FACES.banding },
      uMottle: { value: FACES.mottle },
      uHueMottle: { value: FACES.hueMottle ?? 0 },
      uGrit: { value: FACES.grit },
      uSideGrit: { value: FACES.sideGrit ?? 1 },
      uFracture: { value: FACES.fracture },
      uTopCrackChance: { value: FACES.topCrackChance ?? 0.35 },
      uSecondCrackChance: { value: FACES.secondCrackChance ?? 0 },
      uEdgeWear: { value: FACES.edgeWear },
      uTopColor: { value: new THREE.Vector3(FACES.topColor[0], FACES.topColor[1], FACES.topColor[2]) },
      uSideColor: { value: new THREE.Vector3(FACES.sideColor[0], FACES.sideColor[1], FACES.sideColor[2]) },
      uOutsideColor: { value: new THREE.Vector3(FACES.outsideColor[0], FACES.outsideColor[1], FACES.outsideColor[2]) },
      uOutsideFade: { value: FACES.outsideFade },
      uGroutColor: { value: new THREE.Vector3(GROUT.color[0], GROUT.color[1], GROUT.color[2]) },
      uGroutEdge: { value: GROUT.edge },
      uGroutDepthFade: { value: GROUT.depthFade },
      uGoldColor: { value: new THREE.Vector3(GOLD.color[0], GOLD.color[1], GOLD.color[2]) },
      uGoldWidth: { value: GOLD.width },
      uGoldWidthVar: { value: GOLD.widthVariation ?? 0 },
      uGoldRestGlow: { value: GOLD.restGlow },
      uGoldFlareGlow: { value: GOLD.flareGlow },
      uGoldHalo: { value: GOLD.halo },
      uGoldMargin: { value: GOLD.margin },
    }
    const faces = columnFaces(stone.cells, (c) => isPlayableCell(c, stone.plan), FACES, this.detail.chips)
    this.geometry = buildGeometry(stone.cells, faces)
    this.material = makeMaterial(fieldUniforms, this.detail)
    this.depthMaterial = makeDepthMaterial(fieldUniforms)
    this.normalMaterial = makeNormalMaterial(fieldUniforms)

    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.customDepthMaterial = this.depthMaterial
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
  }

  /** Set every column's resting height immediately and update contact AO. */
  snap(tops: Float32Array): void {
    const A = this.dataA
    for (let idx = 0; idx < this.cells.length; idx++) {
      const ci = this.cells[idx].i
      const top = tops[idx] ?? 0
      this.topByIndex[ci] = top
      const off = ci * 4
      A[off] = top
      A[off + 1] = Math.max(top + BOTTOM, 0.3)
      A[off + 2] = 0
      A[off + 3] = 0
    }
    this.texA.needsUpdate = true
    this.computeAO()
  }

  /** Free GPU geometry, materials, and column state textures. */
  dispose(): void {
    this.geometry.dispose()
    this.material.dispose()
    this.depthMaterial.dispose()
    this.normalMaterial.dispose()
    this.texA.dispose()
    this.texB.dispose()
    this.texC.dispose()
    this.texVein.dispose()
  }

  private initLook(stone: Stone): void {
    const { n, sq } = stone.plan
    const B = this.dataB
    const C = this.dataC
    for (const c of stone.cells) {
      const s = c.sx >= 0 && c.sy >= 0 ? sq[c.sy * n + c.sx] : null
      const playable = isPlayableCell(c, stone.plan)
      const wallish = !s || s.kind === 'wall' || (s.kind === 'block' && Boolean(s.wallish))
      // B.w: 2 = wall/outside (cutaway + darker top, no grid), 1 = in-room floor/door/entry (grid), 0 = void/tall obstacle.
      const grid = wallish ? 2 : s && (playable || s.kind === 'door' || s.kind === 'entry') ? 1 : 0
      const tint = s && s.kind !== 'wall' ? 0.7 : 0.15
      const polish = s?.feature === 'polished-floor' ? 1 : 0
      const off = c.i * 4
      B[off + 1] = tint
      B[off + 2] = polish
      B[off + 3] = grid
      C[off + 1] = s?.kind === 'drop' ? 1 : 0
    }
    this.texB.needsUpdate = true
    this.texC.needsUpdate = true
  }

  private computeAO(): void {
    const B = this.dataB
    const C = this.dataC
    for (const c of this.cells) {
      const h = this.topByIndex[c.i]
      let occ = 0
      let minNb = Infinity
      for (const j of c.nb) {
        const nh = this.topByIndex[j]
        occ += Math.min(1, Math.max(0, (nh - h) / 1.4))
        if (nh < minNb) minNb = nh
      }
      B[c.i * 4] = 1 - 0.6 * Math.min(1, occ / Math.max(3, c.nb.length * 0.6))
      C[c.i * 4] = c.nb.length > 0 ? minNb : h
    }
    this.texB.needsUpdate = true
    this.texC.needsUpdate = true
  }
}
