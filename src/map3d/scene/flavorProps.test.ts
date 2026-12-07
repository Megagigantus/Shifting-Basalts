import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan, type Plan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { flavorLayout } from './flavorProps'
import flavorPropsText from './flavorProps.ts?raw'
import { TerrainProps, type PropSpec } from './props'

const FLOOR1_ALL_DRAWS = [0, 2, 4]
const FLOOR2_ALL_DRAWS = [0, 1, 2, 3, 5]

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
  if (spec.shape === 'cylinder' || spec.shape === 'ring' || spec.shape === 'cone') {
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
    }
  })

  it('returns empty when nothing is rolled or only null/floor3/floor4/unknown kinds are rolled', () => {
    const empty = makeFlavorRoom(10, 1, [])
    expect(flavorLayout(empty.plan, empty.look, empty.look.seed)).toEqual([])

    const nullOnly1 = makeFlavorRoom(11, 1, [1, 3, 5])
    expect(flavorLayout(nullOnly1.plan, nullOnly1.look, nullOnly1.look.seed)).toEqual([])

    const nullOnly2 = makeFlavorRoom(12, 2, [4])
    expect(flavorLayout(nullOnly2.plan, nullOnly2.look, nullOnly2.look.seed)).toEqual([])

    const floor3 = makeFlavorRoom(13, 3, [0, 2, 3, 4, 5])
    expect(flavorLayout(floor3.plan, floor3.look, floor3.look.seed)).toEqual([])

    const floor4 = makeFlavorRoom(14, 4, [0, 1, 4, 5])
    expect(flavorLayout(floor4.plan, floor4.look, floor4.look.seed)).toEqual([])

    const fakeLook = { ...empty.look, flavorFloor: 99, flavor: [0] }
    expect(flavorLayout(empty.plan, fakeLook, empty.look.seed)).toEqual([])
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
    ])

    for (const [floor, flavor] of [
      [1, FLOOR1_ALL_DRAWS],
      [2, FLOOR2_ALL_DRAWS],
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

  it('places 3 to 5 chalk-arrows lifted above floorJitter whose directions differ by at least 45 degrees', () => {
    const floorJitter = map3dData.heights.floorJitter
    for (let seed = 50; seed <= 55; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 1, [2], { size: 'large' })
      const specs = flavorLayout(plan, look, look.seed)
      const shafts = specs.filter((s) => s.part === 'chalk-shaft')
      const heads = specs.filter((s) => s.part === 'chalk-head')

      expect(shafts.length).toBeGreaterThanOrEqual(3)
      expect(shafts.length).toBeLessThanOrEqual(5)
      expect(heads).toHaveLength(shafts.length * 2)

      const squares = new Set(shafts.map((s) => `${s.square[0]},${s.square[1]}`))
      expect(squares.size).toBe(shafts.length)

      const dirs = shafts.map((s) => {
        const [gx, gy] = s.square
        const sq = plan.sq[gy * plan.n + gx]
        expect(s.material).toBe('chalk')
        expect(s.centre[1]).toBeGreaterThan(sq.h + floorJitter)
        return ((-s.rotation[1] % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      })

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

  it('places a static ~0.55 tall flickering-strider in translucent stride colour with strider-body parts', () => {
    for (let seed = 90; seed <= 94; seed++) {
      const { look, plan } = makeFlavorRoom(seed, 2, [2])
      const specs = flavorLayout(plan, look, look.seed)
      expect(specs).toHaveLength(6)

      let minY = Infinity
      let maxY = -Infinity
      const [gx, gy] = specs[0].square
      const sq = plan.sq[gy * plan.n + gx]

      for (const spec of specs) {
        expect(spec.id).toBe('flickering-strider')
        expect(spec.part).toBe('strider-body')
        expect(spec.shape).toBe('ellipsoid')
        expect(spec.material).toBe('stride')
        expect(spec.opacity).toBeGreaterThan(0)
        expect(spec.opacity).toBeLessThan(1)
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
          expect(mat.opacity).toBeCloseTo(map3dData.flavorProps['flickering-strider'].opacity, 6)
          expect(mesh.userData.noGBuffer).toBe(true)
          expect(mesh.castShadow).toBe(false)
          expect(mesh.receiveShadow).toBe(false)
        }
      }

      props.dispose()
      expect(props.group.children).toHaveLength(0)
    }
  })
})
