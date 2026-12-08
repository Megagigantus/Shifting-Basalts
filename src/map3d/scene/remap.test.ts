import { describe, expect, it } from 'vitest'
import type { Cell } from '../plan/lattice'
import { changedCells, changedSquares, keepChangedOnly, remapTops, waveOrigin } from './remap'

function makeCell(i: number, x: number, z: number, n: number): Cell {
  const half = n * 0.5
  const gx = Math.floor(x + half)
  const gy = Math.floor(z + half)
  const inside = gx >= 0 && gx < n && gy >= 0 && gy < n
  return {
    i,
    x,
    z,
    poly: [
      [x - 0.25, z - 0.25],
      [x + 0.25, z - 0.25],
      [x + 0.25, z + 0.25],
      [x - 0.25, z + 0.25],
    ],
    nb: [],
    sx: inside ? gx : -1,
    sy: inside ? gy : -1,
    across: 0.5,
    r1: 0.5,
    r2: 0.5,
    r3: 0.5,
  }
}

describe('remapTops', () => {
  it('returns the old tops exactly when old and new cells are identical', () => {
    const n = 4
    const cells: Cell[] = []
    let idx = 0
    for (let sy = 0; sy < n; sy++) {
      for (let sx = 0; sx < n; sx++) {
        cells.push(makeCell(idx++, sx - n * 0.5 + 0.5, sy - n * 0.5 + 0.5, n))
      }
    }
    // Include an outside-grid cell too.
    cells.push(makeCell(idx++, -n * 0.5 - 1.2, 0.5, n))

    const oldTops = Float32Array.from(cells.map((_, i) => i * 0.35 - 1.5))
    const mapped = remapTops(cells, oldTops, cells, n)

    expect(mapped).toHaveLength(oldTops.length)
    for (let i = 0; i < oldTops.length; i++) {
      expect(mapped[i]).toBe(oldTops[i])
    }
  })

  it('picks the nearest old height when the new cell set is offset slightly from the old', () => {
    const n = 4
    const oldCells: Cell[] = [
      makeCell(0, -1.5, -1.5, n),
      makeCell(1, -0.5, -1.5, n),
      makeCell(2, 0.5, 0.5, n),
      makeCell(3, 1.5, 1.5, n),
      makeCell(4, 2.8, 0.2, n),
    ]
    const oldTops = new Float32Array([1.0, 2.5, -0.5, 4.0, 5.2])

    const newCells: Cell[] = [
      makeCell(0, -1.35, -1.42, n),
      makeCell(1, -0.58, -1.38, n),
      makeCell(2, 0.62, 0.44, n),
      makeCell(3, 1.4, 1.6, n),
      makeCell(4, 2.65, 0.1, n),
    ]

    const mapped = remapTops(oldCells, oldTops, newCells, n)
    expect(Array.from(mapped)).toEqual(Array.from(oldTops))
  })
})

describe('changedCells', () => {
  it('finds exactly the indices whose heights differ by more than eps', () => {
    const fromTops = new Float32Array([0, 1.0, 2.0, 3.0, -1.0])
    const toTops = new Float32Array([0, 1.005, 2.5, 3.0, -1.2])

    expect(changedCells(fromTops, toTops)).toEqual([2, 4])
    expect(changedCells(fromTops, toTops, 0.001)).toEqual([1, 2, 4])
  })
})

describe('waveOrigin', () => {
  it('returns the south edge midpoint when changed cells cluster near the south edge', () => {
    const n = 10
    const cells = [
      makeCell(0, -0.4, 3.8, n),
      makeCell(1, 0.6, 4.2, n),
      makeCell(2, 0.1, 4.5, n),
      makeCell(3, -3.5, -3.5, n),
    ]

    expect(waveOrigin(cells, [0, 1, 2], n)).toEqual({ x: 0, z: 5 })
  })

  it('returns the room centre when there are no changed cells', () => {
    const n = 10
    const cells = [makeCell(0, 2, 3, n)]
    expect(waveOrigin(cells, [], n)).toEqual({ x: 0, z: 0 })
  })
})

describe('changedSquares and keepChangedOnly', () => {
  it('finds squares whose kind or heights differ', () => {
    const a = [
      { kind: 'floor', h: 0, top: 0 },
      { kind: 'block', h: 0, top: 3 },
      { kind: 'floor', h: 1, top: 1 },
    ]
    const b = [
      { kind: 'floor', h: 0, top: 0 },
      { kind: 'block', h: 0, top: 4 },
      { kind: 'drop', h: 1, top: 1 },
    ]
    expect([...changedSquares(a, b)].sort()).toEqual([1, 2])
  })

  it('keeps old heights only on changed squares and snaps the rest (and outside cells) to final', () => {
    const n = 2
    const cells = [
      { sx: 0, sy: 0 },
      { sx: 1, sy: 0 },
      { sx: -1, sy: -1 },
    ]
    const remapped = Float32Array.from([5, 6, 7])
    const finals = Float32Array.from([1, 2, 3])
    const out = keepChangedOnly(remapped, finals, cells, n, new Set([1]))
    expect(Array.from(out)).toEqual([1, 6, 3])
    expect(Array.from(remapped)).toEqual([5, 6, 7])
  })

  it('marks a square changed when its hole status differs', () => {
    const sq = [
      { kind: 'floor', h: 0, top: 0 },
      { kind: 'floor', h: 0, top: 0 },
      { kind: 'floor', h: 0, top: 0 },
      { kind: 'floor', h: 0, top: 0 },
    ]
    expect([...changedSquares(sq, sq, new Set(), new Set(['1,0']))]).toEqual([1])
    expect([...changedSquares(sq, sq, new Set(['0,1']), new Set())]).toEqual([2])
    expect([...changedSquares(sq, sq, new Set(['1,1']), new Set(['1,1']))]).toEqual([])
  })
})
