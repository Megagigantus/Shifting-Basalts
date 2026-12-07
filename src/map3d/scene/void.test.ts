import { describe, expect, it } from 'vitest'
import { buildStone } from '../plan/build'
import { reviewLook } from '../review/room'
import { voidLine } from './field'
import fieldText from './field.ts?raw'

describe('voidLine and field determinism', () => {
  it('returns the lowest walkable height for a split-chamber room and ignores void squares', () => {
    const look = reviewLook({
      seed: 202,
      floor: 1,
      shape: 'split-chamber',
      size: 'medium',
      elevation: 1,
      lighting: 'bright-rune-light',
      terrain: [],
    })
    const stone = buildStone(look)
    expect(stone.plan.sq.some((s) => s.kind === 'void')).toBe(true)

    const walkableHeights = stone.plan.sq
      .filter((s) => s.kind === 'floor' || s.kind === 'door' || s.kind === 'entry' || s.kind === 'drop')
      .map((s) => s.h)
    expect(walkableHeights.length).toBeGreaterThan(0)

    const line = voidLine(stone.plan)
    expect(line).toBe(Math.min(...walkableHeights))
    expect(line).toBe(0)

    const deeperVoidPlan = {
      ...stone.plan,
      sq: stone.plan.sq.map((s) => (s.kind === 'void' ? { ...s, h: -999 } : s)),
    }
    expect(voidLine(deeperVoidPlan)).toBe(line)
  })

  it('places voidLine at or below the pit floor for an elevation 4 room so the sunken floor stays readable', () => {
    const look = reviewLook({
      seed: 404,
      floor: 1,
      shape: 'column-forest',
      size: 'large',
      elevation: 4,
      lighting: 'dim-seam-light',
      terrain: [],
    })
    const stone = buildStone(look)
    const dropHeights = stone.plan.sq.filter((s) => s.kind === 'drop').map((s) => s.h)
    expect(dropHeights.length).toBeGreaterThan(0)

    const pitFloor = Math.min(...dropHeights)
    const line = voidLine(stone.plan)
    expect(line).toBeLessThanOrEqual(pitFloor)
    expect(line).toBe(pitFloor)
  })

  it('keeps Math.random out of field.ts', () => {
    expect(fieldText).not.toMatch(/\bMath\.random\b/)
  })
})
