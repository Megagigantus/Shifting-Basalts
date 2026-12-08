import { describe, expect, it } from 'vitest'
import { emptyDungeonLayer, emptyProfile, type Character } from '../model/character'
import type { RunState } from '../model/run'
import { arenaOf, mapPhase, placeArena, type MapPiece } from '../rules/battleMap'
import { bossBloodied, hpTrackers } from '../rules/hp'
import { roomLook } from '../rules/map3dLook'
import { changeHp, enterRoom, layOutMap, playBossMove, raiseSquareAction, reveal, startFloor } from '../rules/roomFlow'
import { newRunState } from '../rules/runFlow'
import { generateRoom, playerView, type Room } from '../rules/rooms'
import { roomKeyOf } from '../runStore'
import type { BoardPiece } from '../screens/BattleBoard'
import { playerBoardPieces, playerPieces, roomPieces } from '../screens/mapPieces'
import type { Plan, Sq } from './plan/layout'
import { tokenSpecs, type TokenSpec } from './scene/tokens'
import { trickTileSpecs } from './scene/trickTiles'
import { shiftParamsFor } from './shiftParams'

function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const char = (id: string): Character => ({ ...emptyProfile(), ...emptyDungeonLayer(), id, name: id, level: 5 })

function makeFlatPlan(n: number): Plan {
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

/** Build a run with two enemy groups (all hidden) and at least one unrevealed trick, with its map laid out. */
function makeTestRun(): RunState {
  let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41))
  const room = state.dm!.room!
  const needsExtraGroup = (room.encounter?.groups.length ?? 0) < 2
  const needsTrick = room.tricks.length === 0
  if (needsExtraGroup || needsTrick) {
    const groups = room.encounter?.groups ?? []
    state = {
      ...state,
      dm: {
        ...state.dm!,
        room: {
          ...room,
          tricks: needsTrick ? [{ id: 'static-vent', revealed: false }] : room.tricks,
          encounter: room.encounter
            ? {
                ...room.encounter,
                groups: needsExtraGroup ? [...groups, { creatureId: 'hexling', cr: 1, count: 1, revealed: false }] : groups,
              }
            : room.encounter,
        },
      },
    }
  }
  return layOutMap(state, seeded(42))
}

/** Build DM-style board pieces (hidden flags and hpPct set, like DmBattleMap). */
function dmBoardPieces(state: RunState): BoardPiece[] {
  const room = state.dm!.room!
  const map = room.map!
  const ctx = { partyLevel: state.run.partyLevel, pressures: state.run.pressures }
  const allTrackers = hpTrackers(room, ctx)
  const trackers = new Map(allTrackers.map((t) => [t.key, t]))
  const bloodied = bossBloodied(room, ctx)
  const phase = mapPhase(map, bloodied)
  const roomKey = roomKeyOf(room)

  function isHidden(p: MapPiece): boolean {
    if (p.kind === 'terrain') return p.id === 'false-wall' && !room.revealed.falseWall
    if (p.kind === 'trick') return !room.tricks.find((t) => t.id === p.id)?.revealed
    if (p.kind === 'enemy') return !room.encounter?.groups[Number(p.key.split(':')[1])]?.revealed
    return false
  }

  function trackerOf(p: MapPiece) {
    return p.kind === 'enemy' ? trackers.get(p.key) : p.kind === 'boss' && p.hp ? trackers.get(p.hp) : undefined
  }

  return [
    ...roomPieces(map.pieces, {
      trueExit: room.trueExit,
      groupCounts: room.encounter?.groups.map((g) => g.count) ?? [],
      movable: true,
      removable: true,
      phase,
      bloodied,
      hidden: isHidden,
    }).map((bp) => {
      const src = map.pieces.find((q) => q.key === bp.key)!
      const t = trackerOf(src)
      const st = t?.down ? ('down' as const) : t?.bloodied ? ('bloodied' as const) : null
      const hpPct = t && t.max > 0 ? t.current / t.max : undefined
      return { ...bp, state: st, hpPct }
    }),
    ...playerPieces(state.players, {}, map, {}, roomKey, () => true, () => false),
  ]
}

function assertSpecsSafe(specs: TokenSpec[], hiddenEnemyKeys: string[], unrevealedTricks: string[]) {
  const json = JSON.stringify(specs)
  for (const key of hiddenEnemyKeys) {
    expect(json).not.toContain(key)
  }
  for (const trickId of unrevealedTricks) {
    expect(json).not.toContain(trickId)
  }
  expect(specs.some((s) => s.hidden)).toBe(false)
  expect(json).not.toContain('"hidden":true')
  expect(specs.some((s) => 'hpPct' in s)).toBe(false)
  expect(json).not.toContain('hpPct')
  for (const s of specs) {
    expect(s.label).not.toMatch(/\bHP\b/i)
  }
  expect(json).not.toMatch(/\bHP\b/)
}

function assertPiecesSafe(pieces: BoardPiece[], hiddenEnemyKeys: string[], unrevealedTricks: string[]) {
  const json = JSON.stringify(pieces)
  for (const key of hiddenEnemyKeys) {
    expect(json).not.toContain(key)
  }
  for (const trickId of unrevealedTricks) {
    expect(json).not.toContain(trickId)
  }
  expect(pieces.some((p) => p.hidden)).toBe(false)
  expect(json).not.toContain('"hidden":true')
  expect(pieces.some((p) => 'hpPct' in p && p.hpPct !== undefined)).toBe(false)
  expect(json).not.toContain('hpPct')
  for (const p of pieces) {
    expect(p.label).not.toMatch(/\bHP\b/i)
  }
  expect(json).not.toMatch(/\bHP\b/)
}

describe('3D map player & Table leak protection', () => {
  it('player and Table paths carry no hidden enemies, unrevealed tricks, hidden flags, or HP', () => {
    const baseState = makeTestRun()
    const baseRoom = baseState.dm!.room!
    const basePlan = makeFlatPlan(baseRoom.map!.squares)

    // Variant: group 0 revealed and damaged (Bloodied or Down), group 1 stays hidden, trick stays unrevealed.
    let partial = reveal(baseState, { enemy: 0 })
    const ctx = { partyLevel: partial.run.partyLevel, pressures: partial.run.pressures }
    const target = hpTrackers(partial.dm!.room!, ctx).find((t) => t.group === 0)!
    partial = changeHp(partial, target.key, Math.ceil(target.max / 2))

    for (const state of [baseState, partial]) {
      const dmRoom = state.dm!.room!
      const plan = state === baseState ? basePlan : makeFlatPlan(dmRoom.map!.squares)
      const hiddenEnemyKeys = dmRoom
        .map!.pieces.filter(
          (p) => p.kind === 'enemy' && !dmRoom.encounter?.groups[Number(p.key.split(':')[1])]?.revealed,
        )
        .map((p) => p.key)
      const unrevealedTricks = dmRoom.tricks.filter((t) => !t.revealed).map((t) => t.id)

      expect(hiddenEnemyKeys.length).toBeGreaterThan(0)
      expect(unrevealedTricks.length).toBeGreaterThan(0)

      // Player path
      const playerPiecesList = playerBoardPieces({ state, myIds: ['a'], readOnly: false, tokens: {}, looks: {} })
      const playerSpecs = tokenSpecs(playerPiecesList, plan, { dm: false })
      assertPiecesSafe(playerPiecesList, hiddenEnemyKeys, unrevealedTricks)
      assertSpecsSafe(playerSpecs, hiddenEnemyKeys, unrevealedTricks)

      // Table display path
      const tablePiecesList = playerBoardPieces({ state, myIds: [], readOnly: true, tokens: {}, looks: {} })
      const tableSpecs = tokenSpecs(tablePiecesList, plan, { dm: false })
      assertPiecesSafe(tablePiecesList, hiddenEnemyKeys, unrevealedTricks)
      assertSpecsSafe(tableSpecs, hiddenEnemyKeys, unrevealedTricks)
    }

    // Check the partially revealed variant actually shows the damaged enemy's Bloodied/Down state (without HP).
    const partialTablePieces = playerBoardPieces({ state: partial, myIds: [], readOnly: true, tokens: {}, looks: {} })
    const damagedPiece = partialTablePieces.find((p) => p.key === target.key)!
    expect(damagedPiece.state === 'bloodied' || damagedPiece.state === 'down').toBe(true)
  })

  it('tokenSpecs strips hidden pieces and hpPct even when fed DM-style pieces (defence in depth), and keeps them for dm: true', () => {
    const baseState = makeTestRun()
    let partial = reveal(baseState, { enemy: 0 })
    const ctx = { partyLevel: partial.run.partyLevel, pressures: partial.run.pressures }
    const target = hpTrackers(partial.dm!.room!, ctx).find((t) => t.group === 0)!
    partial = changeHp(partial, target.key, Math.ceil(target.max / 2))

    const dmRoom = partial.dm!.room!
    const plan = makeFlatPlan(dmRoom.map!.squares)
    const hiddenEnemyKeys = dmRoom
      .map!.pieces.filter(
        (p) => p.kind === 'enemy' && !dmRoom.encounter?.groups[Number(p.key.split(':')[1])]?.revealed,
      )
      .map((p) => p.key)
    const unrevealedTricks = dmRoom.tricks.filter((t) => !t.revealed).map((t) => t.id)

    const dmPieces = dmBoardPieces(partial)
    expect(dmPieces.some((p) => p.hidden)).toBe(true)
    expect(dmPieces.some((p) => p.hpPct !== undefined)).toBe(true)

    // Defence in depth: dm: false strips hidden pieces and hpPct.
    const stripped = tokenSpecs(dmPieces, plan, { dm: false })
    assertSpecsSafe(stripped, hiddenEnemyKeys, unrevealedTricks)

    // Positive control: dm: true preserves hidden keys, hidden flags, and hpPct.
    const dmSpecs = tokenSpecs(dmPieces, plan, { dm: true })
    const dmJson = JSON.stringify(dmSpecs)
    for (const key of hiddenEnemyKeys) {
      expect(dmJson).toContain(key)
      expect(dmSpecs.find((s) => s.key === key)?.hidden).toBe(true)
    }
    expect(dmSpecs.some((s) => s.hpPct !== undefined)).toBe(true)
    expect(dmJson).toContain('hpPct')
  })

  it('trickTileSpecs never leaks unrevealed tricks to players, and shows them as revealed once shown', () => {
    const baseState = makeTestRun()
    const dmRoom = baseState.dm!.room!
    const plan = makeFlatPlan(dmRoom.map!.squares)
    const unrevealedId = dmRoom.tricks.find((t) => !t.revealed)!.id

    const playerBefore = playerBoardPieces({ state: baseState, myIds: ['a'], readOnly: false, tokens: {}, looks: {} })
    const specsBefore = trickTileSpecs(playerBefore, plan, { dm: false, sprung: [] })
    expect(specsBefore.some((s) => s.id === unrevealedId)).toBe(false)

    // Defence in depth: even when fed DM pieces, dm: false drops hidden tricks.
    const dmPieces = dmBoardPieces(baseState)
    expect(trickTileSpecs(dmPieces, plan, { dm: false, sprung: [] }).some((s) => s.id === unrevealedId)).toBe(false)

    const revealedState = reveal(baseState, { trick: unrevealedId })
    const playerAfter = playerBoardPieces({ state: revealedState, myIds: ['a'], readOnly: false, tokens: {}, looks: {} })
    const specsAfter = trickTileSpecs(playerAfter, plan, {
      dm: false,
      sprung: revealedState.run.roomView?.sprung ?? [],
    })
    const shown = specsAfter.find((s) => s.id === unrevealedId)
    expect(shown).toBeDefined()
    expect(shown!.state).toBe('revealed')
  })

  it('carries nothing hidden in player look or scene inputs when a pillar and action stamp are present', () => {
    let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41))
    state = enterRoom(
      {
        ...state,
        run: { ...state.run, floor: 1, room: 5 },
        dm: { floorPlan: [], room: null, bossId: 'tessellated-warden' },
      },
      seeded(42),
    )
    state = raiseSquareAction(state, 'columnar-slam', 5, 5)

    const view = state.run.roomView!
    const look = roomLook(view, state.run.id)!
    expect(view.shifts).toEqual([])
    expect(state.dm!.room!.shifts).toEqual([{ bossId: 'tessellated-warden', revealed: false }])
    expect(look.structure).toContainEqual({ kind: 'object', id: 'pillar', x: 5, y: 5, w: 1, h: 1 })
    expect(view.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'columnar-slam',
      which: 'action',
      x: 5,
      y: 5,
    })

    const plan = makeFlatPlan(look.squares)
    const playerPiecesList = playerBoardPieces({ state, myIds: ['a'], readOnly: false, tokens: {}, looks: {} })
    const playerSpecs = tokenSpecs(playerPiecesList, plan, { dm: false })
    const playerTricks = trickTileSpecs(playerPiecesList, plan, { dm: false, sprung: view.sprung ?? [] })
    const tablePiecesList = playerBoardPieces({ state, myIds: [], readOnly: true, tokens: {}, looks: {} })
    const tableSpecs = tokenSpecs(tablePiecesList, plan, { dm: false })

    expect(shiftParamsFor(view.shiftStamp!, playerPiecesList)).toEqual({
      kind: 'columnar-slam',
      target: { x: 5, y: 5 },
    })

    // The room view's boss pieces name their HP tracker (hp: "boss"), never a number.
    for (const p of view.map?.pieces ?? []) {
      expect(typeof (p as { hp?: unknown }).hp === 'number').toBe(false)
    }
    const serialized = JSON.stringify({ look, shiftStamp: view.shiftStamp, playerPiecesList, playerSpecs, playerTricks, tablePiecesList, tableSpecs })
    expect(serialized).not.toMatch(/"hp"|"damage"|"marks"|"actionsUsed"|"resistancesUsed"|"secret"|hpPct/)
    expect(serialized).not.toContain('"hidden":true')
  })

  it('carries nothing hidden in player room view or scene inputs for Magnetic Pull stamp', () => {
    let state = startFloor(newRunState('r', 'X', [char('a'), char('b')], []), seeded(41))
    state = enterRoom(
      {
        ...state,
        run: { ...state.run, floor: 1, room: 5 },
        dm: { floorPlan: [], room: null, bossId: 'tessellated-warden' },
      },
      seeded(42),
    )
    const lookBefore = roomLook(state.run.roomView!, state.run.id)!
    state = playBossMove(state, 'magnetic-pull')

    const view = state.run.roomView!
    const look = roomLook(view, state.run.id)!
    expect(look).toEqual(lookBefore)
    expect(view.shifts).toEqual([])
    expect(state.dm!.room!.shifts).toEqual([{ bossId: 'tessellated-warden', revealed: false }])
    expect(view.shiftStamp).toEqual({
      n: 1,
      bossId: 'tessellated-warden',
      kind: 'magnetic-pull',
      which: 'action',
    })
    expect('x' in view.shiftStamp!).toBe(false)
    expect('y' in view.shiftStamp!).toBe(false)

    const plan = makeFlatPlan(look.squares)
    const playerPiecesList = playerBoardPieces({ state, myIds: ['a'], readOnly: false, tokens: {}, looks: {} })
    const playerSpecs = tokenSpecs(playerPiecesList, plan, { dm: false })
    const tablePiecesList = playerBoardPieces({ state, myIds: [], readOnly: true, tokens: {}, looks: {} })
    const tableSpecs = tokenSpecs(tablePiecesList, plan, { dm: false })

    // The room view's boss pieces name their HP tracker (hp: "boss"), never a number.
    for (const p of view.map?.pieces ?? []) {
      expect(typeof (p as { hp?: unknown }).hp === 'number').toBe(false)
    }
    const serialized = JSON.stringify({ look, shiftStamp: view.shiftStamp, playerPiecesList, playerSpecs, tablePiecesList, tableSpecs })
    expect(serialized).not.toMatch(/"hp"|"damage"|"marks"|"actionsUsed"|"resistancesUsed"|"secret"|hpPct/)
    expect(serialized).not.toContain('"hidden":true')
  })

  it('a Bloodied boss room player look holds only phase 2 public pieces and no secret areas', () => {
    const base = generateRoom(2, 3, 'boss', seeded(303))
    const bloodiedLook = (bossId: string) => {
      const room: Room = { ...base, boss: { id: bossId, partySize: 4 }, hpShown: { enemyBloodied: {}, boss: true } }
      room.map = placeArena(room)
      return roomLook(playerView(room), 'run-leak')!
    }

    const gate = bloodiedLook('gatewright')
    expect(gate.phase).toBe(2)
    // Phase 1 gate core is gone; only the phase 2 portals remain.
    expect(gate.structure.some((p) => p.id === 'gate-core')).toBe(false)
    expect(gate.areas.length).toBeGreaterThan(0)
    expect(gate.areas.every((a) => a.kind === 'portal')).toBe(true)

    const husk = bloodiedLook('sun-eaters-husk')
    expect(husk.phase).toBe(2)
    expect(husk.structure.some((p) => p.id === 'brazier')).toBe(false)

    for (const bossId of ['gatewright', 'sun-eaters-husk', 'general-vane', 'kaelen-and-vyr']) {
      const look = bloodiedLook(bossId)
      const arena = arenaOf(bossId)!
      expect(look.structure).toHaveLength(arena.objects.filter((o) => o.phase !== 1).length)
      expect(look.areas).toHaveLength(arena.areas.filter((a) => a.phase !== 1 && !a.secret).length)
      const json = JSON.stringify(look)
      expect(json).not.toContain('"secret"')
      expect(json).not.toContain('"phase":1')
      expect(look.areas.some((a) => 'phase' in a)).toBe(false)
    }
    // General Vane's secret column markers never reach the player look.
    expect(bloodiedLook('general-vane').areas.some((a) => a.kind === 'line')).toBe(false)
  })
})
