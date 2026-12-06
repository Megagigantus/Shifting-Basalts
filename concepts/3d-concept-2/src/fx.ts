// Air and light: dust, sparks and drifting motes; shafts of light from above;
// patches of magical darkness; lightning for the Static Vent.
import * as THREE from 'three'

const NP = 2400
export class Particles {
  p = new Float32Array(NP * 3); c = new Float32Array(NP * 3); s = new Float32Array(NP); a = new Float32Array(NP)
  v = new Float32Array(NP * 3); l = new Float32Array(NP); m = new Float32Array(NP); a0 = new Float32Array(NP); g = new Float32Array(NP); d = new Float32Array(NP)
  i = 0
  geo = new THREE.BufferGeometry()
  mat: THREE.ShaderMaterial
  points: THREE.Points
  moteRate = 22
  private acc = 0
  bounds = 7
  shafts: { x: number; z: number; r: number }[] = []
  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage))
    this.geo.setAttribute('palpha', new THREE.BufferAttribute(this.a, 1).setUsage(THREE.DynamicDrawUsage))
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 pcolor;attribute float psize;attribute float palpha;uniform float uScale;varying vec3 vC;varying float vA;void main(){vC=pcolor;vA=palpha;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=psize*uScale/-mv.z;gl_Position=projectionMatrix*mv;}',
      fragmentShader: 'varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,0.,d);a*=a;gl_FragColor=vec4(vC*a*vA,a*vA);}',
    })
    this.points = new THREE.Points(this.geo, this.mat)
    this.points.frustumCulled = false
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, col: number[], size: number, life: number, alpha: number, grav: number, drag: number) {
    const i = this.i; this.i = (i + 1) % NP
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set(col, i * 3)
    this.s[i] = size; this.l[i] = this.m[i] = life; this.a0[i] = alpha; this.g[i] = grav; this.d[i] = drag
  }
  dust(x: number, y: number, z: number, n: number, col = [0.5, 0.46, 0.4], up = 1, spread = 0.25) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, s = 0.2 + Math.random() * 0.7
      this.emit(x + (Math.random() - 0.5) * spread, y + 0.05, z + (Math.random() - 0.5) * spread, Math.cos(a) * s, (0.4 + Math.random()) * up, Math.sin(a) * s, col, 0.25 + Math.random() * 0.35, 0.8 + Math.random() * 0.9, 0.14, 0.45, 1.4)
    }
  }
  sparks(x: number, y: number, z: number, n: number, col: number[], speed = 2.5) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b), s = speed * (0.4 + Math.random() * 0.8)
      this.emit(x, y, z, Math.cos(a) * r * s, Math.abs(b) * s + 0.5, Math.sin(a) * r * s, col, 0.05 + Math.random() * 0.08, 0.3 + Math.random() * 0.6, 0.95, 2.5, 1.5)
    }
  }
  update(dt: number) {
    this.acc += dt * this.moteRate
    while (this.acc > 1) {
      this.acc--
      // Motes drift through the room; those inside a light shaft glow brighter.
      const x = (Math.random() * 2 - 1) * this.bounds, z = (Math.random() * 2 - 1) * this.bounds, y = 0.3 + Math.random() * 3.5
      const inShaft = this.shafts.some((s) => Math.hypot(x - s.x - (y - 6) * 0.25, z - s.z) < s.r)
      this.emit(x, y, z, (Math.random() - 0.5) * 0.05, 0.03 + Math.random() * 0.07, (Math.random() - 0.5) * 0.05, inShaft ? [1, 0.86, 0.6] : [0.9, 0.7, 0.4], inShaft ? 0.045 : 0.03, 6 + Math.random() * 4, inShaft ? 0.4 : 0.18, -0.005, 0)
    }
    for (let i = 0; i < NP; i++) {
      if (this.l[i] <= 0) { this.a[i] = 0; continue }
      this.l[i] -= dt
      const k = Math.max(0, this.l[i] / this.m[i]), damp = Math.max(0, 1 - this.d[i] * dt)
      this.v[i * 3 + 1] -= this.g[i] * dt
      for (let a = 0; a < 3; a++) { this.v[i * 3 + a] *= damp; this.p[i * 3 + a] += this.v[i * 3 + a] * dt }
      this.a[i] = this.a0[i] * Math.sin(Math.PI * k)
    }
    for (const n of ['position', 'pcolor', 'psize', 'palpha']) (this.geo.attributes[n] as THREE.BufferAttribute).needsUpdate = true
  }
  resize(h: number, fov: number, pr: number) { this.mat.uniforms.uScale.value = (h * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2))) }
}

/** A soft shaft of light falling from high above, leaning with the key light. */
export function lightShaft(x: number, z: number, r: number, lean: THREE.Vector3, intensity = 0.22) {
  const len = 14
  const geo = new THREE.CylinderGeometry(r * 0.7, r, len, 32, 1, true)
  geo.translate(0, len / 2, 0)
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uI: { value: intensity }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 wp = modelMatrix*vec4(position,1.); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition - wp.xyz); vY = position.y; gl_Position = projectionMatrix*viewMatrix*wp; }',
    fragmentShader: 'uniform float uI; uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float f = pow(abs(dot(vN, vV)), 2.5); float fadeTop = 1.0 - smoothstep(6.0, 14.0, vY); float fadeBot = smoothstep(0.0, 1.2, vY); float flick = 0.9 + 0.1*sin(uTime*0.7 + vY); float a = f*fadeTop*fadeBot*uI*flick; gl_FragColor = vec4(vec3(1.0,0.88,0.68)*a, a); }',
  })
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, 0, z)
  // Lean the shaft so it comes from the same direction as the key light.
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), lean.clone().normalize())
  return m
}

/** A patch of magical darkness: light simply stops at a sharp edge on the floor, thinning upward. */
export function darkness(x: number, z: number, r: number) {
  const g = new THREE.Group()
  const wallMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying float vY; void main(){ float a = 0.9 * (1.0 - smoothstep(0.2, 2.4, vY + 1.2)); gl_FragColor = vec4(0.0, 0.0, 0.0, a); }',
  })
  void wallMat
  const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 64), new THREE.MeshBasicMaterial({ color: 0x020306, transparent: true, opacity: 0.97, depthWrite: false, fog: false }))
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.09
  g.add(disc)
  g.position.set(x, 0, z)
  return g
}

/** A jagged lightning arc between two points, flickering while it lives. */
export class Lightning {
  line: THREE.LineSegments
  until = 0
  private a = new THREE.Vector3(); private b = new THREE.Vector3()
  constructor() {
    this.line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xbfd8ff, transparent: true, blending: THREE.AdditiveBlending }))
    this.line.frustumCulled = false
  }
  strike(a: THREE.Vector3, b: THREE.Vector3, until: number) { this.a.copy(a); this.b.copy(b); this.until = until }
  update(now: number) {
    this.line.visible = now < this.until && Math.random() < 0.8
    if (!this.line.visible) return
    const pts: number[] = []
    for (let k = 0; k < 3; k++) {
      let prev = this.a.clone()
      for (let i = 1; i <= 12; i++) {
        const t = i / 12
        const p = this.a.clone().lerp(this.b, t).add(new THREE.Vector3((Math.random() - 0.5) * 0.35, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.35).multiplyScalar(i < 12 ? 1 : 0))
        pts.push(prev.x, prev.y, prev.z, p.x, p.y, p.z)
        prev = p
      }
    }
    this.line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  }
}
