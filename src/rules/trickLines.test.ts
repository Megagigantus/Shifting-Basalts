import { describe, expect, it } from 'vitest'
import {
  TRICK_LINE_DIRS,
  detectTrickLineDir,
  hasSpringLine,
  trickLineAreas,
  trickLineSquares,
} from './trickLines'

describe('trickLines', () => {
  it('computes exact wall-to-wall squares for each direction on an 8x8 map from (2, 5)', () => {
    expect(trickLineSquares(8, 2, 5, 'ns')).toEqual([
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 2, y: 4 },
      { x: 2, y: 5 },
      { x: 2, y: 6 },
      { x: 2, y: 7 },
    ])

    expect(trickLineSquares(8, 2, 5, 'ew')).toEqual([
      { x: 0, y: 5 },
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
    ])

    expect(trickLineSquares(8, 2, 5, 'nesw')).toEqual([
      { x: 7, y: 0 },
      { x: 6, y: 1 },
      { x: 5, y: 2 },
      { x: 4, y: 3 },
      { x: 3, y: 4 },
      { x: 2, y: 5 },
      { x: 1, y: 6 },
      { x: 0, y: 7 },
    ])

    expect(trickLineSquares(8, 2, 5, 'nwse')).toEqual([
      { x: 0, y: 3 },
      { x: 1, y: 4 },
      { x: 2, y: 5 },
      { x: 3, y: 6 },
      { x: 4, y: 7 },
    ])
  })

  it('excludes out-of-bounds squares on diagonals and when coordinates are outside 0..n-1', () => {
    // At (1, 1) on a 6x6 map, nesw (x + y = 2) only stays in bounds for y = 0..2.
    expect(trickLineSquares(6, 1, 1, 'nesw')).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 2 },
    ])
    expect(trickLineSquares(6, -1, 2, 'ns')).toEqual([])
    expect(trickLineSquares(6, 2, 6, 'ew')).toEqual([])
  })

  it('builds 1x1 chasm areas with shear:<x>:<y> keys and detects their direction', () => {
    for (const dir of TRICK_LINE_DIRS) {
      const squares = trickLineSquares(8, 2, 5, dir)
      const areas = trickLineAreas(squares, 'Gate Shear')
      expect(areas).toHaveLength(squares.length)
      for (let i = 0; i < squares.length; i++) {
        expect(areas[i]).toEqual({
          key: `shear:${squares[i].x}:${squares[i].y}`,
          kind: 'chasm',
          name: 'Gate Shear',
          x: squares[i].x,
          y: squares[i].y,
          w: 1,
          h: 1,
        })
      }
      expect(detectTrickLineDir(areas)).toBe(dir)
    }
    expect(detectTrickLineDir(undefined)).toBeNull()
    expect(detectTrickLineDir([])).toBeNull()
  })

  it('reads springLine from room-tricks.json without hardcoding trick ids', () => {
    expect(hasSpringLine('gate-shear')).toBe(true)
    expect(hasSpringLine('snap-pillar')).toBe(false)
    expect(hasSpringLine('no-such-trick')).toBe(false)
  })
})
