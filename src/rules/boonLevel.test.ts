import { describe, expect, it } from 'vitest'
import type { RunPlayer } from '../model/run'
import type { Slot } from './boons'
import { averageBoonLevel, bossBoonFactor, playerBoonLevel, roomBoonFactor } from './boonLevel'

const at10: Slot[] = [
  { kind: 'boon', boonId: 'hardy', level: 3 },
  { kind: 'boon', boonId: 'honed', level: 3 },
  { kind: 'boon', boonId: 'fleet-foot', level: 3 },
  { kind: 'boon', boonId: 'night-eyes', level: 1 },
]

const at20: Slot[] = [
  { kind: 'evolution', evolutionId: 'chain-of-echoes' },
  { kind: 'evolution', evolutionId: 'nothing-personal' },
  { kind: 'combination', combinationId: 'super-normal' },
  { kind: 'boon', boonId: 'hardy', level: 3 },
  { kind: 'boon', boonId: 'honed', level: 1 },
]

describe('playerBoonLevel', () => {
  it('sums boon levels and evolutions (3 + 2 = 5)', () => {
    const slots: Slot[] = [
      { kind: 'boon', boonId: 'hardy', level: 3 },
      { kind: 'boon', boonId: 'honed', level: 3 },
      { kind: 'boon', boonId: 'fleet-foot', level: 2 },
      { kind: 'evolution', evolutionId: 'chain-of-echoes' },
    ]
    expect(playerBoonLevel({ slots })).toBe(13)
  })

  it('counts combinations as 6 and ignores empty slots', () => {
    const slots: Slot[] = [
      { kind: 'boon', boonId: 'hardy', level: 3 },
      { kind: 'combination', combinationId: 'super-normal' },
      null,
    ]
    expect(playerBoonLevel({ slots })).toBe(9)
  })

  it('still counts suppressed boons', () => {
    const slots: Slot[] = [{ kind: 'boon', boonId: 'hardy', level: 2, suppressed: true }]
    expect(playerBoonLevel({ slots })).toBe(2)
  })

  it('ignores hidden boons and handles missing slots', () => {
    const withHidden: Pick<RunPlayer, 'slots' | 'hiddenBoonId'> = { hiddenBoonId: 'keeper-of-ways' }
    expect(playerBoonLevel(withHidden)).toBe(0)
    expect(playerBoonLevel({})).toBe(0)
  })
})

describe('averageBoonLevel', () => {
  it('averages living players and excludes expelled players', () => {
    expect(
      averageBoonLevel([
        { alive: true, slots: at10 },
        { alive: true, slots: at20 },
      ]),
    ).toBe(15)

    // Spec case: "Expelled player"
    expect(
      averageBoonLevel([
        { alive: true, slots: at10 },
        { alive: false, slots: at20 },
      ]),
    ).toBe(10)
  })

  it('still counts living vanished players', () => {
    const vanished: Pick<RunPlayer, 'alive' | 'slots' | 'vanished'> = {
      alive: true,
      vanished: 'nextRoom',
      slots: at20,
    }
    expect(averageBoonLevel([{ alive: true, slots: at10 }, vanished])).toBe(15)
  })

  it('returns 0 when no players are living', () => {
    expect(averageBoonLevel([])).toBe(0)
    expect(
      averageBoonLevel([
        { alive: false, slots: at10 },
        { alive: false, slots: at20 },
      ]),
    ).toBe(0)
  })
})

describe('boon factors', () => {
  it('computes room and boss scaling multipliers', () => {
    expect(roomBoonFactor(12)).toBeCloseTo(1.18)
    expect(bossBoonFactor(12)).toBeCloseTo(1.6)
  })
})
