import { describe, expect, it } from 'vitest'
import { nextStamp, PERF_ROOMS, perfRoom } from './perfPageRooms'

describe('PERF_ROOMS', () => {
  it('lists R1, R5 and the Warden arena', () => {
    expect(PERF_ROOMS.map((r) => r.id)).toEqual(['r1', 'r5', 'warden'])
  })
})

describe('perfRoom', () => {
  it('gives an ordinary room with squares and no pieces or shift', () => {
    const room = perfRoom('r1', false)
    expect(room.look.squares).toBeGreaterThan(0)
    expect(room.pieces).toEqual([])
    expect(room.shiftKind).toBeNull()
  })

  it('gives R5 as a larger room than R1', () => {
    expect(perfRoom('r5', false).look.squares).toBeGreaterThan(perfRoom('r1', false).look.squares)
  })

  it('gives the same Warden room before and after the shift with different stone', () => {
    const before = perfRoom('warden', false)
    const after = perfRoom('warden', true)
    expect(after.look.seed).toBe(before.look.seed)
    expect(after.look.squares).toBe(before.look.squares)
    expect(after.look.floor).toBe(before.look.floor)
    expect(JSON.stringify(after.look)).not.toEqual(JSON.stringify(before.look))
    expect(before.shiftKind).not.toBeNull()
    expect(after.shiftKind).toBe(before.shiftKind)
  })

  it('throws for an unknown room', () => {
    expect(() => perfRoom('nope', false)).toThrow()
  })
})

describe('nextStamp', () => {
  it('starts at 1 from null', () => {
    expect(nextStamp(null, 'piston-floor')).toEqual({ n: 1, bossId: 'tessellated-warden', kind: 'piston-floor', which: 'shift' })
  })

  it('increments from a previous stamp', () => {
    const first = nextStamp(null, 'piston-floor')
    expect(nextStamp(first, 'piston-floor').n).toBe(2)
  })
})
