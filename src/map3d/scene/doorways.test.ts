import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import { placeMap } from '../../rules/battleMap'
import { generateEncounter } from '../../rules/encounters'
import { roomLook } from '../../rules/map3dLook'
import { generateRoom, playerView, type Room } from '../../rules/rooms'
import { makePlan } from '../plan/layout'
import { INSCRIPTIONS, inscriptionFor } from '../plan/runes'
import { seeded } from '../plan/seeded'
import { doorwayLayout } from './doorways'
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

  it('builds corbelSteps corbels per side on arches (minus one on brokenSide) and none on plain lintels', () => {
    let archCount = 0
    let plainCount = 0
    let brokenCount = 0
    let intactArchCount = 0

    for (let seed = 1; seed <= 30; seed++) {
      const { look, plan } = makeRoomPlan(200 + seed, 1 + (seed % 4))
      const specs = doorwayLayout(plan, look.seed)

      for (const spec of specs) {
        if (!spec.arch) {
          plainCount++
          expect(spec.brokenSide).toBe(0)
          expect(spec.corbels).toHaveLength(0)
          continue
        }

        archCount++
        if (spec.brokenSide === 0) intactArchCount++
        else brokenCount++

        const expectedCount =
          spec.brokenSide === 0 ? DOORWAYS.corbelSteps * 2 : DOORWAYS.corbelSteps * 2 - 1
        expect(spec.corbels).toHaveLength(expectedCount)

        let negCount = 0
        let posCount = 0
        const lintelBottom = spec.floor + DOORWAYS.lintelHeight
        for (const corbel of spec.corbels) {
          expect(corbel.centre[1]).toBeLessThan(lintelBottom)
          const along =
            (corbel.centre[0] - spec.centre.x) * spec.axis[0] +
            (corbel.centre[2] - spec.centre.z) * spec.axis[1]
          if (along < 0) negCount++
          else posCount++
        }

        if (spec.brokenSide === 0) {
          expect(negCount).toBe(DOORWAYS.corbelSteps)
          expect(posCount).toBe(DOORWAYS.corbelSteps)
        } else if (spec.brokenSide === -1) {
          expect(negCount).toBe(DOORWAYS.corbelSteps - 1)
          expect(posCount).toBe(DOORWAYS.corbelSteps)
        } else {
          expect(negCount).toBe(DOORWAYS.corbelSteps)
          expect(posCount).toBe(DOORWAYS.corbelSteps - 1)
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
