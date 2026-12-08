import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  addColumnRideAttributes,
  applyColumnRideShader,
  COLUMN_RIDE_UNIFORMS,
  ColumnRide,
} from './columnRide'
import { CELL_TEX_WIDTH } from './field'

describe('ColumnRide', () => {
  it('moves each tracked object by its own cell offset from its recorded base and resets back', () => {
    const ride = new ColumnRide()
    const a = new THREE.Object3D()
    a.position.set(1.2, 0.25, -0.4)
    const b = new THREE.Object3D()
    b.position.set(-2.0, 1.5, 0.8)

    ride.track('props', [
      { object: a, cellIdx: 3 },
      { object: b, cellIdx: 7 },
    ])

    const offsets = new Map<number, number>([
      [3, 0.6],
      [7, -0.35],
    ])
    ride.apply((i) => offsets.get(i) ?? 0)

    expect(a.position.x).toBeCloseTo(1.2)
    expect(a.position.y).toBeCloseTo(0.85)
    expect(a.position.z).toBeCloseTo(-0.4)
    expect(b.position.x).toBeCloseTo(-2.0)
    expect(b.position.y).toBeCloseTo(1.15)
    expect(b.position.z).toBeCloseTo(0.8)

    ride.reset()
    expect(a.position.y).toBeCloseTo(0.25)
    expect(b.position.y).toBeCloseTo(1.5)
  })

  it('replaces only the named source on track while preserving other sources', () => {
    const ride = new ColumnRide()
    const prop1 = new THREE.Object3D()
    const prop2 = new THREE.Object3D()
    const tile = new THREE.Object3D()
    tile.position.y = 0.1

    ride.track('props', [{ object: prop1, cellIdx: 1 }])
    ride.track('tiles', [{ object: tile, cellIdx: 2 }])
    ride.track('props', [{ object: prop2, cellIdx: 4 }])

    ride.apply((i) => i * 0.5)

    expect(prop1.position.y).toBe(0)
    expect(prop2.position.y).toBeCloseTo(2.0)
    expect(tile.position.y).toBeCloseTo(1.1)
  })

  it('ignores objects with cellIdx < 0', () => {
    const ride = new ColumnRide()
    const invalid = new THREE.Object3D()
    invalid.position.y = 0.75
    const valid = new THREE.Object3D()

    ride.track('props', [
      { object: invalid, cellIdx: -1 },
      { object: valid, cellIdx: 2 },
    ])

    const seen: number[] = []
    ride.apply((i) => {
      seen.push(i)
      return 1.25
    })

    expect(seen).toEqual([2])
    expect(invalid.position.y).toBe(0.75)
    expect(valid.position.y).toBeCloseTo(1.25)
  })

  it('leaves a child mesh local position unchanged while moving its wrapper group', () => {
    const ride = new ColumnRide()
    const root = new THREE.Group()
    const wrapper = new THREE.Group()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2))
    mesh.position.set(0.5, 0.4, -0.3)
    wrapper.add(mesh)
    root.add(wrapper)

    ride.track('props', [{ object: wrapper, cellIdx: 5 }])
    ride.apply(() => 0.9)

    root.updateMatrixWorld(true)
    const worldPos = new THREE.Vector3()
    mesh.getWorldPosition(worldPos)

    expect(mesh.position.y).toBeCloseTo(0.4)
    expect(wrapper.position.y).toBeCloseTo(0.9)
    expect(worldPos.y).toBeCloseTo(1.3)

    ride.reset()
    root.updateMatrixWorld(true)
    mesh.getWorldPosition(worldPos)
    expect(mesh.position.y).toBeCloseTo(0.4)
    expect(wrapper.position.y).toBe(0)
    expect(worldPos.y).toBeCloseTo(0.4)
  })

  it('clears one source or all sources without moving objects', () => {
    const ride = new ColumnRide()
    const prop = new THREE.Object3D()
    const tile = new THREE.Object3D()

    ride.track('props', [{ object: prop, cellIdx: 0 }])
    ride.track('tiles', [{ object: tile, cellIdx: 1 }])

    ride.apply(() => 0.5)
    ride.clear('props')
    expect(prop.position.y).toBeCloseTo(0.5)

    ride.apply(() => 1.0)
    expect(prop.position.y).toBeCloseTo(0.5)
    expect(tile.position.y).toBeCloseTo(1.0)

    ride.clear()
    expect(tile.position.y).toBeCloseTo(1.0)
    ride.reset()
    expect(tile.position.y).toBeCloseTo(1.0)
  })
})

describe('applyColumnRideShader', () => {
  it('injects ride attributes, shared uniforms, and vertex offset while chaining existing hooks', () => {
    expect(COLUMN_RIDE_UNIFORMS.uRideOn.value).toBe(0)
    expect(COLUMN_RIDE_UNIFORMS.uRideCells.value).toBeInstanceOf(THREE.DataTexture)

    const mat = new THREE.MeshBasicMaterial()
    let prevRan = false
    mat.customProgramCacheKey = () => 'custom-mat'
    mat.onBeforeCompile = (shader) => {
      prevRan = true
      shader.uniforms.uPrior = { value: 7 }
    }

    applyColumnRideShader(mat)
    expect(mat.customProgramCacheKey()).toBe('custom-mat|column-ride')

    const fakeShader: {
      vertexShader: string
      fragmentShader: string
      uniforms: Record<string, THREE.IUniform>
    } = {
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '',
      uniforms: {},
    }

    mat.onBeforeCompile(
      fakeShader as unknown as THREE.WebGLProgramParametersWithUniforms,
      {} as unknown as THREE.WebGLRenderer,
    )

    expect(prevRan).toBe(true)
    expect(fakeShader.uniforms.uPrior?.value).toBe(7)
    expect(fakeShader.uniforms.uRideCells).toBe(COLUMN_RIDE_UNIFORMS.uRideCells)
    expect(fakeShader.uniforms.uRideOn).toBe(COLUMN_RIDE_UNIFORMS.uRideOn)

    expect(fakeShader.vertexShader).toContain('attribute float aRideCell;')
    expect(fakeShader.vertexShader).toContain('attribute float aRideBase;')
    expect(fakeShader.vertexShader).toContain('uniform highp sampler2D uRideCells;')
    expect(fakeShader.vertexShader).toContain('uniform float uRideOn;')

    const beginIdx = fakeShader.vertexShader.indexOf('#include <begin_vertex>')
    const offsetLine = `texelFetch(uRideCells, ivec2(ci % ${CELL_TEX_WIDTH}, ci / ${CELL_TEX_WIDTH}), 0).x - aRideBase;`
    const offsetIdx = fakeShader.vertexShader.indexOf(offsetLine)
    expect(beginIdx).toBeGreaterThanOrEqual(0)
    expect(offsetIdx).toBeGreaterThan(beginIdx)
    expect(fakeShader.vertexShader).toContain('uRideOn > 0.5 && aRideCell > 0.5')
    expect(fakeShader.vertexShader).toContain('int ci = int(aRideCell - 0.5);')
    expect(fakeShader.vertexShader).toContain('transformed.y +=')

    mat.dispose()
  })
})

describe('addColumnRideAttributes', () => {
  it('sets aRideCell and aRideBase attributes with one scalar value per vertex', () => {
    const geom = new THREE.BufferGeometry()
    geom.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3))

    addColumnRideAttributes(geom, new Float32Array([1, 4, 9]), new Float32Array([0.5, 1.25, -0.5]))

    const cellAttr = geom.getAttribute('aRideCell')
    const baseAttr = geom.getAttribute('aRideBase')
    expect(cellAttr).toBeDefined()
    expect(baseAttr).toBeDefined()
    expect(cellAttr.itemSize).toBe(1)
    expect(baseAttr.itemSize).toBe(1)
    expect(cellAttr.count).toBe(3)
    expect(baseAttr.count).toBe(3)
    expect(Array.from(cellAttr.array)).toEqual([1, 4, 9])
    expect(Array.from(baseAttr.array)).toEqual([0.5, 1.25, -0.5])

    geom.dispose()
  })
})
