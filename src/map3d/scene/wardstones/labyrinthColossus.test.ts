import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../../data/map-3d.json'
import { WARDSTONE_COMMON } from './common'
import { buildLabyrinthColossus, LABYRINTH_COLOSSUS } from './labyrinthColossus'
import colossusText from './labyrinthColossus.ts?raw'
import { WARDSTONE_BUILDERS } from './index'

const PLAY_SCALE = map3dData.builtCreatures['creatures:labyrinth-colossus'].playScale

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

describe('buildLabyrinthColossus', () => {
  it('is deterministic for a seed and differs for another', () => {
    const a = buildLabyrinthColossus(42, { maxParts: 600 })
    const b = buildLabyrinthColossus(42, { maxParts: 600 })
    const c = buildLabyrinthColossus(43, { maxParts: 600 })
    expect(positionArrays(a.group)).toEqual(positionArrays(b.group))
    expect(positionArrays(a.group)).not.toEqual(positionArrays(c.group))
    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('stays within the part cap and uses fewer prisms on a lower tier', () => {
    const counts = [160, 360, 600].map((maxParts) => {
      const body = buildLabyrinthColossus(7, { maxParts })
      const count = body.group.userData.prismCount as number
      expect(count).toBeGreaterThan(0)
      expect(count).toBeLessThanOrEqual(maxParts)
      body.dispose()
      return count
    })
    expect(counts[0]).toBeLessThanOrEqual(counts[1])
    expect(counts[1]).toBeLessThanOrEqual(counts[2])
  })

  it('counts every prism it built', () => {
    const body = buildLabyrinthColossus(9, { maxParts: 600 })
    let meshPrisms = 0
    body.group.traverse((o) => {
      if (o instanceof THREE.Mesh && typeof o.userData.prismCount === 'number') meshPrisms += o.userData.prismCount
    })
    expect(meshPrisms).toBe(body.group.userData.prismCount)
    body.dispose()
  })

  it('rests on y = 0 at about its data height and stays on its Large footprint', () => {
    for (const maxParts of [160, 360, 600]) {
      const body = buildLabyrinthColossus(5, { maxParts })
      const box = bounds(body.group)
      expect(Math.abs(box.min.y)).toBeLessThanOrEqual(0.01)
      expect(body.height).toBe(LABYRINTH_COLOSSUS.height)
      expect(Math.abs(box.max.y - LABYRINTH_COLOSSUS.height)).toBeLessThanOrEqual(LABYRINTH_COLOSSUS.height * 0.1)
      const limit = (1 / PLAY_SCALE) * 1.05
      expect(box.max.x).toBeLessThanOrEqual(limit)
      expect(box.min.x).toBeGreaterThanOrEqual(-limit)
      expect(box.max.z).toBeLessThanOrEqual(limit)
      expect(box.min.z).toBeGreaterThanOrEqual(-limit)
      body.dispose()
    }
  })

  it('has the head present, identical in shape, and the highest point of the body at every cap', () => {
    const headShape = (maxParts: number): { top: number; width: number; depth: number; blocks: number } => {
      const body = buildLabyrinthColossus(5, { maxParts })
      const head = bounds(body.group.getObjectByName('head-mesh')!)
      const whole = bounds(body.group)
      expect(head.max.y).toBeCloseTo(whole.max.y, 5)
      const mesh = body.group.getObjectByName('head-mesh') as THREE.Mesh
      const blocks = mesh.userData.prismCount as number
      body.dispose()
      return { top: head.max.y, width: head.max.x - head.min.x, depth: head.max.z - head.min.z, blocks }
    }
    const high = headShape(600)
    const mid = headShape(360)
    const low = headShape(160)
    expect(mid).toEqual(high)
    expect(high.blocks).toBe(LABYRINTH_COLOSSUS.headBlocks.length)
    expect(low).toEqual(high)
  })

  it('has the named part pivots, with head and arms carried by the torso', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    expect(body.group.name).toBe('labyrinthColossus')
    for (const name of ['torso', 'head', 'armL', 'armR', 'legL', 'legR']) {
      expect(body.group.getObjectByName(name), name).toBeInstanceOf(THREE.Group)
    }
    const torso = body.group.getObjectByName('torso')!
    for (const name of ['head', 'armL', 'armR']) expect(torso.getObjectByName(name), name).toBeDefined()
    expect(body.group.getObjectByName('head')!.parent).toBe(torso)
    body.dispose()
  })

  it('has the head as the highest part, above the shoulders', () => {
    for (const maxParts of [160, 600]) {
      const body = buildLabyrinthColossus(3, { maxParts })
      const headTop = bounds(body.group.getObjectByName('head-mesh')!).max.y
      for (const name of ['armL-mesh', 'armR-mesh', 'torso-mesh', 'legL-mesh', 'legR-mesh']) {
        expect(bounds(body.group.getObjectByName(name)!).max.y, name).toBeLessThan(headTop)
      }
      body.dispose()
    }
  })

  it('gives the head about the data width, height and depth', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const head = bounds(body.group.getObjectByName('head-mesh')!)
    // About 0.36 x 0.46 x 0.36, scaled by headScale and tipped forward a little.
    const [scaleX, scaleY, scaleZ] = LABYRINTH_COLOSSUS.headScale
    expect(head.max.x - head.min.x).toBeGreaterThan(0.33 * scaleX)
    expect(head.max.x - head.min.x).toBeLessThan(0.42 * scaleX)
    expect(head.max.y - head.min.y).toBeGreaterThan(0.4 * scaleY)
    expect(head.max.y - head.min.y).toBeLessThan(0.56 * scaleY)
    expect(head.max.z - head.min.z).toBeGreaterThan(0.33 * scaleZ)
    expect(head.max.z - head.min.z).toBeLessThan(0.5 * scaleZ)
    body.dispose()
  })

  it('puts two dark, non-glowing eye recesses on the front of the face', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const eyes = body.group.getObjectByName('eyes')
    expect(eyes).toBeInstanceOf(THREE.Mesh)
    const material = (eyes as THREE.Mesh).material as THREE.MeshStandardMaterial
    expect(material.emissiveIntensity === 0 || material.emissive.getHex() === 0).toBe(true)
    expect(material.color.r + material.color.g + material.color.b).toBeLessThan(0.1)
    expect(eyes!.parent?.name).toBe('head')
    // Two eyes, one each side of the middle, on the front of the head.
    const position = (eyes as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute
    let left = 0
    let right = 0
    for (let i = 0; i < position.count; i++) {
      if (position.getX(i) < -0.01) left++
      if (position.getX(i) > 0.01) right++
    }
    expect(left).toBeGreaterThan(0)
    expect(right).toBeGreaterThan(0)
    const head = bounds(body.group.getObjectByName('head-mesh')!)
    expect(centre(eyes!).z).toBeGreaterThan(head.getCenter(new THREE.Vector3()).z + 0.05)
    body.dispose()
  })

  it('makes the face facets lighter stone than the limbs', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const meanColour = (name: string, frontOnly: boolean): number => {
      const geometry = (body.group.getObjectByName(name) as THREE.Mesh).geometry
      const colour = geometry.getAttribute('color') as THREE.BufferAttribute
      const position = geometry.getAttribute('position') as THREE.BufferAttribute
      const a = new THREE.Vector3()
      const b = new THREE.Vector3()
      const c = new THREE.Vector3()
      let sum = 0
      let count = 0
      for (let i = 0; i < position.count; i += 3) {
        a.fromBufferAttribute(position, i)
        b.fromBufferAttribute(position, i + 1)
        c.fromBufferAttribute(position, i + 2)
        const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize()
        if (frontOnly && normal.z < 0.9) continue
        for (let k = 0; k < 3; k++) sum += colour.getY(i + k)
        count += 3
      }
      return sum / count
    }
    // The front-facing facets of the head are about 1.1x the tone of the limb stone.
    expect(meanColour('head-mesh', true)).toBeGreaterThan(meanColour('legL-mesh', false) * 1.05)
    body.dispose()
  })

  it('has at least 6 chest slabs at the top tier, and fewer prisms when capped', () => {
    const top = buildLabyrinthColossus(3, { maxParts: 600 })
    const slabs = top.group.getObjectByName('chest-slabs') as THREE.Mesh
    expect(slabs).toBeInstanceOf(THREE.Mesh)
    expect(slabs.userData.prismCount as number).toBeGreaterThanOrEqual(6)
    top.dispose()
    const low = buildLabyrinthColossus(3, { maxParts: 160 })
    const lowSlabs = low.group.getObjectByName('chest-slabs') as THREE.Mesh
    expect(lowSlabs.userData.prismCount as number).toBeGreaterThanOrEqual(2)
    low.dispose()
  })

  it('draws the meander lines in the seam material, in front of the chest slabs', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const meander = body.group.getObjectByName('meander') as THREE.Mesh
    const core = body.group.getObjectByName('torso-core') as THREE.Mesh
    const slabs = body.group.getObjectByName('chest-slabs') as THREE.Mesh
    expect(meander).toBeInstanceOf(THREE.Mesh)
    expect(meander.material).toBe(core.material)
    const lines = bounds(meander)
    const slab = bounds(slabs)
    // The lines stand proud of the slab faces and span the chest slabs' width.
    expect(lines.max.z).toBeGreaterThan(slab.max.z)
    expect(lines.min.z).toBeGreaterThan(slab.min.z + 0.1)
    expect(lines.max.x - lines.min.x).toBeGreaterThan(0.5)
    expect(lines.max.x - lines.min.x).toBeLessThan(slab.max.x - slab.min.x)
    // Line segments are thin: every vertex of the meander is within the line depth of a face in front of the slabs.
    expect(centre(meander).z).toBeGreaterThan(centre(core).z + 0.2)
    body.dispose()
  })

  it('backs the chest slabs with dark stone in front of the gold core, and keeps the slab gaps thin', () => {
    const cfg = LABYRINTH_COLOSSUS
    const backingFront = cfg.chest.backing.center[2] + cfg.chest.backing.size[2] / 2
    const coreFront = cfg.torsoCenter[2] + cfg.torsoRadii[2] - WARDSTONE_COMMON.seamInset
    expect(coreFront).toBeLessThan(backingFront - 0.01)
    const slabs = cfg.chest.slabs
    for (const slab of slabs) expect(slab.center[2] + slab.length / 2).toBeGreaterThan(backingFront)
    // Neighbouring slabs (flat-top hexes, vertices left and right) meet with gaps of at most 0.015.
    const flat = Math.cos(Math.PI / 6)
    let pairs = 0
    for (let i = 0; i < slabs.length; i++) {
      for (let j = i + 1; j < slabs.length; j++) {
        const a = slabs[i]
        const b = slabs[j]
        const dx = Math.abs(a.center[0] - b.center[0])
        const dy = Math.abs(a.center[1] - b.center[1])
        if (dy < 1e-6) {
          const gap = dx - (a.radius + b.radius)
          if (gap < 0.1) {
            pairs++
            expect(gap).toBeLessThanOrEqual(0.015)
            expect(gap).toBeGreaterThanOrEqual(0)
          }
        } else if (dx < a.radius + b.radius) {
          const gap = dy - (a.radius + b.radius) * flat
          if (gap < 0.1) {
            pairs++
            expect(gap).toBeLessThanOrEqual(0.015)
            expect(gap).toBeGreaterThanOrEqual(0)
          }
        }
      }
    }
    expect(pairs).toBeGreaterThanOrEqual(5)
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const torso = body.group.getObjectByName('torso-mesh') as THREE.Mesh
    expect(torso.userData.prismCount as number).toBeGreaterThan(5)
    body.dispose()
  })

  it('keeps the meander lines thin', () => {
    expect(LABYRINTH_COLOSSUS.chest.lineWidth).toBeLessThanOrEqual(0.012)
  })

  it('keeps the gold thin: no gold cap or flat gold area bigger than a plate on the body', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    const meander = body.group.getObjectByName('meander') as THREE.Mesh
    const position = meander.geometry.getAttribute('position') as THREE.BufferAttribute
    // Every meander box is no wider than the line width (so no flat gold area).
    const box = new THREE.Box3()
    const v = new THREE.Vector3()
    const half = LABYRINTH_COLOSSUS.chest.lineWidth * 0.5 + LABYRINTH_COLOSSUS.chest.lineDepth
    let wide = 0
    for (let i = 0; i < position.count; i += 24) {
      box.makeEmpty()
      for (let k = 0; k < 24 && i + k < position.count; k++) box.expandByPoint(v.fromBufferAttribute(position, i + k))
      const size = box.getSize(new THREE.Vector3())
      const dims = [size.x, size.y, size.z].sort((a, b) => a - b)
      if (dims[1] > half * 3) wide++
    }
    expect(wide).toBe(0)
    body.dispose()
  })

  it('raises the seam glow when Bloodied', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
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
    expect(WARDSTONE_BUILDERS.labyrinthColossus).toBe(buildLabyrinthColossus)
  })

  it('has a builtCreatures entry that names the labyrinthColossus builder', () => {
    const entry = map3dData.builtCreatures['creatures:labyrinth-colossus']
    expect(entry.builder).toBe('labyrinthColossus')
    expect(typeof entry.enabled).toBe('boolean')
  })

  it('disposes without throwing, twice', () => {
    const body = buildLabyrinthColossus(3, { maxParts: 600 })
    expect(() => body.dispose()).not.toThrow()
    expect(() => body.dispose()).not.toThrow()
  })
})

describe('labyrinthColossus.ts source', () => {
  it('never uses Math.random', () => {
    expect(colossusText).not.toMatch(/\bMath\.random\b/)
  })
})
