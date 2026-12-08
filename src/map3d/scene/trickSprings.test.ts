import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { TerrainProps } from './props'
import {
  gateShearTrench,
  nearestWallSide,
  TRICK_SPRINGS,
  trickResultSpecs,
  trickSpringPose,
  trickSpringTimeline,
  wallFacePoint,
} from './trickSprings'
import trickSpringsText from './trickSprings.ts?raw'
import { TRICK_TILES, trickTileSpecs, type TrickTileSpec } from './trickTiles'

const snapCfg = map3dData.trickSprings['snap-pillar']
const shatterCfg = map3dData.trickSprings['shatter-step']
const crushCfg = map3dData.trickSprings['crushing-columns']
const ventCfg = map3dData.trickSprings['static-vent']
const monoCfg = map3dData.trickSprings['ricochet-monolith']
const magCfg = map3dData.trickSprings['magnetic-floor']
const shearCfg = map3dData.trickSprings['gate-shear']
const strideVentCfg = map3dData.trickSprings['stride-vent']
const gravityCfg = map3dData.trickSprings['gravity-inversion-tile']
const apertureCfg = map3dData.trickSprings['unseen-aperture']
const corridorCfg = map3dData.trickSprings['looping-corridor']
const drainCfg = map3dData.trickSprings['memory-drain']

function makeTile(id: string, overrides: Partial<TrickTileSpec> = {}): TrickTileSpec {
  return {
    key: `trick:${id}`,
    id,
    art: `/art/tricks/${id}.webp`,
    centre: [1.5, TRICK_TILES.lift + 0.5, -2.5],
    footprint: [1, 1],
    state: 'sprung',
    ...overrides,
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

function makeTrickPiece(id: string, overrides: Partial<BoardPiece> = {}): BoardPiece {
  return {
    key: `trick:${id}`,
    kind: 'trick',
    x: 4,
    y: 4,
    size: 1,
    art: `/art/tricks/${id}.webp`,
    label: id,
    fallback: 'Tr',
    hidden: false,
    movable: false,
    ...overrides,
  }
}

describe('trickResultSpecs', () => {
  it('builds one basalt column for snap-pillar with top at floor + height and tilt within limit', () => {
    const floorY = 0.5
    const tile = makeTile('snap-pillar', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 42)

    expect(specs).toHaveLength(1)
    const col = specs[0]
    expect(col.id).toBe('snap-pillar')
    expect(col.part).toBeTruthy()
    expect(col.shape).toBe('hexPrism')
    expect(col.material).toBe('basalt')
    expect(col.size).toEqual([snapCfg.diameter, snapCfg.height, snapCfg.diameter])
    expect(col.centre[0]).toBeCloseTo(tile.centre[0], 6)
    expect(col.centre[2]).toBeCloseTo(tile.centre[2], 6)
    expect(col.centre[1] + col.size[1] * 0.5).toBeCloseTo(floorY + snapCfg.height, 6)
    expect(Math.hypot(col.rotation[0], col.rotation[2])).toBeLessThanOrEqual(snapCfg.tilt + 1e-6)
  })

  it('builds count shards for shatter-step all within spread of the square centre, mixing basalt and glass', () => {
    const tile = makeTile('shatter-step')
    const specs = trickResultSpecs(tile, 17)

    expect(specs).toHaveLength(shatterCfg.count)
    let glassCount = 0
    for (const s of specs) {
      expect(s.id).toBe('shatter-step')
      expect(s.part).toBeTruthy()
      expect(s.shape).toBe('cone')
      expect(s.material === 'basalt' || s.material === 'glass').toBe(true)
      if (s.material === 'glass') glassCount++
      expect(s.size[1]).toBeGreaterThanOrEqual(shatterCfg.height[0] - 1e-6)
      expect(s.size[1]).toBeLessThanOrEqual(shatterCfg.height[1] + 1e-6)
      const dist = Math.hypot(s.centre[0] - tile.centre[0], s.centre[2] - tile.centre[2])
      expect(dist).toBeLessThanOrEqual(shatterCfg.spread + 1e-6)
      expect(Math.hypot(s.rotation[0], s.rotation[2])).toBeLessThanOrEqual(0.5 + 1e-6)
    }
    expect(glassCount).toBe(Math.round(shatterCfg.count * shatterCfg.glassShare))
  })

  it('scatters shatter-step per footprint square when footprint > 1x1', () => {
    const tile = makeTile('shatter-step', { centre: [0, TRICK_TILES.lift, 0], footprint: [2, 1] })
    const specs = trickResultSpecs(tile, 99)

    expect(specs).toHaveLength(shatterCfg.count * 2)
    for (const s of specs) {
      const distLeft = Math.hypot(s.centre[0] - -0.5, s.centre[2])
      const distRight = Math.hypot(s.centre[0] - 0.5, s.centre[2])
      expect(Math.min(distLeft, distRight)).toBeLessThanOrEqual(shatterCfg.spread + 1e-6)
    }
  })

  it('builds 2 * perRow stacked basalt columns (drums each) for crushing-columns split evenly between z = centre ± rest', () => {
    const floorY = 0.5
    const tile = makeTile('crushing-columns', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 7)

    expect(specs).toHaveLength(2 * crushCfg.perRow * crushCfg.drums)
    const north = specs.filter((s) => s.centre[2] < tile.centre[2])
    const south = specs.filter((s) => s.centre[2] > tile.centre[2])
    expect(north).toHaveLength(crushCfg.perRow * crushCfg.drums)
    expect(south).toHaveLength(crushCfg.perRow * crushCfg.drums)

    for (const s of north) {
      expect(s.id).toBe('crushing-columns')
      expect(s.shape).toBe('hexPrism')
      expect(s.material).toBe('basalt')
      expect(s.centre[2]).toBeCloseTo(tile.centre[2] - crushCfg.rest, 6)
      expect(s.centre[1] - s.size[1] * 0.5).toBeGreaterThanOrEqual(floorY - 1e-6)
      expect(s.centre[1] + s.size[1] * 0.5).toBeLessThanOrEqual(floorY + crushCfg.height + 1e-6)
      expect(Math.abs(s.centre[0] - tile.centre[0])).toBeLessThanOrEqual(crushCfg.rowLength * 0.5 + 1e-6)
    }
    for (const s of south) {
      expect(s.id).toBe('crushing-columns')
      expect(s.shape).toBe('hexPrism')
      expect(s.material).toBe('basalt')
      expect(s.centre[2]).toBeCloseTo(tile.centre[2] + crushCfg.rest, 6)
      expect(s.centre[1] - s.size[1] * 0.5).toBeGreaterThanOrEqual(floorY - 1e-6)
      expect(s.centre[1] + s.size[1] * 0.5).toBeLessThanOrEqual(floorY + crushCfg.height + 1e-6)
      expect(Math.abs(s.centre[0] - tile.centre[0])).toBeLessThanOrEqual(crushCfg.rowLength * 0.5 + 1e-6)
    }
  })

  it('builds a dark basalt lip box and 6-point stride fissure tube for static-vent', () => {
    const floorY = 0.5
    const tile = makeTile('static-vent', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 21)

    expect(specs.length).toBeGreaterThanOrEqual(2)
    const lips = specs.find((s) => s.shape === 'box')
    const fissure = specs.find((s) => s.shape === 'tube')
    expect(lips).toBeDefined()
    expect(lips?.material).toBe('basalt')
    expect(lips?.size[2]).toBeGreaterThan(ventCfg.width)
    expect(fissure).toBeDefined()
    expect(fissure?.material).toBe('stride')
    expect(fissure?.points).toHaveLength(6)
    expect(fissure?.glow ?? 0).toBeLessThanOrEqual(0.35)
    for (const pt of fissure?.points ?? []) {
      expect(pt[1]).toBeGreaterThan(floorY)
    }
  })

  it('builds a basalt plinth and a tilted glass crystal with a pointed tip for ricochet-monolith, tip top at floor + height', () => {
    const floorY = 0.5
    const tile = makeTile('ricochet-monolith', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 33)

    const plinth = specs.find((s) => s.shape === 'hexPrism')
    const crystal = specs.find((s) => s.shape === 'octPrism')
    expect(plinth).toBeDefined()
    expect(plinth?.material).toBe('basalt')
    expect(crystal).toBeDefined()
    expect(crystal?.material).toBe('glass')
    const tip = specs.find((s) => s.shape === 'cone')
    expect(tip?.material).toBe('glass')
    expect(crystal!.size[0]).toBe(monoCfg.width)
    expect(crystal!.size[1] + tip!.size[1]).toBeCloseTo(monoCfg.height, 6)
    // The tip's top is at floor + height, give or take the small tilt.
    expect(tip!.centre[1] + tip!.size[1] * 0.5).toBeCloseTo(floorY + monoCfg.height, 2)
    expect(tip!.rotation).toEqual(crystal!.rotation)
    expect(Math.hypot(crystal!.rotation[0], crystal!.rotation[2])).toBeLessThanOrEqual(monoCfg.tilt + 1e-6)
  })

  it('builds a basalt ellipsoid lodestone and faint rune ring for magnetic-floor', () => {
    const floorY = 0.5
    const tile = makeTile('magnetic-floor', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 44)

    const lodestone = specs.find((s) => s.shape === 'ellipsoid')
    const ring = specs.find((s) => s.shape === 'ring')
    expect(lodestone).toBeDefined()
    expect(lodestone?.material).toBe('basalt')
    expect(lodestone?.size).toEqual([magCfg.size, magCfg.height, magCfg.size])
    expect(ring).toBeDefined()
    expect(ring?.material).toBe('rune')
    expect(ring?.glow ?? 0).toBeLessThanOrEqual(0.35)
  })

  it('is deterministic for the same tile and seed, varies shard and fissure scatter across seeds, and returns [] for unknown ids', () => {
    for (const id of [
      'snap-pillar',
      'shatter-step',
      'crushing-columns',
      'static-vent',
      'ricochet-monolith',
      'magnetic-floor',
    ] as const) {
      const tile = makeTile(id)
      const specs = trickResultSpecs(tile, 123)
      expect(specs.length).toBeGreaterThan(0)
      expect(specs).toEqual(trickResultSpecs(tile, 123))
    }

    const shatterA = trickResultSpecs(makeTile('shatter-step'), 123)
    const shatterB = trickResultSpecs(makeTile('shatter-step'), 456)
    expect(shatterA.map((s) => s.centre)).not.toEqual(shatterB.map((s) => s.centre))

    const ventA = trickResultSpecs(makeTile('static-vent'), 123).find((s) => s.shape === 'tube')
    const ventB = trickResultSpecs(makeTile('static-vent'), 456).find((s) => s.shape === 'tube')
    expect(ventA?.points).not.toEqual(ventB?.points)

    expect(trickResultSpecs(makeTile('unknown-trick'), 123)).toEqual([])
  })

  it('never uses Math.random', () => {
    expect(trickSpringsText).not.toMatch(/\bMath\.random\b/)
  })
})

describe('trickSpringTimeline and trickSpringPose', () => {
  it('computes trickSpringTimeline as the sum of each trick phases and 0 for unknown ids', () => {
    expect(trickSpringTimeline('snap-pillar')).toBeCloseTo(snapCfg.shudder + snapCfg.rise, 6)
    expect(trickSpringTimeline('shatter-step')).toBeCloseTo(shatterCfg.stagger + shatterCfg.pop, 6)
    expect(trickSpringTimeline('crushing-columns')).toBeCloseTo(
      crushCfg.rise + crushCfg.slam + crushCfg.hold + crushCfg.reset,
      6,
    )
    expect(trickSpringTimeline('static-vent')).toBeCloseTo(ventCfg.open + ventCfg.crackle, 6)
    expect(trickSpringTimeline('ricochet-monolith')).toBeCloseTo(
      monoCfg.flare + (monoCfg.bounces * monoCfg.reach) / monoCfg.speed,
      6,
    )
    expect(trickSpringTimeline('magnetic-floor')).toBeCloseTo(
      Math.max((magCfg.pulses - 1) * magCfg.pulseEvery + magCfg.pulseLife, magCfg.sparkTime),
      6,
    )
    expect(trickSpringTimeline('unknown-trick')).toBe(0)
  })

  it('hides snap-pillar at t = 0, rises with overshoot, and rests at { dy: 0, dz: 0, scale: 1 } at end', () => {
    const rest: [number, number, number] = [0, snapCfg.height * 0.5, 0]
    const atZero = trickSpringPose('snap-pillar', 'column', 0, 0, rest)
    expect(atZero.scale).toBe(0)
    expect(atZero.dy).toBeLessThan(-1)
    expect(atZero.dz).toBe(0)

    const duringShudder = trickSpringPose('snap-pillar', 'column', 0, snapCfg.shudder * 0.5, rest)
    expect(duringShudder.scale).toBe(0)
    expect(duringShudder.dy).toBeLessThan(-1)

    const nearTop = trickSpringPose('snap-pillar', 'column', 0, snapCfg.shudder + snapCfg.rise * 0.75, rest)
    expect(nearTop.scale).toBe(1)
    expect(nearTop.dy).toBeGreaterThan(0)

    const end = trickSpringTimeline('snap-pillar')
    expect(trickSpringPose('snap-pillar', 'column', 0, end, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
    expect(trickSpringPose('snap-pillar', 'column', 0, end + 1, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
  })

  it('staggers shatter-step shards and settles every shard at timeline end', () => {
    const rest: [number, number, number] = [0, 0.1, 0]
    const lastIdx = shatterCfg.count - 1
    expect(trickSpringPose('shatter-step', 'shard', 0, 0, rest).scale).toBe(0)
    expect(trickSpringPose('shatter-step', 'shard', lastIdx, shatterCfg.stagger * 0.5, rest).scale).toBe(0)
    expect(trickSpringPose('shatter-step', 'shard', 0, shatterCfg.pop * 0.5, rest).scale).toBe(1)

    const end = trickSpringTimeline('shatter-step')
    for (let i = 0; i < shatterCfg.count; i++) {
      expect(trickSpringPose('shatter-step', 'shard', i, end, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
    }
  })

  it('moves crushing-columns north row to -meet and south row to +meet at slam end, then resets to rest', () => {
    const northRest: [number, number, number] = [0, crushCfg.height * 0.5, -crushCfg.rest]
    const southRest: [number, number, number] = [0, crushCfg.height * 0.5, crushCfg.rest]

    expect(trickSpringPose('crushing-columns', 'north-column', 0, 0, northRest).scale).toBe(0)

    const slamEnd = crushCfg.rise + crushCfg.slam
    const northSlam = trickSpringPose('crushing-columns', 'north-column', 0, slamEnd, northRest)
    const southSlam = trickSpringPose('crushing-columns', 'south-column', crushCfg.perRow, slamEnd, southRest)
    expect(northSlam.scale).toBe(1)
    expect(northSlam.dy).toBe(0)
    expect(northRest[2] + northSlam.dz).toBeCloseTo(-crushCfg.meet, 6)
    expect(southSlam.scale).toBe(1)
    expect(southSlam.dy).toBe(0)
    expect(southRest[2] + southSlam.dz).toBeCloseTo(crushCfg.meet, 6)

    const end = trickSpringTimeline('crushing-columns')
    expect(trickSpringPose('crushing-columns', 'north-column', 0, end, northRest)).toEqual({
      dy: 0,
      dz: 0,
      scale: 1,
    })
    expect(trickSpringPose('crushing-columns', 'south-column', crushCfg.perRow, end, southRest)).toEqual({
      dy: 0,
      dz: 0,
      scale: 1,
    })
    expect(trickSpringPose('unknown-trick', 'part', 0, 0.2, [0, 0, 0])).toEqual({ dy: 0, dz: 0, scale: 1 })
  })

  it('scales static-vent up over open and settles at { dy: 0, dz: 0, scale: 1 }', () => {
    const rest: [number, number, number] = [0, 0.03, 0]
    expect(trickSpringPose('static-vent', 'fissure', 1, 0, rest).scale).toBe(0)
    const mid = trickSpringPose('static-vent', 'fissure', 1, ventCfg.open * 0.5, rest)
    expect(mid.scale).toBeGreaterThan(0)
    expect(mid.scale).toBeLessThan(1)
    expect(trickSpringPose('static-vent', 'fissure', 1, ventCfg.open, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })

    const end = trickSpringTimeline('static-vent')
    expect(trickSpringPose('static-vent', 'fissure', 1, end, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
    expect(trickSpringPose('static-vent', 'lips', 0, end + 0.5, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
  })

  it('pulses ricochet-monolith during flare and settles after timeline', () => {
    const rest: [number, number, number] = [0, monoCfg.height * 0.5, 0]
    expect(trickSpringPose('ricochet-monolith', 'crystal', 1, 0, rest).scale).toBe(1)
    expect(trickSpringPose('ricochet-monolith', 'crystal', 1, monoCfg.flare * 0.5, rest).scale).toBeCloseTo(1.06, 6)
    expect(trickSpringPose('ricochet-monolith', 'crystal', 1, monoCfg.flare, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })

    const end = trickSpringTimeline('ricochet-monolith')
    expect(trickSpringPose('ricochet-monolith', 'crystal', 1, end, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
    expect(trickSpringPose('ricochet-monolith', 'crystal', 1, end + 1, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
  })

  it('pulses magnetic-floor lodestone on each pulse, keeps ring still, and settles after timeline', () => {
    const rest: [number, number, number] = [0, magCfg.height * 0.45, 0]
    const pulseDur = Math.min(magCfg.pulseLife, magCfg.pulseEvery)
    expect(trickSpringPose('magnetic-floor', 'lodestone', 0, pulseDur * 0.5, rest).scale).toBeCloseTo(1.08, 6)
    expect(trickSpringPose('magnetic-floor', 'lodestone', 0, magCfg.pulseEvery + pulseDur * 0.5, rest).scale).toBeCloseTo(
      1.08,
      6,
    )
    expect(trickSpringPose('magnetic-floor', 'ring', 1, pulseDur * 0.5, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })

    const end = trickSpringTimeline('magnetic-floor')
    expect(trickSpringPose('magnetic-floor', 'lodestone', 0, end, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
    expect(trickSpringPose('magnetic-floor', 'lodestone', 0, end + 1, rest)).toEqual({ dy: 0, dz: 0, scale: 1 })
  })
})

describe('player visibility and GPU resource disposal', () => {
  it('never leaks hidden tricks to player trick results even with stale sprung counts', () => {
    const plan = makeFlatPlan(10)
    const hidden = makeTrickPiece('snap-pillar', { hidden: true })
    const revealed = makeTrickPiece('shatter-step', { hidden: false, x: 2, y: 2 })
    const sprung = [
      { id: 'snap-pillar', count: 2 },
      { id: 'shatter-step', count: 1 },
    ]

    const playerTiles = trickTileSpecs([hidden, revealed], plan, { dm: false, sprung })
    expect(playerTiles.map((t) => t.id)).toEqual(['shatter-step'])
    const playerResults = playerTiles.filter((t) => t.state === 'sprung').flatMap((t) => trickResultSpecs(t, 5))
    expect(playerResults.some((r) => r.id === 'snap-pillar')).toBe(false)

    // Hidden trick on DM stays ghost and must not produce sprung results.
    const dmTiles = trickTileSpecs([hidden], plan, { dm: true, sprung })
    expect(dmTiles).toHaveLength(1)
    expect(dmTiles[0].state).toBe('ghost')
    expect(dmTiles.filter((t) => t.state === 'sprung')).toHaveLength(0)
  })

  it('builds TerrainProps meshes for all three stone tricks and disposes cleanly', () => {
    const specs = [
      ...trickResultSpecs(makeTile('snap-pillar'), 11),
      ...trickResultSpecs(makeTile('shatter-step'), 11),
      ...trickResultSpecs(makeTile('crushing-columns'), 11),
    ]
    const expectedCount = 1 + TRICK_SPRINGS['shatter-step'].count + 2 * TRICK_SPRINGS['crushing-columns'].perRow * TRICK_SPRINGS['crushing-columns'].drums
    expect(specs).toHaveLength(expectedCount)

    const props = new TerrainProps(specs)
    const meshes = props.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(expectedCount)

    const matSpies = [...new Set(meshes.map((m) => m.material as THREE.Material))].map((m) =>
      vi.spyOn(m, 'dispose'),
    )
    const geomSpies = [...new Set(meshes.map((m) => m.geometry))].map((g) => vi.spyOn(g, 'dispose'))

    props.dispose()
    expect(props.group.children).toHaveLength(0)
    for (const spy of matSpies) expect(spy).toHaveBeenCalledTimes(1)
    for (const spy of geomSpies) expect(spy).toHaveBeenCalledTimes(1)
  })

  it('builds TerrainProps meshes for all three energy tricks and disposes cleanly', () => {
    const specs = [
      ...trickResultSpecs(makeTile('static-vent'), 11),
      ...trickResultSpecs(makeTile('ricochet-monolith'), 11),
      ...trickResultSpecs(makeTile('magnetic-floor'), 11),
    ]
    expect(specs).toHaveLength(7)

    const props = new TerrainProps(specs)
    const meshes = props.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(7)

    const matSpies = [...new Set(meshes.map((m) => m.material as THREE.Material))].map((m) =>
      vi.spyOn(m, 'dispose'),
    )
    const geomSpies = [...new Set(meshes.map((m) => m.geometry))].map((g) => vi.spyOn(g, 'dispose'))

    props.dispose()
    expect(props.group.children).toHaveLength(0)
    for (const spy of matSpies) expect(spy).toHaveBeenCalledTimes(1)
    for (const spy of geomSpies) expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('nearestWallSide, wallFacePoint, unseen-aperture, looping-corridor, and memory-drain', () => {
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

  it('finds nearestWallSide and wallFacePoint on a 10x10 wall-ring plan with N, E, S, W tie order', () => {
    const plan = makeWallRingPlan(10)
    expect(nearestWallSide(plan, 1, 4)).toBe('W')
    const westFace = wallFacePoint(plan, 1, 4, 'W')
    expect(westFace.x).toBeCloseTo(-4, 6)
    expect(westFace.z).toBeCloseTo(-0.5, 6)
    expect(westFace.y).toBeCloseTo(0, 6)

    const eastFace = wallFacePoint(plan, 1, 4, 'E')
    expect(eastFace.x).toBeCloseTo(4, 6)
    expect(eastFace.z).toBeCloseTo(-0.5, 6)

    expect(nearestWallSide(plan, 1, 1)).toBe('N')
    expect(nearestWallSide(plan, 8, 1)).toBe('N')
    expect(nearestWallSide(plan, 8, 8)).toBe('E')
    expect(nearestWallSide(plan, 1, 8)).toBe('S')
  })

  it('builds deterministic lasting results for unseen-aperture, looping-corridor, and memory-drain within glow limits', () => {
    const plan = makeWallRingPlan(10)
    const half = plan.n * 0.5
    const ctx = { holes: new Set<string>(), n: plan.n, plan }
    const floorY = 0.5

    const westSquare = { x: 1, y: 4 }
    const apertureTile = makeTile('unseen-aperture', {
      centre: [westSquare.x - half + 0.5, floorY + TRICK_TILES.lift, westSquare.y - half + 0.5],
    })
    const apertureSpecs = trickResultSpecs(apertureTile, 42, ctx)
    expect(apertureSpecs.length).toBeGreaterThanOrEqual(3)
    expect(apertureSpecs).toEqual(trickResultSpecs(apertureTile, 42, ctx))
    const tear = apertureSpecs.find((s) => s.part === 'tear')
    expect(tear).toBeDefined()
    expect(tear!.shape).toBe('box')
    expect(tear!.centre[0]).toBeLessThan(apertureTile.centre[0])
    expect(tear!.size[1]).toBeCloseTo(apertureCfg.riftHeight, 6)

    const corridorTile = makeTile('looping-corridor', {
      centre: [westSquare.x - half + 0.5, floorY + TRICK_TILES.lift, westSquare.y - half + 0.5],
    })
    const corridorSpecs = trickResultSpecs(corridorTile, 42, ctx)
    expect(corridorSpecs).toHaveLength(2)
    expect(corridorSpecs).toEqual(trickResultSpecs(corridorTile, 42, ctx))
    const xs = corridorSpecs.map((s) => s.centre[0]).sort((a, b) => a - b)
    expect(xs[0]).toBeLessThan(-3.5)
    expect(xs[1]).toBeGreaterThan(3.5)
    expect(corridorSpecs[0].centre[2]).toBeCloseTo(corridorSpecs[1].centre[2], 6)
    for (const b of corridorSpecs) {
      expect(b.shape).toBe('box')
      expect(b.material).toBe('rune')
      expect(b.size[1]).toBeCloseTo(corridorCfg.bandHeight, 6)
    }

    const drainTile = makeTile('memory-drain', {
      centre: [0.5, floorY + TRICK_TILES.lift, 0.5],
    })
    const drainSpecs = trickResultSpecs(drainTile, 42, ctx)
    expect(drainSpecs.length).toBeGreaterThanOrEqual(5)
    expect(drainSpecs).toEqual(trickResultSpecs(drainTile, 42, ctx))
    const head = drainSpecs.find((s) => s.part === 'head')
    expect(head).toBeDefined()
    expect(head!.shape).toBe('ellipsoid')
    expect(Math.abs(head!.centre[1] + head!.size[1] * 0.5 - (floorY + drainCfg.height))).toBeLessThanOrEqual(0.05)

    for (const spec of [...apertureSpecs, ...corridorSpecs, ...drainSpecs]) {
      expect(spec.glow ?? 0).toBeLessThanOrEqual(0.35)
    }
  })

  it('has positive timelines and settles poses to {0, 0, 1} for the last three tricks', () => {
    for (const id of ['unseen-aperture', 'looping-corridor', 'memory-drain'] as const) {
      const total = trickSpringTimeline(id)
      expect(total).toBeGreaterThan(0)
      expect(trickSpringPose(id, 'part', 0, total, [0, 0, 0])).toEqual({ dy: 0, dz: 0, scale: 1 })
      expect(trickSpringPose(id, 'part', 0, total + 1, [0, 0, 0])).toEqual({ dy: 0, dz: 0, scale: 1 })
    }
  })

  it('builds TerrainProps meshes for unseen-aperture, looping-corridor, and memory-drain and disposes cleanly', () => {
    const plan = makeWallRingPlan(10)
    const ctx = { holes: new Set<string>(), n: plan.n, plan }
    const specs = [
      ...trickResultSpecs(makeTile('unseen-aperture', { centre: [-3.5, TRICK_TILES.lift, -0.5] }), 11, ctx),
      ...trickResultSpecs(makeTile('looping-corridor', { centre: [-3.5, TRICK_TILES.lift, -0.5] }), 11, ctx),
      ...trickResultSpecs(makeTile('memory-drain', { centre: [0.5, TRICK_TILES.lift, 0.5] }), 11, ctx),
    ]
    expect(specs.length).toBeGreaterThan(0)

    const props = new TerrainProps(specs)
    const meshes = props.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(specs.length)

    const matSpies = [...new Set(meshes.map((m) => m.material as THREE.Material))].map((m) =>
      vi.spyOn(m, 'dispose'),
    )
    const geomSpies = [...new Set(meshes.map((m) => m.geometry))].map((g) => vi.spyOn(g, 'dispose'))

    props.dispose()
    expect(props.group.children).toHaveLength(0)
    for (const spy of matSpies) expect(spy).toHaveBeenCalledTimes(1)
    for (const spy of geomSpies) expect(spy).toHaveBeenCalledTimes(1)
  })
})

describe('gateShearTrench, stride-vent, and gravity-inversion-tile', () => {
  it('finds an E-W row, a diagonal run, [] off-hole, and picks the longest run in gateShearTrench', () => {
    const n = 10
    const ewHoles = new Set(Array.from({ length: n }, (_, x) => `${x},4`))
    expect(gateShearTrench({ x: 3, y: 4 }, ewHoles, n)).toEqual(
      Array.from({ length: n }, (_, x) => ({ x, y: 4 })),
    )

    const diagHoles = new Set(Array.from({ length: 6 }, (_, i) => `${1 + i},${7 - i}`))
    expect(gateShearTrench({ x: 3, y: 5 }, diagHoles, n)).toEqual(
      Array.from({ length: 6 }, (_, i) => ({ x: 1 + i, y: 7 - i })),
    )

    expect(gateShearTrench({ x: 2, y: 2 }, ewHoles, n)).toEqual([])

    const crossHoles = new Set([
      ...Array.from({ length: 5 }, (_, dy) => `4,${2 + dy}`),
      ...Array.from({ length: 8 }, (_, dx) => `${1 + dx},4`),
    ])
    const longest = gateShearTrench({ x: 4, y: 4 }, crossHoles, n)
    expect(longest).toHaveLength(8)
    expect(longest.every((s) => s.y === 4)).toBe(true)

    const tieHoles = new Set(['4,3', '4,4', '4,5', '3,4', '5,4'])
    const tie = gateShearTrench({ x: 4, y: 4 }, tieHoles, n)
    expect(tie).toHaveLength(3)
    expect(tie.every((s) => s.x === 4)).toBe(true)
  })

  it('builds gate-shear energy boxes with ctx and [] without ctx', () => {
    const n = 10
    const floorY = 0.5
    const tile = makeTile('gate-shear', {
      centre: [4 - n * 0.5 + 0.5, floorY + TRICK_TILES.lift, 3 - n * 0.5 + 0.5],
    })
    expect(trickResultSpecs(tile, 42)).toEqual([])

    const holes = new Set(['2,3', '3,3', '4,3', '5,3', '6,3'])
    const specs = trickResultSpecs(tile, 42, { holes, n })
    expect(specs).toHaveLength(5)
    for (const s of specs) {
      expect(s.id).toBe('gate-shear')
      expect(s.shape).toBe('box')
      expect(s.material).toBe('stride')
      expect(s.size).toEqual([0.9, 0.04, 0.9])
      expect(s.glow).toBe(shearCfg.energyGlow)
      expect(s.centre[1]).toBeCloseTo(floorY - shearCfg.energyDepth, 6)
    }
  })

  it('builds deterministic non-empty results for stride-vent and gravity-inversion-tile', () => {
    const floorY = 0.5
    const ventTile = makeTile('stride-vent', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const ventSpecs = trickResultSpecs(ventTile, 77)
    expect(ventSpecs.length).toBe(2 + strideVentCfg.lipStones)
    expect(ventSpecs).toEqual(trickResultSpecs(ventTile, 77))
    const holeDisc = ventSpecs.find((s) => s.shape === 'disc' && s.size[0] === strideVentCfg.ventSize)
    const strideDisc = ventSpecs.find((s) => s.shape === 'disc' && s.material === 'stride')
    const stones = ventSpecs.filter((s) => s.material === 'basalt')
    expect(holeDisc).toBeDefined()
    expect(strideDisc?.glow).toBe(strideVentCfg.glow)
    expect(stones).toHaveLength(strideVentCfg.lipStones)

    const gravTile = makeTile('gravity-inversion-tile', { centre: [0.5, floorY + TRICK_TILES.lift, 0.5] })
    const gravSpecs = trickResultSpecs(gravTile, 88)
    expect(gravSpecs).toHaveLength(1)
    expect(gravSpecs).toEqual(trickResultSpecs(gravTile, 88))
    expect(gravSpecs[0].shape).toBe('ring')
    expect(gravSpecs[0].segments).toBe(6)
    expect(gravSpecs[0].material).toBe('rune')
    expect(gravSpecs[0].size[0]).toBe(gravityCfg.runeSize)
    expect(gravSpecs[0].glow).toBe(gravityCfg.glow)
  })

  it('has positive timelines, flares gravity-inversion-tile, and settles poses to {0, 0, 1}', () => {
    for (const id of ['gate-shear', 'stride-vent', 'gravity-inversion-tile'] as const) {
      const total = trickSpringTimeline(id)
      expect(total).toBeGreaterThan(0)
      expect(trickSpringPose(id, 'part', 0, total, [0, 0, 0])).toEqual({ dy: 0, dz: 0, scale: 1 })
      expect(trickSpringPose(id, 'part', 0, total + 1, [0, 0, 0])).toEqual({ dy: 0, dz: 0, scale: 1 })
    }

    expect(
      trickSpringPose('gravity-inversion-tile', 'rune', 0, gravityCfg.flare * 0.5, [0, 0.028, 0]).scale,
    ).toBeCloseTo(1.12, 6)
    expect(
      trickSpringPose('gravity-inversion-tile', 'rune', 0, gravityCfg.flare, [0, 0.028, 0]),
    ).toEqual({ dy: 0, dz: 0, scale: 1 })
  })

  it('builds TerrainProps meshes for gate-shear, stride-vent, and gravity-inversion-tile and disposes cleanly', () => {
    const n = 10
    const holes = new Set(['4,5', '5,5', '6,5'])
    const shearTile = makeTile('gate-shear', { centre: [0.5, TRICK_TILES.lift, 0.5] })
    const specs = [
      ...trickResultSpecs(shearTile, 11, { holes, n }),
      ...trickResultSpecs(makeTile('stride-vent'), 11),
      ...trickResultSpecs(makeTile('gravity-inversion-tile'), 11),
    ]
    const expectedCount = 3 + (2 + strideVentCfg.lipStones) + 1
    expect(specs).toHaveLength(expectedCount)

    const props = new TerrainProps(specs)
    const meshes = props.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(expectedCount)

    const matSpies = [...new Set(meshes.map((m) => m.material as THREE.Material))].map((m) =>
      vi.spyOn(m, 'dispose'),
    )
    const geomSpies = [...new Set(meshes.map((m) => m.geometry))].map((g) => vi.spyOn(g, 'dispose'))

    props.dispose()
    expect(props.group.children).toHaveLength(0)
    for (const spy of matSpies) expect(spy).toHaveBeenCalledTimes(1)
    for (const spy of geomSpies) expect(spy).toHaveBeenCalledTimes(1)
  })
})
