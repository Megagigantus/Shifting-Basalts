import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import enemiesData from '../../data/enemies.json'
import map3dData from '../../data/map-3d.json'
import type { MapPiece } from '../../rules/battleMap'
import type { BoardPiece } from '../../screens/BattleBoard'
import { roomPieces } from '../../screens/mapPieces'
import type { Plan, Sq } from '../plan/layout'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { parseHonorClass, TOKEN_FAMILY_EFFECTS, TOKEN_KINDS, tokenSpecs, Tokens } from './tokens'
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

describe('roomPieces family and creature', () => {
  it('sets creature and family on enemy pieces only', () => {
    const pieces: MapPiece[] = [
      { key: 'exit:1', kind: 'exit', id: '1', x: 0, y: 0, size: 1 },
      { key: 'terrain:0', kind: 'terrain', id: 'low-columns', x: 1, y: 1, size: 1 },
      { key: 'trick:0', kind: 'trick', id: 'snap-pillar', x: 2, y: 2, size: 1 },
      { key: 'object:0', kind: 'object', id: 'darkness', x: 3, y: 3, size: 1 },
      { key: 'boss:0', kind: 'boss', id: 'bosses:tessellated-warden', x: 4, y: 4, size: 2, name: 'Warden' },
      { key: 'enemy:0:0', kind: 'enemy', id: 'wrong-turn-stalker', x: 5, y: 5, size: 2 },
      { key: 'enemy:1:0', kind: 'enemy', id: 'hexling', x: 6, y: 6, size: 1 },
    ]

    const board = roomPieces(pieces, { trueExit: 1, groupCounts: [1, 1], movable: true })
    const byKey = new Map(board.map((b) => [b.key, b]))

    expect(byKey.get('enemy:0:0')?.creature).toBe('wrong-turn-stalker')
    expect(byKey.get('enemy:0:0')?.family).toBe('mazework')
    expect(byKey.get('enemy:1:0')?.creature).toBe('hexling')
    expect(byKey.get('enemy:1:0')?.family).toBe('wardstones')

    for (const nonEnemyKey of ['exit:1', 'terrain:0', 'trick:0', 'object:0', 'boss:0']) {
      const p = byKey.get(nonEnemyKey)!
      expect(p.creature).toBeUndefined()
      expect(p.family).toBeUndefined()
    }
  })
})

describe('tokenSpecs family effects', () => {
  it('passes family through for enemies, clears it for other kinds, and sets outlineOnly for wrong-turn-stalker', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      makePiece({ key: 'boss:0', kind: 'boss', creature: 'wrong-turn-stalker', family: 'mazework' }),
      makePiece({ key: 'enemy:normal', kind: 'enemy', creature: 'corner-bull', family: 'mazework' }),
      makePiece({ key: 'enemy:stalker', kind: 'enemy', creature: 'wrong-turn-stalker', family: 'mazework' }),
      makePiece({ key: 'pc:1', kind: 'player', family: 'gate-born' }),
      makePiece({ key: 'sm:1', kind: 'summon', family: 'the-lost' }),
    ]

    const specs = tokenSpecs(pieces, plan, { dm: false })
    const byKey = new Map(specs.map((s) => [s.key, s]))

    expect(byKey.get('enemy:stalker')?.family).toBe('mazework')
    expect(byKey.get('enemy:stalker')?.outlineOnly).toBe(true)
    expect(byKey.get('enemy:normal')?.family).toBe('mazework')
    expect(byKey.get('enemy:normal')?.outlineOnly).toBe(false)
    expect(byKey.get('boss:0')?.family).toBeNull()
    expect(byKey.get('boss:0')?.outlineOnly).toBe(false)
    expect(byKey.get('pc:1')?.family).toBeNull()
    expect(byKey.get('sm:1')?.family).toBeNull()
  })

  it('has a data entry with a known effect for every family in enemies.json', () => {
    const families = cfg.families as Record<string, { effect: string }>
    for (const fam of enemiesData.families) {
      const entry = families[fam.id]
      expect(entry, `missing tokens.families entry for "${fam.id}"`).toBeDefined()
      expect(TOKEN_FAMILY_EFFECTS).toContain(entry.effect)
    }
  })
})

describe('Tokens family effects', () => {
  it('adds base glow rings for enemy families only and adds a pulsing rune ring for echo', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'boss:0', kind: 'boss' }),
        makePiece({ key: 'enemy:echo', kind: 'enemy', creature: 'echo-scout', family: 'absorbed-echoes' }),
        makePiece({ key: 'enemy:ward', kind: 'enemy', creature: 'hexling', family: 'wardstones' }),
        makePiece({ key: 'pc:0', kind: 'player' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    const ringsIn = (idx: number) =>
      tokens.group.children[idx].children.filter(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.RingGeometry,
      )

    // Sorted keys: boss:0 (0), enemy:echo (1), enemy:ward (2), pc:0 (3)
    expect(ringsIn(0)).toHaveLength(0)
    expect(ringsIn(1)).toHaveLength(2) // family glow ring + gold rune ring
    expect(ringsIn(2)).toHaveLength(1) // family glow ring only
    expect(ringsIn(3)).toHaveLength(0)

    tokens.dispose()
  })

  it('caps gateLight and petals point lights at maxGateLights and promotes on removal', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const countLights = () => {
      let total = 0
      tokens.group.traverse((o) => {
        if (o instanceof THREE.PointLight) total++
      })
      return total
    }

    const pieces = [
      makePiece({ key: 'enemy:a', kind: 'enemy', creature: 'blinkstalker', family: 'gate-born' }),
      makePiece({ key: 'enemy:b', kind: 'enemy', creature: 'wilting-dryad', family: 'inverted-paradise' }),
      makePiece({ key: 'enemy:c', kind: 'enemy', creature: 'blinkstalker', family: 'gate-born' }),
      makePiece({ key: 'enemy:d', kind: 'enemy', creature: 'wilting-dryad', family: 'inverted-paradise' }),
      makePiece({ key: 'enemy:e', kind: 'enemy', creature: 'blinkstalker', family: 'gate-born' }),
      makePiece({ key: 'enemy:f', kind: 'enemy', creature: 'wilting-dryad', family: 'inverted-paradise' }),
    ]

    tokens.setSpecs(tokenSpecs(pieces, plan, { dm: false }), 0)
    expect(countLights()).toBe(cfg.maxGateLights)

    // Remove the first token; light cap stays met and enemy:e gets promoted.
    tokens.setSpecs(tokenSpecs(pieces.slice(1), plan, { dm: false }), 1)
    expect(countLights()).toBe(Math.min(cfg.maxGateLights, pieces.length - 1))

    const promotedGroup = tokens.group.children[3]
    expect(promotedGroup.children.some((c) => c instanceof THREE.PointLight)).toBe(true)

    const lastGroup = tokens.group.children[tokens.group.children.length - 1]
    const lastHasLight = lastGroup.children.some((c) => c instanceof THREE.PointLight)
    expect(lastHasLight).toBe(pieces.length - 1 <= cfg.maxGateLights)

    tokens.dispose()
  })

  it('animates fade, echo, shimmer, and petals deterministically and stops under reduced motion', () => {
    const plan = makeFlatPlan(10)

    // Non-animating families return false when no hop is active.
    const staticTokens = new Tokens()
    staticTokens.setSpecs(
      tokenSpecs(
        [
          makePiece({ key: 'enemy:ward', kind: 'enemy', creature: 'hexling', family: 'wardstones' }),
          makePiece({ key: 'enemy:gate', kind: 'enemy', creature: 'blinkstalker', family: 'gate-born' }),
        ],
        plan,
        { dm: false },
      ),
      0,
    )
    expect(staticTokens.update(1.5)).toBe(false)
    staticTokens.dispose()

    // Animating families return true and build deterministic petal layouts.
    const specsA = tokenSpecs(
      [
        makePiece({ key: 'enemy:fade', kind: 'enemy', creature: 'the-overlooked', family: 'the-lost' }),
        makePiece({ key: 'enemy:echo', kind: 'enemy', creature: 'echo-scout', family: 'absorbed-echoes' }),
        makePiece({ key: 'enemy:shim', kind: 'enemy', creature: 'wrong-turn-stalker', family: 'mazework' }),
        makePiece({ key: 'enemy:petal', kind: 'enemy', creature: 'wilting-dryad', family: 'inverted-paradise' }),
      ],
      plan,
      { dm: false },
    )
    const t1 = new Tokens()
    const t2 = new Tokens()
    t1.setSpecs(specsA, 0)
    t2.setSpecs(specsA, 0)
    expect(t1.update(1.25)).toBe(true)
    expect(t2.update(1.25)).toBe(true)

    // Sorted order: enemy:echo (0), enemy:fade (1), enemy:petal (2), enemy:shim (3).
    const petalPositions = (t: Tokens) =>
      t.group.children[2].children
        .filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.scale.x < 0.2)
        .map((m) => [m.position.x, m.position.y, m.position.z])

    expect(petalPositions(t1)).toEqual(petalPositions(t2))
    expect(petalPositions(t1)).toHaveLength(cfg.families['inverted-paradise'].count)

    // Reduced motion holds a still pose and returns false for effects.
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      expect(t1.update(2.5)).toBe(false)
      const fadeGroup = t1.group.children[1]
      const fadeCard = fadeGroup.children.find(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
      )!
      const fadeCfg = cfg.families['the-lost']
      expect((fadeCard.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(0.5 * (1 + fadeCfg.minOpacity), 6)
    } finally {
      vi.unstubAllGlobals()
      t1.dispose()
      t2.dispose()
    }
  })
})
