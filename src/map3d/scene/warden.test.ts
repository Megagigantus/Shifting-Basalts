import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { buildWarden, WARDEN } from './warden'
import wardenText from './warden.ts?raw'

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) meshes.push(obj)
  })
  return meshes
}

function positionArrays(root: THREE.Object3D): Float32Array[] {
  return collectMeshes(root).map((m) => new Float32Array((m.geometry.getAttribute('position') as THREE.BufferAttribute).array))
}

describe('buildWarden', () => {
  it('never uses Math.random in warden.ts', () => {
    expect(wardenText).not.toMatch(/\bMath\.random\b/)
  })

  it('builds identical geometry for the same seed and different geometry for different seeds', () => {
    const a = buildWarden(12345)
    const b = buildWarden(12345)
    const c = buildWarden(98765)

    const posA = positionArrays(a.group)
    const posB = positionArrays(b.group)
    const posC = positionArrays(c.group)

    expect(posA).toHaveLength(posB.length)
    for (let i = 0; i < posA.length; i++) {
      expect(posA[i]).toEqual(posB[i])
    }

    let differs = false
    for (let i = 0; i < posA.length; i++) {
      for (let j = 0; j < posA[i].length; j++) {
        if (Math.abs(posA[i][j] - posC[i][j]) > 1e-5) {
          differs = true
          break
        }
      }
      if (differs) break
    }
    expect(differs).toBe(true)

    a.dispose()
    b.dispose()
    c.dispose()
  })

  it('fits a 2x2 footprint plus 0.25 overhang, rests feet on y = 0, and matches data height within 10%', () => {
    const body = buildWarden(42)
    body.group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(body.group)

    expect(box.min.y).toBeCloseTo(0, 3)
    expect(box.min.x).toBeGreaterThanOrEqual(-1.25)
    expect(box.max.x).toBeLessThanOrEqual(1.25)
    expect(box.min.z).toBeGreaterThanOrEqual(-1.25)
    expect(box.max.z).toBeLessThanOrEqual(1.25)

    const height = box.max.y - box.min.y
    expect(height).toBeGreaterThanOrEqual(WARDEN.height * 0.9)
    expect(height).toBeLessThanOrEqual(WARDEN.height * 1.1)

    body.dispose()
  })

  it('uses at least 150 prisms merged into no more than 12 meshes with shadows enabled', () => {
    const body = buildWarden(77)
    const meshes = collectMeshes(body.group)

    expect(meshes.length).toBeGreaterThan(0)
    expect(meshes.length).toBeLessThanOrEqual(12)

    let totalPrisms = 0
    for (const m of meshes) {
      expect(m.castShadow).toBe(true)
      expect(m.receiveShadow).toBe(true)
      expect(typeof m.userData.prismCount).toBe('number')
      totalPrisms += m.userData.prismCount as number
      // Every hex prism has 36 triangles = 108 vertices.
      const posAttr = m.geometry.getAttribute('position') as THREE.BufferAttribute
      expect(posAttr.count).toBe((m.userData.prismCount as number) * 108)
    }
    expect(totalPrisms).toBeGreaterThanOrEqual(150)

    body.dispose()
  })

  it('exposes all named parts and anchors, with the lens anchor in the upper half of the torso facing +Z', () => {
    const body = buildWarden(505)
    body.group.updateMatrixWorld(true)

    const partNames = ['root', 'torso', 'head', 'armL', 'armR', 'fistL', 'fistR', 'legL', 'legR'] as const
    for (const name of partNames) {
      expect(body.parts[name]).toBeInstanceOf(THREE.Object3D)
    }

    // Lens anchor sits in the upper half of the torso and faces +Z.
    const torsoMesh = body.parts.torso.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'torso-mesh',
    )!
    expect(torsoMesh).toBeDefined()
    const torsoBox = new THREE.Box3().setFromObject(torsoMesh)
    const torsoMidY = (torsoBox.min.y + torsoBox.max.y) * 0.5

    expect(body.anchors.lens.position.y).toBeGreaterThan(torsoMidY)
    expect(body.anchors.lens.position.y).toBeLessThan(torsoBox.max.y)
    expect(body.anchors.lens.normal.x).toBeCloseTo(0, 5)
    expect(body.anchors.lens.normal.y).toBeCloseTo(0, 5)
    expect(body.anchors.lens.normal.z).toBeCloseTo(1, 5)
    expect(body.anchors.lens.radius).toBeCloseTo(WARDEN.socketRadius, 5)

    // Band anchors cover wrists, forearms, upper arms, waist, thighs, shins, and neck (12 total).
    expect(body.anchors.bands).toHaveLength(12)
    const validParts = new Set<string>(partNames)
    for (const band of body.anchors.bands) {
      expect(validParts.has(band.part)).toBe(true)
      expect(band.axis.length()).toBeCloseTo(1, 4)
      expect(band.radius).toBeGreaterThan(0)
    }

    body.dispose()
  })

  it('leaves transforms unchanged under reduced motion and sways smoothly when motion is allowed', () => {
    const body = buildWarden(19)
    const snapshot = () => ({
      torsoPos: body.parts.torso.position.toArray(),
      torsoRot: [body.parts.torso.rotation.x, body.parts.torso.rotation.y, body.parts.torso.rotation.z],
      armLRot: [body.parts.armL.rotation.x, body.parts.armL.rotation.y, body.parts.armL.rotation.z],
      armRRot: [body.parts.armR.rotation.x, body.parts.armR.rotation.y, body.parts.armR.rotation.z],
      headRot: [body.parts.head.rotation.x, body.parts.head.rotation.y, body.parts.head.rotation.z],
    })

    const before = snapshot()
    body.update(1.75, true)
    expect(snapshot()).toEqual(before)

    body.update(1.75, false)
    const after = snapshot()
    expect(after).not.toEqual(before)

    body.dispose()
  })

  it('disposes every merged geometry on dispose()', () => {
    const body = buildWarden(314)
    const meshes = collectMeshes(body.group)
    const spies = meshes.map((m) => vi.spyOn(m.geometry, 'dispose'))

    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }

    // Idempotent second dispose does not double-dispose.
    body.dispose()
    for (const spy of spies) {
      expect(spy).toHaveBeenCalledTimes(1)
    }
  })
})
