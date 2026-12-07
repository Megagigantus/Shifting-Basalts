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
