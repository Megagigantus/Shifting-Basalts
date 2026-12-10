import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { buildMonolithKeeper, MONOLITH_KEEPER } from './monolithKeeper'
import monolithKeeperText from './monolithKeeper.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:monolith-keeper'].playScale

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

describe('buildMonolithKeeper', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildMonolithKeeper(42, { maxParts: 600 })
    const b = buildMonolithKeeper(42, { maxParts: 600 })
    const c = buildMonolithKeeper(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap, including a very tight one, and uses no more prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildMonolithKeeper(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThanOrEqual(counts[1])
    expect(counts[1]).toBeLessThanOrEqual(counts[2])
    for (const maxParts of [12, 20]) {
      const body = buildMonolithKeeper(7, { maxParts })
      expect(body.group.userData.prismCount as number).toBeLessThanOrEqual(maxParts)
      body.dispose()
    }
  })

  it('counts every prism it built', () => {
    const body = buildMonolithKeeper(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('packs 40 to 60 columns at the 600 and 360 caps, besides the two head blocks, and fewer at a tight cap', () => {
    for (const maxParts of [360, 600]) {
      const body = buildMonolithKeeper(5, { maxParts })
      const count = body.group.getObjectByName('mound-mesh')!.userData.prismCount as number
      expect(count).toBeGreaterThanOrEqual(40)
      expect(count).toBeLessThanOrEqual(60)
      expect(body.group.getObjectByName('head-mesh')!.userData.prismCount).toBe(2)
      body.dispose()
    }
    const tight = buildMonolithKeeper(5, { maxParts: 30 })
    expect(tight.group.getObjectByName('mound-mesh')!.userData.prismCount as number).toBeLessThanOrEqual(28)
    tight.dispose()
  })

  it('is a solid mound: a ray from above hits a column nearly everywhere across the middle (gaps are thin), at every cap', () => {
    for (const maxParts of [20, 160, 600]) {
      const body = buildMonolithKeeper(5, { maxParts })
      body.group.updateMatrixWorld(true)
      const mound = body.group.getObjectByName('mound-mesh')!
      const caster = new THREE.Raycaster()
      let tested = 0
      let hits = 0
      for (let x = -0.5; x <= 0.5; x += 0.0713) {
        for (let z = -0.5; z <= 0.5; z += 0.0713) {
          if (Math.hypot(x, z) > 0.5) continue
          tested++
          caster.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0))
          if (caster.intersectObject(mound).length > 0) hits++
        }
      }
      expect(hits / tested).toBeGreaterThanOrEqual(0.8)
      body.dispose()
    }
  })

  it('rises toward the middle: the middle columns are taller than the outer edge', () => {
    const body = buildMonolithKeeper(5, { maxParts: 600 })
    body.group.updateMatrixWorld(true)
    const mound = body.group.getObjectByName('mound-mesh')!
    const caster = new THREE.Raycaster()
    const topAt = (x: number, z: number): number => {
      caster.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0))
      const hit = caster.intersectObject(mound)[0]
      return hit ? hit.point.y : 0
    }
    const edge = Math.max(topAt(0.62, 0), topAt(-0.62, 0), topAt(0, 0.62), topAt(0, -0.62))
    expect(topAt(0, 0)).toBeGreaterThan(edge + 0.1)
    body.dispose()
  })

  it('rests on y = 0 at about its data height and stays on its base footprint, at every cap', () => {
    for (const maxParts of [12, 20, 160, 360, 600]) {
      const body = buildMonolithKeeper(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(MONOLITH_KEEPER.height)
      expect(Math.abs(box.max.y - MONOLITH_KEEPER.height)).toBeLessThanOrEqual(MONOLITH_KEEPER.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has mound and head pivots, with the head carried by the mound', () => {
    const body = buildMonolithKeeper(3, { maxParts: 600 })
    expect(body.group.name).toBe('monolithKeeper')
    for (const name of ['mound', 'head']) expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
    expect(body.group.getObjectByName('mound')!.getObjectByName('head')).toBeDefined()
    expect(body.group.getObjectByName('head')!.parent?.name).toBe('mound')
    body.dispose()
  })

  it('puts the two stacked head blocks highest and in the middle', () => {
    for (const maxParts of [20, 160, 600]) {
      const body = buildMonolithKeeper(3, { maxParts })
      const head = bounds(body.group.getObjectByName('head-mesh')!)
      const columns = bounds(body.group.getObjectByName('mound-mesh')!)
      expect(head.max.y).toBeGreaterThan(columns.max.y)
      const centre = head.getCenter(new THREE.Vector3())
      expect(Math.abs(centre.x)).toBeLessThan(0.15)
      expect(Math.abs(centre.z)).toBeLessThan(0.15)
      body.dispose()
    }
  })

  it('has a thin gold seam between the neck and the head block, no wider than the blocks', () => {
    const body = buildMonolithKeeper(3, { maxParts: 600 })
    const seam = bounds(body.group.getObjectByName('head-seam')!)
    expect(seam.max.y - seam.min.y).toBeLessThan(0.05)
    const head = bounds(body.group.getObjectByName('head-mesh')!)
    expect(seam.min.y).toBeGreaterThan(head.min.y)
    expect(seam.max.y).toBeLessThan(head.max.y)
    const wide = Math.max(seam.max.x - seam.min.x, seam.max.z - seam.min.z)
    expect(wide).toBeLessThanOrEqual(MONOLITH_KEEPER.headBlock.radius * 2)
    body.dispose()
  })

  it('seats the neck on the centre columns with no gap and a thin gold seam only as slivers', () => {
    const body = buildMonolithKeeper(3, { maxParts: 600 })
    const mound = bounds(body.group.getObjectByName('mound-mesh')!)
    expect(MONOLITH_KEEPER.neck.baseY).toBeLessThanOrEqual(MONOLITH_KEEPER.heights.centre)
    const slivers = bounds(body.group.getObjectByName('mound-seams')!)
    // Gold slivers sit well below the column tops, so they only ever show as thin lines in the gaps.
    expect(slivers.max.y).toBeLessThanOrEqual(mound.max.y - MONOLITH_KEEPER.seams.recess + 0.01)
    expect(MONOLITH_KEEPER.seams.thickness).toBeLessThan(MONOLITH_KEEPER.gap)
    body.dispose()
  })

  it('raises the seam glow when Bloodied', () => {
    const body = buildMonolithKeeper(3, { maxParts: 600 })
    let seam: THREE.MeshStandardMaterial | null = null
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name === 'mound-seams') seam = o.material as THREE.MeshStandardMaterial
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
    expect(WARDSTONE_BUILDERS.monolithKeeper).toBe(buildMonolithKeeper)
  })

  it('has a builtCreatures entry that names the monolithKeeper builder', () => {
    const entry = map3dData.builtCreatures['creatures:monolith-keeper']
    expect(entry.builder).toBe('monolithKeeper')
    expect(typeof entry.enabled).toBe('boolean')
  })

  it('disposes without throwing, twice', () => {
    const body = buildMonolithKeeper(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('monolithKeeper.ts source', () => {
  it('never uses Math.random', () => {
    expect(monolithKeeperText).not.toMatch(/\bMath\.random\b/)
  })
})
