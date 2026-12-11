import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { buildMazeWarden, MAZE_WARDEN } from './mazeWarden'
import mazeWardenText from './mazeWarden.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:maze-warden'].playScale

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

function centre(object: THREE.Object3D): THREE.Vector3 {
  return bounds(object).getCenter(new THREE.Vector3())
}

describe('buildMazeWarden', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildMazeWarden(42, { maxParts: 600 })
    const b = buildMazeWarden(42, { maxParts: 600 })
    const c = buildMazeWarden(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap and uses fewer prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildMazeWarden(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThan(counts[2])
  })

  it('counts every prism it built', () => {
    const body = buildMazeWarden(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('rests on y = 0 at about its data height and stays on its Large footprint', () => {
    for (const maxParts of [160, 360, 600]) {
      const body = buildMazeWarden(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(MAZE_WARDEN.height)
      expect(Math.abs(box.max.y - MAZE_WARDEN.height)).toBeLessThanOrEqual(MAZE_WARDEN.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has the named part pivots, with head and arms carried by the torso and the shield on the left forearm', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    expect(body.group.name).toBe('mazeWarden')
    for (const name of ['torso', 'head', 'armL', 'armR', 'shield', 'legL', 'legR']) {
      expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
    }
    const torso = body.group.getObjectByName('torso')!
    for (const name of ['head', 'armL', 'armR', 'shield']) expect(torso.getObjectByName(name), name).toBeDefined()
    const shield = body.group.getObjectByName('shield')!
    expect(shield.parent?.name).toBe('armL-forearm')
    expect(body.group.getObjectByName('armL')!.getObjectByName('shield')).toBe(shield)
    body.dispose()
  })

  it('holds the shield in front of the torso on its left (-X) side, covering the left front quarter', () => {
    for (const maxParts of [160, 600]) {
      const body = buildMazeWarden(3, { maxParts })
      const torso = centre(body.group.getObjectByName('torso-core')!)
      const shield = bounds(body.group.getObjectByName('shield-mesh')!)
      const shieldCentre = shield.getCenter(new THREE.Vector3())
      expect(shieldCentre.z).toBeGreaterThan(torso.z + 0.2)
      expect(shieldCentre.x).toBeLessThan(torso.x - 0.2)
      expect(shieldCentre.x).toBeGreaterThan(torso.x - 0.6)
      // Across about 0.9 and tall enough to cover from the chest to the knee.
      expect(shield.max.x - shield.min.x).toBeGreaterThan(0.8)
      expect(shield.max.y - shield.min.y).toBeGreaterThan(0.9)
      body.dispose()
    }
  })

  it('draws the emblem in the seam material, on the front of the chest and clear of the shield', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    const emblem = body.group.getObjectByName('emblem') as THREE.Mesh
    const core = body.group.getObjectByName('torso-core') as THREE.Mesh
    expect(emblem).toBeInstanceOf(THREE.Mesh)
    expect(emblem.material).toBe(core.material)
    const box = bounds(emblem)
    expect(box.getCenter(new THREE.Vector3()).z).toBeGreaterThan(centre(core).z + 0.2)
    // The emblem sits above the shield's top corner on its own side and stays inside the chest width.
    expect(box.max.x - box.min.x).toBeGreaterThan(0.3)
    expect(box.max.x - box.min.x).toBeLessThan(0.6)
    const shield = bounds(body.group.getObjectByName('shield-mesh')!)
    expect(box.max.y).toBeGreaterThan(shield.max.y)
    body.dispose()
  })

  it('keeps the left arm fully behind the shield', () => {
    for (const maxParts of [160, 600]) {
      const body = buildMazeWarden(3, { maxParts })
      body.group.updateMatrixWorld(true)
      const shield = body.group.getObjectByName('shield')!
      const inverse = shield.matrixWorld.clone().invert()
      const backFace = -MAZE_WARDEN.shieldThickness / 2
      for (const name of ['armL-forearm-mesh']) {
        const mesh = body.group.getObjectByName(name) as THREE.Mesh
        const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
        const v = new THREE.Vector3()
        for (let i = 0; i < position.count; i++) {
          v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse)
          expect(v.z, name).toBeLessThanOrEqual(backFace + 0.02)
        }
      }
      body.dispose()
    }
  })

  it('gives the shield face a faceted relief of lit-different slopes facing outward (+Z)', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    const mesh = body.group.getObjectByName('shield-mesh') as THREE.Mesh
    const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute
    const half = MAZE_WARDEN.shieldThickness / 2
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const facets = new Set<string>()
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i)
      b.fromBufferAttribute(position, i + 1)
      c.fromBufferAttribute(position, i + 2)
      const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize()
      // Gently sloped faces looking toward the front, not the flat rim tops or the edge chamfer.
      if (normal.z > 0.95 && normal.z < 0.9995) {
        const centroidZ = (a.z + b.z + c.z) / 3
        expect(centroidZ).toBeGreaterThan(half)
        facets.add(`${normal.x.toFixed(2)},${normal.y.toFixed(2)}`)
      }
    }
    expect(facets.size).toBeGreaterThanOrEqual(6)
    body.dispose()
  })

  it('makes the big faces lighter stone than the limbs', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    const meanColour = (name: string): number => {
      const colour = (body.group.getObjectByName(name) as THREE.Mesh).geometry.getAttribute('color') as THREE.BufferAttribute
      let sum = 0
      for (let i = 0; i < colour.count; i++) sum += colour.getY(i)
      return sum / colour.count
    }
    expect(meanColour('shield-mesh')).toBeGreaterThan(meanColour('legL-mesh'))
    body.dispose()
  })

  it('gives the skull a width that reads wider than the neck block', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    const head = bounds(body.group.getObjectByName('head-mesh')!)
    expect(head.max.x - head.min.x).toBeGreaterThan(2 * MAZE_WARDEN.neckRadius * 1.5)
    body.dispose()
  })

  it('has the head as the highest part, above the pauldrons and shield', () => {
    for (const maxParts of [160, 600]) {
      const body = buildMazeWarden(3, { maxParts })
      const headTop = bounds(body.group.getObjectByName('head-mesh')!).max.y
      for (const name of ['armL-mesh', 'armR-mesh', 'shield-mesh', 'torso-mesh', 'legL-mesh', 'legR-mesh']) {
        expect(bounds(body.group.getObjectByName(name)!).max.y, name).toBeLessThan(headTop)
      }
      body.dispose()
    }
  })

  it('raises the seam glow when Bloodied', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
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
    expect(WARDSTONE_BUILDERS.mazeWarden).toBe(buildMazeWarden)
  })

  it('has a builtCreatures entry that names the mazeWarden builder', () => {
    const entry = map3dData.builtCreatures['creatures:maze-warden']
    expect(entry.builder).toBe('mazeWarden')
    expect(typeof entry.enabled).toBe('boolean')
  })

  it('disposes without throwing, twice', () => {
    const body = buildMazeWarden(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('mazeWarden.ts source', () => {
  it('never uses Math.random', () => {
    expect(mazeWardenText).not.toMatch(/\bMath\.random\b/)
  })
})
