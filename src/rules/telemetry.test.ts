import { describe, expect, it } from 'vitest'
import balanceData from '../data/balance.json'
import {
  hpLost,
  onTarget,
  recordRoomChange,
  roomKey,
  setRounds,
  telemetrySummary,
  type RoomRef,
  type TelemetryEntry,
} from './telemetry'

const room = (
  floor: number,
  roomNum: number,
  kind: RoomRef['kind'] = 'combat',
  round: number | null = null,
): RoomRef => ({
  floor,
  room: roomNum,
  kind,
  round,
})

const makeEntry = (overrides: Partial<TelemetryEntry> = {}): TelemetryEntry => ({
  key: roomKey(overrides.floor ?? 1, overrides.room ?? 1),
  floor: 1,
  room: 1,
  kind: 'combat',
  avgBoonLevel: 2,
  rounds: null,
  hpIn: 100,
  hpOut: 90,
  ...overrides,
})

describe('roomKey', () => {
  it('formats floor and room with a hyphen', () => {
    expect(roomKey(3, 5)).toBe('3-5')
  })
})

describe('recordRoomChange', () => {
  it('starts an entry with hpIn when entering a combat room', () => {
    const initial: TelemetryEntry[] = []
    const next = recordRoomChange(initial, null, room(1, 1, 'combat'), {
      avgBoonLevel: 0,
      partyHp: 100,
    })

    expect(next).not.toBe(initial)
    expect(next).toEqual([
      {
        key: '1-1',
        floor: 1,
        room: 1,
        kind: 'combat',
        avgBoonLevel: 0,
        rounds: null,
        hpIn: 100,
        hpOut: null,
      },
    ])
  })

  it('finishes prev with hpOut and starts the next fight room without mutating input', () => {
    const start = recordRoomChange([], null, room(1, 1, 'combat'), {
      avgBoonLevel: 1,
      partyHp: 100,
    })
    const snapshot = structuredClone(start)

    const updated = recordRoomChange(start, room(1, 1, 'combat'), room(1, 2, 'elite'), {
      avgBoonLevel: 2.5,
      partyHp: 84,
    })

    expect(start).toEqual(snapshot)
    expect(updated).toEqual([
      {
        key: '1-1',
        floor: 1,
        room: 1,
        kind: 'combat',
        avgBoonLevel: 1,
        rounds: null,
        hpIn: 100,
        hpOut: 84,
      },
      {
        key: '1-2',
        floor: 1,
        room: 2,
        kind: 'elite',
        avgBoonLevel: 2.5,
        rounds: null,
        hpIn: 84,
        hpOut: null,
      },
    ])
  })

  it('does not create an entry for a Reprieve', () => {
    const start = recordRoomChange([], null, room(1, 1, 'combat'), {
      avgBoonLevel: 1,
      partyHp: 90,
    })

    const atReprieve = recordRoomChange(start, room(1, 1, 'combat'), room(1, 2, 'reprieve'), {
      avgBoonLevel: 2,
      partyHp: 75,
    })
    expect(atReprieve).toHaveLength(1)
    expect(atReprieve[0].hpOut).toBe(75)

    const afterReprieve = recordRoomChange(
      atReprieve,
      room(1, 2, 'reprieve'),
      room(1, 3, 'combat'),
      { avgBoonLevel: 2.5, partyHp: 95 },
    )
    expect(afterReprieve).toHaveLength(2)
    expect(afterReprieve.map((e) => e.key)).toEqual(['1-1', '1-3'])
  })

  it('records prev.round when finishing a boss room and leaves to null (post-boss)', () => {
    const atBoss = recordRoomChange([], null, room(1, 5, 'boss', 1), {
      avgBoonLevel: 4,
      partyHp: 82,
    })

    const postBoss = recordRoomChange(atBoss, room(1, 5, 'boss', 4), null, {
      avgBoonLevel: 4,
      partyHp: 58,
    })

    expect(postBoss).toEqual([
      {
        key: '1-5',
        floor: 1,
        room: 5,
        kind: 'boss',
        avgBoonLevel: 4,
        rounds: 4,
        hpIn: 82,
        hpOut: 58,
      },
    ])
  })

  it('leaves rounds null if prev.round is not a whole number of at least 1, and preserves preset rounds', () => {
    const atBoss = recordRoomChange([], null, room(1, 5, 'boss', null), {
      avgBoonLevel: 4,
      partyHp: 80,
    })

    expect(
      recordRoomChange(atBoss, room(1, 5, 'boss', 0), null, { avgBoonLevel: 4, partyHp: 60 })[0]
        .rounds,
    ).toBeNull()
    expect(
      recordRoomChange(atBoss, room(1, 5, 'boss', 2.5), null, { avgBoonLevel: 4, partyHp: 60 })[0]
        .rounds,
    ).toBeNull()

    const preset = setRounds(atBoss, '1-5', 3)
    const finished = recordRoomChange(preset, room(1, 5, 'boss', 5), null, {
      avgBoonLevel: 4,
      partyHp: 60,
    })
    expect(finished[0].rounds).toBe(3)
    expect(finished[0].hpOut).toBe(60)
  })

  it('does not duplicate when re-entering an existing key', () => {
    const start = recordRoomChange([], null, room(1, 1, 'combat'), {
      avgBoonLevel: 1,
      partyHp: 100,
    })
    const moved = recordRoomChange(start, room(1, 1, 'combat'), room(1, 2, 'combat'), {
      avgBoonLevel: 2,
      partyHp: 90,
    })

    const reentered = recordRoomChange(moved, room(1, 2, 'combat'), room(1, 1, 'combat'), {
      avgBoonLevel: 3,
      partyHp: 70,
    })

    expect(reentered).toHaveLength(2)
    expect(reentered[0].hpIn).toBe(100)
    expect(reentered[0].hpOut).toBe(90)
    expect(reentered[1].hpOut).toBe(70)
  })

  it('does not overwrite a finished entry hpOut', () => {
    const finished = [makeEntry({ key: '1-1', floor: 1, room: 1, hpIn: 100, hpOut: 85 })]
    const next = recordRoomChange(finished, room(1, 1, 'combat'), room(1, 2, 'combat'), {
      avgBoonLevel: 2,
      partyHp: 50,
    })

    expect(next[0].hpOut).toBe(85)
    expect(next[1].hpIn).toBe(50)
  })

  it('returns the exact same array reference when nothing changed', () => {
    const empty: TelemetryEntry[] = []
    expect(recordRoomChange(empty, null, null, { avgBoonLevel: 1, partyHp: 100 })).toBe(empty)
    expect(
      recordRoomChange(empty, room(1, 1, 'reprieve'), room(1, 2, 'reprieve'), {
        avgBoonLevel: 1,
        partyHp: 100,
      }),
    ).toBe(empty)

    const existing = [
      makeEntry({ key: '1-1', floor: 1, room: 1, hpIn: 100, hpOut: 90 }),
      makeEntry({ key: '1-2', floor: 1, room: 2, hpIn: 90, hpOut: null }),
    ]
    expect(
      recordRoomChange(existing, room(1, 2, 'combat'), room(1, 2, 'combat'), {
        avgBoonLevel: 2,
        partyHp: 80,
      }),
    ).toBe(existing)
    expect(
      recordRoomChange(existing, room(1, 1, 'combat'), null, {
        avgBoonLevel: 2,
        partyHp: 40,
      }),
    ).toBe(existing)
    expect(
      recordRoomChange(existing, room(1, 2, 'combat'), null, {
        avgBoonLevel: 2,
        partyHp: null,
      }),
    ).toBe(existing)
  })

  it('rounds avgBoonLevel to 1 decimal', () => {
    const entries = recordRoomChange([], null, room(2, 1, 'combat'), {
      avgBoonLevel: 5.6666,
      partyHp: 90,
    })
    expect(entries[0].avgBoonLevel).toBe(5.7)
  })

  it('stores null partyHp as null and never undefined', () => {
    const entered = recordRoomChange([], null, room(1, 1, 'combat'), {
      avgBoonLevel: 1,
      partyHp: null,
    })
    expect(entered[0].hpIn).toBeNull()
    expect(entered[0].hpOut).toBeNull()
    expect(entered[0].rounds).toBeNull()
    for (const val of Object.values(entered[0])) {
      expect(val).not.toBeUndefined()
    }
  })
})

describe('setRounds', () => {
  it('updates rounds for a matching key with a new array and allows null to clear', () => {
    const entries = [
      makeEntry({ key: '1-5', floor: 1, room: 5, kind: 'boss', rounds: 3 }),
      makeEntry({ key: '1-1', floor: 1, room: 1, kind: 'combat', rounds: null }),
    ]

    const updated = setRounds(entries, '1-5', 5)
    expect(updated).not.toBe(entries)
    expect(updated[0].rounds).toBe(5)
    expect(entries[0].rounds).toBe(3)

    const cleared = setRounds(updated, '1-5', null)
    expect(cleared[0].rounds).toBeNull()
  })

  it('throws for non-integer, zero, negative, or non-finite values', () => {
    const entries = [makeEntry({ key: '1-5', floor: 1, room: 5, kind: 'boss', rounds: 3 })]

    expect(() => setRounds(entries, '1-5', 0)).toThrow()
    expect(() => setRounds(entries, '1-5', -2)).toThrow()
    expect(() => setRounds(entries, '1-5', 2.5)).toThrow()
    expect(() => setRounds(entries, '1-5', Number.NaN)).toThrow()
    expect(() => setRounds(entries, '1-5', Number.POSITIVE_INFINITY)).toThrow()
  })
})

describe('hpLost', () => {
  it('computes hpIn - hpOut rounded to 1 decimal and returns null if either is null', () => {
    expect(hpLost(makeEntry({ hpIn: 85.7, hpOut: 71.3 }))).toBe(14.4)
    expect(hpLost(makeEntry({ hpIn: 80, hpOut: 80 }))).toBe(0)
    expect(hpLost(makeEntry({ hpIn: null, hpOut: 80 }))).toBeNull()
    expect(hpLost(makeEntry({ hpIn: 80, hpOut: null }))).toBeNull()
  })
})

describe('telemetrySummary', () => {
  it('computes bossRounds and hpLost averages and counts, ignoring floors 1-2 for hpLost', () => {
    const entries: TelemetryEntry[] = [
      makeEntry({ key: '1-1', floor: 1, room: 1, kind: 'combat', hpIn: 100, hpOut: 50 }),
      makeEntry({ key: '2-1', floor: 2, room: 1, kind: 'elite', hpIn: 90, hpOut: 40 }),
      makeEntry({ key: '1-5', floor: 1, room: 5, kind: 'boss', rounds: 3, hpIn: 80, hpOut: 60 }),
      makeEntry({ key: '2-5', floor: 2, room: 5, kind: 'boss', rounds: 4, hpIn: 80, hpOut: 50 }),
      makeEntry({ key: '3-1', floor: 3, room: 1, kind: 'combat', hpIn: 90, hpOut: 82 }),
      makeEntry({ key: '3-5', floor: 3, room: 5, kind: 'boss', rounds: 4, hpIn: 82, hpOut: 70 }),
      makeEntry({ key: '4-1', floor: 4, room: 1, kind: 'elite', hpIn: 70, hpOut: 55.3 }),
      makeEntry({ key: '4-2', floor: 4, room: 2, kind: 'combat', hpIn: 55.3, hpOut: null }),
      makeEntry({ key: '4-5', floor: 4, room: 5, kind: 'boss', rounds: null, hpIn: null, hpOut: null }),
    ]

    const summary = telemetrySummary(entries)

    expect(summary).toEqual({
      bossRounds: {
        average: 3.7,
        count: 3,
        min: balanceData.telemetryTargets.bossRounds.min,
        max: balanceData.telemetryTargets.bossRounds.max,
      },
      hpLost: {
        average: 11.6,
        count: 3,
        min: balanceData.telemetryTargets.hpLostPerRoom.min,
        max: balanceData.telemetryTargets.hpLostPerRoom.max,
        floors: balanceData.telemetryTargets.hpLostPerRoom.floors,
      },
    })
  })

  it('returns null averages and zero counts when no qualifying entries exist', () => {
    expect(telemetrySummary([])).toEqual({
      bossRounds: {
        average: null,
        count: 0,
        min: balanceData.telemetryTargets.bossRounds.min,
        max: balanceData.telemetryTargets.bossRounds.max,
      },
      hpLost: {
        average: null,
        count: 0,
        min: balanceData.telemetryTargets.hpLostPerRoom.min,
        max: balanceData.telemetryTargets.hpLostPerRoom.max,
        floors: balanceData.telemetryTargets.hpLostPerRoom.floors,
      },
    })
  })
})

describe('onTarget', () => {
  it('checks in-range, out-of-range, and not-applicable entries against balance targets', () => {
    expect(
      onTarget(makeEntry({ floor: 3, room: 5, kind: 'boss', rounds: 3, hpIn: 80, hpOut: 75 })),
    ).toEqual({ rounds: true, hpLost: true })

    expect(
      onTarget(makeEntry({ floor: 4, room: 5, kind: 'boss', rounds: 4, hpIn: 90, hpOut: 75 })),
    ).toEqual({ rounds: true, hpLost: true })

    expect(
      onTarget(makeEntry({ floor: 3, room: 5, kind: 'boss', rounds: 2, hpIn: 80, hpOut: 76 })),
    ).toEqual({ rounds: false, hpLost: false })

    expect(
      onTarget(makeEntry({ floor: 4, room: 5, kind: 'boss', rounds: 5, hpIn: 80, hpOut: 64 })),
    ).toEqual({ rounds: false, hpLost: false })

    expect(
      onTarget(makeEntry({ floor: 1, room: 1, kind: 'combat', rounds: null, hpIn: 100, hpOut: 90 })),
    ).toEqual({ rounds: null, hpLost: null })

    expect(
      onTarget(makeEntry({ floor: 3, room: 5, kind: 'boss', rounds: null, hpIn: 80, hpOut: null })),
    ).toEqual({ rounds: null, hpLost: null })
  })
})

describe('a Reprieve declined into a fight', () => {
  it('starts an entry when the same room turns from a Reprieve into a combat room', () => {
    const reprieve = { floor: 1, room: 2, kind: 'reprieve' as const, round: null }
    const fight = { floor: 1, room: 2, kind: 'combat' as const, round: 1 }
    const after = recordRoomChange([], reprieve, fight, { avgBoonLevel: 2, partyHp: 75 })
    expect(after).toHaveLength(1)
    expect(after[0]).toMatchObject({ key: '1-2', kind: 'combat', hpIn: 75, hpOut: null })
  })
})
