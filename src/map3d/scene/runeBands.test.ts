import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { makePlan, type Plan, type Sq } from '../plan/layout'
import { INSCRIPTIONS, inscriptionFor } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { reviewLook } from '../review/room'
import { shotById } from '../review/shots'
import { RuneBands, runeBandLayout } from './runeBands'
import runeBandsText from './runeBands.ts?raw'

const RUNE_BANDS = map3dData.runeBands
const WALLS = map3dData.walls
const FLOOR_LIKE = new Set(['floor', 'door', 'entry', 'drop'])

function buildCombatRoom(seed: number, floor: number): Room {
  const rng = seeded(seed)
  const base = generateRoom(floor, seed, 'combat', rng)
  const room: Room = {
    ...base,
    encounter: generateEncounter(floor, false, [6, 6, 6, 6], 6, rng),
  }
  return { ...room, map: placeMap(room, rng) }
}

function makeRoomPlan(seed: number, floor = 1) {
  const room = buildCombatRoom(seed, floor)
  const look = roomLook(playerView(room), 'run-test')!
  return { look, plan: makePlan(look) }
}

function makeSyntheticPlan(n: number): Plan {
  const sq: Sq[] = Array.from({ length: n * n }, (_, idx) => {
    const x = idx % n
    const y = Math.floor(idx / n)
    const border = x === 0 || y === 0 || x === n - 1 || y === n - 1
    return { kind: border ? 'wall' : 'floor', h: 0, top: border ? 5 : 0, arch: false }
  })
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

function inwardCoords(sx: number, sy: number, n: number): [number, number] {
  if (sy === 0) return [sx, 1]
  if (sy === n - 1) return [sx, n - 2]
  if (sx === 0) return [1, sy]
  return [n - 2, sy]
}

describe('runeBandLayout', () => {
  it('is deterministic for the same plan and seed', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { look, plan } = makeRoomPlan(seed, 1 + (seed % 4))
      expect(runeBandLayout(plan, look.seed)).toEqual(runeBandLayout(plan, look.seed))
    }
  })

  it('places every band on a pilaster square with a floor-like inward neighbour and clears doors and entries', () => {
    const spacing = WALLS.pilasterSpacing
    const targetMod = Math.floor(spacing / 2)
    let totalBands = 0

    for (let seed = 1; seed <= 20; seed++) {
      const { look, plan } = makeRoomPlan(100 + seed, 1 + (seed % 4))
      const bands = runeBandLayout(plan, look.seed)
      const half = plan.n / 2
      totalBands += bands.length

      for (let i = 0; i < bands.length; i++) {
        const band = bands[i]
        const [sx, sy] = band.square
        const sq = plan.sq[sy * plan.n + sx]
        expect(sq.kind).toBe('wall')

        const onNS = sy === 0 || sy === plan.n - 1
        const onWE = sx === 0 || sx === plan.n - 1
        expect(onNS !== onWE).toBe(true)
        const along = onNS ? sx : sy
        expect(along % spacing).toBe(targetMod)

        const [ix, iy] = inwardCoords(sx, sy, plan.n)
        const inward = plan.sq[iy * plan.n + ix]
        expect(FLOOR_LIKE.has(inward.kind)).toBe(true)

        for (const d of plan.doors) {
          expect(Math.max(Math.abs(sx - d.x), Math.abs(sy - d.y))).toBeGreaterThan(1)
        }
        for (const e of plan.entry) {
          expect(Math.max(Math.abs(sx - e.x), Math.abs(sy - e.y))).toBeGreaterThan(1)
        }

        // Centre sits on the pilaster's room-facing edge offset proud into the room.
        const edgeX = onNS ? sx - half + 0.5 : sx === 0 ? -half + 1 : half - 1
        const edgeZ = onNS ? (sy === 0 ? -half + 1 : half - 1) : sy - half + 0.5
        expect(band.position[0]).toBeCloseTo(edgeX + band.normal[0] * RUNE_BANDS.proud, 6)
        expect(band.position[1]).toBeCloseTo(inward.h + RUNE_BANDS.centreHeight, 6)
        expect(band.position[2]).toBeCloseTo(edgeZ + band.normal[1] * RUNE_BANDS.proud, 6)

        // Normal is unit length and points toward the room centre side.
        expect(band.normal[0] * band.normal[0] + band.normal[1] * band.normal[1]).toBeCloseTo(1, 6)
        const toCentreDot = (0 - band.position[0]) * band.normal[0] + (0 - band.position[2]) * band.normal[1]
        expect(toCentreDot).toBeGreaterThan(0)

        // Inscription is deterministically seeded with salt + index.
        expect(band.inscription).toBe(inscriptionFor(look.seed, RUNE_BANDS.salt + i))
        expect(INSCRIPTIONS.lines).toContain(band.inscription)
      }
    }

    expect(totalBands).toBeGreaterThan(0)
  })

  it('accepts drop inward neighbours, skips non-floor-like inward squares, and respects Chebyshev distance 1', () => {
    const plan = makeSyntheticPlan(10)
    // With spacing = 3 (mod = 1), pilaster coordinates along walls are 1, 4, 7.
    // Give (1, 1) a 'drop' with height -2.
    plan.sq[1 * 10 + 1] = { kind: 'drop', h: -2, top: -2, arch: false }
    // Give (4, 1) a 'void' (should skip (4, 0)).
    plan.sq[1 * 10 + 4] = { kind: 'void', h: -12, top: -12, arch: false }
    // Give (7, 8) a 'block' (should skip (7, 9)).
    plan.sq[8 * 10 + 7] = { kind: 'block', h: 0, top: 3, arch: false }
    // Place a door near (0, 7) at (0, 6) and an entry near (9, 4) at (8, 5) (diagonal Chebyshev 1).
    plan.doors.push({ x: 0, y: 6, side: 'west', exit: 1 })
    plan.entry.push({ x: 8, y: 5 })

    const bands = runeBandLayout(plan, 42)
    const keys = new Set(bands.map((b) => `${b.square[0]},${b.square[1]}`))

    expect(keys.has('1,0')).toBe(true)
    const dropBand = bands.find((b) => b.square[0] === 1 && b.square[1] === 0)!
    expect(dropBand.position[1]).toBeCloseTo(-2 + RUNE_BANDS.centreHeight, 6)

    expect(keys.has('4,0')).toBe(false)
    expect(keys.has('7,9')).toBe(false)
    expect(keys.has('0,7')).toBe(false)
    expect(keys.has('9,4')).toBe(false)

    // Too small to have non-corner border squares.
    expect(runeBandLayout(makeSyntheticPlan(2), 42)).toEqual([])
  })

  it('contains no Math.random or trig calls and does not import RoomLook/map3dLook', () => {
    expect(runeBandsText).not.toMatch(/\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/)
    expect(runeBandsText).not.toMatch(/RoomLook|map3dLook/)
  })
})

describe('RuneBands', () => {
  it('places bands in R2, hides at boost 0, shows with glow = glow * 3 at boost 3, and caps lights', () => {
    const r2 = shotById('r2')!
    const look = reviewLook(r2.room)
    const plan = makePlan(look)
    const specs = runeBandLayout(plan, look.seed)
    expect(specs.length).toBeGreaterThan(RUNE_BANDS.lights)

    const bands = new RuneBands(plan, look.seed)
    const meshes = bands.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    const lights = bands.group.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)

    expect(meshes).toHaveLength(specs.length)
    expect(lights.length).toBeGreaterThan(0)
    expect(lights.length).toBeLessThanOrEqual(RUNE_BANDS.lights)
    for (const light of lights) {
      expect(light.castShadow).toBe(false)
    }

    // Check each mesh faces into the room along its spec normal.
    for (let i = 0; i < meshes.length; i++) {
      const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(meshes[i].quaternion)
      expect(forward.x).toBeCloseTo(specs[i].normal[0], 6)
      expect(forward.y).toBeCloseTo(0, 6)
      expect(forward.z).toBeCloseTo(specs[i].normal[1], 6)
    }

    // Starts hidden at boost 0.
    expect(bands.group.visible).toBe(false)
    for (const mesh of meshes) {
      const mat = mesh.material as THREE.ShaderMaterial
      expect(mat.uniforms.uRuneGlow.value).toBe(0)
    }
    for (const light of lights) {
      expect(light.intensity).toBe(0)
    }

    // Bright rune-light boost = 3 shows the group with glow * 3 and scaled light intensities.
    bands.setRuneLight(3)
    expect(bands.group.visible).toBe(true)
    for (const mesh of meshes) {
      const mat = mesh.material as THREE.ShaderMaterial
      expect(mat.uniforms.uRuneGlow.value).toBeCloseTo(RUNE_BANDS.glow * 3, 6)
    }
    for (const light of lights) {
      expect(light.intensity).toBeCloseTo(RUNE_BANDS.lightIntensity * 3, 6)
    }

    // Setting back to 0 hides the group and zeroes glow and lights.
    bands.setRuneLight(0)
    expect(bands.group.visible).toBe(false)
    for (const mesh of meshes) {
      const mat = mesh.material as THREE.ShaderMaterial
      expect(mat.uniforms.uRuneGlow.value).toBe(0)
    }
    for (const light of lights) {
      expect(light.intensity).toBe(0)
    }

    bands.dispose()
  })

  it('hides camera-side bands on updateCutaway and frees all resources once on dispose', () => {
    const plan = makeSyntheticPlan(10)
    const specs = runeBandLayout(plan, 77)
    expect(specs.length).toBeGreaterThan(RUNE_BANDS.lights)

    const texDispose = vi.spyOn(THREE.DataTexture.prototype, 'dispose')
    try {
      const bands = new RuneBands(plan, 77)
      const meshes = bands.group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
      const lights = bands.group.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
      expect(lights.length).toBeLessThanOrEqual(RUNE_BANDS.lights)

      // Cutaway from south (+Z): south-wall bands hide, north-wall bands remain visible.
      bands.updateCutaway(new THREE.Vector2(0, 1), 1, plan.n / 2)
      const southMesh = meshes.find((_, i) => specs[i].side === 'south')!
      const northMesh = meshes.find((_, i) => specs[i].side === 'north')!
      expect(southMesh.visible).toBe(false)
      expect(northMesh.visible).toBe(true)

      // Top-down / no cutaway restores all bands.
      bands.updateCutaway(new THREE.Vector2(0, 1), 0, plan.n / 2)
      for (const m of meshes) expect(m.visible).toBe(true)

      const geomDispose = vi.spyOn(meshes[0].geometry, 'dispose')
      const matDisposes = meshes.map((m) => vi.spyOn(m.material as THREE.ShaderMaterial, 'dispose'))
      const lightDisposes = lights.map((l) => vi.spyOn(l, 'dispose'))

      bands.dispose()
      bands.dispose()

      expect(geomDispose).toHaveBeenCalledTimes(1)
      for (const spy of matDisposes) expect(spy).toHaveBeenCalledTimes(1)
      for (const spy of lightDisposes) expect(spy).toHaveBeenCalledTimes(1)
      expect(texDispose).toHaveBeenCalledTimes(specs.length)
      expect(bands.group.children).toHaveLength(0)

      // Post-dispose calls remain safe no-ops.
      bands.setRuneLight(3)
      bands.updateCutaway(new THREE.Vector2(0, 1), 1, plan.n / 2)
      expect(bands.group.children).toHaveLength(0)
    } finally {
      texDispose.mockRestore()
    }
  })
})
