import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { cameraPose } from './cameraRig'
import { arrowStep, PickingOverlay, snapTarget, squareUnderRay } from './picking'
import { Tokens, tokenSpecs } from './tokens'

function makePlanGrid(n = 10, overrides?: Map<string, Partial<Sq>>): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, (_, idx) => {
    const x = idx % n
    const y = Math.floor(idx / n)
    const patch = overrides?.get(`${x},${y}`)
    return { kind: 'floor', h: 0, top: 0, arch: false, ...patch }
  })
  return {
    n,
    sq,
    doors: [],
    entry: [],
    entrySide: 'south',
    routes: {},
    unreachable: [],
    carved: 0,
    hanging: [],
  }
}

function makePiece(overrides: Partial<BoardPiece> & Pick<BoardPiece, 'key' | 'kind'>): BoardPiece {
  return {
    x: 2,
    y: 2,
    size: 1,
    art: null,
    label: overrides.key,
    fallback: 'AB',
    movable: true,
    ...overrides,
  }
}

describe('snapTarget', () => {
  it('rounds fractional coordinates and clamps big footprints at all grid edges', () => {
    const medium = { x: 2, y: 2, size: 1 }
    expect(snapTarget(medium, 3.4, 4.6, 10)).toEqual({ x: 3, y: 5 })
    expect(snapTarget(medium, -2.3, 12.8, 10)).toEqual({ x: 0, y: 9 })

    const large = { x: 0, y: 0, size: 2 }
    expect(snapTarget(large, 8.7, 9.2, 10)).toEqual({ x: 8, y: 8 })
    expect(snapTarget(large, -0.6, -1.2, 10)).toEqual({ x: 0, y: 0 })

    const huge = { x: 1, y: 1, size: 3 }
    expect(snapTarget(huge, 7.6, 7.4, 10)).toEqual({ x: 7, y: 7 })

    const rect = { x: 0, y: 0, size: 1, w: 3, h: 2 }
    expect(snapTarget(rect, 9.1, 8.9, 10)).toEqual({ x: 7, y: 8 })

    const tiny = { x: 0, y: 0, size: 0.5 }
    expect(snapTarget(tiny, 9.6, -0.4, 10)).toEqual({ x: 9, y: 0 })
  })
})

describe('squareUnderRay', () => {
  it('hits the right square on a flat plan from a tilted ray', () => {
    const plan = makePlanGrid(10)
    // Target square (2, 3) has world centre (-2.5, 0, -1.5)
    const origin: [number, number, number] = [1.5, 10, 4.5]
    const dir: [number, number, number] = [-2.5 - 1.5, 0 - 10, -1.5 - 4.5]
    expect(squareUnderRay(origin, dir, plan)).toEqual({ x: 2, y: 3 })

    // Vertical ray straight down onto square (7, 8) -> world centre (2.5, 0, 3.5)
    expect(squareUnderRay([2.5, 12, 3.5], [0, -1, 0], plan)).toEqual({ x: 7, y: 8 })
  })

  it('hits a raised block top instead of the floor behind it', () => {
    const plan = makePlanGrid(10, new Map([['4,4', { kind: 'block', h: 0, top: 2.5 }]]))
    // Block (4, 4) spans x in [-1, 0], z in [-1, 0], top at y = 2.5.
    // Ray from (-0.5, 8, 5.5) toward (-0.5, 2.5, -0.5) would hit y=0 at z=-3.23 (square 4,1) if unblocked.
    const origin: [number, number, number] = [-0.5, 8, 5.5]
    const dir: [number, number, number] = [0, 2.5 - 8, -0.5 - 5.5]
    expect(squareUnderRay(origin, dir, plan)).toEqual({ x: 4, y: 4 })
  })

  it('ignores void and drop squares above their floor and hits their floor when reached', () => {
    const plan = makePlanGrid(
      10,
      new Map([
        ['4,5', { kind: 'drop', h: -4, top: -4 }],
        ['4,4', { kind: 'floor', h: 0, top: 0 }],
      ]),
    )
    // Shallow ray passes over drop (4,5) above -4 and hits floor (4,4).
    expect(squareUnderRay([-0.5, 1.5, 1], [0, -1, -1], plan)).toEqual({ x: 4, y: 4 })
    // Steep ray descends into drop (4,5) and reaches its floor at -4.
    expect(squareUnderRay([-0.5, 6, 0.9], [0, -10, -0.5], plan)).toEqual({ x: 4, y: 5 })
  })

  it('clamps floor-plane fallback to the grid when ray misses all columns', () => {
    const plan = makePlanGrid(10)
    // Ray aimed outside the south-east corner at y = 0 -> clamped to (9, 9).
    expect(squareUnderRay([8, 6, 8], [0, -6, 0], plan)).toEqual({ x: 9, y: 9 })
    expect(squareUnderRay([-8, 6, -8], [0, -6, 0], plan)).toEqual({ x: 0, y: 0 })
  })

  it('returns null for rays pointing at the sky or horizontally', () => {
    const plan = makePlanGrid(10)
    expect(squareUnderRay([0, 10, 0], [0, 1, 0], plan)).toBeNull()
    expect(squareUnderRay([0, 5, 5], [0, 0.2, -1], plan)).toBeNull()
    expect(squareUnderRay([0, 5, 5], [0, 0, -1], plan)).toBeNull()
    expect(squareUnderRay([0, 5, 5], [0, 0, 0], plan)).toBeNull()
  })
})

describe('arrowStep', () => {
  it('maps arrow keys across all four turns, wraps turn 4 and negative turns, and returns null for other keys', () => {
    expect(arrowStep('ArrowUp', 0)).toEqual([0, -1])
    expect(arrowStep('ArrowDown', 0)).toEqual([0, 1])
    expect(arrowStep('ArrowLeft', 0)).toEqual([-1, 0])
    expect(arrowStep('ArrowRight', 0)).toEqual([1, 0])

    expect(arrowStep('ArrowUp', 1)).toEqual([1, 0])
    expect(arrowStep('ArrowDown', 1)).toEqual([-1, 0])
    expect(arrowStep('ArrowLeft', 1)).toEqual([0, -1])
    expect(arrowStep('ArrowRight', 1)).toEqual([0, 1])

    expect(arrowStep('ArrowUp', 2)).toEqual([0, 1])
    expect(arrowStep('ArrowDown', 2)).toEqual([0, -1])
    expect(arrowStep('ArrowLeft', 2)).toEqual([1, 0])
    expect(arrowStep('ArrowRight', 2)).toEqual([-1, 0])

    expect(arrowStep('ArrowUp', 3)).toEqual([-1, 0])
    expect(arrowStep('ArrowDown', 3)).toEqual([1, 0])
    expect(arrowStep('ArrowLeft', 3)).toEqual([0, 1])
    expect(arrowStep('ArrowRight', 3)).toEqual([0, -1])

    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      expect(arrowStep(key, 4)).toEqual(arrowStep(key, 0))
      expect(arrowStep(key, -1)).toEqual(arrowStep(key, 3))
      expect(arrowStep(key, -4)).toEqual(arrowStep(key, 0))
    }

    expect(arrowStep('Escape', 0)).toBeNull()
    expect(arrowStep('Enter', 1)).toBeNull()
    expect(arrowStep('KeyW', 2)).toBeNull()
  })

  it('always moves ArrowUp away from the camera on screen for every cameraPose turn and entrance side', () => {
    const sides: Side[] = ['south', 'west', 'north', 'east']
    for (const entrySide of sides) {
      for (const turn of [0, 1, 2, 3]) {
        const pose = cameraPose({
          mode: 'play',
          n: 10,
          aspect: 1,
          entrySide,
          isBoss: false,
          turn,
        })
        const vx = pose.target[0] - pose.pos[0]
        const vz = pose.target[2] - pose.pos[2]
        const len = Math.hypot(vx, vz)
        const awayX = Math.round(vx / len)
        const awayZ = Math.round(vz / len)
        // Screen right = (awayX, 0, awayZ) x (0, 1, 0) = (-awayZ, 0, awayX)
        const rightX = -awayZ
        const rightZ = awayX

        const up = arrowStep('ArrowUp', turn, entrySide)!
        const down = arrowStep('ArrowDown', turn, entrySide)!
        const left = arrowStep('ArrowLeft', turn, entrySide)!
        const right = arrowStep('ArrowRight', turn, entrySide)!

        expect(up).toEqual([awayX === 0 ? 0 : awayX, awayZ === 0 ? 0 : awayZ])
        expect(down).toEqual([awayX === 0 ? 0 : -awayX, awayZ === 0 ? 0 : -awayZ])
        expect(right).toEqual([rightX === 0 ? 0 : rightX, rightZ === 0 ? 0 : rightZ])
        expect(left).toEqual([rightX === 0 ? 0 : -rightX, rightZ === 0 ? 0 : -rightZ])
      }
    }
  })
})

describe('Tokens picking & lift helpers', () => {
  it('resolves token keys from descendant meshes and lifts/lowers dragged tokens', () => {
    const plan = makePlanGrid(10)
    const tokens = new Tokens()
    const specs = tokenSpecs([makePiece({ key: 'pc:1', kind: 'player', x: 3, y: 4 })], plan, { dm: false })
    tokens.setSpecs(specs, 0)

    const tokenGroup = tokens.group.children[0]
    const childMesh = tokenGroup.children.find((c) => c instanceof THREE.Mesh)!
    expect(tokens.keyOf(childMesh)).toBe('pc:1')
    expect(tokens.keyOf(tokenGroup)).toBe('pc:1')
    expect(tokens.keyOf(tokens.group)).toBeNull()
    expect(tokens.keyOf(new THREE.Mesh())).toBeNull()

    const restY = specs[0].centre[1]
    tokens.setLift('pc:1', map3dData.picking.liftHeight)
    expect(tokenGroup.position.y).toBeCloseTo(restY + map3dData.picking.liftHeight, 6)

    tokens.setLift(null, 0)
    expect(tokenGroup.position.y).toBeCloseTo(restY, 6)

    tokens.dispose()
  })

  it('draws selection ring and drag preview overlays and cleans them up cleanly', () => {
    const plan = makePlanGrid(10)
    const overlay = new PickingOverlay()

    overlay.setSelected({ centre: [0.5, 0, 0.5], baseRadius: 0.42 })
    expect(overlay.group.children[0].visible).toBe(true)

    overlay.setSelected(null)
    expect(overlay.group.children[0].visible).toBe(false)

    overlay.setDragPreview({ from: { x: 2, y: 2 }, to: { x: 5, y: 3 }, w: 1, h: 1 }, plan)
    const previewGroup = overlay.group.children[1] as THREE.Group
    expect(previewGroup.visible).toBe(true)
    expect(previewGroup.children.some((c) => c instanceof THREE.Line)).toBe(true)

    overlay.setDragPreview(null, plan)
    expect(previewGroup.visible).toBe(false)
    expect(previewGroup.children).toHaveLength(0)

    overlay.dispose()
  })
})
