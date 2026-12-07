import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan, type Plan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { flavorLayout } from './flavorProps'
import flavorPropsText from './flavorProps.ts?raw'
import { TerrainProps, type PropSpec } from './props'

const FLOOR1_ALL_DRAWS = [0, 2, 4]
const FLOOR2_ALL_DRAWS = [0, 1, 2, 3, 5]
const FLOOR3_ALL_DRAWS = [0, 2, 3, 4, 5]
const FLOOR4_ALL_DRAWS = [1, 4, 5]

function makeFlavorRoom(
  seed: number,
  floor: number,
  flavor: number[],
  overrides: Partial<{ shape: string; size: string; elevation: number; terrain: string[] }> = {},
) {
  const look = reviewLook({
    seed,
    floor,
    shape: overrides.shape ?? 'hex-hall',
    size: overrides.size ?? 'medium',
    elevation: overrides.elevation ?? 2,
    lighting: 'dim-seam-light',
    terrain: overrides.terrain ?? ['broken-column-field', 'low-columns'],
    flavor,
  })
  return { look, plan: makePlan(look) }
}

function boxRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const hx = spec.size[0] * 0.5
  const hy = spec.size[1] * 0.5
  const hz = spec.size[2] * 0.5
  return [
    Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
    Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
    Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz,
  ]
}

function prismRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const r = spec.size[0] * 0.5
  const h = spec.size[1] * 0.5
  return [
    h * Math.abs(e[4]) + r * Math.hypot(e[0], e[8]),
    h * Math.abs(e[5]) + r * Math.hypot(e[1], e[9]),
    h * Math.abs(e[6]) + r * Math.hypot(e[2], e[10]),
  ]
}

function ellipsoidRotatedHalfExtents(spec: PropSpec): [number, number, number] {
  const m = new THREE.Matrix4().makeRotationFromEuler(
    new THREE.Euler(spec.rotation[0], spec.rotation[1], spec.rotation[2]),
  )
  const e = m.elements
  const hx = spec.size[0] * 0.5
  const hy = spec.size[1] * 0.5
  const hz = spec.size[2] * 0.5
  return [
    Math.hypot(e[0] * hx, e[4] * hy, e[8] * hz),
    Math.hypot(e[1] * hx, e[5] * hy, e[9] * hz),
    Math.hypot(e[2] * hx, e[6] * hy, e[10] * hz),
  ]
}

function specHalfExtents(spec: PropSpec): [number, number, number] {
  if (spec.shape === 'box') return boxRotatedHalfExtents(spec)
  if (spec.shape === 'ellipsoid') return ellipsoidRotatedHalfExtents(spec)
  if (spec.shape === 'cylinder' || spec.shape === 'ring' || spec.shape === 'cone' || spec.shape === 'disc') {
    return prismRotatedHalfExtents(spec)
  }
  return [spec.size[0] * 0.5, spec.size[1] * 0.5, spec.size[2] * 0.5]
}

function collectBlockedSquares(plan: Plan, look: ReturnType<typeof reviewLook>): Set<string> {
  const blocked = new Set<string>()
  for (const route of Object.values(plan.routes)) {
    for (const q of route) blocked.add(`${q.x},${q.y}`)
  }
  for (const piece of look.structure) {
    for (let dy = 0; dy < piece.h; dy++) {
      for (let dx = 0; dx < piece.w; dx++) {
        blocked.add(`${piece.x + dx},${piece.y + dy}`)
      }
    }
  }
  for (const exit of look.exits) blocked.add(`${exit.x},${exit.y}`)
  for (const door of plan.doors) blocked.add(`${door.x},${door.y}`)
  return blocked
}

function minWallFaceDist(plan: Plan, gx: number, gy: number, wx: number, wz: number): number {
  const half = plan.n / 2
  const cx = gx - half + 0.5
  const cz = gy - half + 0.5
  let best = Infinity
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    const nb = plan.sq[(gy + dy) * plan.n + (gx + dx)]
    if (!nb || (nb.kind !== 'wall' && !(nb.kind === 'block' && nb.wallish))) continue
    const dist = dx !== 0 ? 0.5 - (wx - cx) * dx : 0.5 - (wz - cz) * dy
    best = Math.min(best, dist)
  }
  return best
}

describe('flavorLayout', () => {
  it('is deterministic for the same inputs', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const f1 = makeFlavorRoom(seed, 1, FLOOR1_ALL_DRAWS)
      expect(flavorLayout(f1.plan, f1.look, f1.look.seed)).toEqual(
        flavorLayout(f1.plan, f1.look, f1.look.seed),
      )

      const f2 = makeFlavorRoom(seed, 2, FLOOR2_ALL_DRAWS)
      expect(flavorLayout(f2.plan, f2.look, f2.look.seed)).toEqual(
        flavorLayout(f2.plan, f2.look, f2.look.seed),
      )

      const f3 = makeFlavorRoom(seed, 3, FLOOR3_ALL_DRAWS)
      expect(flavorLayout(f3.plan, f3.look, f3.look.seed)).toEqual(
        flavorLayout(f3.plan, f3.look, f3.look.seed),
      )

      const f4 = makeFlavorRoom(seed, 4, FLOOR4_ALL_DRAWS)
      expect(flavorLayout(f4.plan, f4.look, f4.look.seed)).toEqual(
        flavorLayout(f4.plan, f4.look, f4.look.seed),
      )
    }
  })

  it('returns empty when nothing is rolled or only null/unknown kinds are rolled', () => {
    const empty = makeFlavorRoom(10, 1, [])
    expect(flavorLayout(empty.plan, empty.look, empty.look.seed)).toEqual([])

    const nullOnly1 = makeFlavorRoom(11, 1, [1, 3, 5])
    expect(flavorLayout(nullOnly1.plan, nullOnly1.look, nullOnly1.look.seed)).toEqual([])

    const nullOnly2 = makeFlavorRoom(12, 2, [4])
    expect(flavorLayout(nullOnly2.plan, nullOnly2.look, nullOnly2.look.seed)).toEqual([])

    const nullOnly3 = makeFlavorRoom(13, 3, [1])
    expect(flavorLayout(nullOnly3.plan, nullOnly3.look, nullOnly3.look.seed)).toEqual([])

    const nullOnly4 = makeFlavorRoom(14, 4, [0, 2, 3])
    expect(flavorLayout(nullOnly4.plan, nullOnly4.look, nullOnly4.look.seed)).toEqual([])

    const fakeLook = { ...empty.look, flavorFloor: 99, flavor: [0] }
    expect(flavorLayout(empty.plan, fakeLook, empty.look.seed)).toEqual([])
  })

  it('draws each floor 3 and 4 kind only when its index is rolled', () => {
    const floor3Kinds: [number, string][] = [
      [0, 'breathing-runes'],
      [2, 'hanging-glass'],
      [3, 'quantum-veins'],
      [4, 'riveted-struts'],
      [5, 'static-sparks'],
    ]
    for (const [idx, kind] of floor3Kinds) {
      const only = makeFlavorRoom(15, 3, [idx], { size: 'large' })
      const onlySpecs = flavorLayout(only.plan, only.look, only.look.seed)
      expect(onlySpecs.length).toBeGreaterThan(0)
      expect(onlySpecs.every((s) => s.id === kind)).toBe(true)

      const others = FLOOR3_ALL_DRAWS.filter((i) => i !== idx)
      const without = makeFlavorRoom(15, 3, others, { size: 'large' })
      const withoutSpecs = flavorLayout(without.plan, without.look, without.look.seed)
      expect(withoutSpecs.some((s) => s.id === kind)).toBe(false)
    }

    const floor4Kinds: [number, string][] = [
      [1, 'folding-flowers'],
      [4, 'ceiling-grass'],
      [5, 'peeling-meadow'],
    ]
    for (const [idx, kind] of floor4Kinds) {
      const only = makeFlavorRoom(16, 4, [idx], { size: 'large' })
      const onlySpecs = flavorLayout(only.plan, only.look, only.look.seed)
      expect(onlySpecs.length).toBeGreaterThan(0)
      expect(onlySpecs.every((s) => s.id === kind)).toBe(true)

      const others = FLOOR4_ALL_DRAWS.filter((i) => i !== idx)
      const without = makeFlavorRoom(16, 4, others, { size: 'large' })
      const withoutSpecs = flavorLayout(without.plan, without.look, without.look.seed)
      expect(withoutSpecs.some((s) => s.id === kind)).toBe(false)
    }
  })

  it('never uses Math.random', () => {
    expect(flavorPropsText).not.toMatch(/\bMath\.random\b/)
  })

  it('never sits on a route square, structure square, exit, void, pit, or wall, and keeps kinds on distinct squares', () => {
    const cases = [
      { seed: 20, floor: 1, flavor: FLOOR1_ALL_DRAWS, shape: 'hex-hall', elevation: 2 },
      { seed: 21, floor: 2, flavor: FLOOR2_ALL_DRAWS, shape: 'hex-hall', elevation: 4 },
      { seed: 22, floor: 1, flavor: FLOOR1_ALL_DRAWS, shape: 'column-forest', elevation: 1 },
      { seed: 23, floor: 2, flavor: FLOOR2_ALL_DRAWS, shape: 'split-chamber', elevation: 3 },
      { seed: 24, floor: 2, flavor: FLOOR2_ALL_DRAWS, shape: 'switchback', elevation: 2 },
      { seed: 25, floor: 3, flavor: FLOOR3_ALL_DRAWS, shape: 'hex-hall', elevation: 2 },
      { seed: 26, floor: 3, flavor: FLOOR3_ALL_DRAWS, shape: 'column-forest', elevation: 3 },
      { seed: 27, floor: 4, flavor: FLOOR4_ALL_DRAWS, shape: 'hex-hall', elevation: 2 },
      { seed: 28, floor: 4, flavor: FLOOR4_ALL_DRAWS, shape: 'split-chamber', elevation: 4 },
    ]

    for (const c of cases) {
      const { look, plan } = makeFlavorRoom(c.seed, c.floor, c.flavor, {
        shape: c.shape,
        elevation: c.elevation,
      })
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      const blocked = collectBlockedSquares(plan, look)
      const kindsBySquare = new Map<string, string>()

      for (const spec of specs) {
        const [gx, gy] = spec.square
        const key = `${gx},${gy}`
        expect(blocked.has(key)).toBe(false)

        const sq = plan.sq[gy * plan.n + gx]
        expect(sq).toBeDefined()
        expect(sq.kind).toBe('floor')

        const prevKind = kindsBySquare.get(key)
        if (prevKind !== undefined) {
          expect(prevKind).toBe(spec.id)
        } else {
          kindsBySquare.set(key, spec.id)
        }
      }
    }
  })

  it('keeps each kind inside the room and floor props under 0.25 tall', () => {
    const floorKinds = new Set([
      'wax-flowers',
      'chalk-arrows',
      'swallowed-placard',
      'survey-beacon',
      'abandoned-gear',
      'breathing-runes',
      'folding-flowers',
    ])

    for (const [floor, flavor] of [
      [1, FLOOR1_ALL_DRAWS],
      [2, FLOOR2_ALL_DRAWS],
      [3, FLOOR3_ALL_DRAWS],
      [4, FLOOR4_ALL_DRAWS],
    ] as const) {
      for (let seed = 30; seed <= 34; seed++) {
        const { look, plan } = makeFlavorRoom(seed, floor, flavor)
        const specs = flavorLayout(plan, look, look.seed)
        const half = plan.n / 2

        for (const spec of specs) {
          const [hx, hy, hz] = specHalfExtents(spec)
          expect(spec.centre[0] - hx).toBeGreaterThanOrEqual(-half - 1e-6)
          expect(spec.centre[0] + hx).toBeLessThanOrEqual(half + 1e-6)
          expect(spec.centre[2] - hz).toBeGreaterThanOrEqual(-half - 1e-6)
          expect(spec.centre[2] + hz).toBeLessThanOrEqual(half + 1e-6)

          if (spec.id !== 'swallowed-placard') {
            const [gx, gy] = spec.square
            const cx = gx - half + 0.5
            const cz = gy - half + 0.5
            expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
            expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
          }

          if (floorKinds.has(spec.id)) {
            const [gx, gy] = spec.square
            const sq = plan.sq[gy * plan.n + gx]
            expect(spec.centre[1] + hy - sq.h).toBeLessThan(0.25)
          }
        }
      }
    }
  })

  it('places wax-flowers on 4 to 6 squares with low drips and flowers under 0.03 tall', () => {
    for (let seed = 40; seed <= 44; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 1, [0], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const squares = new Set(specs.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBeGreaterThanOrEqual(4)
      expect(squares.size).toBeLessThanOrEqual(6)

      const wax = specs.filter((s) => s.material === 'wax')
      const flowers = specs.filter((s) => s.material === 'flower')
      expect(wax.length).toBeGreaterThanOrEqual(squares.size * 2)
      expect(flowers.length).toBeGreaterThanOrEqual(squares.size * 2)

      for (const spec of specs) {
        expect(spec.id).toBe('wax-flowers')
        expect(spec.size[1]).toBeLessThan(0.03)
      }
    }
  })

  it('places 3 to 5 hand-drawn chalk-arrows lifted above floorJitter with multi-segment shafts, uneven heads, and >= 45 deg separation', () => {
    const floorJitter = map3dData.heights.floorJitter
    const cfg = map3dData.flavorProps['chalk-arrows']
    for (let seed = 50; seed <= 55; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 1, [2], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const shafts = specs.filter((s) => s.part === 'chalk-shaft')
      const heads = specs.filter((s) => s.part === 'chalk-head')

      const bySquare = new Map<string, { shafts: PropSpec[]; heads: PropSpec[] }>()
      for (const s of shafts) {
        const k = `${s.square[0]},${s.square[1]}`
        const entry = bySquare.get(k) ?? { shafts: [], heads: [] }
        entry.shafts.push(s)
        bySquare.set(k, entry)
      }
      for (const h of heads) {
        const k = `${h.square[0]},${h.square[1]}`
        const entry = bySquare.get(k) ?? { shafts: [], heads: [] }
        entry.heads.push(h)
        bySquare.set(k, entry)
      }

      expect(bySquare.size).toBeGreaterThanOrEqual(3)
      expect(bySquare.size).toBeLessThanOrEqual(5)

      const dirs: number[] = []
      const widths = new Set<number>()
      for (const { shafts: sqShafts, heads: sqHeads } of bySquare.values()) {
        expect(sqShafts.length).toBeGreaterThanOrEqual(2)
        expect(sqShafts.length).toBeLessThanOrEqual(cfg.shaftSegments[1])
        expect(sqHeads).toHaveLength(2)
        expect(Math.abs(sqHeads[0].size[0] - sqHeads[1].size[0])).toBeGreaterThan(1e-3)

        let sumX = 0
        let sumZ = 0
        for (const s of [...sqShafts, ...sqHeads]) {
          const [gx, gy] = s.square
          const sq = plan.sq[gy * plan.n + gx]
          expect(s.material).toBe('chalk')
          expect(s.centre[1]).toBeGreaterThan(sq.h + floorJitter)
          expect(s.size[2]).toBeGreaterThanOrEqual(cfg.lineWidth[0] - 1e-6)
          expect(s.size[2]).toBeLessThanOrEqual(cfg.lineWidth[1] + 1e-6)
          widths.add(Number(s.size[2].toFixed(4)))
        }
        for (const s of sqShafts) {
          const a = -s.rotation[1]
          sumX += Math.cos(a) * s.size[0]
          sumZ += Math.sin(a) * s.size[0]
        }
        dirs.push(((Math.atan2(sumZ, sumX) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2))
      }

      expect(widths.size).toBeGreaterThan(1)
      for (let i = 0; i < dirs.length; i++) {
        for (let j = i + 1; j < dirs.length; j++) {
          const raw = Math.abs(dirs[i] - dirs[j]) % (Math.PI * 2)
          const deg = (Math.min(raw, Math.PI * 2 - raw) * 180) / Math.PI
          expect(deg).toBeGreaterThanOrEqual(45 - 1e-4)
        }
      }
    }
  })

  it('places one tilted swallowed-placard half sunk into wall and floor with inset and 3 to 5 raised strokes', () => {
    for (let seed = 60; seed <= 64; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 1, [4])
      const specs = flavorLayout(plan, look, look.seed)
      const placards = specs.filter((s) => s.part === 'placard')
      const insets = specs.filter((s) => s.part === 'placard-inset')
      const strokes = specs.filter((s) => s.part === 'placard-stroke')

      expect(placards).toHaveLength(1)
      expect(insets).toHaveLength(1)
      expect(strokes.length).toBeGreaterThanOrEqual(3)
      expect(strokes.length).toBeLessThanOrEqual(5)

      const p = placards[0]
      const [gx, gy] = p.square
      const sq = plan.sq[gy * plan.n + gx]
      const [hx, hy, hz] = specHalfExtents(p)
      const half = plan.n / 2

      // Sunk into the floor (bottom below sq.h) and top still under 0.25.
      expect(p.centre[1] - hy).toBeLessThan(sq.h)
      expect(p.centre[1] + hy - sq.h).toBeLessThan(0.25)

      // Part of it extends across the wall face into the wall square (|coord| > half - 1).
      const maxAbsXZ = Math.max(
        Math.abs(p.centre[0] - hx),
        Math.abs(p.centre[0] + hx),
        Math.abs(p.centre[2] - hz),
        Math.abs(p.centre[2] + hz),
      )
      expect(maxAbsXZ).toBeGreaterThan(half - 1)
      expect(maxAbsXZ).toBeLessThan(half)
    }
  })

  it('places one leaning survey-beacon with two brass bands, dent ring, beacon-lens, and cyan point light', () => {
    for (let seed = 70; seed <= 74; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [0])
      const specs = flavorLayout(plan, look, look.seed)
      const bodies = specs.filter((s) => s.part === 'beacon-body')
      const bands = specs.filter((s) => s.part === 'beacon-band' && s.material === 'brass')
      const dents = specs.filter((s) => s.part === 'beacon-dent' && s.shape === 'ring')
      const lenses = specs.filter((s) => s.part === 'beacon-lens' && s.material === 'beaconLens')
      const lights = specs.filter((s) => s.shape === 'light')

      expect(bodies).toHaveLength(2)
      expect(bands).toHaveLength(2)
      expect(dents).toHaveLength(1)
      expect(lenses).toHaveLength(1)
      expect(lights).toHaveLength(1)

      const m = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(lenses[0].rotation[0], lenses[0].rotation[1], lenses[0].rotation[2]),
      )
      const leanDeg = (Math.acos(Math.min(1, Math.max(-1, m.elements[5]))) * 180) / Math.PI
      expect(leanDeg).toBeGreaterThanOrEqual(10 - 1e-4)
      expect(leanDeg).toBeLessThanOrEqual(20 + 1e-4)
      expect(lenses[0].glow).toBeCloseTo(map3dData.flavorProps['survey-beacon'].lensGlow, 6)
      expect(lenses[0].noGBuffer).toBe(true)
    }
  })

  it('places a lodge-tag on a wall face at 1.1 to 1.4 above floor with iron nail and 2 or 3 strokes', () => {
    for (let seed = 80; seed <= 84; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [1])
      const specs = flavorLayout(plan, look, look.seed)
      const tags = specs.filter((s) => s.part === 'lodge-tag' && s.material === 'paper')
      const nails = specs.filter((s) => s.part === 'tag-nail')
      const strokes = specs.filter((s) => s.part === 'tag-stroke' && s.material === 'paper')

      expect(tags).toHaveLength(1)
      expect(nails).toHaveLength(1)
      expect(strokes.length).toBeGreaterThanOrEqual(2)
      expect(strokes.length).toBeLessThanOrEqual(3)

      const tag = tags[0]
      const [gx, gy] = tag.square
      const sq = plan.sq[gy * plan.n + gx]
      expect(tag.centre[1] - sq.h).toBeGreaterThanOrEqual(1.1 - 1e-6)
      expect(tag.centre[1] - sq.h).toBeLessThanOrEqual(1.4 + 1e-6)
      expect(Math.abs(tag.rotation[0]) + Math.abs(tag.rotation[2])).toBeGreaterThan(0.01)
    }
  })

  it('places a static ~0.55 tall flickering-strider within 0.2 of a wall face in faint translucent stride colour with strider-body parts', () => {
    for (let seed = 90; seed <= 94; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [2])
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs).toHaveLength(6)

      let minY = Infinity
      let maxY = -Infinity
      const [gx, gy] = specs[0].square
      const sq = plan.sq[gy * plan.n + gx]

      const wallDist = minWallFaceDist(plan, gx, gy, specs[0].centre[0], specs[0].centre[2])
      expect(wallDist).toBeLessThanOrEqual(0.2 + 1e-6)

      for (const spec of specs) {
        expect(spec.id).toBe('flickering-strider')
        expect(spec.part).toBe('strider-body')
        expect(spec.shape).toBe('ellipsoid')
        expect(spec.material).toBe('stride')
        expect(spec.opacity).toBeGreaterThan(0)
        expect(spec.opacity).toBeLessThanOrEqual(0.25)
        expect(spec.noGBuffer).toBe(true)

        const [, hy] = specHalfExtents(spec)
        minY = Math.min(minY, spec.centre[1] - hy)
        maxY = Math.max(maxY, spec.centre[1] + hy)
      }

      expect(minY).toBeGreaterThanOrEqual(sq.h - 0.01)
      expect(maxY - sq.h).toBeGreaterThanOrEqual(0.5)
      expect(maxY - sq.h).toBeLessThanOrEqual(0.6)
    }
  })

  it('spreads abandoned-gear over 2 or 3 squares with cracked lantern, blanket bedroll, one boot, and no canvas or rope', () => {
    for (let seed = 100; seed <= 105; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [3], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const squares = new Set(specs.map((s) => `${s.square[0]},${s.square[1]}`))

      expect(squares.size).toBeGreaterThanOrEqual(2)
      expect(squares.size).toBeLessThanOrEqual(3)

      expect(specs.some((s) => s.material === 'canvas')).toBe(false)
      expect(specs.some((s) => s.material === 'rope')).toBe(false)
      expect(specs.filter((s) => s.material === 'lanternGlass')).toHaveLength(1)
      expect(specs.filter((s) => s.part === 'lantern-crack')).toHaveLength(1)
      expect(specs.filter((s) => s.part === 'bedroll' && s.material === 'blanket')).toHaveLength(1)
      expect(specs.filter((s) => s.part === 'bedroll-strap' && s.material === 'leather')).toHaveLength(2)
      expect(specs.filter((s) => s.part === 'boot-shaft' && s.material === 'leather')).toHaveLength(1)
    }
  })

  it('places 3 to 5 scratched-tallies groups with an incomplete last group between 0.6 and 1.2 above floor', () => {
    const gap = map3dData.flavorProps['scratched-tallies'].groupGap
    for (let seed = 110; seed <= 115; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [5])
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      const [gx, gy] = specs[0].square
      const sq = plan.sq[gy * plan.n + gx]
      const half = plan.n / 2
      const cx = gx - half + 0.5
      const cz = gy - half + 0.5

      const marks = specs.filter((s) => s.part === 'tally-mark')
      const slashes = specs.filter((s) => s.part === 'tally-slash')
      expect(slashes.length).toBeGreaterThanOrEqual(2)
      expect(slashes.length).toBeLessThanOrEqual(4)

      // Determine wall tangent axis from which face the tallies sit near.
      const spanX = Math.max(...marks.map((m) => m.centre[0])) - Math.min(...marks.map((m) => m.centre[0]))
      const spanZ = Math.max(...marks.map((m) => m.centre[2])) - Math.min(...marks.map((m) => m.centre[2]))
      const alongCoord = (s: PropSpec) => (spanX >= spanZ ? s.centre[0] - cx : s.centre[2] - cz)

      const sortedMarks = [...marks].sort((a, b) => alongCoord(a) - alongCoord(b))
      const groups: PropSpec[][] = []
      for (const m of sortedMarks) {
        const last = groups[groups.length - 1]
        if (!last || Math.abs(alongCoord(m) - alongCoord(last[last.length - 1])) > gap * 0.7) {
          groups.push([m])
        } else {
          last.push(m)
        }
      }

      expect(groups.length).toBe(slashes.length + 1)
      expect(groups.length).toBeGreaterThanOrEqual(3)
      expect(groups.length).toBeLessThanOrEqual(5)

      // Sorting along the wall axis can reverse the order, so the unfinished group sits at one end.
      if (groups[0].length < 4) groups.reverse()
      for (let g = 0; g < groups.length - 1; g++) {
        expect(groups[g]).toHaveLength(4)
      }
      const lastGroup = groups[groups.length - 1]
      expect(lastGroup.length).toBeGreaterThanOrEqual(1)
      expect(lastGroup.length).toBeLessThan(4)

      for (const spec of specs) {
        expect(spec.material).toBe('scratch')
        const [, hy] = specHalfExtents(spec)
        expect(spec.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(0.6 - 1e-6)
        expect(spec.centre[1] + hy - sq.h).toBeLessThanOrEqual(1.2 + 1e-6)
      }
    }
  })

  it('builds TerrainProps meshes and lights cleanly for floor 1 [0, 2, 4] and floor 2 [0, 1, 2, 3, 5] review rooms', () => {
    for (const [floor, flavor] of [
      [1, [0, 2, 4]],
      [2, [0, 1, 2, 3, 5]],
    ] as const) {
      const { look, plan } = makeFlavorRoom(120 + floor, floor, [...flavor], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      const props = new TerrainProps(specs)
      expect(props.group.children).toHaveLength(specs.length)

      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i]
        const child = props.group.children[i]
        if (spec.shape === 'light') {
          expect(child).toBeInstanceOf(THREE.PointLight)
          expect((child as THREE.PointLight).castShadow).toBe(false)
          continue
        }

        const mesh = child as THREE.Mesh
        expect(mesh).toBeInstanceOf(THREE.Mesh)
        if (spec.material === 'beaconLens') {
          expect(mesh.userData.noGBuffer).toBe(true)
          expect(mesh.castShadow).toBe(false)
        } else if (spec.id === 'flickering-strider') {
          const mat = mesh.material as THREE.MeshStandardMaterial
          expect(mat.transparent).toBe(true)
          expect(mat.depthWrite).toBe(false)
          expect(mat.opacity).toBeLessThanOrEqual(0.25)
          expect(mat.opacity).toBeCloseTo(map3dData.flavorProps['flickering-strider'].opacity, 6)
          expect(mat.color.b).toBeGreaterThan(mat.color.r)
          expect(mat.emissive.b).toBeGreaterThan(mat.emissive.r)
          expect(mesh.userData.noGBuffer).toBe(true)
          expect(mesh.castShadow).toBe(false)
          expect(mesh.receiveShadow).toBe(false)
        }
      }

      props.dispose()
      expect(props.group.children).toHaveLength(0)
    }
  })

  it('places 3 to 5 breathing-runes glyph groups with 2 to 4 strokes, soft pale gold glow, noGBuffer, and 1 to 3 short local veins per glyph', () => {
    const floorJitter = map3dData.heights.floorJitter
    const brCfg = map3dData.flavorProps['breathing-runes']
    expect('linkedGlyphs' in brCfg).toBe(false)

    for (let seed = 130; seed <= 135; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 3, [0], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const glyphs = specs.filter((s) => s.shape === 'glyph')
      const veins = specs.filter((s) => s.shape === 'box')
      const half = plan.n / 2

      const routeSquares = new Set<string>()
      for (const route of Object.values(plan.routes)) {
        for (const q of route) routeSquares.add(`${q.x},${q.y}`)
      }

      expect(glyphs.length).toBeGreaterThanOrEqual(3)
      expect(glyphs.length).toBeLessThanOrEqual(5)
      expect(veins.length).toBeGreaterThanOrEqual(glyphs.length)

      for (const g of glyphs) {
        expect(g.id).toBe('breathing-runes')
        expect(g.part).toBe('rune-breath')
        expect(g.material).toBe('rune')
        expect(g.noGBuffer).toBe(true)
        expect(g.glow).toBeCloseTo(brCfg.glow, 6)
        expect(g.strokes?.length ?? 0).toBeGreaterThanOrEqual(2)
        expect(g.strokes?.length ?? 0).toBeLessThanOrEqual(4)
        const [gx, gy] = g.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5
        expect(routeSquares.has(`${gx},${gy}`)).toBe(false)
        expect(minWallFaceDist(plan, gx, gy, cx, cz)).toBeLessThan(Infinity)
        expect(g.centre[1]).toBeGreaterThan(plan.sq[gy * plan.n + gx].h + floorJitter)

        const qGlyph = new THREE.Quaternion().setFromEuler(new THREE.Euler(g.rotation[0], g.rotation[1], g.rotation[2]))
        for (const stroke of g.strokes ?? []) {
          const offset = new THREE.Vector3(...stroke.offset).applyQuaternion(qGlyph)
          const qStroke = qGlyph
            .clone()
            .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...stroke.rotation)))
          const e = new THREE.Euler().setFromQuaternion(qStroke, 'XYZ')
          const [shx, , shz] = boxRotatedHalfExtents({
            ...g,
            size: stroke.size,
            rotation: [e.x, e.y, e.z],
          })
          expect(Math.abs(g.centre[0] + offset.x - cx) + shx).toBeLessThanOrEqual(0.5 + 1e-6)
          expect(Math.abs(g.centre[2] + offset.z - cz) + shz).toBeLessThanOrEqual(0.5 + 1e-6)
        }

        const sqVeins = veins.filter((v) => v.square[0] === gx && v.square[1] === gy)
        expect(sqVeins.length).toBeGreaterThanOrEqual(1)
        expect(sqVeins.length).toBeLessThanOrEqual(3)
      }

      for (const v of veins) {
        expect(v.part).toBe('rune-breath')
        expect(v.material).toBe('rune')
        expect(v.noGBuffer).toBe(true)
        expect(v.size[0]).toBeLessThanOrEqual(0.35 + 1e-6)
        const [gx, gy] = v.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5
        expect(routeSquares.has(`${gx},${gy}`)).toBe(false)
        expect(v.centre[1]).toBeGreaterThan(plan.sq[gy * plan.n + gx].h + floorJitter)
        const [hx, , hz] = specHalfExtents(v)
        expect(Math.abs(v.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(Math.abs(v.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
      }
    }
  })

  it('places 4 to 7 hanging-glass shards in [0.9, 1.6] above floor over 1 or 2 squares', () => {
    for (let seed = 140; seed <= 145; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 3, [2], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThanOrEqual(4)
      expect(specs.length).toBeLessThanOrEqual(7)

      const squares = new Set(specs.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBeGreaterThanOrEqual(1)
      expect(squares.size).toBeLessThanOrEqual(2)

      for (const spec of specs) {
        expect(spec.id).toBe('hanging-glass')
        expect(spec.part).toBe('glass-turn')
        expect(spec.material).toBe('glass')
        expect(spec.size[1]).toBeGreaterThanOrEqual(0.08 - 1e-6)
        expect(spec.size[1]).toBeLessThanOrEqual(0.16 + 1e-6)

        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const [, hy] = specHalfExtents(spec)
        expect(spec.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(0.9 - 1e-6)
        expect(spec.centre[1] + hy - sq.h).toBeLessThanOrEqual(1.6 + 1e-6)
      }
    }
  })

  it('places quantum-veins on 2 or 3 wall faces with 3 to 6 strips and faceted crystal nubs', () => {
    for (let seed = 150; seed <= 155; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 3, [3], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const squares = new Set(specs.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBeGreaterThanOrEqual(2)
      expect(squares.size).toBeLessThanOrEqual(3)

      const nubs = specs.filter((s) => s.shape === 'hexPrism' || s.shape === 'octPrism')
      expect(nubs.length).toBeGreaterThanOrEqual(squares.size * 2)

      for (const key of squares) {
        const [gx, gy] = key.split(',').map(Number)
        const sq = plan.sq[gy * plan.n + gx]
        const strips = specs.filter((s) => s.square[0] === gx && s.square[1] === gy && s.part === 'quantum-vein')
        expect(strips.length).toBeGreaterThanOrEqual(3)
        expect(strips.length).toBeLessThanOrEqual(6)

        for (const s of strips) {
          expect(s.material).toBe('quantum')
          expect(s.centre[1] - sq.h).toBeGreaterThanOrEqual(0.28)
          expect(s.centre[1] - sq.h).toBeLessThanOrEqual(1.82)
        }
      }

      for (const nub of nubs) {
        expect(nub.material).toBe('quantum')
        expect(nub.size[0]).toBeGreaterThanOrEqual(0.02 - 1e-6)
        expect(nub.size[0]).toBeLessThanOrEqual(0.04 + 1e-6)
      }
    }
  })

  it('places riveted-struts on 1 or 2 wall faces with brass rivets, missing rivets, wear patches, and abstract schematics', () => {
    const rivetRows = map3dData.flavorProps['riveted-struts'].rivetRows
    for (let seed = 160; seed <= 165; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 3, [4], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const plates = specs.filter((s) => s.part === 'strut-plate')
      expect(plates.length).toBeGreaterThanOrEqual(1)
      expect(plates.length).toBeLessThanOrEqual(2)

      for (const plate of plates) {
        expect(plate.size[0]).toBeCloseTo(0.18, 4)
        expect(plate.size[1]).toBeCloseTo(1.6, 4)

        const [gx, gy] = plate.square
        const faceSpecs = specs.filter((s) => s.square[0] === gx && s.square[1] === gy)
        const rivets = faceSpecs.filter((s) => s.part === 'strut-rivet' && s.material === 'brass')
        const patches = faceSpecs.filter((s) => s.part === 'strut-patch')
        const schematics = faceSpecs.filter((s) => s.part === 'strut-schematic')

        expect(rivets.length).toBeGreaterThan(0)
        expect(rivets.length).toBeLessThan(rivetRows * 2)
        expect(patches.length).toBeGreaterThanOrEqual(2)
        expect(schematics.some((s) => s.shape === 'ring')).toBe(true)
        expect(schematics.some((s) => s.shape === 'box')).toBe(true)
        expect(schematics.every((s) => s.noGBuffer === true)).toBe(true)
      }
    }
  })

  it('places 4 to 8 glowing static-sparks in [0.05, 0.6] with one faint violet-blue point light', () => {
    for (let seed = 170; seed <= 175; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 3, [5], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const sparks = specs.filter((s) => s.part === 'spark')
      const lights = specs.filter((s) => s.shape === 'light')

      expect(sparks.length).toBeGreaterThanOrEqual(4)
      expect(sparks.length).toBeLessThanOrEqual(8)
      expect(lights).toHaveLength(1)

      for (const spark of sparks) {
        expect(spark.noGBuffer).toBe(true)
        const [gx, gy] = spark.square
        const sq = plan.sq[gy * plan.n + gx]
        const [, hy] = specHalfExtents(spark)
        expect(spark.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(0.05 - 1e-6)
        expect(spark.centre[1] + hy - sq.h).toBeLessThanOrEqual(0.6 + 1e-6)
      }
    }
  })

  it('places folding-flowers on 4 to 6 squares under 0.08 tall with 4 or 5 petals each', () => {
    for (let seed = 180; seed <= 185; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 4, [1], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const squares = new Set(specs.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBeGreaterThanOrEqual(4)
      expect(squares.size).toBeLessThanOrEqual(6)

      const stems = specs.filter((s) => s.part === 'flower-stem')
      const petals = specs.filter((s) => s.part === 'flower-petal')
      expect(stems.length).toBeGreaterThanOrEqual(squares.size)

      for (const key of squares) {
        const [gx, gy] = key.split(',').map(Number)
        const sq = plan.sq[gy * plan.n + gx]
        const sqStems = stems.filter((s) => s.square[0] === gx && s.square[1] === gy)
        const sqPetals = petals.filter((s) => s.square[0] === gx && s.square[1] === gy)

        const counts = new Map<PropSpec, number>(sqStems.map((st) => [st, 0]))
        for (const p of sqPetals) {
          let best = sqStems[0]
          let bestDist = Infinity
          for (const st of sqStems) {
            const d = Math.hypot(p.centre[0] - st.centre[0], p.centre[2] - st.centre[2])
            if (d < bestDist) {
              bestDist = d
              best = st
            }
          }
          counts.set(best, (counts.get(best) ?? 0) + 1)
        }

        for (const count of counts.values()) {
          expect(count).toBeGreaterThanOrEqual(4)
          expect(count).toBeLessThanOrEqual(5)
        }

        for (const spec of [...sqStems, ...sqPetals]) {
          const [, hy] = specHalfExtents(spec)
          expect(spec.centre[1] + hy - sq.h).toBeLessThan(0.08)
        }
      }
    }
  })

  it('places ceiling-grass over 2 or 3 squares with small dark root mats, 30 to 44 long blades never below 2.0, and 6 to 12 dew drops in [0.3, 1.8]', () => {
    const cfg = map3dData.flavorProps['ceiling-grass']
    expect(cfg.blades[0]).toBeGreaterThanOrEqual(30)
    expect(cfg.blades[1]).toBeLessThanOrEqual(44)
    expect(cfg.bladeLength[0]).toBeGreaterThanOrEqual(0.5)
    expect(cfg.bladeLength[1]).toBeLessThanOrEqual(1.0)
    expect(Math.max(...map3dData.propMaterials.rootMat)).toBeLessThan(0.25)

    for (let seed = 190; seed <= 195; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 4, [4], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const grassAndRoots = specs.filter((s) => s.part === 'root-mat' || s.part === 'grass-blade')
      const blades = specs.filter((s) => s.part === 'grass-blade')
      const roots = specs.filter((s) => s.part === 'root-mat')
      const dew = specs.filter((s) => s.part === 'dew')

      const squares = new Set(grassAndRoots.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBeGreaterThanOrEqual(2)
      expect(squares.size).toBeLessThanOrEqual(3)
      expect(dew.length).toBeGreaterThanOrEqual(6)
      expect(dew.length).toBeLessThanOrEqual(12)

      for (const key of squares) {
        const [gx, gy] = key.split(',').map(Number)
        const sqBlades = blades.filter((b) => b.square[0] === gx && b.square[1] === gy)
        expect(sqBlades.length).toBeGreaterThanOrEqual(cfg.blades[0])
        expect(sqBlades.length).toBeLessThanOrEqual(cfg.blades[1])
        for (const blade of sqBlades) {
          const pts = blade.points ?? []
          let arcLen = 0
          for (let k = 1; k < pts.length; k++) {
            arcLen += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2])
          }
          expect(arcLen).toBeGreaterThanOrEqual(cfg.bladeLength[0] - 1e-4)
          expect(arcLen).toBeLessThanOrEqual(cfg.bladeLength[1] + 1e-4)
        }
        const sqRoots = roots.filter((r) => r.square[0] === gx && r.square[1] === gy)
        for (const r of sqRoots) {
          expect(r.size[0]).toBeLessThanOrEqual(0.25)
          expect(r.size[2]).toBeLessThanOrEqual(0.25)
        }
      }

      for (const spec of grassAndRoots) {
        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const [, hy] = specHalfExtents(spec)
        expect(spec.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
        for (const pt of spec.points ?? []) {
          expect(pt[1] - sq.h).toBeGreaterThanOrEqual(cfg.lowest - 1e-6)
        }
      }

      for (const drop of dew) {
        expect(drop.material).toBe('dew')
        const [gx, gy] = drop.square
        const sq = plan.sq[gy * plan.n + gx]
        const [, hy] = specHalfExtents(drop)
        expect(drop.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(0.3 - 1e-6)
        expect(drop.centre[1] + hy - sq.h).toBeLessThanOrEqual(1.8 + 1e-6)
      }
    }
  })

  it('places one peeling-meadow panel at 0.4 to 1.1 with sun, hills, flowers, and 2 or 3 meadow-peel flaps', () => {
    for (let seed = 200; seed <= 205; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 4, [5], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const panels = specs.filter((s) => s.part === 'meadow-panel')
      const suns = specs.filter((s) => s.part === 'meadow-sun')
      const hills = specs.filter((s) => s.part === 'meadow-hill')
      const flowers = specs.filter((s) => s.part === 'meadow-flower')
      const peels = specs.filter((s) => s.part === 'meadow-peel')

      expect(panels).toHaveLength(1)
      expect(suns).toHaveLength(1)
      expect(hills.length).toBeGreaterThanOrEqual(2)
      expect(flowers.length).toBeGreaterThanOrEqual(4)
      expect(peels.length).toBeGreaterThanOrEqual(2)
      expect(peels.length).toBeLessThanOrEqual(3)

      const panel = panels[0]
      expect(panel.size[0]).toBeCloseTo(0.5, 4)
      expect(panel.size[1]).toBeCloseTo(0.7, 4)
      const [gx, gy] = panel.square
      const sq = plan.sq[gy * plan.n + gx]
      const [, hy] = specHalfExtents(panel)
      expect(panel.centre[1] - hy - sq.h).toBeGreaterThanOrEqual(0.4 - 1e-6)
      expect(panel.centre[1] + hy - sq.h).toBeLessThanOrEqual(1.1 + 1e-6)

      for (const spec of specs) {
        expect(spec.material).toBe('paint')
      }
    }
  })

  it('builds TerrainProps meshes and lights cleanly for floor 3 [0, 2, 3, 4, 5] and floor 4 [1, 4, 5] review rooms', () => {
    for (const [floor, flavor] of [
      [3, [0, 2, 3, 4, 5]],
      [4, [1, 4, 5]],
    ] as const) {
      const { look, plan } = makeFlavorRoom(210 + floor, floor, [...flavor], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      const props = new TerrainProps(specs)
      expect(props.group.children).toHaveLength(specs.length)

      for (let i = 0; i < specs.length; i++) {
        const spec = specs[i]
        const child = props.group.children[i]
        if (spec.shape === 'light') {
          expect(child).toBeInstanceOf(THREE.PointLight)
          expect((child as THREE.PointLight).castShadow).toBe(false)
          continue
        }
        if (spec.shape === 'glyph') {
          expect(child).toBeInstanceOf(THREE.Group)
          expect(child.userData.noGBuffer).toBe(true)
          continue
        }

        const mesh = child as THREE.Mesh
        expect(mesh).toBeInstanceOf(THREE.Mesh)
        if (spec.noGBuffer) {
          expect(mesh.userData.noGBuffer).toBe(true)
          expect(mesh.castShadow).toBe(false)
        }
      }

      props.dispose()
      expect(props.group.children).toHaveLength(0)
    }
  })

  it('animates all 8 rolled flavor prop kinds deterministically and keeps t=0 poses sensible', () => {
    const buildProps = (floor: number, idx: number, seed = 220) => {
      const { look, plan } = makeFlavorRoom(seed, floor, [idx], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)
      return { plan, specs, props: new TerrainProps(specs) }
    }

    // 1. flickering-strider (floor 2, idx 2)
    {
      const cfg = map3dData.flavorProps['flickering-strider']
      const { specs, props } = buildProps(2, 2)
      const striderMeshes = specs
        .map((s, i) => ({ s, child: props.group.children[i] as THREE.Mesh }))
        .filter((e) => e.s.part === 'strider-body')
      expect(striderMeshes.length).toBe(6)

      expect(props.update(0)).toBe(true)
      const mat = striderMeshes[0].child.material as THREE.MeshStandardMaterial
      expect(mat.opacity).toBeCloseTo(cfg.opacity, 5)
      for (const { s, child } of striderMeshes) {
        expect(child.position.x).toBeCloseTo(s.centre[0], 6)
        expect(child.position.y).toBeCloseTo(s.centre[1], 6)
        expect(child.position.z).toBeCloseTo(s.centre[2], 6)
      }

      const tMove = cfg.animPeriod * 0.25
      expect(props.update(tMove)).toBe(true)
      const posAtMove = striderMeshes[0].child.position.clone()
      expect(posAtMove.distanceTo(new THREE.Vector3(...striderMeshes[0].s.centre))).toBeGreaterThan(0.01)
      expect(mat.opacity).toBeLessThanOrEqual(cfg.opacity + 1e-6)
      expect(mat.opacity).toBeGreaterThan(0)

      // Deterministic for same time
      expect(props.update(tMove)).toBe(true)
      expect(striderMeshes[0].child.position.x).toBeCloseTo(posAtMove.x, 6)
      expect(striderMeshes[0].child.position.z).toBeCloseTo(posAtMove.z, 6)

      // Invisible in the last 30% of the loop
      expect(props.update(cfg.animPeriod * 0.78)).toBe(true)
      expect(mat.opacity).toBeCloseTo(0, 5)

      props.dispose()
    }

    // 2. survey-beacon (floor 2, idx 0)
    {
      const cfg = map3dData.flavorProps['survey-beacon']
      const { specs, props } = buildProps(2, 0)
      const lensIdx = specs.findIndex((s) => s.part === 'beacon-lens')
      const lightIdx = specs.findIndex((s) => s.shape === 'light' && s.id === 'survey-beacon')
      const lensMat = (props.group.children[lensIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial
      const light = props.group.children[lightIdx] as THREE.PointLight

      expect(props.update(0)).toBe(true)
      const onEmissiveR = lensMat.emissive.g
      const onIntensity = light.intensity
      expect(onEmissiveR).toBeGreaterThan(0.1)
      expect(onIntensity).toBeCloseTo(cfg.lightIntensity, 5)

      const offStep = cfg.blinkPattern.indexOf(0)
      expect(offStep).toBeGreaterThan(0)
      expect(props.update((offStep + 0.5) * cfg.blinkStep)).toBe(true)
      expect(lensMat.emissive.g).toBeCloseTo(onEmissiveR * cfg.blinkOffFactor, 5)
      expect(light.intensity).toBeCloseTo(onIntensity * cfg.blinkOffFactor, 5)
      expect(light.intensity).toBeGreaterThan(0)

      expect(props.update(0)).toBe(true)
      expect(light.intensity).toBeCloseTo(onIntensity, 6)
      props.dispose()
    }

    // 3. breathing-runes (floor 3, idx 0)
    {
      const { specs, props } = buildProps(3, 0)
      const glyphIdx = specs.findIndex((s) => s.part === 'rune-breath' && s.shape === 'glyph')
      const veinIdx = specs.findIndex((s) => s.part === 'rune-breath' && s.shape === 'box')
      expect(glyphIdx).toBeGreaterThanOrEqual(0)
      expect(veinIdx).toBeGreaterThanOrEqual(0)
      const glyphGroup = props.group.children[glyphIdx] as THREE.Group
      const glyphMat = (glyphGroup.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial
      const veinMat = (props.group.children[veinIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial

      expect(props.update(0)).toBe(true)
      const g0 = glyphMat.emissive.r
      const v0 = veinMat.emissive.r
      expect(v0).not.toBeCloseTo(g0, 4)

      expect(props.update(1.25)).toBe(true)
      expect(glyphMat.emissive.r).not.toBeCloseTo(g0, 4)
      expect(props.update(0)).toBe(true)
      expect(glyphMat.emissive.r).toBeCloseTo(g0, 6)
      props.dispose()
    }

    // 4. hanging-glass (floor 3, idx 2)
    {
      const { specs, props } = buildProps(3, 2)
      const glassIdx = specs.findIndex((s) => s.part === 'glass-turn')
      const mesh = props.group.children[glassIdx] as THREE.Mesh
      expect(props.update(0)).toBe(true)
      const q0 = mesh.quaternion.clone()
      expect(props.update(2.0)).toBe(true)
      expect(mesh.quaternion.angleTo(q0)).toBeGreaterThan(0.1)
      expect(props.update(0)).toBe(true)
      expect(mesh.quaternion.angleTo(q0)).toBeLessThan(1e-5)
      props.dispose()
    }

    // 5. static-sparks (floor 3, idx 5)
    {
      const cfg = map3dData.flavorProps['static-sparks']
      const { specs, props } = buildProps(3, 5)
      const sparkMeshes = specs
        .map((s, i) => (s.part === 'spark' ? (props.group.children[i] as THREE.Mesh) : null))
        .filter((m): m is THREE.Mesh => m !== null)
      const lightIdx = specs.findIndex((s) => s.shape === 'light' && s.id === 'static-sparks')
      const light = props.group.children[lightIdx] as THREE.PointLight

      expect(props.update(0)).toBe(true)
      const vis0 = sparkMeshes.map((m) => m.visible)
      const int0 = light.intensity
      expect(int0).toBeLessThanOrEqual(cfg.lightIntensity + 1e-6)

      let foundDiff = false
      for (let slot = 1; slot <= 12; slot++) {
        expect(props.update((slot + 0.2) * cfg.sparkSlot)).toBe(true)
        if (sparkMeshes.some((m, idx) => m.visible !== vis0[idx])) {
          foundDiff = true
          break
        }
      }
      expect(foundDiff).toBe(true)

      expect(props.update(0.01)).toBe(true)
      expect(sparkMeshes.map((m) => m.visible)).toEqual(vis0)
      expect(light.intensity).toBeCloseTo(int0, 6)
      props.dispose()
    }

    // 6. ceiling-grass dew (floor 4, idx 4)
    {
      const cfg = map3dData.flavorProps['ceiling-grass']
      const { plan, specs, props } = buildProps(4, 4)
      const dewEntries = specs
        .map((s, i) => ({ s, mesh: props.group.children[i] as THREE.Mesh }))
        .filter((e) => e.s.part === 'dew')
      expect(dewEntries.length).toBeGreaterThan(0)

      expect(props.update(0)).toBe(true)
      const y0 = dewEntries[0].mesh.position.y
      expect(props.update(1.5)).toBe(true)
      expect(dewEntries[0].mesh.position.y).not.toBeCloseTo(y0, 4)

      for (let step = 0; step < 30; step++) {
        expect(props.update(step * 0.7)).toBe(true)
        for (const { s, mesh } of dewEntries) {
          const [gx, gy] = s.square
          const sq = plan.sq[gy * plan.n + gx]
          const hy = (s.size[1] * 0.5)
          expect(mesh.position.y - hy - sq.h).toBeGreaterThanOrEqual(cfg.dewHeight[0] - 1e-6)
          expect(mesh.position.y + hy - sq.h).toBeLessThanOrEqual(cfg.dewHeight[1] + 1e-6)
        }
      }
      expect(props.update(0)).toBe(true)
      expect(dewEntries[0].mesh.position.y).toBeCloseTo(y0, 6)
      props.dispose()
    }

    // 7. peeling-meadow (floor 4, idx 5)
    {
      const cfg = map3dData.flavorProps['peeling-meadow']
      const { specs, props } = buildProps(4, 5)
      const peelIdx = specs.findIndex((s) => s.part === 'meadow-peel')
      const mesh = props.group.children[peelIdx] as THREE.Mesh
      expect(props.update(0)).toBe(true)
      const q0 = mesh.quaternion.clone()
      expect(props.update(cfg.animPeriod * 0.25)).toBe(true)
      const diffQuarter = mesh.quaternion.angleTo(q0)
      expect(props.update(cfg.animPeriod * 0.5)).toBe(true)
      const diffHalf = mesh.quaternion.angleTo(q0)
      expect(Math.max(diffQuarter, diffHalf)).toBeGreaterThan(0.05)
      expect(props.update(0)).toBe(true)
      expect(mesh.quaternion.angleTo(q0)).toBeLessThan(1e-5)
      props.dispose()
    }

    // 8. folding-flowers (floor 4, idx 1)
    {
      const cfg = map3dData.flavorProps['folding-flowers']
      const { specs, props } = buildProps(4, 1)
      const stems = specs.filter((s) => s.part === 'flower-stem')
      expect(stems.length).toBeGreaterThanOrEqual(2)
      const petals = specs
        .map((s, i) => ({ s, mesh: props.group.children[i] as THREE.Mesh }))
        .filter((e) => e.s.part === 'flower-petal')

      // Group petals by nearest stem (flower)
      const byFlower = stems.map((st) =>
        petals.filter((p) => Math.hypot(p.s.centre[0] - st.centre[0], p.s.centre[2] - st.centre[2]) < 0.05),
      )
      expect(byFlower[0].length).toBeGreaterThanOrEqual(4)
      expect(byFlower[1].length).toBeGreaterThanOrEqual(4)

      expect(props.update(0)).toBe(true)
      const f0q0 = byFlower[0][0].mesh.quaternion.clone()
      const f0p1q0 = byFlower[0][1].mesh.quaternion.clone()
      const f0y0 = byFlower[0][0].mesh.position.y
      const f1y0 = byFlower[1][0].mesh.position.y
      expect(props.update(cfg.animPeriod * 0.25)).toBe(true)
      const d0Quarter = byFlower[0][0].mesh.quaternion.angleTo(f0q0)
      const d0p1Quarter = byFlower[0][1].mesh.quaternion.angleTo(f0p1q0)
      const dy0Quarter = byFlower[0][0].mesh.position.y - f0y0
      const dy1Quarter = byFlower[1][0].mesh.position.y - f1y0
      expect(d0Quarter).toBeCloseTo(d0p1Quarter, 5)

      expect(props.update(cfg.animPeriod * 0.5)).toBe(true)
      const d0Half = byFlower[0][0].mesh.quaternion.angleTo(f0q0)
      const d0p1Half = byFlower[0][1].mesh.quaternion.angleTo(f0p1q0)
      const dy0Half = byFlower[0][0].mesh.position.y - f0y0
      const dy1Half = byFlower[1][0].mesh.position.y - f1y0
      expect(d0Half).toBeCloseTo(d0p1Half, 5)
      expect(Math.max(d0Quarter, d0Half)).toBeGreaterThan(0.05)
      expect(Math.abs(dy0Quarter - dy1Quarter) + Math.abs(dy0Half - dy1Half)).toBeGreaterThan(1e-4)

      expect(props.update(0)).toBe(true)
      expect(byFlower[0][0].mesh.quaternion.angleTo(f0q0)).toBeLessThan(1e-5)
      props.dispose()
    }

    // Disposal frees cloned materials for flavor props
    {
      const { specs, props } = buildProps(2, 2)
      const striderIdx = specs.findIndex((s) => s.part === 'strider-body')
      const mat = (props.group.children[striderIdx] as THREE.Mesh).material as THREE.MeshStandardMaterial
      const spy = vi.spyOn(mat, 'dispose')
      props.dispose()
      expect(spy).toHaveBeenCalledTimes(1)
    }
  })
})
