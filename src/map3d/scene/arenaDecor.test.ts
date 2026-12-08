import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import arenaData from '../../data/arenas.json'
import map3dData from '../../data/map-3d.json'
import { makePlan } from '../plan/layout'
import { reviewArena } from '../review/room'
import { ARENA_DECOR, arenaDecorFor, buildArenaDecor, craterShards } from './arenaDecor'
import arenaDecorText from './arenaDecor.ts?raw'

const husk = ARENA_DECOR['sun-eaters-husk']

describe('arenaDecorFor', () => {
  it('reads the Husk crater from data: phase 2, centred on (7, 7), radius 4', () => {
    expect(map3dData.arenaDecor['sun-eaters-husk']).toMatchObject({ phase: 2, kind: 'crater', center: [7, 7], radius: 4 })
    expect(husk.glow).toEqual([1.0, 0.86, 0.55])
  })

  it('applies only to the Husk arena, and only in phase 2 (Bloodied)', () => {
    for (const bossId of Object.keys(arenaData.arenas)) {
      expect(arenaDecorFor(reviewArena({ bossId }).look), `${bossId} phase 1`).toBeNull()
      const bloodied = arenaDecorFor(reviewArena({ bossId, bloodied: true }).look)
      if (bossId === 'sun-eaters-husk') {
        expect(bloodied?.arenaId).toBe('sun-eaters-husk')
        expect(bloodied?.config.kind).toBe('crater')
      } else {
        expect(bloodied, `${bossId} bloodied`).toBeNull()
      }
    }
  })

  it('applies to nothing outside a boss arena, and treats an absent phase as phase 1', () => {
    expect(arenaDecorFor({ arena: undefined, phase: undefined })).toBeNull()
    expect(arenaDecorFor({ arena: 'sun-eaters-husk', phase: undefined })).toBeNull()
    expect(arenaDecorFor({ arena: 'sun-eaters-husk', phase: 2 })).not.toBeNull()
    expect(arenaDecorFor({ arena: 'not-an-arena', phase: 2 })).toBeNull()
  })
})

describe('buildArenaDecor', () => {
  const bloodiedLook = reviewArena({ bossId: 'sun-eaters-husk', bloodied: true }).look

  it('builds nothing in phase 1 and the crater when Bloodied, centred on (7, 7)', () => {
    const phase1 = reviewArena({ bossId: 'sun-eaters-husk' }).look
    expect(buildArenaDecor(phase1, makePlan(phase1))).toBeNull()

    const plan = makePlan(bloodiedLook)
    const decor = buildArenaDecor(bloodiedLook, plan)!
    expect(decor).not.toBeNull()
    expect(decor.key).toBe('sun-eaters-husk:2')
    expect(decor.group.position.x).toBeCloseTo(7 - plan.n / 2, 6)
    expect(decor.group.position.z).toBeCloseTo(7 - plan.n / 2, 6)

    const names = decor.group.children.map((c) => c.name).sort()
    expect(names).toEqual(['crater-glow', 'crater-rim', 'crater-shards'])
    const rim = decor.group.children.find((c) => c.name === 'crater-rim') as THREE.Mesh
    const rimGeom = rim.geometry as THREE.RingGeometry
    expect(rimGeom.parameters.outerRadius).toBeCloseTo(husk.radius, 6)
    expect(rimGeom.parameters.innerRadius).toBeCloseTo(husk.radius - husk.rimWidth, 6)
    // A flat decal just above the floor.
    expect(decor.group.position.y).toBeGreaterThan(0)
    expect(decor.group.position.y).toBeLessThan(0.2)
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
    const phase1 = reviewArena({ bossId: 'sun-eaters-husk' }).look
    const heights = (p: ReturnType<typeof makePlan>) => p.sq.map((s) => [s.kind, s.h])
    expect(heights(makePlan(bloodiedLook))).toEqual(heights(makePlan(phase1)))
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
      const shards = decor.group.children.find((c) => c.name === 'crater-shards') as THREE.Mesh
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
    for (const child of decor.group.children) {
      expect(child.userData.noGBuffer).toBe(true)
      expect((child as THREE.Mesh).castShadow).toBe(false)
    }
    decor.dispose()
  })

  it('pulses the glow softly and fades every layer with setOpacity', () => {
    const decor = buildArenaDecor(bloodiedLook, makePlan(bloodiedLook))!
    const glow = decor.group.children.find((c) => c.name === 'crater-glow') as THREE.Mesh
    const rim = decor.group.children.find((c) => c.name === 'crater-rim') as THREE.Mesh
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
      const glow = decor.group.children.find((c) => c.name === 'crater-glow') as THREE.Mesh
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
