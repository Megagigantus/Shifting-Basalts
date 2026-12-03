// The optional balance rules with their flags on (balance.json mocked).
import { describe, expect, it, vi } from 'vitest'

vi.mock('../data/balance.json', async (importOriginal) => {
  const real = (await importOriginal()) as { default: Record<string, unknown> }
  return { default: { ...real.default, trickDamageStepByFloor: true, veteranHeavyCrown: true } }
})

const { trickNumbers } = await import('./rooms')
const { bossPressures, buildBoss, veteranCrownApplies } = await import('./bosses')

describe('trick damage by floor (flag on)', () => {
  it('steps the die up each floor: d6, d8, d10, d12; save DCs unchanged', () => {
    // Party level 9: PB 4.
    expect(trickNumbers(1, 9)).toEqual({ dc: 15, damage: '4d6' })
    expect(trickNumbers(2, 9)).toEqual({ dc: 16, damage: '4d8' })
    expect(trickNumbers(3, 9)).toEqual({ dc: 17, damage: '4d10' })
    expect(trickNumbers(4, 9)).toEqual({ dc: 18, damage: '4d12' })
  })
})

describe('Veteran Heavy Crown (flag on)', () => {
  it('applies only on floor 5, only to a veteran party, and never stacks with a picked Heavy Crown', () => {
    expect(veteranCrownApplies(5, true, [])).toBe(true)
    expect(veteranCrownApplies(4, true, [])).toBe(false)
    expect(veteranCrownApplies(5, false, [])).toBe(false)
    expect(veteranCrownApplies(5, undefined, [])).toBe(false)
    expect(veteranCrownApplies(5, true, ['heavy-crown'])).toBe(false)
    expect(veteranCrownApplies(5, true, ['heavy-crown-2'])).toBe(false)
    expect(veteranCrownApplies(5, true, ['restless-stone'])).toBe(true)
  })

  it("gives the floor 5 boss Heavy Crown's extra Legendary Action", () => {
    const plain = buildBoss('ophaniel', 10, 4, bossPressures([], { veteranCrown: false }))
    const crowned = buildBoss('ophaniel', 10, 4, bossPressures([], { veteranCrown: true }))
    expect(crowned.legendaryActions).toBe(plain.legendaryActions + 1)
    expect(crowned.legendaryResistances).toBe(plain.legendaryResistances)
  })
})

describe('Veteran Heavy Crown in a run (flag on)', async () => {
  const { emptyDungeonLayer, emptyProfile } = await import('../model/character')
  const { newRunState } = await import('./runFlow')
  const { enterRoom, legendaryLimits } = await import('./roomFlow')
  const { floorInfo } = await import('./run')
  const char = (id: string, fullClears: number) => ({ ...emptyProfile(), ...emptyDungeonLayer(), id, name: id, level: 10, fullClears })
  const atFloor5Boss = (fullClears: number[], pressures: string[] = []) => {
    const state = newRunState('r', 'X', fullClears.map((n, i) => char(`c${i}`, n)), pressures)
    const run = { ...state.run, floor: 5, room: floorInfo(5).rooms + 1 }
    return enterRoom({ ...state, run }, () => 0.3)
  }

  it('marks the run veteran at start when half or more of the characters have a full clear', () => {
    expect(atFloor5Boss([1, 0]).run.veteranParty).toBe(true)
    expect(atFloor5Boss([1, 0, 0]).run.veteranParty).toBe(false)
  })

  it("crowns a veteran party's floor 5 boss, and the Legendary Action limit includes it", () => {
    const veteran = atFloor5Boss([1, 1, 0, 0])
    const fresh = atFloor5Boss([1, 0, 0, 0])
    expect(veteran.dm!.room!.boss!.veteranCrown).toBe(true)
    expect(fresh.dm!.room!.boss!.veteranCrown).toBeUndefined()
    expect(legendaryLimits(veteran).actions).toBe(legendaryLimits(fresh).actions + 1)
    // The reward bonus still reads only the Pressures the party picked.
    expect(veteran.run.pressures).toEqual([])
    expect(veteran.run.pressureBonusPercent).toBe(0)
  })
})
