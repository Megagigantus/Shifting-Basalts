import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { buildColumnSentinel, COLUMN_SENTINEL } from './columnSentinel'
import columnSentinelText from './columnSentinel.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:column-sentinel'].playScale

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

describe('buildColumnSentinel', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildColumnSentinel(42, { maxParts: 600 })
    const b = buildColumnSentinel(42, { maxParts: 600 })
    const c = buildColumnSentinel(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap and uses fewer prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildColumnSentinel(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThan(counts[2])
  })

  it('counts every prism it built', () => {
    const body = buildColumnSentinel(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('rests on y = 0 at about its data height and stays on its base footprint', () => {
    for (const maxParts of [160, 360, 600]) {
      const body = buildColumnSentinel(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(COLUMN_SENTINEL.height)
      expect(Math.abs(box.max.y - COLUMN_SENTINEL.height)).toBeLessThanOrEqual(COLUMN_SENTINEL.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has the named part pivots, with head, arms and wings carried by the torso', () => {
    const body = buildColumnSentinel(3, { maxParts: 600 })
    expect(body.group.name).toBe('columnSentinel')
    for (const name of ['torso', 'head', 'armL', 'armR', 'legL', 'legR', 'wingL', 'wingR']) {
      expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
    }
    const torso = body.group.getObjectByName('torso')!
    for (const name of ['head', 'armL', 'armR', 'wingL', 'wingR']) expect(torso.getObjectByName(name), name).toBeDefined()
    body.dispose()
  })

  it('has wing tips clearly above the top of the head', () => {
    for (const maxParts of [160, 600]) {
      const body = buildColumnSentinel(3, { maxParts })
      const headTop = bounds(body.group.getObjectByName('head-mesh')!).max.y
      for (const side of ['L', 'R']) {
        const tip = bounds(body.group.getObjectByName(`wing${side}-mesh`)!).max.y
        expect(tip).toBeGreaterThan(headTop + 0.15)
      }
      body.dispose()
    }
  })

  it('mirrors the wings left and right', () => {
    const body = buildColumnSentinel(3, { maxParts: 600 })
    const left = bounds(body.group.getObjectByName('wingL-mesh')!)
    const right = bounds(body.group.getObjectByName('wingR-mesh')!)
    // The wings fan from near the middle of the back, so only the outer edges are far from the centre line.
    expect(left.min.x).toBeLessThan(-0.4)
    expect(right.max.x).toBeGreaterThan(0.4)
    expect(Math.abs(-left.min.x - right.max.x)).toBeLessThanOrEqual(0.08)
    expect(Math.abs(-left.max.x - right.min.x)).toBeLessThanOrEqual(0.08)
    expect(Math.abs(left.max.y - right.max.y)).toBeLessThanOrEqual(0.1)
    body.dispose()
  })

  it('puts dark, non-glowing eye slits on the head', () => {
    const body = buildColumnSentinel(3, { maxParts: 600 })
    const eyes = body.group.getObjectByName('eyes')
    expect(eyes).toBeInstanceOf(THREE.Mesh)
    const material = (eyes as THREE.Mesh).material as THREE.MeshStandardMaterial
    expect(material.emissiveIntensity === 0 || material.emissive.getHex() === 0).toBe(true)
    expect(material.color.r + material.color.g + material.color.b).toBeLessThan(0.1)
    expect(eyes!.parent?.name).toBe('head')
    body.dispose()
  })

  it('raises the seam glow when Bloodied', () => {
    const body = buildColumnSentinel(3, { maxParts: 600 })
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
    expect(WARDSTONE_BUILDERS.columnSentinel).toBe(buildColumnSentinel)
  })

  it('has a builtCreatures entry that names the columnSentinel builder', () => {
    const entry = map3dData.builtCreatures['creatures:column-sentinel']
    expect(entry.builder).toBe('columnSentinel')
    expect(typeof entry.enabled).toBe('boolean')
  })

  it('disposes without throwing, twice', () => {
    const body = buildColumnSentinel(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('columnSentinel.ts source', () => {
  it('never uses Math.random', () => {
    expect(columnSentinelText).not.toMatch(/\bMath\.random\b/)
  })
})
