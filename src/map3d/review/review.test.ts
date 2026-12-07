import { describe, expect, it } from 'vitest'
import indexHtml from '../../../index.html?raw'
import viteConfig from '../../../vite.config.ts?raw'
import { reviewLook, type ReviewRoomOpts } from './room'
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

describe('REVIEW_SHOTS', () => {
  it('has unique ids and builds a matching look for every shot', () => {
    expect(REVIEW_SHOTS.length).toBeGreaterThan(0)
    const ids = new Set(REVIEW_SHOTS.map((s) => s.id))
    expect(ids.size).toBe(REVIEW_SHOTS.length)

    for (const shot of REVIEW_SHOTS) {
      const look = reviewLook(shot.room)
      expect(look.shape).toBe(shot.room.shape)
      expect(look.size).toBe(shot.room.size)
      expect(look.elevation).toBe(shot.room.elevation)
      expect(look.lighting).toBe(shot.room.lighting)
    }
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
