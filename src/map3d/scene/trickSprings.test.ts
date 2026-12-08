import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { BoardPiece } from '../../screens/BattleBoard'
import type { Plan, Sq } from '../plan/layout'
import { TerrainProps } from './props'
import { TRICK_SPRINGS, trickResultSpecs, trickSpringPose, trickSpringTimeline } from './trickSprings'
import trickSpringsText from './trickSprings.ts?raw'
import { TRICK_TILES, trickTileSpecs, type TrickTileSpec } from './trickTiles'

const snapCfg = map3dData.trickSprings['snap-pillar']
const shatterCfg = map3dData.trickSprings['shatter-step']
const crushCfg = map3dData.trickSprings['crushing-columns']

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

  it('builds 2 * perRow basalt columns for crushing-columns split evenly between z = centre ± rest', () => {
    const floorY = 0.5
    const tile = makeTile('crushing-columns', { centre: [1.5, floorY + TRICK_TILES.lift, -2.5] })
    const specs = trickResultSpecs(tile, 7)

    expect(specs).toHaveLength(2 * crushCfg.perRow)
    const north = specs.filter((s) => s.centre[2] < tile.centre[2])
    const south = specs.filter((s) => s.centre[2] > tile.centre[2])
    expect(north).toHaveLength(crushCfg.perRow)
    expect(south).toHaveLength(crushCfg.perRow)

    for (const s of north) {
      expect(s.id).toBe('crushing-columns')
      expect(s.shape).toBe('hexPrism')
      expect(s.material).toBe('basalt')
      expect(s.centre[2]).toBeCloseTo(tile.centre[2] - crushCfg.rest, 6)
      expect(s.centre[1]).toBeCloseTo(floorY + crushCfg.height * 0.5, 6)
      expect(Math.abs(s.centre[0] - tile.centre[0])).toBeLessThanOrEqual(crushCfg.rowLength * 0.5 + 1e-6)
    }
    for (const s of south) {
      expect(s.id).toBe('crushing-columns')
      expect(s.shape).toBe('hexPrism')
      expect(s.material).toBe('basalt')
      expect(s.centre[2]).toBeCloseTo(tile.centre[2] + crushCfg.rest, 6)
      expect(s.centre[1]).toBeCloseTo(floorY + crushCfg.height * 0.5, 6)
      expect(Math.abs(s.centre[0] - tile.centre[0])).toBeLessThanOrEqual(crushCfg.rowLength * 0.5 + 1e-6)
    }
  })

  it('is deterministic for the same tile and seed, varies shard scatter across seeds, and returns [] for unknown ids', () => {
    for (const id of ['snap-pillar', 'shatter-step', 'crushing-columns'] as const) {
      const tile = makeTile(id)
      expect(trickResultSpecs(tile, 123)).toEqual(trickResultSpecs(tile, 123))
    }

    const shatterA = trickResultSpecs(makeTile('shatter-step'), 123)
    const shatterB = trickResultSpecs(makeTile('shatter-step'), 456)
    expect(shatterA.map((s) => s.centre)).not.toEqual(shatterB.map((s) => s.centre))

    expect(trickResultSpecs(makeTile('static-vent'), 123)).toEqual([])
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
    const expectedCount = 1 + TRICK_SPRINGS['shatter-step'].count + 2 * TRICK_SPRINGS['crushing-columns'].perRow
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
