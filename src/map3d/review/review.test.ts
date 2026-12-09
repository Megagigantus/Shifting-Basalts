import { describe, expect, it } from 'vitest'
import indexHtml from '../../../index.html?raw'
import viteConfig from '../../../vite.config.ts?raw'
import arenaData from '../../data/arenas.json'
import { arenaHasPhase2 } from '../../rules/battleMap'
import { makePlan } from '../plan/layout'
import { buildArenaDecor } from '../scene/arenaDecor'
import { standeeLayout } from '../scene/standees'
import { tokenSpecs } from '../scene/tokens'
import { reviewArena, reviewLook, type ReviewRoomOpts } from './room'
import { REVIEW_SHOTS } from './shots'

const sourceFiles = import.meta.glob<string>('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const IMPORT_SPEC_RE = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g

describe('reviewLook', () => {
  it('is deterministic and honors all room overrides', () => {
    const opts: ReviewRoomOpts = {
      seed: 42,
      floor: 4,
      shape: 'hex-hall',
      size: 'large',
      elevation: 3,
      lighting: 'golden-light',
      terrain: ['low-columns', 'shrine-to-thils'],
      objects: [
        { art: 'darkness', x: 2, y: 3, w: 2, h: 2 },
        { art: 'brazier', x: 5, y: 6 },
      ],
    }

    const a = reviewLook(opts)
    const b = reviewLook(opts)
    expect(a).toEqual(b)

    expect(a.shape).toBe('hex-hall')
    expect(a.size).toBe('large')
    expect(a.elevation).toBe(3)
    expect(a.lighting).toBe('golden-light')
    expect(a.floor).toBe(4)

    const terrainIds = a.structure.filter((s) => s.kind === 'terrain').map((s) => s.id)
    expect(terrainIds).toContain('low-columns')
    expect(terrainIds).toContain('shrine-to-thils')

    const objects = a.structure.filter((s) => s.kind === 'object')
    expect(objects).toContainEqual({ kind: 'object', id: 'darkness', x: 2, y: 3, w: 2, h: 2 })
    expect(objects).toContainEqual({ kind: 'object', id: 'brazier', x: 5, y: 6, w: 1, h: 1 })
  })

  it('throws on invalid room options', () => {
    const base: ReviewRoomOpts = {
      seed: 1,
      floor: 1,
      shape: 'column-forest',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
    }
    expect(() => reviewLook({ ...base, shape: 'not-a-shape' })).toThrow()
    expect(() => reviewLook({ ...base, lighting: 'not-a-light' })).toThrow()
    expect(() => reviewLook({ ...base, size: 'giant' })).toThrow()
    expect(() => reviewLook({ ...base, elevation: 5 })).toThrow()
    expect(() => reviewLook({ ...base, terrain: ['unknown-terrain'] })).toThrow()
    expect(() => reviewLook({ ...base, objects: [{ art: 'unknown-art', x: 1, y: 1 }] })).toThrow()
  })
})

describe('reviewArena', () => {
  const arenaIds = Object.keys(arenaData.arenas)

  it('builds every arena in arenas.json with and without bloodied and drops secret areas', () => {
    expect(arenaIds.length).toBeGreaterThan(0)

    for (const bossId of arenaIds) {
      const normal = reviewArena({ bossId })
      expect(normal.look.arena).toBe(bossId)
      const normalBosses = normal.pieces.filter((p) => p.kind === 'boss')
      expect(normalBosses.length).toBeGreaterThan(0)
      expect(normalBosses.every((p) => p.state === null)).toBe(true)
      expect(normal.look.areas.some((a) => (a as { secret?: boolean }).secret)).toBe(false)

      const bloodied = reviewArena({ bossId, bloodied: true })
      expect(bloodied.look.arena).toBe(bossId)
      const bloodiedBosses = bloodied.pieces.filter((p) => p.kind === 'boss')
      expect(bloodiedBosses.length).toBeGreaterThan(0)
      expect(bloodiedBosses.every((p) => p.state === 'bloodied')).toBe(true)
      expect(bloodied.look.areas.some((a) => (a as { secret?: boolean }).secret)).toBe(false)
    }

    const vane = reviewArena({ bossId: 'general-vane' })
    expect(vane.look.areas.some((a) => a.kind === 'line')).toBe(false)
  })

  it('builds every arena look with no phase fields, and Bloodied looks show only phase 2 pieces', () => {
    for (const bossId of arenaIds) {
      const arena = arenaData.arenas[bossId as keyof typeof arenaData.arenas] as {
        objects: { art: string; phase?: number }[]
        areas: { phase?: number; secret?: boolean }[]
      }
      const normal = reviewArena({ bossId }).look
      const bloodied = reviewArena({ bossId, bloodied: true }).look

      for (const look of [normal, bloodied]) {
        expect(look.areas.some((a) => 'phase' in a)).toBe(false)
        expect(look.structure.some((p) => 'phase' in p)).toBe(false)
        expect(JSON.stringify(look)).not.toContain('"phase":1')
      }

      expect(normal.phase).toBeUndefined()
      expect(normal.structure).toHaveLength(arena.objects.filter((o) => o.phase !== 2).length)
      expect(normal.areas).toHaveLength(arena.areas.filter((a) => a.phase !== 2 && !a.secret).length)

      expect(bloodied.structure).toHaveLength(arena.objects.filter((o) => o.phase !== 1).length)
      expect(bloodied.areas).toHaveLength(arena.areas.filter((a) => a.phase !== 1 && !a.secret).length)
      expect(bloodied.phase).toBe(arenaHasPhase2(bossId) ? 2 : undefined)
    }

    expect(reviewArena({ bossId: 'sun-eaters-husk', bloodied: true }).look.structure.some((p) => p.id === 'brazier')).toBe(false)
    expect(reviewArena({ bossId: 'sun-eaters-husk' }).look.structure.some((p) => p.id === 'brazier')).toBe(true)
  })

  it('places the Tessellated Warden as size 2 at (6, 3)', () => {
    const { pieces } = reviewArena({ bossId: 'tessellated-warden' })
    const warden = pieces.find((p) => p.kind === 'boss')
    expect(warden).toBeDefined()
    expect(warden?.size).toBe(2)
    expect(warden?.x).toBe(6)
    expect(warden?.y).toBe(3)
  })

  it('swaps Kaelen and Vyr boss art with form: swap and rejects non-form bosses', () => {
    const base = reviewArena({ bossId: 'kaelen-and-vyr' })
    const swapped = reviewArena({ bossId: 'kaelen-and-vyr', form: 'swap' })
    expect(swapped.pieces[0].art).not.toBe(base.pieces[0].art)

    expect(() => reviewArena({ bossId: 'tessellated-warden', form: 'swap' })).toThrow()
  })

  it('builds every arena in phase 1 and when Bloodied through the plan, standees, tokens and decor without throwing', () => {
    for (const bossId of arenaIds) {
      for (const bloodied of [false, true]) {
        const { look, pieces } = reviewArena({ bossId, bloodied })
        const plan = makePlan(look)
        expect(() => standeeLayout(plan, look), `${bossId} standees bloodied=${bloodied}`).not.toThrow()
        const specs = tokenSpecs(pieces, plan, { dm: false })
        expect(specs.length, `${bossId} tokens bloodied=${bloodied}`).toBeGreaterThan(0)
        expect(() => buildArenaDecor(look, plan)?.dispose()).not.toThrow()
      }
    }
  })

  it('builds the Kaelen and Vyr arena with form: swap, Bloodied and in both forms', () => {
    const base = reviewArena({ bossId: 'kaelen-and-vyr' })
    for (const bloodied of [false, true]) {
      const swapped = reviewArena({ bossId: 'kaelen-and-vyr', form: 'swap', bloodied })
      expect(swapped.look.arena).toBe('kaelen-and-vyr')
      expect(swapped.pieces).toHaveLength(base.pieces.length)
      expect(swapped.pieces[0].key).toBe(base.pieces[0].key)
      expect(swapped.pieces[0].art).not.toBe(base.pieces[0].art)
      expect(tokenSpecs(swapped.pieces, makePlan(swapped.look), { dm: false })).toHaveLength(base.pieces.length)
    }
  })

  it('throws on unknown boss id or unknown enemy id', () => {
    expect(() => reviewArena({ bossId: 'not-a-boss' })).toThrow()
    expect(() =>
      reviewArena({ bossId: 'tessellated-warden', enemies: [{ id: 'not-an-enemy', x: 1, y: 1 }] }),
    ).toThrow()
  })
})

describe('REVIEW_SHOTS', () => {
  it('has unique ids and builds a matching look for every shot', () => {
    expect(REVIEW_SHOTS.length).toBeGreaterThan(0)
    const ids = new Set(REVIEW_SHOTS.map((s) => s.id))
    expect(ids.size).toBe(REVIEW_SHOTS.length)

    for (const shot of REVIEW_SHOTS) {
      expect(Boolean(shot.room) !== Boolean(shot.arena)).toBe(true)
      if (shot.room) {
        const look = reviewLook(shot.room)
        expect(look.shape).toBe(shot.room.shape)
        expect(look.size).toBe(shot.room.size)
        expect(look.elevation).toBe(shot.room.elevation)
        expect(look.lighting).toBe(shot.room.lighting)
      } else if (shot.arena) {
        const { look, pieces } = reviewArena(shot.arena)
        expect(look.arena).toBe(shot.arena.bossId)
        expect(pieces.some((p) => p.kind === 'boss')).toBe(true)
      }
    }
  })

  it('includes a blinkstalker enemy piece in R6', () => {
    const r6 = REVIEW_SHOTS.find((s) => s.id === 'r6')
    expect(r6?.arena).toBeDefined()
    const { pieces } = reviewArena(r6!.arena!)
    const enemies = pieces.filter((p) => p.kind === 'enemy')
    expect(enemies).toHaveLength(1)
    expect(enemies[0].creature).toBe('blinkstalker')
    expect(enemies[0].size).toBe(2)
  })

  it('builds R7 deterministically with both raised and pit areas', () => {
    const r7 = REVIEW_SHOTS.find((s) => s.id === 'r7')
    expect(r7?.arena).toBeDefined()
    const first = reviewArena(r7!.arena!)
    const second = reviewArena(r7!.arena!)
    expect(first.look).toEqual(second.look)
    expect(first.pieces).toEqual(second.pieces)
    expect(first.look.areas.some((a) => a.kind === 'raised')).toBe(true)
    expect(first.look.areas.some((a) => a.kind === 'pit')).toBe(true)
  })
})

describe('review harness production isolation', () => {
  it('is never imported outside src/map3d/review/ and is absent from index.html and vite.config.ts', () => {
    const entries = Object.entries(sourceFiles)
    expect(entries.length).toBeGreaterThan(0)

    for (const [path, code] of entries) {
      if (path.startsWith('/src/map3d/review/') || /\.test\.tsx?$/.test(path)) continue // tests may use review helpers; they never ship
      for (const match of code.matchAll(IMPORT_SPEC_RE)) {
        const spec = match[1]
        const touchesReview =
          spec.includes('map3d/review') || spec.includes('/review/') || spec.endsWith('/review')
        expect(touchesReview, `${path} imports review module "${spec}"`).toBe(false)
      }
    }

    expect(indexHtml).not.toContain('map3d-review')
    expect(viteConfig).not.toContain('map3d-review')
  })
})
