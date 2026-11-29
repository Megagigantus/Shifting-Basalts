import { describe, expect, it } from 'vitest'
import { columnLabel } from './BattleBoard'

describe('columnLabel', () => {
  it('labels grid columns like a spreadsheet', () => {
    expect([0, 1, 13, 25, 26, 27, 51, 52].map(columnLabel)).toEqual(['A', 'B', 'N', 'Z', 'AA', 'AB', 'AZ', 'BA'])
  })
})
