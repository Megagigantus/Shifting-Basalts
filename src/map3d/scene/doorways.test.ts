import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { makePlan } from '../plan/layout'
import { INSCRIPTIONS, inscriptionFor } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { reviewLook } from '../review/room'
import { shotById } from '../review/shots'
import { Doorways, doorwayLayout, plaqueLayout, type DoorwayBox } from './doorways'
import doorwaysText from './doorways.ts?raw'

function buildCombatRoom(seed: number, floor: number, overrides: Partial<Room> = {}): Room {
  const rng = seeded(seed)
  const base = { ...generateRoom(floor, seed, 'combat', rng), ...overrides }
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

const DOORWAYS = map3dData.doorways

describe('doorwayLayout', () => {
  it('is deterministic for the same plan and seed', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const { look, plan } = makeRoomPlan(seed, 1 + (seed % 4))
      const a = doorwayLayout(plan, look.seed)
      const b = doorwayLayout(plan, look.seed)
      expect(a).toEqual(b)
    }
  })

  it('produces one spec per plan door with matching exit numbers, world centres, and lintel bounds', () => {
    const expectedCenterYOffset = DOORWAYS.lintelHeight + DOORWAYS.lintelThickness * 0.5
    const minAlongSpan = 1 + 2 * DOORWAYS.lintelOverhang

    for (let seed = 1; seed <= 15; seed++) {
      const { look, plan } = makeRoomPlan(100 + seed, 1 + (seed % 4))
      const specs = doorwayLayout(plan, look.seed)

      expect(specs).toHaveLength(plan.doors.length)
      expect(specs.map((s) => s.exit)).toEqual(plan.doors.map((d) => d.exit))

      for (let i = 0; i < plan.doors.length; i++) {
        const door = plan.doors[i]
        const spec = specs[i]
        const half = plan.n / 2
        const expectedX = door.x - half + 0.5
        const expectedZ = door.y - half + 0.5
        const expectedFloor = plan.sq[door.y * plan.n + door.x].h

        expect(spec.exit).toBe(door.exit)
        expect(spec.side).toBe(door.side)
        expect(spec.centre.x).toBeCloseTo(expectedX, 6)
        expect(spec.centre.z).toBeCloseTo(expectedZ, 6)
        expect(spec.floor).toBeCloseTo(expectedFloor, 6)

        // Normal and axis must be orthogonal unit vectors in XZ.
        expect(spec.normal[0] * spec.normal[0] + spec.normal[1] * spec.normal[1]).toBeCloseTo(1, 6)
        expect(spec.axis[0] * spec.axis[0] + spec.axis[1] * spec.axis[1]).toBeCloseTo(1, 6)
        expect(spec.normal[0] * spec.axis[0] + spec.normal[1] * spec.axis[1]).toBeCloseTo(0, 6)

        // Lintel position and span.
        expect(spec.lintel.centre[0]).toBeCloseTo(expectedX, 6)
        expect(spec.lintel.centre[1]).toBeCloseTo(expectedFloor + expectedCenterYOffset, 6)
        expect(spec.lintel.centre[2]).toBeCloseTo(expectedZ, 6)
        expect(spec.lintel.size[1]).toBeCloseTo(DOORWAYS.lintelThickness, 6)

        const alongSpan =
          Math.abs(spec.axis[0]) * spec.lintel.size[0] + Math.abs(spec.axis[1]) * spec.lintel.size[2]
        const depthSpan =
          Math.abs(spec.normal[0]) * spec.lintel.size[0] + Math.abs(spec.normal[1]) * spec.lintel.size[2]
        expect(alongSpan).toBeGreaterThanOrEqual(minAlongSpan - 1e-6)
        expect(depthSpan).toBeCloseTo(DOORWAYS.lintelDepth, 6)
      }
    }
  })

  it('builds arch ring stones and jambs, drops keystone on broken arches, and ignores exit state', () => {
    let archCount = 0
    let plainCount = 0
    let brokenCount = 0
    let intactArchCount = 0

    expect(doorwayLayout).toHaveLength(2)

    for (let seed = 1; seed <= 30; seed++) {
      const { look, plan } = makeRoomPlan(200 + seed, 1 + (seed % 4))
      const specs = doorwayLayout(plan, look.seed)
      const specsRepeat = doorwayLayout(plan, look.seed)
      expect(specs).toEqual(specsRepeat)

      for (const spec of specs) {
        expect('trueExit' in spec).toBe(false)
        expect('revealed' in spec).toBe(false)
        expect('dm' in spec).toBe(false)

        expect(spec.jambs).toHaveLength(2)
        const jambAlongs = spec.jambs.map(
          (j) => (j.centre[0] - spec.centre.x) * spec.axis[0] + (j.centre[2] - spec.centre.z) * spec.axis[1],
        )
        expect(jambAlongs[0] * jambAlongs[1]).toBeLessThan(0)
        expect(Math.abs(jambAlongs[0])).toBeCloseTo(0.5 + DOORWAYS.jambWidth * 0.5, 6)
        expect(Math.abs(jambAlongs[1])).toBeCloseTo(0.5 + DOORWAYS.jambWidth * 0.5, 6)

        if (!spec.arch) {
          plainCount++
          expect(spec.brokenSide).toBe(0)
          expect(spec.stones).toHaveLength(0)
          expect(spec.spandrels).toHaveLength(0)
          continue
        }

        archCount++
        const lintelBottom = spec.floor + DOORWAYS.lintelHeight
        const minStoneY = lintelBottom - DOORWAYS.archRise - DOORWAYS.archRing
        const maxAlong = 0.5 + DOORWAYS.archRing

        for (const stone of spec.stones) {
          expect(stone.centre[1]).toBeGreaterThanOrEqual(minStoneY - 1e-6)
          expect(stone.centre[1]).toBeLessThanOrEqual(lintelBottom + 1e-6)
          const along =
            (stone.centre[0] - spec.centre.x) * spec.axis[0] +
            (stone.centre[2] - spec.centre.z) * spec.axis[1]
          expect(Math.abs(along)).toBeLessThanOrEqual(maxAlong + 1e-6)
        }

        if (spec.brokenSide === 0) {
          intactArchCount++
          expect(spec.stones).toHaveLength(DOORWAYS.archSegments)
        } else {
          brokenCount++
          expect(spec.stones.length).toBeLessThan(DOORWAYS.archSegments)
          // Keystone sits centred at along === 0 and must be among the missing stones.
          const hasKeystone = spec.stones.some((stone) => {
            const along =
              (stone.centre[0] - spec.centre.x) * spec.axis[0] +
              (stone.centre[2] - spec.centre.z) * spec.axis[1]
            return Math.abs(along) < 0.05
          })
          expect(hasKeystone).toBe(false)
        }
      }
    }

    expect(archCount).toBeGreaterThan(0)
    expect(plainCount).toBeGreaterThan(0)
    expect(brokenCount).toBeGreaterThan(0)
    expect(intactArchCount).toBeGreaterThan(0)
  })

  it('picks deterministic inscription text from lintel-inscriptions.json', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { look, plan } = makeRoomPlan(300 + seed, 1 + (seed % 4))
      const specs = doorwayLayout(plan, look.seed)
      for (const spec of specs) {
        expect(INSCRIPTIONS.lines).toContain(spec.inscription)
        expect(spec.inscription).toBe(inscriptionFor(look.seed, spec.exit))
      }
    }
  })

  it('contains no Math.random calls and does not import RoomLook/map3dLook', () => {
    expect(doorwaysText).not.toMatch(/\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/)
    expect(doorwaysText).not.toMatch(/RoomLook|map3dLook/)
  })
})

const PLAQUE = map3dData.plaque

function boxHalfExtents(box: DoorwayBox, normal: [number, number]): [number, number, number] {
  if (!box.roll) return [box.size[0] * 0.5, box.size[1] * 0.5, box.size[2] * 0.5]
  const c = Math.abs(Math.cos(box.roll))
  const s = Math.abs(Math.sin(box.roll))
  const ax = Math.abs(normal[1])
  const az = Math.abs(normal[0])
  const along = ax * box.size[0] + az * box.size[2]
  const depth = Math.abs(normal[0]) * box.size[0] + Math.abs(normal[1]) * box.size[2]
  const rotAlong = along * c + box.size[1] * s
  const rotY = along * s + box.size[1] * c
  return [
    (ax * rotAlong + Math.abs(normal[0]) * depth) * 0.5,
    rotY * 0.5,
    (az * rotAlong + Math.abs(normal[1]) * depth) * 0.5,
  ]
}

function boxesOverlap(a: DoorwayBox, normalA: [number, number], b: DoorwayBox, normalB: [number, number]): boolean {
  const ha = boxHalfExtents(a, normalA)
  const hb = boxHalfExtents(b, normalB)
  return (
    Math.abs(a.centre[0] - b.centre[0]) < ha[0] + hb[0] - 1e-6 &&
    Math.abs(a.centre[1] - b.centre[1]) < ha[1] + hb[1] - 1e-6 &&
    Math.abs(a.centre[2] - b.centre[2]) < ha[2] + hb[2] - 1e-6
  )
}

function makeR3Plan() {
  const look = reviewLook({
    seed: 303,
    floor: 2,
    shape: 'tiered-stair',
    size: 'medium',
    elevation: 1,
    lighting: 'dim-seam-light',
    terrain: [],
  })
  return { look, plan: makePlan(look) }
}

describe('plaqueLayout and Doorways plaque', () => {
  it('returns null for a non-stair room', () => {
    const look = reviewLook({
      seed: 101,
      floor: 1,
      shape: 'column-forest',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const plan = makePlan(look)
    expect(plan.stairRise).toBeUndefined()
    expect(plaqueLayout(plan, look.seed)).toBeNull()
  })

  it('places the R3 plaque on the wall opposite the entrance, facing into the room, at centreHeight above the top tier floor', () => {
    const { look, plan } = makeR3Plan()
    expect(plan.stairRise).toBeDefined()

    const spec = plaqueLayout(plan, look.seed)
    expect(spec).not.toBeNull()
    const plaque = spec!

    // R3 enters from the south, so the top of the stair is the north wall facing south (+Z).
    expect(plan.entrySide).toBe('south')
    expect(plaque.side).toBe('north')
    expect(plaque.normal.map((v) => v + 0)).toEqual([0, 1])
    expect(plaque.axis).toEqual([1, 0])

    const half = plan.n / 2
    const expectedFaceZ = -half + 1
    const expectedSlabZ = expectedFaceZ + (PLAQUE.proud - PLAQUE.size[2] * 0.5)
    expect(plaque.slab.centre[2]).toBeCloseTo(expectedSlabZ, 6)
    expect(plaque.slab.size).toEqual(PLAQUE.size)
    expect(plaque.borders).toHaveLength(4)

    // Top tier floor height for R3 (medium 4-tier stair) and over-door plaque height above it.
    const topTierFloor = plan.sq[1 * plan.n + Math.floor(half)].h
    expect(plaque.floor).toBeCloseTo(topTierFloor, 6)
    const minOverDoor = Math.max(
      PLAQUE.overDoorHeight,
      DOORWAYS.lintelHeight + DOORWAYS.lintelThickness + PLAQUE.size[1] * 0.5 + PLAQUE.doorClearance,
    )
    expect(plaque.centre[1] - plaque.floor).toBeCloseTo(minOverDoor, 6)

    // Uses the seeded rune inscription.
    expect(plaque.inscription).toBe(inscriptionFor(look.seed, PLAQUE.plaqueSalt))
    expect(INSCRIPTIONS.lines).toContain(plaque.inscription)

    // Light sits in front of the plaque face.
    expect(plaque.light.position[2]).toBeGreaterThan(plaque.slab.centre[2])
    expect(plaque.light.intensity).toBeCloseTo(PLAQUE.lightIntensity, 6)
    expect(plaque.light.distance).toBeCloseTo(PLAQUE.lightDistance, 6)
  })

  it('keeps the R3 plaque clear of every doorway box from doorwayLayout', () => {
    const { look, plan } = makeR3Plan()
    const plaque = plaqueLayout(plan, look.seed)!
    const doorways = doorwayLayout(plan, look.seed)
    expect(plaque).not.toBeNull()
    expect(doorways.some((d) => d.side === plaque.side)).toBe(true)

    const plaqueBoxes = [plaque.slab, ...plaque.borders]
    for (const d of doorways) {
      const doorBoxes = [d.lintel, ...d.stones, ...d.spandrels, ...d.jambs]
      for (const pb of plaqueBoxes) {
        for (const db of doorBoxes) {
          expect(boxesOverlap(pb, plaque.normal, db, d.normal)).toBe(false)
        }
      }
      if (d.side === plaque.side) {
        const plaqueBottom = plaque.slab.centre[1] - plaque.slab.size[1] * 0.5
        const lintelTop = d.lintel.centre[1] + d.lintel.size[1] * 0.5
        if (plaqueBottom < lintelTop - 1e-6) {
          const doorMin = Math.min(...doorBoxes.map((b) => b.centre[0] - b.size[0] * 0.5))
          const doorMax = Math.max(...doorBoxes.map((b) => b.centre[0] + b.size[0] * 0.5))
          const plaqueMin = plaque.slab.centre[0] - plaque.slab.size[0] * 0.5
          const plaqueMax = plaque.slab.centre[0] + plaque.slab.size[0] * 0.5
          const gap = Math.max(doorMin - plaqueMax, plaqueMin - doorMax)
          expect(gap).toBeGreaterThanOrEqual(PLAQUE.doorClearance - 1e-6)
        }
      }
    }
  })

  it('projects the R3 plaque centre inside the R3 camera view (NDC -1 to 1)', () => {
    const { look, plan } = makeR3Plan()
    const plaque = plaqueLayout(plan, look.seed)!
    expect(plaque).not.toBeNull()

    const r3 = shotById('r3')
    // The frozen pose may be re-aimed; what matters is that the plaque stays in view.
    expect(r3?.pose).toBeDefined()
    const pose = r3!.pose!

    const camera = new THREE.PerspectiveCamera(pose.fov, 1, 0.1, 200)
    camera.position.set(pose.pos[0], pose.pos[1], pose.pos[2])
    camera.lookAt(pose.target[0], pose.target[1], pose.target[2])
    camera.updateMatrixWorld(true)

    const ndc = new THREE.Vector3(plaque.centre[0], plaque.centre[1], plaque.centre[2]).project(camera)
    expect(ndc.x).toBeGreaterThanOrEqual(-1)
    expect(ndc.x).toBeLessThanOrEqual(1)
    expect(ndc.y).toBeGreaterThanOrEqual(-1)
    expect(ndc.y).toBeLessThanOrEqual(1)
    expect(ndc.z).toBeGreaterThanOrEqual(-1)
    expect(ndc.z).toBeLessThanOrEqual(1)
  })

  it('is deterministic and returns null when no clear wall span fits', () => {
    const { look, plan } = makeR3Plan()
    expect(plaqueLayout(plan, look.seed)).toEqual(plaqueLayout(plan, look.seed))

    // Without doorways on the north wall, the plaque centres over the stair column.
    const noNorthDoorsPlan = {
      ...plan,
      sq: plan.sq.map((s, idx) => (idx < plan.n && s.kind === 'door' ? { ...s, kind: 'wall' as const } : s)),
      doors: plan.doors.filter((d) => d.side !== 'north'),
    }
    const centred = plaqueLayout(noNorthDoorsPlan, look.seed)!
    expect(centred).not.toBeNull()
    expect(centred.centre[0]).toBeCloseTo(0, 6)

    // Crowding the north wall with doorways leaves no room to clear every doorway.
    const crowdedPlan = {
      ...noNorthDoorsPlan,
      doors: [
        { x: 2, y: 0, side: 'north' as const, exit: 1 },
        { x: 5, y: 0, side: 'north' as const, exit: 2 },
        { x: 7, y: 0, side: 'north' as const, exit: 3 },
      ],
    }
    expect(plaqueLayout(crowdedPlan, look.seed)).toBeNull()
  })

  it('builds the plaque meshes and warm light in Doorways and disposes all plaque resources cleanly', () => {
    const { look, plan } = makeR3Plan()
    const doorSpecs = doorwayLayout(plan, look.seed)
    const plaqueSpec = plaqueLayout(plan, look.seed)!
    expect(plaqueSpec).not.toBeNull()

    const texDispose = vi.spyOn(THREE.DataTexture.prototype, 'dispose')
    try {
      const doorways = new Doorways(plan, look.seed)
      const findMeshAt = (c: [number, number, number]) =>
        doorways.group.children.find(
          (obj): obj is THREE.Mesh =>
            obj instanceof THREE.Mesh &&
            Math.abs(obj.position.x - c[0]) < 1e-6 &&
            Math.abs(obj.position.y - c[1]) < 1e-6 &&
            Math.abs(obj.position.z - c[2]) < 1e-6,
        )

      const slabMesh = findMeshAt(plaqueSpec.slab.centre)!
      expect(slabMesh).toBeDefined()
      expect(slabMesh.castShadow).toBe(true)
      expect(slabMesh.receiveShadow).toBe(true)
      expect(Array.isArray(slabMesh.material)).toBe(true)
      const slabMats = slabMesh.material as THREE.Material[]
      expect(slabMats).toHaveLength(6)
      // North wall plaque faces +Z (index 4).
      const runeMat = slabMats[4] as THREE.MeshStandardMaterial
      const basaltMat = slabMats[0] as THREE.MeshStandardMaterial
      expect(runeMat).not.toBe(basaltMat)

      const borderMeshes = plaqueSpec.borders.map((b) => findMeshAt(b.centre)!)
      expect(borderMeshes).toHaveLength(4)
      // The border is a polished brass frame shared by all four sides, not basalt.
      const frameMat = borderMeshes[0].material as THREE.MeshStandardMaterial
      expect(frameMat).not.toBe(basaltMat)
      expect(frameMat.metalness).toBeCloseTo(PLAQUE.frameMetalness, 6)
      for (const bm of borderMeshes) {
        expect(bm).toBeDefined()
        expect(bm.material).toBe(frameMat)
      }

      const plaqueLight = doorways.group.children.find(
        (obj): obj is THREE.PointLight =>
          obj instanceof THREE.PointLight &&
          Math.abs(obj.position.x - plaqueSpec.light.position[0]) < 1e-6 &&
          Math.abs(obj.position.y - plaqueSpec.light.position[1]) < 1e-6 &&
          Math.abs(obj.position.z - plaqueSpec.light.position[2]) < 1e-6,
      )!
      expect(plaqueLight).toBeDefined()
      expect(plaqueLight.castShadow).toBe(false)
      expect(plaqueLight.intensity).toBeCloseTo(PLAQUE.lightIntensity, 6)
      expect(plaqueLight.distance).toBeCloseTo(PLAQUE.lightDistance, 6)

      const slabGeomDispose = vi.spyOn(slabMesh.geometry, 'dispose')
      const borderGeomDisposes = borderMeshes.map((m) => vi.spyOn(m.geometry, 'dispose'))
      const runeMatDispose = vi.spyOn(runeMat, 'dispose')
      const basaltMatDispose = vi.spyOn(basaltMat, 'dispose')
      const frameMatDispose = vi.spyOn(frameMat, 'dispose')
      const lightDispose = vi.spyOn(plaqueLight, 'dispose')

      doorways.dispose()
      doorways.dispose()

      expect(slabGeomDispose).toHaveBeenCalledTimes(1)
      for (const spy of borderGeomDisposes) expect(spy).toHaveBeenCalledTimes(1)
      expect(runeMatDispose).toHaveBeenCalledTimes(1)
      expect(basaltMatDispose).toHaveBeenCalledTimes(1)
      expect(frameMatDispose).toHaveBeenCalledTimes(1)
      expect(lightDispose).toHaveBeenCalledTimes(1)
      expect(texDispose).toHaveBeenCalledTimes(doorSpecs.length + 1)
      expect(doorways.group.children).toHaveLength(0)
    } finally {
      texDispose.mockRestore()
    }
  })

  it('centres the plaque above a stair-head exit door and clears the lintel top', () => {
    const look = reviewLook({
      seed: 303,
      floor: 2,
      shape: 'tiered-stair',
      size: 'medium',
      elevation: 1,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const plan = makePlan(look)
    const plaque = plaqueLayout(plan, look.seed)!
    expect(plaque).not.toBeNull()

    const doorways = doorwayLayout(plan, look.seed)
    const headDoor = doorways.find((d) => d.side === plaque.side)!
    expect(headDoor).toBeDefined()

    const doorAlong = headDoor.centre.x * plaque.axis[0] + headDoor.centre.z * plaque.axis[1]
    const plaqueAlong = plaque.centre[0] * plaque.axis[0] + plaque.centre[2] * plaque.axis[1]
    expect(Math.abs(plaqueAlong - doorAlong)).toBeLessThan(1e-6)

    const plaqueBottom = plaque.slab.centre[1] - plaque.slab.size[1] * 0.5
    const lintelTop = headDoor.lintel.centre[1] + headDoor.lintel.size[1] * 0.5
    expect(plaqueBottom).toBeGreaterThan(lintelTop)
  })
})
