import { describe, expect, it } from 'vitest'
import type { BoardPiece } from '../screens/BattleBoard'
import { shiftParamsFor } from './shiftParams'

function bossPiece(x: number, y: number, size: number, w?: number, h?: number): BoardPiece {
  return {
    key: 'boss:0',
    kind: 'boss',
    x,
    y,
    size,
    ...(w !== undefined ? { w } : {}),
    ...(h !== undefined ? { h } : {}),
    art: null,
    label: 'Boss',
    fallback: 'B',
    movable: false,
  }
}

describe('shiftParamsFor', () => {
  it('returns conveyor strips for the Herd boss', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'gilded-excavation-herd', kind: 'conveyor', which: 'shift' },
      [],
    )
    expect(params).toEqual({
      kind: 'conveyor',
      strips: [
        { x: 4, w: 2, dy: -1 },
        { x: 8, w: 2, dy: 1 },
      ],
    })
  })

  it('returns the boss piece centre as target when push has toward: boss', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'sun-eaters-husk', kind: 'push', which: 'bloodied' },
      [bossPiece(5, 0, 4)],
    )
    expect(params).toEqual({
      kind: 'push',
      target: { x: 7, y: 2 },
    })

    const rectParams = shiftParamsFor(
      { n: 2, bossId: 'sun-eaters-husk', kind: 'push', which: 'bloodied' },
      [bossPiece(2, 3, 1, 3, 5)],
    )
    expect(rectParams).toEqual({
      kind: 'push',
      target: { x: 3, y: 5 },
    })

    const noBossParams = shiftParamsFor(
      { n: 3, bossId: 'sun-eaters-husk', kind: 'push', which: 'bloodied' },
      [],
    )
    expect(noBossParams).toEqual({ kind: 'push' })
    expect('target' in noBossParams).toBe(false)
  })

  it('leaves target unset when push has toward: center', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'choir-hollow-column', kind: 'push', which: 'shift' },
      [bossPiece(6, 6, 2)],
    )
    expect(params).toEqual({ kind: 'push' })
    expect('target' in params).toBe(false)
  })

  it('keeps dir for a tilt stamp', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'stride-core', kind: 'tilt', which: 'shift', dir: 'SW' },
      [],
    )
    expect(params).toEqual({ kind: 'tilt', dir: 'SW' })
  })

  it('passes within for a rotate stamp', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'kaelen-and-vyr', kind: 'rotate', which: 'shift' },
      [],
    )
    expect(params).toEqual({ kind: 'rotate', within: 1 })
  })

  it('returns only { kind } for an unknown boss id', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'unknown-boss', kind: 'march', which: 'shift' },
      [bossPiece(6, 2, 2)],
    )
    expect(params).toEqual({ kind: 'march' })
    expect(Object.keys(params)).toEqual(['kind'])
  })
})
