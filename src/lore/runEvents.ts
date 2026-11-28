// Pure derivation of lore events and pause points from a run state transition.
// Browser-safe: no Firebase, React, or Node imports.
import type { RunPlayer, RunState } from '../model/run'
import { hiddenBoon } from '../rules/boons'
import { creatureOf } from '../rules/encounters'
import { SHRINE_TERRAIN } from '../rules/loot'
import type { LoreEvent } from './triggers'

function eventKey(event: LoreEvent): string {
  return event.arg === undefined ? event.type : `${event.type}\0${event.arg}`
}

function anyPlayerDied(previous: RunState | null, next: RunState): boolean {
  if (!previous) return false
  const prevById = new Map(previous.players.map((p) => [p.characterId, p]))
  return next.players.some((p) => {
    const prev = prevById.get(p.characterId)
    return prev?.alive === true && !p.alive
  })
}

function addPlayerEvents(
  prevById: Map<string, RunPlayer>,
  next: RunState,
  emit: (event: LoreEvent) => void,
) {
  for (const player of next.players) {
    const prev = prevById.get(player.characterId)
    if (!prev) continue

    const prevBoons = new Map<string, number>()
    const prevEvolutions = new Set<string>()
    const prevCombinations = new Set<string>()
    for (const slot of prev.slots ?? []) {
      if (!slot) continue
      if (slot.kind === 'boon') {
        const current = prevBoons.get(slot.boonId)
        if (current === undefined || slot.level < current) {
          prevBoons.set(slot.boonId, slot.level)
        }
      } else if (slot.kind === 'evolution') {
        prevEvolutions.add(slot.evolutionId)
      } else if (slot.kind === 'combination') {
        prevCombinations.add(slot.combinationId)
      }
    }

    for (const slot of player.slots ?? []) {
      if (!slot) continue
      if (slot.kind === 'boon') {
        const prevLevel = prevBoons.get(slot.boonId)
        if (prevLevel === undefined) {
          emit({ type: 'boon_first_draft', arg: slot.boonId })
        } else if (slot.level > prevLevel) {
          emit({ type: 'boon_first_level' })
        }
      } else if (slot.kind === 'combination') {
        if (!prevCombinations.has(slot.combinationId)) {
          emit({ type: 'boon_first_combination' })
        }
      } else if (slot.kind === 'evolution') {
        if (!prevEvolutions.has(slot.evolutionId)) {
          emit({ type: 'boon_first_evolution' })
        }
      }
    }

    const nextHidden = player.hiddenBoonId ?? null
    const prevHidden = prev.hiddenBoonId ?? null
    if (nextHidden && nextHidden !== prevHidden) {
      emit({ type: 'hidden_boon_first', arg: nextHidden })
      try {
        if (hiddenBoon(nextHidden).kind === 'gift') {
          emit({ type: 'hidden_gift_first' })
        }
      } catch {
        // Unknown hidden boon id: skip the gift check.
      }
    }

    const prevQb = prev.quantumBasaltsEarned + prev.quantumBasaltsPassed
    const nextQb = player.quantumBasaltsEarned + player.quantumBasaltsPassed
    if (nextQb > prevQb) {
      emit({ type: 'first_qb' })
    }

    if (prev.alive && !player.alive) {
      emit({ type: 'first_death' })
    }
  }
}

function addRoomEvents(
  previous: RunState | null,
  next: RunState,
  emit: (event: LoreEvent) => void,
) {
  const prevRoom = previous?.dm?.room
  const nextRoom = next.dm?.room
  const sameDmRoom =
    prevRoom != null &&
    nextRoom != null &&
    prevRoom.floor === nextRoom.floor &&
    prevRoom.room === nextRoom.room

  if (previous) {
    const prevBeaten = previous.dm?.bossesBeaten
    for (const [floor, bossId] of Object.entries(next.dm?.bossesBeaten ?? {})) {
      const prevBossId = prevBeaten && Object.hasOwn(prevBeaten, floor) ? prevBeaten[floor] : undefined
      if (typeof bossId === 'string' && bossId.length > 0 && bossId !== prevBossId) {
        emit({ type: 'boss_defeated', arg: bossId, immediate: true })
      }
    }
  }

  const encounter = nextRoom?.encounter
  if (encounter && !sameDmRoom) {
    if (encounter.family) emit({ type: 'family_first_meet', arg: encounter.family, immediate: true })
    if (encounter.splashFamily) emit({ type: 'family_first_meet', arg: encounter.splashFamily, immediate: true })
    for (const group of encounter.groups) {
      const family = creatureOf(group.creatureId)?.family
      if (family) emit({ type: 'family_first_meet', arg: family, immediate: true })
    }
  }

  const prevView = previous?.run.roomView ?? null
  const nextView = next.run.roomView ?? null
  if (!nextView) return

  const sameView =
    prevView !== null && prevView.floor === nextView.floor && prevView.room === nextView.room

  if (sameView) {
    if (prevView.oddity == null && typeof nextView.oddity === 'number') {
      emit({ type: 'oddity', arg: String(nextView.oddity + 1) })
    }
    if (prevView.condition == null && typeof nextView.condition === 'number') {
      emit({ type: 'thils_touch' })
    }
    if (nextView.tricks.length > prevView.tricks.length) {
      emit({ type: 'thils_touch' })
    }
  }

  if (nextView.terrain.includes(SHRINE_TERRAIN)) {
    const prevHadShrine = sameView && prevView.terrain.includes(SHRINE_TERRAIN)
    if (!prevHadShrine) {
      emit({ type: 'shrine_first' })
      emit({ type: 'thils_touch' })
    }
  }
}

function derivePauseRoomKey(previous: RunState | null, next: RunState): string | null {
  if (!previous) return null
  if (next.run.log.length > previous.run.log.length) {
    const last = next.run.log[next.run.log.length - 1]
    return `${last.floor}-${last.room}`
  }

  const prevById = new Map(previous.players.map((p) => [p.characterId, p]))
  const draftResolved = next.players.some((p) => {
    const prev = prevById.get(p.characterId)
    return prev != null && prev.draft != null && (p.draft ?? null) === null
  })
  if (!draftResolved) return null

  const last = next.run.log[next.run.log.length - 1]
  return last ? `${last.floor}-${last.room}` : 'start'
}

/**
 * Compare a run's state before and after a save and return the lore events
 * that happened plus the pause room key (if this save is a lore pause).
 */
export function deriveLoreEvents(
  previous: RunState | null,
  next: RunState,
): { events: LoreEvent[]; pauseRoomKey: string | null } {
  if (next.run.status !== 'active') {
    return {
      events: anyPlayerDied(previous, next) ? [{ type: 'first_death' }] : [],
      pauseRoomKey: null,
    }
  }

  const events: LoreEvent[] = []
  const seen = new Set<string>()
  const emit = (event: LoreEvent) => {
    const key = eventKey(event)
    if (seen.has(key)) return
    seen.add(key)
    events.push(event)
  }

  if (previous === null) {
    emit({ type: 'first_entry' })
    emit({ type: 'pressures_chosen', values: { count: next.run.pressures.length } })
    emit({ type: 'floor_first_arrival', arg: String(next.run.floor) })
  } else {
    if (next.run.floor > previous.run.floor) {
      emit({ type: 'floor_first_arrival', arg: String(next.run.floor) })
    }
    const prevById = new Map(previous.players.map((p) => [p.characterId, p]))
    addPlayerEvents(prevById, next, emit)
  }

  const prevLootCount = previous?.run.loot?.items.length ?? 0
  const nextLootCount = next.run.loot?.items.length ?? 0
  if (nextLootCount > prevLootCount) {
    emit({ type: 'loot_reveal', values: { floor: next.run.floor } })
  }

  addRoomEvents(previous, next, emit)

  if (next.run.vaultOpen === true && previous?.run.vaultOpen !== true) {
    emit({ type: 'thils_touch' })
  }

  return {
    events,
    pauseRoomKey: derivePauseRoomKey(previous, next),
  }
}
