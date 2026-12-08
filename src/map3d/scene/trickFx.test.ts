import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { Plan, Sq } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { bouncePath, lightningArc, sparkPositions, TrickFx } from './trickFx'
import trickFxText from './trickFx.ts?raw'
import { trickSpringTimeline } from './trickSprings'
import { TRICK_TILES, type TrickTileSpec } from './trickTiles'

const ventCfg = map3dData.trickSprings['static-vent']
const monoCfg = map3dData.trickSprings['ricochet-monolith']
const magCfg = map3dData.trickSprings['magnetic-floor']
const shearCfg = map3dData.trickSprings['gate-shear']
const strideVentCfg = map3dData.trickSprings['stride-vent']
const gravityCfg = map3dData.trickSprings['gravity-inversion-tile']

function makeWallRingPlan(n = 10): Plan {
  const sq: Sq[] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const isWall = x === 0 || x === n - 1 || y === 0 || y === n - 1
      sq.push({ kind: isWall ? 'wall' : 'floor', h: 0, top: isWall ? 5 : 0, arch: false })
    }
  }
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

function makeFlatPlan(n = 10): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, () => ({ kind: 'floor', h: 0, top: 0, arch: false }))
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

function makeTile(id: string, overrides: Partial<TrickTileSpec> = {}): TrickTileSpec {
  return {
    key: `trick:${id}`,
    id,
    art: `/art/tricks/${id}.webp`,
    centre: [0.5, TRICK_TILES.lift, 0.5],
    footprint: [1, 1],
    state: 'sprung',
    ...overrides,
  }
}

describe('trickFx pure helpers', () => {
  it('never uses Math.random in trickFx.ts', () => {
    expect(trickFxText).not.toMatch(/\bMath\.random\b/)
  })

  it('lightningArc keeps both endpoints and produces segments points', () => {
    const from: [number, number, number] = [0.2, 0.05, -0.3]
    const to: [number, number, number] = [0.6, 0.55, 0.1]
    const pts = lightningArc(seeded(19), from, to, ventCfg.arcSegments, 0.12)

    expect(pts).toHaveLength(ventCfg.arcSegments)
    expect(pts[0]).toEqual(from)
    expect(pts[pts.length - 1]).toEqual(to)
    expect(pts).toEqual(lightningArc(seeded(19), from, to, ventCfg.arcSegments, 0.12))
  })

  it('bouncePath bounces off wall/block squares within reach without repeating consecutively', () => {
    const plan = makeWallRingPlan(10)
    const half = plan.n * 0.5
    const start: [number, number, number] = [0.5, monoCfg.height, 0.5]
    const pts = bouncePath(plan, start, seeded(77), monoCfg.bounces, monoCfg.reach)

    expect(pts).toHaveLength(monoCfg.bounces + 1)
    expect(pts[0]).toEqual(start)
    expect(pts).toEqual(bouncePath(plan, start, seeded(77), monoCfg.bounces, monoCfg.reach))

    const wallSquares: { x: number; y: number; wx: number; wz: number }[] = []
    for (let y = 0; y < plan.n; y++) {
      for (let x = 0; x < plan.n; x++) {
        const s = plan.sq[y * plan.n + x]
        if (s.kind === 'wall' || s.kind === 'block') {
          wallSquares.push({ x, y, wx: x - half + 0.5, wz: y - half + 0.5 })
        }
      }
    }

    let prevKey = ''
    for (let i = 1; i < pts.length; i++) {
      const b = pts[i]
      const prev = pts[i - 1]
      const nearWalls = wallSquares
        .map((w) => ({ w, distToFace: Math.hypot(b[0] - w.wx, b[2] - w.wz) }))
        .filter((entry) => entry.distToFace <= 0.72)
        .sort((a, b2) => a.distToFace - b2.distToFace)

      expect(nearWalls.length).toBeGreaterThan(0)
      const nonPrev = nearWalls.find((entry) => `${entry.w.x},${entry.w.y}` !== prevKey)
      expect(nonPrev).toBeDefined()
      const hit = nonPrev!.w
      expect(Math.hypot(hit.wx - prev[0], hit.wz - prev[2])).toBeLessThanOrEqual(monoCfg.reach + 1e-6)
      expect(Math.hypot(hit.wx - start[0], hit.wz - start[2])).toBeLessThanOrEqual(monoCfg.reach + 1e-6)

      prevKey = `${hit.x},${hit.y}`
    }
  })

  it('bouncePath falls back to room edges when no wall/block squares exist', () => {
    const plan = makeFlatPlan(10)
    const half = plan.n * 0.5
    const start: [number, number, number] = [0, monoCfg.height, 0]
    const pts = bouncePath(plan, start, seeded(12), 3, 6)

    expect(pts).toHaveLength(4)
    for (let i = 1; i < pts.length; i++) {
      const onEdge = Math.abs(Math.abs(pts[i][0]) - half) < 1e-6 || Math.abs(Math.abs(pts[i][2]) - half) < 1e-6
      expect(onEdge).toBe(true)
    }
  })

  it('sparkPositions starts at radius at t = 0 and reaches centre at t >= time', () => {
    const centre: [number, number, number] = [1.5, 0.05, -2.5]
    const atZero = sparkPositions(0, magCfg.sparks, magCfg.sparkRadius, magCfg.sparkTime, magCfg.spiral, centre, 55)
    expect(atZero).toHaveLength(magCfg.sparks)
    for (const p of atZero) {
      expect(Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2])).toBeCloseTo(magCfg.sparkRadius, 6)
    }

    const mid = sparkPositions(
      magCfg.sparkTime * 0.5,
      magCfg.sparks,
      magCfg.sparkRadius,
      magCfg.sparkTime,
      magCfg.spiral,
      centre,
      55,
    )
    for (const p of mid) {
      const d = Math.hypot(p[0] - centre[0], p[2] - centre[2])
      expect(d).toBeGreaterThan(0)
      expect(d).toBeLessThan(magCfg.sparkRadius)
    }

    const atEnd = sparkPositions(
      magCfg.sparkTime,
      magCfg.sparks,
      magCfg.sparkRadius,
      magCfg.sparkTime,
      magCfg.spiral,
      centre,
      55,
    )
    const pastEnd = sparkPositions(
      magCfg.sparkTime + 1,
      magCfg.sparks,
      magCfg.sparkRadius,
      magCfg.sparkTime,
      magCfg.spiral,
      centre,
      55,
    )
    for (const p of [...atEnd, ...pastEnd]) {
      for (let k = 0; k < 3; k++) expect(p[k]).toBeCloseTo(centre[k], 9)
    }
  })
})

describe('TrickFx controller', () => {
  it('builds and updates all three effects without a DOM, respects overlay conventions, finishes cleanly, and disposes safely', () => {
    const plan = makeWallRingPlan(10)
    const fx = new TrickFx()

    fx.play('static-vent', makeTile('static-vent'), plan, 1, 101)
    const bounces = fx.play('ricochet-monolith', makeTile('ricochet-monolith'), plan, 1, 202)
    fx.play('magnetic-floor', makeTile('magnetic-floor'), plan, 1, 303)

    expect(bounces).toHaveLength(monoCfg.bounces)
    expect(fx.group.children.length).toBe(3)
    expect(fx.update(1.2)).toBe(true)

    fx.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        expect(obj.userData.noGBuffer).toBe(true)
        expect(obj.renderOrder).toBe(6)
        const mat = obj.material as THREE.Material
        expect(mat.transparent).toBe(true)
        expect(mat.depthWrite).toBe(false)
        expect(mat.toneMapped).toBe(false)
        expect(mat.blending).toBe(THREE.AdditiveBlending)
      }
    })

    const maxEnd = 1 + Math.max(
      ventCfg.crackle,
      (monoCfg.bounces * monoCfg.reach) / monoCfg.speed + monoCfg.trail + monoCfg.spark,
      (magCfg.pulses - 1) * magCfg.pulseEvery + magCfg.pulseLife,
      magCfg.sparkTime,
    )
    expect(fx.update(maxEnd + 1)).toBe(false)
    expect(fx.group.children).toHaveLength(0)

    expect(() => fx.dispose()).not.toThrow()
    expect(() => fx.dispose()).not.toThrow()
  })

  it('builds, updates, and finishes gate-shear, stride-vent, and gravity-inversion-tile effects without a DOM', () => {
    const plan = makeFlatPlan(10)
    const holes = new Set(['4,5', '5,5', '6,5'])
    const fx = new TrickFx()

    fx.play('gate-shear', makeTile('gate-shear'), plan, 1, 101, holes)
    fx.play('stride-vent', makeTile('stride-vent'), plan, 1, 202)
    fx.play('gravity-inversion-tile', makeTile('gravity-inversion-tile'), plan, 1, 303)

    expect(fx.group.children.length).toBe(3)
    expect(fx.update(1.1)).toBe(true)

    fx.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        expect(obj.userData.noGBuffer).toBe(true)
        expect(obj.renderOrder).toBe(6)
        const mat = obj.material as THREE.Material
        expect(mat.transparent).toBe(true)
        expect(mat.depthWrite).toBe(false)
      }
    })

    const maxEnd = 1 + Math.max(
      shearCfg.crackle,
      strideVentCfg.burst,
      strideVentCfg.flash,
      gravityCfg.riseTime,
    )
    expect(fx.update(maxEnd + 0.1)).toBe(false)
    expect(fx.group.children).toHaveLength(0)

    expect(() => fx.dispose()).not.toThrow()
  })

  it('builds, updates, and finishes unseen-aperture, looping-corridor, and memory-drain effects without a DOM', () => {
    const plan = makeWallRingPlan(10)
    const fx = new TrickFx()

    fx.play('unseen-aperture', makeTile('unseen-aperture', { centre: [-3.5, TRICK_TILES.lift, -0.5] }), plan, 1, 101)
    fx.play('looping-corridor', makeTile('looping-corridor', { centre: [-3.5, TRICK_TILES.lift, -0.5] }), plan, 1, 202)
    fx.play('memory-drain', makeTile('memory-drain', { centre: [0.5, TRICK_TILES.lift, 0.5] }), plan, 1, 303)

    expect(fx.group.children.length).toBe(3)
    expect(fx.update(1.1)).toBe(true)

    fx.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        expect(obj.userData.noGBuffer).toBe(true)
        expect(obj.renderOrder).toBe(6)
        const mat = obj.material as THREE.Material
        expect(mat.transparent).toBe(true)
        expect(mat.depthWrite).toBe(false)
        expect(mat.toneMapped).toBe(false)
      }
    })

    const maxEnd = 1 + Math.max(
      trickSpringTimeline('unseen-aperture'),
      trickSpringTimeline('looping-corridor'),
      trickSpringTimeline('memory-drain'),
    )
    expect(fx.update(maxEnd + 0.1)).toBe(false)
    expect(fx.group.children).toHaveLength(0)

    expect(() => fx.dispose()).not.toThrow()
  })
})
