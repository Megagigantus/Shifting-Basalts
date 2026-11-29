import { describe, expect, it } from 'vitest'
import { nextFocusIndex } from './useDialog'

describe('nextFocusIndex', () => {
  it('advances forward and wraps from the last element to the first', () => {
    expect(nextFocusIndex(3, 0, false)).toBe(1)
    expect(nextFocusIndex(3, 1, false)).toBe(2)
    expect(nextFocusIndex(3, 2, false)).toBe(0)
  })

  it('moves backward and wraps from the first element to the last', () => {
    expect(nextFocusIndex(3, 2, true)).toBe(1)
    expect(nextFocusIndex(3, 1, true)).toBe(0)
    expect(nextFocusIndex(3, 0, true)).toBe(2)
  })

  it('starts at the first element forward or last element backward when current is -1', () => {
    expect(nextFocusIndex(3, -1, false)).toBe(0)
    expect(nextFocusIndex(3, -1, true)).toBe(2)
  })

  it('stays on index 0 for a single focusable element', () => {
    expect(nextFocusIndex(1, 0, false)).toBe(0)
    expect(nextFocusIndex(1, 0, true)).toBe(0)
    expect(nextFocusIndex(1, -1, false)).toBe(0)
    expect(nextFocusIndex(1, -1, true)).toBe(0)
  })

  it('returns -1 when there are no focusable elements', () => {
    expect(nextFocusIndex(0, -1, false)).toBe(-1)
    expect(nextFocusIndex(0, 0, true)).toBe(-1)
  })
})
