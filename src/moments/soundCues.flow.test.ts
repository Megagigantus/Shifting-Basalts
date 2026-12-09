// End-to-end check: real room rules (boss actions, shifts, trick springs) feed
// cuesFromChange and cueSynthOptions, so every game event reaches the speakers
// as the right cue, flavor and Table pan.
import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import { enterRoom, playBossMove, raiseSquareAction, shiftMap, springTrick, startFloor } from '../rules/roomFlow'
import { newRunState } from '../rules/runFlow'
import { cueSynthOptions, cuesFromChange } from './soundCues'
import { placementFor } from './soundDesign'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const char = (id: string): Character => ({ ...emptyProfile(), ...emptyDungeonLayer(), id, name: id, level: 5, upgrades: {} })

function bossRoom(bossId: string): RunState {
  const base = startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(1))
  return enterRoom({ ...base, run: { ...base.run, floor: 1, room: 5 }, dm: { floorPlan: [], room: null, bossId } }, seeded(1))
}

/** Player-safe snapshots only, as the Table display and phones receive them. */
const shared = (s: RunState): RunState => ({ run: s.run, players: s.players })

describe('sound cues from real Warden room actions', () => {
  const start = bossRoom('tessellated-warden')

  it('Columnar Slam plays wardenSlam panned to its square on the Table only', () => {
    const next = raiseSquareAction(start, 'columnar-slam', 2, 5)
    const events = cuesFromChange(shared(start), shared(next))
    expect(events.map((e) => e.key)).toEqual(['wardenSlam'])
    const view = next.run.roomView
    const squares = view?.map?.squares ?? 0
    const table = cueSynthOptions(events[0], 'table', view)
    expect(table.room).toBe('arena')
    expect(table.pan).toBe(placementFor(2, 5, squares).pan)
    expect(table.pan).toBeLessThan(0)
    expect(cueSynthOptions(events[0], 'player', view).pan).toBeUndefined()
  })

  it('Raise Pillar plays columnRise and Magnetic Pull plays magneticFloor', () => {
    const raised = raiseSquareAction(start, 'raise-pillar', 8, 6)
    expect(cuesFromChange(shared(start), shared(raised)).map((e) => e.key)).toEqual(['columnRise'])
    const pulled = playBossMove(raised, 'magnetic-pull')
    expect(cuesFromChange(shared(raised), shared(pulled)).map((e) => e.key)).toEqual(['magneticFloor'])
  })

  it('Piston Floor plays wardenPiston', () => {
    const next = shiftMap(start)
    expect(cuesFromChange(shared(start), shared(next)).map((e) => e.key)).toEqual(['wardenPiston'])
  })
})

describe('sound cues from other bosses and tricks', () => {
  it("another boss's shift plays shift with its effect kind as the flavor", () => {
    const start = bossRoom('choir-hollow-column')
    const next = shiftMap(start)
    const kind = next.run.roomView?.shiftStamp?.kind
    expect(kind).toBeTruthy()
    const events = cuesFromChange(shared(start), shared(next))
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ key: 'shift', flavor: kind })
    expect(cueSynthOptions(events[0], 'table', next.run.roomView).flavor).toBe(kind)
  })

  it('a trick springing plays its own cue', () => {
    const start = bossRoom('tessellated-warden')
    const trick = start.dm?.room?.tricks[0]?.id ?? 'snap-pillar'
    const withTrick = start.dm?.room?.tricks.length
      ? start
      : { ...start, dm: { ...start.dm!, room: { ...start.dm!.room!, tricks: [{ id: trick, revealed: false }] } } }
    const next = springTrick(withTrick, trick)
    const keys = cuesFromChange(shared(withTrick), shared(next)).map((e) => e.key)
    expect(keys).toContain(trick.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()))
    expect(keys).not.toContain('trap')
  })
})
