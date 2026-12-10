import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  addGoldCore,
  addPlatedShell,
  capCounts,
  createWardstoneKit,
  makeWardstoneBody,
  WARDSTONE_COMMON,
} from './common'
import commonText from './common.ts?raw'

const UNIT = new THREE.Vector3(1, 1, 1)
const ORIGIN = new THREE.Vector3(0, 0, 0)

/** Shell a unit-ish ellipsoid and return the collected plate centres (prism positions are centred on the plate). */
function shell(
  seed: number,
  radii: THREE.Vector3,
  plateRadius: number,
  plateDepth: number,
  opts?: { yMin?: number; yMax?: number; zMin?: number; zMax?: number; maxPlates?: number },
) {
  const kit = createWardstoneKit(seed)
  const col = kit.collector()
  const count = addPlatedShell(col, kit.rnd, ORIGIN, radii, plateRadius, plateDepth, opts)
  return { kit, col, count }
}

/** Centre of each collected plate geometry (bounding-box centre of its prism). */
function plateCentres(col: { geos: THREE.BufferGeometry[] }): THREE.Vector3[] {
  return col.geos.map((g) => {
    g.computeBoundingBox()
    return g.boundingBox!.getCenter(new THREE.Vector3())
  })
}

describe('capCounts', () => {
  it('keeps totals that already fit', () => {
    const wanted = { a: 10, b: 20, c: 5 }
    expect(capCounts(wanted, 100)).toEqual(wanted)
    expect(capCounts(wanted, 35)).toEqual(wanted)
  })

  it('scales large totals to at most maxParts with every count at least 1', () => {
    const out = capCounts({ a: 400, b: 100, c: 3, d: 1 }, 50)
    const total = Object.values(out).reduce((acc, n) => acc + n, 0)
    expect(total).toBeLessThanOrEqual(50)
    for (const n of Object.values(out)) expect(n).toBeGreaterThanOrEqual(1)
    expect(out.a).toBeGreaterThan(out.b)
    expect(out.b).toBeGreaterThan(out.c)
  })

  it('stays within the cap when the minimum of 1 would otherwise overshoot', () => {
    const out = capCounts({ a: 1000, b: 1, c: 1, d: 1, e: 1 }, 6)
    const total = Object.values(out).reduce((acc, n) => acc + n, 0)
    expect(total).toBeLessThanOrEqual(6)
    for (const n of Object.values(out)) expect(n).toBeGreaterThanOrEqual(1)
  })

  it('gives each key 1 when there are more keys than maxParts', () => {
    expect(capCounts({ a: 30, b: 20, c: 10, d: 5 }, 3)).toEqual({ a: 1, b: 1, c: 1, d: 1 })
  })
})

describe('addPlatedShell', () => {
  it('adds plates for the whole shell', () => {
    const full = shell(1, UNIT, 0.12, 0.06)
    expect(full.count).toBeGreaterThan(20)
    expect(full.col.geos).toHaveLength(full.count)
  })

  it('keeps full coverage under maxPlates with fewer, larger plates instead of holes', () => {
    const full = shell(1, UNIT, 0.12, 0.06)
    const cap = Math.floor(full.count / 3)
    const capped = shell(1, UNIT, 0.12, 0.06, { maxPlates: cap })
    expect(capped.count).toBeLessThanOrEqual(cap)
    expect(capped.count).toBeGreaterThan(cap * 0.7)
    expect(capped.col.geos).toHaveLength(capped.count)

    // Plates grow by about sqrt(natural / allowed), so the covered share of the shell stays about the same.
    const size = (col: { geos: THREE.BufferGeometry[] }) => {
      const sizes = col.geos.map((g) => {
        g.computeBoundingBox()
        return g.boundingBox!.getSize(new THREE.Vector3()).length()
      })
      return sizes.reduce((a, b) => a + b, 0) / sizes.length
    }
    const grown = size(capped.col) / size(full.col)
    expect(grown).toBeGreaterThan(Math.sqrt(full.count / cap) * 0.8)
    expect(grown).toBeLessThan(Math.sqrt(full.count / cap) * 1.4)
    const coverage = (n: number, s: number) => n * s * s
    expect(coverage(capped.count, size(capped.col))).toBeGreaterThan(coverage(full.count, size(full.col)) * 0.7)

    // Every direction around the shell still has a plate close by (no big bare patches).
    const centres = plateCentres(capped.col)
    const probe = new THREE.Vector3()
    const reach = size(capped.col) * 1.1
    for (let i = 0; i < 200; i++) {
      const y = 1 - (2 * (i + 0.5)) / 200
      const ring = Math.sqrt(1 - y * y)
      probe.set(Math.cos(i * 2.399963) * ring, y, Math.sin(i * 2.399963) * ring)
      expect(Math.min(...centres.map((c) => c.distanceTo(probe)))).toBeLessThan(reach)
    }
  })

  it('adds nothing when maxPlates is 0', () => {
    expect(shell(1, UNIT, 0.12, 0.06, { maxPlates: 0 }).count).toBe(0)
  })

  it('keeps plates inside a zMin/zMax band', () => {
    const { col, count } = shell(3, UNIT, 0.1, 0.05, { zMin: 0 })
    expect(count).toBeGreaterThan(0)
    for (const c of plateCentres(col)) expect(c.z).toBeGreaterThanOrEqual(-0.03)
  })

  it('puts every plate centre within plateDepth of the ellipsoid surface', () => {
    const radii = new THREE.Vector3(1, 1.4, 0.8)
    const depth = 0.06
    const { col } = shell(2, radii, 0.12, depth)
    for (const c of plateCentres(col)) {
      // Implicit ellipsoid value 1 is the surface; the plate centre should be just inside it.
      const k = Math.hypot(c.x / radii.x, c.y / radii.y, c.z / radii.z)
      expect(k).toBeLessThanOrEqual(1.02)
      expect(k).toBeGreaterThan(1 - depth / Math.min(radii.x, radii.y, radii.z) - 0.1)
    }
    const { col: unitCol } = shell(2, UNIT, 0.12, depth)
    for (const c of plateCentres(unitCol)) {
      expect(Math.abs(c.length() - 1)).toBeLessThanOrEqual(depth)
    }
  })

  it('keeps plates inside a yMin/yMax band', () => {
    const { col, count } = shell(3, UNIT, 0.1, 0.05, { yMin: 0.2, yMax: 0.7 })
    expect(count).toBeGreaterThan(0)
    for (const c of plateCentres(col)) {
      expect(c.y).toBeGreaterThanOrEqual(0.2 - 0.03)
      expect(c.y).toBeLessThanOrEqual(0.7 + 0.03)
    }
  })

  it('is identical for the same seed and different for another', () => {
    const positions = (seed: number) => {
      const { col } = shell(seed, UNIT, 0.12, 0.06)
      return col.geos.map((g) => Array.from((g.getAttribute('position') as THREE.BufferAttribute).array))
    }
    expect(positions(7)).toEqual(positions(7))
    expect(positions(7)).not.toEqual(positions(8))
  })

  it('adds nothing for a degenerate plate size', () => {
    expect(shell(1, UNIT, 0, 0.06).count).toBe(0)
  })
})

describe('createWardstoneKit', () => {
  it('builds a rim stone material with the wardstone cache key and a gold seam material', () => {
    const kit = createWardstoneKit(5)
    expect(kit.stone.customProgramCacheKey()).toBe('basalt-lintel-stone-v1-wardstone-rim')
    const [r, g, b] = WARDSTONE_COMMON.seamColor
    expect(kit.seam.emissive.r).toBeCloseTo(r)
    expect(kit.seam.emissive.g).toBeCloseTo(g)
    expect(kit.seam.emissive.b).toBeCloseTo(b)
    expect(kit.seam.emissiveIntensity).toBe(WARDSTONE_COMMON.seamGlow)
    expect(kit.materials).toContain(kit.stone)
    expect(kit.materials).toContain(kit.seam)
  })

  it('adds the gold core geometry to the disposal list', () => {
    const kit = createWardstoneKit(5)
    const parent = new THREE.Group()
    const core = addGoldCore(parent, kit, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.5, 0.6, 0.4), 'core')
    expect(core.parent).toBe(parent)
    expect(core.material).toBe(kit.seam)
    expect(kit.geometries).toContain(core.geometry)
    expect(core.scale.x).toBeCloseTo(0.5 - WARDSTONE_COMMON.seamInset)
    expect(core.scale.y).toBeCloseTo(0.6 - WARDSTONE_COMMON.seamInset)
  })
})

describe('makeWardstoneBody', () => {
  function makeBody() {
    const kit = createWardstoneKit(11)
    const group = new THREE.Group()
    const torso = new THREE.Group()
    const head = new THREE.Group()
    group.add(torso, head)
    const body = makeWardstoneBody({ kit, group, height: 1.5, torso, head })
    return { kit, body, torso, head }
  }

  it('changes the seam glow between steady and Bloodied', () => {
    const { kit, body } = makeBody()
    body.setBloodied(false)
    body.update(1.2, false)
    const steady = kit.seam.emissiveIntensity
    expect(steady).toBe(WARDSTONE_COMMON.seamGlow)

    body.setBloodied(true)
    body.update(1.2, false)
    const hot = kit.seam.emissiveIntensity
    expect(hot).toBeGreaterThan(steady)
    expect(hot).toBeLessThanOrEqual(WARDSTONE_COMMON.seamBloodiedGlow)

    // The Bloodied glow flickers over time.
    const values = new Set<number>()
    for (let t = 0; t < 2; t += 0.1) {
      body.update(t, false)
      values.add(kit.seam.emissiveIntensity)
    }
    expect(values.size).toBeGreaterThan(1)

    body.setBloodied(false)
    body.update(2, false)
    expect(kit.seam.emissiveIntensity).toBe(WARDSTONE_COMMON.seamGlow)
  })

  it('sways while animating and holds the rest pose with reduced motion', () => {
    const { body, torso, head } = makeBody()
    expect(body.update(1, false)).toBe(true)
    expect(torso.rotation.y).not.toBe(0)
    expect(head.rotation.y).not.toBe(0)
    const limit = THREE.MathUtils.degToRad(WARDSTONE_COMMON.swayAmpDeg) + 1e-9
    expect(Math.abs(torso.rotation.y)).toBeLessThanOrEqual(limit)
    expect(Math.abs(torso.scale.x - 1)).toBeLessThanOrEqual(WARDSTONE_COMMON.breathAmp + 1e-9)

    expect(body.update(2, true)).toBe(false)
    expect(torso.rotation.y).toBe(0)
    expect(torso.scale.x).toBe(1)
    expect(head.rotation.y).toBe(0)
  })

  it('shows a steady Bloodied glow with reduced motion', () => {
    const { kit, body } = makeBody()
    body.setBloodied(true)
    body.update(0.37, true)
    expect(kit.seam.emissiveIntensity).toBe(WARDSTONE_COMMON.seamBloodiedGlow)
    body.update(0.91, true)
    expect(kit.seam.emissiveIntensity).toBe(WARDSTONE_COMMON.seamBloodiedGlow)
  })

  it('exposes the height and group and disposes without throwing', () => {
    const { kit, body } = makeBody()
    expect(body.height).toBe(1.5)
    const col = kit.collector()
    col.add(0.1, 0.1, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
    col.merge(kit.stone, 'test')
    let disposed = 0
    for (const g of kit.geometries) g.addEventListener('dispose', () => (disposed += 1))
    expect(() => body.dispose()).not.toThrow()
    expect(disposed).toBe(kit.geometries.length)
    expect(() => body.dispose()).not.toThrow()
    expect(disposed).toBe(kit.geometries.length)
  })
})

describe('common.ts source', () => {
  it('never uses Math.random', () => {
    expect(commonText).not.toMatch(/\bMath\.random\b/)
  })
})
