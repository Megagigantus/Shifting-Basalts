import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { RoomLook } from '../../rules/map3dLook'
import { reviewLook } from '../review/room'
import { shotById } from '../review/shots'
import { DARKNESS, darknessRects, DarknessVolumes } from './darkness'
import darknessText from './darkness.ts?raw'

type DarknessLook = Pick<RoomLook, 'squares' | 'structure'>

describe('darknessRects', () => {
  it('converts two darkness objects and ignores terrain/other objects for n = 12 and n = 11', () => {
    const structure: RoomLook['structure'] = [
      { kind: 'terrain', id: 'shrine-to-thils', x: 5, y: 5, w: 1, h: 1 },
      { kind: 'terrain', id: DARKNESS.objectId, x: 1, y: 1, w: 1, h: 1 },
      { kind: 'object', id: 'boulder', x: 0, y: 0, w: 1, h: 1 },
      { kind: 'object', id: DARKNESS.objectId, x: 2, y: 3, w: 2, h: 2 },
      { kind: 'object', id: DARKNESS.objectId, x: 7, y: 8, w: 2, h: 2 },
    ]

    expect(darknessRects({ squares: 12, structure })).toEqual([
      { x0: -4, z0: -3, x1: -2, z1: -1 },
      { x0: 1, z0: 2, x1: 3, z1: 4 },
    ])

    // Odd room sizes centre on half squares (half = 5.5).
    expect(darknessRects({ squares: 11, structure })).toEqual([
      { x0: -3.5, z0: -2.5, x1: -1.5, z1: -0.5 },
      { x0: 1.5, z0: 2.5, x1: 3.5, z1: 4.5 },
    ])
  })

  it('sorts deterministically by z0 then x0 regardless of input order', () => {
    const items: RoomLook['structure'] = [
      { kind: 'object', id: DARKNESS.objectId, x: 8, y: 6, w: 2, h: 2 },
      { kind: 'object', id: DARKNESS.objectId, x: 2, y: 6, w: 2, h: 2 },
      { kind: 'object', id: DARKNESS.objectId, x: 5, y: 2, w: 2, h: 2 },
    ]
    const forward = darknessRects({ squares: 12, structure: items })
    const reversed = darknessRects({ squares: 12, structure: [...items].reverse() })
    const rotated = darknessRects({ squares: 12, structure: [items[1], items[2], items[0]] })

    const expected = [
      { x0: -1, z0: -4, x1: 1, z1: -2 },
      { x0: -4, z0: 0, x1: -2, z1: 2 },
      { x0: 2, z0: 0, x1: 4, z1: 2 },
    ]
    expect(forward).toEqual(expected)
    expect(reversed).toEqual(expected)
    expect(rotated).toEqual(expected)
  })

  it('caps output at maxPatches after deterministic sorting', () => {
    const total = DARKNESS.maxPatches + 3
    const structure: RoomLook['structure'] = []
    for (let i = total - 1; i >= 0; i--) {
      structure.push({
        kind: 'object',
        id: DARKNESS.objectId,
        x: i % 4,
        y: Math.floor(i / 4),
        w: 1,
        h: 1,
      })
    }

    const rects = darknessRects({ squares: 10, structure })
    expect(rects).toHaveLength(DARKNESS.maxPatches)
    expect(rects[0]).toEqual({ x0: -5, z0: -5, x1: -4, z1: -4 })
    const lastIdx = DARKNESS.maxPatches - 1
    expect(rects[lastIdx]).toEqual({
      x0: (lastIdx % 4) - 5,
      z0: Math.floor(lastIdx / 4) - 5,
      x1: (lastIdx % 4) - 4,
      z1: Math.floor(lastIdx / 4) - 4,
    })
  })

  it('returns [] when there are no darkness objects', () => {
    const empty: DarknessLook = { squares: 10, structure: [] }
    const noDarkness: DarknessLook = {
      squares: 10,
      structure: [
        { kind: 'terrain', id: 'fissure', x: 3, y: 3, w: 1, h: 1 },
        { kind: 'object', id: 'pillar', x: 6, y: 4, w: 1, h: 1 },
      ],
    }

    expect(darknessRects(empty)).toEqual([])
    expect(darknessRects(noDarkness)).toEqual([])
  })

  it('maps the R5 review shot darkness objects to the expected world rects', () => {
    const r5 = shotById('r5')
    expect(r5).toBeDefined()
    const look = reviewLook(r5!.room)
    expect(look.squares).toBe(14)
    expect(darknessRects(look)).toEqual([
      { x0: -4, z0: -3, x1: -2, z1: -1 },
      { x0: 2, z0: -1, x1: 4, z1: 1 },
    ])
  })

  it('never uses Math.random', () => {
    expect(darknessText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('DarknessVolumes', () => {
  it('builds flat unlit translucent box meshes skipped by the G-buffer', () => {
    const rects = [
      { x0: -4, z0: -3, x1: -2, z1: -1 },
      { x0: 2, z0: -1, x1: 4, z1: 1 },
    ]
    const volumes = new DarknessVolumes(rects)
    expect(volumes.group.children).toHaveLength(2)

    const mesh0 = volumes.group.children[0] as THREE.Mesh
    expect(mesh0).toBeInstanceOf(THREE.Mesh)
    expect(mesh0.userData.noGBuffer).toBe(true)
    expect(mesh0.renderOrder).toBeGreaterThan(0)
    expect(mesh0.position.x).toBeCloseTo(-3, 6)
    expect(mesh0.position.z).toBeCloseTo(-2, 6)
    expect(mesh0.scale.x).toBeCloseTo(2, 6)
    expect(mesh0.scale.z).toBeCloseTo(2, 6)
    expect(mesh0.scale.y).toBeGreaterThan(map3dData.darkness.height)

    const mat = mesh0.material as THREE.MeshBasicMaterial
    expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect(mat.transparent).toBe(true)
    expect(mat.opacity).toBe(map3dData.darkness.opacity)
    expect(mat.depthWrite).toBe(false)
    expect(mat.fog).toBe(false)

    volumes.dispose()
    expect(volumes.group.children).toHaveLength(0)
  })
})
