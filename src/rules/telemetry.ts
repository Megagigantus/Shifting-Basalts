// DM-only balance telemetry (design bible: App requirements, Balance telemetry).
// Pure functions; they never touch Firestore or store undefined in entries.
import balanceData from '../data/balance.json'
import type { RoomKind } from '../model/run'

export type FightRoomKind = 'combat' | 'elite' | 'boss'

export type TelemetryEntry = {
  key: string
  floor: number
  room: number
  kind: FightRoomKind
  avgBoonLevel: number
  rounds: number | null
  hpIn: number | null
  hpOut: number | null
}

export type RoomRef = {
  floor: number
  room: number
  kind: RoomKind
  round: number | null
}

export type TelemetrySummary = {
  bossRounds: { average: number | null; count: number; min: number; max: number }
  hpLost: { average: number | null; count: number; min: number; max: number; floors: number[] }
}

const TARGETS = balanceData.telemetryTargets

const round1 = (n: number): number => {
  const rounded = Math.round(n * 10) / 10
  return rounded === 0 ? 0 : rounded
}

const isFightRoom = (kind: RoomKind): kind is FightRoomKind =>
  kind === 'combat' || kind === 'elite' || kind === 'boss'

const isValidRounds = (rounds: unknown): rounds is number =>
  typeof rounds === 'number' && Number.isInteger(rounds) && rounds >= 1

/** Stable key for a room on a floor ("floor-room"). */
export function roomKey(floor: number, room: number): string {
  return `${floor}-${room}`
}

/**
 * Update telemetry when the current room changes: finish `prev` if we left it
 * and its `hpOut` is still null, and open an entry for `next` if it is a fight
 * room not yet recorded. Returns the same array reference if nothing changed.
 */
export function recordRoomChange(
  entries: TelemetryEntry[],
  prev: RoomRef | null,
  next: RoomRef | null,
  ctx: { avgBoonLevel: number; partyHp: number | null },
): TelemetryEntry[] {
  const prevKey = prev ? roomKey(prev.floor, prev.room) : null
  const nextKey = next ? roomKey(next.floor, next.room) : null
  const leavingPrev = prev !== null && prevKey !== null && (nextKey === null || nextKey !== prevKey)

  let changed = false
  let result = entries

  if (leavingPrev) {
    const idx = entries.findIndex((e) => e.key === prevKey)
    if (idx >= 0 && entries[idx].hpOut === null) {
      const entry = entries[idx]
      const nextHpOut = ctx.partyHp
      const nextRounds =
        entry.kind === 'boss' && entry.rounds === null && isValidRounds(prev.round)
          ? prev.round
          : entry.rounds
      if (nextHpOut !== entry.hpOut || nextRounds !== entry.rounds) {
        result = entries.map((e, i) =>
          i === idx ? { ...e, hpOut: nextHpOut, rounds: nextRounds } : e,
        )
        changed = true
      }
    }
  }

  if (next && nextKey !== null && isFightRoom(next.kind) && !result.some((e) => e.key === nextKey)) {
    const created: TelemetryEntry = {
      key: nextKey,
      floor: next.floor,
      room: next.room,
      kind: next.kind,
      avgBoonLevel: round1(ctx.avgBoonLevel),
      rounds: null,
      hpIn: ctx.partyHp,
      hpOut: null,
    }
    result = [...result, created]
    changed = true
  }

  return changed ? result : entries
}

/** DM correction for a recorded room's round count (whole number >= 1, or null to clear). */
export function setRounds(
  entries: TelemetryEntry[],
  key: string,
  rounds: number | null,
): TelemetryEntry[] {
  if (rounds !== null && !isValidRounds(rounds)) {
    throw new Error('Rounds must be a whole number of at least 1, or null.')
  }
  return entries.map((e) => (e.key === key ? { ...e, rounds } : e))
}

/** Party HP % lost in a room (hpIn - hpOut rounded to 1 decimal), or null if either is unknown. */
export function hpLost(entry: TelemetryEntry): number | null {
  if (entry.hpIn === null || entry.hpOut === null) return null
  return round1(entry.hpIn - entry.hpOut)
}

/** Run-level telemetry summary compared against the balance targets. */
export function telemetrySummary(entries: TelemetryEntry[]): TelemetrySummary {
  const { bossRounds: bossTarget, hpLostPerRoom: hpTarget } = TARGETS

  const bossRoundValues = entries
    .filter((e): e is TelemetryEntry & { rounds: number } => e.kind === 'boss' && e.rounds !== null)
    .map((e) => e.rounds)

  const hpLostValues = entries
    .filter((e) => hpTarget.floors.includes(e.floor))
    .map(hpLost)
    .filter((v): v is number => v !== null)

  const average = (values: number[]): number | null =>
    values.length > 0 ? round1(values.reduce((sum, v) => sum + v, 0) / values.length) : null

  return {
    bossRounds: {
      average: average(bossRoundValues),
      count: bossRoundValues.length,
      min: bossTarget.min,
      max: bossTarget.max,
    },
    hpLost: {
      average: average(hpLostValues),
      count: hpLostValues.length,
      min: hpTarget.min,
      max: hpTarget.max,
      floors: [...hpTarget.floors],
    },
  }
}

/** Whether a single room entry sits within the balance targets (null when not applicable or unknown). */
export function onTarget(entry: TelemetryEntry): { rounds: boolean | null; hpLost: boolean | null } {
  const { bossRounds: bossTarget, hpLostPerRoom: hpTarget } = TARGETS

  const rounds =
    entry.kind === 'boss' && entry.rounds !== null
      ? entry.rounds >= bossTarget.min && entry.rounds <= bossTarget.max
      : null

  const lost = hpLost(entry)
  const hpOnTarget =
    hpTarget.floors.includes(entry.floor) && lost !== null
      ? lost >= hpTarget.min && lost <= hpTarget.max
      : null

  return { rounds, hpLost: hpOnTarget }
}
