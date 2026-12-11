import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { seeded } from '../plan/seeded'
import {
  addBundle,
  createCollector,
  hexRingOffsets,
  makeHexPrism,
  makeRimStoneMaterial,
  type HexJitterConfig,
} from './hexKit'
import hexKitText from './hexKit.ts?raw'

const JITTER: HexJitterConfig = { tiltJitterDeg: 4, lengthJitter: 0.1, toneJitter: 0.1, chamferRatio: 0.2 }

function buildBundleMesh(seed: number, count: number): THREE.Mesh {
  const disposables: THREE.BufferGeometry[] = []
  const rnd = seeded(seed)
  const col = createCollector(rnd, JITTER, disposables)
  addBundle(col, rnd, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 3, 0), count, [0.2, 0.3], 1)
  return col.merge(new THREE.MeshBasicMaterial(), 'test-bundle')
}

function positions(mesh: THREE.Mesh): Float32Array {
  return new Float32Array((mesh.geometry.getAttribute('position') as THREE.BufferAttribute).array)
}

describe('makeHexPrism', () => {
  it('builds 108 vertices with position, color and normal attributes', () => {
    const geom = makeHexPrism(0.5, 2, 0.2, 1)
    expect(geom.getAttribute('position').count).toBe(108)
    expect(geom.getAttribute('color').count).toBe(108)
    expect(geom.getAttribute('normal').count).toBe(108)
  })

  it('is exactly `length` tall and no wider than the diameter', () => {
    const radius = 0.5
    const length = 2.4
    const geom = makeHexPrism(radius, length, 0.2, 1)
    geom.computeBoundingBox()
    const box = geom.boundingBox as THREE.Box3
    expect(Math.abs(box.max.y - box.min.y - length)).toBeLessThan(1e-5)
    expect(box.max.x - box.min.x).toBeLessThanOrEqual(2 * radius)
    expect(box.max.x - box.min.x).toBeGreaterThan(radius)
  })
})

describe('hexRingOffsets', () => {
  it('returns the centre then six points at the step distance for count 7', () => {
    const pts = hexRingOffsets(7, 1)
    expect(pts).toHaveLength(7)
    expect(pts[0]).toEqual([0, 0])
    for (let i = 1; i < 7; i++) {
      expect(Math.abs(Math.hypot(pts[i][0], pts[i][1]) - 1)).toBeLessThan(1e-6)
    }
  })

  it('returns only the centre for count 1', () => {
    expect(hexRingOffsets(1, 1)).toEqual([[0, 0]])
  })
})

describe('createCollector and addBundle', () => {
  it.each([7, 19])('merges a bundle of %i prisms into one mesh with that prismCount', (count) => {
    const mesh = buildBundleMesh(4242, count)
    expect(mesh).toBeInstanceOf(THREE.Mesh)
    expect(mesh.userData.prismCount).toBe(count)
    expect(mesh.geometry.getAttribute('position').count).toBe(count * 108)
  })

  it('is deterministic for the same seed and differs for another seed', () => {
    const a = positions(buildBundleMesh(11, 7))
    const b = positions(buildBundleMesh(11, 7))
    const c = positions(buildBundleMesh(12, 7))
    expect(a).toEqual(b)
    expect(c).toHaveLength(a.length)
    expect(c).not.toEqual(a)
  })

  it('aligns the merged bounding box min.y to alignMinY', () => {
    const rnd = seeded(77)
    const col = createCollector(rnd, JITTER, [])
    col.add(0.3, 1.5, new THREE.Vector3(0, 4, 0), new THREE.Vector3(0, 1, 0))
    col.add(0.3, 1.0, new THREE.Vector3(0.8, 6, 0), new THREE.Vector3(0, 1, 0))
    const mesh = col.merge(new THREE.MeshBasicMaterial(), 'aligned', 2.5)
    mesh.geometry.computeBoundingBox()
    expect(Math.abs((mesh.geometry.boundingBox as THREE.Box3).min.y - 2.5)).toBeLessThan(1e-5)
  })
})

describe('makeRimStoneMaterial', () => {
  it('uses vertex colours and the supplied program cache key', () => {
    const material = makeRimStoneMaterial({
      bodyTone: 0.8,
      rimColor: [0.2, 0.4, 0.9],
      rimStrength: 0.6,
      rimPower: 3,
      cacheKey: 'test-key',
    })
    expect(material.vertexColors).toBe(true)
    expect(material.customProgramCacheKey()).toBe('test-key')
  })
})

describe('hexKit.ts source', () => {
  it('never uses Math.random', () => {
    expect(hexKitText).not.toMatch(/\bMath\.random\b/)
  })
})
