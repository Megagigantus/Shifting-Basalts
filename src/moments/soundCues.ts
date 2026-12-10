import { artUrl, phase2ArtId } from '../art'
import soundCuesData from '../data/sound-cues.json'
import type { RunPlayer, RunState } from '../model/run'
import type { MapPiece } from '../rules/battleMap'
import type { SlotContent } from '../rules/boons'
import { bossOf } from '../rules/bosses'
import { CREATURES } from '../rules/encounters'
import { relicOf, type LootItem } from '../rules/loot'
import { conditionOf, type RoomView } from '../rules/rooms'
import type { FxName, FxRarity } from './fx'
import { placementFor, roomSizeOf } from './soundDesign'
import type { SynthOptions } from './synth'
import type { MomentViewer } from './types'

/** Which screens play a sound cue. */
export type CueScreens = 'table' | 'tableAndOwn' | 'own'

/** Visual effect parameters attached to a sound cue event. */
export interface CueFx {
  name: FxName
  text?: string
  subtitle?: string
  image?: string | null
  rarity?: FxRarity
}

/** A sound cue triggered by a run state change (`characterId: null` means shared). */
export interface CueEvent {
  key: string
  characterId: string | null
  fx?: CueFx
  flavor?: string
  at?: { x: number; y: number }
}

/** Map of sound cue key to its target screens, loaded from data config. */
export const SOUND_CUES: Record<string, CueScreens> = soundCuesData.cues as Record<string, CueScreens>

const ALLOWED_SCREENS = new Set<string>(['table', 'tableAndOwn', 'own'])
const RARITY_ORDER: FxRarity[] = ['common', 'uncommon', 'rare', 'very-rare', 'legendary']
const LOOT_BY_RARITY = soundCuesData.lootByRarity as Record<FxRarity, string>
const TRICK_CUES = soundCuesData.trickCues as Record<string, string>
const STAMP_CUES = soundCuesData.stampCues as Record<string, Record<string, string>>
const BOSS_BLOODIED_CUES = soundCuesData.bossBloodiedCues as Record<string, string>
const CREATURE_FAMILY = new Map(CREATURES.map((c) => [c.id, c.family]))
const LABELS = soundCuesData.labels

type CueExtra = { flavor?: string; at?: { x: number; y: number } }
type EmitCue = (key: string, characterId: string | null, fx?: CueFx, extra?: CueExtra) => void

function ownValue<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined
}

function pieceAt(
  map: RoomView['map'],
  kind: MapPiece['kind'],
  id: string,
): { x: number; y: number } | undefined {
  const piece = map?.pieces?.find((p) => p.kind === kind && p.id === id)
  if (!piece || !Number.isFinite(piece.x) || !Number.isFinite(piece.y)) return undefined
  return { x: piece.x, y: piece.y }
}

function itemRarity(item: Pick<LootItem, 'rarity'> | undefined): FxRarity {
  const rarity = item?.rarity
  return rarity && RARITY_ORDER.includes(rarity) ? rarity : 'common'
}

function bestRarity(items: LootItem[]): FxRarity {
  let best: FxRarity = 'common'
  let bestRank = 0
  for (const item of items) {
    const rarity = itemRarity(item)
    const rank = RARITY_ORDER.indexOf(rarity)
    if (rank > bestRank) {
      best = rarity
      bestRank = rank
    }
  }
  return best
}

function safeRelicName(id: string): string | null {
  try {
    const relic: ReturnType<typeof relicOf> | undefined = relicOf(id)
    return relic?.name ?? null
  } catch {
    return null
  }
}

function safeBoss(id: string | null | undefined): ReturnType<typeof bossOf> | null {
  if (!id) return null
  try {
    const boss: ReturnType<typeof bossOf> | undefined = bossOf(id)
    return boss ?? null
  } catch {
    return null
  }
}

/** Look up a boss's display name safely, returning null when unknown. */
export function safeBossName(id: string | null | undefined): string | null {
  return safeBoss(id)?.name ?? null
}

/** Build the visual effect for a boss reveal card, falling back when no boss is found. */
export function bossRevealFx(bossId: string | null | undefined, floor: number): CueFx {
  const boss = safeBoss(bossId)
  if (!boss || !bossId) return { name: 'bossReveal' }
  return {
    name: 'bossReveal',
    text: boss.name,
    subtitle:
      typeof boss.subtitle === 'string' && boss.subtitle.length > 0
        ? boss.subtitle
        : LABELS.bossSubtitleFallback.replace('{floor}', String(floor)),
    image: artUrl('bosses', bossId),
  }
}

/**
 * Build the canvas effect for a boss turning Bloodied, or undefined when phase-2
 * art covers it via PhaseReveal.
 */
export function bossPhase2Fx(bossId: string | null | undefined): CueFx | undefined {
  if (bossId && artUrl('bosses', phase2ArtId(bossId)) !== null) return undefined
  const name = safeBossName(bossId)
  return name
    ? { name: 'bossPhase2', text: name, subtitle: LABELS.bossPhase2Subtitle }
    : { name: 'bossPhase2', subtitle: LABELS.bossPhase2Subtitle }
}

function emitShiftCue(prevRoom: RoomView, nextRoom: RoomView, emit: EmitCue): void {
  const stamp = nextRoom.shiftStamp
  const stampGrew = (stamp?.n ?? 0) > (prevRoom.shiftStamp?.n ?? 0)
  if (stampGrew && stamp) {
    const mapped = ownValue(ownValue(STAMP_CUES, stamp.which), stamp.kind)
    const key = mapped ?? 'shift'
    const flavor =
      !mapped && (stamp.which === 'shift' || stamp.which === 'bloodied') && stamp.kind
        ? stamp.kind
        : undefined
    const at =
      typeof stamp.x === 'number' &&
      Number.isFinite(stamp.x) &&
      typeof stamp.y === 'number' &&
      Number.isFinite(stamp.y)
        ? { x: stamp.x, y: stamp.y }
        : undefined
    emit(key, null, { name: 'shift' }, { flavor, at })
    return
  }
  if ((nextRoom.shifts ?? []).length > (prevRoom.shifts ?? []).length) {
    emit('shift', null, { name: 'shift' })
  }
}

/** A Wardstone stone step plays once on every device when the public step stamp grows. */
function emitStoneStepCue(prevRoom: RoomView, nextRoom: RoomView, emit: EmitCue): void {
  const stamp = nextRoom.stepStamp
  if (!stamp || !((stamp.n ?? 0) > (prevRoom.stepStamp?.n ?? 0))) return
  const at =
    Number.isFinite(stamp.x) && Number.isFinite(stamp.y) ? { x: stamp.x, y: stamp.y } : undefined
  emit('stoneStep', null, { name: 'shift' }, at ? { at } : undefined)
}

function emitTrickCues(prevRoom: RoomView, nextRoom: RoomView, emit: EmitCue): void {
  const nextCondition = nextRoom.condition
  if (prevRoom.condition == null && typeof nextCondition === 'number') {
    const cond: ReturnType<typeof conditionOf> | undefined = conditionOf(nextCondition)
    emit('trap', null, cond ? { name: 'condition', text: cond.condition } : { name: 'condition' })
  }

  const prevSprung = new Map((prevRoom.sprung ?? []).map((s) => [s.id, s.count]))
  for (const entry of nextRoom.sprung ?? []) {
    if (entry.count > (prevSprung.get(entry.id) ?? 0)) {
      const key = ownValue(TRICK_CUES, entry.id) ?? 'trap'
      const at = pieceAt(nextRoom.map, 'trick', entry.id)
      emit(key, null, { name: 'trap' }, at ? { at } : undefined)
    }
  }
}

function emitDoorRevealCues(prevRoom: RoomView, nextRoom: RoomView, emit: EmitCue): void {
  if (
    prevRoom.trueExit == null &&
    typeof nextRoom.trueExit === 'number' &&
    Number.isFinite(nextRoom.trueExit)
  ) {
    const at = pieceAt(nextRoom.map, 'exit', String(nextRoom.trueExit))
    emit('doorReveal', null, undefined, at ? { at } : undefined)
  }
  const hadFalseWall = (prevRoom.terrain ?? []).includes('false-wall')
  const hasFalseWall = (nextRoom.terrain ?? []).includes('false-wall')
  if (!hadFalseWall && hasFalseWall) {
    const at = pieceAt(nextRoom.map, 'terrain', 'false-wall')
    emit('doorReveal', null, undefined, at ? { at } : undefined)
  }
}

function emitEnemyRevealCue(prevRoom: RoomView, nextRoom: RoomView, emit: EmitCue): void {
  const prevCounts = new Map<string, number>()
  for (const enemy of prevRoom.enemies ?? []) {
    prevCounts.set(enemy.creatureId, (prevCounts.get(enemy.creatureId) ?? 0) + enemy.count)
  }
  for (const enemy of nextRoom.enemies ?? []) {
    if (enemy.count > (prevCounts.get(enemy.creatureId) ?? 0)) {
      const family = CREATURE_FAMILY.get(enemy.creatureId)
      emit('enemyReveal', null, undefined, family ? { flavor: family } : undefined)
      break
    }
  }
}

function roomCues(
  prevRoom: RoomView | null | undefined,
  nextRoom: RoomView | null | undefined,
  emit: EmitCue,
): void {
  if (!nextRoom) return

  if (!prevRoom || prevRoom.floor !== nextRoom.floor || prevRoom.room !== nextRoom.room) {
    if (nextRoom.kind === 'boss') {
      emit('bossReveal', null, bossRevealFx(nextRoom.bossId, nextRoom.floor))
    } else if (nextRoom.kind === 'reprieve') {
      emit('reprieve', null, { name: 'reprieve', text: LABELS.reprieve })
    } else {
      emit('roomOpen', null, { name: 'roomOpen' })
    }
    return
  }

  // The Closing Ring grows inward.
  if ((nextRoom.ring?.width ?? 0) > (prevRoom.ring?.width ?? 0)) {
    emit('ringAdvance', null, { name: 'ringAdvance' })
  }

  // The boss turns Bloodied (its phase 2). PhaseReveal covers bosses with phase-2 art; others get a canvas effect.
  if (nextRoom.bossId && !prevRoom.bossBloodied && nextRoom.bossBloodied) {
    const key = ownValue(BOSS_BLOODIED_CUES, nextRoom.bossId) ?? 'bossPhase2'
    emit(key, null, bossPhase2Fx(nextRoom.bossId))
  }

  emitShiftCue(prevRoom, nextRoom, emit)
  emitStoneStepCue(prevRoom, nextRoom, emit)
  emitTrickCues(prevRoom, nextRoom, emit)
  emitDoorRevealCues(prevRoom, nextRoom, emit)
  emitEnemyRevealCue(prevRoom, nextRoom, emit)
}

function lootCues(prevRun: RunState['run'], nextRun: RunState['run'], emit: EmitCue): void {
  const prevItems = prevRun.loot?.items ?? []
  const nextItems = nextRun.loot?.items ?? []
  if (nextItems.length > prevItems.length) {
    const prevUids = new Set(prevItems.map((i) => i.uid))
    const added = nextItems.filter((i) => !prevUids.has(i.uid))
    const rarity = bestRarity(added)
    emit(LOOT_BY_RARITY[rarity], null, { name: 'loot', rarity })
  }

  const nextByUid = new Map(nextItems.map((i) => [i.uid, i]))
  const prevPickKeys = new Set(
    (prevRun.lootShare?.picks ?? []).map((p) => JSON.stringify([p.uid, p.characterId])),
  )
  for (const pick of nextRun.lootShare?.picks ?? []) {
    if (!prevPickKeys.has(JSON.stringify([pick.uid, pick.characterId]))) {
      const rarity = itemRarity(nextByUid.get(pick.uid))
      emit(LOOT_BY_RARITY[rarity], pick.characterId, { name: 'loot', rarity })
    }
  }
}

function slotCues(prevPlayers: RunPlayer[], nextPlayers: RunPlayer[], emit: EmitCue): void {
  const prevById = new Map(prevPlayers.map((p) => [p.characterId, p]))

  for (const player of nextPlayers) {
    const prevPlayer = prevById.get(player.characterId)
    if (!prevPlayer) continue

    const prevSlots = prevPlayer.slots ?? []
    const prevCombinations = new Set(
      prevSlots
        .filter((s): s is Extract<SlotContent, { kind: 'combination' }> => s?.kind === 'combination')
        .map((s) => s.combinationId),
    )
    const prevEvolutions = new Set(
      prevSlots
        .filter((s): s is Extract<SlotContent, { kind: 'evolution' }> => s?.kind === 'evolution')
        .map((s) => s.evolutionId),
    )

    for (const slot of player.slots ?? []) {
      if (slot?.kind === 'combination' && !prevCombinations.has(slot.combinationId)) {
        emit('fusionDone', player.characterId, { name: 'fusionDone' })
      } else if (slot?.kind === 'evolution' && !prevEvolutions.has(slot.evolutionId)) {
        emit('evolutionDone', player.characterId, { name: 'evolutionDone' })
      }
    }
  }
}

function vaultCues(
  prevRun: RunState['run'],
  nextRun: RunState['run'],
  prevPlayers: RunPlayer[],
  nextPlayers: RunPlayer[],
  emit: EmitCue,
): void {
  if (nextRun.vaultOpen === true && prevRun.vaultOpen !== true) {
    emit('vaultOpen', null, { name: 'vaultOpen', text: LABELS.vaultOpen })
  }

  const prevById = new Map(prevPlayers.map((p) => [p.characterId, p]))
  for (const player of nextPlayers) {
    const prevPlayer = prevById.get(player.characterId)
    if (!prevPlayer) continue
    if (!prevPlayer.vaultRelic && typeof player.vaultRelic === 'string') {
      const name = safeRelicName(player.vaultRelic)
      if (name) {
        emit('relicClaimed', player.characterId, { name: 'relicClaimed', text: name })
      }
    }
  }
}

/**
 * A boss beaten, characters going down or vanishing, and Fortune Dice spent.
 * When nobody is left standing the run ends as a wipe, and the Table display's
 * end-of-run listener plays that instead (the run leaves the active list).
 */
function partyCues(prev: RunState, next: RunState, emit: EmitCue): void {
  if (next.run.lastBossFloor > prev.run.lastBossFloor) {
    const bossId = next.run.roomView?.bossId ?? prev.run.roomView?.bossId
    const bossName = bossId ? safeBossName(bossId) : null
    emit(
      'bossDefeated',
      null,
      bossName
        ? { name: 'bossDefeated', text: bossName, subtitle: LABELS.bossDefeatedSubtitle }
        : { name: 'bossDefeated', subtitle: LABELS.bossDefeatedSubtitle },
    )
  }

  const prevById = new Map(prev.players.map((p) => [p.characterId, p]))
  const anyoneStanding = next.players.some((p) => p.alive)
  for (const player of next.players) {
    const before = prevById.get(player.characterId)
    if (!before) continue
    if (before.alive && !player.alive && anyoneStanding) {
      emit('playerDown', null, {
        name: 'playerDown',
        text: LABELS.playerDown.replace('{name}', player.name),
      })
    }
    if (player.alive && !before.vanished && player.vanished) {
      emit('playerVanished', null, {
        name: 'playerVanished',
        text: LABELS.playerVanished.replace('{name}', player.name),
      })
    }
    if ((player.fortuneDice ?? 0) < (before.fortuneDice ?? 0)) {
      emit('fortuneDie', player.characterId, { name: 'fortuneDie' })
    }
  }
}

/**
 * Compare two player-safe run snapshots and return deduplicated sound cue events.
 * Never reads `state.dm` or mutates its inputs.
 */
export function cuesFromChange(prev: RunState | null, next: RunState): CueEvent[] {
  if (!prev || prev.run.id !== next.run.id) return []

  const events: CueEvent[] = []
  const seen = new Set<string>()
  const emit: EmitCue = (key, characterId, fx, extra) => {
    const dedupKey = JSON.stringify([key, characterId])
    if (seen.has(dedupKey)) return
    seen.add(dedupKey)
    const event: CueEvent = { key, characterId }
    if (fx) event.fx = fx
    if (extra?.flavor !== undefined) event.flavor = extra.flavor
    if (extra?.at !== undefined) event.at = extra.at
    events.push(event)
  }

  roomCues(prev.run.roomView, next.run.roomView, emit)
  lootCues(prev.run, next.run, emit)
  slotCues(prev.players, next.players, emit)
  vaultCues(prev.run, next.run, prev.players, next.players, emit)
  partyCues(prev, next, emit)

  return events
}

/**
 * Return true when a sound cue event should play on the given viewer screen.
 * When `noTv` is true, `player` viewers play all `table` and `tableAndOwn` cues
 * regardless of `characterId` (the `dm` viewer remains silent).
 */
export function cuePlaysOn(
  event: CueEvent,
  viewer: MomentViewer,
  cues: Record<string, CueScreens> = SOUND_CUES,
  noTv = false,
): boolean {
  if (!Object.hasOwn(cues, event.key)) return false
  const screens = cues[event.key]
  if (screens === 'own') return false
  if (viewer.kind === 'dm') return false
  if (viewer.kind === 'table' || noTv) return screens === 'table' || screens === 'tableAndOwn'
  return (
    screens === 'tableAndOwn' &&
    event.characterId !== null &&
    viewer.characterIds.includes(event.characterId)
  )
}

/** Build synth options (flavor, room echo, and Table stereo placement) for a cue event. */
export function cueSynthOptions(
  event: CueEvent,
  viewerKind: 'table' | 'player' | 'dm',
  roomView: RoomView | null | undefined,
): SynthOptions {
  const opts: SynthOptions = { room: roomSizeOf(roomView) }
  if (event.flavor !== undefined) {
    opts.flavor = event.flavor
  }
  if (viewerKind === 'table' && event.at && roomView?.map) {
    const { pan, gainDb } = placementFor(event.at.x, event.at.y, roomView.map.squares)
    opts.pan = pan
    opts.gainDb = gainDb
  }
  return opts
}

/** Validate sound cue routing config against available theme sounds, returning human-readable problems. */
export function checkSoundCues(
  cues: Record<string, string>,
  sounds: Record<string, string | null>,
): string[] {
  const problems: string[] = []
  for (const [key, screens] of Object.entries(cues)) {
    if (!Object.hasOwn(sounds, key)) {
      problems.push(`Sound cue "${key}" is missing from sounds`)
    }
    if (!ALLOWED_SCREENS.has(screens)) {
      problems.push(`Sound cue "${key}" has invalid screens "${screens}"`)
    }
  }
  return problems
}
