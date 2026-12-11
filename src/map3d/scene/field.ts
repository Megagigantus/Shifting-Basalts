// Static basalt column field mesh: one merged BufferGeometry with per-column
// state stored in three float DataTextures read via texelFetch in custom shaders.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Stone } from '../plan/build'
import { columnFaces, FACES, type ColumnFace, type DrumKind } from '../plan/faces'
import type { Cell } from '../plan/lattice'
import type { Plan, Sq } from '../plan/layout'
import { GOLD, GOLD_BOSS, goldConfigFor, groutGold, veinDistanceField, veinNetwork, type GroutEdge } from '../plan/veins'
import { DARKNESS } from './darkness'
import {
  columnHeight,
  dropDuration,
  dropStart,
  flareAt,
  MOTION,
  segmentDone,
  waveDuration,
  waveStart,
  type ColumnSegment,
} from './motion'
import type { QualitySettings } from './quality'

export const CHAMFER = 0.045
export const CELL_TEX_WIDTH = 1024
const TEXW = CELL_TEX_WIDTH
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
  paverTints: true,
  maxDrums: 4,
  maxCreatureParts: 600,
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
attribute float aK; attribute float aCell; attribute vec2 aCtr; attribute float aDy; attribute float aRimDy; attribute vec2 aLean; attribute float aTone; attribute vec3 aWear; attribute vec2 aSide; attribute float aFace; attribute float aGoldEdge;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vDepth; varying float vRimDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed; flat varying float vTone; varying vec3 vWear; varying float vGrout; varying vec2 vTopXz; varying vec2 vSide; flat varying float vFace; varying float vGoldEdge;
`

const VERT_BODY = /* glsl */ `
  int ci = int(aCell + 0.5);
  ivec2 tc = ivec2(ci % ${TEXW}, ci / ${TEXW});
  vec4 A = texelFetch(uCellA, tc, 0);
  vec4 B = texelFetch(uCellB, tc, 0);
  vec4 C = texelFetch(uCellC, tc, 0);
  float off = aK < 0.5 ? aDy : (aK < 1.5 ? aDy : (aK < 2.5 ? -A.y : max(aDy, -A.y)));
  // Cutaway: walls between the camera and the room drop to knee height.
  float isWall = step(1.5, B.w);
  float along = dot(aCtr, uCam);
  float cut = isWall * uCut * smoothstep(uHalfN - 1.6, uHalfN - 0.6, along);
  float topY = mix(A.x, min(A.x, 0.55 + fract(sin(aCell * 12.9898) * 43758.5) * 0.35), cut);
  transformed.y = topY + off;
  if (A.z > 0.5) transformed.xz += vec2(sin(uTime * 61.0 + aCell), cos(uTime * 53.0 + aCell * 1.7)) * 0.025;
  vTopXz = transformed.xz;
  transformed.xz += aLean * (topY - transformed.y);
  vA = A; vB = B; vC = C; vDepth = max(0.0, -off); vRimDepth = max(0.0, topY + aRimDy - transformed.y); vCtr = aCtr; vCut = cut; vSeed = fract(sin(aCell * 0.1731 + 1.3) * 43758.5453);
  vTone = aTone; vWear = aWear; vGrout = clamp(aK, 0.0, 1.0); vSide = aSide; vFace = aFace; vGoldEdge = aGoldEdge;
  vWp = transformed; vNo = normal;
`

const COS_20_DEG = 0.93969262

interface VertexSpec {
  x: number
  z: number
  k: number
  dy: number
  rimDy: number
  rim: number
  chip: number
  sideU: number
  sideW: number
  nose: number
}

export function isPlayableCell(c: Cell, plan: Stone['plan']): boolean {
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

/** Classify a column cell for drum-break planning. */
export function drumKind(c: Cell, plan: Stone['plan']): DrumKind {
  const { n, sq } = plan
  if (c.sx < 0 || c.sy < 0 || c.sx >= n || c.sy >= n) return 'outside'
  const s = sq[c.sy * n + c.sx]
  if (!s || s.kind === 'void') return 'outside'
  if (s.kind === 'wall' || s.wallish) return 'wall'
  if (isPlayableCell(c, plan)) return 'walk'
  if (s.kind === 'block') return 'block'
  return 'wall'
}

/** Unit horizontal downhill direction for a stair tread cell, or null for non-stair cells. */
export function stairDownDir(
  c: Pick<Cell, 'sx' | 'sy' | 'x' | 'z'>,
  plan: Plan,
): [number, number] | null {
  const { n, sq } = plan
  if (c.sx < 0 || c.sy < 0 || c.sx >= n || c.sy >= n) return null
  const s = sq[c.sy * n + c.sx]
  if (!s || !s.stair) return null

  let gx = 0
  let gz = 0
  if (plan.stairRise) {
    const step = 0.25
    const h0 = plan.stairRise(c.x, c.z)
    const hxp = plan.stairRise(c.x + step, c.z)
    const hxm = plan.stairRise(c.x - step, c.z)
    const hzp = plan.stairRise(c.x, c.z + step)
    const hzm = plan.stairRise(c.x, c.z - step)
    if (hxp !== null && hxm !== null) gx = (hxp - hxm) / (2 * step)
    else if (hxp !== null && h0 !== null) gx = (hxp - h0) / step
    else if (hxm !== null && h0 !== null) gx = (h0 - hxm) / step
    if (hzp !== null && hzm !== null) gz = (hzp - hzm) / (2 * step)
    else if (hzp !== null && h0 !== null) gz = (hzp - h0) / step
    else if (hzm !== null && h0 !== null) gz = (h0 - hzm) / step
    gx = -gx
    gz = -gz
  } else {
    const walkNb = (x: number, y: number): Sq | null => {
      if (x < 0 || y < 0 || x >= n || y >= n) return null
      const nb = sq[y * n + x]
      return nb && (nb.stair || nb.kind === 'floor') ? nb : null
    }
    const left = walkNb(c.sx - 1, c.sy)
    const right = walkNb(c.sx + 1, c.sy)
    const up = walkNb(c.sx, c.sy - 1)
    const down = walkNb(c.sx, c.sy + 1)
    if (left && right) gx = (left.h - right.h) * 0.5
    else if (left) gx = left.h - s.h
    else if (right) gx = s.h - right.h
    if (up && down) gz = (up.h - down.h) * 0.5
    else if (up) gz = up.h - s.h
    else if (down) gz = s.h - down.h
  }

  const len = Math.sqrt(gx * gx + gz * gz)
  if (len < 1e-6) return null
  return [gx / len, gz / len]
}

/** A BufferGeometry as plain typed arrays, so a worker can hand it to the main thread without three.js objects. */
export interface GeometryArrays {
  attributes: Record<string, { array: Float32Array; itemSize: number }>
  index: Uint32Array | Uint16Array | null
  /** Bounding sphere [cx, cy, cz, radius], measured where the geometry was built: three.js would otherwise
   * measure all ~2M vertices on the first draw (to depth-sort it), a ~100 ms stall on the main thread. */
  sphere: [number, number, number, number] | null
}

/** A baked gold vein distance field (see veinDistanceField). */
export interface VeinFieldData {
  data: Uint8Array
  size: number
  extent: number
}

/** The slow-to-build parts of a ColumnField, made elsewhere (a worker) from the same functions and inputs. */
export interface PrebuiltParts {
  veinField: VeinFieldData | null
  geometry: GeometryArrays
}

/** Copy a view into its own exactly-sized buffer unless it already is one (so a transfer sends no spare capacity). */
function compactArray<T extends Float32Array | Uint8Array | Uint16Array | Uint32Array>(a: T): T {
  return a.byteOffset === 0 && a.buffer.byteLength === a.byteLength ? a : (a.slice() as T)
}

/** Pull the typed arrays out of a BufferGeometry (compacted so each owns its buffer). */
export function geometryToArrays(g: THREE.BufferGeometry): GeometryArrays {
  const attributes: GeometryArrays['attributes'] = {}
  for (const name of Object.keys(g.attributes)) {
    const attr = g.getAttribute(name) as THREE.BufferAttribute
    attributes[name] = { array: compactArray(attr.array as Float32Array), itemSize: attr.itemSize }
  }
  const idx = g.index ? (g.index.array as Uint32Array | Uint16Array) : null
  if (!g.boundingSphere && g.getAttribute('position')) g.computeBoundingSphere()
  const bs = g.boundingSphere
  const sphere: GeometryArrays['sphere'] = bs ? [bs.center.x, bs.center.y, bs.center.z, bs.radius] : null
  return { attributes, index: idx ? compactArray(idx) : null, sphere }
}

/** Rebuild a BufferGeometry from the arrays made by geometryToArrays. */
export function arraysToGeometry(a: GeometryArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry()
  for (const name of Object.keys(a.attributes)) {
    const { array, itemSize } = a.attributes[name]
    g.setAttribute(name, new THREE.BufferAttribute(array, itemSize))
  }
  if (a.index) g.setIndex(new THREE.BufferAttribute(a.index, 1))
  if (a.sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(a.sphere[0], a.sphere[1], a.sphere[2]), a.sphere[3])
  return g
}

/** Build the merged basalt column BufferGeometry for all cells. */
export function buildGeometry(
  cells: Cell[],
  faces: ColumnFace[],
  maxDrums = DEFAULT_DETAIL.maxDrums,
  groutEdges?: GroutEdge[],
): THREE.BufferGeometry {
  // Typed-array writer: every shift rebuilds this geometry (up to ~2.6M vertices), and growing 14
  // number[] lists with push() then copying them into Float32BufferAttribute froze the main thread.
  // Writing straight into doubling Float32Arrays (trimmed with subarray at the end) avoids both costs.
  let cap = 1 << 16
  let count = 0
  let pos = new Float32Array(cap * 3)
  let nor = new Float32Array(cap * 3)
  let kind = new Float32Array(cap)
  let cid = new Float32Array(cap)
  let ctr = new Float32Array(cap * 2)
  let dyAttr = new Float32Array(cap)
  let rimDyAttr = new Float32Array(cap)
  let leanAttr = new Float32Array(cap * 2)
  let toneAttr = new Float32Array(cap)
  let wearAttr = new Float32Array(cap * 3)
  let sideAttr = new Float32Array(cap * 2)
  let faceAttr = new Float32Array(cap)
  let goldEdgeAttr = new Float32Array(cap)
  let noseAttr = new Float32Array(cap)
  const growTo = (a: Float32Array, itemSize: number): Float32Array<ArrayBuffer> => {
    const out = new Float32Array(cap * itemSize)
    out.set(a)
    return out
  }
  const ensureRoom = (extra: number) => {
    if (count + extra <= cap) return
    while (count + extra > cap) cap *= 2
    pos = growTo(pos, 3)
    nor = growTo(nor, 3)
    kind = growTo(kind, 1)
    cid = growTo(cid, 1)
    ctr = growTo(ctr, 2)
    dyAttr = growTo(dyAttr, 1)
    rimDyAttr = growTo(rimDyAttr, 1)
    leanAttr = growTo(leanAttr, 2)
    toneAttr = growTo(toneAttr, 1)
    wearAttr = growTo(wearAttr, 3)
    sideAttr = growTo(sideAttr, 2)
    faceAttr = growTo(faceAttr, 1)
    goldEdgeAttr = growTo(goldEdgeAttr, 1)
    noseAttr = growTo(noseAttr, 1)
  }
  const writeVertex = (
    v: VertexSpec,
    nx: number,
    ny: number,
    nz: number,
    lx: number,
    lz: number,
    c: Cell,
    face: ColumnFace,
    faceKind: number,
    goldEdge: number,
  ) => {
    const i = count++
    const i2 = i * 2
    const i3 = i * 3
    pos[i3] = v.x
    pos[i3 + 1] = 0
    pos[i3 + 2] = v.z
    nor[i3] = nx
    nor[i3 + 1] = ny
    nor[i3 + 2] = nz
    kind[i] = v.k
    cid[i] = c.i
    ctr[i2] = c.x
    ctr[i2 + 1] = c.z
    dyAttr[i] = v.dy
    rimDyAttr[i] = v.rimDy
    leanAttr[i2] = lx
    leanAttr[i2 + 1] = lz
    toneAttr[i] = face.tone
    wearAttr[i3] = v.rim
    wearAttr[i3 + 1] = v.chip
    wearAttr[i3 + 2] = face.wear
    sideAttr[i2] = v.sideU
    sideAttr[i2 + 1] = v.sideW
    faceAttr[i] = faceKind
    goldEdgeAttr[i] = goldEdge
    noseAttr[i] = v.nose
  }
  const drumCap = Math.max(0, Math.floor(maxDrums))
  const goldByCell = new Map<number, Set<number>>()
  if (groutEdges) {
    for (let i = 0; i < groutEdges.length; i++) {
      const ge = groutEdges[i]
      let set = goldByCell.get(ge.cell)
      if (!set) {
        set = new Set<number>()
        goldByCell.set(ge.cell, set)
      }
      set.add(ge.edge)
    }
  }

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
    faceKind: number,
    goldEdge = 0,
  ) => {
    const lx = face.lean[0]
    const lz = face.lean[1]
    let minNonBot = 0
    if (v0.k !== 2 && v0.dy < minNonBot) minNonBot = v0.dy
    if (v1.k !== 2 && v1.dy < minNonBot) minNonBot = v1.dy
    if (v2.k !== 2 && v2.dy < minNonBot) minNonBot = v2.dy
    const botOff = minNonBot < -0.5 ? minNonBot - 1 : -1
    const off0 = v0.k === 2 ? botOff : v0.dy
    const off1 = v1.k === 2 ? botOff : v1.dy
    const off2 = v2.k === 2 ? botOff : v2.dy
    const ax = v0.x - lx * off0
    const az = v0.z - lz * off0
    const ux = v1.x - lx * off1 - ax
    const uy = off1 - off0
    const uz = v1.z - lz * off1 - az
    const vx = v2.x - lx * off2 - ax
    const vy = off2 - off0
    const vz = v2.z - lz * off2 - az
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
    ensureRoom(3)
    writeVertex(v0, nx, ny, nz, lx, lz, c, face, faceKind, goldEdge)
    if (flip) {
      writeVertex(v2, nx, ny, nz, lx, lz, c, face, faceKind, goldEdge)
      writeVertex(v1, nx, ny, nz, lx, lz, c, face, faceKind, goldEdge)
    } else {
      writeVertex(v1, nx, ny, nz, lx, lz, c, face, faceKind, goldEdge)
      writeVertex(v2, nx, ny, nz, lx, lz, c, face, faceKind, goldEdge)
    }
  }

  for (let idx = 0; idx < cells.length; idx++) {
    const c = cells[idx]
    const face = faces[idx]
    const ring = face.ring
    const m = ring.length
    if (m < 3) continue
    const cellGold = goldByCell.get(idx)
    const polyLen = c.poly.length
    const segs = cellGold && polyLen > 0 && m % polyLen === 0 ? m / polyLen : 0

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
      const nose = rv.nose ?? 0

      inner[i] = { x: ix, z: iz, k: 0, dy: dyTop, rimDy: dyTop, rim: 0, chip: chip * 0.65, sideU: 0, sideW: 0, nose }
      outerTop[i] = { x: rv.x, z: rv.z, k: 1, dy: dyCham, rimDy: dyCham, rim: 0, chip, sideU: 0, sideW: 0, nose }
      outerBot[i] = { x: rv.x, z: rv.z, k: 2, dy: dyCham, rimDy: dyCham, rim: 0, chip: 0, sideU: 0, sideW: 0, nose: 0 }
    }

    const drums = face.drums.slice(0, 1 + drumCap)
    const drumCount = drums.length
    const drumX: Float64Array[] = []
    const drumZ: Float64Array[] = []
    if (drumCount > 1) {
      for (let d = 0; d < drumCount; d++) {
        const xs = new Float64Array(m)
        const zs = new Float64Array(m)
        const dm = drums[d]
        if (d === 0) {
          for (let i = 0; i < m; i++) {
            xs[i] = ring[i].x
            zs[i] = ring[i].z
          }
        } else {
          for (let i = 0; i < m; i++) {
            const dx = ring[i].x - c.x
            const dz = ring[i].z - c.z
            const r = Math.sqrt(dx * dx + dz * dz) || 1
            const f = Math.max(0.05, (r - dm.inset) / r)
            xs[i] = c.x + dx * f + dm.shift[0]
            zs[i] = c.z + dz * f + dm.shift[1]
          }
        }
        drumX.push(xs)
        drumZ.push(zs)
      }
    }

    const edgeLen = new Float64Array(m)
    const edgeDx = new Float64Array(m)
    const edgeDz = new Float64Array(m)
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const dx = ring[j].x - ring[i].x
      const dz = ring[j].z - ring[i].z
      const len = Math.sqrt(dx * dx + dz * dz)
      edgeLen[i] = len
      if (len > 1e-9) {
        edgeDx[i] = dx / len
        edgeDz[i] = dz / len
      }
    }

    const isCorner = new Uint8Array(m)
    let startCorner = -1
    for (let i = 0; i < m; i++) {
      const prev = (i - 1 + m) % m
      const dot = edgeDx[prev] * edgeDx[i] + edgeDz[prev] * edgeDz[i]
      if (dot < COS_20_DEG) {
        isCorner[i] = 1
        if (startCorner < 0) startCorner = i
      }
    }
    if (startCorner < 0) {
      isCorner[0] = 1
      startCorner = 0
    }

    const uStart = new Float64Array(m)
    const uEnd = new Float64Array(m)
    const sideW = new Float64Array(m)
    const sideOfSeg = new Int32Array(m)
    const sideLengths: number[] = []
    let cur = startCorner
    let visited = 0
    while (visited < m) {
      let sideLen = 0
      let segCount = 0
      while (segCount < m) {
        const seg = (cur + segCount) % m
        sideLen += edgeLen[seg]
        segCount++
        const nextV = (cur + segCount) % m
        if (isCorner[nextV]) break
      }
      const sideIdx = sideLengths.length
      sideLengths.push(sideLen)
      let accum = 0
      for (let s = 0; s < segCount; s++) {
        const seg = (cur + s) % m
        uStart[seg] = accum
        accum += edgeLen[seg]
        uEnd[seg] = accum
        sideW[seg] = sideLen
        sideOfSeg[seg] = sideIdx
      }
      cur = (cur + segCount) % m
      visited += segCount
    }

    const wideSides: number[] = []
    for (let si = 0; si < sideLengths.length; si++) {
      if (sideLengths[si] >= 0.22) wideSides.push(si)
    }
    const sidePool = wideSides.length > 0 ? wideSides : sideLengths.map((_, si) => si)
    const pickFrac = ((Math.imul(c.i + 1, 0x9e3779b1) >>> 0) % 10007) / 10007
    const chosenSide = sidePool[Math.floor(pickFrac * sidePool.length) % sidePool.length] ?? 0

    const rAvg = rSum / m
    const centerV: VertexSpec = {
      x: c.x,
      z: c.z,
      k: 0,
      dy: 0,
      rimDy: 0,
      rim: rAvg / Math.max(face.chamfer, 1e-4),
      chip: 0,
      sideU: 0,
      sideW: 0,
      nose: 0,
    }

    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      tri(centerV, inner[i], inner[j], 0, 1, 0, c, face, 0)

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
      const segGold = segs > 0 && cellGold!.has(Math.floor(i / segs)) ? 1 : 0
      tri(inner[i], outerTop[i], outerTop[j], ox, 1, oz, c, face, 1, segGold)
      tri(inner[i], outerTop[j], inner[j], ox, 1, oz, c, face, 1, segGold)

      const sideMag = sideOfSeg[i] === chosenSide ? 3 : 2
      const sideFace = ex * -oz + ez * ox >= 0 ? sideMag : -sideMag
      if (drumCount <= 1) {
        const sTopI: VertexSpec = { ...outerTop[i], sideU: uStart[i], sideW: sideW[i] }
        const sBotI: VertexSpec = { ...outerBot[i], sideU: uStart[i], sideW: sideW[i] }
        const sTopJ: VertexSpec = { ...outerTop[j], sideU: uEnd[i], sideW: sideW[i] }
        const sBotJ: VertexSpec = { ...outerBot[j], sideU: uEnd[i], sideW: sideW[i] }
        tri(sTopI, sBotI, sBotJ, ox, 0, oz, c, face, sideFace, segGold)
        tri(sTopI, sBotJ, sTopJ, ox, 0, oz, c, face, sideFace, segGold)
      } else {
        const dyChamI = outerTop[i].dy
        const dyChamJ = outerTop[j].dy
        for (let d = 0; d < drumCount; d++) {
          const curX = drumX[d]
          const curZ = drumZ[d]
          const topI: VertexSpec =
            d === 0
              ? { ...outerTop[i], sideU: uStart[i], sideW: sideW[i] }
              : {
                  x: curX[i],
                  z: curZ[i],
                  k: 3,
                  dy: dyChamI - drums[d].depth,
                  rimDy: dyChamI,
                  rim: 0,
                  chip: 0,
                  sideU: uStart[i],
                  sideW: sideW[i],
                  nose: 0,
                }
          const topJ: VertexSpec =
            d === 0
              ? { ...outerTop[j], sideU: uEnd[i], sideW: sideW[i] }
              : {
                  x: curX[j],
                  z: curZ[j],
                  k: 3,
                  dy: dyChamJ - drums[d].depth,
                  rimDy: dyChamJ,
                  rim: 0,
                  chip: 0,
                  sideU: uEnd[i],
                  sideW: sideW[i],
                  nose: 0,
                }

          if (d < drumCount - 1) {
            const next = drums[d + 1]
            const notchTopDepth = Math.max(drums[d].depth, next.depth - next.notch)
            const botI: VertexSpec = {
              x: curX[i],
              z: curZ[i],
              k: 3,
              dy: dyChamI - notchTopDepth,
              rimDy: dyChamI,
              rim: 0,
              chip: 0,
              sideU: uStart[i],
              sideW: sideW[i],
              nose: 0,
            }
            const botJ: VertexSpec = {
              x: curX[j],
              z: curZ[j],
              k: 3,
              dy: dyChamJ - notchTopDepth,
              rimDy: dyChamJ,
              rim: 0,
              chip: 0,
              sideU: uEnd[i],
              sideW: sideW[i],
              nose: 0,
            }
            tri(topI, botI, botJ, ox, 0, oz, c, face, sideFace, d === 0 ? segGold : 0)
            tri(topI, botJ, topJ, ox, 0, oz, c, face, sideFace, d === 0 ? segGold : 0)

            const nxtX = drumX[d + 1]
            const nxtZ = drumZ[d + 1]
            const nTopI: VertexSpec = {
              x: curX[i],
              z: curZ[i],
              k: 3,
              dy: dyChamI - notchTopDepth,
              rimDy: dyChamI,
              rim: 0,
              chip: 0,
              sideU: 0,
              sideW: 0,
              nose: 0,
            }
            const nTopJ: VertexSpec = {
              x: curX[j],
              z: curZ[j],
              k: 3,
              dy: dyChamJ - notchTopDepth,
              rimDy: dyChamJ,
              rim: 0,
              chip: 0,
              sideU: 0,
              sideW: 0,
              nose: 0,
            }
            const nBotI: VertexSpec = {
              x: nxtX[i],
              z: nxtZ[i],
              k: 3,
              dy: dyChamI - next.depth,
              rimDy: dyChamI,
              rim: 0,
              chip: 0,
              sideU: 0,
              sideW: 0,
              nose: 0,
            }
            const nBotJ: VertexSpec = {
              x: nxtX[j],
              z: nxtZ[j],
              k: 3,
              dy: dyChamJ - next.depth,
              rimDy: dyChamJ,
              rim: 0,
              chip: 0,
              sideU: 0,
              sideW: 0,
              nose: 0,
            }
            tri(nTopI, nBotI, nBotJ, ox, 0.1, oz, c, face, 1)
            tri(nTopI, nBotJ, nTopJ, ox, 0.1, oz, c, face, 1)
          } else {
            const botI: VertexSpec = {
              x: curX[i],
              z: curZ[i],
              k: 2,
              dy: dyChamI,
              rimDy: dyChamI,
              rim: 0,
              chip: 0,
              sideU: uStart[i],
              sideW: sideW[i],
              nose: 0,
            }
            const botJ: VertexSpec = {
              x: curX[j],
              z: curZ[j],
              k: 2,
              dy: dyChamJ,
              rimDy: dyChamJ,
              rim: 0,
              chip: 0,
              sideU: uEnd[i],
              sideW: sideW[i],
              nose: 0,
            }
            tri(topI, botI, botJ, ox, 0, oz, c, face, sideFace)
            tri(topI, botJ, topJ, ox, 0, oz, c, face, sideFace)
          }
        }
      }
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, count * 3), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, count * 3), 3))
  g.setAttribute('aK', new THREE.BufferAttribute(kind.subarray(0, count * 1), 1))
  g.setAttribute('aCell', new THREE.BufferAttribute(cid.subarray(0, count * 1), 1))
  g.setAttribute('aCtr', new THREE.BufferAttribute(ctr.subarray(0, count * 2), 2))
  g.setAttribute('aDy', new THREE.BufferAttribute(dyAttr.subarray(0, count * 1), 1))
  g.setAttribute('aRimDy', new THREE.BufferAttribute(rimDyAttr.subarray(0, count * 1), 1))
  g.setAttribute('aLean', new THREE.BufferAttribute(leanAttr.subarray(0, count * 2), 2))
  g.setAttribute('aTone', new THREE.BufferAttribute(toneAttr.subarray(0, count * 1), 1))
  g.setAttribute('aWear', new THREE.BufferAttribute(wearAttr.subarray(0, count * 3), 3))
  g.setAttribute('aSide', new THREE.BufferAttribute(sideAttr.subarray(0, count * 2), 2))
  g.setAttribute('aFace', new THREE.BufferAttribute(faceAttr.subarray(0, count * 1), 1))
  g.setAttribute('aGoldEdge', new THREE.BufferAttribute(goldEdgeAttr.subarray(0, count * 1), 1))
  g.setAttribute('aNose', new THREE.BufferAttribute(noseAttr.subarray(0, count * 1), 1))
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
  if (detail.paverTints) defines.DETAIL_TINTS = 1
  mat.defines = { ...(mat.defines ?? {}), ...defines }

  const cacheKey = `basalt-field-v24-d${DARKNESS.maxPatches}-${detail.surface ? 1 : 0}${detail.chips ? 1 : 0}${detail.grout ? 1 : 0}${detail.gold ? 1 : 0}${detail.paverTints ? 1 : 0}`
  injectFieldVertex(mat, cacheKey, uniforms, (s) => {
    s.vertexShader =
      'attribute float aNose;\nvarying float vNose;\nvarying vec3 vSideTan;\n' +
      s.vertexShader
        .replace(
          '#include <defaultnormal_vertex>',
          '#include <defaultnormal_vertex>\nvSideTan = normalMatrix * (vec3(-normal.z, 0.0, normal.x) * (aFace < 0.0 ? -1.0 : 1.0));',
        )
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNose = aNose;')
    s.fragmentShader =
      /* glsl */ `
uniform float uTime, uPulse, uGrid, uHalf, uVein, uSeam, uHalfN, uLowerDarken, uBanding, uGrit, uSideGrit, uFracture, uEdgeWear, uOutsideFade, uMottle, uHueMottle, uTopCrackChance, uSecondCrackChance;
uniform float uToneRange, uSideToneRange, uSideFacetTone, uSideMottle, uSideEdgeWear, uSideChipChance, uJointWidth, uJointDarkness, uJointWobble, uTreadNoseLighten;
uniform vec2 uSideBevel, uSideChipSize, uJointCount, uJointDepth;
uniform float uVeinExtent, uGroutEdge, uGroutDepthFade, uGoldWidth, uGoldWidthVar, uGoldRestGlow, uGoldFlareGlow, uGoldHalo, uGoldMargin;
uniform float uGoldSideChance, uGoldSideWander, uGoldSeamGlow, uGoldSeamHalo;
uniform float uGoldGroutBase, uGoldGroutGlow, uGoldGroutWidth, uGoldGroutColorMix, uGoldMinPx;
uniform vec2 uGoldSideLength, uGoldSideBranches;
uniform float uVoidLine, uVisibleDepth, uFadeDepth, uHazeShare, uContactHeight, uContactStrength, uUplight, uUplightHeight;
uniform float uPitRimLine, uPitActive, uPitVisibleDepth, uPitFadeDepth, uPitFloorFadeStart, uPitWallHaze, uPitFloorHaze, uPitGridKeep;
uniform float uIslandStart, uIslandFade;
uniform vec3 uGroutColor, uGoldColor, uTopColor, uSideColor, uOutsideColor, uHazeColor, uUplightColor, uIslandColor;
uniform sampler2D uVeinTex;
uniform vec4 uDark[DARK_MAX];
uniform int uDarkCount;
uniform float uDarkStone, uDarkGridKeep, uDarkEdge;
uniform float uFloorRough, uGridWidth, uGridStrength, uGridChamfer;
uniform vec3 uWallCapTone;
uniform vec3 uPaverTints[4];
uniform vec4 uPaverWeights;
uniform vec3 uPaverStrengths;
uniform float uPaverCloud, uPaverCloudScale;
uniform vec3 uDarkColor;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying float vDepth; varying float vRimDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed; flat varying float vTone; varying vec3 vWear; varying float vGrout; varying vec2 vTopXz; varying vec2 vSide; flat varying float vFace; varying float vGoldEdge; varying float vNose; varying vec3 vSideTan;
float veinLineF; float veinSpecF; float groutF; vec3 veinEmF; float voidFadeF; float voidBlackF; float pitHazeF;
float isTopF; float isChamF; float isSideF; float bevelMaskF; float bevelCornerSignF;
${NOISE_GLSL}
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
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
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
#ifdef DETAIL_GOLD
float sideVeinU(float y, float u0, float sideW, float seed) {
  float w1 = vnoise(vec2(y * 2.4 + seed * 31.7, seed * 17.3)) - 0.5;
  float w2 = vnoise(vec2(y * 6.5 + seed * 53.1, seed * 29.9)) - 0.5;
  float wander = (w1 * 1.4 + w2 * 0.6) * uGoldSideWander;
  float pad = min(0.03, sideW * 0.08);
  return clamp(u0 + wander, pad, max(pad, sideW - pad));
}
vec2 evalSideVein(vec2 su, float sideW, float seed, float wv, float aa) {
  float u0 = mix(0.15, 0.85, hash11(seed * 83.7 + 5.9)) * sideW;
  float sLen = mix(uGoldSideLength.x, uGoldSideLength.y, hash11(seed * 47.1 + 11.3));
  float sLenSafe = max(sLen, 1e-4);
  float uc = sideVeinU(su.y, u0, sideW, seed);
  float ucP = sideVeinU(su.y + 0.01, u0, sideW, seed);
  float ucM = sideVeinU(su.y - 0.01, u0, sideW, seed);
  float slope = (ucP - ucM) * 50.0;
  float perpScale = inversesqrt(1.0 + slope * slope);
  float dPerp = abs(su.x - uc) * perpScale;
  float dyEnd = max(0.0, max(-su.y, su.y - sLen));
  float dMain = length(vec2(dPerp, dyEnd));
  float mainTaper = mix(1.0, 0.35, smoothstep(sLenSafe * 0.8, sLenSafe, su.y));
  float wMain = wv * mainTaper;
  float lineAcc = 1.0 - smoothstep(wMain - aa, wMain + aa, dMain);
  float sdMin = dMain;

  float bCountF = floor(mix(uGoldSideBranches.x, uGoldSideBranches.y + 0.999, hash11(seed * 91.7 + 7.3)));
  float firstDir = u0 < sideW * 0.35 ? 1.0 : (u0 > sideW * 0.65 ? -1.0 : (hash11(seed * 37.9 + 2.1) < 0.5 ? -1.0 : 1.0));
  float pad = min(0.03, sideW * 0.08);
  for (int bi = 0; bi < 4; bi++) {
    if (float(bi) + 0.5 > bCountF) break;
    float bSeed = seed * 53.3 + float(bi) * 19.7 + 3.1;
    float bY0 = mix(0.18, 0.72, hash11(bSeed)) * sLen;
    float bU0 = sideVeinU(bY0, u0, sideW, seed);
    float bSign = (bi == 0 || bi == 2) ? firstDir : -firstDir;
    float bSlope = bSign * mix(0.42, 0.75, hash11(bSeed + 2.9));
    float bLenY = clamp(sLen * 0.28, 0.16, 0.45) * mix(0.65, 1.0, hash11(bSeed + 4.3));
    float bY1 = min(sLen * 0.96, bY0 + bLenY);
    float bU1 = clamp(bU0 + bSlope * (bY1 - bY0), pad, max(pad, sideW - pad));
    vec2 ba = vec2(bU1 - bU0, bY1 - bY0);
    float baLen2 = max(dot(ba, ba), 1e-6);
    vec2 pa = su - vec2(bU0, bY0);
    float bt = clamp(dot(pa, ba) / baLen2, 0.0, 1.0);
    float wobble = (vnoise(vec2(bt * 4.5 + bSeed, bSeed * 2.3)) - 0.5) * uGoldSideWander * 0.8 * sin(bt * 3.14159265);
    vec2 bPerp = vec2(-ba.y, ba.x) * inversesqrt(baLen2);
    float dBr = length(pa - ba * bt - bPerp * wobble);
    float brTaper = mix(0.85, 0.15, bt);
    float wBr = wv * brTaper;
    lineAcc = max(lineAcc, 1.0 - smoothstep(wBr - aa, wBr + aa, dBr));
    sdMin = min(sdMin, dBr);
  }
  return vec2(lineAcc, sdMin);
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
  float absFace = abs(vFace);
  isTopF = 1.0 - step(0.5, absFace);
  isChamF = step(0.5, absFace) * (1.0 - step(1.5, absFace));
  isSideF = step(1.5, absFace);
  float isTop = isTopF;
  float isCham = isChamF;
  float isSide = isSideF;
  bevelMaskF = 0.0;
  bevelCornerSignF = 1.0;
  float seed = vSeed;
  float wallF = step(1.5, vB.w);
  float floorF = step(0.5, vB.w) * (1.0 - wallF);
  // Slate tops and muted basalt sides; per-column tone; darker lower down.
  float topTone = 1.0 + vTone * 2.2;
  float normTone = uToneRange > 1e-4 ? vTone / uToneRange : 0.0;
  float sideTone = 1.0 + normTone * uSideToneRange;
  float tone = mix(sideTone, topTone, isTop + isCham);
  vec3 col = mix(uSideColor, uTopColor, isTop + isCham) * tone;
  float lowerT = smoothstep(0.0, 3.0, vDepth) * clamp(uLowerDarken * 7.0, 0.0, 1.0);
  col = mix(col, uSideColor * 0.35, lowerT * isSide);
  // Sides (always on): soft, low-contrast tonal variation that blends across facet corners.
  vec3 sfP = vec3((vWp.xz - vCtr) * 2.4 + vec2(seed * 17.3, seed * 29.1), vWp.y * 0.22 + seed * 13.7);
  float sfFade = 1.0 - smoothstep(0.4, 1.2, length(fwidth(sfP)));
  float softFacet = snoise(sfP) * sfFade;
  col *= mix(1.0, 1.0 + softFacet * uSideFacetTone, isSide);
#ifdef DETAIL_SURFACE
  vec3 colOff = vec3(seed * 37.1, seed * 19.3, seed * 53.7);
  vec3 tw = triWeights(vNo);
  // Sides: broad, irregular vertical stone banding with slight vertical wander, plus blotchy world-space mottling.
  vec2 sideN = mix(vec2(1.0, 0.0), vNo.xz, isSide);
  float facetId = floor(atan(sideN.y, sideN.x) * 3.0);
  vec2 sideTan = vec2(-sideN.y, sideN.x) / max(length(sideN), 1e-4);
  float faceU = dot(vTopXz - vCtr, sideTan);
  vec2 bandWarp = vec2(
    snoise(vec3(vWp.y * 0.65 + seed * 11.3, seed * 23.1, 3.7)),
    snoise(vec3(vWp.y * 0.65 + seed * 17.9, seed * 31.7, 9.1))
  ) * 0.35;
  vec3 bandP = vec3((vWp.xz - vCtr) * 4.8 + bandWarp + vec2(seed * 31.7, seed * 13.1), vWp.y * 0.35);
  float bandFade = 1.0 - smoothstep(0.35, 1.1, length(fwidth(bandP)));
  float sideBand = snoise(bandP) * bandFade;
  col *= mix(1.0, 1.0 + sideBand * uBanding * 0.14, isSide);
  vec3 smP1 = (vWp + colOff * 0.15) * 1.6;
  vec3 smP2 = (vWp + colOff * 0.15) * 3.8 + vec3(5.3, 11.7, 2.9);
  float smFade1 = 1.0 - smoothstep(0.35, 1.1, length(fwidth(smP1)));
  float smFade2 = 1.0 - smoothstep(0.35, 1.1, length(fwidth(smP2)));
  float sideMott = snoise(smP1) * 0.65 * smFade1 + snoise(smP2) * 0.35 * smFade2;
  float sideBlotch = smoothstep(-0.3, -0.7, sideMott);
  col *= mix(1.0, (1.0 + uSideMottle * sideMott) * (1.0 - 0.12 * sideBlotch * clamp(uSideMottle / 0.18, 0.0, 1.0)), isSide);
  // Tops: soft two-octave blotchy mottling, low-frequency teal/violet hue drift, and darker blotches.
  vec3 mp = vWp + colOff * 0.15;
  float mott = snoise(vec3(mp.xz * 1.4, seed * 3.0)) * 0.6 + snoise(vec3(mp.xz * 3.6, seed * 7.0 + 4.1)) * 0.3;
  float blotch = smoothstep(-0.35, -0.75, mott);
  col *= mix(1.0, (1.0 + uMottle * mott) * (1.0 - 0.15 * blotch), isTop);
  float hueN = clamp(snoise(vec3(vWp.xz * 0.6, 5.7)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 hueTint = mix(vec3(0.9, 1.02, 1.1), vec3(1.05, 0.95, 1.1), hueN);
  col *= mix(vec3(1.0), hueTint, clamp(uHueMottle / 0.08, 0.0, 1.0) * isTop);
  // Floor tops: soft lighter cloud patch inside each paver, faded at distance with fwidth.
  vec3 cloudP = vec3(vWp.xz * uPaverCloudScale + vec2(seed * 19.1, seed * 31.7), seed * 11.3 + 2.7);
  float cloudFade = 1.0 - smoothstep(0.35, 1.2, length(fwidth(cloudP)));
  float cloudN = snoise(cloudP) * cloudFade;
  col *= 1.0 + uPaverCloud * smoothstep(0.1, 0.8, cloudN) * floorF * isTop;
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
  // Sides: 1 to 3 thin, slightly wavy horizontal cross joints with irregular darkness along their length, fading with fwidth.
  float jCountF = floor(mix(uJointCount.x, uJointCount.y + 0.999, hash11(seed * 31.7 + 2.3)));
  float jFw = max(fwidth(vDepth), 1e-4);
  float jFade = (1.0 - smoothstep(0.03, 0.1, jFw)) * isSide;
  float jLineAcc = 0.0;
  for (int ji = 0; ji < 6; ji++) {
    if (float(ji) + 0.5 > jCountF) break;
    float jDepth = mix(uJointDepth.x, uJointDepth.y, hash12(vec2(seed * 47.3, float(ji) * 13.7 + 5.1)));
    float jStep = (hash12(vec2(seed * 61.1 + float(ji) * 9.3, facetId + 23.0)) - 0.5) * 0.08;
    float jWave = (vnoise(vec2(vSide.x * 7.5 + float(ji) * 19.3, seed * 37.0 + facetId * 5.7)) - 0.5) * 2.0 * uJointWobble;
    jWave += (vnoise(vec2(vSide.x * 19.0 + float(ji) * 7.1, seed * 53.0 + facetId * 11.3)) - 0.5) * 0.7 * uJointWobble;
    float signedD = vDepth - (jDepth + jStep + jWave);
    float jDist = abs(signedD);
    float hw = uJointWidth * 0.5;
    float jLine = (1.0 - smoothstep(hw, hw + jFw * 1.1, jDist)) * jFade;
    float jVar = mix(0.45, 1.15, vnoise(vec2(vSide.x * 11.0 + float(ji) * 13.1, seed * 41.3 + facetId * 9.7)));
    jLineAcc = max(jLineAcc, clamp(jLine * jVar, 0.0, 1.0));
  }
  vec3 jointCol = max(col * (1.0 - uJointDarkness), uSideColor * 0.18 + vec3(0.005, 0.008, 0.014));
  col = mix(col, jointCol, jLineAcc);
#endif
  col = mix(col, col * vec3(0.9, 1.03, 1.05), vB.y * isTop);
  // Worn vertical edges (side bevel, always on): rounded corner normal bend + broken, patchy worn stone lightening.
  float sideEdgeDist = min(vSide.x, max(vSide.y - vSide.x, 0.0));
  bevelCornerSignF = vSide.x < vSide.y * 0.5 ? -1.0 : 1.0;
  float bevelBase = mix(uSideBevel.x, uSideBevel.y, hash11(seed * 29.3 + 4.7));
  float bevelNoise = vnoise(vec2(vWp.y * 5.5, (vWp.x * 1.7 + vWp.z * 2.3) * 3.0)) * 0.65
                   + vnoise(vec2(vWp.y * 13.0 + 7.1, (vWp.x * 1.7 + vWp.z * 2.3) * 3.0)) * 0.35;
  float bevelW = bevelBase * mix(0.4, 1.6, bevelNoise);
  float bevelFw = max(fwidth(vSide.x), 1e-4);
  float bevelDistFade = 1.0 - smoothstep(0.03, 0.11, bevelFw);
  bevelMaskF = (1.0 - smoothstep(0.0, max(bevelW, 1e-4), sideEdgeDist)) * isSide * bevelDistFade;
  float edgePatchN = snoise(vec3(vWp.x * 2.1 + vWp.z * 1.9, vWp.y * 1.35 + seed * 17.3, seed * 7.1)) * 0.7
                   + snoise(vec3(vWp.x * 4.3, vWp.y * 3.4 + seed * 29.7, vWp.z * 4.3)) * 0.3;
  float edgePatch = smoothstep(0.18, 0.58, edgePatchN);
  float sideBevelWear = bevelMaskF * edgePatch * (0.35 + 0.4 * vWear.z) * uSideEdgeWear;
  col = mix(col, col * 1.09 + vec3(0.005, 0.006, 0.008), clamp(sideBevelWear, 0.0, 1.0));
#ifdef DETAIL_CHIPS
  // Irregular angular chip spalls along vertical edges and the top rim of side faces.
  vec2 chipSideN = mix(vec2(1.0, 0.0), vNo.xz, isSide);
  float chipFacet = floor(atan(chipSideN.y, chipSideN.x) * 3.0);
  float chipFw = max(max(fwidth(vSide.x), fwidth(vDepth)), 1e-4);
  float chipFade = (1.0 - smoothstep(0.025, 0.065, chipFw)) * isSide;
  float cornerId = vSide.x < vSide.y * 0.5 ? 0.0 : 1.0;
  float vEdgeSeed = chipFacet * 7.3 + cornerId * 13.7;
  float slotH = mix(0.46, 0.78, hash12(vec2(vEdgeSeed + 2.1, seed * 59.3)));
  float vOffY = hash12(vec2(vEdgeSeed + 5.7, seed * 71.9)) * slotH;
  float vDepthShifted = vDepth + vOffY;
  float vSlot = floor(vDepthShifted / slotH);
  float vLocal = vDepthShifted - vSlot * slotH;
  float vKey = vSlot * 31.0 + vEdgeSeed;
  float hasVChip = step(1.0 - uSideChipChance, hash12(vec2(vKey, seed * 83.1)));
  float vSizeR = hash12(vec2(vKey + 3.1, seed * 41.7));
  float vChipW = mix(uSideChipSize.x * 0.65, uSideChipSize.y * 1.35, vSizeR * vSizeR);
  float vChipH = vChipW * mix(0.8, 2.3, hash12(vec2(vKey + 13.3, seed * 53.1)));
  float vPad = min(slotH * 0.34, vChipH * 1.15);
  float vCenterY = mix(vPad, slotH - vPad, hash12(vec2(vKey + 7.9, seed * 67.3)));
  vec2 vP = vec2(sideEdgeDist / max(vChipW, 1e-4), (vLocal - vCenterY) / max(vChipH, 1e-4));
  float vSlant = (hash12(vec2(vKey + 17.7, seed * 29.3)) - 0.5) * 1.1;
  vP.x += vP.y * vSlant;
  float vPoly = max(max(abs(vP.x) * 1.05 + abs(vP.y) * 0.45, abs(vP.y) * 0.95 + abs(vP.x) * 0.35), abs(vP.x - vP.y * 0.65) * 0.9);
  float vWarp = (vnoise(vec2(vWp.y * 19.0 + vKey, sideEdgeDist * 23.0)) - 0.5) * 0.5
              + (vnoise(vec2(vWp.y * 41.0 + vKey * 1.7, sideEdgeDist * 43.0)) - 0.5) * 0.25;
  float vRad = mix(9.0, vPoly + vWarp, hasVChip);
  float slotU = mix(0.24, 0.42, hash12(vec2(chipFacet * 11.3 + 4.1, seed * 61.7)));
  float hOffU = hash12(vec2(chipFacet * 13.9 + 8.3, seed * 79.1)) * slotU;
  float hSideShifted = vSide.x + hOffU;
  float hSlot = floor(hSideShifted / slotU);
  float hLocal = hSideShifted - hSlot * slotU;
  float hKey = hSlot * 29.0 + chipFacet * 19.0 + 100.0;
  float hasHChip = step(1.0 - uSideChipChance * 0.8, hash12(vec2(hKey, seed * 73.7)));
  float hSizeR = hash12(vec2(hKey + 5.3, seed * 47.9));
  float hChipH = mix(uSideChipSize.x * 0.65, uSideChipSize.y * 1.3, hSizeR * hSizeR);
  float hChipW = hChipH * mix(0.85, 2.2, hash12(vec2(hKey + 15.1, seed * 37.3)));
  float hPad = min(slotU * 0.34, hChipW * 1.15);
  float hCenterU = mix(hPad, slotU - hPad, hash12(vec2(hKey + 11.1, seed * 61.3)));
  vec2 hP = vec2((hLocal - hCenterU) / max(hChipW, 1e-4), vRimDepth / max(hChipH, 1e-4));
  float hSlant = (hash12(vec2(hKey + 21.3, seed * 31.1)) - 0.5) * 1.1;
  hP.y += hP.x * hSlant;
  float hPoly = max(max(abs(hP.y) * 1.05 + abs(hP.x) * 0.45, abs(hP.x) * 0.95 + abs(hP.y) * 0.35), abs(hP.y - hP.x * 0.65) * 0.9);
  float hWarp = (vnoise(vec2(vSide.x * 21.0 + hKey, vRimDepth * 23.0)) - 0.5) * 0.5
              + (vnoise(vec2(vSide.x * 43.0 + hKey * 1.7, vRimDepth * 41.0)) - 0.5) * 0.25;
  float hRad = mix(9.0, hPoly + hWarp, hasHChip);
  float cRad = min(vRad, hRad);
  float cInner = (1.0 - smoothstep(0.68, 0.80, cRad)) * chipFade;
  float cRim = smoothstep(0.68, 0.80, cRad) * (1.0 - smoothstep(0.84, 0.96, cRad)) * chipFade;
  col = mix(col, max(col * 0.68, uSideColor * 0.28), cInner);
  col = mix(col, col * 1.07 + vec3(0.005, 0.006, 0.008), cRim * 0.45);
#endif
#ifdef DETAIL_TINTS
  // Per-column stone tint variety picked from a second hash of vSeed against normalised cumulative weights.
  float tintPick = hash11(seed * 97.3 + 13.7);
  vec3 paverTint = tintPick < uPaverWeights.x ? uPaverTints[0]
    : (tintPick < uPaverWeights.y ? uPaverTints[1]
    : (tintPick < uPaverWeights.z ? uPaverTints[2] : uPaverTints[3]));
  float tintStrength = floorF * (isTop + isCham) * uPaverStrengths.x
    + wallF * (isTop + isCham) * uPaverStrengths.y
    + wallF * isSide * uPaverStrengths.z;
  col *= mix(vec3(1.0), paverTint, clamp(tintStrength, 0.0, 1.0));
#endif
  // Edge wear (always on): pale worn chamfer and tight top outer rim, modulated per column and along the rim, plus paler freshly broken chips.
  float wearNoise = mix(0.4, 1.0, clamp(snoise(vec3(vWp.xz * 3.0, 23.1)) * 0.5 + 0.5, 0.0, 1.0));
  float wearAmt = uEdgeWear * vWear.z * wearNoise;
  float topRim = (1.0 - smoothstep(0.0, 0.5, vWear.x)) * isTop;
  float rimWear = clamp(isCham + topRim * 0.75, 0.0, 1.0) * mix(1.0, 0.5, floorF * (isTop + isCham));
  col = mix(col, col * (1.0 + wearAmt * 1.35) + vec3(0.04, 0.048, 0.052) * wearAmt, rimWear);
  float chipFresh = clamp(vWear.y * (isCham + isSide * 0.5 + isTop * 0.3), 0.0, 1.0);
  col = mix(col, col * 1.18 + vec3(0.02, 0.024, 0.028), chipFresh * 0.75);
  // Walls sit darker than the floor so the walkable stone reads first.
  col *= mix(vec3(1.0), uWallCapTone, wallF * (isTop + isCham));
  col *= 1.0 + vNose * uTreadNoseLighten * (isTop + isCham);
#ifdef DETAIL_GROUT
  float chamGrout = isCham * smoothstep(1.0 - uGroutEdge, 1.0, vGrout);
  float sideGrout = isSide * (1.0 - smoothstep(0.05, max(uGroutDepthFade, 0.06), vRimDepth));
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
  float wvPx = max(wv, uGoldMinPx * 0.5 * vPx);
  float vCov = clamp((2.0 * wvPx) / vPx, 0.0, 1.0);
  float vLine = (1.0 - smoothstep(wvPx - vaa, wvPx + vaa, vd)) * vCov;
  float vSurf = clamp(isTop + isCham, 0.0, 1.0);
  float vInExt = 1.0 - smoothstep(uVeinExtent - 0.15, uVeinExtent, max(abs(veinXz.x), abs(veinXz.y)));
  float vRoom = 1.0 - smoothstep(0.0, max(uGoldMargin, 0.1), outD);
  float nonVoid = step(-8.0, vA.x);
  float vMask = vSurf * vInExt * vRoom * nonVoid;

  vec2 sideCoord = vec2(vSide.x, vRimDepth);
  vec2 sideFw = fwidth(sideCoord);
  float sPx = max(max(sideFw.x, sideFw.y), 1e-5);
  float saa = max(sPx, 1e-4);
  float sCov = clamp((2.0 * uGoldWidth) / sPx, 0.0, 1.0);
  float sDistFade = 1.0 - smoothstep(uGoldWidth * 6.0, uGoldWidth * 14.0, sPx);
  float hasSideVein = step(1.0 - uGoldSideChance, hash11(seed * 61.7 + 3.1));
  float sideMask = isSide * (1.0 - floorF) * step(2.5, absFace) * step(0.15, vSide.y) * hasSideVein * vRoom * nonVoid;
  float sLine = 0.0;
  float sd = uGoldHalo + 1.0;
  if (sideMask > 0.001) {
    float sWidthN = clamp(snoise(vec3(sideCoord * 2.5, seed * 17.0 + 11.3)), -1.0, 1.0);
    float swv = uGoldWidth * (1.0 + uGoldWidthVar * sWidthN);
    vec2 sv = evalSideVein(sideCoord, vSide.y, seed, swv, saa);
    sLine = sv.x * sCov * sDistFade;
    sd = sv.y;
  }

  float topVeinF = vLine * uVein * vMask;
  float sideVeinF = sLine * uVein * sideMask;
  veinLineF = max(topVeinF, sideVeinF);
  veinSpecF = max(topVeinF * vCov, sideVeinF * sCov);
  col = mix(col, uGoldColor, veinLineF);

  float topHaloShape = 1.0 - smoothstep(0.0, max(uGoldHalo, 1e-4), vd);
  float sideHaloShape = 1.0 - smoothstep(0.0, max(uGoldHalo, 1e-4), sd);
  float seamF = clamp(uSeam / 6.0, 0.0, 1.0);
  float restLineGlow = uSeam > 0.0 ? uGoldRestGlow * uSeam * uGoldSeamGlow * seamF : 0.0;
  float seamHaloGlow = uGoldSeamHalo * seamF;
  float topHaloEm = topHaloShape * (uPulse * 0.15 + topHaloShape * seamHaloGlow) * uVein * vMask;
  float sideHaloEm = sideHaloShape * (uPulse * 0.15 + sideHaloShape * seamHaloGlow) * uVein * sideMask * mix(1.0, 0.3, vCut);
  float goldEmScale = mix(1.0, 0.3, wallF);
  veinEmF += uGoldColor * (topVeinF * (restLineGlow + uPulse * uGoldFlareGlow) + topHaloEm) * goldEmScale;
  veinEmF += uGoldColor * (sideVeinF * (restLineGlow + uPulse * uGoldFlareGlow) * mix(1.0, 0.3, vCut) + sideHaloEm);
  // Seam gold stays on tops and chamfers; on an exposed side (a tier or pit drop) it painted a wide cream band.
  float gEdge = vGoldEdge * smoothstep(1.0 - uGoldGroutWidth, 1.0, groutF) * (1.0 - isSide);
  col = mix(col, uGoldColor, gEdge * uGoldGroutColorMix);
  veinEmF += uGoldColor * gEdge * (max(restLineGlow, uGoldGroutBase) + uPulse * uGoldFlareGlow) * uGoldGroutGlow * goldEmScale;
  veinSpecF = max(veinSpecF, gEdge);
#endif
  // Pit depth haze: walls sink into dark navy haze below the rim; drop floors stay dimly visible.
  float pitBelow = uPitRimLine - vWp.y;
  float pitWallRamp = smoothstep(uPitVisibleDepth, uPitVisibleDepth + max(uPitFadeDepth, 1e-4), pitBelow);
  float isDrop = step(0.5, vC.y);
  float pitWallF = uPitActive * (1.0 - isTop) * pitWallRamp * uPitWallHaze;
  float pitFloorF = uPitActive * isTop * isDrop * smoothstep(uPitFloorFadeStart, uPitVisibleDepth + max(uPitFadeDepth, 1e-4), pitBelow) * uPitFloorHaze;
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
  float gl = max(1.0 - smoothstep(uGridWidth, uGridWidth + gw.x, g.x), 1.0 - smoothstep(uGridWidth, uGridWidth + gw.y, g.y));
  float pitGridScale = mix(1.0, max(1.0 - pitHazeF, uPitGridKeep), uPitActive * isDrop * step(0.0, pitBelow));
  float gridA = gl * (isTop + isCham * uGridChamfer) * uGrid * floorF * (1.0 - outFade) * mix(1.0, uDarkGridKeep, inside) * pitGridScale;
#ifdef DETAIL_GROUT
  gridA *= 1.0 - groutF;
#endif
  col = mix(col, vec3(0.92, 0.88, 0.74), gridA * uGridStrength);
  veinEmF += vec3(0.4, 0.35, 0.25) * gridA * 0.02;
  // Highlight (route, telegraph): a warm rim on the top.
  veinEmF += vec3(1.0, 0.74, 0.32) * vA.w * (0.04 + 0.96 * smoothstep(0.15, 0.4, rimD)) * (isTop + isCham);
  veinEmF *= 1.0 - outFade;
  // Void depth fade: stone sinks through dark navy haze into pure black.
  col = mix(col, uHazeColor, voidHazeF);
  col = mix(col, vec3(0.0), voidBlackF);
  veinEmF *= 1.0 - voidFadeF;
  diffuseColor.rgb = col * mix(1.0, 0.08, outFade);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = 0.9; roughnessFactor = mix(roughnessFactor, uFloorRough, isTopF * (1.0 - step(1.5, vB.w))); roughnessFactor = mix(roughnessFactor, 0.7, isChamF); roughnessFactor = mix(roughnessFactor, 0.38, vB.z * isTopF); roughnessFactor = mix(roughnessFactor, 0.95, groutF); roughnessFactor = mix(roughnessFactor, 0.32, veinSpecF); roughnessFactor = mix(roughnessFactor, 1.0, max(max(max(inside, outFade), voidFadeF), pitHazeF));',
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
if (bevelMaskF > 0.001) {
  float bendAng = bevelMaskF * 0.785398;
  vec3 tanV = vSideTan / max(length(vSideTan), 1e-4);
  normal = normalize(normal * cos(bendAng) + tanV * (bevelCornerSignF * sin(bendAng)));
}`,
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
          // Magical darkness: light stops, leaving cool navy-black; the grid stays faintly readable.
          'outgoingLight *= 1.0 - voidBlackF;\noutgoingLight = mix(outgoingLight, uDarkColor, inside * uDarkStone * (1.0 - min(gridA * 3.0, 1.0)));\n#include <opaque_fragment>',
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
  injectFieldVertex(m, 'basalt-field-depth-v7', uniforms)
  return m
}

function makeNormalMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshNormalMaterial {
  const m = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending })
  injectFieldVertex(m, 'basalt-field-normal-v7', uniforms)
  return m
}

/** Static merged basalt column field built from a deterministic Stone layout. */
export class ColumnField {
  readonly mesh: THREE.Mesh
  readonly normalMaterial: THREE.MeshNormalMaterial
  readonly detail: QualitySettings['detail']
  onLand?: (cellIdx: number, drop: number) => void
  private readonly cells: Cell[]
  private readonly topByIndex: Float32Array
  private readonly segFrom: Float32Array
  private readonly segTo: Float32Array
  private readonly segT0: Float64Array
  private readonly segDur: Float64Array
  private readonly segRipple: Float32Array
  private readonly segFall: Uint8Array
  private readonly segFallFrom: Float32Array
  private readonly segBottom: Float32Array
  private readonly segActive: Uint8Array
  private readonly shakeUntil: Float64Array
  private isBusy = false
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
    detail: Partial<QualitySettings['detail']> = DEFAULT_DETAIL,
    prebuilt?: PrebuiltParts,
  ) {
    this.detail = { ...DEFAULT_DETAIL, ...detail }
    this.cells = stone.cells
    let maxIdx = -1
    for (const c of stone.cells) {
      if (c.i > maxIdx) maxIdx = c.i
    }
    const count = Math.max(1, maxIdx + 1)
    const rows = Math.max(1, Math.ceil(count / TEXW))

    this.topByIndex = new Float32Array(count)
    this.segFrom = new Float32Array(count)
    this.segTo = new Float32Array(count)
    this.segT0 = new Float64Array(count)
    this.segDur = new Float64Array(count)
    this.segRipple = new Float32Array(count)
    this.segFall = new Uint8Array(count)
    this.segFallFrom = new Float32Array(count)
    this.segBottom = new Float32Array(count)
    this.segActive = new Uint8Array(count)
    this.shakeUntil = new Float64Array(count)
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

    // A boss arena gets denser, wider and brighter gold (gold.boss); ordinary rooms use the plain settings.
    const gold = goldConfigFor(stone)
    const bossGold = stone.boss ? GOLD_BOSS : null
    let veinExtent = stone.plan.n * 0.5 + GOLD.margin
    if (this.detail.gold) {
      const df: VeinFieldData = prebuilt?.veinField ?? veinDistanceField(veinNetwork(stone, gold), stone.plan.n, gold)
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
    const goldCfg = map3dData.gold
    const sideLength = goldCfg.sideLength ?? [0.8, 2.6]
    const sideBranches = goldCfg.sideBranches ?? [0, 2]
    const sideBevel = FACES.sideBevel ?? [0.02, 0.04]
    const sideChipSize = FACES.sideChipSize ?? [0.03, 0.08]
    const sideJoints = FACES.sideJoints ?? {
      count: [1, 3] as [number, number],
      depth: [0.35, 3.0] as [number, number],
      width: 0.01,
      darkness: 0.5,
      wobble: 0.02,
    }
    const paverTints = FACES.paverTints
    const tintColors: THREE.Vector3[] = []
    const rawTintWeights: number[] = []
    for (let i = 0; i < 4; i++) {
      const entry = paverTints?.tints?.[i]
      const c = entry?.color ?? [1, 1, 1]
      tintColors.push(new THREE.Vector3(c[0], c[1], c[2]))
      rawTintWeights.push(Math.max(0, entry?.weight ?? 0.25))
    }
    const tintWeightSum = rawTintWeights[0] + rawTintWeights[1] + rawTintWeights[2] + rawTintWeights[3]
    const invTintWeightSum = tintWeightSum > 0 ? 1 / tintWeightSum : 0.25
    const cw0 = rawTintWeights[0] * invTintWeightSum
    const cw1 = cw0 + rawTintWeights[1] * invTintWeightSum
    const cw2 = cw1 + rawTintWeights[2] * invTintWeightSum
    const paverWeights = new THREE.Vector4(cw0, cw1, cw2, 1)
    const paverStrengths = new THREE.Vector3(
      paverTints?.floorStrength ?? 0,
      paverTints?.wallTopStrength ?? 0,
      paverTints?.wallSideStrength ?? 0,
    )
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
      uDarkColor: {
        value: (() => {
          const c = new THREE.Color().setRGB(DARKNESS.color[0], DARKNESS.color[1], DARKNESS.color[2], THREE.SRGBColorSpace)
          return new THREE.Vector3(c.r, c.g, c.b)
        })(),
      },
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
      uPitFloorFadeStart: { value: VOID.dropWall?.floorFadeStart ?? 0.4 },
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
      uFloorRough: { value: FACES.floorRoughness ?? 0.78 },
      uGridWidth: { value: FACES.gridWidth ?? 0.012 },
      uGridStrength: { value: FACES.gridStrength ?? 0.11 },
      uGridChamfer: { value: FACES.gridChamfer ?? 0 },
      uWallCapTone: { value: new THREE.Vector3(...(FACES.wallCapTone ?? [0.24, 0.29, 0.36])) },
      uPaverTints: { value: tintColors },
      uPaverWeights: { value: paverWeights },
      uPaverStrengths: { value: paverStrengths },
      uPaverCloud: { value: paverTints?.cloud ?? 0 },
      uPaverCloudScale: { value: paverTints?.cloudScale ?? 2.2 },
      uTreadNoseLighten: { value: FACES.treadNosing?.lighten ?? 0 },
      uSecondCrackChance: { value: FACES.secondCrackChance ?? 0 },
      uEdgeWear: { value: FACES.edgeWear },
      uToneRange: { value: FACES.toneRange },
      uSideToneRange: { value: FACES.sideToneRange ?? 0.15 },
      uSideFacetTone: { value: FACES.sideFacetTone ?? 0.15 },
      uSideMottle: { value: FACES.sideMottle ?? 0.18 },
      uSideEdgeWear: { value: FACES.sideEdgeWear ?? 0.35 },
      uSideBevel: { value: new THREE.Vector2(sideBevel[0], sideBevel[1]) },
      uSideChipChance: { value: FACES.sideChipChance ?? 0.35 },
      uSideChipSize: { value: new THREE.Vector2(sideChipSize[0], sideChipSize[1]) },
      uJointCount: { value: new THREE.Vector2(sideJoints.count[0], sideJoints.count[1]) },
      uJointDepth: { value: new THREE.Vector2(sideJoints.depth[0], sideJoints.depth[1]) },
      uJointWidth: { value: sideJoints.width },
      uJointDarkness: { value: this.detail.maxDrums > 0 ? 0 : sideJoints.darkness },
      uJointWobble: { value: sideJoints.wobble },
      uTopColor: { value: new THREE.Vector3(FACES.topColor[0], FACES.topColor[1], FACES.topColor[2]) },
      uSideColor: { value: new THREE.Vector3(FACES.sideColor[0], FACES.sideColor[1], FACES.sideColor[2]) },
      uOutsideColor: { value: new THREE.Vector3(FACES.outsideColor[0], FACES.outsideColor[1], FACES.outsideColor[2]) },
      uOutsideFade: { value: FACES.outsideFade },
      uGroutColor: { value: new THREE.Vector3(GROUT.color[0], GROUT.color[1], GROUT.color[2]) },
      uGroutEdge: { value: GROUT.edge },
      uGroutDepthFade: { value: GROUT.depthFade },
      uGoldColor: { value: new THREE.Vector3(GOLD.color[0], GOLD.color[1], GOLD.color[2]) },
      uGoldWidth: { value: gold.width },
      uGoldWidthVar: { value: GOLD.widthVariation ?? 0 },
      uGoldRestGlow: { value: gold.restGlow },
      uGoldFlareGlow: { value: GOLD.flareGlow },
      uGoldHalo: { value: GOLD.halo },
      uGoldMargin: { value: GOLD.margin },
      uGoldSideChance: { value: Math.min(1, (goldCfg.sideChance ?? 0.14) * (bossGold?.sideChanceMult ?? 1)) },
      uGoldSideWander: { value: goldCfg.sideWander ?? 0.05 },
      uGoldSideLength: { value: new THREE.Vector2(sideLength[0], sideLength[1]) },
      uGoldSideBranches: { value: new THREE.Vector2(sideBranches[0], sideBranches[1]) },
      uGoldSeamGlow: { value: goldCfg.seamGlow ?? 1.6 },
      uGoldSeamHalo: { value: goldCfg.seamHalo ?? 0.35 },
      uGoldGroutBase: { value: goldCfg.groutBaseGlow ?? 0.35 },
      uGoldGroutGlow: { value: (goldCfg.groutGlow ?? 1.6) * (bossGold?.groutGlowMult ?? 1) },
      uGoldGroutWidth: { value: goldCfg.groutWidth ?? 0.4 },
      uGoldGroutColorMix: { value: goldCfg.groutColorMix ?? 0.85 },
      uGoldMinPx: { value: goldCfg.minPixelWidth ?? 1.1 },
    }
    if (prebuilt) {
      this.geometry = arraysToGeometry(prebuilt.geometry)
    } else {
      const faces = columnFaces(
        stone.cells,
        (c) => isPlayableCell(c, stone.plan),
        FACES,
        this.detail.chips,
        (c) => drumKind(c, stone.plan),
        (c) => stairDownDir(c, stone.plan),
      )
      const groutEdges = this.detail.gold ? groutGold(stone, gold) : undefined
      this.geometry = buildGeometry(stone.cells, faces, this.detail.maxDrums, groutEdges)
    }
    this.material = makeMaterial(fieldUniforms, this.detail)
    this.depthMaterial = makeDepthMaterial(fieldUniforms)
    this.normalMaterial = makeNormalMaterial(fieldUniforms)

    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.customDepthMaterial = this.depthMaterial
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
  }

  /** True while any column is still animating or shaking. */
  get busy(): boolean {
    return this.isBusy
  }

  /** Live RGBA float DataTexture storing per-column animated top heights in channel R. */
  get cellTexture(): THREE.DataTexture {
    return this.texA
  }

  /** Current (possibly animated) top height of `stone.cells[cellIdx]`. */
  topAt(cellIdx: number): number {
    const cell = this.cells[cellIdx]
    return cell ? this.topByIndex[cell.i] : 0
  }

  /** Set every column's resting height immediately, clear any motion/shake/flare, and update contact AO. */
  snap(tops: Float32Array): void {
    const A = this.dataA
    for (let idx = 0; idx < this.cells.length; idx++) {
      const ci = this.cells[idx].i
      const top = tops[idx] ?? 0
      this.topByIndex[ci] = top
      this.segFrom[ci] = top
      this.segTo[ci] = top
      this.segT0[ci] = 0
      this.segDur[ci] = 0
      this.segRipple[ci] = 0
      this.segFall[ci] = 0
      this.segFallFrom[ci] = top
      this.segBottom[ci] = Math.max(top + BOTTOM, 0.3)
      this.segActive[ci] = 0
      this.shakeUntil[ci] = 0
      const off = ci * 4
      A[off] = top
      A[off + 1] = Math.max(top + BOTTOM, 0.3)
      A[off + 2] = 0
      A[off + 3] = 0
    }
    this.isBusy = false
    this.texA.needsUpdate = true
    this.computeAO()
  }

  /** Animate columns to new heights using per-cell delays and resting ripples (in `stone.cells` order). */
  waveWith(
    tops: Float32Array,
    now: number,
    plan: { delay: Float32Array; ripple: Float32Array; instant?: boolean },
  ): number {
    if (plan.instant) {
      this.snap(tops)
      return 0
    }
    let maxEnd = now
    let anyMoving = false
    let clearedActive = false

    for (let idx = 0; idx < this.cells.length; idx++) {
      const c = this.cells[idx]
      const ci = c.i
      const newTop = tops[idx] ?? 0
      const curTop = this.currentTop(ci, now)
      if (this.segFall[ci]) {
        this.shakeUntil[ci] = 0
        this.dataA[ci * 4 + 2] = 0
        clearedActive = true
      }
      const delay = Math.max(0, plan.delay[idx] ?? 0)
      const t0 = now + delay
      const dur = waveDuration(c.r1)
      const ripple = plan.ripple[idx] ?? 0

      if (Math.abs(newTop - curTop) > 0.01) {
        this.segFrom[ci] = curTop
        this.segTo[ci] = newTop
        this.segT0[ci] = t0
        this.segDur[ci] = dur
        this.segRipple[ci] = 0
        this.segFall[ci] = 0
        this.segActive[ci] = 1
        anyMoving = true
        if (t0 + dur > maxEnd) maxEnd = t0 + dur
      } else if (ripple !== 0) {
        this.segFrom[ci] = newTop
        this.segTo[ci] = newTop
        this.segT0[ci] = t0
        this.segDur[ci] = dur
        this.segRipple[ci] = ripple
        this.segFall[ci] = 0
        this.segActive[ci] = 1
        anyMoving = true
        if (t0 + dur > maxEnd) maxEnd = t0 + dur
      } else if (this.segActive[ci]) {
        this.segActive[ci] = 0
        this.segFall[ci] = 0
        this.segRipple[ci] = 0
        this.dataA[ci * 4 + 3] = 0
        clearedActive = true
      }
    }

    if (clearedActive) this.texA.needsUpdate = true
    if (!anyMoving) return 0
    this.isBusy = true
    return this.remainingSeconds(now, maxEnd)
  }

  /** Animate columns to new heights in a wave from `origin`. Returns seconds until the last column lands. */
  wave(
    tops: Float32Array,
    now: number,
    origin: { x: number; z: number },
    opts?: { ripple?: boolean; instant?: boolean },
  ): number {
    if (opts?.instant) {
      this.snap(tops)
      return 0
    }
    const count = this.cells.length
    const delay = new Float32Array(count)
    const ripple = new Float32Array(count)
    const allowRipple = (opts?.ripple ?? true) && MOTION.wave.ripple > 0
    for (let idx = 0; idx < count; idx++) {
      const c = this.cells[idx]
      const dist = Math.sqrt((c.x - origin.x) * (c.x - origin.x) + (c.z - origin.z) * (c.z - origin.z))
      delay[idx] = waveStart(dist, c.r2, 0)
      if (allowRipple) {
        ripple[idx] = MOTION.wave.ripple * (0.4 + 0.6 * c.r3)
      }
    }
    return this.waveWith(tops, now, { delay, ripple, instant: opts?.instant })
  }

  /** Shudder and then drop the listed columns (indices into `stone.cells`) outward from `centre`. */
  drop(cellIdxs: number[], now: number, centre: { x: number; z: number }): number {
    let maxEnd = now
    let anyDropped = false

    for (const idx of cellIdxs) {
      const c = this.cells[idx]
      if (!c) continue
      const ci = c.i
      const fallFrom = this.currentTop(ci, now)
      const dist = Math.sqrt((c.x - centre.x) * (c.x - centre.x) + (c.z - centre.z) * (c.z - centre.z))
      const t0 = dropStart(dist, c.r1, now)
      const fallDur = dropDuration(fallFrom)

      if (!this.segFall[ci]) {
        this.segBottom[ci] = Math.max(fallFrom + BOTTOM, 0.3)
      }
      this.segFall[ci] = 1
      this.segFallFrom[ci] = fallFrom
      this.segFrom[ci] = fallFrom
      this.segTo[ci] = MOTION.drop.floor
      this.segT0[ci] = t0
      this.segDur[ci] = fallDur
      this.segRipple[ci] = 0
      this.segActive[ci] = 1
      this.shakeUntil[ci] = Math.max(this.shakeUntil[ci], t0)
      anyDropped = true
      if (t0 + fallDur > maxEnd) maxEnd = t0 + fallDur
    }

    if (!anyDropped) return 0
    this.isBusy = true
    return this.remainingSeconds(now, maxEnd)
  }

  /** Shake the listed columns (indices into `stone.cells`) for `seconds`. */
  shake(cellIdxs: number[], now: number, seconds = MOTION.shake.seconds): void {
    if (seconds <= 0) return
    const until = now + seconds
    let anyShaking = false
    for (const idx of cellIdxs) {
      const c = this.cells[idx]
      if (!c) continue
      const ci = c.i
      if (until > this.shakeUntil[ci]) {
        this.shakeUntil[ci] = until
      }
      anyShaking = true
    }
    if (anyShaking) this.isBusy = true
  }

  /**
   * Push the listed columns (indices into `stone.cells`) by `amount` (negative dips, positive lifts) and back to rest over
   * `duration` seconds, starting `delay` seconds from `now`. The motion is a smooth bump, so tokens and props riding the
   * columns follow it. Columns that are already moving to a new height or falling are left alone. Returns seconds until done.
   */
  bump(cellIdxs: number[], now: number, amount: number, duration: number, delay = 0): number {
    if (!Number.isFinite(amount) || amount === 0 || !(duration > 0)) return 0
    const t0 = now + Math.max(0, delay)
    let anyBumped = false
    for (const idx of cellIdxs) {
      const c = this.cells[idx]
      if (!c) continue
      const ci = c.i
      let rest = this.topByIndex[ci]
      if (this.segActive[ci]) {
        // Only a bump or ripple (it returns to the same height) can be replaced; a real move or a fall is left alone.
        if (this.segFall[ci] || this.segFrom[ci] !== this.segTo[ci]) continue
        rest = this.segTo[ci]
      }
      this.segFrom[ci] = rest
      this.segTo[ci] = rest
      this.segT0[ci] = t0
      this.segDur[ci] = duration
      this.segRipple[ci] = amount
      this.segFall[ci] = 0
      this.segActive[ci] = 1
      anyBumped = true
    }
    if (!anyBumped) return 0
    this.isBusy = true
    return this.remainingSeconds(now, t0 + duration)
  }

  /** Advance active column animations to `now` seconds. Returns true while anything is still animating or shaking. */
  update(now: number): boolean {
    if (!this.isBusy) return false

    const A = this.dataA
    let texDirty = false
    let heightChanged = false
    let stillBusy = false
    const landed: [number, number][] = []

    for (let idx = 0; idx < this.cells.length; idx++) {
      const ci = this.cells[idx].i
      const active = this.segActive[ci] === 1
      const shaking = this.shakeUntil[ci] > 0
      if (!active && !shaking) continue

      const off = ci * 4
      if (active) {
        const seg = this.segmentAt(ci)
        const h = columnHeight(seg, now)
        const done = segmentDone(seg, now)
        this.topByIndex[ci] = h
        A[off] = h
        A[off + 1] = seg.falling ? this.segBottom[ci] : Math.max(h + BOTTOM, 0.3)
        A[off + 3] = flareAt(seg, now)
        heightChanged = true
        texDirty = true
        if (done) {
          this.segActive[ci] = 0
          const isRipple = seg.ripple !== 0 && seg.from === seg.to
          const wasFalling = seg.falling
          this.segFall[ci] = 0
          this.segRipple[ci] = 0
          if (!wasFalling && !isRipple) {
            landed.push([idx, Math.abs(seg.to - seg.from)])
          }
        } else {
          stillBusy = true
        }
      }

      if (shaking) {
        if (now < this.shakeUntil[ci]) {
          A[off + 2] = 1
          stillBusy = true
        } else {
          A[off + 2] = 0
          this.shakeUntil[ci] = 0
        }
        texDirty = true
      }
    }

    if (texDirty) this.texA.needsUpdate = true
    if (heightChanged) this.computeAO()
    this.isBusy = stillBusy

    if (this.onLand && landed.length > 0) {
      for (const [idx, dropAmount] of landed) {
        this.onLand(idx, dropAmount)
      }
    }

    return this.isBusy
  }

  private segmentAt(ci: number): ColumnSegment {
    return {
      from: this.segFrom[ci],
      to: this.segTo[ci],
      t0: this.segT0[ci],
      dur: this.segDur[ci],
      ripple: this.segRipple[ci],
      falling: this.segFall[ci] === 1,
      fallFrom: this.segFallFrom[ci],
    }
  }

  private currentTop(ci: number, now: number): number {
    return this.segActive[ci] ? columnHeight(this.segmentAt(ci), now) : this.topByIndex[ci]
  }

  private remainingSeconds(now: number, endTime: number): number {
    let dt = endTime - now
    if (dt <= 0) return 0
    if (now + dt < endTime) {
      dt += 2 * Number.EPSILON * Math.max(1, Math.abs(now), Math.abs(endTime))
    }
    return dt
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
