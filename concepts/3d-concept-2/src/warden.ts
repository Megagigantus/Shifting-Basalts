// The Tessellated Warden: an assembly of hexagonal basalt columns bound by
// gold-veined transit runes, with a cracked lens in its chest that shows a
// still image of a sunlit golden meadow. Built entirely in code.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { runeStrip } from './props'
import { seeded } from './rooms'

const basalt = new THREE.MeshStandardMaterial({ color: 0x454c56, roughness: 0.8, metalness: 0.05, flatShading: true })
const coreMat = new THREE.MeshStandardMaterial({ color: 0x2a1c08, emissive: 0xd9962e, emissiveIntensity: 0.8, roughness: 0.6 })

function hexOffsets(count: number, pr: number): [number, number][] {
  const out: [number, number][] = [[0, 0]]
  if (count >= 7) for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + Math.PI / 6; out.push([Math.cos(a) * pr * 1.75, Math.sin(a) * pr * 1.75]) }
  if (count >= 19) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2
    const d = k % 2 === 0 ? pr * 3.5 : pr * 3.03
    out.push([Math.cos(a + Math.PI / 6) * d, Math.sin(a + Math.PI / 6) * d])
  }
  if (count >= 37) for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2
    const d = k % 3 === 0 ? pr * 5.25 : pr * 4.65
    out.push([Math.cos(a + Math.PI / 6) * d, Math.sin(a + Math.PI / 6) * d])
  }
  return out
}

/** A bundle of hex columns along local Y, with a glowing core showing through the seams. */
function bundle(R: number, L: number, count: 7 | 19 | 37, r: () => number, bands: number[] = []): THREE.Group {
  const g = new THREE.Group()
  const pr = count === 7 ? R / 2.75 : count === 19 ? R / 4.5 : R / 6.2
  const geos: THREE.BufferGeometry[] = []
  for (const [ox, oz] of hexOffsets(count, pr)) {
    const len = L * (0.86 + r() * 0.24)
    const geo = new THREE.CylinderGeometry(pr * 0.93, pr * 0.97, len, 6, 1)
    // A chamfered top: a slightly smaller cap.
    geo.rotateY(Math.PI / 6 + (r() - 0.5) * 0.2)
    geo.translate(ox, (r() - 0.5) * L * 0.12, oz)
    geos.push(geo.toNonIndexed())
  }
  const merged = mergeGeometries(geos)!
  merged.computeVertexNormals()
  const m = new THREE.Mesh(merged, basalt)
  m.castShadow = m.receiveShadow = true
  g.add(m)
  const core = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.72, R * 0.72, L * 0.78, 12), coreMat)
  g.add(core)
  for (const t of bands) {
    const tex = runeStrip('#fff0c8', 6, Math.floor(r() * 1000), 1024, 160)
    tex.wrapS = THREE.RepeatWrapping
    const band = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.05, R * 1.05, Math.min(0.16, L * 0.1), 24, 1, true), new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffe6a8, emissiveMap: tex, emissiveIntensity: 0.4, metalness: 0.85, roughness: 0.3, color: 0xd9b468 }))
    band.position.y = (t - 0.5) * L
    band.castShadow = true
    g.add(band)
  }
  return g
}

/** The meadow in the lens: sunlit, golden, perfectly calm, and cracked across. */
export function meadowTexture(): THREE.CanvasTexture {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')!
  const r = seeded(42)
  const sky = g.createLinearGradient(0, 0, 0, S * 0.55)
  sky.addColorStop(0, '#3f78b8'); sky.addColorStop(0.45, '#9cc3e0'); sky.addColorStop(1, '#f3dfa0')
  g.fillStyle = sky; g.fillRect(0, 0, S, S)
  const sun = g.createRadialGradient(S * 0.68, S * 0.33, 4, S * 0.68, S * 0.33, 140)
  sun.addColorStop(0, 'rgba(255,250,225,1)'); sun.addColorStop(0.15, 'rgba(255,238,180,0.9)'); sun.addColorStop(1, 'rgba(255,220,140,0)')
  g.fillStyle = sun; g.fillRect(0, 0, S, S)
  const hills = [[0.52, '#7d8a3a'], [0.6, '#b8952e'], [0.7, '#d1a83c'], [0.82, '#e6c252']] as const
  for (const [y0, col] of hills) {
    g.fillStyle = col; g.beginPath(); g.moveTo(0, S)
    for (let x = 0; x <= S; x += 16) g.lineTo(x, S * y0 + Math.sin(x * 0.012 + y0 * 9) * 14 + Math.sin(x * 0.031) * 6)
    g.lineTo(S, S); g.fill()
  }
  for (let i = 0; i < 2600; i++) {
    const x = r() * S, y = S * (0.55 + r() * 0.45), h = 4 + r() * 12 * (y / S)
    g.strokeStyle = `rgba(${200 + r() * 55},${160 + r() * 70},${60 + r() * 50},${0.5 + r() * 0.4})`
    g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 3, y - h); g.stroke()
  }
  for (let i = 0; i < 40; i++) { g.fillStyle = r() < 0.5 ? '#f7e6b0' : '#d8a8c0'; g.beginPath(); g.arc(r() * S, S * (0.6 + r() * 0.4), 1.5 + r() * 1.5, 0, 7); g.fill() }
  // Cracks across the glass.
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2.2
  const crack = (x: number, y: number, a: number, len: number, depth: number) => {
    g.beginPath(); g.moveTo(x, y)
    let cx = x, cy = y
    for (let k = 0; k < 6; k++) { a += (r() - 0.5) * 0.7; cx += Math.cos(a) * len / 6; cy += Math.sin(a) * len / 6; g.lineTo(cx, cy) }
    g.stroke()
    if (depth > 0) crack(cx, cy, a + (r() - 0.5) * 1.6, len * 0.55, depth - 1)
  }
  for (let k = 0; k < 4; k++) crack(S * 0.38, S * 0.42, (k / 4) * Math.PI * 2 + r(), 170, 2)
  const vig = g.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.52)
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(20,14,4,0.6)')
  g.fillStyle = vig; g.fillRect(0, 0, S, S)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class Warden {
  root = new THREE.Group()
  body = new THREE.Group()
  armL = new THREE.Group()
  armR = new THREE.Group()
  lens: THREE.Mesh
  lensLight: THREE.PointLight
  flare: THREE.Mesh
  bands: THREE.Mesh[] = []
  bloodied = false
  private slamT = -1
  private slamTarget = new THREE.Vector3()
  private onImpact?: () => void

  constructor(scale = 0.86) {
    const r = seeded(77)
    this.root.add(this.body)
    this.body.scale.setScalar(scale)
    const at = (o: THREE.Object3D, x: number, y: number, z: number, rx = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, 0, rz); return o }
    // A bundle laid between two points.
    const seg = (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, R: number, count: 7 | 19 | 37, bands: number[] = []) => {
      const d = b.clone().sub(a)
      const g = bundle(R, d.length(), count, r, bands)
      g.position.copy(a).add(b).multiplyScalar(0.5)
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
      parent.add(g)
      return g
    }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    // Legs: short, thick, planted wide.
    for (const s of [-1, 1]) {
      seg(this.body, V(s * 0.5, 0.15, 0.02), V(s * 0.42, 1.25, 0), 0.38, 19, [0.3, 0.75])
      this.body.add(at(bundle(0.34, 0.6, 19, r), s * 0.52, 0.17, 0.14, Math.PI / 2, 0))
    }
    this.body.add(at(bundle(0.4, 1.2, 19, r, [0.5]), 0, 1.38, 0, 0, Math.PI / 2))
    // A massive torso, wider at the chest.
    this.body.add(at(bundle(0.74, 1.35, 37, r, [0.1, 0.92]), 0, 2.15, 0))
    this.body.add(at(bundle(0.28, 0.42, 19, r, [0.5]), 0, 3.0, 0.05))
    // Arms: shoulders, upper arms angled down and out, forearms up, fists raised beside the head.
    for (const [s, arm] of [[-1, this.armL], [1, this.armR]] as [number, THREE.Group][]) {
      arm.position.set(s * 0.82, 2.62, 0)
      arm.add(at(bundle(0.36, 0.62, 19, r, [0.5]), 0, 0, 0, 0, Math.PI / 2))
      seg(arm, V(s * 0.25, -0.05, 0), V(s * 0.78, -0.55, 0.1), 0.27, 19, [0.5])
      seg(arm, V(s * 0.8, -0.6, 0.12), V(s * 0.72, 0.38, 0.32), 0.32, 19, [0.3, 0.75])
      arm.add(at(bundle(0.44, 0.55, 37, r, [0.5]), s * 0.7, 0.68, 0.36, 0.25, 0))
      this.body.add(arm)
    }
    // The lens.
    this.lens = new THREE.Mesh(new THREE.CircleGeometry(0.44, 48), new THREE.MeshStandardMaterial({ map: meadowTexture(), emissiveMap: null, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.2 }))
    ;(this.lens.material as THREE.MeshStandardMaterial).emissiveMap = (this.lens.material as THREE.MeshStandardMaterial).map
    ;(this.lens.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55
    this.lens.position.set(0, 2.25, 0.77)
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.35, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.16 }))
    dome.rotation.x = Math.PI / 2; dome.scale.set(1.1, 1.1, 0.35); dome.position.set(0, 2.25, 0.77)
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.07, 8, 32), new THREE.MeshStandardMaterial({ color: 0x2f3237, roughness: 0.7, metalness: 0.2 }))
    bezel.position.set(0, 2.25, 0.77)
    const goldRing = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.018, 6, 48), new THREE.MeshStandardMaterial({ color: 0xd9a64e, metalness: 0.9, roughness: 0.3, emissive: 0x8a5a14, emissiveIntensity: 0.8 }))
    goldRing.position.set(0, 2.25, 0.78)
    this.body.add(this.lens, dome, bezel, goldRing)
    this.lensLight = new THREE.PointLight(0xffd28a, 1.2, 3, 1.5)
    this.lensLight.position.set(0, 2.25, 1.1)
    this.body.add(this.lensLight)
    this.flare = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uI: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform float uI; uniform float uTime; varying vec2 vUv; void main(){ vec2 p=vUv-0.5; float d=length(p); float a=atan(p.y,p.x); float rays=0.5+0.5*sin(a*12.0+uTime*0.6); float core=exp(-d*14.0); float halo=exp(-d*4.0)*rays*0.5; float v=(core+halo)*uI; gl_FragColor=vec4(vec3(1.0,0.82,0.48)*v, v); }',
    }))
    this.flare.position.set(0, 2.25, 0.85)
    this.body.add(this.flare)
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material instanceof THREE.MeshStandardMaterial && ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).map && o !== this.lens) this.bands.push(o as THREE.Mesh) })
  }

  /** Columnar Slam: the right fist comes down on a target point. */
  slam(target: THREE.Vector3, onImpact: () => void, now: number) {
    this.slamT = now; this.slamTarget.copy(target); this.onImpact = onImpact
  }

  setBloodied(on: boolean) { this.bloodied = on }

  update(now: number, camera: THREE.Camera) {
    const breathe = Math.sin(now * 1.3)
    this.body.position.y = breathe * 0.02
    this.armL.rotation.z = 0.04 * Math.sin(now * 0.9)
    this.armR.rotation.z = -0.04 * Math.sin(now * 0.9 + 0.6)
    for (const b of this.bands) (b.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.35 + 0.1 * Math.sin(now * 1.7 + b.position.y * 3) + (this.bloodied ? 1.1 : 0)
    coreMat.emissiveIntensity = 0.7 + 0.2 * Math.sin(now * 1.1) + (this.bloodied ? 2.6 + Math.sin(now * 6) * 0.6 : 0)
    const lm = this.lens.material as THREE.MeshStandardMaterial
    lm.emissiveIntensity = this.bloodied ? 0.75 + 0.25 * Math.sin(now * 5) : 0.42
    this.lensLight.intensity = this.bloodied ? 5 + Math.sin(now * 5) : 0.7
    const fu = (this.flare.material as THREE.ShaderMaterial).uniforms
    fu.uTime.value = now
    fu.uI.value += ((this.bloodied ? 1.0 : 0) - fu.uI.value) * 0.08
    this.flare.quaternion.copy(camera.quaternion)
    if (this.flare.parent) {
      const pq = new THREE.Quaternion(); this.flare.parent.getWorldQuaternion(pq)
      this.flare.quaternion.premultiply(pq.invert())
    }
    // Slam: wind up (0 to 0.45 s), strike (to 0.62 s), recover (to 1.3 s).
    if (this.slamT >= 0) {
      const t = now - this.slamT
      const wind = Math.min(1, t / 0.45), strike = Math.min(1, Math.max(0, (t - 0.45) / 0.17)), rec = Math.min(1, Math.max(0, (t - 0.7) / 0.6))
      // Turn toward the target.
      const local = this.root.worldToLocal(this.slamTarget.clone())
      const yaw = Math.atan2(local.x, local.z)
      this.body.rotation.y = yaw * (wind - rec) * 0.8
      this.armR.rotation.x = -0.9 * wind + 2.2 * strike - 1.3 * rec
      this.armR.rotation.z = -0.4 * wind * (1 - strike)
      if (t >= 0.62 && this.onImpact) { this.onImpact(); this.onImpact = undefined }
      if (t > 1.35) { this.slamT = -1; this.armR.rotation.x = 0; this.body.rotation.y = 0 }
    }
  }
}
