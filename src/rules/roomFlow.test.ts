import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import {
  applyMapEffect,
  changeHp,
  changePuddles,
  clearMarks,
  clearPuddles,
  cycleShift,
  declineReprieve,
  ENEMY_CONDITIONS,
  enterRoom,
  hide,
  legendaryLimits,
  nextRoomRound,
  playBossMove,
  previousRoomRound,
  PUDDLES,
  PUDDLE_SUMMARY,
  puddlesInPlay,
  raiseSquareAction,
  refreshLegendaryActions,
  rerollBoss,
  rerollEncounter,
  rerollRoom,
  restoreHp,
  reveal,
  ringReset,
  roomRound,
  setBossBloodied,
  shiftMap,
  spendHiddenSight,
  spendLegendary,
  springTrick,
  startFloor,
  toggleMark,
} from './roomFlow'
import { shiftEffectOf } from './battleMap'
import { trickLineSquares } from './trickLines'
import { conditionOf } from './rooms'
import { clearRoom, defeatBoss, descend, markDead, newRunState } from './runFlow'
import { bossesOnFloor, buildBoss, signatureHazards } from './bosses'
import { hpTrackers } from './hp'
import { nextRound, ringSettings, squaresAcross } from './closingRing'

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const char = (id: string, upgrades: Record<string, number> = {}): Character => ({
  ...emptyProfile(),
  ...emptyDungeonLayer(),
  id,
  name: id,
  level: 5,
  upgrades,
})

const start = (chars = [char('a'), char('b')], seed = 1) => startFloor(newRunState('r', 'X', chars, []), seeded(seed))

const bossRoom = (chars = [char('a'), char('b')], pressures: string[] = []) => {
  let state = startFloor(newRunState('r', 'X', chars, pressures), seeded(1))
  for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(70 + i))
  return state
}

const ctx = (s: RunState) => ({ partyLevel: s.run.partyLevel, pressures: s.run.pressures })

describe('entering rooms', () => {
  it('a new run plans floor 1 and enters room 1, with a player view', () => {
    const state = start()
    expect(state.dm?.floorPlan).toHaveLength(4)
    expect(state.dm?.floorPlan[0]).toBe('combat')
    expect(state.dm?.room).toMatchObject({ floor: 1, room: 1, kind: 'combat' })
    expect(state.run.roomView).toMatchObject({ floor: 1, room: 1, trueExit: null, condition: null })
  })

  it('each cleared room enters the next one, following the plan', () => {
    let state = start()
    state = enterRoom(clearRoom(state, 'combat'), seeded(2))
    expect(state.dm?.room).toMatchObject({ room: 2, kind: state.dm?.floorPlan[1] })
  })

  it('reaches a large boss room, then no room after the boss, then plans the next floor', () => {
    let state = start()
    for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(10 + i))
    expect(state.dm?.room).toMatchObject({ kind: 'boss', size: 'large', condition: null, tricks: [] })
    state = enterRoom(defeatBoss(state), seeded(20))
    expect(state.dm?.room).toBeNull()
    expect(state.run.roomView).toBeNull()
    state = startFloor(descend(state), seeded(21))
    expect(state.dm?.room).toMatchObject({ floor: 2, room: 1 })
  })
})

describe('reveals', () => {
  it('update the player view without exposing anything else', () => {
    let state = start()
    const room = state.dm!.room!
    state = reveal(state, 'trueExit')
    expect(state.run.roomView?.trueExit).toBe(room.trueExit)
    expect(state.run.roomView?.condition).toBeNull()
    state = reveal(state, 'condition')
    expect(state.run.roomView?.condition).toBe(room.condition)
  })

  it('reveal one trick at a time', () => {
    // Floor 4 rooms always have tricks.
    let state = start([char('a')], 3)
    state = { ...state, run: { ...state.run, floor: 4 } }
    state = startFloor(state, seeded(5))
    const [first, second] = state.dm!.room!.tricks
    state = reveal(state, { trick: first.id })
    expect(state.run.roomView?.tricks).toEqual([first.id])
    expect(state.run.roomView?.tricks).not.toContain(second?.id)
  })

  it('can be hidden again, and players stop seeing them', () => {
    let state = start([char('a')], 3)
    state = { ...state, run: { ...state.run, floor: 4 } }
    state = startFloor(state, seeded(5))
    const [trick] = state.dm!.room!.tricks
    state = reveal(reveal(reveal(state, 'trueExit'), 'oddity'), { trick: trick.id })
    state = reveal(state, 'enemies')
    state = hide(state, 'trueExit')
    expect(state.run.roomView?.trueExit).toBeNull()
    state = hide(state, 'oddity')
    expect(state.run.roomView?.oddity).toBeNull()
    state = hide(state, { trick: trick.id })
    expect(state.run.roomView?.tricks).toEqual([])
    state = hide(state, { enemy: 0 })
    expect(state.dm!.room!.encounter!.groups[0].revealed).toBe(false)
    state = hide(state, 'enemies')
    expect(state.run.roomView?.enemies).toEqual([])
  })

  it('a met condition stays shown', () => {
    const state = reveal(start(), 'condition')
    expect(() => hide(state, 'condition' as never)).toThrow('can\'t be hidden')
    expect(state.run.roomView?.condition).not.toBeNull()
  })
})

describe('Reprieve', () => {
  it('can be declined and fought as a combat room instead', () => {
    let state = start()
    state = {
      ...state,
      dm: { floorPlan: ['combat', 'reprieve', 'combat', 'combat'], room: state.dm!.room },
      run: { ...state.run, room: 2 },
    }
    state = enterRoom(state, seeded(6))
    expect(state.dm?.room?.kind).toBe('reprieve')
    state = declineReprieve(state, seeded(7))
    expect(state.dm?.room?.kind).toBe('combat')
    expect(state.dm?.floorPlan[1]).toBe('combat')
    expect(() => declineReprieve(state, seeded(8))).toThrow('isn\'t a Reprieve')
  })

  it('owners\' ranks feed the floor plan', () => {
    let reprieves = 0
    for (let seed = 1; seed <= 200; seed++) {
      if (start([char('a', { reprieve: 4 }), char('b', { reprieve: 4 })], seed).dm!.floorPlan.includes('reprieve')) reprieves++
    }
    expect(reprieves).toBeGreaterThan(150)
  })
})

describe('Hidden Sight', () => {
  it('gives the owner this room\'s hint once per floor', () => {
    let state: RunState = start([char('a', { 'hidden-sight': 1 }), char('b')])
    const { state: used, hint } = spendHiddenSight(state, 'a')
    expect(hint).toBe(conditionOf(state.dm!.room!.condition!).hint)
    expect(used.players[0].hiddenSightFloor).toBe(1)
    expect(() => spendHiddenSight(used, 'a')).toThrow('already used')
    expect(() => spendHiddenSight(state, 'b')).toThrow('doesn\'t have Hidden Sight')
    state = startFloor(descend(enterRoom(defeatBoss(clearAll(used)), seeded(30))), seeded(31))
    expect(() => spendHiddenSight(state, 'a')).not.toThrow()
  })

  it('has nothing to hint at in a boss room', () => {
    let state = start([char('a', { 'hidden-sight': 1 })])
    for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(40 + i))
    expect(() => spendHiddenSight(state, 'a')).toThrow('no secret condition')
  })
})

describe('encounters and bosses', () => {
  it('each floor picks one of its bosses, and combat rooms get a hidden encounter', () => {
    const state = start()
    expect(bossesOnFloor(1).map((b) => b.id)).toContain(state.dm?.bossId)
    const room = state.dm!.room!
    expect(room.encounter?.groups.length).toBeGreaterThan(0)
    expect(room.boss).toBeNull()
    expect(state.run.roomView?.enemies).toEqual([])
    expect(state.run.roomView?.bossId).toBeNull()
  })

  it('reveals one enemy group or all of them, by name only', () => {
    let state = start()
    const groups = state.dm!.room!.encounter!.groups
    state = reveal(state, { enemy: 0 })
    expect(state.run.roomView?.enemies?.[0]).toEqual({ creatureId: groups[0].creatureId, count: groups[0].count, bloodied: 0 })
    state = reveal(state, 'enemies')
    const shown = state.run.roomView!.enemies!.reduce((s, e) => s + e.count, 0)
    expect(shown).toBe(groups.reduce((s, g) => s + g.count, 0))
    expect(JSON.stringify(state.run.roomView)).not.toMatch(/"cr"|"hp"|"ac"/)
  })

  it('a boss room fights the floor\'s boss, sized to the living party, with its Shift Action hidden', () => {
    let state = start([char('a'), char('b'), char('c')])
    const bossId = state.dm!.bossId
    state = markDead(state, 'c', () => 1)
    for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(70 + i))
    expect(state.dm?.room?.boss).toEqual({ id: bossId, partySize: 2, boonFactor: 1 })
    expect(state.dm?.room?.encounter).toBeNull()
    expect(state.run.roomView?.bossId).toBe(bossId)
    expect(state.run.roomView?.shifts).toEqual([])
    state = reveal(state, { shift: bossId! })
    expect(state.run.roomView?.shifts).toEqual([bossId])
  })

  it('rerolling the boss picks a different one, and rebuilds the boss room', () => {
    let state = start()
    const first = state.dm!.bossId
    state = rerollBoss(state, seeded(80))
    expect(state.dm?.bossId).not.toBe(first)
    for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(81 + i))
    const again = rerollBoss(state, seeded(90))
    expect(again.dm?.room?.boss?.id).toBe(again.dm?.bossId)
    expect(again.run.roomView?.bossId).toBe(again.dm?.bossId)
  })

  it('Restless Stone gives rooms Shift Actions from the floor\'s other bosses', () => {
    let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], ['restless-stone-2']), seeded(5))
    for (let i = 0; i < 3; i++) {
      const shifts = state.dm!.room!.shifts!.map((s) => s.bossId)
      expect(shifts).toHaveLength(2)
      expect(shifts).not.toContain(state.dm!.bossId)
      state = enterRoom(clearRoom(state, 'combat'), seeded(100 + i))
    }
    expect(start().dm!.room!.shifts).toEqual([])
  })

  it('a Reprieve has no fight, and declining it rolls one', () => {
    let state = start()
    state = {
      ...state,
      dm: { ...state.dm!, floorPlan: ['combat', 'reprieve', 'combat', 'combat'] },
      run: { ...state.run, room: 2 },
    }
    state = enterRoom(state, seeded(6))
    expect(state.dm?.room?.encounter).toBeNull()
    state = declineReprieve(state, seeded(7))
    expect(state.dm?.room?.encounter?.groups.length).toBeGreaterThan(0)
  })

  it('can reroll just the encounter, keeping the layout', () => {
    const state = start()
    const next = rerollEncounter(state, seeded(123))
    expect(next.dm?.room?.shape).toBe(state.dm?.room?.shape)
    expect(next.dm?.room?.terrain).toEqual(state.dm?.room?.terrain)
  })
})

function clearAll(state: RunState): RunState {
  for (let i = 0; i < 4; i++) state = enterRoom(clearRoom(state, 'combat'), seeded(50 + i))
  return state
}

describe('the DM-only part of a run', () => {
  it('survives every run step', async () => {
    const { markDead } = await import('./runFlow')
    const { openDrafts, passDraft } = await import('./draftFlow')
    const { spendForge } = await import('./forge')
    const { changeSlots } = await import('./runFlow')
    const { takeBoon } = await import('./boons')
    let state = start([char('a', { forge: 1 }), char('b')])
    const plan = state.dm!.floorPlan
    const bossId = state.dm!.bossId
    expect(bossId).toBeTruthy()
    state = openDrafts(clearRoom(state, 'combat'), 'combat', seeded(60))
    expect(state.dm?.floorPlan).toEqual(plan)
    state = passDraft(passDraft(state, 'a'), 'b')
    expect(state.dm?.floorPlan).toEqual(plan)
    state = markDead(state, 'b', () => 1)
    expect(state.dm?.floorPlan).toEqual(plan)
    for (let i = 0; i < 3; i++) state = clearRoom(state, 'combat')
    state = changeSlots(defeatBoss(state), 'a', (s) => takeBoon(s, 'hardy'))
    expect(state.dm?.floorPlan).toEqual(plan)
    state = spendForge(state, 'a', { kind: 'level', slotIndex: 0 })
    expect(state.dm?.floorPlan).toEqual(plan)
    expect(state.dm?.bossId).toBe(bossId)
  })
})

describe('HP tracking', () => {
  it('tracks each creature separately, Bloodied at half HP, and players see only the count', () => {
    let state = reveal(start(), 'enemies')
    const t = hpTrackers(state.dm!.room!, ctx(state))
    expect(t.length).toBe(state.dm!.room!.encounter!.groups.reduce((s, g) => s + g.count, 0))
    const first = t[0]
    state = changeHp(state, first.key, Math.ceil(first.max / 2))
    const after = hpTrackers(state.dm!.room!, ctx(state))[0]
    expect(after.bloodied).toBe(true)
    expect(after.current).toBe(first.max - Math.ceil(first.max / 2))
    expect(state.run.roomView!.enemies!.find((e) => e.creatureId === state.dm!.room!.encounter!.groups[0].creatureId)!.bloodied).toBe(1)
    expect(JSON.stringify(state.run.roomView)).not.toMatch(/"hp"|"damage"|"max"|"current"/)
  })

  it('keeps HP between 0 and max, and healing clears Bloodied', () => {
    let state = start()
    const t = hpTrackers(state.dm!.room!, ctx(state))[0]
    state = changeHp(state, t.key, t.max * 5)
    expect(hpTrackers(state.dm!.room!, ctx(state))[0]).toMatchObject({ current: 0, down: true })
    state = changeHp(state, t.key, -t.max * 5)
    expect(hpTrackers(state.dm!.room!, ctx(state))[0]).toMatchObject({ current: t.max, bloodied: false })
    expect(state.dm!.room!.hp!.damage).toEqual({})
  })

  it('a boss is Bloodied at half its pool, and the DM button overrides it either way', () => {
    let state = bossRoom()
    expect(state.run.roomView!.bossBloodied).toBe(false)
    const pool = hpTrackers(state.dm!.room!, ctx(state))
    const total = pool.reduce((s, t) => s + t.max, 0)
    // Damage spread over the parts (or the single pool) until half is gone.
    let left = Math.ceil(total / 2)
    for (const t of pool) {
      const hit = Math.min(left, t.max)
      if (hit > 0) state = changeHp(state, t.key, hit)
      left -= hit
    }
    expect(state.run.roomView!.bossBloodied).toBe(true)
    state = setBossBloodied(state, false)
    expect(state.run.roomView!.bossBloodied).toBe(false)
    state = setBossBloodied(state, null)
    expect(state.run.roomView!.bossBloodied).toBe(true)
  })

  it('rerolling the encounter or the boss starts the fight unhurt', () => {
    let state = start()
    const t = hpTrackers(state.dm!.room!, ctx(state))[0]
    state = rerollEncounter(changeHp(state, t.key, 5), seeded(9))
    expect(state.dm!.room!.hp!.damage).toEqual({})
    let boss = bossRoom()
    boss = setBossBloodied(boss, true)
    boss = rerollBoss(boss, seeded(91))
    expect(boss.dm!.room!.hp).toEqual({ damage: {}, bossBloodied: null })
    expect(boss.run.roomView!.bossBloodied).toBe(false)
  })

  it('restoreHp puts back an earlier damage value exactly, even after overflow past 0 HP', () => {
    let state = start()
    const t = hpTrackers(state.dm!.room!, ctx(state))[0]
    const earlier = Math.max(1, Math.min(t.max - 1, t.max - 5))
    state = changeHp(state, t.key, earlier)
    const before = state.dm!.room!.hp!.damage[t.key]
    state = changeHp(state, t.key, t.max * 2)
    expect(hpTrackers(state.dm!.room!, ctx(state))[0]).toMatchObject({ current: 0, down: true })
    state = restoreHp(state, t.key, before)
    expect(state.dm!.room!.hp!.damage[t.key]).toBe(earlier)
    expect(hpTrackers(state.dm!.room!, ctx(state))[0].current).toBe(t.max - earlier)
  })

  it('restoreHp with undefined or 0 removes the key and returns the creature to full', () => {
    let state = start()
    const t = hpTrackers(state.dm!.room!, ctx(state))[0]
    state = changeHp(state, t.key, 5)
    expect(state.dm!.room!.hp!.damage[t.key]).toBe(5)
    state = restoreHp(state, t.key, undefined)
    expect(t.key in state.dm!.room!.hp!.damage).toBe(false)
    expect(hpTrackers(state.dm!.room!, ctx(state))[0].current).toBe(t.max)

    state = restoreHp(changeHp(state, t.key, 5), t.key, 0)
    expect(t.key in state.dm!.room!.hp!.damage).toBe(false)
  })

  it('restoreHp keeps bossBloodied and rebuilds roomView (hpShown reflects the restored HP)', () => {
    let state = reveal(start(), 'enemies')
    const t = hpTrackers(state.dm!.room!, ctx(state))[0]
    state = changeHp(state, t.key, Math.ceil(t.max / 2))
    expect(state.run.roomView!.enemies![0].bloodied).toBe(1)
    state = restoreHp(state, t.key, undefined)
    expect(state.run.roomView!.enemies![0].bloodied).toBe(0)

    let boss = setBossBloodied(bossRoom(), true)
    const pool = hpTrackers(boss.dm!.room!, ctx(boss))
    boss = changeHp(boss, pool[0].key, 5)
    boss = restoreHp(boss, pool[0].key, undefined)
    expect(boss.dm!.room!.hp!.bossBloodied).toBe(true)
    expect(boss.run.roomView!.bossBloodied).toBe(true)
  })

  it('restoreHp throws when there is no room', () => {
    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(99))
    expect(() => restoreHp(noRoom, 'boss', 5)).toThrow("There's no room to track HP in.")
  })
})

describe('Grand Reconstruction', () => {
  function gatewrightRoom(bossesBeaten?: Record<string, string>): RunState {
    let state = start()
    state = {
      ...state,
      run: { ...state.run, floor: 5, room: 1 },
      dm: { floorPlan: [], room: null, bossId: 'gatewright', bossesBeaten },
    }
    return enterRoom(state, seeded(1))
  }

  it('cycleShift wraps 1 -> 2 -> 3 -> 4 -> 1 and back from 1 to 4, keeping cycle out of roomView', () => {
    let state = gatewrightRoom()
    const currentFloor = (s: RunState) => signatureHazards(s.dm!.room!.boss!.id, s.dm!.room!.cycle ?? 0, s.dm?.bossesBeaten)?.floor

    expect(currentFloor(state)).toBe(1)
    expect('cycle' in (state.run.roomView ?? {})).toBe(false)

    state = cycleShift(state, 1)
    expect(currentFloor(state)).toBe(2)
    expect('cycle' in (state.run.roomView ?? {})).toBe(false)

    state = cycleShift(state, 1)
    expect(currentFloor(state)).toBe(3)

    state = cycleShift(state, 1)
    expect(currentFloor(state)).toBe(4)

    state = cycleShift(state, 1)
    expect(currentFloor(state)).toBe(1)

    state = cycleShift(state, -1)
    expect(currentFloor(state)).toBe(4)
  })

  it('cycleShift throws on a non-cycling boss or outside a boss room', () => {
    const combat = start()
    expect(() => cycleShift(combat, 1)).toThrow()

    let boss = start()
    for (let i = 0; i < 4; i++) boss = enterRoom(clearRoom(boss, 'combat'), seeded(70 + i))
    expect(() => cycleShift(boss, 1)).toThrow()
  })

  it('signatureHazards returns the beaten boss for a recorded floor and all three for an unrecorded floor', () => {
    const beaten = { '1': 'choir-hollow-column', '3': 'glass-hydra' }

    const floor1 = signatureHazards('gatewright', 0, beaten)
    expect(floor1?.floor).toBe(1)
    expect(floor1?.hazards.map((h) => h.bossId)).toEqual(['choir-hollow-column'])
    expect(floor1?.hazards[0].bossName).toBe('Choir of the Hollow Column')

    const floor2 = signatureHazards('gatewright', 1, beaten)
    expect(floor2?.floor).toBe(2)
    expect(floor2?.hazards.map((h) => h.bossId)).toEqual(bossesOnFloor(2).map((b) => b.id))
    expect(floor2?.hazards).toHaveLength(3)

    const floor3 = signatureHazards('gatewright', 2, beaten)
    expect(floor3?.floor).toBe(3)
    expect(floor3?.hazards.map((h) => h.bossId)).toEqual(['glass-hydra'])

    const unrecorded = signatureHazards('gatewright', 0, undefined)
    expect(unrecorded?.floor).toBe(1)
    expect(unrecorded?.hazards.map((h) => h.bossId)).toEqual(bossesOnFloor(1).map((b) => b.id))

    expect(signatureHazards('ophaniel', 0, beaten)).toBeNull()
  })
})

describe('room rounds', () => {
  it('without Closing Ring, combat rooms start at 1, advance, step back, and never drop below 1', () => {
    let state = start()
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(1)
    expect(state.run.roomView?.round).toBe(1)

    state = nextRoomRound(nextRoomRound(state))
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(3)
    expect(state.dm?.room?.round).toBe(3)
    expect(state.run.roomView?.round).toBe(3)

    state = previousRoomRound(state)
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(2)
    expect(state.run.roomView?.round).toBe(2)

    state = previousRoomRound(previousRoomRound(previousRoomRound(state)))
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(1)
    expect(state.run.roomView?.round).toBe(1)
  })

  it('with Closing Ring, nextRoomRound and previousRoomRound stay synced with the ring', () => {
    let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], ['closing-ring']), seeded(1))
    const settings = ringSettings(state.run.pressures)!
    const squares = squaresAcross(state.dm!.room!)
    let expected = state.dm!.room!.ring!

    for (let i = 0; i < 6; i++) {
      state = nextRoomRound(state)
      expected = nextRound(expected, settings, squares)
      expect(state.dm?.room?.ring).toEqual(expected)
      expect(state.dm?.room?.round).toBe(expected.round)
      expect(state.run.roomView?.round).toBe(expected.round)
      expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(expected.round)
    }

    const widthBefore = state.dm!.room!.ring!.width
    state = previousRoomRound(state)
    expect(state.dm?.room?.round).toBe(6)
    expect(state.dm?.room?.ring).toEqual({ round: 6, width: widthBefore })
    expect(state.run.roomView?.round).toBe(6)

    for (let i = 0; i < 8; i++) state = previousRoomRound(state)
    expect(state.dm?.room?.round).toBe(1)
    expect(state.dm?.room?.ring).toEqual({ round: 1, width: widthBefore })
  })

  it('ringReset sets both the ring and room round back to 1', () => {
    let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], ['closing-ring']), seeded(1))
    state = nextRoomRound(nextRoomRound(state))
    expect(state.dm?.room?.ring).toEqual({ round: 3, width: 2 })
    expect(state.dm?.room?.round).toBe(3)

    state = ringReset(state)
    expect(state.dm?.room?.ring).toEqual({ round: 1, width: 1 })
    expect(state.dm?.room?.round).toBe(1)
    expect(state.run.roomView?.round).toBe(1)
  })

  it('entering a new room starts back at round 1', () => {
    let state = nextRoomRound(nextRoomRound(start()))
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(3)
    state = enterRoom(clearRoom(state, 'combat'), seeded(2))
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(1)
    expect(state.run.roomView?.round).toBe(1)

    let ringed = nextRoomRound(nextRoomRound(startFloor(newRunState('r', 'X', [char('a'), char('b')], ['closing-ring']), seeded(1))))
    ringed = enterRoom(clearRoom(ringed, 'combat'), seeded(2))
    expect(ringed.dm?.room?.ring?.round).toBe(1)
    expect(ringed.dm?.room?.round).toBe(1)
    expect(ringed.run.roomView?.round).toBe(1)
  })

  it('Reprieve has null roomView.round and throws on round changes, as does no room', () => {
    let state = start()
    state = {
      ...state,
      dm: { ...state.dm!, floorPlan: ['combat', 'reprieve', 'combat', 'combat'] },
      run: { ...state.run, room: 2 },
    }
    state = enterRoom(state, seeded(6))
    expect(state.dm?.room?.kind).toBe('reprieve')
    expect(state.run.roomView?.round).toBeNull()
    expect(() => nextRoomRound(state)).toThrow("There's no fight to count rounds in.")
    expect(() => previousRoomRound(state)).toThrow("There's no fight to count rounds in.")

    let boss = start()
    for (let i = 0; i < 4; i++) boss = enterRoom(clearRoom(boss, 'combat'), seeded(70 + i))
    const noRoom = enterRoom(defeatBoss(boss), seeded(20))
    expect(noRoom.dm?.room).toBeNull()
    expect(() => nextRoomRound(noRoom)).toThrow("There's no fight to count rounds in.")
  })
})

describe('saved rooms', () => {
  // Firestore rejects undefined field values, so rooms must never contain them.
  const undefinedPaths = (value: unknown, path = ''): string[] => {
    if (value === undefined) return [path]
    if (value === null || typeof value !== 'object') return []
    return Object.entries(value).flatMap(([k, v]) => undefinedPaths(v, `${path}.${k}`))
  }

  it('fight rooms and Reprieves hold no undefined fields after round changes', () => {
    let state = nextRoomRound(start())
    expect(undefinedPaths(state.dm!.room)).toEqual([])
    state = {
      ...state,
      dm: { ...state.dm!, floorPlan: ['combat', 'reprieve', 'combat', 'combat'] },
      run: { ...state.run, room: 2 },
    }
    state = enterRoom(state, seeded(6))
    expect(state.dm?.room?.kind).toBe('reprieve')
    expect(undefinedPaths(state.dm!.room)).toEqual([])
  })
})

describe('legendary actions and resistances', () => {
  const ophanielRoom = (pressures: string[] = []): RunState => {
    const state = startFloor(newRunState('r', 'X', [char('a'), char('b')], pressures), seeded(1))
    return enterRoom(
      {
        ...state,
        run: { ...state.run, floor: 5, room: 1 },
        dm: { floorPlan: [], room: null, bossId: 'ophaniel' },
      },
      seeded(1),
    )
  }

  it('limits match buildBoss numbers, and phase 2 adds phase2ExtraLegendaryActions when Bloodied', () => {
    const floor1 = bossRoom()
    const floor1Boss = buildBoss(floor1.dm!.room!.boss!.id, floor1.run.partyLevel, floor1.dm!.room!.boss!.partySize, floor1.run.pressures)
    expect(legendaryLimits(floor1)).toEqual({
      actions: floor1Boss.legendaryActions,
      resistances: floor1Boss.legendaryResistances,
    })

    const crowned = bossRoom([char('a'), char('b')], ['heavy-crown-2'])
    const crownedBoss = buildBoss(crowned.dm!.room!.boss!.id, crowned.run.partyLevel, crowned.dm!.room!.boss!.partySize, crowned.run.pressures)
    expect(legendaryLimits(crowned)).toEqual({
      actions: crownedBoss.legendaryActions,
      resistances: crownedBoss.legendaryResistances,
    })

    let state = ophanielRoom()
    const boss = buildBoss('ophaniel', state.run.partyLevel, state.dm!.room!.boss!.partySize, state.run.pressures)
    expect(boss.phase2ExtraLegendaryActions).toBeGreaterThan(0)
    expect(legendaryLimits(state)).toEqual({
      actions: boss.legendaryActions,
      resistances: boss.legendaryResistances,
    })

    state = setBossBloodied(state, true)
    expect(legendaryLimits(state)).toEqual({
      actions: boss.legendaryActions + boss.phase2ExtraLegendaryActions,
      resistances: boss.legendaryResistances,
    })
  })

  it('spending and returning Legendary Actions and Resistances clamps at 0 and the limit', () => {
    let state = ophanielRoom()
    const limits = legendaryLimits(state)

    state = spendLegendary(state, 'action', -1)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: 0, resistancesUsed: 0 })

    for (let i = 0; i < limits.actions + 2; i++) state = spendLegendary(state, 'action', 1)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: limits.actions, resistancesUsed: 0 })

    state = spendLegendary(state, 'action', -1)
    expect(state.dm?.room?.legendary?.actionsUsed).toBe(limits.actions - 1)
    for (let i = 0; i < limits.actions + 2; i++) state = spendLegendary(state, 'action', -1)
    expect(state.dm?.room?.legendary?.actionsUsed).toBe(0)

    state = spendLegendary(state, 'resistance', -1)
    expect(state.dm?.room?.legendary?.resistancesUsed).toBe(0)

    for (let i = 0; i < limits.resistances + 2; i++) state = spendLegendary(state, 'resistance', 1)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: 0, resistancesUsed: limits.resistances })

    state = spendLegendary(state, 'resistance', -1)
    expect(state.dm?.room?.legendary?.resistancesUsed).toBe(limits.resistances - 1)
    for (let i = 0; i < limits.resistances + 2; i++) state = spendLegendary(state, 'resistance', -1)
    expect(state.dm?.room?.legendary?.resistancesUsed).toBe(0)
  })

  it('refreshLegendaryActions resets actions only', () => {
    let state = ophanielRoom()
    state = spendLegendary(spendLegendary(state, 'action', 1), 'action', 1)
    state = spendLegendary(state, 'resistance', 1)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: 2, resistancesUsed: 1 })

    state = refreshLegendaryActions(state)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: 0, resistancesUsed: 1 })
  })

  it('nextRoomRound in a boss room resets actions and keeps resistances, and leaves non-boss rooms without legendary', () => {
    let state = ophanielRoom()
    state = spendLegendary(spendLegendary(state, 'action', 1), 'action', 1)
    state = spendLegendary(state, 'resistance', 1)
    state = nextRoomRound(state)
    expect(roomRound(state.dm!.room!, state.run.pressures)).toBe(2)
    expect(state.dm?.room?.legendary).toEqual({ actionsUsed: 0, resistancesUsed: 1 })

    let ringed = ophanielRoom(['closing-ring'])
    ringed = spendLegendary(spendLegendary(ringed, 'action', 1), 'resistance', 1)
    ringed = nextRoomRound(ringed)
    expect(ringed.dm?.room?.ring?.round).toBe(2)
    expect(ringed.dm?.room?.legendary).toEqual({ actionsUsed: 0, resistancesUsed: 1 })

    const combat = nextRoomRound(start())
    expect('legendary' in combat.dm!.room!).toBe(false)
  })

  it('run.roomView never contains legendary usage', () => {
    let state = ophanielRoom()
    state = spendLegendary(spendLegendary(state, 'action', 1), 'resistance', 1)
    const serialized = JSON.stringify(state.run.roomView)
    expect(serialized).not.toContain('actionsUsed')
    expect(serialized).not.toContain('resistancesUsed')
    expect('legendary' in (state.run.roomView ?? {})).toBe(false)
  })

  it('throws in a non-boss room or when there is no room', () => {
    const combat = start()
    expect(() => legendaryLimits(combat)).toThrow("There's no boss in this room.")
    expect(() => spendLegendary(combat, 'action', 1)).toThrow("There's no boss in this room.")
    expect(() => refreshLegendaryActions(combat)).toThrow("There's no boss in this room.")

    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(99))
    expect(() => legendaryLimits(noRoom)).toThrow("There's no boss in this room.")
    expect(() => spendLegendary(noRoom, 'resistance', 1)).toThrow("There's no boss in this room.")
    expect(() => refreshLegendaryActions(noRoom)).toThrow("There's no boss in this room.")
  })
})

describe('Elemental Residue puddles', () => {
  it('drops puddles publicly into dm.room and run.roomView', () => {
    let state = start()
    expect('puddles' in state.dm!.room!).toBe(false)
    expect(state.run.roomView?.puddles).toEqual([])

    state = changePuddles(state, 'fire', 1)
    state = changePuddles(state, 'fire', 1)
    state = changePuddles(state, 'cold', 1)
    expect(state.dm?.room?.puddles).toEqual({ fire: 2, cold: 1 })
    expect(state.run.roomView?.puddles).toEqual([{ id: 'fire', count: 2 }, { id: 'cold', count: 1 }])
  })

  it('removing to 0 deletes the key and never goes below 0', () => {
    let state = changePuddles(changePuddles(start(), 'fire', 1), 'cold', 1)
    state = changePuddles(state, 'fire', -1)
    expect(state.dm?.room?.puddles).toEqual({ cold: 1 })
    expect('fire' in state.dm!.room!.puddles!).toBe(false)

    state = changePuddles(state, 'fire', -1)
    expect(state.dm?.room?.puddles).toEqual({ cold: 1 })
    expect('fire' in state.dm!.room!.puddles!).toBe(false)
    expect(state.run.roomView?.puddles).toEqual([{ id: 'cold', count: 1 }])
  })

  it('clearPuddles empties puddles, and throws on unknown id, Reprieve, or no room', () => {
    let state = changePuddles(changePuddles(start(), 'fire', 1), 'cold', 1)
    state = clearPuddles(state)
    expect(state.dm?.room?.puddles).toEqual({})
    expect(state.run.roomView?.puddles).toEqual([])

    expect(() => changePuddles(state, 'steam', 1)).toThrow('Unknown puddle type.')

    let reprieve = start()
    reprieve = {
      ...reprieve,
      dm: { ...reprieve.dm!, floorPlan: ['combat', 'reprieve', 'combat', 'combat'] },
      run: { ...reprieve.run, room: 2 },
    }
    reprieve = enterRoom(reprieve, seeded(6))
    expect(reprieve.dm?.room?.kind).toBe('reprieve')
    expect(() => changePuddles(reprieve, 'fire', 1)).toThrow("There's no fight to drop puddles in.")
    expect(() => clearPuddles(reprieve)).toThrow("There's no fight to drop puddles in.")

    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(99))
    expect(() => changePuddles(noRoom, 'fire', 1)).toThrow("There's no fight to drop puddles in.")
    expect(() => clearPuddles(noRoom)).toThrow("There's no fight to drop puddles in.")
  })

  it('entering the next room or rerolling the room starts with no puddles', () => {
    const withPuddles = changePuddles(start(), 'fire', 1)
    const nextRoom = enterRoom(clearRoom(withPuddles, 'combat'), seeded(2))
    expect('puddles' in nextRoom.dm!.room!).toBe(false)
    expect(nextRoom.run.roomView?.puddles).toEqual([])

    const rerolled = rerollRoom(withPuddles, seeded(3))
    expect('puddles' in rerolled.dm!.room!).toBe(false)
    expect(rerolled.run.roomView?.puddles).toEqual([])
  })

  it('puddlesInPlay tracks living holders of puddle sources and existing puddles', () => {
    const base = start([char('a'), char('b')])
    expect(puddlesInPlay(base)).toBe(false)

    const withBoon: RunState = {
      ...base,
      players: base.players.map((p, i) =>
        i === 0 ? { ...p, slots: [{ kind: 'boon', boonId: 'elemental-residue', level: 1 }] } : p,
      ),
    }
    expect(puddlesInPlay(withBoon)).toBe(true)

    const deadHolder = markDead(withBoon, 'a', () => 1)
    expect(puddlesInPlay(deadHolder)).toBe(false)

    const withEvolution: RunState = {
      ...base,
      players: base.players.map((p, i) =>
        i === 1 ? { ...p, slots: [{ kind: 'evolution', evolutionId: 'battlefield-artist' }] } : p,
      ),
    }
    expect(puddlesInPlay(withEvolution)).toBe(true)

    const withCombination: RunState = {
      ...base,
      players: base.players.map((p, i) =>
        i === 1 ? { ...p, slots: [{ kind: 'combination', combinationId: 'dragnet' }] } : p,
      ),
    }
    expect(puddlesInPlay(withCombination)).toBe(true)

    const withPuddleOnFloor = changePuddles(base, 'fire', 1)
    expect(puddlesInPlay(withPuddleOnFloor)).toBe(true)
  })

  it('room-markers JSON has unique puddle ids and riders on the six bible elements', () => {
    expect(PUDDLE_SUMMARY.length).toBeGreaterThan(0)
    const ids = PUDDLES.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['fire', 'cold', 'lightning', 'necrotic', 'poison', 'radiant']) {
      const entry = PUDDLES.find((p) => p.id === id)
      expect(entry).toBeDefined()
      expect(entry?.rider).not.toBeNull()
      expect(entry?.rider?.length).toBeGreaterThan(0)
    }
  })
})

describe('enemy condition marks', () => {
  it('toggling adds then removes in ENEMY_CONDITIONS order, and deletes empty tracker keys', () => {
    let state = start()
    const [t] = hpTrackers(state.dm!.room!, ctx(state))

    state = toggleMark(state, t.key, 'marked')
    expect(state.dm?.room?.marks?.[t.key]).toEqual(['marked'])

    state = toggleMark(state, t.key, 'blinded')
    expect(state.dm?.room?.marks?.[t.key]).toEqual(['blinded', 'marked'])

    state = toggleMark(state, t.key, 'marked')
    expect(state.dm?.room?.marks?.[t.key]).toEqual(['blinded'])

    state = toggleMark(state, t.key, 'blinded')
    expect(t.key in (state.dm!.room!.marks ?? {})).toBe(false)
  })

  it('clearMarks removes the tracker key', () => {
    let state = start()
    const trackers = hpTrackers(state.dm!.room!, ctx(state))
    const first = trackers[0]
    state = toggleMark(toggleMark(state, first.key, 'stunned'), first.key, 'concentrating')
    expect(state.dm?.room?.marks?.[first.key]).toEqual(['stunned', 'concentrating'])

    state = clearMarks(state, first.key)
    expect(first.key in (state.dm!.room!.marks ?? {})).toBe(false)
  })

  it('throws on unknown condition, unknown tracker key, or when there is no room', () => {
    const state = start()
    const [t] = hpTrackers(state.dm!.room!, ctx(state))
    expect(() => toggleMark(state, t.key, 'floating')).toThrow('Unknown condition.')
    expect(() => toggleMark(state, 'enemy:99:0', 'stunned')).toThrow("That creature isn't in this room.")
    expect(() => clearMarks(state, 'enemy:99:0')).toThrow("That creature isn't in this room.")

    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(99))
    expect(() => toggleMark(noRoom, 'boss', 'stunned')).toThrow("There's no room to tag anything in.")
    expect(() => clearMarks(noRoom, 'boss')).toThrow("There's no room to tag anything in.")
  })

  it('works for a boss tracker', () => {
    let boss = bossRoom()
    const [t] = hpTrackers(boss.dm!.room!, ctx(boss))
    boss = toggleMark(boss, t.key, 'stunned')
    expect(boss.dm?.room?.marks?.[t.key]).toEqual(['stunned'])
    boss = clearMarks(boss, t.key)
    expect(t.key in (boss.dm!.room!.marks ?? {})).toBe(false)
  })

  it('run.roomView never contains the marks', () => {
    let state = start()
    const [t] = hpTrackers(state.dm!.room!, ctx(state))
    state = toggleMark(state, t.key, 'concentrating')
    const serialized = JSON.stringify(state.run.roomView)
    expect(serialized).not.toContain('marks')
    expect(serialized).not.toContain('concentrating')
    expect('marks' in (state.run.roomView ?? {})).toBe(false)
  })

  it('marks start empty and are gone after entering the next room or rerolling the encounter', () => {
    const initial = start()
    expect('marks' in initial.dm!.room!).toBe(false)

    const [t] = hpTrackers(initial.dm!.room!, ctx(initial))
    const marked = toggleMark(initial, t.key, 'marked')
    expect(marked.dm?.room?.marks?.[t.key]).toEqual(['marked'])

    const nextRoom = enterRoom(clearRoom(marked, 'combat'), seeded(2))
    expect('marks' in nextRoom.dm!.room!).toBe(false)

    const rerolled = rerollEncounter(marked, seeded(3))
    expect('marks' in rerolled.dm!.room!).toBe(false)

    const rerolledRoom = rerollRoom(marked, seeded(4))
    expect('marks' in rerolledRoom.dm!.room!).toBe(false)
  })

  it('room-markers JSON has unique enemyConditions ids', () => {
    expect(ENEMY_CONDITIONS).toHaveLength(16)
    const ids = ENEMY_CONDITIONS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('boon scaling in generated rooms', () => {
  it("multiplies a combat room's budget by the party's average boon level when the room is generated", () => {
    const plain = enterRoom(start(), seeded(7))
    const base = plain.dm!.room!.encounter!
    expect(base.boonFactor).toBe(1)
    // Both players hold three Level 3 boons and one Level 1 boon: boon level 10, factor 1.15.
    const slots = [3, 3, 3, 1].map((level, i) => ({ kind: 'boon' as const, boonId: `b${i}`, level }))
    const strong = start()
    const boosted = enterRoom({ ...strong, players: strong.players.map((p) => ({ ...p, slots })) }, seeded(7))
    const e = boosted.dm!.room!.encounter!
    expect(e.boonFactor).toBeCloseTo(1.15)
    expect(e.budget).toBe(Math.floor(base.budget * 1.15 + 1e-9))
  })
})

describe('boon scaling in boss rooms', () => {
  const slots = [3, 3, 3, 1].map((level, i) => ({ kind: 'boon' as const, boonId: `b${i}`, level }))
  it("sets boss HP from the party's average boon level on entering the boss room, and keeps it through a boss reroll", () => {
    const plain = bossRoom()
    const base = plain.dm!.room!
    expect(base.boss!.boonFactor).toBe(1)
    let state = bossRoom()
    // Rebuild the boss room with a boon-heavy party: boon level 10, factor 1.5.
    state = enterRoom({ ...state, players: state.players.map((p) => ({ ...p, slots })) }, seeded(1))
    const room = state.dm!.room!
    expect(room.boss!.boonFactor).toBeCloseTo(1.5)
    const plainBoss = buildBoss(base.boss!.id, state.run.partyLevel, base.boss!.partySize, [], 1)
    const boonBoss = buildBoss(room.boss!.id, state.run.partyLevel, room.boss!.partySize, [], room.boss!.boonFactor)
    expect(boonBoss.hp).toBeGreaterThan(plainBoss.hp)
    // The HP trackers the DM fights with use the boon-scaled boss too.
    expect(room.boss!.id).toBe(base.boss!.id)
    const tracked = (r: typeof room) => hpTrackers(r, ctx(state)).reduce((s, t) => s + t.max, 0)
    expect(tracked(room)).toBeGreaterThan(tracked(base))
    const rerolled = rerollBoss(state, seeded(5))
    expect(rerolled.dm!.room!.boss!.boonFactor).toBeCloseTo(1.5)
  })
})

describe('shiftStamp and springTrick', () => {
  it('shiftMap increments shiftStamp with which: shift and clears shear: areas', () => {
    let state = bossRoom()
    const bossId = state.dm!.room!.boss!.id
    const kind = shiftEffectOf(bossId)!.kind
    expect(state.run.roomView?.shiftStamp).toBeNull()

    state = {
      ...state,
      dm: {
        ...state.dm!,
        room: {
          ...state.dm!.room!,
          map: {
            ...state.dm!.room!.map!,
            areas: [
              ...(state.dm!.room!.map!.areas ?? []),
              { key: 'shear:2:3', kind: 'chasm', name: 'Gate Shear', x: 2, y: 3, w: 1, h: 1 },
            ],
          },
        },
      },
    }

    state = shiftMap(state)
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 1, bossId, kind, which: 'shift' })
    expect(state.run.roomView?.shiftStamp).toEqual({ n: 1, bossId, kind, which: 'shift' })
    expect(state.dm?.room?.map?.areas?.some((a) => a.key.startsWith('shear:'))).toBe(false)
    expect(state.run.roomView?.map?.areas?.some((a) => a.key.startsWith('shear:'))).toBe(false)

    state = shiftMap(state)
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 2, bossId, kind, which: 'shift' })
    expect(state.run.roomView?.shiftStamp).toEqual({ n: 2, bossId, kind, which: 'shift' })

    // Entering the next room starts with no shiftStamp and no shear: areas.
    const nextFloor = startFloor(descend(enterRoom(defeatBoss(state), seeded(20))), seeded(21))
    expect(nextFloor.run.roomView?.shiftStamp).toBeNull()
    expect(nextFloor.dm?.room?.map?.areas?.some((a) => a.key.startsWith('shear:')) ?? false).toBe(false)
  })

  it('applyMapEffect sets which: bloodied when given a stamp, and leaves shiftStamp unchanged without one', () => {
    let state = bossRoom()
    const bossId = state.dm!.room!.boss!.id
    const map = state.dm!.room!.map!

    state = applyMapEffect(state, map)
    expect(state.dm?.room?.shiftStamp).toBeUndefined()
    expect(state.run.roomView?.shiftStamp).toBeNull()

    state = applyMapEffect(state, map, { bossId, kind: 'eclipse' })
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 1, bossId, kind: 'eclipse', which: 'bloodied' })
    expect(state.run.roomView?.shiftStamp).toEqual({ n: 1, bossId, kind: 'eclipse', which: 'bloodied' })

    state = applyMapEffect(state, map)
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 1, bossId, kind: 'eclipse', which: 'bloodied' })
  })

  it('shiftMap and applyMapEffect store dir when given and omit the dir key when absent', () => {
    let state = bossRoom()
    const bossId = state.dm!.room!.boss!.id
    const kind = shiftEffectOf(bossId)!.kind
    const map = state.dm!.room!.map!

    state = shiftMap(state, map)
    expect('dir' in state.dm!.room!.shiftStamp!).toBe(false)
    expect('dir' in state.run.roomView!.shiftStamp!).toBe(false)

    state = shiftMap(state, map, { dir: 'E' })
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 2, bossId, kind, which: 'shift', dir: 'E' })
    expect(state.run.roomView?.shiftStamp).toEqual({ n: 2, bossId, kind, which: 'shift', dir: 'E' })

    state = applyMapEffect(state, map, { bossId, kind: 'gravity', dir: 'NW' })
    expect(state.dm?.room?.shiftStamp).toEqual({ n: 3, bossId, kind: 'gravity', which: 'bloodied', dir: 'NW' })
    expect(state.run.roomView?.shiftStamp).toEqual({ n: 3, bossId, kind: 'gravity', which: 'bloodied', dir: 'NW' })

    state = applyMapEffect(state, map, { bossId, kind: 'eclipse' })
    expect('dir' in state.dm!.room!.shiftStamp!).toBe(false)
    expect('dir' in state.run.roomView!.shiftStamp!).toBe(false)
  })

  it('springTrick reveals, increments sprung, replaces shear: areas, and drops hidden tricks from roomView', () => {
    const base = start()
    let state: RunState = {
      ...base,
      dm: {
        ...base.dm!,
        room: {
          ...base.dm!.room!,
          tricks: [{ id: 'gate-shear', revealed: false }, { id: 'snap-pillar', revealed: false }],
        },
      },
    }
    const n = state.dm!.room!.map!.squares
    const line1 = trickLineSquares(n, 2, 3, 'ns')
    state = springTrick(state, 'gate-shear', line1)
    expect(state.dm?.room?.tricks.find((t) => t.id === 'gate-shear')).toEqual({
      id: 'gate-shear',
      revealed: true,
      sprung: 1,
    })
    expect(state.run.roomView?.tricks).toEqual(['gate-shear'])
    expect(state.run.roomView?.sprung).toEqual([{ id: 'gate-shear', count: 1 }])
    const viewAreas1 = state.run.roomView?.map?.areas ?? []
    expect(viewAreas1).toHaveLength(line1.length)
    expect(viewAreas1.every((a) => a.key.startsWith('shear:') && a.kind === 'chasm')).toBe(true)

    // Springing again increments count and replaces (not adds to) shear: areas.
    const line2 = trickLineSquares(n, 2, 3, 'ew')
    state = springTrick(state, 'gate-shear', line2)
    expect(state.dm?.room?.tricks.find((t) => t.id === 'gate-shear')?.sprung).toBe(2)
    expect(state.run.roomView?.sprung).toEqual([{ id: 'gate-shear', count: 2 }])
    const viewAreas2 = state.run.roomView?.map?.areas ?? []
    expect(viewAreas2).toHaveLength(line2.length)
    expect(viewAreas2.map((a) => a.key)).toEqual(line2.map((q) => `shear:${q.x}:${q.y}`))

    // Hiding removes trick id, sprung count, and shear: line from player view while keeping sprung in DM room.
    state = hide(state, { trick: 'gate-shear' })
    expect(state.dm?.room?.tricks.find((t) => t.id === 'gate-shear')?.sprung).toBe(2)
    expect(state.run.roomView?.tricks).toEqual([])
    expect(state.run.roomView?.sprung).toEqual([])
    expect(state.run.roomView?.map?.areas?.some((a) => a.key.startsWith('shear:')) ?? false).toBe(false)

    // Show (reveal) reveals without incrementing sprung.
    state = reveal(state, { trick: 'snap-pillar' })
    expect(state.run.roomView?.tricks).toEqual(['snap-pillar'])
    expect(state.run.roomView?.sprung).toEqual([])

    expect(() => springTrick(state, 'unknown-trick')).toThrow("That trick isn't in this room.")
    const noRoom = enterRoom(defeatBoss(bossRoom()), seeded(99))
    expect(() => springTrick(noRoom, 'gate-shear')).toThrow("There's no room to spring a trick in.")
  })

  it('raiseSquareAction adds a pillar, bumps shiftStamp with which: action, x, y, and leaves shifts unrevealed', () => {
    const enterBoss = (bossId: string) => {
      const base = start()
      return enterRoom(
        {
          ...base,
          run: { ...base.run, floor: 1, room: 5 },
          dm: { floorPlan: [], room: null, bossId },
        },
        seeded(1),
      )
    }

    let state = enterBoss('tessellated-warden')
    expect(state.dm?.room?.shifts).toEqual([{ bossId: 'tessellated-warden', revealed: false }])

    state = raiseSquareAction(state, 'columnar-slam', 5, 5)
    expect(state.dm?.room?.map?.pieces.find((p) => p.key === 'pillar:1')).toEqual({
      key: 'pillar:1',
      kind: 'object',
      id: 'pillar',
      x: 5,
      y: 5,
      size: 1,
      w: 1,
      h: 1,
      name: 'Raised pillar',
    })
    expect(state.run.roomView?.map?.pieces.find((p) => p.key === 'pillar:1')).toMatchObject({
      key: 'pillar:1',
      id: 'pillar',
      x: 5,
      y: 5,
    })
    expect(state.dm?.room?.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'columnar-slam',
      which: 'action',
      x: 5,
      y: 5,
    })
    expect(state.run.roomView?.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'columnar-slam',
      which: 'action',
      x: 5,
      y: 5,
    })
    expect(state.dm?.room?.shifts).toEqual([{ bossId: 'tessellated-warden', revealed: false }])
    expect(state.run.roomView?.shifts).toEqual([])

    state = raiseSquareAction(state, 'raise-pillar', 8, 6)
    expect(state.dm?.room?.map?.pieces.find((p) => p.key === 'pillar:2')).toMatchObject({ x: 8, y: 6, id: 'pillar' })
    expect(state.dm?.room?.shiftStamp).toEqual({
      n: 2,
      bossId: 'tessellated-warden',
      kind: 'raise-pillar',
      which: 'action',
      x: 8,
      y: 6,
    })
    expect(state.run.roomView?.shifts).toEqual([])

    const otherBoss = enterBoss('choir-hollow-column')
    expect(() => raiseSquareAction(otherBoss, 'columnar-slam', 5, 5)).toThrow()
    expect(() => raiseSquareAction(otherBoss, 'raise-pillar', 5, 5)).toThrow()
  })

  it('playBossMove keeps the map identical, bumps shiftStamp with which: action and no x/y, keeps shifts hidden, and throws for other bosses', () => {
    const enterBoss = (bossId: string) => {
      const base = start()
      return enterRoom(
        {
          ...base,
          run: { ...base.run, floor: 1, room: 5 },
          dm: { floorPlan: [], room: null, bossId },
        },
        seeded(1),
      )
    }

    let state = enterBoss('tessellated-warden')
    const mapBefore = state.dm!.room!.map!
    state = playBossMove(state, 'magnetic-pull')

    expect(state.dm?.room?.map).toEqual(mapBefore)
    expect(state.dm?.room?.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'magnetic-pull',
      which: 'action',
    })
    expect('x' in state.dm!.room!.shiftStamp!).toBe(false)
    expect('y' in state.dm!.room!.shiftStamp!).toBe(false)
    expect(state.run.roomView?.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'magnetic-pull',
      which: 'action',
    })
    expect(state.dm?.room?.shifts).toEqual([{ bossId: 'tessellated-warden', revealed: false }])
    expect(state.run.roomView?.shifts).toEqual([])

    const otherBoss = enterBoss('choir-hollow-column')
    expect(() => playBossMove(otherBoss, 'magnetic-pull')).toThrow()
    expect(() => playBossMove(start(), 'magnetic-pull')).toThrow()
  })
})
