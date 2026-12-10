import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import arenaData from '../../data/arenas.json'
import map3dData from '../../data/map-3d.json'
import { makePlan } from '../plan/layout'
import { reviewArena } from '../review/room'
import {
  ARENA_DECOR,
  arenaDecorFor,
  buildArenaDecor,
  craterShards,
  decorBlockedRects,
  type AntlerRootsDecorConfig,
  type BouldersDecorConfig,
  type CraterDecorConfig,
  type StoneRingDecorConfig,
} from './arenaDecor'
import arenaDecorText from './arenaDecor.ts?raw'

const huskEntries = ARENA_DECOR['sun-eaters-husk']
const husk = huskEntries.find((c) => c.kind === 'crater') as CraterDecorConfig
const ring = huskEntries.find((c) => c.kind === 'stone-ring') as StoneRingDecorConfig
const boulderCfg = huskEntries.find((c) => c.kind === 'boulders') as BouldersDecorConfig
const rootCfg = huskEntries.find((c) => c.kind === 'antler-roots') as AntlerRootsDecorConfig

const phase1Look = reviewArena({ bossId: 'sun-eaters-husk', seed: 606 }).look
const bloodiedLook = reviewArena({ bossId: 'sun-eaters-husk', bloodied: true }).look

describe('arenaDecorFor', () => {
  it('reads the Husk decor from data as a list: a phase 2 crater centred on (7, 7) plus phase 1 stones, boulders and roots', () => {
    expect(Array.isArray(map3dData.arenaDecor['sun-eaters-husk'])).toBe(true)
    expect(huskEntries.map((c) => `${c.kind}:${c.phase}`).sort()).toEqual([
      'antler-roots:1',
      'boulders:1',
      'crater:2',
      'stone-ring:1',
    ])
    expect(husk).toMatchObject({ phase: 2, kind: 'crater', center: [7, 7], radius: 4 })
    expect(husk.glow).toEqual([1.0, 0.86, 0.55])
  })

  it('applies only to the Husk arena: the crater in phase 2 (Bloodied), the stones, boulders and roots in phase 1', () => {
    for (const bossId of Object.keys(arenaData.arenas)) {
      const phase1 = arenaDecorFor(reviewArena({ bossId }).look)
      const bloodied = arenaDecorFor(reviewArena({ bossId, bloodied: true }).look)
      if (bossId === 'sun-eaters-husk') {
        expect(phase1?.configs.map((c) => c.kind).sort()).toEqual(['antler-roots', 'boulders', 'stone-ring'])
        expect(bloodied?.configs.map((c) => c.kind)).toEqual(['crater'])
      } else {
        expect(phase1, `${bossId} phase 1`).toBeNull()
        expect(bloodied, `${bossId} bloodied`).toBeNull()
      }
    }
  })

  it('applies to nothing outside a boss arena, and treats an absent phase as phase 1', () => {
    expect(arenaDecorFor({ arena: undefined, phase: undefined })).toBeNull()
    expect(arenaDecorFor({ arena: 'sun-eaters-husk', phase: undefined })?.configs.every((c) => c.phase === 1)).toBe(true)
    expect(arenaDecorFor({ arena: 'sun-eaters-husk', phase: 2 })?.configs.every((c) => c.phase === 2)).toBe(true)
    expect(arenaDecorFor({ arena: 'not-an-arena', phase: 2 })).toBeNull()
  })
})

describe('buildArenaDecor crater (phase 2)', () => {
  it('builds only the crater when Bloodied, centred on (7, 7)', () => {
    const plan = makePlan(bloodiedLook)
    const decor = buildArenaDecor(bloodiedLook, plan)!
    expect(decor).not.toBeNull()
    expect(decor.key).toBe('sun-eaters-husk:2')
    expect(decor.stones).toHaveLength(0)
    expect(decor.boulders).toHaveLength(0)
    expect(decor.roots).toHaveLength(0)
    expect(decor.group.children.map((c) => c.name)).toEqual(['decor-crater'])
    const crater = decor.group.children[0]
    expect(crater.position.x).toBeCloseTo(7 - plan.n / 2, 6)
    expect(crater.position.z).toBeCloseTo(7 - plan.n / 2, 6)

    const names = crater.children.map((c) => c.name).sort()
    expect(names).toEqual(['crater-glow', 'crater-rim', 'crater-shards'])
    const rim = crater.children.find((c) => c.name === 'crater-rim') as THREE.Mesh
    const rimGeom = rim.geometry as THREE.RingGeometry
    expect(rimGeom.parameters.outerRadius).toBeCloseTo(husk.radius, 6)
    expect(rimGeom.parameters.innerRadius).toBeCloseTo(husk.radius - husk.rimWidth, 6)
    // A flat decal just above the floor.
    expect(crater.position.y).toBeGreaterThan(0)
    expect(crater.position.y).toBeLessThan(0.2)
    decor.dispose()
  })

  it('never changes plan floor heights, walls or the look', () => {
    const plan = makePlan(bloodiedLook)
    const planBefore = JSON.stringify(plan.sq)
    const lookBefore = JSON.stringify(bloodiedLook)
    const decor = buildArenaDecor(bloodiedLook, plan)!
    decor.update(1)
    decor.setOpacity(0.5)
    decor.dispose()
    expect(JSON.stringify(plan.sq)).toBe(planBefore)
    expect(JSON.stringify(bloodiedLook)).toBe(lookBefore)

    // The plan comes from the look alone, so phase 2's crater leaves the Husk floor heights as they were.
    const heights = (p: ReturnType<typeof makePlan>) => p.sq.map((s) => [s.kind, s.h])
    expect(heights(makePlan(bloodiedLook))).toEqual(heights(makePlan(phase1Look)))
  })

  it('has deterministic shards for a seed, all inside the crater', () => {
    const a = craterShards(husk, 7)
    expect(craterShards(husk, 7)).toEqual(a)
    expect(craterShards(husk, 8)).not.toEqual(a)
    expect(a).toHaveLength(husk.shards)
    for (const shard of a) {
      for (const [x, z] of shard.tri) {
        expect(Math.hypot(x, z)).toBeLessThan(husk.radius)
      }
    }

    const positions = (look: typeof bloodiedLook) => {
      const decor = buildArenaDecor(look, makePlan(look))!
      const shards = decor.group.getObjectByName('crater-shards') as THREE.Mesh
      const out = Array.from(shards.geometry.getAttribute('position').array)
      decor.dispose()
      return out
    }
    expect(positions(bloodiedLook)).toEqual(positions(bloodiedLook))
    expect(positions(bloodiedLook)).toHaveLength(husk.shards * 9)
  })

  it('never takes part in picking: nothing in it can be hit by a ray', () => {
    const decor = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
    decor.group.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 10, 0), new THREE.Vector3(0, -1, 0))
    expect(ray.intersectObject(decor.group, true)).toHaveLength(0)
    decor.group.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      expect(child.userData.noGBuffer).toBe(true)
      expect(child.castShadow).toBe(false)
    })
    decor.dispose()
  })

  it('pulses the glow softly and fades every layer with setOpacity', () => {
    const decor = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
    const glow = decor.group.getObjectByName('crater-glow') as THREE.Mesh
    const rim = decor.group.getObjectByName('crater-rim') as THREE.Mesh
    const glowMat = glow.material as THREE.MeshBasicMaterial
    const rimMat = rim.material as THREE.MeshBasicMaterial

    const seen = new Set<number>()
    for (let i = 0; i < 8; i++) {
      expect(decor.update((i * husk.pulseSeconds) / 8)).toBe(true)
      seen.add(Number(glowMat.opacity.toFixed(4)))
      expect(glowMat.opacity).toBeLessThanOrEqual(1)
      expect(glowMat.opacity).toBeGreaterThan(husk.glowOpacity * (1 - husk.pulseAmount) - 1e-6)
    }
    expect(seen.size).toBeGreaterThan(2)

    decor.setOpacity(0)
    expect(glowMat.opacity).toBe(0)
    expect(rimMat.opacity).toBe(0)
    decor.setOpacity(1)
    expect(rimMat.opacity).toBeCloseTo(husk.rimOpacity, 6)
    decor.dispose()
  })

  it('does not pulse under reduced motion', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    try {
      const decor = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
      expect(decor.update(1)).toBe(false)
      const glow = decor.group.getObjectByName('crater-glow') as THREE.Mesh
      expect((glow.material as THREE.MeshBasicMaterial).opacity).toBeCloseTo(husk.glowOpacity, 6)
      decor.dispose()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('frees every geometry and material on dispose', () => {
    const decor = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    decor.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry)
        materials.add(obj.material as THREE.Material)
      }
    })
    expect(geometries.size).toBe(3)
    expect(materials.size).toBe(3)
    const freed: unknown[] = []
    for (const g of geometries) g.addEventListener('dispose', () => freed.push(g))
    for (const m of materials) m.addEventListener('dispose', () => freed.push(m))

    decor.dispose()
    expect(freed).toHaveLength(6)
    expect(decor.group.children).toHaveLength(0)
    decor.dispose()
    expect(freed).toHaveLength(6)
  })

  it('never uses Math.random', () => {
    expect(arenaDecorText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('buildArenaDecor painted cover (phase 1)', () => {
  const plan = makePlan(phase1Look)

  it('builds the stones, boulders and roots in phase 1 only, and no crater', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    expect(decor.key).toBe('sun-eaters-husk:1')
    expect(decor.group.children.map((c) => c.name).sort()).toEqual(['decor-boulders', 'decor-roots', 'decor-stones'])
    expect(decor.group.getObjectByName('crater-glow')).toBeUndefined()
    expect(decor.fadeSeconds).toBeGreaterThan(0)
    decor.dispose()

    const phase2 = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
    expect(phase2.group.getObjectByName('decor-stones')).toBeUndefined()
    expect(phase2.group.getObjectByName('decor-boulders')).toBeUndefined()
    expect(phase2.group.getObjectByName('decor-roots')).toBeUndefined()
    phase2.dispose()
  })

  it('has the painted counts: 36 to 44 standing shards, 8 to 10 boulders and 6 antler roots', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    expect(decor.stones.length).toBeGreaterThanOrEqual(36)
    expect(decor.stones.length).toBeLessThanOrEqual(44)
    expect(decor.boulders.length).toBeGreaterThanOrEqual(8)
    expect(decor.boulders.length).toBeLessThanOrEqual(10)
    expect(decor.roots).toHaveLength(6)
    decor.dispose()
  })

  it('stands the stones as tall narrow shards 0.8 to 1.3 squares tall on a tight ring of radius about 3.5 with a gap facing south', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    let southStones = 0
    for (const s of decor.stones) {
      // The two stones beside the gap are bigger, by gapStoneScale.
      expect(s.height).toBeGreaterThanOrEqual(ring.height[0] - 1e-9)
      expect(s.height).toBeLessThanOrEqual(ring.height[1] * ring.gapStoneScale + 1e-9)
      const dx = s.x - ring.center[0]
      const dy = s.y - ring.center[1]
      expect(Math.hypot(dx, dy)).toBeGreaterThan(ring.radius - ring.radialJitter - 1e-9)
      expect(Math.hypot(dx, dy)).toBeLessThan(ring.radius + ring.radialJitter + 1e-9)
      // South is +y; nothing stands in the middle of the gap.
      const southAngle = Math.abs((Math.atan2(dy, dx) * 180) / Math.PI - ring.gapAngleDeg)
      if (southAngle < ring.gapDeg * 0.45) southStones++
    }
    expect(southStones).toBe(0)
    // Centred near (7, 7), inside the room.
    expect(Math.abs(ring.center[0] - 7)).toBeLessThanOrEqual(1)
    expect(Math.abs(ring.center[1] - 7)).toBeLessThanOrEqual(1)
    expect(ring.radius).toBeGreaterThan(3.2)
    expect(ring.radius).toBeLessThan(4)
    // Tall and narrow: 0.8 to 1.3 squares tall (more for the two beside the gap), each narrower than it is tall.
    expect(ring.height[0]).toBeGreaterThanOrEqual(0.8)
    expect(ring.height[1]).toBeLessThanOrEqual(1.3)
    for (const s of decor.stones) expect(s.width).toBeLessThan(s.height)
    decor.dispose()
  })

  it('packs the shards edge to edge so the ring reads as a wall, with a rubble skirt on both sides', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    // Neighbouring shards along the ring are never further apart than about one shard wide.
    const stones = decor.stones
    const maxWidth = ring.width[1] * ring.gapStoneScale
    let tight = 0
    let pairs = 0
    for (let i = 1; i < stones.length; i++) {
      const gap = Math.hypot(stones[i].x - stones[i - 1].x, stones[i].y - stones[i - 1].y)
      // A larger gap is only where a blocked square removed a shard.
      if (gap > maxWidth * 2.2) continue
      pairs++
      if (gap <= maxWidth * 1.1) tight++
    }
    expect(pairs).toBeGreaterThan(stones.length * 0.6)
    expect(tight / pairs).toBeGreaterThan(0.9)
    // Rubble chips lie on both the outside and the inside of the ring.
    const away = (c: { x: number; y: number }) => Math.hypot(c.x - ring.center[0], c.y - ring.center[1]) - ring.radius
    const ringChips = decor.rubble.filter(
      (c) => Math.abs(away(c)) < ring.rubbleSpread + 0.4 && !decor.boulders.some((b) => Math.hypot(c.x - b.x, c.y - b.y) < b.radius * 1.7),
    )
    expect(ringChips.length).toBeGreaterThanOrEqual(stones.length * ring.rubble[0] * 0.8)
    expect(ringChips.some((c) => away(c) > 0.2)).toBe(true)
    expect(ringChips.some((c) => away(c) < -0.2)).toBe(true)
    for (const c of ringChips) {
      expect(c.size).toBeGreaterThanOrEqual(ring.rubbleSize[0] - 1e-9)
      expect(c.size).toBeLessThanOrEqual(ring.rubbleSize[1] + 1e-9)
    }
    expect(decor.group.getObjectByName('decor-stones-rubble')).toBeDefined()
    decor.dispose()
  })

  it('builds the boulders as matte fractured basalt: faceted, gold-cracked, with a contact shadow and a rubble skirt', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const rock = decor.group.getObjectByName('decor-boulders-mesh') as THREE.Mesh
    const mat = rock.material as THREE.MeshStandardMaterial
    // Fractured basalt: data-driven roughness, no metal, flat-shaded facets.
    expect(mat.roughness).toBe(boulderCfg.roughness)
    expect(mat.metalness).toBe(0)
    expect(mat.flatShading).toBe(true)
    // Many flat breaks per boulder (a smooth icosphere of detail 1 has only 80 faces).
    const trianglesPerBoulder = rock.geometry.getAttribute('position').count / 3 / decor.boulders.length
    expect(trianglesPerBoulder).toBeGreaterThanOrEqual(boulderCfg.facets)
    // Each face has its own tone: the colours are not smooth across a triangle's neighbours.
    const colors = rock.geometry.getAttribute('color')
    const distinctFaces = new Set<string>()
    for (let t = 0; t < colors.count; t += 3) distinctFaces.add(colors.getX(t).toFixed(4))
    expect(distinctFaces.size).toBeGreaterThan(colors.count / 3 / 3)
    // A few thin gold crack lines, in the gold of the palette.
    const cracks = decor.group.getObjectByName('decor-boulders-cracks') as THREE.Mesh
    expect(cracks).toBeDefined()
    const crackMat = cracks.material as THREE.MeshBasicMaterial
    expect(crackMat.color.r).toBeGreaterThan(crackMat.color.b)
    const strips = cracks.geometry.getAttribute('position').count / 6
    expect(strips).toBeGreaterThanOrEqual(boulderCfg.cracks[0] * decor.boulders.length)
    expect(strips).toBeLessThanOrEqual(boulderCfg.cracks[1] * decor.boulders.length * 3)
    expect(boulderCfg.crackWidth).toBeLessThanOrEqual(0.03)
    // A dark soft contact shadow under every boulder, flat on the floor.
    const shadow = decor.group.getObjectByName('decor-boulders-shadows') as THREE.Mesh
    expect(shadow).toBeDefined()
    expect(shadow.castShadow).toBe(false)
    const shadowMat = shadow.material as THREE.MeshBasicMaterial
    expect(shadowMat.opacity).toBeCloseTo(boulderCfg.contactShadow.opacity, 6)
    expect(Math.max(shadowMat.color.r, shadowMat.color.g, shadowMat.color.b)).toBeLessThan(0.05)
    expect(shadow.geometry.getAttribute('position').count).toBeGreaterThan(decor.boulders.length * 3)
    // A skirt of rubble chips round the base of the boulders.
    const chips = decor.rubble.filter((c) => decor.boulders.some((b) => Math.hypot(c.x - b.x, c.y - b.y) < b.radius * 1.6))
    expect(chips.length).toBeGreaterThanOrEqual(decor.boulders.length * boulderCfg.rubble[0] * 0.7)
    expect(decor.group.getObjectByName('decor-boulders-rubble')).toBeDefined()
    // The shadow fades with the decor.
    decor.setOpacity(0.5)
    expect(shadowMat.opacity).toBeCloseTo(boulderCfg.contactShadow.opacity * 0.5, 6)
    decor.dispose()
  })

  it('gives boulders dark fracture lines, worn lighter tops on upward faces, and data-driven roughness', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const rock = decor.group.getObjectByName('decor-boulders-mesh') as THREE.Mesh
    expect((rock.material as THREE.MeshStandardMaterial).roughness).toBe(boulderCfg.roughness)

    const fractures = decor.group.getObjectByName('decor-boulders-fractures') as THREE.Mesh
    expect(fractures).toBeDefined()
    expect(fractures.castShadow).toBe(false)
    expect(fractures.receiveShadow).toBe(false)
    const fracMat = fractures.material as THREE.MeshBasicMaterial
    expect(fracMat).toBeInstanceOf(THREE.MeshBasicMaterial)
    const expectedColor = new THREE.Color().setRGB(
      boulderCfg.fractureColor[0],
      boulderCfg.fractureColor[1],
      boulderCfg.fractureColor[2],
      THREE.SRGBColorSpace,
    )
    expect(fracMat.color.r).toBeCloseTo(expectedColor.r, 5)
    expect(fracMat.color.g).toBeCloseTo(expectedColor.g, 5)
    expect(fracMat.color.b).toBeCloseTo(expectedColor.b, 5)
    const fracStrips = fractures.geometry.getAttribute('position').count / 6
    expect(fracStrips).toBeGreaterThanOrEqual(boulderCfg.fractures[0] * decor.boulders.length)
    expect(fracStrips).toBeLessThanOrEqual(boulderCfg.fractures[1] * decor.boulders.length * 3)

    // Faces pointing straight up on a boulder are lighter than steep faces on the same boulder.
    const pos = rock.geometry.getAttribute('position')
    const col = rock.geometry.getAttribute('color')
    const byBoulder = decor.boulders.map(() => ({ up: [] as number[], steep: [] as number[] }))
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (let t = 0; t + 2 < pos.count; t += 3) {
      a.fromBufferAttribute(pos, t)
      b.fromBufferAttribute(pos, t + 1)
      c.fromBufferAttribute(pos, t + 2)
      const cx = (a.x + b.x + c.x) / 3
      const cz = (a.z + b.z + c.z) / 3
      let best = 0
      let bestDist = Infinity
      for (let i = 0; i < decor.boulders.length; i++) {
        const d = Math.hypot(cx - decor.boulders[i].x, cz - decor.boulders[i].y)
        if (d < bestDist) {
          bestDist = d
          best = i
        }
      }
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      let lum = 0
      for (let k = 0; k < 3; k++) {
        lum += (col.getX(t + k) + col.getY(t + k) + col.getZ(t + k)) / 3
      }
      lum /= 3
      if (normal.y > 0.65) byBoulder[best].up.push(lum)
      else if (Math.abs(normal.y) < 0.3) byBoulder[best].steep.push(lum)
    }
    const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length
    const comparable = byBoulder.filter((g) => g.up.length > 0 && g.steep.length > 0)
    expect(comparable.length).toBeGreaterThan(0)
    for (const g of comparable) {
      expect(mean(g.up)).toBeGreaterThan(mean(g.steep))
    }
    decor.dispose()
  })

  it('grows the antler roots as pale bone tines 0.6 to 0.9 squares tall with roots spreading on the floor', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const mesh = decor.group.getObjectByName('decor-roots-mesh') as THREE.Mesh
    const pos = mesh.geometry.getAttribute('position')
    const colors = mesh.geometry.getAttribute('color')
    // Pale bone: every colour is light and warm-neutral, brighter than the stone.
    let sum = 0
    for (let i = 0; i < colors.count; i++) sum += (colors.getX(i) + colors.getY(i) + colors.getZ(i)) / 3
    expect(sum / colors.count).toBeGreaterThan(0.3)
    // Tines rise well above their root (0.6 to 0.9 squares and more where they fork) and the roots reach out sideways.
    const floor = Math.min(...Array.from({ length: pos.count }, (_, i) => pos.getY(i)))
    let highest = -Infinity
    for (let i = 0; i < pos.count; i++) highest = Math.max(highest, pos.getY(i))
    expect(highest - floor).toBeGreaterThanOrEqual(rootCfg.height[0] * 0.8)
    expect(highest - floor).toBeLessThanOrEqual(rootCfg.height[1] * 2)
    expect(rootCfg.height[0]).toBeGreaterThanOrEqual(0.6)
    expect(rootCfg.height[1]).toBeLessThanOrEqual(0.9)
    const root = decor.roots[0]
    let reach = 0
    for (let i = 0; i < pos.count; i++) {
      // The mesh is in plan squares from the map's top-left; its group does the centring.
      const x = pos.getX(i)
      const z = pos.getZ(i)
      if (Math.hypot(x - root.x, z - root.y) < 1.2 && pos.getY(i) - floor < 0.15) reach = Math.max(reach, Math.hypot(x - root.x, z - root.y))
    }
    expect(reach).toBeGreaterThanOrEqual(rootCfg.reach[0] * 0.8)
    // It forks: far more triangles than the plain prongs and tendrils would have.
    const limbs = (rootCfg.prongs[0] + rootCfg.tendrils) * decor.roots.length
    expect(pos.count / 3).toBeGreaterThan(limbs * 8 * (1 + rootCfg.branches))
    decor.dispose()
  })

  it('keeps every stone, boulder and root off the squares of the boss token and the braziers', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const rects = decorBlockedRects(phase1Look)
    // The Husk (4 x 4 at 5, 0) and the four braziers.
    expect(rects).toContainEqual({ x: 5, y: 0, w: 4, h: 4 })
    expect(rects.filter((r) => r.w === 1 && r.h === 1)).toHaveLength(4)
    const onRect = (x: number, y: number) => rects.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
    for (const s of decor.stones) expect(onRect(s.x, s.y), `stone at ${s.x},${s.y}`).toBe(false)
    for (const b of decor.boulders) expect(onRect(b.x, b.y), `boulder at ${b.x},${b.y}`).toBe(false)
    for (const r of decor.roots) expect(onRect(r.x, r.y), `root at ${r.x},${r.y}`).toBe(false)
    // Everything stands on the walkable floor, inside the walls.
    const inside = (x: number, y: number) => x > 1 && y > 1 && x < plan.n - 1 && y < plan.n - 1
    for (const s of decor.stones) expect(inside(s.x, s.y)).toBe(true)
    for (const b of decor.boulders) expect(inside(b.x, b.y)).toBe(true)
    for (const r of decor.roots) expect(inside(r.x, r.y)).toBe(true)
    decor.dispose()
  })

  it('drops a stone that would stand on a blocked square', () => {
    const free = buildArenaDecor(phase1Look, plan)!
    const stone = free.stones[3]
    const freeCount = free.stones.length
    free.dispose()
    const blocked = { ...phase1Look, structure: [...phase1Look.structure, { kind: 'object' as const, id: 'brazier', x: Math.floor(stone.x), y: Math.floor(stone.y), w: 1, h: 1 }] }
    const decor = buildArenaDecor(blocked, plan)!
    expect(decor.stones.length).toBeLessThan(freeCount)
    expect(decor.stones.some((s) => s.x === stone.x && s.y === stone.y)).toBe(false)
    decor.dispose()
  })

  it('leaves plan floor heights, walls and the look unchanged', () => {
    const planBefore = JSON.stringify(plan.sq)
    const lookBefore = JSON.stringify(phase1Look)
    const decor = buildArenaDecor(phase1Look, plan)!
    decor.update(1)
    decor.setOpacity(0.5)
    decor.dispose()
    expect(JSON.stringify(plan.sq)).toBe(planBefore)
    expect(JSON.stringify(phase1Look)).toBe(lookBefore)
  })

  it('is deterministic: the same look builds the same stones, and another seed builds different ones', () => {
    const geometryOf = (look: typeof phase1Look) => {
      const decor = buildArenaDecor(look, makePlan(look))!
      const out: Record<string, number[]> = {}
      for (const name of ['decor-stones', 'decor-boulders', 'decor-roots']) {
        const mesh = decor.group.getObjectByName(`${name}-mesh`) as THREE.Mesh
        out[name] = Array.from(mesh.geometry.getAttribute('position').array)
      }
      const layout = JSON.stringify([decor.stones, decor.boulders, decor.roots])
      decor.dispose()
      return { out, layout }
    }
    const a = geometryOf(phase1Look)
    const b = geometryOf(phase1Look)
    expect(b).toEqual(a)
    const other = geometryOf({ ...phase1Look, seed: phase1Look.seed + 1 })
    expect(other.layout).not.toBe(a.layout)
  })

  it('draws solid stone with basalt colours from the palette, as shadow casters nothing can pick', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    decor.group.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(new THREE.Vector3(7 - plan.n / 2, 10, 7.6 - plan.n / 2 + 3.4), new THREE.Vector3(0, -1, 0))
    expect(ray.intersectObject(decor.group, true)).toHaveLength(0)
    decor.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return
      const mat = obj.material as THREE.MeshStandardMaterial
      // Gold cracks and contact shadows are flat, unlit decals; every stone piece casts a shadow.
      if (!(mat instanceof THREE.MeshStandardMaterial)) {
        expect(obj.castShadow).toBe(false)
        return
      }
      expect(obj.castShadow).toBe(true)
      expect(mat.vertexColors).toBe(true)
      const colors = obj.geometry.getAttribute('color')
      expect(colors.count).toBe(obj.geometry.getAttribute('position').count)
    })
    // Stone and boulder colours stay cool and dark, never warm like gold or lava.
    const stoneColors = (decor.group.getObjectByName('decor-stones-mesh') as THREE.Mesh).geometry.getAttribute('color')
    const boulderColors = (decor.group.getObjectByName('decor-boulders-mesh') as THREE.Mesh).geometry.getAttribute('color')
    for (const colors of [stoneColors, boulderColors]) {
      for (let i = 0; i < colors.count; i++) {
        expect(colors.getZ(i)).toBeGreaterThanOrEqual(colors.getX(i))
      }
    }
    expect(boulderCfg.spots.length).toBeGreaterThanOrEqual(8)
    decor.dispose()
  })

  it('round 4: the ring is lit so it reads on the dark floor: a lighter tone, lit tops and outward faces, and a soft contact shadow, all from data', () => {
    // Before round 4 the tone was 0.85 and there was no top or outward light and no shadow.
    expect(ring.tone).toBeGreaterThanOrEqual(0.9)
    expect(ring.topLight).toBeGreaterThan(0)
    expect(ring.outerLight).toBeGreaterThan(0)
    expect(ring.contactShadow.opacity).toBeGreaterThan(0)

    const decor = buildArenaDecor(phase1Look, plan)!
    const colors = (decor.group.getObjectByName('decor-stones-mesh') as THREE.Mesh).geometry.getAttribute('color')
    let sum = 0
    let brightest = 0
    for (let i = 0; i < colors.count; i++) {
      const l = (colors.getX(i) + colors.getY(i) + colors.getZ(i)) / 3
      sum += l
      brightest = Math.max(brightest, l)
      // Still a cool stone, never warm.
      expect(colors.getZ(i)).toBeGreaterThanOrEqual(colors.getX(i))
    }
    // The lit tops are clearly brighter than the average of the shard.
    expect(brightest).toBeGreaterThan((sum / colors.count) * 1.25)

    const shadow = decor.group.getObjectByName('decor-stones-shadows') as THREE.Mesh
    expect(shadow).toBeDefined()
    const mat = shadow.material as THREE.MeshBasicMaterial
    expect(mat.transparent).toBe(true)
    expect(mat.opacity).toBeCloseTo(ring.contactShadow.opacity, 6)
    expect(mat.depthWrite).toBe(false)
    expect(shadow.castShadow).toBe(false)
    // One soft disc per standing shard, lying on the floor.
    const pos = shadow.geometry.getAttribute('position')
    expect(pos.count).toBeGreaterThanOrEqual(decor.stones.length * 3)
    decor.dispose()
  })

  it('fades in by rising from the floor, hidden at opacity 0', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const stones = decor.group.getObjectByName('decor-stones')!
    decor.setOpacity(0)
    expect(stones.visible).toBe(false)
    decor.setOpacity(0.5)
    expect(stones.visible).toBe(true)
    expect(stones.scale.y).toBeCloseTo(0.5, 6)
    decor.setOpacity(1)
    expect(stones.scale.y).toBe(1)
    decor.dispose()
  })

  it('frees every geometry and material on dispose', () => {
    const decor = buildArenaDecor(phase1Look, plan)!
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    decor.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry)
        materials.add(obj.material as THREE.Material)
      }
    })
    // Stones (shards, rubble, contact shadows), boulders (rock, rubble, cracks, fractures, shadows) and roots; seven materials share them.
    expect(geometries.size).toBe(9)
    expect(materials.size).toBe(7)
    const freed: unknown[] = []
    for (const g of geometries) g.addEventListener('dispose', () => freed.push(g))
    for (const m of materials) m.addEventListener('dispose', () => freed.push(m))
    decor.dispose()
    expect(freed).toHaveLength(16)
    expect(decor.group.children).toHaveLength(0)
  })
})
