import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { makePlan } from '../plan/layout'
import { reviewLook } from '../review/room'
import { propLayout, TerrainProps, type PropSpec } from './props'
import propsText from './props.ts?raw'

const ALL_FIVE_TERRAIN = [
  'broken-column-field',
  'collapsed-archway',
  'rotating-column-ring',
  'echoing-chamber',
  'hex-dais',
]

function makePropsRoom(
  seed: number,
  terrain: string[] = ALL_FIVE_TERRAIN,
  overrides: Partial<{ shape: string; elevation: number; objects: { art: string; x: number; y: number }[] }> = {},
) {
  const look = reviewLook({
    seed,
    floor: 1,
    shape: overrides.shape ?? 'hex-hall',
    size: 'large',
    elevation: overrides.elevation ?? 2,
    lighting: 'dim-seam-light',
    terrain,
    objects: overrides.objects,
  })
  return { look, plan: makePlan(look) }
}

function verticalHalfSize(spec: PropSpec): number {
  if (spec.shape === 'hexPrism' && Math.abs(spec.rotation[2]) > Math.PI * 0.25) {
    return spec.size[0] * 0.5
  }
  return spec.size[1] * 0.5
}

function horizontalHalfSizes(spec: PropSpec): [number, number] {
  if (spec.shape === 'hexPrism' && Math.abs(spec.rotation[2]) > Math.PI * 0.25) {
    const len = spec.size[1]
    const d = spec.size[0]
    const cosY = Math.abs(Math.cos(spec.rotation[1]))
    const sinY = Math.abs(Math.sin(spec.rotation[1]))
    return [0.5 * (len * cosY + d * sinY), 0.5 * (len * sinY + d * cosY)]
  }
  if (spec.shape === 'box') {
    const cosY = Math.abs(Math.cos(spec.rotation[1]))
    const sinY = Math.abs(Math.sin(spec.rotation[1]))
    return [
      0.5 * (spec.size[0] * cosY + spec.size[2] * sinY),
      0.5 * (spec.size[0] * sinY + spec.size[2] * cosY),
    ]
  }
  return [spec.size[0] * 0.5, spec.size[2] * 0.5]
}

describe('propLayout', () => {
  it('is deterministic for the same plan, look, and seed', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { look, plan } = makePropsRoom(seed)
      const a = propLayout(plan, look, look.seed)
      const b = propLayout(plan, look, look.seed)
      expect(a).toEqual(b)
      expect(a.length).toBeGreaterThan(0)
    }
  })

  it('keeps every piece inside its own square within ±0.5 of the square centre', () => {
    const shapes = ['hex-hall', 'column-forest', 'split-chamber']
    for (let i = 0; i < shapes.length; i++) {
      const { look, plan } = makePropsRoom(10 + i, ALL_FIVE_TERRAIN, { shape: shapes[i] })
      const specs = propLayout(plan, look, look.seed)
      const half = plan.n / 2

      expect(specs.length).toBeGreaterThan(0)
      for (const spec of specs) {
        const [gx, gy] = spec.square
        const cx = gx - half + 0.5
        const cz = gy - half + 0.5
        const [hx, hz] = horizontalHalfSizes(spec)

        expect(Math.abs(spec.centre[0] - cx) + hx).toBeLessThanOrEqual(0.5 + 1e-6)
        expect(Math.abs(spec.centre[2] - cz) + hz).toBeLessThanOrEqual(0.5 + 1e-6)
      }
    }
  })

  it('places every piece at or above its square floor height minus 0.01', () => {
    for (const elevation of [1, 2, 3]) {
      const { look, plan } = makePropsRoom(20 + elevation, ALL_FIVE_TERRAIN, { elevation })
      const specs = propLayout(plan, look, look.seed)
      expect(specs.length).toBeGreaterThan(0)

      for (const spec of specs) {
        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const baseY = sq.h
        const bottomY = spec.centre[1] - verticalHalfSize(spec)
        expect(bottomY).toBeGreaterThanOrEqual(baseY - 0.01)
      }
    }
  })

  it('keeps broken-column-field drums/chips and collapsed-archway fallen stones under 0.35 above sq.h', () => {
    for (let seed = 30; seed <= 36; seed++) {
      const { look, plan } = makePropsRoom(seed, ['broken-column-field', 'collapsed-archway'])
      const specs = propLayout(plan, look, look.seed)
      const lowParts = specs.filter(
        (s) =>
          s.id === 'broken-column-field' ||
          (s.id === 'collapsed-archway' && s.part === 'fallen-stone'),
      )
      expect(lowParts.length).toBeGreaterThan(0)

      for (const spec of lowParts) {
        const [gx, gy] = spec.square
        const sq = plan.sq[gy * plan.n + gx]
        const topY = spec.centre[1] + verticalHalfSize(spec)
        expect(topY - sq.h).toBeLessThan(0.35)
      }
    }
  })

  it('keeps collapsed-archway fallen stones at least 0.2 from the centre across the route axis', () => {
    for (const shape of ['hex-hall', 'split-chamber', 'switchback']) {
      for (let seed = 40; seed <= 43; seed++) {
        const { look, plan } = makePropsRoom(seed, ['collapsed-archway'], { shape })
        const specs = propLayout(plan, look, look.seed)
        const stones = specs.filter((s) => s.id === 'collapsed-archway' && s.part === 'fallen-stone')
        expect(stones.length).toBeGreaterThan(0)

        const half = plan.n / 2
        const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
        for (const stone of stones) {
          const [gx, gy] = stone.square
          const cx = gx - half + 0.5
          const cz = gy - half + 0.5
          const acrossDist = alongX ? Math.abs(stone.centre[0] - cx) : Math.abs(stone.centre[2] - cz)
          expect(acrossDist).toBeGreaterThanOrEqual(0.2)
        }
      }
    }
  })

  it('gives rotating-column-ring exactly count columns plus one gold groove ring', () => {
    const { look, plan } = makePropsRoom(50, ['rotating-column-ring'])
    const specs = propLayout(plan, look, look.seed)
    const count = map3dData.props['rotating-column-ring'].count
    const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'rotating-column-ring')
    expect(squares.length).toBeGreaterThan(0)

    for (const sq of squares) {
      const sqSpecs = specs.filter((s) => s.square[0] === sq.x && s.square[1] === sq.y)
      const cols = sqSpecs.filter((s) => s.part === 'column' && s.shape === 'hexPrism')
      const grooves = sqSpecs.filter((s) => s.part === 'groove' && s.shape === 'ring' && s.material === 'gold')
      expect(cols).toHaveLength(count)
      expect(grooves).toHaveLength(1)
    }
  })

  it('gives echoing-chamber exactly rings gold ring parts', () => {
    const { look, plan } = makePropsRoom(60, ['echoing-chamber'])
    const specs = propLayout(plan, look, look.seed)
    const rings = map3dData.props['echoing-chamber'].rings
    const squares = look.structure.filter((p) => p.kind === 'terrain' && p.id === 'echoing-chamber')
    expect(squares.length).toBeGreaterThan(0)

    for (const sq of squares) {
      const sqSpecs = specs.filter((s) => s.square[0] === sq.x && s.square[1] === sq.y)
      expect(sqSpecs).toHaveLength(rings)
      for (const s of sqSpecs) {
        expect(s.shape).toBe('ring')
        expect(s.material).toBe('gold')
        expect(s.innerRadius).toBeGreaterThan(0)
      }
    }
  })

  it('produces no specs for terrain ids without a props entry or for object pieces', () => {
    const { look, plan } = makePropsRoom(70, ['low-columns', 'fissure', 'polished-floor'], {
      objects: [{ art: 'darkness', x: 3, y: 3 }],
    })
    expect(look.structure.length).toBeGreaterThan(0)
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('returns [] for a look with no terrain', () => {
    const { look, plan } = makePropsRoom(80, [])
    expect(propLayout(plan, { structure: [] }, look.seed)).toEqual([])
    expect(propLayout(plan, look, look.seed)).toEqual([])
  })

  it('never uses Math.random', () => {
    expect(propsText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('TerrainProps', () => {
  it('builds basalt and gold meshes with proper shadow, G-buffer, and emissive settings and disposes cleanly', () => {
    const { look, plan } = makePropsRoom(90, ALL_FIVE_TERRAIN)
    const specs = propLayout(plan, look, look.seed)
    expect(specs.length).toBeGreaterThan(0)

    const props = new TerrainProps(specs)
    expect(props.group.children).toHaveLength(specs.length)

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const mesh = props.group.children[i] as THREE.Mesh
      expect(mesh).toBeInstanceOf(THREE.Mesh)
      const mat = mesh.material as THREE.MeshStandardMaterial
      const isFlat = (spec.shape === 'ring' && spec.size[1] <= 0) || spec.shape === 'disc'

      if (isFlat) {
        expect(mesh.userData.noGBuffer).toBe(true)
        expect(mat.polygonOffset).toBe(true)
      } else {
        expect(mesh.userData.noGBuffer).not.toBe(true)
        expect(mesh.castShadow).toBe(true)
        expect(mesh.receiveShadow).toBe(true)
      }

      if (spec.material === 'gold') {
        expect(mat.blending).toBe(THREE.NormalBlending)
        expect(mat.emissive.r).toBeLessThan(0.6)
        expect(mat.emissive.g).toBeLessThan(0.6)
        expect(mat.emissive.b).toBeLessThan(0.6)
      }
    }

    props.dispose()
    expect(props.group.children).toHaveLength(0)
  })
})
