// Automatically records DM-only balance telemetry as the party moves between rooms.
import { useEffect, useMemo, useRef } from 'react'
import type { Character } from '../model/character'
import type { RunState } from '../model/run'
import { averageBoonLevel } from '../rules/boonLevel'
import { maxHpParts, partyHpPercent } from '../rules/playerHp'
import { roomRound } from '../rules/roomFlow'
import { recordRoomChange, roomKey, type RoomRef, type TelemetryEntry } from '../rules/telemetry'
import { saveTelemetry, useTelemetry } from '../runStore'

/**
 * Watch the DM's current room and record balance telemetry (boon level, party HP %,
 * boss rounds) to Firestore whenever the party enters or leaves a room.
 */
export function useTelemetryRecorder(
  state: RunState,
  characters: Character[],
  hp: Record<string, number>,
): TelemetryEntry[] | null {
  const entries = useTelemetry(state.run.id)
  const prevRef = useRef<RoomRef | null>(null)
  const runIdRef = useRef<string | null>(null)
  const lastTransitionRef = useRef<string | null>(null)

  const runId = state.run.id
  const dmRoom = state.run.status === 'active' ? (state.dm?.room ?? null) : null
  const isFight =
    dmRoom !== null && (dmRoom.kind === 'combat' || dmRoom.kind === 'elite' || dmRoom.kind === 'boss')
  const floor = dmRoom?.floor ?? null
  const roomNumber = dmRoom?.room ?? null
  const kind = dmRoom?.kind ?? null
  const round = dmRoom && isFight ? roomRound(dmRoom, state.run.pressures) : null
  // Rebuilt only when the room or its round actually changes, so the effect below runs only then.
  const current: RoomRef | null = useMemo(
    () => (floor !== null && roomNumber !== null && kind !== null ? { floor, room: roomNumber, kind, round } : null),
    [floor, roomNumber, kind, round],
  )

  useEffect(() => {
    if (runIdRef.current !== runId) {
      runIdRef.current = runId
      prevRef.current = null
      lastTransitionRef.current = null
    }
    if (entries === null) return

    const prev = prevRef.current
    // The room type counts too: declining a Reprieve turns the same room into a fight.
    const prevKey = prev ? `${roomKey(prev.floor, prev.room)}:${prev.kind}` : null
    const nextKey = current ? `${roomKey(current.floor, current.room)}:${current.kind}` : null

    if (prevKey === nextKey) {
      if (prev && current) {
        prevRef.current = { ...prev, round: current.round }
      }
      return
    }

    const transitionKey = `${prevKey ?? 'none'}->${nextKey ?? 'none'}`
    if (lastTransitionRef.current === transitionKey) {
      prevRef.current = current
      return
    }
    lastTransitionRef.current = transitionKey
    prevRef.current = current

    const partyHp = partyHpPercent(
      state.players.map((p) => {
        const character = characters.find((c) => c.id === p.characterId)
        return {
          current: p.alive ? hp[p.characterId] : 0,
          max: character ? maxHpParts(character, p).total : null,
        }
      }),
    )
    const avgBoonLevel = averageBoonLevel(state.players)
    const next = recordRoomChange(entries, prev, current, { avgBoonLevel, partyHp })
    if (next !== entries) {
      try {
        saveTelemetry(runId, next).catch((err) => {
          console.warn('Could not save balance telemetry:', err)
        })
      } catch (err) {
        console.warn('Could not save balance telemetry:', err)
      }
    }
  }, [runId, entries, current, state.players, characters, hp])

  return entries
}
