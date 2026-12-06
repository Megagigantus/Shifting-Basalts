// Tokens on the map: player discs, and creatures standing as their portrait art
// on a base the size of their footprint, glowing in their family's color.
import * as THREE from 'three'
import type { Field } from './field'

export const FAMILY_COLOR: Record<string, number> = {
  wardstones: 0xe2b45e, mazework: 0xd98c5c, 'the-lost': 0xb7c2d0, 'absorbed-echoes': 0xf2e2b4, 'gate-born': 0x9fd0ff, 'inverted-paradise': 0xf2a9c6,
}
const PC_COLORS = [0x5fd1c4, 0xf0b45a, 0xe9758f, 0xa48cf2]

export interface Token {
  key: string
  kind: 'pc' | 'enemy'
  name: string
  x: number // square (top-left for big ones)
  y: number
  size: number
  group: THREE.Group
  sprite?: THREE.Sprite
  base: THREE.Mesh
  ring: THREE.Mesh
  revealed: boolean
  family?: string
  hop?: { from: THREE.Vector3; t0: number }
}

const texCache = new Map<string, THREE.Texture>()
function portrait(url: string, rim: string): THREE.Texture {
  const key = url + rim
  if (texCache.has(key)) return texCache.get(key)!
  const cv = document.createElement('canvas'); cv.width = cv.height = 384
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const img = new Image()
  img.onload = () => {
    const g = cv.getContext('2d')!
    g.save(); g.beginPath(); g.arc(192, 192, 180, 0, 7); g.clip(); g.drawImage(img, 0, 0, 384, 384); g.restore()
    g.lineWidth = 8; g.strokeStyle = rim; g.beginPath(); g.arc(192, 192, 180, 0, 7); g.stroke()
    t.needsUpdate = true
  }
  img.src = url
  texCache.set(key, t)
  return t
}

function letterTex(ch: string, color: string) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128
  const g = cv.getContext('2d')!
  g.fillStyle = '#15181d'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill()
  g.lineWidth = 8; g.strokeStyle = color; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.stroke()
  g.fillStyle = color; g.font = '600 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class Tokens {
  group = new THREE.Group()
  list: Token[] = []
  selected?: Token
  private n: number
  private field: Field
  dm = true

  constructor(n: number, field: Field) { this.n = n; this.field = field }

  center(t: Token) {
    const half = this.n / 2
    return new THREE.Vector3(t.x + t.size / 2 - half, 0, t.y + t.size / 2 - half)
  }

  addPC(key: string, name: string, x: number, y: number, i: number, art: string) {
    const color = PC_COLORS[i % PC_COLORS.length]
    const css = '#' + color.toString(16).padStart(6, '0')
    const g = new THREE.Group()
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.06, 40), [
      new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.5, metalness: 0.4 }),
      new THREE.MeshStandardMaterial({ map: letterTex(name[0], css), roughness: 0.6 }),
      new THREE.MeshStandardMaterial({ color: 0x1b1e24 }),
    ])
    base.position.y = 0.03; base.castShadow = true
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: portrait(art, css), transparent: true, fog: false, alphaTest: 0.4 }))
    sprite.center.set(0.5, 0); sprite.scale.set(0.85, 0.85, 1); sprite.position.y = 0.08
    g.add(base, ring, sprite)
    this.group.add(g)
    this.list.push({ key, kind: 'pc', name, x, y, size: 1, group: g, base, ring, sprite, revealed: true })
  }

  addCreature(key: string, name: string, id: string, family: string, x: number, y: number, size: number, artUrl: string | null) {
    const color = FAMILY_COLOR[family] ?? 0xcccccc
    const css = '#' + color.toString(16).padStart(6, '0')
    const fp = Math.max(1, Math.ceil(size))
    const g = new THREE.Group()
    const base = new THREE.Mesh(new THREE.CircleGeometry(fp * 0.42, 40), new THREE.MeshBasicMaterial({ color: 0x121419, transparent: true, opacity: 0.82, depthWrite: false }))
    base.rotation.x = -Math.PI / 2; base.position.y = 0.02
    const ring = new THREE.Mesh(new THREE.RingGeometry(fp * 0.42, fp * 0.47, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.025
    g.add(base, ring)
    let sprite: THREE.Sprite | undefined
    if (artUrl) {
      const mat = new THREE.SpriteMaterial({ map: portrait(artUrl, css), transparent: true, fog: false, alphaTest: 0.4 })
      sprite = new THREE.Sprite(mat)
      sprite.center.set(0.5, 0)
      const s = 0.55 + fp * 0.48
      sprite.scale.set(s, s, 1)
      sprite.position.y = 0.08
      g.add(sprite)
    }
    if (family === 'gate-born') { const l = new THREE.PointLight(color, 2.5, 3.5, 1.6); l.position.y = 0.9; g.add(l) }
    this.group.add(g)
    this.list.push({ key, kind: 'enemy', name, x, y, size: fp, group: g, sprite, base, ring, revealed: false, family })
    void id
  }

  setView(dm: boolean) {
    this.dm = dm
    this.applyVisibility()
  }

  applyVisibility() {
    for (const t of this.list) {
      if (t.kind !== 'enemy') continue
      t.group.visible = this.dm || t.revealed
      const ghost = this.dm && !t.revealed
      if (t.sprite) {
        const m = t.sprite.material as THREE.SpriteMaterial
        m.opacity = 1
        m.color.set(ghost ? 0x7d828a : 0xffffff)
      }
      ;(t.ring.material as THREE.MeshBasicMaterial).opacity = ghost ? 0.35 : 0.85
    }
  }

  revealAll() { for (const t of this.list) t.revealed = true; this.applyVisibility() }

  moveTo(t: Token, x: number, y: number, now: number) {
    t.hop = { from: t.group.position.clone(), t0: now }
    t.x = x; t.y = y
  }

  hit(ray: THREE.Raycaster): Token | undefined {
    const objs: THREE.Object3D[] = []
    for (const t of this.list) if (t.group.visible) objs.push(t.base, ...(t.sprite ? [t.sprite] : []))
    const h = ray.intersectObjects(objs, false)[0]
    if (!h) return
    return this.list.find((t) => t.base === h.object || t.sprite === h.object)
  }

  select(t?: Token) {
    if (this.selected) this.selected.ring.scale.setScalar(1)
    this.selected = t
  }

  update(now: number) {
    for (const t of this.list) {
      const c = this.center(t)
      // Stand on the highest column under the token's middle.
      const y = Math.max(this.field.heightAt(c.x, c.z), -0.5)
      const target = new THREE.Vector3(c.x, y + 0.01, c.z)
      if (t.hop) {
        const k = Math.min(1, (now - t.hop.t0) / 0.45)
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2
        t.group.position.lerpVectors(t.hop.from, target, e)
        t.group.position.y += Math.sin(k * Math.PI) * 0.45
        if (k >= 1) t.hop = undefined
      } else t.group.position.lerp(target, 0.25)
      if (t.sprite) t.sprite.position.y = 0.08 + Math.sin(now * 1.8 + t.x) * 0.02
      if (t === this.selected) t.ring.scale.setScalar(1 + 0.08 * Math.sin(now * 6))
    }
  }
}
