import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { BASALT_HOUND, buildBasaltHound } from './basaltHound'
import basaltHoundText from './basaltHound.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:basalt-hound'].playScale

/** Every position array in the body, flattened in traversal order. */
function positionArrays(group: THREE.Object3D): number[][] {
  const out: number[][] = []
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push(Array.from((o.geometry.getAttribute('position') as THREE.BufferAttribute).array))
  })
  return out
}

function bounds(object: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, true)
  return new THREE.Box3().setFromObject(object)
}

describe('buildBasaltHound', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildBasaltHound(42, { maxParts: 600 })
    const b = buildBasaltHound(42, { maxParts: 600 })
    const c = buildBasaltHound(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap and uses fewer prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildBasaltHound(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThan(counts[2])
  })

  it('counts every prism it built', () => {
    const body = buildBasaltHound(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('rests on y = 0 at about its data height and stays on its base footprint', () => {
    for (const maxParts of [160, 360, 600]) {
      const body = buildBasaltHound(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(BASALT_HOUND.height)
      expect(Math.abs(box.max.y - BASALT_HOUND.height)).toBeLessThanOrEqual(BASALT_HOUND.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has the named part pivots, with head, jaw and tail carried by the torso and the legs standing on the ground', () => {
    for (const maxParts of [160, 600]) {
      const body = buildBasaltHound(3, { maxParts })
      expect(body.group.name).toBe('basaltHound')
      for (const name of ['torso', 'head', 'jaw', 'legFL', 'legFR', 'legBL', 'legBR', 'tail']) {
        expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
      }
      const torso = body.group.getObjectByName('torso')!
      for (const name of ['head', 'tail']) expect(torso.getObjectByName(name), name).toBeDefined()
      expect(body.group.getObjectByName('head')!.getObjectByName('jaw')).toBeDefined()
      for (const name of ['legFL', 'legFR', 'legBL', 'legBR']) {
        // Every paw sits close to the ground, so all four legs really stand.
        expect(bounds(body.group.getObjectByName(`${name}-paw-mesh`)!).min.y, name).toBeLessThanOrEqual(0.05)
      }
      body.dispose()
    }
  })

  it('is turned to its default three-quarter pose on an inner root, not on the returned group', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    expect(body.group.rotation.y).toBe(0)
    const root = body.group.getObjectByName('basaltHound-root')!
    expect(root.rotation.y).toBeCloseTo(THREE.MathUtils.degToRad(BASALT_HOUND.poseYawDeg), 5)
    body.dispose()
  })

  it('stands on four legs set apart, with a chest and haunches of visible width', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    expect(bounds(body.group).getSize(new THREE.Vector3()).x).toBeGreaterThan(0.8)
    for (const name of ['torso-mesh']) {
      const size = bounds(body.group.getObjectByName(name)!).getSize(new THREE.Vector3())
      expect(size.x, name).toBeGreaterThan(0.7)
    }
    const centres = ['legFL', 'legFR', 'legBL', 'legBR'].map((name) =>
      bounds(body.group.getObjectByName(`${name}-paw-mesh`)!).getCenter(new THREE.Vector3()),
    )
    for (let i = 0; i < centres.length; i++) {
      for (let j = i + 1; j < centres.length; j++) expect(centres[i].distanceTo(centres[j])).toBeGreaterThan(0.2)
    }
    body.dispose()
  })

  it('swings the lower jaw open', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    const jaw = body.group.getObjectByName('jaw')!
    expect(jaw.rotation.x).toBeCloseTo(THREE.MathUtils.degToRad(BASALT_HOUND.jawOpenDeg), 5)
    const jawY = bounds(body.group.getObjectByName('jaw-mesh')!).getCenter(new THREE.Vector3()).y
    const headY = bounds(body.group.getObjectByName('head-mesh')!).getCenter(new THREE.Vector3()).y
    expect(jawY).toBeLessThan(headY)
    body.dispose()
  })

  it('keeps the head the highest part except the ears', () => {
    for (const maxParts of [160, 600]) {
      const body = buildBasaltHound(3, { maxParts })
      const headTop = bounds(body.group.getObjectByName('head-mesh')!).max.y
      body.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || o.name === 'ears-mesh') return
        expect(bounds(o).max.y, o.name).toBeLessThanOrEqual(headTop + 1e-6)
      })
      const earTop = bounds(body.group.getObjectByName('ears-mesh')!).max.y
      // The ears stand up near the height of the raised muzzle.
      expect(earTop).toBeGreaterThan(headTop - 0.08)
      body.dispose()
    }
  })

  it('has a pale cyan-teal glow in the mouth and eyes that shares one material', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    const mouth = body.group.getObjectByName('mouthGlow') as THREE.Mesh
    const eyes = body.group.getObjectByName('eyes') as THREE.Mesh
    expect(mouth).toBeInstanceOf(THREE.Mesh)
    expect(eyes).toBeInstanceOf(THREE.Mesh)
    const material = mouth.material as THREE.MeshStandardMaterial
    expect(eyes.material).toBe(material)
    expect(material.emissive.b).toBeGreaterThan(material.emissive.r)
    expect(material.emissive.g).toBeGreaterThan(material.emissive.r)
    expect(material.emissiveIntensity).toBeGreaterThan(1)
    body.dispose()
  })

  it('raises the seam glow and the mouth glow when Bloodied', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    const seam = (body.group.getObjectByName('chest-core') as THREE.Mesh).material as THREE.MeshStandardMaterial
    const mouth = (body.group.getObjectByName('mouthGlow') as THREE.Mesh).material as THREE.MeshStandardMaterial
    body.setBloodied(false)
    body.update(1, false)
    const steadySeam = seam.emissiveIntensity
    const steadyMouth = mouth.emissiveIntensity
    expect(steadySeam).toBe(WARDSTONE_COMMON.seamGlow)
    expect(steadyMouth).toBe(BASALT_HOUND.glowIntensity)
    body.setBloodied(true)
    body.update(1, false)
    expect(seam.emissiveIntensity).toBeGreaterThan(steadySeam)
    expect(mouth.emissiveIntensity).toBeCloseTo(BASALT_HOUND.glowIntensity * BASALT_HOUND.glowBloodiedBoost, 5)
    expect(mouth.emissiveIntensity).toBeGreaterThan(steadyMouth)
    body.setBloodied(false)
    body.update(2, true)
    expect(mouth.emissiveIntensity).toBe(steadyMouth)
    body.dispose()
  })

  it('is registered under its builder name', () => {
    expect(WARDSTONE_BUILDERS.basaltHound).toBe(buildBasaltHound)
  })

  it('has a builtCreatures entry that names the basaltHound builder', () => {
    const entry = map3dData.builtCreatures['creatures:basalt-hound']
    expect(entry.builder).toBe('basaltHound')
    expect(typeof entry.enabled).toBe('boolean')
  })

  it('disposes without throwing, twice', () => {
    const body = buildBasaltHound(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('basaltHound.ts source', () => {
  it('never uses Math.random', () => {
    expect(basaltHoundText).not.toMatch(/\bMath\.random\b/)
  })
})
