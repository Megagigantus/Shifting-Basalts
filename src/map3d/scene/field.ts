// Static basalt column field mesh: one merged BufferGeometry with per-column
// state stored in two float DataTextures read via texelFetch in custom shaders.
import * as THREE from 'three'
import type { Stone } from '../plan/build'
import type { Cell } from '../plan/lattice'
import type { QualitySettings } from './quality'

export const CHAMFER = 0.045
const GAP = 0.011
const TEXW = 1024
const BOTTOM = 9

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
uniform sampler2D uCellA; uniform sampler2D uCellB; uniform float uCh; uniform float uTime; uniform vec2 uCam; uniform float uCut; uniform float uHalfN;
attribute float aK; attribute float aCell; attribute vec2 aCtr;
varying vec4 vA; varying vec4 vB; varying float vDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed;
`

const VERT_BODY = /* glsl */ `
  int ci = int(aCell + 0.5);
  ivec2 tc = ivec2(ci % ${TEXW}, ci / ${TEXW});
  vec4 A = texelFetch(uCellA, tc, 0);
  vec4 B = texelFetch(uCellB, tc, 0);
  float off = aK < 0.5 ? 0.0 : (aK < 1.5 ? -uCh : -A.y);
  // Cutaway: walls between the camera and the room drop to knee height.
  float isWall = step(1.5, B.w);
  float along = dot(aCtr, uCam);
  float cut = isWall * uCut * smoothstep(uHalfN - 1.6, uHalfN - 0.6, along);
  float topY = mix(A.x, min(A.x, 0.55 + fract(sin(aCell * 12.9898) * 43758.5) * 0.35), cut);
  transformed.y = topY + off;
  if (A.z > 0.5) transformed.xz += vec2(sin(uTime * 61.0 + aCell), cos(uTime * 53.0 + aCell * 1.7)) * 0.025;
  vA = A; vB = B; vDepth = -off; vCtr = aCtr; vCut = cut; vSeed = fract(sin(aCell * 0.1731 + 1.3) * 43758.5453);
  vWp = transformed; vNo = normal;
`

function shrink(poly: [number, number][], c: [number, number], d: number): [number, number][] {
  return poly.map(([x, z]) => {
    const dx = x - c[0]
    const dz = z - c[1]
    const len = Math.hypot(dx, dz) || 1
    const f = Math.max(0.05, (len - d) / len)
    return [c[0] + dx * f, c[1] + dz * f]
  })
}

function buildGeometry(cells: Cell[]): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const kind: number[] = []
  const cid: number[] = []
  const ctr: number[] = []
  const yOf = (k: number) => (k === 0 ? 0 : k === 1 ? -CHAMFER : -1)

  // Ensure front-facing winding along the face normal regardless of polygon winding.
  const tri = (pts: [[number, number], number][], nx: number, ny: number, nz: number, c: Cell) => {
    const [a, b, d] = pts.map(([p, k]) => [p[0], yOf(k), p[1]])
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const uz = b[2] - a[2]
    const vx = d[0] - a[0]
    const vy = d[1] - a[1]
    const vz = d[2] - a[2]
    const cx = uy * vz - uz * vy
    const cy = uz * vx - ux * vz
    const cz = ux * vy - uy * vx
    const order = cx * nx + cy * ny + cz * nz < 0 ? [0, 2, 1] : [0, 1, 2]
    for (const o of order) {
      const [p, k] = pts[o]
      pos.push(p[0], 0, p[1])
      nor.push(nx, ny, nz)
      kind.push(k)
      cid.push(c.i)
      ctr.push(c.x, c.z)
    }
  }

  for (const c of cells) {
    const poly = c.poly
    const m = poly.length
    if (m < 3) continue
    const cc: [number, number] = [c.x, c.z]
    const side = shrink(poly, cc, GAP)
    const topP = shrink(poly, cc, GAP + CHAMFER)

    for (let i = 1; i < m - 1; i++) {
      tri([[topP[0], 0], [topP[i], 0], [topP[i + 1], 0]], 0, 1, 0, c)
    }

    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const ex = side[j][0] - side[i][0]
      const ez = side[j][1] - side[i][1]
      const len = Math.hypot(ex, ez) || 1
      let ox = ez / len
      let oz = -ex / len
      const mx = (side[i][0] + side[j][0]) / 2 - c.x
      const mz = (side[i][1] + side[j][1]) / 2 - c.z
      if (ox * mx + oz * mz < 0) {
        ox = -ox
        oz = -oz
      }
      const inv = 1 / Math.hypot(ox, 1, oz)
      const cnx = ox * inv
      const cny = inv
      const cnz = oz * inv
      const q0 = topP[i]
      const q1 = topP[j]
      const s0 = side[i]
      const s1 = side[j]
      tri([[q0, 0], [s0, 1], [s1, 1]], cnx, cny, cnz, c)
      tri([[q0, 0], [s1, 1], [q1, 0]], cnx, cny, cnz, c)
      tri([[s0, 1], [s0, 2], [s1, 2]], ox, 0, oz, c)
      tri([[s0, 1], [s1, 2], [s1, 1]], ox, 0, oz, c)
    }
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('aK', new THREE.Float32BufferAttribute(kind, 1))
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cid, 1))
  g.setAttribute('aCtr', new THREE.Float32BufferAttribute(ctr, 2))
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
  const defines: Record<string, number> = {}
  if (detail.surface) defines.DETAIL_SURFACE = 1
  if (detail.chips) defines.DETAIL_CHIPS = 1
  if (detail.grout) defines.DETAIL_GROUT = 1
  if (detail.gold) defines.DETAIL_GOLD = 1
  ;(mat as THREE.MeshStandardMaterial & { defines?: Record<string, number> }).defines = defines

  const cacheKey = `basalt-field-v1-${detail.surface ? 1 : 0}${detail.chips ? 1 : 0}${detail.grout ? 1 : 0}${detail.gold ? 1 : 0}`
  injectFieldVertex(mat, cacheKey, uniforms, (s) => {
    s.fragmentShader =
      /* glsl */ `
uniform float uTime, uPulse, uGrid, uHalf, uVein, uSeam, uHalfN; uniform vec4 uDark[4];
varying vec4 vA; varying vec4 vB; varying float vDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed;
float veinLineF; vec3 veinEmF;
${NOISE_GLSL}
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
  float isTop = step(0.95, vNo.y);
  float isCham = step(0.2, vNo.y) * (1.0 - isTop);
  float seed = vSeed;
  float isSide = 1.0 - isTop - isCham;
  float wallF = step(1.5, vB.w);
  // Blue-teal slate tops, navy-charcoal sides; per column tone; darker lower down.
  float tone = 0.84 + 0.32 * fract(seed * 7.13);
  float band = snoise(vec3(atan(vWp.z - vCtr.y, vWp.x - vCtr.x) * 2.0 + seed * 30.0, vWp.y * 1.4, seed * 9.0));
  vec3 topC = vec3(0.205, 0.275, 0.305), sideC = vec3(0.15, 0.175, 0.215);
  vec3 col = mix(sideC * (0.84 + 0.16 * band), topC, isTop + isCham) * tone;
  col *= mix(clamp(1.0 - vDepth * 0.13, 0.3, 1.0), 1.0, isTop + isCham);
  float mott = snoise(vec3(vWp.xz * 1.7, seed * 3.0)) * 0.5 + snoise(vec3(vWp.xz * 5.0, seed)) * 0.25;
  col *= mix(1.0, 0.93 + 0.1 * mott, isTop);
  col = mix(col, col * vec3(0.9, 1.03, 1.05), vB.y * isTop);
  col *= mix(1.0, 1.06, isCham);
  // Walls sit darker than the floor so the walkable stone reads first.
  col *= mix(1.0, 0.3, wallF * (isTop + isCham));
  // Beyond the room the stone falls away into darkness.
  float outD = max(abs(vCtr.x), abs(vCtr.y)) - uHalfN;
  col *= max(0.05, exp(-max(outD, 0.0) * 0.95));
  col *= 1.0 - 0.6 * vCut;
  // Contact shading, and sunken floors sit in shadow.
  col *= mix(1.0, vB.x, isTop + isCham * 0.7);
  col *= mix(0.22, 1.0, smoothstep(-2.2, -0.2, vA.x));
  float rimD = length(vWp.xz - vCtr);
  // Kintsugi seams: gold runs along the seams between columns in long winding paths.
  float path = abs(snoise(vec3(vWp.xz * 0.28, 1.7)));
  float pathMask = smoothstep(-0.1, 0.4, snoise(vec3(vWp.xz * 0.09, 4.2)));
  float seam = (1.0 - smoothstep(0.018, 0.042, path)) * pathMask;
  float seamF = seam * (isCham + isSide * (1.0 - smoothstep(0.05, 0.4, vDepth)));
  // A few thin cracks across tops, and rare veins down the sides.
  vec3 q = vec3(vWp.x, vWp.y * (1.0 - isTop) + seed * 40.0 * (1.0 - isTop), vWp.z);
  float n1 = snoise(q * vec3(0.7, 0.45, 0.7) + vec3(3.1, 0.0, 7.7));
  float w = fwidth(n1);
  float crack = (1.0 - smoothstep(0.0, w * 1.1 + 0.008, abs(n1))) * smoothstep(0.35, 0.7, snoise(q * 0.15 + 11.0)) * mix(step(seed, 0.1) * 0.8, 1.0, isTop) * (1.0 - smoothstep(0.06, 0.25, w));
  crack *= 1.0 - step(0.0, outD);
  veinLineF = clamp(max(seamF, crack), 0.0, 1.0) * uVein;
  vec3 gold = vec3(0.72, 0.54, 0.23);
  col = mix(col, gold, veinLineF * 0.8);
  float breathe = 0.55 + 0.25 * sin(uTime * 0.8 + vWp.x * 0.5 + vWp.z * 0.4);
  veinEmF = gold * veinLineF * (breathe * uSeam * 0.4 + uPulse * 4.0) * max(0.0, 1.0 - max(outD, 0.0) * 0.6);
  // Magical darkness: inside a patch, light simply stops.
  float dark = 0.0;
  for (int k = 0; k < 4; k++) { vec4 d = uDark[k]; dark = max(dark, d.w * (1.0 - step(d.z, length(vWp.xz - d.xy)))); }
  col *= 1.0 - dark * 0.96;
  veinEmF *= 1.0 - dark;
  // The 5 ft grid, lying on the column tops inside the room only.
  vec2 g = abs(fract(vWp.xz + 0.5 + uHalf) - 0.5);
  vec2 gw = fwidth(vWp.xz) * 1.1;
  float gl = max(1.0 - smoothstep(0.012, 0.012 + gw.x, g.x), 1.0 - smoothstep(0.012, 0.012 + gw.y, g.y));
  float gridA = gl * (isTop + isCham * 0.6) * uGrid * step(0.5, vB.w) * (1.0 - step(1.5, vB.w));
  col = mix(col, vec3(0.9, 0.84, 0.68), gridA * 0.3);
  veinEmF += vec3(0.4, 0.35, 0.25) * gridA * 0.06 * (1.0 - dark);
  // Highlight (route, telegraph): a warm rim on the top.
  veinEmF += vec3(1.0, 0.74, 0.32) * vA.w * (0.25 + 0.75 * smoothstep(0.15, 0.4, rimD)) * (isTop + isCham);
  diffuseColor.rgb = col;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = 0.9; roughnessFactor = mix(roughnessFactor, 0.78, step(0.95, vNo.y) * (1.0 - step(1.5, vB.w))); roughnessFactor = mix(roughnessFactor, 0.7, step(0.2, vNo.y) * (1.0 - step(0.95, vNo.y))); roughnessFactor = mix(roughnessFactor, 0.38, vB.z * step(0.95, vNo.y)); roughnessFactor = mix(roughnessFactor, 0.35, veinLineF); roughnessFactor = mix(roughnessFactor, 1.0, dark);',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, veinLineF);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += veinEmF;',
        )
  })
  return mat
}

function makeDepthMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  injectFieldVertex(m, 'basalt-field-depth-v1', uniforms)
  return m
}

function makeNormalMaterial(uniforms: Record<string, THREE.IUniform>): THREE.MeshNormalMaterial {
  const m = new THREE.MeshNormalMaterial({ blending: THREE.NoBlending })
  injectFieldVertex(m, 'basalt-field-normal-v1', uniforms)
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
  private readonly texA: THREE.DataTexture
  private readonly texB: THREE.DataTexture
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

    this.texA = new THREE.DataTexture(this.dataA, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    this.texB = new THREE.DataTexture(this.dataB, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    for (const t of [this.texA, this.texB]) {
      t.magFilter = THREE.NearestFilter
      t.minFilter = THREE.NearestFilter
      t.needsUpdate = true
    }

    this.initLook(stone)

    const fieldUniforms: Record<string, THREE.IUniform> = {
      ...uniforms,
      uCellA: { value: this.texA },
      uCellB: { value: this.texB },
      uCh: { value: CHAMFER },
    }
    this.geometry = buildGeometry(stone.cells)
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
  }

  private initLook(stone: Stone): void {
    const { n, sq } = stone.plan
    const B = this.dataB
    for (const c of stone.cells) {
      const s = c.sx >= 0 && c.sy >= 0 ? sq[c.sy * n + c.sx] : null
      const playable =
        s !== null &&
        s.kind !== 'wall' &&
        s.kind !== 'void' &&
        !(s.kind === 'block' && s.top - s.h > 1.2) &&
        c.sx > 0 &&
        c.sy > 0 &&
        c.sx < n - 1 &&
        c.sy < n - 1
      const wallish = !s || s.kind === 'wall' || (s.kind === 'block' && Boolean(s.wallish))
      // B.w: 2 = wall/outside (cutaway + darker top, no grid), 1 = in-room floor/door/entry (grid), 0 = void/tall obstacle.
      const grid = wallish ? 2 : s && (playable || s.kind === 'door' || s.kind === 'entry') ? 1 : 0
      const tint = s && s.kind !== 'wall' ? 0.7 : 0.15
      const polish = s?.feature === 'polished-floor' ? 1 : 0
      const off = c.i * 4
      B[off + 1] = tint
      B[off + 2] = polish
      B[off + 3] = grid
    }
    this.texB.needsUpdate = true
  }

  private computeAO(): void {
    const B = this.dataB
    for (const c of this.cells) {
      const h = this.topByIndex[c.i]
      let occ = 0
      for (const j of c.nb) {
        occ += Math.min(1, Math.max(0, (this.topByIndex[j] - h) / 1.4))
      }
      B[c.i * 4] = 1 - 0.6 * Math.min(1, occ / Math.max(3, c.nb.length * 0.6))
    }
    this.texB.needsUpdate = true
  }
}
