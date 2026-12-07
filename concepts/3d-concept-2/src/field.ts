// The basalt field: irregular, tightly packed columns of mixed sizes (Voronoi
// cells), one draw call. Each column's height lives in a data texture, so a
// shift only rewrites numbers. Tops have a small chamfer that catches light.
import * as THREE from 'three'
import { Delaunay } from 'd3-delaunay'
import { seeded } from './rooms'

export interface Cell {
  i: number
  x: number
  z: number
  poly: [number, number][]
  nb: number[]
  /** Square the column stands in, or -1 outside the grid. */
  sx: number
  sy: number
  r1: number
  r2: number
  r3: number
}

export const CHAMFER = 0.045
const GAP = 0.011
const TEXW = 1024
const BOTTOM = 9

export const NOISE_GLSL = /* glsl */ `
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

/** A jittered hex lattice (columns are mostly six-sided, like the art), with some
 *  merged into larger columns and a few split smaller, then relaxed. */
export function makeCells(n: number, seed: number): Cell[] {
  const rnd = seeded(seed ^ 0x9e3779b9)
  const H = n / 2 + 5
  const s0 = 0.45
  const pts: number[][] = []
  const rows = Math.ceil((2 * H) / (s0 * 0.866))
  for (let j = 0; j <= rows; j++) {
    const z = -H + j * s0 * 0.866
    for (let x = -H + (j & 1 ? s0 / 2 : 0); x <= H; x += s0) {
      const out = Math.max(Math.abs(x), Math.abs(z)) - n / 2
      // Beyond the walls, thin the lattice so columns there are larger.
      if (out > 0.6 && rnd() < Math.min(0.6, out * 0.18)) continue
      // Inside, merge some columns into larger ones.
      if (out <= 0.6 && rnd() < 0.1) continue
      pts.push([x + (rnd() - 0.5) * s0 * 0.22, z + (rnd() - 0.5) * s0 * 0.22, 0])
      if (out <= 0 && rnd() < 0.035) pts.push([x + s0 * 0.33, z + (rnd() - 0.5) * s0 * 0.2, 0])
    }
  }
  let xy = pts.map((p) => [p[0], p[1]] as [number, number])
  const bounds: [number, number, number, number] = [-H, -H, H, H]
  for (let it = 0; it < 1; it++) {
    const v = Delaunay.from(xy).voronoi(bounds)
    xy = xy.map((p, i) => {
      const poly = v.cellPolygon(i)
      return poly ? centroid(poly as [number, number][]) : p
    })
  }
  const del = Delaunay.from(xy)
  const vor = del.voronoi(bounds)
  const cells: Cell[] = []
  for (let i = 0; i < xy.length; i++) {
    const poly = (vor.cellPolygon(i) as [number, number][] | null) ?? []
    if (poly.length < 4) continue
    poly.pop() // closed ring
    const c = centroid(poly)
    const sx = Math.floor(c[0] + n / 2), sy = Math.floor(c[1] + n / 2)
    const inGrid = sx >= 0 && sy >= 0 && sx < n && sy < n
    cells.push({ i: cells.length, x: c[0], z: c[1], poly, nb: [...del.neighbors(i)], sx: inGrid ? sx : -1, sy: inGrid ? sy : -1, r1: rnd(), r2: rnd(), r3: rnd() })
  }
  // Neighbor indexes were by point; remap to cell indexes.
  const map = new Map<number, number>()
  let k = 0
  for (let i = 0; i < xy.length; i++) {
    const poly = vor.cellPolygon(i)
    if (poly && poly.length >= 5) map.set(i, k++)
  }
  for (const c of cells) c.nb = c.nb.map((j) => map.get(j)).filter((j): j is number => j !== undefined)
  return cells
}

function centroid(poly: [number, number][]): [number, number] {
  let a = 0, cx = 0, cz = 0
  const m = poly.length
  for (let i = 0; i < m; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % m]
    const f = x0 * z1 - x1 * z0
    a += f; cx += (x0 + x1) * f; cz += (z0 + z1) * f
  }
  if (Math.abs(a) < 1e-9) return poly[0]
  return [cx / (3 * a), cz / (3 * a)]
}

function shrink(poly: [number, number][], c: [number, number], d: number): [number, number][] {
  return poly.map(([x, z]) => {
    const dx = x - c[0], dz = z - c[1], L = Math.hypot(dx, dz) || 1
    const f = Math.max(0.05, (L - d) / L)
    return [c[0] + dx * f, c[1] + dz * f]
  })
}

/** Per-column state, animated on the CPU and uploaded as two float textures. */
export class Field {
  cells: Cell[]
  mesh: THREE.Mesh
  top: Float32Array
  from: Float32Array
  to: Float32Array
  t0: Float32Array
  dur: Float32Array
  fall: Uint8Array
  rip: Float32Array
  shakeUntil: Float32Array
  ao: Float32Array
  texA: THREE.DataTexture
  texB: THREE.DataTexture
  dataA: Float32Array
  dataB: Float32Array
  uniforms: Record<string, THREE.IUniform>
  material: THREE.MeshStandardMaterial
  busy = false
  private dirty = true
  onLand?: (c: Cell, drop: number) => void

  constructor(cells: Cell[], uniforms: Record<string, THREE.IUniform>) {
    this.cells = cells
    const N = cells.length
    this.top = new Float32Array(N).fill(-12)
    this.from = new Float32Array(N)
    this.to = new Float32Array(N)
    this.t0 = new Float32Array(N)
    this.dur = new Float32Array(N).fill(1)
    this.fall = new Uint8Array(N)
    this.rip = new Float32Array(N)
    this.shakeUntil = new Float32Array(N)
    this.ao = new Float32Array(N).fill(1)
    const rows = Math.ceil(N / TEXW)
    const a = new Float32Array(TEXW * rows * 4), b = new Float32Array(TEXW * rows * 4)
    this.dataA = a; this.dataB = b
    this.texA = new THREE.DataTexture(a, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    this.texB = new THREE.DataTexture(b, TEXW, rows, THREE.RGBAFormat, THREE.FloatType)
    for (const t of [this.texA, this.texB]) { t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true }
    this.uniforms = Object.assign(uniforms, { uCellA: { value: this.texA }, uCellB: { value: this.texB }, uCh: { value: CHAMFER } })
    this.material = makeMaterial(this.uniforms)
    this.mesh = new THREE.Mesh(buildGeometry(cells), this.material)
    this.mesh.customDepthMaterial = makeDepthMaterial(this.uniforms)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = this.mesh.receiveShadow = true
  }

  /** B channels: x unused (ao lives here), y top tint, z polish, w grid allowed. */
  setLook(i: number, tint: number, polish: number, grid: number) {
    const d = this.dataB
    d[i * 4 + 1] = tint; d[i * 4 + 2] = polish; d[i * 4 + 3] = grid
    this.texB.needsUpdate = true
  }

  /** Set heights at once (no animation). */
  snap(fn: (c: Cell) => number) {
    for (const c of this.cells) { const h = fn(c); this.top[c.i] = this.to[c.i] = this.from[c.i] = h; this.fall[c.i] = 0 }
    this.dirty = true
  }

  /** Animate every column to a new height in a wave from `origin`. Returns seconds until done. */
  wave(fn: (c: Cell) => number, now: number, origin: { x: number; z: number }, opts: { speed?: number; jitter?: number; dur?: number; ripple?: number } = {}) {
    const speed = opts.speed ?? 0.085, jitter = opts.jitter ?? 0.3, base = opts.dur ?? 0.7
    let end = 0
    for (const c of this.cells) {
      const h = fn(c)
      if (this.fall[c.i]) { this.top[c.i] = -14; this.fall[c.i] = 0 }
      this.t0[c.i] = now + Math.hypot(c.x - origin.x, c.z - origin.z) * speed + c.r2 * jitter
      this.dur[c.i] = base + c.r1 * 0.5
      if (Math.abs(h - this.top[c.i]) < 0.01) {
        // Unchanged columns still heave as the wave passes through them.
        this.top[c.i] = this.to[c.i] = this.from[c.i] = h
        this.rip[c.i] = opts.ripple ? (0.12 + c.r3 * 0.3) * opts.ripple : 0
        if (this.rip[c.i]) end = Math.max(end, this.t0[c.i] + this.dur[c.i] - now)
        continue
      }
      this.from[c.i] = this.top[c.i]
      this.to[c.i] = h
      end = Math.max(end, this.t0[c.i] + this.dur[c.i] - now)
    }
    this.busy = true
    return end
  }

  /** Columns drop away into the void (pit trap). */
  drop(ids: number[], now: number, center: { x: number; z: number }) {
    for (const i of ids) {
      const c = this.cells[i]
      this.fall[i] = 1
      this.from[i] = this.top[i]
      this.t0[i] = now + 0.55 + Math.hypot(c.x - center.x, c.z - center.z) * 0.22 + c.r1 * 0.08
      this.shakeUntil[i] = this.t0[i]
    }
    this.busy = true
  }

  shake(ids: number[], until: number) { for (const i of ids) this.shakeUntil[i] = Math.max(this.shakeUntil[i], until); this.busy = true }

  update(now: number) {
    if (!this.busy && !this.dirty) return
    let any = false
    const A = this.dataA
    for (const c of this.cells) {
      const i = c.i
      if (this.fall[i]) {
        if (now >= this.t0[i]) {
          const e = now - this.t0[i]
          this.top[i] = this.from[i] - 9 * e * e
          if (this.top[i] > -14) any = true
        } else any = true
      } else if (this.rip[i] > 0) {
        if (now >= this.t0[i]) {
          const k = Math.min(1, (now - this.t0[i]) / this.dur[i])
          this.top[i] = this.to[i] + Math.sin(Math.PI * k) * this.rip[i]
          if (k >= 1) { this.top[i] = this.to[i]; this.rip[i] = 0; this.onLand?.(c, 0.6) }
        }
        any = true
      } else if (this.top[i] !== this.to[i]) {
        if (now >= this.t0[i]) {
          const k = Math.min(1, (now - this.t0[i]) / this.dur[i])
          const up = this.to[i] > this.from[i]
          const e = up ? backOut(k) : inOut(k)
          this.top[i] = this.from[i] + (this.to[i] - this.from[i]) * e
          if (k >= 1) { this.top[i] = this.to[i]; this.onLand?.(c, Math.abs(this.to[i] - this.from[i])) }
        }
        any = true
      }
      if (now < this.shakeUntil[i]) any = true
      const top = this.top[i]
      A[i * 4] = top
      A[i * 4 + 1] = this.fall[i] ? 2.4 : Math.max(top + BOTTOM, 0.3)
      A[i * 4 + 2] = now < this.shakeUntil[i] ? 1 : 0
    }
    this.texA.needsUpdate = true
    this.computeAO()
    this.busy = any
    this.dirty = false
  }

  setGlow(i: number, v: number) { this.dataA[i * 4 + 3] = v; this.texA.needsUpdate = true }

  /** Contact shading: a column top beside taller neighbors goes dark. */
  computeAO() {
    const B = this.dataB
    for (const c of this.cells) {
      const h = this.top[c.i]
      let occ = 0
      for (const j of c.nb) occ += Math.min(1, Math.max(0, (this.top[j] - h) / 1.4))
      const ao = 1 - 0.6 * Math.min(1, occ / Math.max(3, c.nb.length * 0.6))
      B[c.i * 4] = ao
    }
    this.texB.needsUpdate = true
  }

  /** Height under a point (top of the nearest column). */
  heightAt(x: number, z: number): number {
    let best = 1e9, h = 0
    for (const c of this.cells) {
      const d = (c.x - x) ** 2 + (c.z - z) ** 2
      if (d < best) { best = d; h = this.top[c.i] }
    }
    return h
  }

  cellsIn(fn: (c: Cell) => boolean) { return this.cells.filter(fn).map((c) => c.i) }
}

const backOut = (k: number) => { const t = k - 1; return 1 + 2.1 * t * t * t + 1.1 * t * t }
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)

function buildGeometry(cells: Cell[]) {
  const pos: number[] = [], nor: number[] = [], kind: number[] = [], cid: number[] = [], ctr: number[] = []
  const yOf = (k: number) => (k === 0 ? 0 : k === 1 ? -CHAMFER : -1)
  // One triangle, flipped if needed so its front faces along the normal.
  const tri = (pts: [[number, number], number][], nx: number, ny: number, nz: number, c: Cell) => {
    const [a, b, d] = pts.map(([p, k]) => [p[0], yOf(k), p[1]])
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx
    const order = cx * nx + cy * ny + cz * nz < 0 ? [0, 2, 1] : [0, 1, 2]
    for (const o of order) {
      const [p, k] = pts[o]
      pos.push(p[0], 0, p[1]); nor.push(nx, ny, nz); kind.push(k); cid.push(c.i); ctr.push(c.x, c.z)
    }
  }
  for (const c of cells) {
    const poly = c.poly
    const cc: [number, number] = [c.x, c.z]
    const side = shrink(poly, cc, GAP)
    const topP = shrink(poly, cc, GAP + CHAMFER)
    const m = poly.length
    for (let i = 1; i < m - 1; i++) tri([[topP[0], 0], [topP[i], 0], [topP[i + 1], 0]], 0, 1, 0, c)
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m
      const ex = side[j][0] - side[i][0], ez = side[j][1] - side[i][1]
      const L = Math.hypot(ex, ez) || 1
      let ox = ez / L, oz = -ex / L
      const mx = (side[i][0] + side[j][0]) / 2 - c.x, mz = (side[i][1] + side[j][1]) / 2 - c.z
      if (ox * mx + oz * mz < 0) { ox = -ox; oz = -oz }
      const cn = new THREE.Vector3(ox, 1, oz).normalize()
      const q0 = topP[i], q1 = topP[j], s0 = side[i], s1 = side[j]
      tri([[q0, 0], [s0, 1], [s1, 1]], cn.x, cn.y, cn.z, c)
      tri([[q0, 0], [s1, 1], [q1, 0]], cn.x, cn.y, cn.z, c)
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
  // Faces must render with front sides out regardless of winding quirks.
  return g
}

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

function makeMaterial(uniforms: Record<string, THREE.IUniform>) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x59616b, roughness: 0.82, metalness: 0.05 })
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
    s.fragmentShader = /* glsl */ `
uniform float uTime, uPulse, uGrid, uHalf, uVein, uSeam, uHalfN; uniform vec4 uDark[4];
varying vec4 vA; varying vec4 vB; varying float vDepth; varying vec3 vWp; varying vec3 vNo; varying vec2 vCtr; varying float vCut; flat varying float vSeed;
float veinLineF; vec3 veinEmF;
${NOISE_GLSL}
` + s.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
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
  // The 5 ft grid, lying on the column tops.
  vec2 g = abs(fract(vWp.xz + 0.5 + uHalf) - 0.5);
  vec2 gw = fwidth(vWp.xz) * 1.1;
  float gl = max(1.0 - smoothstep(0.012, 0.012 + gw.x, g.x), 1.0 - smoothstep(0.012, 0.012 + gw.y, g.y));
  float gridA = gl * (isTop + isCham * 0.6) * uGrid * step(0.5, vB.w) * (1.0 - step(1.5, vB.w));
  col = mix(col, vec3(0.9, 0.84, 0.68), gridA * 0.3);
  veinEmF += vec3(0.4, 0.35, 0.25) * gridA * 0.06 * (1.0 - dark);
  // Highlight (route, telegraph): a warm rim on the top.
  veinEmF += vec3(1.0, 0.74, 0.32) * vA.w * (0.25 + 0.75 * smoothstep(0.15, 0.4, rimD)) * (isTop + isCham);
  diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.9; roughnessFactor = mix(roughnessFactor, 0.78, step(0.95, vNo.y) * (1.0 - step(1.5, vB.w))); roughnessFactor = mix(roughnessFactor, 0.7, step(0.2, vNo.y) * (1.0 - step(0.95, vNo.y))); roughnessFactor = mix(roughnessFactor, 0.38, vB.z * step(0.95, vNo.y)); roughnessFactor = mix(roughnessFactor, 0.35, veinLineF); roughnessFactor = mix(roughnessFactor, 1.0, dark);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, veinLineF);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += veinEmF;')
  }
  return mat
}

function makeDepthMaterial(uniforms: Record<string, THREE.IUniform>) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY)
  }
  return m
}
