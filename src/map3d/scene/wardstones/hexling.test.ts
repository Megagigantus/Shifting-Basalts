import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { buildHexling, HEXLING } from './hexling'
import hexlingText from './hexling.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:hexling'].playScale

/** Every position array in the body, flattened in traversal order. */
function positionArrays(group: THREE.Object3D): number[][] {
  const out: number[][] = []
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(Array.from((o.geometry.getAttribute('position') as THREE.BufferAttribute).array))
  })
  return out
}

function bounds(group: THREE.Object3D): THREE.Box3 {
  group.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(group)
}

describe('buildHexling', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildHexling(42, { maxParts: 600 })
    const b = buildHexling(42, { maxParts: 600 })
    const c = buildHexling(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap and uses fewer prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildHexling(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThan(counts[2])
  })

  it('counts every prism it built', () => {
    const body = buildHexling(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('stands on y = 0 at about its data height and stays on its base footprint', () => {
    for (const maxParts of [160, 600]) {
      const body = buildHexling(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(HEXLING.height)
      expect(Math.abs(box.max.y - HEXLING.height)).toBeLessThanOrEqual(HEXLING.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has the named part pivots, with arms and head carried by the torso', () => {
    const body = buildHexling(3, { maxParts: 600 })
    expect(body.group.name).toBe('hexling')
    const names = ['torso', 'head', 'armL', 'armR', 'legL', 'legR']
    for (const name of names) expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
    const torso = body.group.getObjectByName('torso')!
    for (const name of ['head', 'armL', 'armR']) expect(torso.getObjectByName(name), name).toBeDefined()
    expect(body.group.children.some((c) => c.name.endsWith('root'))).toBe(true)
    body.dispose()
  })

  it('puts a dark, non-glowing visor in the helm', () => {
    const body = buildHexling(3, { maxParts: 600 })
    const visor = body.group.getObjectByName('visor')
    expect(visor).toBeInstanceOf(THREE.Mesh)
    const material = (visor as THREE.Mesh).material as THREE.MeshStandardMaterial
    expect(material.emissiveIntensity === 0 || material.emissive.getHex() === 0).toBe(true)
    expect(material.color.r + material.color.g + material.color.b).toBeLessThan(0.1)
    expect(visor!.parent?.name).toBe('head')
    body.dispose()
  })

  it('leaves the front of the helm open at the eye slit', () => {
    const body = buildHexling(3, { maxParts: 600 })
    const mesh = body.group.getObjectByName('helm-mesh') as THREE.Mesh
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const eyeY = HEXLING.helmHeight * HEXLING.visorEyeY
    let frontVerticesAtEye = 0
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      if (Math.abs(y - eyeY) < HEXLING.visorEyeHeight * 0.3 && pos.getZ(i) > 0.1 && Math.abs(pos.getX(i)) < 0.08) frontVerticesAtEye++
    }
    expect(frontVerticesAtEye).toBe(0)
    body.dispose()
  })

  it('cuts a vertical slit below the eye slit so the visor reads as a T', () => {
    const body = buildHexling(3, { maxParts: 600 })
    const mesh = body.group.getObjectByName('helm-mesh') as THREE.Mesh
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const eyeBottom = HEXLING.helmHeight * HEXLING.visorEyeY - HEXLING.visorEyeHeight * 0.5
    const slitMid = eyeBottom - HEXLING.visorVerticalHeight * 0.5
    let inSlit = 0
    let besideSlit = 0
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) <= 0.15 || Math.abs(pos.getY(i) - slitMid) > HEXLING.visorVerticalHeight * 0.45) continue
      if (Math.abs(pos.getX(i)) < HEXLING.visorVerticalWidth * 0.3) inSlit++
      else if (Math.abs(pos.getX(i)) < HEXLING.visorEyeWidth * 0.5) besideSlit++
    }
    expect(inSlit).toBe(0)
    expect(besideSlit).toBeGreaterThan(0)
    body.dispose()
  })

  it('has a helm wider than it is tall and about as wide as the shoulders', () => {
    const body = buildHexling(3, { maxParts: 600 })
    const helm = new THREE.Box3().setFromObject(body.group.getObjectByName('helm-mesh')!)
    const width = helm.max.x - helm.min.x
    expect(width).toBeGreaterThan(HEXLING.helmHeight * 1.3)
    expect(width).toBeGreaterThan(0.6)
    body.dispose()
  })

  it('raises the seam glow when Bloodied', () => {
    const body = buildHexling(3, { maxParts: 600 })
    let seam: THREE.MeshStandardMaterial | null = null
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === 'torso-core') seam = o.material as THREE.MeshStandardMaterial
    })
    expect(seam).not.toBeNull()
    const material = seam as unknown as THREE.MeshStandardMaterial
    body.setBloodied(false)
    body.update(1, false)
    const steady = material.emissiveIntensity
    expect(steady).toBe(WARDSTONE_COMMON.seamGlow)
    body.setBloodied(true)
    body.update(1, false)
    expect(material.emissiveIntensity).toBeGreaterThan(steady)
    body.dispose()
  })

  it('is registered under its builder name', () => {
    expect(WARDSTONE_BUILDERS.hexling).toBe(buildHexling)
  })

  it('has a builtCreatures entry that names the hexling builder', () => {
    const entry = map3dData.builtCreatures['creatures:hexling']
    expect(entry.builder).toBe('hexling')
  })

  it('disposes without throwing, twice', () => {
    const body = buildHexling(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('hexling.ts source', () => {
  it('never uses Math.random', () => {
    expect(hexlingText).not.toMatch(/\bMath\.random\b/)
  })
})
