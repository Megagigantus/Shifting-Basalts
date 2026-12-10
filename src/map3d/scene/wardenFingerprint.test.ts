// Guards the P7b hex-part kit extraction: the Warden built from the shared kit must match the pre-kit Warden exactly.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { buildWarden } from './warden'

function fingerprint(root: THREE.Object3D): string {
  const parts: string[] = []
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const geo = obj.geometry as THREE.BufferGeometry
    const names = Object.keys(geo.attributes).sort()
    let h = 2166136261
    for (const name of names) {
      const arr = (geo.getAttribute(name) as THREE.BufferAttribute).array
      for (let i = 0; i < arr.length; i++) {
        h ^= Math.round(Number(arr[i]) * 1e4)
        h = Math.imul(h, 16777619) >>> 0
      }
    }
    parts.push(`${obj.name}:${names.join(',')}:${geo.getAttribute('position').count}:${h.toString(16)}`)
  })
  return parts.join('|')
}

describe('Warden fingerprint', () => {
  it('matches the pre-kit Warden geometry for fixed seeds', () => {
    expect(fingerprint(buildWarden(12345).group)).toMatchSnapshot()
    expect(fingerprint(buildWarden(98765).group)).toMatchSnapshot()
  })
})
