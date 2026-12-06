// Everything in a room that is not a basalt column: doorway lintels and light,
// carved runes, terrain dressing, the route, DM-only markers.
import * as THREE from 'three'
import type { Plan } from './layout'
import type { Field } from './field'
import type { BattleMap } from '../../../src/rules/battleMap'
import type { Room } from '../../../src/rules/rooms'
import { seeded } from './rooms'

export const stone = () => new THREE.MeshStandardMaterial({ color: 0x5b636d, roughness: 0.86, metalness: 0.04 })
const goldMat = () => new THREE.MeshStandardMaterial({ color: 0xd4a24c, roughness: 0.35, metalness: 0.9, emissive: 0x6a4a12, emissiveIntensity: 0.6 })

/** A circle of runes, drawn in code. */
export function runeTexture(color = '#e9c37a', glyphs = 18, seed = 1, rings = 2): THREE.CanvasTexture {
  const S = 512, cv = document.createElement('canvas')
  cv.width = cv.height = S
  const g = cv.getContext('2d')!
  const r = seeded(seed)
  g.translate(S / 2, S / 2)
  g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'
  g.shadowColor = color; g.shadowBlur = 10
  for (let k = 0; k < rings; k++) { g.lineWidth = 5 - k * 2; g.beginPath(); g.arc(0, 0, 238 - k * 70, 0, Math.PI * 2); g.stroke() }
  g.lineWidth = 6
  for (let i = 0; i < glyphs; i++) {
    g.save(); g.rotate((i / glyphs) * Math.PI * 2); g.translate(0, -205)
    glyph(g, r, 22)
    g.restore()
  }
  // Inner hexagon.
  g.lineWidth = 4; g.beginPath()
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 110, Math.sin(a) * 110) }
  g.stroke()
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

/** A strip of carved letters for lintels and plaques. */
export function runeStrip(color = '#d9ad5c', count = 9, seed = 3, w = 1024, h = 128): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const g = cv.getContext('2d')!
  const r = seeded(seed)
  g.fillStyle = '#2a2e34'; g.fillRect(0, 0, w, h)
  // Stone grain.
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.04 * r()})`; g.fillRect(r() * w, r() * h, 2 + r() * 6, 1 + r() * 2) }
  g.strokeStyle = color; g.lineWidth = 7; g.lineCap = 'round'; g.shadowColor = color; g.shadowBlur = 8
  for (let i = 0; i < count; i++) { g.save(); g.translate(((i + 0.5) / count) * w, h / 2); glyph(g, r, h * 0.3); g.restore() }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

function glyph(g: CanvasRenderingContext2D, r: () => number, s: number) {
  g.beginPath()
  g.moveTo(0, -s); g.lineTo(0, s)
  const strokes = 1 + Math.floor(r() * 3)
  for (let k = 0; k < strokes; k++) {
    const y = (r() * 2 - 1) * s * 0.8, dir = r() < 0.5 ? -1 : 1
    g.moveTo(0, y); g.lineTo(dir * s * 0.6, y + (r() - 0.5) * s * 0.9)
  }
  if (r() < 0.4) { g.moveTo(-s * 0.4, s * 0.4); g.arc(0, s * 0.4, s * 0.4, Math.PI, 0) }
  g.stroke()
}

/** A soft vertical light: used in doorways. */
function glowPlane(color: number, w: number, h: number) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 0.5 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uI; uniform float uTime; varying vec2 vUv; void main(){ float x = 1.0 - pow(abs(vUv.x*2.0-1.0), 2.0); float y = pow(1.0 - vUv.y, 1.6); float a = x*y*uI*(0.92+0.08*sin(uTime*1.3)); gl_FragColor = vec4(uColor*a, a); }',
  })
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
}

export class Props {
  group = new THREE.Group()
  dmOnly = new THREE.Group()
  doorGlows: { mesh: THREE.Mesh; exit: number; base: number }[] = []
  runes: THREE.Mesh[] = []
  candles: THREE.PointLight[] = []
  cables: { line: THREE.Mesh; phase: number }[] = []
  ringCols?: THREE.Group
  routeDots?: THREE.InstancedMesh
  routePath: THREE.Vector3[] = []
  trickMarks = new Map<string, THREE.Mesh>()
  pool?: THREE.Mesh
  falseWall?: THREE.Mesh
  private plan: Plan
  private field: Field
  private trueExit: number

  constructor(plan: Plan, room: Room, map: BattleMap, field: Field) {
    this.plan = plan; this.field = field; this.trueExit = room.trueExit
    this.group.add(this.dmOnly)
    const n = plan.n, half = n / 2
    const W = (x: number) => x - half + 0.5
    const rnd = seeded(room.floor * 97 + room.room * 13 + n)
    const hAt = (x: number, y: number) => field.heightAt(W(x), W(y))

    // Doorways: a carved lintel spanning the opening, and light from beyond.
    plan.doors.forEach((d, i) => {
      const fh = plan.sq[d.y * n + d.x].h
      const vertical = d.side === 'north' || d.side === 'south'
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(vertical ? 1.5 : 0.55, 0.5, vertical ? 0.55 : 1.5), [
        stone(), stone(), stone(), stone(),
        new THREE.MeshStandardMaterial({ map: runeStrip('#d9ad5c', 5, 10 + i, 512, 128), roughness: 0.8, emissive: 0x3a2a0c, emissiveIntensity: 0.5 }),
        new THREE.MeshStandardMaterial({ map: runeStrip('#d9ad5c', 5, 20 + i, 512, 128), roughness: 0.8, emissive: 0x3a2a0c, emissiveIntensity: 0.5 }),
      ])
      if (!vertical) lintel.rotation.y = Math.PI / 2, (lintel.geometry as THREE.BoxGeometry).dispose(), lintel.geometry = new THREE.BoxGeometry(1.5, 0.5, 0.55)
      lintel.position.set(W(d.x), fh + 2.35, W(d.y))
      lintel.castShadow = lintel.receiveShadow = true
      this.group.add(lintel)
      const glow = glowPlane(0xb7c6dc, 0.8, 2.2)
      const out = d.side === 'north' ? [0, -0.75] : d.side === 'south' ? [0, 0.75] : d.side === 'west' ? [-0.75, 0] : [0.75, 0]
      glow.position.set(W(d.x) + out[0], fh + 1.1, W(d.y) + out[1])
      if (!vertical) glow.rotation.y = Math.PI / 2
      this.group.add(glow)
      this.doorGlows.push({ mesh: glow, exit: d.exit, base: 0.35 })
    })

    // Terrain dressing.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = plan.sq[y * n + x]
      const cx = W(x), cz = W(y), fh = s.h
      switch (s.feature) {
        case 'transit-rune-pair': {
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.46, 48), new THREE.MeshBasicMaterial({ map: runeTexture('#b9a2ff', 14, 7, 2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
          m.rotation.x = -Math.PI / 2; m.position.set(cx, fh + 0.03, cz)
          this.group.add(m); this.runes.push(m)
          break
        }
        case 'hex-dais': {
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.56, 6), new THREE.MeshBasicMaterial({ map: runeTexture('#e9c37a', 12, 5, 1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8 }))
          m.rotation.x = -Math.PI / 2; m.rotation.z = Math.PI / 6; m.position.set(cx, fh + 1.02, cz)
          this.group.add(m); this.runes.push(m)
          break
        }
        case 'echoing-chamber': {
          const m = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.48, 64), new THREE.MeshBasicMaterial({ map: echoTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }))
          m.rotation.x = -Math.PI / 2; m.position.set(cx, fh + 0.03, cz)
          this.group.add(m); this.runes.push(m)
          break
        }
        case 'shrine-to-thils': this.shrine(cx, cz, fh + 0.75, rnd); break
        case 'strider-remains': this.remains(cx, cz, fh + 0.06, rnd); break
        case 'hanging-cables': this.hangingCables(cx, cz, fh, rnd); break
        case 'gate-glass-shards': this.shards(cx, cz, fh + 0.06, rnd); break
        case 'broken-column-field': this.rubble(cx, cz, fh + 0.2, rnd); break
        case 'collapsed-archway': {
          const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 6), stone())
          beam.rotation.z = Math.PI / 2 - 0.35; if (!alongX) beam.rotation.y = Math.PI / 2
          beam.position.set(cx, fh + 0.55, cz); beam.castShadow = true
          this.group.add(beam)
          break
        }
        case 'rotating-column-ring': {
          const g = new THREE.Group()
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.8 + rnd() * 0.6, 6), stone())
            col.position.set(Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4); col.castShadow = true
            g.add(col)
          }
          g.position.set(cx, fh, cz); this.group.add(g); this.ringCols = g
          break
        }
        case 'pool-of-raw-stride-energy': {
          const m = new THREE.Mesh(new THREE.CircleGeometry(0.44, 32), new THREE.MeshStandardMaterial({ color: 0x1c1440, emissive: 0x7a5cff, emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1 }))
          m.rotation.x = -Math.PI / 2; m.position.set(cx, fh - 0.06, cz)
          this.group.add(m); this.pool = m
          break
        }
        case 'false-wall': {
          const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.6), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }))
          const inward = y === 0 ? [0, 0.52] : y === n - 1 ? [0, -0.52] : x === 0 ? [0.52, 0] : [-0.52, 0]
          m.position.set(cx + inward[0], 1.3, cz + inward[1]); if (x === 0 || x === n - 1) m.rotation.y = Math.PI / 2
          this.dmOnly.add(m); this.falseWall = m
          break
        }
      }
      if (s.trick) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 6), new THREE.MeshBasicMaterial({ color: 0xff8a5c, transparent: true, opacity: 0.55, depthWrite: false }))
        ring.rotation.x = -Math.PI / 2; ring.position.set(cx, fh + 0.04, cz)
        this.dmOnly.add(ring); this.trickMarks.set(s.trick, ring)
      }
    }
    for (const hcol of plan.hanging) this.hangingColumn(hcol.x, hcol.z, hcol.bottom, hcol.r, rnd)
    void hAt; void map
  }

  private shrine(x: number, z: number, y: number, r: () => number) {
    y -= 0.7
    // A cairn of stacked basalt pieces with candles, flowers, wax and a chalk spiral.
    let h = y
    for (let i = 0; i < 7; i++) {
      const rad = 0.4 - i * 0.045, th = 0.12 + r() * 0.07
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.92, rad, th, 6), stone())
      m.position.set(x + (r() - 0.5) * 0.06, h + th / 2, z + (r() - 0.5) * 0.06); m.rotation.y = r() * 3
      m.castShadow = m.receiveShadow = true
      this.group.add(m); h += th
    }
    const wax = new THREE.MeshStandardMaterial({ color: 0xeadfc6, roughness: 0.55 })
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.4, d = i < 6 ? 0.36 + r() * 0.08 : 0.12
      const ch = 0.08 + r() * 0.16, base = i < 6 ? y : y + 0.22 + i * 0.06
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, ch, 10), wax)
      c.position.set(x + Math.cos(a) * d, base + ch / 2, z + Math.sin(a) * d)
      this.group.add(c)
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd08a }))
      flame.scale.y = 1.9; flame.position.set(c.position.x, base + ch + 0.03, c.position.z)
      this.group.add(flame)
    }
    for (let i = 0; i < 22; i++) {
      const a = r() * Math.PI * 2, d = 0.3 + r() * 0.2
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.022 + r() * 0.015, 6, 4), new THREE.MeshStandardMaterial({ color: [0xd9a6c8, 0xe9d38a, 0xb8c9e8, 0xe7b07a][i % 4], roughness: 0.7 }))
      f.position.set(x + Math.cos(a) * d, y + 0.02, z + Math.sin(a) * d)
      this.group.add(f)
    }
    const spiral = new THREE.Mesh(new THREE.CircleGeometry(0.5, 48), new THREE.MeshBasicMaterial({ map: chalkTexture(), transparent: true, depthWrite: false, opacity: 0.55 }))
    spiral.rotation.x = -Math.PI / 2; spiral.position.set(x, y + 0.015, z)
    this.group.add(spiral)
    const light = new THREE.PointLight(0xffc27a, 2.4, 3.2, 1.6)
    light.position.set(x, h + 0.25, z)
    this.group.add(light); this.candles.push(light)
  }

  private remains(x: number, z: number, y: number, r: () => number) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.18), new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }))
    pack.position.set(x - 0.12, y + 0.09, z + 0.05); pack.rotation.y = r() * 3; pack.castShadow = true
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0x6b5a43, roughness: 0.95 }))
    roll.rotation.z = Math.PI / 2; roll.rotation.y = r() * 3; roll.position.set(x + 0.15, y + 0.07, z - 0.1); roll.castShadow = true
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.11, 8), new THREE.MeshStandardMaterial({ color: 0x8a7a55, metalness: 0.7, roughness: 0.4 }))
    lantern.position.set(x + 0.05, y + 0.05, z + 0.2); lantern.rotation.z = 1.2
    this.group.add(pack, roll, lantern)
  }

  private hangingCables(x: number, z: number, y: number, r: () => number) {
    for (let k = 0; k < 3; k++) {
      const top = new THREE.Vector3(x + (r() - 0.5) * 2.4, y + 9, z + (r() - 0.5) * 2.4)
      const end = new THREE.Vector3(x + (r() - 0.5) * 0.5, y + 1.1 + r() * 0.6, z + (r() - 0.5) * 0.5)
      const mid = top.clone().lerp(end, 0.6).add(new THREE.Vector3((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4))
      const curve = new THREE.CatmullRomCurve3([top, mid, end])
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 6), new THREE.MeshStandardMaterial({ color: 0x2c2e33, metalness: 0.6, roughness: 0.5 }))
      m.castShadow = true
      this.group.add(m); this.cables.push({ line: m, phase: r() * 6 })
    }
  }

  private shards(x: number, z: number, y: number, r: () => number) {
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xcfe2ff, roughness: 0.08, metalness: 0, transmission: 0.6, thickness: 0.2, iridescence: 1, iridescenceIOR: 1.6, clearcoat: 1, emissive: 0x30406a, emissiveIntensity: 0.3 })
    for (let k = 0; k < 9; k++) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.05 + r() * 0.06, 0), mat)
      m.scale.y = 1.8 + r() * 1.5
      m.position.set(x + (r() - 0.5) * 0.8, y + 0.04, z + (r() - 0.5) * 0.8)
      m.rotation.set(r() * 0.8, r() * 3, r() * 0.8)
      this.group.add(m)
    }
  }

  private rubble(x: number, z: number, y: number, r: () => number) {
    for (let k = 0; k < 4; k++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.3 + r() * 0.3, 6), stone())
      m.rotation.set(Math.PI / 2, r() * 3, 0)
      m.position.set(x + (r() - 0.5) * 0.7, y, z + (r() - 0.5) * 0.7); m.castShadow = true
      this.group.add(m)
    }
  }

  private hangingColumn(x: number, z: number, bottom: number, rad: number, r: () => number) {
    const len = 8
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 0.95, len, 6), stone())
    m.position.set(x, bottom + len / 2, z); m.rotation.y = r() * 3
    m.castShadow = true
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.85, rad, 0.05, 6), stone())
    cap.position.set(x, bottom - 0.02, z); cap.rotation.y = m.rotation.y
    this.group.add(m, cap)
  }

  /** The route to the true exit, as a chain of small gold marks (DM only). */
  setRoute(path: { x: number; y: number }[], color = 0xffcf7a) {
    if (this.routeDots) { this.dmOnly.remove(this.routeDots); this.routeDots.geometry.dispose() }
    const half = this.plan.n / 2
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1]
      for (let t = 0; t < 1; t += 0.34) pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t - half + 0.5, 0, a.y + (b.y - a.y) * t - half + 0.5))
    }
    const last = path[path.length - 1]
    if (last) pts.push(new THREE.Vector3(last.x - half + 0.5, 0, last.y - half + 0.5))
    this.routePath = pts
    const m = new THREE.InstancedMesh(new THREE.CircleGeometry(0.07, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }), Math.max(1, pts.length))
    m.count = pts.length
    this.routeDots = m
    this.dmOnly.add(m)
    this.refreshRoute(0)
  }

  refreshRoute(time: number) {
    if (!this.routeDots) return
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
    this.routePath.forEach((p, i) => {
      const y = this.field.heightAt(p.x, p.z) + 0.05
      const s = 0.7 + 0.5 * Math.max(0, Math.sin(i * 0.55 - time * 4))
      M.compose(new THREE.Vector3(p.x, y, p.z), Q, new THREE.Vector3(s, s, s))
      this.routeDots!.setMatrixAt(i, M)
    })
    this.routeDots.instanceMatrix.needsUpdate = true
  }

  /** Doorway light: the true exit glows gold once revealed (or always for the DM). */
  setExitLights(showTrue: boolean) {
    for (const g of this.doorGlows) {
      const isTrue = g.exit === this.trueExit && showTrue
      const u = (g.mesh.material as THREE.ShaderMaterial).uniforms
      u.uColor.value.set(isTrue ? 0xffe2a8 : 0xb7c6dc)
      u.uI.value = isTrue ? 0.9 : 0.28
    }
  }

  update(time: number) {
    for (const g of this.doorGlows) (g.mesh.material as THREE.ShaderMaterial).uniforms.uTime.value = time
    this.runes.forEach((m, i) => { (m.material as THREE.MeshBasicMaterial).opacity = 0.55 + 0.25 * Math.sin(time * 1.4 + i) })
    this.candles.forEach((l, i) => { l.intensity = 2.2 + 0.4 * Math.sin(time * 13 + i * 3) * Math.sin(time * 7.3 + i) })
    if (this.pool) (this.pool.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.2 + 0.4 * Math.sin(time * 2.2)
    this.cables.forEach((c) => { c.line.rotation.z = Math.sin(time * 0.7 + c.phase) * 0.012 })
    this.trickMarks.forEach((m) => { m.rotation.z = time * 0.4 })
    if (this.routeDots && this.dmOnly.visible) this.refreshRoute(time)
  }
}

function echoTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')!
  g.translate(S / 2, S / 2); g.strokeStyle = '#a9c4e8'
  for (let k = 1; k <= 5; k++) { g.lineWidth = 3; g.globalAlpha = 1 - k * 0.15; g.beginPath(); g.arc(0, 0, k * 24, 0, Math.PI * 2); g.stroke() }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

export { goldMat }

function chalkTexture() {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S
  const g = cv.getContext('2d')!
  g.translate(S / 2, S / 2); g.strokeStyle = 'rgba(235,228,210,0.9)'; g.lineWidth = 3
  g.beginPath()
  for (let a = 0; a < Math.PI * 8; a += 0.05) { const r = 18 + a * 4.2; g.lineTo(Math.cos(a) * r, Math.sin(a) * r) }
  g.stroke()
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}
