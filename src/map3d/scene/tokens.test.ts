import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { artIds, artUrl } from '../../art'
import enemiesData from '../../data/enemies.json'
import map3dData from '../../data/map-3d.json'
import type { MapPiece } from '../../rules/battleMap'
import type { BoardPiece } from '../../screens/BattleBoard'
import { roomPieces } from '../../screens/mapPieces'
import type { Plan, Sq } from '../plan/layout'
import { makePlan } from '../plan/layout'
import { reviewArena, reviewLook } from '../review/room'
import {
  TEMPLATE_FILL_RENDER_ORDER,
  TEMPLATE_STROKE_RENDER_ORDER,
} from './templates'
import {
  drawBloodiedBadge,
  drawDownBadge,
  drawOutlinePortrait,
  drawPortraitDisc,
  GHOST_RENDER_ORDER,
  outlinePathToCanvas,
  parseHonorClass,
  type RgbColor,
  TOKEN_FAMILY_EFFECTS,
  TOKEN_KINDS,
  TOKEN_RENDER_ORDER,
  tokenSpecs,
  Tokens,
} from './tokens'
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
        makePiece({ key: 'pc:2', kind: 'player', x: 2, y: 2, art: '/fake/a.webp' }),
        makePiece({ key: 'enemy:1', kind: 'enemy', x: 3, y: 3, art: '/fake/a.webp' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(initial, 0)
    expect(tokens.group.children).toHaveLength(3)

    // Sorted keys: enemy:1 (0), pc:1 (1), pc:2 (2).
    const enemyCard = tokens.group.children[0].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const pcGroup = tokens.group.children[1]
    const pcCard = pcGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const pc2Card = tokens.group.children[2].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    // Shared texture when art URL and rim color match; distinct when rim color differs.
    expect((pcCard.material as THREE.MeshBasicMaterial).map).toBe(
      (pc2Card.material as THREE.MeshBasicMaterial).map,
    )
    expect((pcCard.material as THREE.MeshBasicMaterial).map).not.toBe(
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
    expect(byKey.get('enemy:stalker')?.outlinePath).toEqual(cfg.outlineOnly['wrong-turn-stalker'].path)
    expect(byKey.get('enemy:normal')?.family).toBe('mazework')
    expect(byKey.get('enemy:normal')?.outlineOnly).toBe(false)
    expect(byKey.get('enemy:normal')?.outlinePath).toBeNull()
    expect(byKey.get('boss:0')?.family).toBeNull()
    expect(byKey.get('boss:0')?.outlineOnly).toBe(false)
    expect(byKey.get('boss:0')?.outlinePath).toBeNull()
    expect(byKey.get('pc:1')?.family).toBeNull()
    expect(byKey.get('pc:1')?.outlinePath).toBeNull()
    expect(byKey.get('sm:1')?.family).toBeNull()
    expect(byKey.get('sm:1')?.outlinePath).toBeNull()
  })

  it('has valid outlineOnly creature paths and outline tunables in map-3d.json', () => {
    expect(Array.isArray(cfg.outlineOnly)).toBe(false)
    expect(typeof cfg.outlineOnly).toBe('object')
    const creatureIds = new Set(enemiesData.creatures.map((c) => c.id))
    const entries = Object.entries(cfg.outlineOnly as unknown as Record<string, { path: [number, number][] }>)
    expect(entries.length).toBeGreaterThanOrEqual(1)
    for (const [id, entry] of entries) {
      expect(creatureIds.has(id)).toBe(true)
      expect(Array.isArray(entry.path)).toBe(true)
      expect(entry.path.length).toBeGreaterThanOrEqual(3)
      for (const pt of entry.path) {
        expect(pt).toHaveLength(2)
        expect(pt[0]).toBeGreaterThanOrEqual(0)
        expect(pt[0]).toBeLessThanOrEqual(1)
        expect(pt[1]).toBeGreaterThanOrEqual(0)
        expect(pt[1]).toBeLessThanOrEqual(1)
      }
    }
    expect(cfg.outlineOnly['wrong-turn-stalker'].path).toHaveLength(26)
    expect(cfg.outlineFillOpacity).toBeGreaterThan(0)
    expect(cfg.outlineFillOpacity).toBeLessThanOrEqual(1)
    expect(cfg.outlineGlowPx).toBeGreaterThanOrEqual(0)
    expect(cfg.outlineWidth).toBeGreaterThan(0)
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

describe('Tokens floor glow', () => {
  const glowCfg = map3dData.tokens.floorGlow
  const toLinear = (rgb: number[]) => new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
  const glowOf = (tokens: Tokens, idx: number) =>
    tokens.group.children[idx].children.find((c): c is THREE.Mesh => c.name === 'token-floor-glow')

  it('gives creature and boss tokens a soft additive floor glow in their family colour, and players none', () => {
    expect(glowCfg.kinds).toEqual(['enemy', 'boss'])
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setQualityLevel('medium')
    tokens.setSpecs(
      tokenSpecs(
        [
          makePiece({ key: 'boss:0', kind: 'boss' }),
          makePiece({ key: 'enemy:ward', kind: 'enemy', creature: 'hexling', family: 'wardstones' }),
          makePiece({ key: 'enemy:plain', kind: 'enemy' }),
          makePiece({ key: 'pc:0', kind: 'player' }),
        ],
        plan,
        { dm: false },
      ),
      0,
    )
    // Sorted keys: boss:0, enemy:plain, enemy:ward, pc:0.
    const ward = glowOf(tokens, 2)!
    expect(ward).toBeDefined()
    const mat = ward.material as THREE.MeshBasicMaterial
    expect(mat.blending).toBe(THREE.AdditiveBlending)
    expect(mat.transparent).toBe(true)
    expect(mat.depthWrite).toBe(false)
    expect(mat.opacity).toBeCloseTo(glowCfg.opacity, 6)
    const family = toLinear(map3dData.tokens.families.wardstones.color)
    expect(mat.color.r).toBeCloseTo(family.r, 6)
    expect(mat.color.g).toBeCloseTo(family.g, 6)
    expect(mat.color.b).toBeCloseTo(family.b, 6)
    // A small pool lying flat on the floor round the base, nothing can pick it.
    ward.geometry.computeBoundingBox()
    expect(ward.geometry.boundingBox!.max.x).toBeCloseTo(Math.min(cfg.baseRadius * glowCfg.radius, glowCfg.maxRadius), 4)
    expect(ward.geometry.boundingBox!.max.x).toBeLessThanOrEqual(glowCfg.maxRadius)
    expect(ward.position.y).toBeLessThan(0.05)
    expect(ward.castShadow).toBe(false)
    expect(ward.raycast).not.toBe(THREE.Mesh.prototype.raycast)
    // A creature with no family takes its kind colour; the boss has one too; a player has none.
    const plainMat = glowOf(tokens, 1)!.material as THREE.MeshBasicMaterial
    const enemyRim = toLinear(cfg.kindRim.enemy)
    expect(plainMat.color.r).toBeCloseTo(enemyRim.r, 6)
    expect(glowOf(tokens, 0)).toBeDefined()
    expect(glowOf(tokens, 3)).toBeUndefined()
    tokens.dispose()
  })

  it('is off at Low quality and comes back above it', () => {
    expect(glowCfg.lowOff).toBe(true)
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(tokenSpecs([makePiece({ key: 'enemy:0', kind: 'enemy' })], plan, { dm: false }), 0)
    expect(glowOf(tokens, 0)).toBeUndefined()
    tokens.setQualityLevel('high')
    expect(glowOf(tokens, 0)).toBeDefined()
    tokens.setQualityLevel('low')
    expect(glowOf(tokens, 0)).toBeUndefined()
    tokens.dispose()
  })

  it('puts the Husk glow under its card foot, not the footprint centre, and frees what it made', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    tokens.setSpecs(tokenSpecs([boss], plan, { dm: false }), 0)
    const group = tokens.group.children[0]
    const card = group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '',
    )!
    const glow = glowOf(tokens, 0)!
    expect(glow.position.x).toBeCloseTo(card.position.x, 6)
    expect(glow.position.z).toBeCloseTo(card.position.z, 6)
    // Capped, so a four-square boss does not light the whole room.
    glow.geometry.computeBoundingBox()
    expect(glow.geometry.boundingBox!.max.x).toBeLessThanOrEqual(glowCfg.maxRadius + 1e-6)
    const mat = glow.material as THREE.Material
    let freed = 0
    mat.addEventListener('dispose', () => freed++)
    tokens.dispose()
    expect(freed).toBe(1)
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

  it('draws hidden tokens as see-through ghosts with dashed rings, no shadows, and post-solid renderOrder', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'enemy:ghost', kind: 'enemy', x: 3, y: 3, hidden: true, creature: 'hexling', family: 'wardstones' }),
        makePiece({ key: 'enemy:solid', kind: 'enemy', x: 1, y: 1, hidden: false, creature: 'hexling', family: 'wardstones' }),
      ],
      plan,
      { dm: true },
    )
    tokens.setSpecs(specs, 0)

    const ghostGroup = tokens.group.children[0]
    const solidGroup = tokens.group.children[1]

    const ghostBase = ghostGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )!
    const ghostCard = ghostGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const ghostRing = ghostGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'ghost-ring',
    )!

    const expectedTint = new THREE.Color().setRGB(cfg.ghostTint[0], cfg.ghostTint[1], cfg.ghostTint[2], THREE.SRGBColorSpace)
    const expectedRingColor = new THREE.Color().setRGB(
      cfg.ghostRingColor[0],
      cfg.ghostRingColor[1],
      cfg.ghostRingColor[2],
      THREE.SRGBColorSpace,
    )

    expect(ghostBase.castShadow).toBe(false)
    expect((ghostBase.material as THREE.MeshStandardMaterial).transparent).toBe(true)
    expect((ghostBase.material as THREE.MeshStandardMaterial).opacity).toBeCloseTo(cfg.ghostOpacity, 6)
    expect((ghostBase.material as THREE.MeshStandardMaterial).depthWrite).toBe(false)

    expect((ghostCard.material as THREE.MeshBasicMaterial).transparent).toBe(true)
    expect((ghostCard.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(cfg.ghostOpacity, 6)
    expect((ghostCard.material as THREE.MeshBasicMaterial).depthWrite).toBe(false)
    expect((ghostCard.material as THREE.MeshBasicMaterial).color.r).toBeCloseTo(expectedTint.r, 5)
    expect((ghostCard.material as THREE.MeshBasicMaterial).color.g).toBeCloseTo(expectedTint.g, 5)
    expect((ghostCard.material as THREE.MeshBasicMaterial).color.b).toBeCloseTo(expectedTint.b, 5)

    expect(ghostRing).toBeDefined()
    expect((ghostRing.material as THREE.MeshBasicMaterial).color.r).toBeCloseTo(expectedRingColor.r, 5)
    expect((ghostRing.material as THREE.MeshBasicMaterial).color.g).toBeCloseTo(expectedRingColor.g, 5)
    expect((ghostRing.material as THREE.MeshBasicMaterial).color.b).toBeCloseTo(expectedRingColor.b, 5)

    const solidBase = solidGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )!
    expect(solidBase.castShadow).toBe(true)
    expect((solidBase.material as THREE.MeshStandardMaterial).depthWrite).toBe(true)
    expect(solidBase.renderOrder).toBe(TOKEN_RENDER_ORDER)
    expect(solidGroup.children.some((c) => c.name === 'ghost-ring')).toBe(false)

    ghostGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        expect(o.castShadow).toBe(false)
        expect((o.material as THREE.Material).depthWrite).toBe(false)
        expect(o.renderOrder).toBeGreaterThan(solidBase.renderOrder)
      }
    })

    tokens.dispose()
  })

  it('draws HP rings only for dm: true + hpPct + not Down, thresholds at 0.5, and rebuilds only on hpPct/state change', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const srgb = (c: number[]) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
    const high = srgb(cfg.hpHigh)
    const low = srgb(cfg.hpLow)
    const trackCol = srgb(cfg.hpTrack)

    const dmSpecs = tokenSpecs(
      [
        makePiece({ key: 'boss:above', kind: 'boss', x: 1, y: 1, hpPct: 0.51 }),
        makePiece({ key: 'enemy:down', kind: 'enemy', x: 2, y: 2, hpPct: 0, state: 'down' }),
        makePiece({ key: 'enemy:half', kind: 'enemy', x: 3, y: 3, hpPct: 0.5 }),
        makePiece({ key: 'enemy:high', kind: 'enemy', x: 4, y: 4, hpPct: 0.75 }),
        makePiece({ key: 'enemy:none', kind: 'enemy', x: 5, y: 5 }),
      ],
      plan,
      { dm: true },
    )
    tokens.setSpecs(dmSpecs, 0)

    const findHp = (key: string) => {
      const idx = dmSpecs.findIndex((s) => s.key === key)
      const g = tokens.group.children[idx]
      return {
        group: g,
        card: g.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry)!,
        track: g.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'hp-track'),
        arc: g.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'hp-arc'),
      }
    }

    const boss = findHp('boss:above')
    expect(boss.track).toBeDefined()
    expect(boss.arc).toBeDefined()
    expect((boss.track!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(trackCol.getHex())
    expect((boss.arc!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(high.getHex())

    const half = findHp('enemy:half')
    expect(half.track).toBeDefined()
    expect(half.arc).toBeDefined()
    expect((half.arc!.material as THREE.MeshBasicMaterial).color.getHex()).toBe(low.getHex())

    const highEnemy = findHp('enemy:high')
    const arcGeomParams = (highEnemy.arc!.geometry as THREE.RingGeometry).parameters
    expect(arcGeomParams.innerRadius).toBeCloseTo(cfg.baseRadius + cfg.hpRingGap, 5)
    expect(arcGeomParams.outerRadius).toBeCloseTo(cfg.baseRadius + cfg.hpRingGap + cfg.hpRingWidth, 5)
    expect(arcGeomParams.thetaLength).toBeCloseTo(0.75 * Math.PI * 2, 5)
    expect(arcGeomParams.thetaStart).toBeCloseTo(Math.PI * 0.5 - 0.75 * Math.PI * 2, 5)

    const down = findHp('enemy:down')
    expect(down.track).toBeUndefined()
    expect(down.arc).toBeUndefined()

    const none = findHp('enemy:none')
    expect(none.track).toBeUndefined()
    expect(none.arc).toBeUndefined()

    // Moving without changing hpPct or state keeps both the card and HP ring intact.
    const movedSpecs = tokenSpecs(
      [makePiece({ key: 'enemy:high', kind: 'enemy', x: 6, y: 4, hpPct: 0.75 })],
      plan,
      { dm: true },
    )
    tokens.setSpecs(movedSpecs, 1)
    const afterMoveGroup = tokens.group.children[0]
    expect(afterMoveGroup.children.find((c) => c.name === 'hp-arc')).toBe(highEnemy.arc)
    expect(
      afterMoveGroup.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry),
    ).toBe(highEnemy.card)

    // Changing hpPct rebuilds the HP ring with the new threshold color while keeping the card.
    const hurtSpecs = tokenSpecs(
      [makePiece({ key: 'enemy:high', kind: 'enemy', x: 6, y: 4, hpPct: 0.4 })],
      plan,
      { dm: true },
    )
    tokens.setSpecs(hurtSpecs, 2)
    const newArc = afterMoveGroup.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'hp-arc')!
    expect(newArc).not.toBe(highEnemy.arc)
    expect((newArc.material as THREE.MeshBasicMaterial).color.getHex()).toBe(low.getHex())
    expect(
      afterMoveGroup.children.find((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry),
    ).toBe(highEnemy.card)

    // Changing state to down removes the HP ring.
    const downSpecs = tokenSpecs(
      [makePiece({ key: 'enemy:high', kind: 'enemy', x: 6, y: 4, hpPct: 0, state: 'down' })],
      plan,
      { dm: true },
    )
    tokens.setSpecs(downSpecs, 3)
    expect(afterMoveGroup.children.find((c) => c.name === 'hp-track')).toBeUndefined()
    expect(afterMoveGroup.children.find((c) => c.name === 'hp-arc')).toBeUndefined()

    tokens.dispose()
  })

  it('produces no HP ring and no ghost for dm: false specs', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'enemy:visible', kind: 'enemy', x: 1, y: 1, hidden: false, hpPct: 0.6 }),
        makePiece({ key: 'enemy:secret', kind: 'enemy', x: 2, y: 2, hidden: true, hpPct: 0.8 }),
      ],
      plan,
      { dm: false },
    )
    expect(specs).toHaveLength(1)
    tokens.setSpecs(specs, 0)

    const group = tokens.group.children[0]
    expect(group.children.some((c) => c.name === 'hp-track' || c.name === 'hp-arc' || c.name === 'ghost-ring')).toBe(false)
    const base = group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )!
    expect(base.castShadow).toBe(true)
    expect(base.renderOrder).toBe(TOKEN_RENDER_ORDER)

    tokens.dispose()
  })

  it('draws visible and ghost tokens after template fill and stroke render orders', () => {
    expect(TOKEN_RENDER_ORDER).toBeGreaterThan(TEMPLATE_FILL_RENDER_ORDER)
    expect(TOKEN_RENDER_ORDER).toBeGreaterThan(TEMPLATE_STROKE_RENDER_ORDER)
    expect(GHOST_RENDER_ORDER).toBeGreaterThan(TEMPLATE_FILL_RENDER_ORDER)
    expect(GHOST_RENDER_ORDER).toBeGreaterThan(TEMPLATE_STROKE_RENDER_ORDER)
    expect(GHOST_RENDER_ORDER).toBeGreaterThan(TOKEN_RENDER_ORDER)

    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'enemy:ghost', kind: 'enemy', x: 1, y: 1, hidden: true, hpPct: 0.5, state: 'bloodied' }),
        makePiece({ key: 'enemy:solid', kind: 'enemy', x: 2, y: 2, hidden: false, hpPct: 0.8, state: 'bloodied' }),
      ],
      plan,
      { dm: true },
    )
    tokens.setSpecs(specs, 0)

    const ghostGroup = tokens.group.children[0]
    const solidGroup = tokens.group.children[1]
    ghostGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        expect(o.renderOrder).toBeGreaterThan(TEMPLATE_STROKE_RENDER_ORDER)
        expect(o.renderOrder).toBeGreaterThan(TEMPLATE_FILL_RENDER_ORDER)
      }
    })
    solidGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        expect(o.renderOrder).toBeGreaterThan(TEMPLATE_STROKE_RENDER_ORDER)
        expect(o.renderOrder).toBeGreaterThan(TEMPLATE_FILL_RENDER_ORDER)
      }
    })

    tokens.dispose()
  })

  it('outlinePathToCanvas maps points inside the canvas and drops the bottom closing segment', () => {
    const size = 256
    const half = size * 0.5
    const rimPx = Math.max(2, half * cfg.rimWidth)
    const radius = half - rimPx * 0.5 - 1
    const path = cfg.outlineOnly['wrong-turn-stalker'].path as [number, number][]

    const pts = outlinePathToCanvas(path, size, radius)
    expect(pts).toHaveLength(path.length)
    for (const [x, y] of pts) {
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(size)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(size)
    }
    // Open polyline: starts at bottom-left and ends at bottom-right without closing along y = 1.
    expect(pts[0][0]).toBeLessThan(pts[pts.length - 1][0])
    const bottomY = half + radius
    for (let i = 0; i < pts.length - 1; i++) {
      const bothBottom = pts[i][1] >= bottomY - 1e-4 && pts[i + 1][1] >= bottomY - 1e-4
      expect(bothBottom).toBe(false)
    }

    // Also drops an explicit duplicate closing point along y = 1.
    const closedSquare: [number, number][] = [
      [0.2, 1],
      [0.2, 0.2],
      [0.8, 0.2],
      [0.8, 1],
      [0.2, 1],
    ]
    const openSquare = outlinePathToCanvas(closedSquare, size, radius)
    expect(openSquare).toHaveLength(4)
    expect(openSquare[0][0]).toBeLessThan(openSquare[3][0])
  })

  it('drawOutlinePortrait draws opaque family-colored pixels on the path and leaves corners and exterior transparent', () => {
    const probe = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null
    if (!probe) return

    const size = 256
    const half = size * 0.5
    const rimPx = Math.max(2, half * cfg.rimWidth)
    const radius = half - rimPx * 0.5 - 1
    const path = cfg.outlineOnly['wrong-turn-stalker'].path as [number, number][]
    const famColor = cfg.families.mazework.color as RgbColor

    const src = document.createElement('canvas')
    src.width = size
    src.height = size
    const sctx = src.getContext('2d')!
    sctx.fillStyle = '#20262e'
    sctx.fillRect(0, 0, size, size)

    const out = document.createElement('canvas')
    out.width = size
    out.height = size
    drawOutlinePortrait(out, src, path, famColor, false)

    const data = out.getContext('2d')!.getImageData(0, 0, size, size).data
    const pixelAt = (x: number, y: number) => {
      const p = (Math.round(y) * size + Math.round(x)) * 4
      return [data[p], data[p + 1], data[p + 2], data[p + 3]] as const
    }

    // Corners and points clearly outside the figure are transparent.
    expect(pixelAt(0, 0)[3]).toBe(0)
    expect(pixelAt(size - 1, 0)[3]).toBe(0)
    expect(pixelAt(0, size - 1)[3]).toBe(0)
    expect(pixelAt(size - 1, size - 1)[3]).toBe(0)
    expect(pixelAt(20, 40)[3]).toBe(0)

    // Points on the traced path are opaque and family-colored (cyan: g, b > r).
    const pts = outlinePathToCanvas(path, size, radius)
    const [headX, headY] = pts[12]
    const [r, g, b, a] = pixelAt(headX, headY)
    expect(a).toBe(255)
    expect(g).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(r)

    // Without portrait art, only the stroked path is drawn (no interior fill, no bottom closing stroke).
    drawOutlinePortrait(out, null, path, famColor, false)
    const noArtData = out.getContext('2d')!.getImageData(0, 0, size, size).data
    const noArtAlphaAt = (x: number, y: number) => noArtData[(Math.round(y) * size + Math.round(x)) * 4 + 3]
    expect(noArtAlphaAt(half, half + radius * 0.5)).toBe(0)
    expect(noArtAlphaAt(half, half + radius)).toBe(0)
    expect(noArtAlphaAt(headX, headY)).toBe(255)
  })

  it('drawOutlinePortrait uses outlineFillOpacity, glow, and inner highlight, and skips fill when art is null', () => {
    const famColor = cfg.families.mazework.color as RgbColor
    const famCss = `rgb(${Math.round(famColor[0] * 255)}, ${Math.round(famColor[1] * 255)}, ${Math.round(famColor[2] * 255)})`
    const path = cfg.outlineOnly['wrong-turn-stalker'].path as [number, number][]

    const runMock = (img: HTMLImageElement | null) => {
      const strokes: { style: string; width: number; shadowBlur: number; shadowColor: string }[] = []
      const stack: { shadowBlur: number; shadowColor: string; globalAlpha: number; globalCompositeOperation: string }[] = []
      let closeCount = 0
      let clipCount = 0
      const drawAlphas: number[] = []
      const noop = () => {}
      const ctx = {
        fillStyle: '',
        strokeStyle: '',
        shadowColor: '',
        shadowBlur: 0,
        lineWidth: 1,
        lineCap: 'butt',
        lineJoin: 'miter',
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        clearRect: noop,
        save: () => {
          stack.push({
            shadowBlur: ctx.shadowBlur,
            shadowColor: ctx.shadowColor,
            globalAlpha: ctx.globalAlpha,
            globalCompositeOperation: ctx.globalCompositeOperation,
          })
        },
        restore: () => {
          const prev = stack.pop()
          if (prev) Object.assign(ctx, prev)
        },
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        closePath: () => {
          closeCount++
        },
        clip: () => {
          clipCount++
        },
        drawImage: () => {
          drawAlphas.push(ctx.globalAlpha)
        },
        fillRect: noop,
        stroke: () => {
          strokes.push({
            style: String(ctx.strokeStyle),
            width: ctx.lineWidth,
            shadowBlur: ctx.shadowBlur,
            shadowColor: String(ctx.shadowColor),
          })
        },
      }
      const canvas = { width: 256, height: 256, getContext: () => ctx } as unknown as HTMLCanvasElement
      drawOutlinePortrait(canvas, img, path, famColor, false)
      return { strokes, closeCount, clipCount, drawAlphas }
    }

    const withImg = runMock({ naturalWidth: 512, naturalHeight: 512, width: 512, height: 512 } as HTMLImageElement)
    expect(withImg.clipCount).toBe(1)
    expect(withImg.closeCount).toBe(1) // closed only for clip, not for strokes
    expect(withImg.drawAlphas).toEqual([cfg.outlineFillOpacity])
    expect(withImg.strokes).toHaveLength(2)
    expect(withImg.strokes[0]).toEqual({
      style: famCss,
      width: cfg.outlineWidth,
      shadowBlur: cfg.outlineGlowPx,
      shadowColor: famCss,
    })
    expect(withImg.strokes[1].width).toBeCloseTo(cfg.outlineWidth / 3, 6)
    expect(withImg.strokes[1].shadowBlur).toBe(0)
    expect(withImg.strokes[1].style).not.toBe(famCss)

    const noImg = runMock(null)
    expect(noImg.clipCount).toBe(0)
    expect(noImg.closeCount).toBe(0)
    expect(noImg.drawAlphas).toHaveLength(0)
    expect(noImg.strokes).toHaveLength(2)
  })

  it('keeps outline token card material transparent with low alphaTest while preserving shimmer and badges', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({
          key: 'enemy:stalker',
          kind: 'enemy',
          x: 3,
          y: 3,
          size: 2,
          creature: 'wrong-turn-stalker',
          family: 'mazework',
          state: 'bloodied',
        }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    const group = tokens.group.children[0]
    const card = group.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const mat = card.material as THREE.MeshBasicMaterial
    expect(mat.transparent).toBe(true)
    expect(mat.alphaTest).toBeLessThanOrEqual(0.05)
    expect(mat.depthWrite).toBe(false)
    expect(group.children.some((c) => c.name === 'bloodied-badge')).toBe(true)
    expect(tokens.update(0.5)).toBe(true)

    tokens.dispose()
  })

  it('renders Bloodied and Down badges with depthTest false, right colors, and removes octahedron markers', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'enemy:bloodied', kind: 'enemy', x: 1, y: 1, state: 'bloodied', creature: 'hexling', family: 'wardstones' }),
        makePiece({ key: 'enemy:down', kind: 'enemy', x: 2, y: 2, state: 'down', creature: 'hexling', family: 'wardstones' }),
        makePiece({ key: 'enemy:healthy', kind: 'enemy', x: 3, y: 3, creature: 'hexling', family: 'wardstones' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    let octaCount = 0
    tokens.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.OctahedronGeometry) octaCount++
    })
    expect(octaCount).toBe(0)

    // Sorted keys: enemy:bloodied (0), enemy:down (1), enemy:healthy (2).
    const bloodiedGroup = tokens.group.children[0]
    const downGroup = tokens.group.children[1]
    const healthyGroup = tokens.group.children[2]

    const bloodiedBadge = bloodiedGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'bloodied-badge',
    )!
    const downBadge = downGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'down-badge',
    )!
    expect(bloodiedBadge).toBeDefined()
    expect(downBadge).toBeDefined()
    expect(healthyGroup.children.some((c) => c.name === 'bloodied-badge' || c.name === 'down-badge')).toBe(false)

    const bloodiedMat = bloodiedBadge.material as THREE.MeshBasicMaterial
    const downMat = downBadge.material as THREE.MeshBasicMaterial
    expect(bloodiedMat.depthTest).toBe(false)
    expect(bloodiedMat.depthWrite).toBe(false)
    expect(bloodiedBadge.renderOrder).toBeGreaterThanOrEqual(50)
    expect(downMat.depthTest).toBe(false)
    expect(downMat.depthWrite).toBe(false)
    expect(downBadge.renderOrder).toBeGreaterThanOrEqual(50)

    // Faint red tint remains on Bloodied card; Down card uses downColor.
    const bloodiedCard = bloodiedGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const expectedBloodiedTint = new THREE.Color(1, 1, 1).lerp(
      new THREE.Color().setRGB(cfg.bloodiedColor[0], cfg.bloodiedColor[1], cfg.bloodiedColor[2], THREE.SRGBColorSpace),
      0.35,
    )
    expect((bloodiedCard.material as THREE.MeshBasicMaterial).color.getHex()).toBe(expectedBloodiedTint.getHex())

    const downCard = downGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const expectedDownTint = new THREE.Color().setRGB(
      cfg.downColor[0],
      cfg.downColor[1],
      cfg.downColor[2],
      THREE.SRGBColorSpace,
    )
    expect((downCard.material as THREE.MeshBasicMaterial).color.getHex()).toBe(expectedDownTint.getHex())

    // Verify canvas badge colors directly (works headless without native canvas).
    const toCss = (c: readonly number[]) =>
      `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`
    const makeMockCanvas = () => {
      const fills: string[] = []
      const strokes: string[] = []
      const noop = () => {}
      const ctx = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        lineJoin: 'miter',
        lineCap: 'butt',
        clearRect: noop,
        save: noop,
        restore: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        bezierCurveTo: noop,
        arc: noop,
        fill: () => {
          fills.push(String(ctx.fillStyle))
        },
        stroke: () => {
          strokes.push(String(ctx.strokeStyle))
        },
      }
      const canvas = {
        width: 128,
        height: 128,
        getContext: () => ctx,
      } as unknown as HTMLCanvasElement
      return { canvas, fills, strokes }
    }

    const bloodMock = makeMockCanvas()
    drawBloodiedBadge(bloodMock.canvas)
    expect(bloodMock.fills).toContain(toCss(cfg.bloodiedColor))
    expect(bloodMock.strokes).toContain('#ffffff')

    const downMock = makeMockCanvas()
    drawDownBadge(downMock.canvas)
    expect(downMock.strokes).toContain(toCss(cfg.downColor))
    expect(downMock.fills.length).toBeGreaterThanOrEqual(1)

    tokens.dispose()
  })

  it('uses dark matte basalt bases (roughness >= 0.85, darker than stone) with family bands and halos', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'boss:large', kind: 'boss', x: 1, y: 1, size: 2 }),
        makePiece({ key: 'enemy:large', kind: 'enemy', x: 4, y: 4, size: 2, creature: 'wrong-turn-stalker', family: 'mazework' }),
        makePiece({ key: 'enemy:hidden-large', kind: 'enemy', x: 6, y: 6, size: 2, hidden: true, creature: 'hexling', family: 'wardstones' }),
        makePiece({ key: 'pc:med', kind: 'player', x: 0, y: 0, size: 1 }),
      ],
      plan,
      { dm: true },
    )
    tokens.setSpecs(specs, 0)

    const stoneColor = new THREE.Color().setRGB(
      map3dData.propMaterials.stone[0],
      map3dData.propMaterials.stone[1],
      map3dData.propMaterials.stone[2],
      THREE.SRGBColorSpace,
    )

    // Sorted keys: boss:large (0), enemy:hidden-large (1), enemy:large (2), pc:med (3).
    for (const idx of [0, 2, 3]) {
      const g = tokens.group.children[idx]
      const base = g.children.find(
        (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
      )!
      const mat = base.material as THREE.MeshStandardMaterial
      expect(mat.roughness).toBeGreaterThanOrEqual(0.85)
      expect(mat.transparent).toBe(false)
      expect(mat.color.r).toBeLessThan(stoneColor.r)
      expect(mat.color.g).toBeLessThan(stoneColor.g)
      expect(mat.color.b).toBeLessThan(stoneColor.b)
    }

    // Large hidden enemy stays a DM ghost.
    const hiddenBase = tokens.group.children[1].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )!
    expect((hiddenBase.material as THREE.MeshStandardMaterial).transparent).toBe(true)
    expect((hiddenBase.material as THREE.MeshStandardMaterial).opacity).toBeCloseTo(cfg.ghostOpacity, 6)

    // Enemy has side family-band and additive family-halo behind card; player/boss do not.
    const enemyGroup = tokens.group.children[2]
    const enemyBand = enemyGroup.children.find((c) => c.name === 'family-band') as THREE.Mesh | undefined
    const enemyCard = enemyGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    const enemyHalo = enemyCard.children.find((c) => c.name === 'family-halo') as THREE.Mesh | undefined
    expect(enemyBand).toBeDefined()
    expect(enemyHalo).toBeDefined()
    expect((enemyHalo!.material as THREE.MeshBasicMaterial).blending).toBe(THREE.AdditiveBlending)
    expect((enemyHalo!.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(cfg.haloOpacity, 6)

    const bossGroup = tokens.group.children[0]
    expect(bossGroup.children.some((c) => c.name === 'family-band')).toBe(false)
    const pcCard = tokens.group.children[3].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry,
    )!
    expect(pcCard.children.some((c) => c.name === 'family-halo')).toBe(false)

    tokens.dispose()
  })

  it('keeps ghost and dm-only behavior intact for Bloodied and Down badges', () => {
    const plan = makeFlatPlan(10)
    const pieces: BoardPiece[] = [
      makePiece({ key: 'enemy:ghost-bloodied', kind: 'enemy', x: 2, y: 2, hidden: true, state: 'bloodied', hpPct: 0.4 }),
      makePiece({ key: 'enemy:solid', kind: 'enemy', x: 4, y: 4, hidden: false }),
    ]

    const playerTokens = new Tokens()
    playerTokens.setSpecs(tokenSpecs(pieces, plan, { dm: false }), 0)
    expect(playerTokens.group.children).toHaveLength(1)
    expect(playerTokens.group.children[0].children.some((c) => c.name === 'bloodied-badge' || c.name === 'hp-arc')).toBe(false)
    playerTokens.dispose()

    const dmTokens = new Tokens()
    dmTokens.setSpecs(tokenSpecs(pieces, plan, { dm: true }), 0)
    expect(dmTokens.group.children).toHaveLength(2)
    const ghostGroup = dmTokens.group.children[0]
    const solidBase = dmTokens.group.children[1].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry,
    )!
    const ghostBadge = ghostGroup.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'bloodied-badge',
    )!
    expect(ghostBadge).toBeDefined()
    expect((ghostBadge.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(cfg.ghostOpacity, 6)
    expect((ghostBadge.material as THREE.MeshBasicMaterial).depthTest).toBe(false)
    ghostGroup.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        expect(o.castShadow).toBe(false)
        expect((o.material as THREE.Material).depthWrite).toBe(false)
        expect(o.renderOrder).toBeGreaterThan(solidBase.renderOrder)
      }
    })
    dmTokens.dispose()
  })

  it('scales Bloodied and Down badges in faceCamera to stay at least markerMinPx when the camera is far', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setViewportHeight(600)
    const specs = tokenSpecs(
      [
        makePiece({ key: 'enemy:bloodied', kind: 'enemy', x: 5, y: 5, state: 'bloodied' }),
        makePiece({ key: 'enemy:down', kind: 'enemy', x: 5, y: 5, state: 'down' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    const bloodiedBadge = tokens.group.children[0].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'bloodied-badge',
    )!
    const downBadge = tokens.group.children[1].children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.name === 'down-badge',
    )!

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
    camera.position.set(0, 2, 3)
    camera.lookAt(0, 0, 0)
    tokens.faceCamera(camera)
    const closeBloodiedScale = bloodiedBadge.scale.x
    const closeDownScale = downBadge.scale.x

    camera.position.set(0, 30, 40)
    camera.lookAt(0, 0, 0)
    tokens.faceCamera(camera)
    const farBloodiedScale = bloodiedBadge.scale.x
    const farDownScale = downBadge.scale.x

    expect(farBloodiedScale).toBeGreaterThan(closeBloodiedScale)
    expect(farDownScale).toBeGreaterThan(closeDownScale)

    const badgeWorld = tokens.group.children[0].position.clone().add(bloodiedBadge.position)
    const dist = camera.position.distanceTo(badgeWorld)
    const expectedMin = (cfg.markerMinPx / 600) * 2 * dist * Math.tan(THREE.MathUtils.degToRad(38) * 0.5)
    expect(farBloodiedScale).toBeCloseTo(expectedMin, 5)

    // Smaller viewport height (e.g. phone) enlarges world badge size to preserve markerMinPx.
    tokens.setViewportHeight(300)
    tokens.faceCamera(camera)
    expect(bloodiedBadge.scale.x).toBeCloseTo(farBloodiedScale * 2, 5)

    tokens.dispose()
  })

  it('applies portrait brightness and contrast per-pixel when canvas filter is unsupported', () => {
    const pixels = new Uint8ClampedArray([100, 100, 100, 255, 0, 0, 0, 0])
    const putData: Uint8ClampedArray[] = []
    const strokes: string[] = []
    const noop = () => {}
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      clearRect: noop,
      save: noop,
      restore: noop,
      beginPath: noop,
      arc: noop,
      clip: noop,
      drawImage: noop,
      stroke: () => {
        strokes.push(String(ctx.strokeStyle))
      },
      getImageData: () => ({ data: pixels }),
      putImageData: (imgData: { data: Uint8ClampedArray }) => {
        putData.push(imgData.data)
      },
    }
    const canvas = {
      width: 64,
      height: 64,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement
    const img = { naturalWidth: 64, naturalHeight: 64, width: 64, height: 64 } as HTMLImageElement

    drawPortraitDisc(canvas, img, 'rgb(200, 100, 50)', false)

    expect(putData).toHaveLength(1)
    const expectedChannel = Math.min(
      255,
      Math.max(0, Math.round((100 * cfg.portraitBrightness - 127.5) * cfg.portraitContrast + 127.5)),
    )
    expect(pixels[0]).toBe(expectedChannel)
    expect(pixels[1]).toBe(expectedChannel)
    expect(pixels[2]).toBe(expectedChannel)
    // Transparent pixel stays untouched.
    expect(pixels[4]).toBe(0)
    // Dark inner separator line + thick rim color drawn.
    expect(strokes).toContain('#0a0c10')
    expect(strokes).toContain('rgb(200, 100, 50)')
  })

  it('applies and clears setGroundOffsets without breaking resting height or lift', () => {
    const plan = makeFlatPlan(10, new Map([['2,2', 1.25]]))
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [
        makePiece({ key: 'pc:1', kind: 'player', x: 2, y: 2 }),
        makePiece({ key: 'pc:2', kind: 'player', x: 4, y: 4 }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    // Sorted keys: pc:1 (0), pc:2 (1).
    const g1 = tokens.group.children[0]
    const g2 = tokens.group.children[1]
    expect(g1.position.y).toBeCloseTo(1.25, 6)
    expect(g2.position.y).toBeCloseTo(0, 6)

    // Without lift: offset raises only the targeted token, and does not double-add on repeat calls.
    tokens.setGroundOffsets(new Map([['pc:1', 0.75]]))
    expect(g1.position.y).toBeCloseTo(2.0, 6)
    expect(g2.position.y).toBeCloseTo(0, 6)
    tokens.setGroundOffsets(new Map([['pc:1', 0.75]]))
    expect(g1.position.y).toBeCloseTo(2.0, 6)

    // Clearing offsets returns to resting y.
    tokens.setGroundOffsets(new Map())
    expect(g1.position.y).toBeCloseTo(1.25, 6)

    // With lift set: offset composes cleanly on top of lift, and clearing offset preserves lift.
    tokens.setLift('pc:1', 0.4)
    expect(g1.position.y).toBeCloseTo(1.65, 6)

    tokens.setGroundOffsets(new Map([['pc:1', -0.5]]))
    expect(g1.position.y).toBeCloseTo(1.15, 6)

    tokens.setGroundOffsets(new Map())
    expect(g1.position.y).toBeCloseTo(1.65, 6)

    tokens.setLift(null, 0)
    expect(g1.position.y).toBeCloseTo(1.25, 6)

    tokens.dispose()
  })
})

describe('Tokens built creature bodies (Warden)', () => {
  const wardenArt = artUrl('bosses', 'tessellated-warden')
  const otherBossId = artIds('bosses').find((id) => id !== 'tessellated-warden') ?? 'other-boss'
  const otherBossArt = artUrl('bosses', otherBossId) ?? '/fake/other-boss.webp'

  it('builds a 3D body (no card) for the Warden at high and medium quality and falls back to a card on low', () => {
    expect(wardenArt).toBeTruthy()
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    const specs = tokenSpecs(
      [makePiece({ key: 'boss:warden', kind: 'boss', x: 4, y: 4, size: 2, art: wardenArt })],
      plan,
      { dm: false },
    )

    const hasCard = (g: THREE.Object3D) =>
      g.children.some((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '')
    const hasBody = (g: THREE.Object3D) => g.children.some((c) => c.name === 'warden')

    // High quality (default): 3D body, no portrait card or stem.
    tokens.setQualityLevel('high')
    tokens.setSpecs(specs, 0)
    const group = tokens.group.children[0]
    expect(hasBody(group)).toBe(true)
    expect(hasCard(group)).toBe(false)
    expect(group.children.some((c) => c.name === 'card-stem')).toBe(false)

    // Medium quality: still 3D body.
    tokens.setQualityLevel('medium')
    expect(hasBody(group)).toBe(true)
    expect(hasCard(group)).toBe(false)

    // Low quality: swaps to portrait card.
    tokens.setQualityLevel('low')
    expect(hasBody(group)).toBe(false)
    expect(hasCard(group)).toBe(true)

    // Switching back to medium swaps back to the 3D body.
    tokens.setQualityLevel('medium')
    expect(hasBody(group)).toBe(true)
    expect(hasCard(group)).toBe(false)

    tokens.dispose()
  })

  describe('top camera shows the portrait card in place of a built body', () => {
    const arena = reviewArena({ bossId: 'tessellated-warden', seed: 707, shift: true })
    const arenaPlan = makePlan(arena.look)
    const arenaSpecs = tokenSpecs(arena.pieces, arenaPlan, { dm: false })

    const topCamera = (): THREE.PerspectiveCamera => {
      const cam = new THREE.PerspectiveCamera(map3dData.camera.topFov, 16 / 9, 0.1, 200)
      cam.position.set(0, 36, 0.02)
      cam.lookAt(0, 0, 0)
      cam.updateMatrixWorld(true)
      return cam
    }
    const playCamera = (): THREE.PerspectiveCamera => {
      const cam = new THREE.PerspectiveCamera(map3dData.camera.playFov, 16 / 9, 0.1, 200)
      cam.position.set(0, 14, 12)
      cam.lookAt(0, 0.8, -1)
      cam.updateMatrixWorld(true)
      return cam
    }

    it('swaps the Warden body for its portrait from straight above and back in the play camera', () => {
      expect(arenaSpecs).toHaveLength(1)
      const tokens = new Tokens()
      tokens.setQualityLevel('high')
      tokens.setSpecs(arenaSpecs, 0)
      const group = tokens.group.children[0]
      tokens.faceCamera(playCamera())
      expect(group.getObjectByName('warden')).toBeDefined()

      tokens.faceCamera(topCamera())
      expect(group.getObjectByName('warden')).toBeUndefined()
      expect(group.children.some((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '')).toBe(true)

      tokens.faceCamera(playCamera())
      expect(group.getObjectByName('warden')).toBeDefined()
      tokens.dispose()
    })
  })

  it('builds a portrait card for a different boss', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    const specs = tokenSpecs(
      [makePiece({ key: 'boss:other', kind: 'boss', x: 4, y: 4, size: 2, art: otherBossArt })],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)
    const group = tokens.group.children[0]
    expect(group.children.some((c) => c.name === 'warden')).toBe(false)
    expect(
      group.children.some((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry),
    ).toBe(true)

    tokens.dispose()
  })

  it('resolves keyOf on a Warden body mesh and supports Bloodied and Down badges above the head', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    const specs = tokenSpecs(
      [
        makePiece({ key: 'boss:bloodied', kind: 'boss', x: 2, y: 2, size: 2, art: wardenArt, state: 'bloodied' }),
        makePiece({ key: 'boss:down', kind: 'boss', x: 6, y: 2, size: 2, art: wardenArt, state: 'down' }),
      ],
      plan,
      { dm: false },
    )
    tokens.setSpecs(specs, 0)

    const bloodiedGroup = tokens.group.children[0]
    const downGroup = tokens.group.children[1]

    const bodyRoot = bloodiedGroup.children.find((c) => c.name === 'warden')!
    let bodyMesh: THREE.Mesh | null = null
    bodyRoot.traverse((o) => {
      if (!bodyMesh && o instanceof THREE.Mesh) bodyMesh = o
    })
    expect(bodyMesh).not.toBeNull()
    expect(tokens.keyOf(bodyMesh)).toBe('boss:bloodied')

    const bloodiedBadge = bloodiedGroup.children.find((c) => c.name === 'bloodied-badge') as THREE.Mesh | undefined
    const downBadge = downGroup.children.find((c) => c.name === 'down-badge') as THREE.Mesh | undefined
    expect(bloodiedBadge).toBeDefined()
    expect(downBadge).toBeDefined()
    expect(bloodiedBadge!.position.y).toBeGreaterThan(map3dData.warden.height)
    expect(downBadge!.position.y).toBeGreaterThan(map3dData.warden.height)

    // Sway returns true normally and false under reduced motion.
    expect(tokens.update(1.0)).toBe(true)
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      expect(tokens.update(2.0)).toBe(false)
    } finally {
      vi.unstubAllGlobals()
      tokens.dispose()
    }
  })

  it('applies the ghost look to a hidden DM-only Warden body', () => {
    const plan = makeFlatPlan(10)
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    const specs = tokenSpecs(
      [makePiece({ key: 'boss:hidden-warden', kind: 'boss', x: 4, y: 4, size: 2, art: wardenArt, hidden: true })],
      plan,
      { dm: true },
    )
    tokens.setSpecs(specs, 0)

    const ghostGroup = tokens.group.children[0]
    const bodyRoot = ghostGroup.children.find((c) => c.name === 'warden')!
    expect(bodyRoot).toBeDefined()
    expect(ghostGroup.children.some((c) => c.name === 'ghost-ring')).toBe(true)

    let checkedMesh = 0
    bodyRoot.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        checkedMesh++
        const mat = o.material as THREE.MeshStandardMaterial
        expect(o.castShadow).toBe(false)
        expect(o.renderOrder).toBe(GHOST_RENDER_ORDER)
        expect(mat.transparent).toBe(true)
        expect(mat.opacity).toBeCloseTo(cfg.ghostOpacity, 6)
        expect(mat.depthWrite).toBe(false)
      }
    })
    expect(checkedMesh).toBeGreaterThan(0)

    tokens.dispose()
  })

  it('starts a move on the Warden body for columnar-slam, ignores unmapped kinds and non-Warden bosses', () => {
    const plan = makeFlatPlan(14)
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    tokens.setSpecs(
      tokenSpecs(
        [
          makePiece({ key: 'boss:warden', kind: 'boss', x: 6, y: 3, size: 2, art: wardenArt }),
          makePiece({ key: 'boss:other', kind: 'boss', x: 1, y: 1, size: 2, art: otherBossArt }),
        ],
        plan,
        { dm: false },
      ),
      0,
    )

    const wardenGroup = tokens.group.children.find((g) => g.userData.tokenKey === 'boss:warden')!
    const wardenRoot = wardenGroup.children.find((c) => c.name === 'warden')!
    const fistR = wardenRoot.getObjectByName('fistR')!
    const fistL = wardenRoot.getObjectByName('fistL')!

    // Unmapped kind does nothing.
    tokens.playCreatureMove({ bossId: 'tessellated-warden', kind: 'no-such-move' }, [0, 0, 2], 1.0)
    tokens.update(1.0 + map3dData.warden.motions.slam.duration * 0.58)
    expect(fistR.rotation.x).toBe(0)
    expect(fistL.rotation.x).toBe(0)

    // Non-Warden boss id does nothing to the Warden body.
    tokens.playCreatureMove({ bossId: otherBossId, kind: 'columnar-slam' }, [0, 0, 2], 2.0)
    tokens.update(2.0 + map3dData.warden.motions.slam.duration * 0.58)
    expect(fistR.rotation.x).toBe(0)
    expect(fistL.rotation.x).toBe(0)

    // Mapped kind for tessellated-warden starts the slam motion.
    tokens.playCreatureMove({ bossId: 'tessellated-warden', kind: 'columnar-slam' }, [2, 0, 2], 3.0)
    tokens.update(3.0 + map3dData.warden.motions.slam.duration * 0.58)
    expect(Math.abs(fistR.rotation.x)).toBeGreaterThan(0.15)

    // Finishes cleanly after duration.
    tokens.update(3.0 + map3dData.warden.motions.slam.duration + 0.05)
    expect(fistR.rotation.x).toBe(0)

    tokens.dispose()
  })

  it('flares once and widens cracks on Bloodied transition, resets on heal, and skips flare when created already Bloodied or under reduced motion', () => {
    const plan = makeFlatPlan(14)
    const wCfg = map3dData.warden

    const inspectLens = (tokens: Tokens) => {
      const wardenRoot = tokens.group.children[0].children.find((c) => c.name === 'warden')!
      const lensMesh = wardenRoot.getObjectByName('chest-lens') as THREE.Mesh
      const crackMesh = wardenRoot.getObjectByName('chest-lens-cracks') as THREE.Mesh
      const glowSprite = wardenRoot.getObjectByName('chest-lens-glow') as THREE.Sprite
      const lensMat = lensMesh.material as THREE.MeshStandardMaterial
      const crackUniforms = (crackMesh.material as THREE.MeshStandardMaterial).userData.uniforms as {
        uCrackWidth: { value: number }
      }
      return { wardenRoot, lensMat, crackUniforms, glowSprite }
    }

    // 1) Transition from healthy -> bloodied -> down -> healthy.
    const tokens = new Tokens()
    tokens.setQualityLevel('high')
    const healthy = tokenSpecs(
      [makePiece({ key: 'boss:warden', kind: 'boss', x: 6, y: 3, size: 2, art: wardenArt, state: null })],
      plan,
      { dm: false },
    )
    tokens.setSpecs(healthy, 0)
    const before = inspectLens(tokens)
    expect(before.crackUniforms.uCrackWidth.value).toBeCloseTo(1, 5)
    expect(before.lensMat.emissiveIntensity).toBeCloseTo(wCfg.lensRestGlow, 5)
    expect(before.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5) // round 3: a soft halo at rest, not hidden

    const bloodied = tokenSpecs(
      [makePiece({ key: 'boss:warden', kind: 'boss', x: 6, y: 3, size: 2, art: wardenArt, state: 'bloodied' })],
      plan,
      { dm: false },
    )
    tokens.setSpecs(bloodied, 5.0)
    const atBloodied = inspectLens(tokens)
    // Same Warden body is kept across the state change, cracks widen immediately.
    expect(atBloodied.wardenRoot).toBe(before.wardenRoot)
    expect(atBloodied.crackUniforms.uCrackWidth.value).toBeCloseTo(wCfg.bloodiedCrackWidth, 5)

    const peakTime = 5.0 + wCfg.bloodiedFlareSeconds * wCfg.bloodiedFlareRiseShare
    expect(tokens.update(peakTime)).toBe(true)
    expect(atBloodied.lensMat.emissiveIntensity).toBeGreaterThanOrEqual(0.9)
    expect(atBloodied.glowSprite.visible).toBe(true)
    expect(atBloodied.glowSprite.material.opacity).toBeGreaterThan(wCfg.lensRestHalo)

    // Fades back to rest after bloodiedFlareSeconds while keeping wide cracks.
    tokens.update(5.0 + wCfg.bloodiedFlareSeconds + 0.05)
    expect(atBloodied.lensMat.emissiveIntensity).toBeCloseTo(wCfg.lensRestGlow, 5)
    expect(atBloodied.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5)
    expect(atBloodied.crackUniforms.uCrackWidth.value).toBeCloseTo(wCfg.bloodiedCrackWidth, 5)

    // Repeat bloodied spec or transition to down does not flare again, keeps wide cracks.
    tokens.setSpecs(bloodied, 8.0)
    tokens.update(8.0 + wCfg.bloodiedFlareSeconds * wCfg.bloodiedFlareRiseShare)
    expect(atBloodied.lensMat.emissiveIntensity).toBeCloseTo(wCfg.lensRestGlow, 5)
    expect(atBloodied.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5)

    const down = tokenSpecs(
      [makePiece({ key: 'boss:warden', kind: 'boss', x: 6, y: 3, size: 2, art: wardenArt, state: 'down' })],
      plan,
      { dm: false },
    )
    tokens.setSpecs(down, 9.0)
    expect(atBloodied.crackUniforms.uCrackWidth.value).toBeCloseTo(wCfg.bloodiedCrackWidth, 5)
    expect(atBloodied.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5)

    // Healing back to not Bloodied resets crack width.
    tokens.setSpecs(healthy, 10.0)
    expect(atBloodied.crackUniforms.uCrackWidth.value).toBeCloseTo(1, 5)
    tokens.dispose()

    // 2) Body created already Bloodied widens cracks without flaring.
    const already = new Tokens()
    already.setQualityLevel('high')
    already.setSpecs(bloodied, 0)
    const alreadyLens = inspectLens(already)
    expect(alreadyLens.crackUniforms.uCrackWidth.value).toBeCloseTo(wCfg.bloodiedCrackWidth, 5)
    already.update(wCfg.bloodiedFlareSeconds * wCfg.bloodiedFlareRiseShare)
    expect(alreadyLens.lensMat.emissiveIntensity).toBeCloseTo(wCfg.lensRestGlow, 5)
    expect(alreadyLens.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5)
    already.dispose()

    // 3) Reduced motion: widens cracks without flare animation.
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const reducedTokens = new Tokens()
      reducedTokens.setQualityLevel('high')
      reducedTokens.setSpecs(healthy, 0)
      reducedTokens.setSpecs(bloodied, 1.0)
      const rLens = inspectLens(reducedTokens)
      expect(rLens.crackUniforms.uCrackWidth.value).toBeCloseTo(wCfg.bloodiedCrackWidth, 5)
      expect(reducedTokens.update(1.0 + wCfg.bloodiedFlareSeconds * wCfg.bloodiedFlareRiseShare)).toBe(false)
      expect(rLens.lensMat.emissiveIntensity).toBeCloseTo(wCfg.lensRestGlow, 5)
      expect(rLens.glowSprite.material.opacity).toBeCloseTo(wCfg.lensRestHalo, 5)
      reducedTokens.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Tokens hovering bosses (tokenLift)', () => {
  const lift = map3dData.tokenLift as unknown as Record<string, number>
  const strideArt = artUrl('bosses', 'stride-core')
  const reliquaryArt = artUrl('bosses', 'inverted-reliquary')
  const groundedArt = artUrl('bosses', 'halvard-quill')

  const cardOf = (g: THREE.Object3D) =>
    g.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '',
    )!

  function build(pieces: BoardPiece[], dm = false) {
    const plan = makeFlatPlan(14)
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(tokenSpecs(pieces, plan, { dm }), 0)
    return tokens
  }

  it('has lifts for the hovering bosses in data: Stride Core 2, Unseen Angles member 2, Inverted Reliquary 4', () => {
    expect(lift['bosses:stride-core']).toBe(2)
    expect(lift['boss-parts:chorus-unseen-angles-member']).toBe(2)
    expect(lift['bosses:inverted-reliquary']).toBe(4)
    expect(strideArt).toBeTruthy()
    expect(reliquaryArt).toBeTruthy()
    expect(groundedArt).toBeTruthy()
  })

  it('floats the Stride Core card 2 squares above an unlifted boss while its faint base ring stays on the floor', () => {
    const tokens = build([
      makePiece({ key: 'boss:a-stride', kind: 'boss', x: 2, y: 2, size: 2, art: strideArt }),
      makePiece({ key: 'boss:b-plain', kind: 'boss', x: 6, y: 2, size: 2, art: groundedArt }),
    ])
    const [strideGroup, plainGroup] = tokens.group.children
    const strideCard = cardOf(strideGroup)
    const plainCard = cardOf(plainGroup)
    expect(strideCard.position.y - plainCard.position.y).toBeCloseTo(2, 6)

    const ring = strideGroup.children.find((c) => c.name === 'lift-ring') as THREE.Mesh
    expect(ring).toBeDefined()
    expect(ring.position.y).toBeLessThan(0.05)
    expect((ring.material as THREE.MeshBasicMaterial).transparent).toBe(true)
    expect((ring.material as THREE.MeshBasicMaterial).opacity).toBeLessThan(0.6)

    // A pale stem of light joins the ring to the card, and a soft shadow sits on the floor.
    const stem = strideGroup.children.find((c) => c.name === 'lift-stem') as THREE.Mesh
    expect(stem).toBeDefined()
    expect(stem.position.y + stem.scale.y / 2).toBeCloseTo(strideCard.position.y, 6)
    expect(stem.scale.x).toBeLessThan(0.1)
    const shadow = strideGroup.children.find((c) => c.name === 'lift-shadow') as THREE.Mesh
    expect(shadow).toBeDefined()
    expect(shadow.position.y).toBeLessThan(0.05)

    // No heavy stone base and no stone card stem on the lifted token; the unlifted boss keeps both.
    const hasBaseDrum = (g: THREE.Object3D) =>
      g.children.some((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry && c.name === '' && c.scale.y > 0 && c.scale.y <= map3dData.tokens.baseHeight + 1e-9 && c.position.y < map3dData.tokens.baseHeight)
    expect(hasBaseDrum(strideGroup)).toBe(false)
    expect(hasBaseDrum(plainGroup)).toBe(true)
    expect(plainGroup.children.some((c) => c.name === 'lift-ring' || c.name === 'lift-stem')).toBe(false)
    tokens.dispose()
  })

  it('lifts the Inverted Reliquary 4 squares and carries the lift to its Bloodied badge', () => {
    const tokens = build([
      makePiece({ key: 'boss:a-reliquary', kind: 'boss', x: 2, y: 2, size: 2, art: reliquaryArt, state: 'bloodied' }),
      makePiece({ key: 'boss:b-plain', kind: 'boss', x: 6, y: 2, size: 2, art: groundedArt, state: 'bloodied' }),
    ])
    const [relGroup, plainGroup] = tokens.group.children
    expect(cardOf(relGroup).position.y - cardOf(plainGroup).position.y).toBeCloseTo(4, 6)
    const badgeY = (g: THREE.Object3D) => g.children.find((c) => c.name === 'bloodied-badge')!.position.y
    expect(badgeY(relGroup) - badgeY(plainGroup)).toBeCloseTo(4, 6)
    tokens.dispose()
  })

  it('picks a lifted card back to its token key, and a drag lift still raises the whole token', () => {
    const tokens = build([makePiece({ key: 'boss:stride', kind: 'boss', x: 5, y: 5, size: 2, art: strideArt })])
    const group = tokens.group.children[0]
    const card = cardOf(group)
    tokens.group.updateMatrixWorld(true)

    const world = new THREE.Vector3()
    card.getWorldPosition(world)
    const ray = new THREE.Raycaster(new THREE.Vector3(world.x, world.y + 0.5, world.z + 5), new THREE.Vector3(0, 0, -1))
    const hits = ray.intersectObject(tokens.group, true)
    expect(hits.length).toBeGreaterThan(0)
    expect(tokens.keyOf(hits[0].object)).toBe('boss:stride')

    const before = group.position.y
    tokens.setLift('boss:stride', 0.25)
    expect(group.position.y - before).toBeCloseTo(0.25, 6)
    tokens.setLift(null)
    expect(group.position.y).toBeCloseTo(before, 6)
    tokens.dispose()
  })

  it('rebuilds a token when its lift changes and leaves unlisted art unlifted', () => {
    const plan = makeFlatPlan(14)
    const piece = makePiece({ key: 'boss:x', kind: 'boss', x: 3, y: 3, size: 2, art: strideArt })
    const lifted = tokenSpecs([piece], plan, { dm: false })
    expect(lifted[0].lift).toBe(2)
    const plain = tokenSpecs([{ ...piece, art: groundedArt }], plan, { dm: false })
    expect(plain[0].lift).toBeUndefined()

    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(lifted, 0)
    const group = tokens.group.children[0]
    expect(group.children.some((c) => c.name === 'lift-stem')).toBe(true)
    tokens.setSpecs(plain, 1, true)
    expect(group.children.some((c) => c.name === 'lift-stem')).toBe(false)
    tokens.dispose()
  })
})

describe('Tokens portrait swap', () => {
  const swapCfg = map3dData.tokens.portraitSwap
  const ophaniel = artUrl('bosses', 'ophaniel')
  const ophaniel2 = artUrl('bosses', 'ophaniel-phase-2')

  const cardOf = (g: THREE.Object3D) =>
    g.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '',
    )!
  const mapOf = (g: THREE.Object3D) => (cardOf(g).material as THREE.MeshBasicMaterial).map
  const flashOf = (g: THREE.Object3D) => g.children.find((c) => c.name === 'portrait-swap-flash') as THREE.Mesh | undefined

  function specsFor(art: string | null, key = 'boss:0', state: BoardPiece['state'] = null) {
    return tokenSpecs([makePiece({ key, kind: 'boss', x: 4, y: 4, size: 2, art, state })], makeFlatPlan(14), { dm: false })
  }

  it('has the portrait swap timing and flash strength in data', () => {
    expect(swapCfg).toEqual({ seconds: 0.7, flashPeak: 1.6 })
    expect(ophaniel).toBeTruthy()
    expect(ophaniel2).toBeTruthy()
    expect(ophaniel2).not.toBe(ophaniel)
  })

  it('turns the card edge-on, swaps the picture at the half-way point and turns back with a rim flash', () => {
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(specsFor(ophaniel), 0)
    const group = tokens.group.children[0]
    const oldMap = mapOf(group)
    const fullWidth = cardOf(group).scale.x
    expect(tokens.update(0)).toBe(false)

    tokens.setSpecs(specsFor(ophaniel2), 1)
    expect(tokens.update(1)).toBe(true)
    // Still the old picture, at full width, before the card has turned.
    expect(mapOf(group)).toBe(oldMap)
    expect(cardOf(group).scale.x).toBeCloseTo(fullWidth, 6)
    expect(flashOf(group)).toBeDefined()

    expect(tokens.update(1 + swapCfg.seconds * 0.3)).toBe(true)
    expect(mapOf(group)).toBe(oldMap)
    expect(cardOf(group).scale.x).toBeLessThan(fullWidth)
    expect(cardOf(group).scale.x).toBeGreaterThan(0)

    // Edge-on at half-way, with the flash at its peak.
    expect(tokens.update(1 + swapCfg.seconds * 0.5)).toBe(true)
    expect(cardOf(group).scale.x).toBeLessThan(fullWidth * 0.1)
    const flashMat = flashOf(group)!.material as THREE.MeshBasicMaterial
    expect(flashMat.color.r + flashMat.color.g + flashMat.color.b).toBeGreaterThan(1)

    // The picture changes at or after half-way.
    expect(tokens.update(1 + swapCfg.seconds * 0.6)).toBe(true)
    const newMap = mapOf(group)
    expect(newMap).not.toBe(oldMap)
    expect(cardOf(group).scale.x).toBeGreaterThan(fullWidth * 0.1)

    // Done: full width again, no flash, no longer animating, and the card faces the camera.
    expect(tokens.update(1 + swapCfg.seconds + 0.01)).toBe(false)
    expect(mapOf(group)).toBe(newMap)
    expect(cardOf(group).scale.x).toBeCloseTo(fullWidth, 6)
    expect(flashOf(group)).toBeUndefined()

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
    camera.position.set(8, 13, 9)
    camera.lookAt(0, 0.4, 0)
    tokens.faceCamera(camera)
    tokens.group.updateMatrixWorld(true)
    const camDir = new THREE.Vector3()
    camera.getWorldDirection(camDir)
    const expectedHoriz = new THREE.Vector2(-camDir.x, -camDir.z).normalize()
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(cardOf(group).matrixWorld)
    expect(new THREE.Vector2(normal.x, normal.z).normalize().dot(expectedHoriz)).toBeCloseTo(1, 5)
    tokens.dispose()
  })

  it('does not swap a new token, a different key, an instant rebuild or an unchanged picture', () => {
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(specsFor(ophaniel, 'boss:a'), 0)
    // First build: no swap.
    expect(flashOf(tokens.group.children[0])).toBeUndefined()
    expect(tokens.update(0)).toBe(false)

    // A different key with other art is a new token (and the old one leaves), not a swap.
    tokens.setSpecs(specsFor(ophaniel2, 'boss:b'), 1)
    expect(tokens.group.children).toHaveLength(1)
    expect(flashOf(tokens.group.children[0])).toBeUndefined()
    expect(tokens.update(1.1)).toBe(false)

    // The same picture again is not a swap, and an instant rebuild pops straight to the new picture.
    tokens.setSpecs(specsFor(ophaniel2, 'boss:b'), 2)
    expect(tokens.update(2.1)).toBe(false)
    const before = mapOf(tokens.group.children[0])
    tokens.setSpecs(specsFor(ophaniel, 'boss:b'), 3, true)
    expect(flashOf(tokens.group.children[0])).toBeUndefined()
    expect(mapOf(tokens.group.children[0])).not.toBe(before)
    expect(tokens.update(3)).toBe(false)
    tokens.dispose()
  })

  it('keeps the Bloodied badge and picking working through a swap, and ends cleanly if the token leaves mid-swap', () => {
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(specsFor(ophaniel), 0)
    tokens.setSpecs(specsFor(ophaniel2, 'boss:0', 'bloodied'), 1)
    const group = tokens.group.children[0]
    expect(group.children.some((c) => c.name === 'bloodied-badge')).toBe(true)
    expect(tokens.keyOf(cardOf(group))).toBe('boss:0')
    tokens.update(1.2)
    tokens.setSpecs([], 1.3)
    expect(tokens.group.children).toHaveLength(0)
    expect(tokens.update(2)).toBe(false)
    tokens.dispose()
  })

  it('swaps without the flash when it is a hidden token, and pops under reduced motion', () => {
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    const hiddenA = tokenSpecs([makePiece({ key: 'boss:h', kind: 'boss', size: 2, art: ophaniel, hidden: true })], makeFlatPlan(14), { dm: true })
    const hiddenB = tokenSpecs([makePiece({ key: 'boss:h', kind: 'boss', size: 2, art: ophaniel2, hidden: true })], makeFlatPlan(14), { dm: true })
    tokens.setSpecs(hiddenA, 0)
    tokens.setSpecs(hiddenB, 1)
    expect(tokens.update(1.1)).toBe(true)
    expect(flashOf(tokens.group.children[0])).toBeUndefined()
    tokens.update(2)
    tokens.dispose()

    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const reduced = new Tokens()
      reduced.setQualityLevel('low')
      reduced.setSpecs(specsFor(ophaniel), 0)
      reduced.setSpecs(specsFor(ophaniel2), 1)
      expect(flashOf(reduced.group.children[0])).toBeUndefined()
      expect(reduced.update(1.1)).toBe(false)
      reduced.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('swaps Kaelen and Vyr to the other form on the same token', () => {
    const base = reviewArena({ bossId: 'kaelen-and-vyr' })
    const swapped = reviewArena({ bossId: 'kaelen-and-vyr', form: 'swap' })
    expect(swapped.pieces[0].key).toBe(base.pieces[0].key)
    expect(swapped.pieces[0].art).not.toBe(base.pieces[0].art)

    const plan = makePlan(base.look)
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(tokenSpecs(base.pieces, plan, { dm: false }), 0)
    const group = tokens.group.children[0]
    const oldMap = mapOf(group)
    tokens.setSpecs(tokenSpecs(swapped.pieces, plan, { dm: false }), 1)
    expect(tokens.group.children[0]).toBe(group)
    expect(flashOf(group)).toBeDefined()
    expect(tokens.update(1 + swapCfg.seconds * 0.7)).toBe(true)
    expect(mapOf(group)).not.toBe(oldMap)
    expect(tokens.update(1 + swapCfg.seconds + 0.01)).toBe(false)
    tokens.dispose()
  })
})

describe('Tokens wall-fused bosses (tokenWallFused)', () => {
  const huskArt = artUrl('bosses', 'sun-eaters-husk')
  const husk2Art = artUrl('bosses', 'sun-eaters-husk-phase-2')
  const plainArt = artUrl('bosses', 'halvard-quill')
  const setback = map3dData.tokens.wallFusedSetback

  const cardOf = (g: THREE.Object3D) =>
    g.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.PlaneGeometry && c.name === '',
    )!

  it('lists the Husk in data and sets the card back 0.35 squares', () => {
    expect((map3dData as unknown as { tokenWallFused: string[] }).tokenWallFused).toEqual(['bosses:sun-eaters-husk'])
    expect(setback).toBe(0.35)
    expect(huskArt).toBeTruthy()
    expect(husk2Art).toBeTruthy()
  })

  it('stands the Husk at the floor of its non-wall squares, not on the wall stone, and sets it back toward the north wall', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    expect(boss.art).toBe(huskArt)
    expect(boss.y).toBe(0)

    let floorH = -Infinity
    let wallTop = -Infinity
    for (let dy = 0; dy < boss.size; dy++) {
      for (let dx = 0; dx < boss.size; dx++) {
        const sq = plan.sq[(boss.y + dy) * plan.n + boss.x + dx]
        if (sq.kind === 'wall') wallTop = Math.max(wallTop, sq.h, sq.top)
        else floorH = Math.max(floorH, sq.h)
      }
    }
    expect(Number.isFinite(wallTop)).toBe(true)
    expect(wallTop).toBeGreaterThan(floorH)

    const [spec] = tokenSpecs([boss], plan, { dm: false })
    expect(spec.centre[1]).toBe(floorH)
    expect(spec.wallFused).toEqual({ dx: 0, dz: -setback })

    // The same footprint without wall fusion stands on top of the wall stone.
    const [plain] = tokenSpecs([{ ...boss, art: plainArt }], plan, { dm: false })
    expect(plain.centre[1]).toBe(wallTop)
    expect(plain.wallFused).toBeUndefined()

    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec], 0)
    const group = tokens.group.children[0]
    expect(group.position.y).toBe(floorH)
    // A low round drum (round-3 change: it used to have none), no stem; the card stands on top of it, back toward the wall.
    expect(group.children.some((c) => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)).toBe(true)
    const ring = group.children.find((c) => c.name === 'wall-fused-ring') as THREE.Mesh
    expect(ring).toBeDefined()
    expect(ring.position.y).toBeLessThan(0.05)
    const card = cardOf(group)
    // Round 6: the card's foot is sunk cardSink x card height into its plinth instead of sitting on the drum top.
    const cardSize = map3dData.tokens.cardHeight * (spec.baseRadius / map3dData.tokens.baseRadius)
    expect(card.position.y).toBeCloseTo(map3dData.tokens.baseHeight - map3dData.tokens.wallFusedPlinth.cardSink * cardSize, 6)
    expect(card.position.x).toBeCloseTo(0, 6)
    expect(card.position.z).toBeCloseTo(-setback, 6)
    expect(tokens.keyOf(card)).toBe(boss.key)
    tokens.dispose()
  })

  it('keeps the Bloodied badge with the set-back card and swaps to the phase 2 portrait', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const bloodied = reviewArena({ bossId: 'sun-eaters-husk', bloodied: true })
    const plan = makePlan(look)
    const boss = bloodied.pieces.find((p) => p.kind === 'boss')!
    expect(boss.art).toBe(husk2Art)
    expect(boss.state).toBe('bloodied')

    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(tokenSpecs(pieces, plan, { dm: false }), 0)
    const group = tokens.group.children[0]
    tokens.setSpecs(tokenSpecs(bloodied.pieces, plan, { dm: false }), 1)
    expect(group.children.some((c) => c.name === 'portrait-swap-flash')).toBe(true)
    const card = cardOf(group)
    expect(card.position.z).toBeCloseTo(-setback, 6)
    const badge = group.children.find((c) => c.name === 'bloodied-badge')!
    expect(badge.position.z).toBeCloseTo(card.position.z, 1)
    tokens.update(1 + map3dData.tokens.portraitSwap.seconds + 0.01)
    tokens.dispose()
  })

  it('puts the ring and a soft contact shadow directly under the card foot, not the footprint centre', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs(tokenSpecs([boss], plan, { dm: false }), 0)
    const group = tokens.group.children[0]
    const card = cardOf(group)
    const ring = group.children.find((c) => c.name === 'wall-fused-ring') as THREE.Mesh
    const shadow = group.children.find((c) => c.name === 'wall-fused-shadow') as THREE.Mesh
    expect(ring).toBeDefined()
    expect(shadow).toBeDefined()
    // The card's foot is at the ring and the shadow, on the floor under it.
    expect(ring.position.x).toBeCloseTo(card.position.x, 6)
    expect(ring.position.z).toBeCloseTo(card.position.z, 6)
    expect(shadow.position.x).toBeCloseTo(card.position.x, 6)
    expect(shadow.position.z).toBeCloseTo(card.position.z, 6)
    expect(shadow.position.y).toBeLessThan(0.05)
    const mat = shadow.material as THREE.MeshBasicMaterial
    expect(mat.transparent).toBe(true)
    expect(mat.opacity).toBeCloseTo(map3dData.tokens.wallFusedShadowOpacity, 6)
    expect(mat.opacity).toBeLessThan(1)
    tokens.dispose()
  })

  it('stands the Husk card on a proper round basalt base: a low drum of the token footprint, flush with the floor, card foot on top', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec], 0)
    const group = tokens.group.children[0]
    const card = cardOf(group)
    const ring = group.children.find((c) => c.name === 'wall-fused-ring') as THREE.Mesh
    const shadow = group.children.find((c) => c.name === 'wall-fused-shadow') as THREE.Mesh
    const drums = group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)
    // A drum and its chamfered top, both round at the footprint's base radius, centred under the card's foot.
    expect(drums).toHaveLength(2)
    for (const d of drums) {
      expect(d.scale.x).toBeCloseTo(spec.baseRadius, 6)
      expect(d.scale.z).toBeCloseTo(spec.baseRadius, 6)
      expect(d.position.x).toBeCloseTo(card.position.x, 6)
      expect(d.position.z).toBeCloseTo(card.position.z, 6)
    }
    expect(spec.baseRadius).toBeCloseTo(map3dData.tokens.baseRadius * boss.size, 6)
    // Flush with the floor (the drum starts at the group's floor), low, and the card's foot sunk into the plinth.
    const bottom = Math.min(...drums.map((d) => d.position.y - d.scale.y * 0.5))
    const top = Math.max(...drums.map((d) => d.position.y + d.scale.y * 0.5))
    expect(bottom).toBeCloseTo(0, 6)
    expect(top).toBeCloseTo(map3dData.tokens.baseHeight, 6)
    expect(top).toBeLessThan(0.2)
    const cardSize = map3dData.tokens.cardHeight * (spec.baseRadius / map3dData.tokens.baseRadius)
    expect(card.position.y).toBeCloseTo(top - map3dData.tokens.wallFusedPlinth.cardSink * cardSize, 6)
    // The kind-colour rim hugs the drum's foot and the round contact shadow is a little wider, both under the card.
    ring.geometry.computeBoundingBox()
    expect(ring.geometry.boundingBox!.max.x).toBeGreaterThan(spec.baseRadius)
    expect(ring.position.x).toBeCloseTo(card.position.x, 6)
    expect(ring.position.z).toBeCloseTo(card.position.z, 6)
    shadow.geometry.computeBoundingBox()
    expect(shadow.geometry.boundingBox!.max.x).toBeCloseTo(spec.baseRadius * map3dData.tokens.wallFusedShadowRadius, 4)
    expect(shadow.scale.z).toBeCloseTo(1, 9)
    // The base is a real stone mesh that casts and receives shadow.
    expect(drums[0].receiveShadow).toBe(true)
    tokens.dispose()
  })

  it('round 4: the Husk drum is lit basalt of the ordinary base tone, no wider than the card, and centred exactly under the card foot', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const [plainSpec] = tokenSpecs([{ ...boss, key: 'boss:plain-drum', art: plainArt, y: 4 }], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec, plainSpec], 0)
    const group = tokens.group.children.find((g) => g.children.some((c) => c.name === 'wall-fused-drum'))!
    const plainGroup = tokens.group.children.find((g) => g !== group)!
    const card = cardOf(group)
    const drum = group.children.find((c) => c.name === 'wall-fused-drum') as THREE.Mesh
    const top = group.children.find((c) => c.name === 'wall-fused-drum-top') as THREE.Mesh
    expect(drum).toBeDefined()
    expect(top).toBeDefined()
    // Sized to the card's width (never wider than half of it, within the data margin), and centred under the card's foot.
    const cardHalf = (map3dData.tokens.cardHeight * (spec.baseRadius / map3dData.tokens.baseRadius)) * 0.5
    expect(drum.scale.x).toBeLessThanOrEqual(cardHalf * map3dData.tokens.wallFusedBaseMax + 1e-9)
    expect(drum.scale.x).toBeLessThanOrEqual(cardHalf + 0.05)
    expect(top.scale.x).toBeCloseTo(drum.scale.x, 9)
    for (const d of [drum, top]) {
      expect(d.position.x).toBeCloseTo(card.position.x, 9)
      expect(d.position.z).toBeCloseTo(card.position.z, 9)
    }
    // Lit basalt: the same stone colour as an ordinary token's base, lifted by emissive so it is not near-black in the wall's shadow.
    const plainDrum = plainGroup.children.find((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.geometry instanceof THREE.CylinderGeometry)!
    const fusedMat = drum.material as THREE.MeshStandardMaterial
    const plainMat = plainDrum.material as THREE.MeshStandardMaterial
    expect(fusedMat.color.getHex()).toBe(plainMat.color.getHex())
    expect(map3dData.tokens.wallFusedBaseLift).toBeGreaterThan(0)
    expect(fusedMat.emissive.r).toBeCloseTo(fusedMat.color.r * map3dData.tokens.wallFusedBaseLift, 6)
    expect(fusedMat.emissive.b).toBeGreaterThan(0)
    expect(plainMat.emissive.getHex()).toBe(0)
    // The rim and the contact shadow follow the drum.
    const ring = group.children.find((c) => c.name === 'wall-fused-ring') as THREE.Mesh
    ring.geometry.computeBoundingBox()
    expect(ring.geometry.boundingBox!.max.x).toBeGreaterThan(drum.scale.x)
    expect(ring.geometry.boundingBox!.max.x).toBeLessThan(cardHalf * 1.4)
    tokens.dispose()
  })

  it('stands the Husk card clear of the wall stone: its leaning top stays in front of the wall face from the play camera', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec], 0)
    // A play-like camera south of the room, looking north and down.
    const camera = new THREE.PerspectiveCamera(map3dData.camera.playFov, 16 / 9, 0.1, 200)
    camera.position.set(0, 14, 12)
    camera.lookAt(0, 0.8, -1)
    camera.updateMatrixWorld(true)
    tokens.faceCamera(camera)
    const group = tokens.group.children[0]
    group.updateMatrixWorld(true)
    const card = cardOf(group)
    const cardSize = card.scale.y
    const top = new THREE.Vector3(0, 1, 0).applyMatrix4(card.matrixWorld)
    const foot = new THREE.Vector3(0, 0, 0).applyMatrix4(card.matrixWorld)
    // The wall's inner face: row 0 is wall, so it sits one square in from the map edge (world z = -n / 2 + 1).
    const wallFace = -plan.n / 2 + 1
    expect(plan.sq[boss.x].kind).toBe('wall')
    expect(plan.sq[1 * plan.n + boss.x].kind).toBe('floor')
    expect(foot.z).toBeGreaterThan(wallFace)
    expect(top.z).toBeGreaterThan(wallFace + map3dData.tokens.wallFusedClearance - 1e-6)
    // The card is close to the wall though: its top is within a square and a half of it.
    expect(top.z).toBeLessThan(wallFace + 1.5)
    // It leans back only a few degrees, so it stands almost upright.
    expect(Math.hypot(top.x - foot.x, top.z - foot.z) / cardSize).toBeLessThan(Math.sin((map3dData.tokens.wallFusedLeanDeg + 1) * (Math.PI / 180)))
    tokens.dispose()
  })

  it('holds the card back so its top never reaches wall stone, even toward the room when the wall is close', () => {
    // A 2 x 2 fused boss at the top edge, with wall squares right under it and floor from row 2.
    const plan = makeFlatPlan(14)
    for (let x = 0; x < 14; x++) Object.assign(plan.sq[x], { kind: 'wall', h: 0, top: 5 })
    const boss = makePiece({ key: 'boss:w', kind: 'boss', x: 5, y: 0, size: 2, art: huskArt })
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    // Wall face at y = 1, footprint centre at y = 1: no room at all, so the card moves toward the room (dz > 0).
    const cardSize = map3dData.tokens.cardHeight * 2
    const reach = cardSize * Math.sin((map3dData.tokens.wallFusedLeanDeg * Math.PI) / 180)
    expect(spec.wallFused!.dx).toBeCloseTo(0, 9)
    expect(spec.wallFused!.dz).toBeCloseTo(-(0 - reach - map3dData.tokens.wallFusedClearance), 6)
    expect(spec.wallFused!.dz).toBeGreaterThan(0)
    // With the full 0.35 setback it would have reached into the wall.
    expect(-setback - reach).toBeLessThan(0)
  })

  it('moves the card toward whichever map edge is nearest', () => {
    const plan = makeFlatPlan(14)
    const at = (x: number, y: number) =>
      tokenSpecs([makePiece({ key: 'boss:w', kind: 'boss', x, y, size: 2, art: huskArt })], plan, { dm: false })[0].wallFused
    expect(at(5, 0)).toEqual({ dx: 0, dz: -setback })
    expect(at(5, 12)).toEqual({ dx: 0, dz: setback })
    expect(at(0, 5)).toEqual({ dx: -setback, dz: 0 })
    expect(at(12, 5)).toEqual({ dx: setback, dz: 0 })
  })

  it('round 6: sinks the fused card cardSink x card height into the plinth and leaves a non-fused card unchanged', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const plinth = map3dData.tokens.wallFusedPlinth
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const [plainSpec] = tokenSpecs([{ ...boss, key: 'boss:plain', art: plainArt, y: 4 }], plan, { dm: false })
    // The 4 x 4 Husk: its card is scaled by its base radius like every other token's card.
    const cardSize = map3dData.tokens.cardHeight * (spec.baseRadius / map3dData.tokens.baseRadius)
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec, plainSpec], 0)

    const group = tokens.group.children.find((g) => g.children.some((c) => c.name === 'wall-fused-drum'))!
    const plainGroup = tokens.group.children.find((g) => g !== group)!
    const card = cardOf(group)
    const plainCard = cardOf(plainGroup)
    const expectedY = map3dData.tokens.baseHeight - plinth.cardSink * cardSize
    expect(card.position.y).toBeCloseTo(expectedY, 6)
    expect(card.position.y).toBeLessThan(map3dData.tokens.baseHeight)
    // Non-fused cards are unchanged: they still stand on the drum top with the card lift.
    expect(plainCard.position.y).toBeCloseTo(map3dData.tokens.baseHeight + map3dData.tokens.cardLift, 6)
    tokens.dispose()
  })

  it('round 6: stands the card in a merged plinth of hex column stubs inside the front arc', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const cfg = map3dData.tokens.wallFusedPlinth
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    tokens.setSpecs([spec], 0)
    const group = tokens.group.children[0]
    const plinth = group.children.find((c) => c.name === 'wall-fused-plinth') as THREE.Mesh
    expect(plinth).toBeDefined()
    expect(plinth.userData.stubs).toBe(cfg.columns)
    // The merged geometry holds every stub's vertices, in one draw call: each stub is a six-sided chamfered
    // prism (a closed 6-sided cylinder plus its cap), the same 80 vertices each.
    const attr = plinth.geometry.getAttribute('position')
    expect(attr.count).toBe(cfg.columns * 80)
    // Dark basalt like the stub tone: no emissive lift, and the tone tints the stone.
    const mat = plinth.material as THREE.MeshStandardMaterial
    const stone = new THREE.Color().setRGB((map3dData.propMaterials.stone as RgbColor)[0], (map3dData.propMaterials.stone as RgbColor)[1], (map3dData.propMaterials.stone as RgbColor)[2], THREE.SRGBColorSpace)
    expect(mat.emissive.getHex()).toBe(0)
    expect(mat.color.r).toBeCloseTo(stone.r * cfg.tone, 6)
    expect(mat.color.r).toBeLessThan(stone.r)
    // Stub centres lie only within the configured arc, on the side facing into the room.
    const card = cardOf(group)
    plinth.geometry.computeBoundingBox()
    const box = plinth.geometry.boundingBox!
    // The setback is toward -z (north wall), so the front arc faces +z: no stub reaches far behind the card,
    // and the front stubs rise past the drum top to overlap the card's sunk lower rim.
    // (a 220 degree arc's ends curl a little behind, but less than its middle reaches forward).
    expect(box.max.z - card.position.z).toBeGreaterThan(card.position.z - box.min.z)
    expect(box.max.y).toBeGreaterThan(map3dData.tokens.baseHeight)
    // Real stone: casts and receives shadows.
    expect(plinth.castShadow).toBe(true)
    expect(plinth.receiveShadow).toBe(true)
    tokens.dispose()
  })

  it('round 6: lays the stubs only on the room side of the drum, over the full arc width', () => {
    const plan = makeFlatPlan(14)
    const boss = makePiece({ key: 'boss:arc', kind: 'boss', x: 5, y: 0, size: 2, art: huskArt })
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    expect(spec.wallFused!.dz).toBeLessThan(0) // setback toward -z (the north wall), so the front arc faces +z
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec], 0)
    const plinth = tokens.group.children[0].children.find((c) => c.name === 'wall-fused-plinth') as THREE.Mesh
    plinth.geometry.computeBoundingBox()
    const box = plinth.geometry.boundingBox!
    const card = cardOf(tokens.group.children[0])
    const drumR = Math.min(spec.baseRadius, (map3dData.tokens.cardHeight * (spec.baseRadius / map3dData.tokens.baseRadius)) * 0.5)
    const reach = drumR * map3dData.tokens.wallFusedPlinth.ring[1]
    // Every stub stands within the ring band round the drum centre (the card's foot), and none hides behind the wall:
    // the stub bodies stay within the arc's chord, so nothing pokes out the far side of the drum.
    expect(box.min.z).toBeGreaterThan(card.position.z - drumR * 1.4)
    expect(box.max.z).toBeLessThan(card.position.z + reach + 0.35)
    // The cluster spans the arc across the drum: wide enough to read as a ring, not a single row.
    expect(box.max.x - box.min.x).toBeGreaterThan(drumR * 1.2)
    tokens.dispose()
  })

  it('round 6: builds the same plinth twice for the same token id (deterministic)', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const buildOnce = (): Float32Array => {
      const tokens = new Tokens()
      tokens.setQualityLevel('low')
      tokens.setSpecs([spec], 0)
      const plinth = tokens.group.children[0].children.find((c) => c.name === 'wall-fused-plinth') as THREE.Mesh
      const arr = (plinth.geometry.getAttribute('position').array as Float32Array).slice()
      tokens.dispose()
      return arr
    }
    const a = buildOnce()
    const b = buildOnce()
    expect(a).toEqual(b)
  })

  it('round 6: gives a non-fused boss no plinth, and ghosts a hidden one like its drum', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const [plainSpec] = tokenSpecs([{ ...boss, key: 'boss:plain', art: plainArt, y: 4 }], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec, plainSpec], 0)
    const group = tokens.group.children.find((g) => g.children.some((c) => c.name === 'wall-fused-drum'))!
    const plainGroup = tokens.group.children.find((g) => g !== group)!
    expect(plainGroup.children.some((c) => c.name === 'wall-fused-plinth')).toBe(false)
    expect(group.children.some((c) => c.name === 'wall-fused-plinth')).toBe(true)
    tokens.dispose()

    // A hidden token's plinth is a ghost, like its drum: transparent, ghost opacity, no shadow casting.
    const tokens2 = new Tokens()
    tokens2.setQualityLevel('low')
    tokens2.setSpecs([{ ...spec, hidden: true }], 0)
    const hiddenGroup = tokens2.group.children[0]
    const hiddenPlinth = hiddenGroup.children.find((c) => c.name === 'wall-fused-plinth') as THREE.Mesh
    expect(hiddenPlinth).toBeDefined()
    const mat = hiddenPlinth.material as THREE.MeshStandardMaterial
    expect(mat.transparent).toBe(true)
    expect(mat.opacity).toBeCloseTo(map3dData.tokens.ghostOpacity, 6)
    expect(hiddenPlinth.castShadow).toBe(false)
    tokens2.dispose()
  })

  it('round 6: disposes the plinth geometry and material with the token', () => {
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec], 0)
    const group = tokens.group.children[0]
    const plinth = group.children.find((c) => c.name === 'wall-fused-plinth') as THREE.Mesh
    const geom = plinth.geometry
    const mat = plinth.material as THREE.MeshStandardMaterial
    const geomSpy = vi.spyOn(geom, 'dispose')
    const matSpy = vi.spyOn(mat, 'dispose')
    tokens.dispose()
    expect(geomSpy).toHaveBeenCalled()
    expect(matSpy).toHaveBeenCalled()
  })

  it('round 6: darkens a fused card lower edge toward the ground shade and leaves other cards alone', () => {
    const shade = map3dData.tokens.cardGroundShade
    expect(shade.height).toBeGreaterThan(0)
    expect(shade.strength).toBeGreaterThan(0)
    // The shader text is compiled per material; the fused card's material carries the shade define.
    const { look, pieces } = reviewArena({ bossId: 'sun-eaters-husk' })
    const plan = makePlan(look)
    const boss = pieces.find((p) => p.kind === 'boss')!
    const [spec] = tokenSpecs([boss], plan, { dm: false })
    const [plainSpec] = tokenSpecs([{ ...boss, key: 'boss:plain', art: plainArt, y: 4 }], plan, { dm: false })
    const tokens = new Tokens()
    tokens.setQualityLevel('low')
    tokens.setSpecs([spec, plainSpec], 0)
    const group = tokens.group.children.find((g) => g.children.some((c) => c.name === 'wall-fused-drum'))!
    const plainGroup = tokens.group.children.find((g) => g !== group)!
    const card = cardOf(group)
    const plainCard = cardOf(plainGroup)
    expect((card.material as THREE.MeshBasicMaterial).defines?.CARD_GROUND_SHADE).toBe('1')
    expect((plainCard.material as THREE.MeshBasicMaterial).defines?.CARD_GROUND_SHADE).toBeUndefined()
    tokens.dispose()
  })
})
