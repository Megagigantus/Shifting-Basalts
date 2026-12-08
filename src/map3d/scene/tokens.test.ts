import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { parseHonorClass, TOKEN_KINDS, tokenSpecs, Tokens } from './tokens'
import tokensText from './tokens.ts?raw'

const cfg = map3dData.tokens

function makeFlatPlan(n = 10, heights?: Map<string, number>): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, (_, idx) => {
    const x = idx % n
    const y = Math.floor(idx / n)
    const h = heights?.get(`${x},${y}`) ?? 0
    return { kind: 'floor', h, top: h, arch: false }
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

describe('tokenSpecs', () => {
  it('stands on the top of a block or wall square, not inside it', () => {
    const plan = makeFlatPlan(10)
    Object.assign(plan.sq[2 * 10 + 2], { kind: 'block', h: 0, top: 1.5 })
    const [spec] = tokenSpecs([makePiece({ key: 'pc:1', kind: 'player', x: 2, y: 2 })], plan, { dm: false })
    expect(spec.centre[1]).toBe(1.5)
  })

  it('keeps only creature kinds (player, summon, enemy, boss) and skips exit, terrain, trick, object', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      makePiece({ key: 'exit:1', kind: 'exit' }),
      makePiece({ key: 'terrain:fissure', kind: 'terrain' }),
      makePiece({ key: 'trick:pit', kind: 'trick' }),
      makePiece({ key: 'object:brazier', kind: 'object' }),
      makePiece({ key: 'player:1', kind: 'player' }),
      makePiece({ key: 'summon:1', kind: 'summon' }),
      makePiece({ key: 'enemy:0:0', kind: 'enemy' }),
      makePiece({ key: 'boss:0', kind: 'boss', size: 2 }),
    ]

    const specs = tokenSpecs(pieces, plan, { dm: false })
    expect(specs.map((s) => s.kind)).toEqual(['boss', 'enemy', 'player', 'summon'])
    for (const spec of specs) {
      expect(TOKEN_KINDS).toContain(spec.kind)
    }
  })

  it('computes world centre and seat height on a flat plan and max height over a 2x2 footprint', () => {
    const heights = new Map<string, number>([
      ['3,4', 0.5],
      ['4,4', 2.0],
      ['3,5', 1.25],
      ['4,5', 0.75],
    ])
    const plan = makeFlatPlan(10, heights)
    const half = plan.n / 2

    const flatPiece = makePiece({ key: 'pc:flat', kind: 'player', x: 1, y: 2, size: 1 })
    const raisedLarge = makePiece({ key: 'boss:big', kind: 'boss', x: 3, y: 4, size: 2 })

    const specs = tokenSpecs([flatPiece, raisedLarge], plan, { dm: false })
    const flatSpec = specs.find((s) => s.key === 'pc:flat')!
    const largeSpec = specs.find((s) => s.key === 'boss:big')!

    expect(flatSpec.centre).toEqual([1 + 0.5 - half, 0, 2 + 0.5 - half])
    expect(flatSpec.square).toEqual({ x: 1, y: 2 })
    expect(flatSpec.footprint).toEqual({ w: 1, h: 1 })

    expect(largeSpec.centre).toEqual([3 + 1 - half, 2.0, 4 + 1 - half])
    expect(largeSpec.square).toEqual({ x: 3, y: 4 })
    expect(largeSpec.footprint).toEqual({ w: 2, h: 2 })
  })

  it('uses plan.stairRise at the centre on stair squares and ignores it off stairs', () => {
    const look = reviewLook({
      seed: 12,
      floor: 1,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
    })
    const plan = makePlan(look)
    const stairIdx = plan.sq.findIndex((s) => s.stair)
    expect(stairIdx).toBeGreaterThanOrEqual(0)
    const sx = stairIdx % plan.n
    const sy = Math.floor(stairIdx / plan.n)
    const half = plan.n / 2
    const wx = sx + 0.5 - half
    const wz = sy + 0.5 - half
    const expectedStairY = plan.stairRise!(wx, wz)!

    const onStair = makePiece({ key: 'pc:stair', kind: 'player', x: sx, y: sy, size: 1 })
    const specs = tokenSpecs([onStair], plan, { dm: false })
    expect(specs[0].centre[1]).toBeCloseTo(expectedStairY, 6)
  })

  it('scales baseRadius for size 0.5, 1, 2, 3, and 4', () => {
    const plan = makeFlatPlan(14)
    const sizes = [0.5, 1, 2, 3, 4]
    const pieces = sizes.map((size) => makePiece({ key: `enemy:${size}`, kind: 'enemy', x: 2, y: 2, size }))

    const specs = tokenSpecs(pieces, plan, { dm: false })
    expect(specs.find((s) => s.key === 'enemy:0.5')!.baseRadius).toBeCloseTo(cfg.baseRadius * 0.5, 6)
    expect(specs.find((s) => s.key === 'enemy:1')!.baseRadius).toBeCloseTo(cfg.baseRadius * 1, 6)
    expect(specs.find((s) => s.key === 'enemy:2')!.baseRadius).toBeCloseTo(cfg.baseRadius * 2, 6)
    expect(specs.find((s) => s.key === 'enemy:3')!.baseRadius).toBeCloseTo(cfg.baseRadius * 3, 6)
    expect(specs.find((s) => s.key === 'enemy:4')!.baseRadius).toBeCloseTo(cfg.baseRadius * 4, 6)
  })

  it('parses honorClass strings accurately', () => {
    expect(parseHonorClass('honor-ring honor-gold-3 honor-green')).toEqual({
      gold: 3,
      green: true,
      blue: false,
    })
    expect(parseHonorClass('')).toEqual({
      gold: 0,
      green: false,
      blue: false,
    })
    expect(parseHonorClass('honor-ring honor-gold-5 honor-green honor-blue')).toEqual({
      gold: 5,
      green: true,
      blue: true,
    })
  })

  it('drops hidden pieces and strips hpPct when dm is false, and keeps them when dm is true', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      makePiece({ key: 'enemy:visible', kind: 'enemy', hidden: false, hpPct: 0.65, state: 'bloodied' }),
      makePiece({ key: 'enemy:secret-key', kind: 'enemy', hidden: true, hpPct: 1.0 }),
      makePiece({ key: 'pc:hero', kind: 'player', mine: true, honorClass: 'honor-ring honor-gold-3 honor-green' }),
    ]

    const playerSpecs = tokenSpecs(pieces, plan, { dm: false })
    const serialized = JSON.stringify(playerSpecs)
    expect(playerSpecs).toHaveLength(2)
    expect(serialized).not.toContain('enemy:secret-key')
    expect(serialized).not.toContain('hpPct')
    for (const s of playerSpecs) {
      expect(s.hidden).toBe(false)
      expect('hpPct' in s).toBe(false)
    }

    const dmSpecs = tokenSpecs(pieces, plan, { dm: true })
    expect(dmSpecs).toHaveLength(3)
    const secret = dmSpecs.find((s) => s.key === 'enemy:secret-key')!
    const visible = dmSpecs.find((s) => s.key === 'enemy:visible')!
    expect(secret.hidden).toBe(true)
    expect(secret.hpPct).toBe(1.0)
    expect(visible.hidden).toBe(false)
    expect(visible.hpPct).toBe(0.65)
  })

  it('returns specs sorted deterministically by key', () => {
    const plan = makeFlatPlan(10)
    const pieces = [
      makePiece({ key: 'sm:b', kind: 'summon' }),
      makePiece({ key: 'pc:a', kind: 'player' }),
      makePiece({ key: 'enemy:0:1', kind: 'enemy' }),
      makePiece({ key: 'boss:0', kind: 'boss' }),
    ]

    const specs = tokenSpecs(pieces, plan, { dm: false })
    expect(specs.map((s) => s.key)).toEqual(['boss:0', 'enemy:0:1', 'pc:a', 'sm:b'])
  })

  it('never uses Math.random in tokens.ts', () => {
    expect(tokensText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('Tokens', () => {
  it('adds, updates without rebuilding unchanged tokens, and removes by key', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()

    const initial = tokenSpecs(
      [
        makePiece({ key: 'pc:1', kind: 'player', x: 1, y: 1, art: '/fake/a.webp' }),
        makePiece({ key: 'enemy:1', kind: 'enemy', x: 3, y: 3, art: '/fake/a.webp' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(initial, 0)
    expect(tokens.group.children).toHaveLength(2)

    const pcGroup = tokens.group.children[1]
    const pcCard = pcGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const enemyCard = tokens.group.children[0].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    // Shared texture for identical art URL.
    expect((pcCard.material as THREE.MeshBasicMaterial).map).toBe(
      (enemyCard.material as THREE.MeshBasicMaterial).map,
    )

    // Move pc:1 and remove enemy:1: pc:1 keeps its existing group & card without rebuild.
    const moved = tokenSpecs(
      [makePiece({ key: 'pc:1', kind: 'player', x: 2, y: 1, art: '/fake/a.webp' })],
      plan,
      { dm: false },
    )
    tokens.setSpecs(moved, 1)
    expect(tokens.group.children).toHaveLength(1)
    expect(tokens.group.children[0]).toBe(pcGroup)
    const pcCardAfter = pcGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    expect(pcCardAfter).toBe(pcCard)

    tokens.dispose()
    tokens.dispose()
    expect(tokens.group.children).toHaveLength(0)
  })

  it('hops smoothly between squares over hopMs and lands cleanly', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const start = tokenSpecs([makePiece({ key: 'pc:1', kind: 'player', x: 2, y: 2 })], plan, { dm: false })
    tokens.setSpecs(start, 0)

    const startPos = tokens.group.children[0].position.clone()
    const end = tokenSpecs([makePiece({ key: 'pc:1', kind: 'player', x: 4, y: 2 })], plan, { dm: false })
    tokens.setSpecs(end, 10)

    const midTime = 10 + (cfg.hopMs / 1000) * 0.5
    expect(tokens.update(midTime)).toBe(true)
    const midPos = tokens.group.children[0].position
    expect(midPos.x).toBeCloseTo((startPos.x + end[0].centre[0]) * 0.5, 4)
    expect(midPos.y).toBeCloseTo(startPos.y + cfg.hopHeight, 4)

    const endTime = 10 + cfg.hopMs / 1000 + 0.01
    expect(tokens.update(endTime)).toBe(false)
    expect(tokens.group.children[0].position.x).toBeCloseTo(end[0].centre[0], 6)
    expect(tokens.group.children[0].position.y).toBeCloseTo(end[0].centre[1], 6)
    expect(tokens.group.children[0].position.z).toBeCloseTo(end[0].centre[2], 6)

    tokens.dispose()
  })

  it('renders rings for mine and honors, markers for bloodied/down, and preserves downTilt in faceCamera', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({
          key: 'pc:honored',
          kind: 'player',
          x: 1,
          y: 1,
          mine: true,
          honorClass: 'honor-ring honor-gold-3 honor-green honor-blue',
          state: 'bloodied',
        }),
        makePiece({
          key: 'enemy:down',
          kind: 'enemy',
          x: 4,
          y: 4,
          state: 'down',
        }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    const downEntryGroup = tokens.group.children[0]
    const pcEntryGroup = tokens.group.children[1]

    // pc:honored has base + 4 rings (mine + gold + green + blue) + card + bloodied marker
    const pcRings = pcEntryGroup.children.filter(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.RingGeometry,
    )
    expect(pcRings).toHaveLength(4)

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
    camera.position.set(8, 13, 9)
    camera.lookAt(0, 0, 0)
    tokens.faceCamera(camera)
    tokens.group.updateMatrixWorld(true)

    const downCard = downEntryGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const worldUp = new THREE.Vector3(0, 1, 0).transformDirection(downCard.matrixWorld)
    const tiltDeg = THREE.MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, worldUp.y))))
    expect(tiltDeg).toBeCloseTo(cfg.downTilt, 4)

    tokens.dispose()
  })
})
