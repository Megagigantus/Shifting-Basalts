// Rooms during a run: planning floors, entering rooms, reveals, declining a
// Reprieve and Hidden Sight. Like the other flows, every function returns a
// new state or throws. The DM-only part lives in state.dm; the player view is
// state.run.roomView.
import type { RunState } from '../model/run'
import markersData from '../data/room-markers.json'
import type { Random } from './draft'
import { conditionOf, generateRoom, planFloor, playerView, trickOf, type Room, type ShiftStamp, type StepStamp } from './rooms'
import { floorInfo } from './run'
import { isBossRoom } from './runFlow'
import { generateEncounter } from './encounters'
import { averageBoonLevel, bossBoonFactor, roomBoonFactor } from './boonLevel'
import { bossOf, bossPressures, buildBoss, pickBoss, restlessShiftActions, veteranCrownApplies } from './bosses'
import { applyHp, bossBloodied, emptyHp, hpShown, hpTrackers } from './hp'
import { addObject, bossMovesOf, isWardstone, mapPhase, movePiece, placeArena, placeMap, raisePillar, removeObject, shiftEffectOf, squareActionsOf, stoneStepTargets, swapForm, type BattleMap } from './battleMap'
import { planShift, type Direction } from './shiftEffects'
import { trickLineAreas } from './trickLines'
import { advanceRing, hasRing, nextRound, pullBackRing, ringOf, ringSettings, squaresAcross, startRing, type RingState } from './closingRing'

function withRoom(state: RunState, room: Room | null, floorPlan = state.dm?.floorPlan ?? []): RunState {
  // Refresh the Bloodied facts players may see before building their view.
  const ctx = { partyLevel: state.run.partyLevel, pressures: state.run.pressures }
  const full = room ? { ...room, hp: room.hp ?? emptyHp(), hpShown: hpShown(room, ctx) } : null
  return {
    ...state,
    run: { ...state.run, roomView: full ? playerView(full) : null },
    dm: { ...state.dm, floorPlan, room: full },
  }
}

/** Restless Stone sets how many Shift Actions a non-boss room gets. */
function restlessCount(pressures: string[]): number {
  if (pressures.includes('restless-stone-2')) return 2
  if (pressures.includes('restless-stone')) return 1
  return 0
}

/** Add the fight to a freshly rolled room: an encounter, or the floor's boss. */
function populate(state: RunState, room: Room, random: Random): Room {
  const { run } = state
  const living = state.players.filter((p) => p.alive)
  // A new fight starts unhurt and unmarked, with no prior shift stamp.
  const nextRoom = { ...room, hp: emptyHp() }
  delete nextRoom.marks
  delete nextRoom.shiftStamp
  delete nextRoom.stepStamp
  delete nextRoom.stoneStepped
  room = nextRoom
  if (room.kind === 'reprieve') return { ...room, encounter: null, boss: null, shifts: [], map: null, ring: null }
  if (room.kind === 'boss') {
    const id = state.dm?.bossId ?? pickBoss(run.floor, random)
    const bossRoom: Room = {
      ...room,
      encounter: null,
      // Boon scaling: boss HP is set when the party enters the boss room.
      boss: {
        id,
        partySize: living.length,
        boonFactor: bossBoonFactor(averageBoonLevel(state.players)),
        ...(veteranCrownApplies(run.floor, run.veteranParty, run.pressures) ? { veteranCrown: true } : {}),
      },
      shifts: [{ bossId: id, revealed: false }],
    }
    const map = placeArena(bossRoom)
    return { ...bossRoom, map, ring: startRing({ ...bossRoom, map }, run.pressures), round: 1 }
  }
  const levels = living.map((p) => p.level ?? run.partyLevel)
  const encounter = generateEncounter(
    run.floor,
    room.kind === 'elite',
    levels,
    run.partyLevel,
    random,
    // Boon scaling: worked out now, so drafts from earlier rooms on the floor count.
    roomBoonFactor(averageBoonLevel(state.players)),
  )
  const shifts = restlessShiftActions(run.floor, state.dm?.bossId ?? null, restlessCount(run.pressures), random)
  const next: Room = { ...room, encounter, boss: null, shifts: shifts.map((bossId) => ({ bossId, revealed: false })) }
  // Rerolling only the encounter keeps the layout and re-places the enemies.
  const map = placeMap(next, random, room.map ?? null)
  // A new fight starts the Closing Ring over at round 1.
  return { ...next, map, ring: startRing({ ...next, map }, run.pressures), round: 1 }
}

function rollRoom(state: RunState, kind: Room['kind'], random: Random): Room {
  return populate(state, generateRoom(state.run.floor, state.run.room, kind, random), random)
}

/** Generate the room the party is now in (or none in the post-boss room). */
export function enterRoom(state: RunState, random: Random): RunState {
  const { run } = state
  if (run.status !== 'active' || run.awaitingChoice) return withRoom(state, null)
  if (isBossRoom(state)) {
    // Runs started before bosses were picked per floor get one now.
    const withBoss = state.dm?.bossId ? state : { ...state, dm: { floorPlan: [], room: null, ...state.dm, bossId: pickBoss(run.floor, random) } }
    return withRoom(withBoss, rollRoom(withBoss, 'boss', random))
  }
  const kind = state.dm?.floorPlan[run.room - 1] ?? 'combat'
  return withRoom(state, rollRoom(state, kind, random))
}

/** Plan the current floor (elites, the Reprieve and its boss), then enter its first room. */
export function startFloor(state: RunState, random: Random): RunState {
  const ranks = state.players.filter((p) => p.alive).map((p) => p.reprieveRank ?? 0)
  const plan = planFloor(state.run.floor, floorInfo(state.run.floor).rooms, ranks, random)
  const bossId = pickBoss(state.run.floor, random)
  return enterRoom({ ...state, dm: { ...state.dm, floorPlan: plan, room: null, bossId } }, random)
}

/** Swap the floor's boss for another of its three (and rebuild the boss room if the party is in it). */
export function rerollBoss(state: RunState, random: Random): RunState {
  const bossId = pickBoss(state.run.floor, random, state.dm?.bossId ?? null)
  const next: RunState = { ...state, dm: { floorPlan: [], room: null, ...state.dm, bossId } }
  const room = next.dm?.room
  if (room?.kind === 'boss') {
    const bossRoom: Room = {
      ...room,
      // The new boss keeps the scaling set when the party entered the room (boons, veteran crown).
      boss: { ...room.boss, id: bossId, partySize: room.boss?.partySize ?? 0 },
      shifts: [{ bossId, revealed: false }],
      hp: emptyHp(),
      ...(room.legendary ? { legendary: { actionsUsed: 0, resistancesUsed: 0 } } : {}),
    }
    delete bossRoom.marks
    delete bossRoom.shiftStamp
    delete bossRoom.stepStamp
    delete bossRoom.stoneStepped
    return withRoom(next, { ...bossRoom, map: placeArena(bossRoom) })
  }
  return next
}

export type RevealTarget =
  | 'trueExit'
  | 'falseWall'
  | 'oddity'
  | 'condition'
  | 'enemies'
  | { trick: string }
  | { enemy: number }
  | { shift: string }

/** Show players one hidden part of the current room. */
export function reveal(state: RunState, target: RevealTarget): RunState {
  return setShown(state, target, true)
}

/**
 * Hide a part of the current room again (the DM revealed it by mistake). A met
 * condition can't be hidden: its gifts have already been offered.
 */
export function hide(state: RunState, target: Exclude<RevealTarget, 'condition'>): RunState {
  if ((target as RevealTarget) === 'condition') throw new Error('A met condition can\'t be hidden again.')
  return setShown(state, target, false)
}

function setShown(state: RunState, target: RevealTarget, shown: boolean): RunState {
  const room = state.dm?.room
  if (!room) throw new Error(`There's no room to ${shown ? 'reveal' : 'hide'} anything in.`)
  let next: Room
  if (target === 'enemies' || (typeof target === 'object' && 'enemy' in target)) {
    if (!room.encounter) throw new Error(`This room has no enemies to ${shown ? 'reveal' : 'hide'}.`)
    const groups = room.encounter.groups.map((g, i) =>
      target === 'enemies' || i === target.enemy ? { ...g, revealed: shown } : g,
    )
    next = { ...room, encounter: { ...room.encounter, groups } }
  } else if (typeof target === 'object' && 'shift' in target) {
    next = { ...room, shifts: (room.shifts ?? []).map((s) => (s.bossId === target.shift ? { ...s, revealed: shown } : s)) }
  } else if (typeof target === 'object') {
    next = { ...room, tricks: room.tricks.map((t) => (t.id === target.trick ? { ...t, revealed: shown } : t)) }
  } else {
    next = { ...room, revealed: { ...room.revealed, [target]: shown } }
  }
  return withRoom(state, next)
}

/**
 * Damage (positive) or heal (negative) one HP tracker in the current room.
 * `key` comes from hpTrackers (e.g. "enemy:0:1", "boss", "part:Hound:0").
 */
export function changeHp(state: RunState, key: string, amount: number): RunState {
  const room = state.dm?.room
  if (!room) throw new Error('There\'s no room to track HP in.')
  const ctx = { partyLevel: state.run.partyLevel, pressures: state.run.pressures }
  const t = hpTrackers(room, ctx).find((x) => x.key === key)
  if (!t) throw new Error('That creature isn\'t in this room.')
  if (!Number.isFinite(amount) || amount === 0) return state
  return withRoom(state, { ...room, hp: applyHp(room.hp, key, t.max, amount) })
}

/** Restore one HP tracker's damage to an exact earlier value (for DM undo). */
export function restoreHp(state: RunState, key: string, damage: number | undefined): RunState {
  const room = state.dm?.room
  if (!room) throw new Error('There\'s no room to track HP in.')
  const base = room.hp ?? emptyHp()
  const rest = { ...base.damage }
  delete rest[key]
  const nextDamage = damage !== undefined && damage !== 0 ? { ...rest, [key]: damage } : rest
  return withRoom(state, { ...room, hp: { ...base, damage: nextDamage } })
}

/** The DM's Bloodied button for the boss: true or false by hand, or null to follow its HP. */
export function setBossBloodied(state: RunState, value: boolean | null): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error('There\'s no boss in this room.')
  return withRoom(state, { ...room, hp: { ...(room.hp ?? emptyHp()), bossBloodied: value } })
}

/** Lay out (or lay out again) the current room's battle map, e.g. for a room made before maps existed. */
export function layOutMap(state: RunState, random: Random): RunState {
  const room = state.dm?.room
  if (!room) throw new Error('There\'s no room to lay out.')
  const map = placeMap(room, random)
  if (!map) throw new Error('Only combat, elite and boss rooms have a battle map.')
  return withRoom(state, { ...room, map })
}

/** The DM drags a piece to a new square. */
export function moveMapPiece(state: RunState, key: string, x: number, y: number): RunState {
  const room = state.dm?.room
  if (!room?.map) throw new Error('This room has no battle map.')
  const map = movePiece(room.map, key, x, y)
  return map === room.map ? state : withRoom(state, { ...room, map })
}

/** Whether this Wardstone can still stone-step: the room has a map, the piece is a Wardstone that hasn't stepped this fight, and a square is in range. */
export function canStoneStep(room: Room, key: string): boolean {
  if (!room.map) return false
  const piece = room.map.pieces.find((p) => p.key === key)
  if (!piece || !isWardstone(piece)) return false
  if ((room.stoneStepped ?? []).includes(key)) return false
  return stoneStepTargets(room.map, key).length > 0
}

/** The DM steps a Wardstone to another square within 30 ft, once per fight per Wardstone, and leaves a public stamp so every device can play it. */
export function stoneStep(state: RunState, key: string, x: number, y: number): RunState {
  const room = state.dm?.room
  if (!room?.map) throw new Error('This room has no battle map.')
  const piece = room.map.pieces.find((p) => p.key === key)
  if (!piece || !isWardstone(piece)) throw new Error('Only a Wardstone can stone-step.')
  if ((room.stoneStepped ?? []).includes(key)) throw new Error('This Wardstone has already stepped this fight.')
  if (!stoneStepTargets(room.map, key).some((t) => t.x === x && t.y === y)) {
    throw new Error('A Wardstone can only step to a free square within 30 ft.')
  }
  const map = movePiece(room.map, key, x, y)
  const stepStamp: StepStamp = { n: (room.stepStamp?.n ?? 0) + 1, key, fromX: piece.x, fromY: piece.y, x, y }
  return withRoom(state, { ...room, map, stoneStepped: [...(room.stoneStepped ?? []), key], stepStamp })
}

/** Change the current room's map with a battleMap helper (drop or remove an object, swap a form). */
function withMap(state: RunState, change: (map: NonNullable<Room['map']>) => NonNullable<Room['map']>): RunState {
  const room = state.dm?.room
  if (!room?.map) throw new Error('This room has no battle map.')
  return withRoom(state, { ...room, map: change(room.map) })
}

/** The DM drops an object from the palette onto the map. */
export const dropMapObject = (state: RunState, art: string) => withMap(state, (m) => addObject(m, art))

/** The DM removes an object from the map. */
export const removeMapObject = (state: RunState, key: string) => withMap(state, (m) => removeObject(m, key))

/** Apply a boss arena's square action (e.g. Columnar Slam or Raise Pillar) without revealing its Shift Action. */
export function raiseSquareAction(state: RunState, actionId: string, x: number, y: number): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error("There's no boss in this room.")
  if (!room.map) throw new Error('This room has no battle map.')
  const bossId = room.boss.id
  const action = squareActionsOf(bossId).find((a) => a.id === actionId)
  if (!action) throw new Error('This boss has no such square action.')
  const nextMap = raisePillar(room.map, action.art, x, y)
  const shiftStamp: ShiftStamp = {
    n: (room.shiftStamp?.n ?? 0) + 1,
    bossId,
    kind: actionId,
    which: 'action',
    x,
    y,
  }
  return withRoom(state, { ...room, map: nextMap, shiftStamp })
}

/** Play a boss move cue (e.g. Magnetic Pull) without changing the map or revealing its Shift Action. */
export function playBossMove(state: RunState, moveId: string): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error("There's no boss in this room.")
  const bossId = room.boss.id
  const move = bossMovesOf(bossId).find((m) => m.id === moveId)
  if (!move) throw new Error('This boss has no such move.')
  const shiftStamp: ShiftStamp = {
    n: (room.shiftStamp?.n ?? 0) + 1,
    bossId,
    kind: moveId,
    which: 'action',
  }
  return withRoom(state, { ...room, shiftStamp })
}

/** Kaelen and Vyr: swap the boss token to the other form. */
export const swapBossForm = (state: RunState) => withMap(state, swapForm)

function clearShearAreas(map: BattleMap): BattleMap {
  if (!map.areas) return map
  return { ...map, areas: map.areas.filter((a) => !a.key.startsWith('shear:')) }
}

/** Apply the current boss room's map shift effect and reveal the boss's Shift Action. */
export function shiftMap(state: RunState, map?: BattleMap, extra?: { dir?: Direction }): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error('There\'s no boss in this room.')
  if (!room.map) throw new Error('This room has no battle map.')
  const bossId = room.boss.id
  const effect = shiftEffectOf(bossId)
  if (!effect) throw new Error('This boss has no map shift effect.')
  const phase = mapPhase(room.map, bossBloodied(room, { partyLevel: state.run.partyLevel, pressures: state.run.pressures }))
  const rawMap = map ?? planShift(room.map, effect, [], { phase, random: Math.random }).map
  const nextMap = clearShearAreas(rawMap)
  const shifts = (room.shifts ?? []).map((s) => (s.bossId === bossId ? { ...s, revealed: true } : s))
  const shiftStamp: ShiftStamp = {
    n: (room.shiftStamp?.n ?? 0) + 1,
    bossId,
    kind: effect.kind,
    which: 'shift',
    ...(extra?.dir !== undefined ? { dir: extra.dir } : {}),
  }
  return withRoom(state, { ...room, map: nextMap, shifts, shiftStamp })
}

/** Store the battle map after a non-shift map effect (such as a Bloodied phase effect) without revealing the Shift Action. */
export function applyMapEffect(
  state: RunState,
  map: BattleMap,
  stamp?: { bossId: string; kind: string; dir?: Direction },
): RunState {
  const room = state.dm?.room
  if (!room?.map) throw new Error('This room has no battle map.')
  const next: Room = stamp
    ? {
        ...room,
        map,
        shiftStamp: {
          n: (room.shiftStamp?.n ?? 0) + 1,
          bossId: stamp.bossId,
          kind: stamp.kind,
          which: 'bloodied',
          ...(stamp.dir !== undefined ? { dir: stamp.dir } : {}),
        },
      }
    : { ...room, map }
  return withRoom(state, next)
}

/** Spring a trick in the current room, revealing it, incrementing its sprung count, and optionally placing a shear line. */
export function springTrick(state: RunState, trickId: string, line?: { x: number; y: number }[]): RunState {
  const room = state.dm?.room
  if (!room) throw new Error("There's no room to spring a trick in.")
  if (!room.tricks.some((t) => t.id === trickId)) throw new Error("That trick isn't in this room.")
  const tricks = room.tricks.map((t) =>
    t.id === trickId ? { ...t, revealed: true, sprung: (t.sprung ?? 0) + 1 } : t,
  )
  let map = room.map
  if (line && map) {
    const kept = (map.areas ?? []).filter((a) => !a.key.startsWith('shear:'))
    const added = trickLineAreas(line, trickOf(trickId).name)
    map = { ...map, areas: [...kept, ...added] }
  }
  return withRoom(state, map !== room.map ? { ...room, tricks, map } : { ...room, tricks })
}

/** Advance or step back the current boss's Grand Reconstruction cycle (DM only). */
export function cycleShift(state: RunState, delta: 1 | -1): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error('There\'s no boss in this room.')
  const floors = bossOf(room.boss.id)?.shiftAction.cycleFloors
  if (!floors?.length) throw new Error('This boss\'s Shift Action doesn\'t cycle.')
  const current = room.cycle ?? 0
  const next = (((current + delta) % floors.length) + floors.length) % floors.length
  return withRoom(state, { ...room, cycle: next })
}

/** Current Legendary Action and Resistance limits for the boss room (Phase 2 adds phase2ExtraLegendaryActions). */
export function legendaryLimits(state: RunState): { actions: number; resistances: number } {
  const room = state.dm?.room
  if (!room?.boss) throw new Error('There\'s no boss in this room.')
  const { run } = state
  const ctx = { partyLevel: run.partyLevel, pressures: run.pressures }
  const boss = buildBoss(room.boss.id, run.partyLevel, room.boss.partySize, bossPressures(run.pressures, room.boss), room.boss.boonFactor)
  return {
    actions: boss.legendaryActions + (bossBloodied(room, ctx) ? boss.phase2ExtraLegendaryActions : 0),
    resistances: boss.legendaryResistances,
  }
}

/** Spend (delta +1) or return (delta -1) a Legendary Action or Resistance in the boss room, clamped to 0..limit. */
export function spendLegendary(state: RunState, kind: 'action' | 'resistance', delta: 1 | -1): RunState {
  const limits = legendaryLimits(state)
  const room = state.dm!.room!
  const current = {
    actionsUsed: room.legendary?.actionsUsed ?? 0,
    resistancesUsed: room.legendary?.resistancesUsed ?? 0,
  }
  const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n))
  const legendary =
    kind === 'action'
      ? { actionsUsed: clamp(current.actionsUsed + delta, limits.actions), resistancesUsed: current.resistancesUsed }
      : { actionsUsed: current.actionsUsed, resistancesUsed: clamp(current.resistancesUsed + delta, limits.resistances) }
  return withRoom(state, { ...room, legendary })
}

/** Refill spent Legendary Actions for the current boss room, keeping Legendary Resistances spent. */
export function refreshLegendaryActions(state: RunState): RunState {
  const room = state.dm?.room
  if (!room?.boss) throw new Error('There\'s no boss in this room.')
  return withRoom(state, {
    ...room,
    legendary: { actionsUsed: 0, resistancesUsed: room.legendary?.resistancesUsed ?? 0 },
  })
}

/** Current combat round for a fight room (synced with Closing Ring when active). */
export function roomRound(room: Room, pressures: string[]): number {
  return ringOf(room, pressures)?.round ?? room.round ?? 1
}

/** Move the current fight room to its next round, advancing and growing the Closing Ring when active. */
export function nextRoomRound(state: RunState): RunState {
  const room = state.dm?.room
  if (!room || !hasRing(room)) throw new Error("There's no fight to count rounds in.")
  const legendaryPatch = room.boss
    ? { legendary: { actionsUsed: 0, resistancesUsed: room.legendary?.resistancesUsed ?? 0 } }
    : {}
  const ring = ringOf(room, state.run.pressures)
  if (ring) {
    const next = nextRound(ring, ringSettings(state.run.pressures)!, squaresAcross(room))
    return withRoom(state, { ...room, ...legendaryPatch, ring: next, round: next.round })
  }
  return withRoom(state, { ...room, ...legendaryPatch, round: roomRound(room, state.run.pressures) + 1 })
}

/** Step the current fight room's round back by 1 (minimum 1), keeping Closing Ring width unchanged. */
export function previousRoomRound(state: RunState): RunState {
  const room = state.dm?.room
  if (!room || !hasRing(room)) throw new Error("There's no fight to count rounds in.")
  const round = Math.max(1, roomRound(room, state.run.pressures) - 1)
  const ring = ringOf(room, state.run.pressures)
  return withRoom(state, ring ? { ...room, round, ring: { ...ring, round } } : { ...room, round })
}

/** Change the current room's Closing Ring with a closingRing helper. */
function withRing(state: RunState, change: (ring: RingState, squares: number) => RingState): RunState {
  const room = state.dm?.room
  if (!room) throw new Error('There\'s no room for the ring to close in.')
  const current = ringOf(room, state.run.pressures)
  if (!current) throw new Error('Closing Ring isn\'t in play in this room.')
  const ring = change(current, squaresAcross(room))
  return withRoom(state, { ...room, ring, round: ring.round })
}

/** Closing Ring: the fight moves to its next round, and the ring grows when that round is on its schedule. */
export const ringNextRound = (state: RunState) => withRing(state, (r, n) => nextRound(r, ringSettings(state.run.pressures)!, n))

/** Closing Ring: the DM grows the ring by hand. */
export const ringAdvance = (state: RunState) => withRing(state, (r, n) => advanceRing(r, ringSettings(state.run.pressures)!, n))

/** Closing Ring: the DM pulls the ring back by hand. */
export const ringPullBack = (state: RunState) => withRing(state, (r) => pullBackRing(r, ringSettings(state.run.pressures)!))

/** Closing Ring: start the fight over at round 1. */
export const ringReset = (state: RunState) => withRing(state, () => startRing(state.dm!.room!, state.run.pressures)!)

/** The party turns down the Reprieve and fights that room instead. */
export function declineReprieve(state: RunState, random: Random): RunState {
  const room = state.dm?.room
  if (!room || room.kind !== 'reprieve') throw new Error('This room isn\'t a Reprieve.')
  const plan = [...(state.dm?.floorPlan ?? [])]
  plan[state.run.room - 1] = 'combat'
  return withRoom(state, rollRoom(state, 'combat', random), plan)
}

/** Roll the current room again (a DM convenience). */
export function rerollRoom(state: RunState, random: Random): RunState {
  return enterRoom(state, random)
}

/** Roll only the current room's encounter again, keeping the layout. */
export function rerollEncounter(state: RunState, random: Random): RunState {
  const room = state.dm?.room
  if (!room || (room.kind !== 'combat' && room.kind !== 'elite')) throw new Error('This room has no encounter to reroll.')
  return withRoom(state, populate(state, room, random))
}

export const PUDDLES: { id: string; label: string; rider: string | null }[] = markersData.puddles
export const PUDDLE_SUMMARY: string = markersData.puddleSummary
export const ENEMY_CONDITIONS: { id: string; label: string }[] = markersData.enemyConditions

function requireTrackerRoom(state: RunState, key: string): Room {
  const room = state.dm?.room
  if (!room) throw new Error("There's no room to tag anything in.")
  const ctx = { partyLevel: state.run.partyLevel, pressures: state.run.pressures }
  if (!hpTrackers(room, ctx).some((t) => t.key === key)) {
    throw new Error("That creature isn't in this room.")
  }
  return room
}

/** Toggle a DM-only condition reminder tag on one HP tracker in the current room. */
export function toggleMark(state: RunState, key: string, conditionId: string): RunState {
  const room = requireTrackerRoom(state, key)
  if (!ENEMY_CONDITIONS.some((c) => c.id === conditionId)) {
    throw new Error('Unknown condition.')
  }
  const current = room.marks?.[key] ?? []
  const nextSet = new Set(current)
  if (nextSet.has(conditionId)) nextSet.delete(conditionId)
  else nextSet.add(conditionId)
  const ordered = ENEMY_CONDITIONS.map((c) => c.id).filter((id) => nextSet.has(id))
  const marks = { ...(room.marks ?? {}) }
  if (ordered.length === 0) delete marks[key]
  else marks[key] = ordered
  return withRoom(state, { ...room, marks })
}

/** Remove all DM-only condition reminder tags from one HP tracker in the current room. */
export function clearMarks(state: RunState, key: string): RunState {
  const room = requireTrackerRoom(state, key)
  if (!room.marks || !(key in room.marks)) return state
  const marks = { ...room.marks }
  delete marks[key]
  return withRoom(state, { ...room, marks })
}

/** Add or remove one Elemental Residue puddle of a given type in the current fight room. */
export function changePuddles(state: RunState, puddleId: string, delta: 1 | -1): RunState {
  const room = state.dm?.room
  if (!room || !hasRing(room)) throw new Error("There's no fight to drop puddles in.")
  if (!PUDDLES.some((p) => p.id === puddleId)) throw new Error('Unknown puddle type.')
  const next = { ...(room.puddles ?? {}) }
  const count = Math.max(0, (next[puddleId] ?? 0) + delta)
  if (count === 0) delete next[puddleId]
  else next[puddleId] = count
  return withRoom(state, { ...room, puddles: next })
}

/** Clear all Elemental Residue puddles in the current fight room. */
export function clearPuddles(state: RunState): RunState {
  const room = state.dm?.room
  if (!room || !hasRing(room)) throw new Error("There's no fight to drop puddles in.")
  return withRoom(state, { ...room, puddles: {} })
}

/** True when any living player holds a puddle-making source, or the current room already has puddles. */
export function puddlesInPlay(state: RunState): boolean {
  const puddles = state.dm?.room?.puddles ?? {}
  if (Object.values(puddles).some((n) => n > 0)) return true
  const { boons, evolutions, combinations } = markersData.puddleSources
  return state.players.some(
    (p) =>
      p.alive &&
      (p.slots ?? []).some(
        (s) =>
          s !== null &&
          ((s.kind === 'boon' && boons.includes(s.boonId)) ||
            (s.kind === 'evolution' && evolutions.includes(s.evolutionId)) ||
            (s.kind === 'combination' && combinations.includes(s.combinationId))),
      ),
  )
}

/**
 * A Hidden Sight owner uses their once-per-floor hint on the current room.
 * Returns the new state and the hint, which goes only to that player.
 */
export function spendHiddenSight(state: RunState, characterId: string): { state: RunState; hint: string } {
  const player = state.players.find((p) => p.characterId === characterId)
  if (!player) throw new Error('That character isn\'t in this run.')
  if (!player.alive) throw new Error(`${player.name} has fallen.`)
  if (!player.hiddenSight) throw new Error(`${player.name} doesn't have Hidden Sight.`)
  if (player.hiddenSightFloor === state.run.floor) throw new Error('Hidden Sight is already used on this floor.')
  const room = state.dm?.room
  if (!room || room.condition === null) throw new Error('This room has no secret condition to hint at.')
  return {
    hint: conditionOf(room.condition).hint,
    state: {
      ...state,
      players: state.players.map((p) => (p.characterId === characterId ? { ...p, hiddenSightFloor: state.run.floor } : p)),
    },
  }
}
