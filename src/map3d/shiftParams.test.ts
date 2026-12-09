import { describe, expect, it } from 'vitest'
import { artUrl } from '../art'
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

function objectPiece(
  key: string,
  art: string | null,
  x: number,
  y: number,
  w?: number,
  h?: number,
): BoardPiece {
  return {
    key,
    kind: 'object',
    x,
    y,
    size: 1,
    ...(w !== undefined ? { w } : {}),
    ...(h !== undefined ? { h } : {}),
    art,
    label: key,
    fallback: 'O',
    movable: true,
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

  it('returns the boss piece centre as target for eclipse on sun-eaters-husk', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'sun-eaters-husk', kind: 'eclipse', which: 'shift' },
      [bossPiece(5, 0, 4)],
    )
    expect(params).toEqual({
      kind: 'eclipse',
      target: { x: 7, y: 2 },
    })

    const noBoss = shiftParamsFor(
      { n: 2, bossId: 'sun-eaters-husk', kind: 'eclipse', which: 'shift' },
      [],
    )
    expect(noBoss).toEqual({ kind: 'eclipse' })
    expect('target' in noBoss).toBe(false)
  })

  it('returns the centre of the chasm rectangles as target for inverted-reliquary', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'inverted-reliquary', kind: 'chasms', which: 'shift' },
      [bossPiece(6, 6, 2)],
    )
    expect(params).toEqual({
      kind: 'chasms',
      target: { x: 7, y: 7 },
    })
  })

  it('returns only the mirror-panel object boxes as targets for glass-hydra highlight', () => {
    const mirrorArt = artUrl('objects', 'mirror-panel')
    const otherArt = artUrl('objects', 'low-column')
    expect(mirrorArt).not.toBeNull()

    const params = shiftParamsFor(
      { n: 1, bossId: 'glass-hydra', kind: 'highlight', which: 'shift' },
      [
        bossPiece(5, 2, 3),
        objectPiece('obj:0', mirrorArt, 2, 7, 2, 2),
        objectPiece('obj:1', otherArt, 4, 4, 1, 1),
        objectPiece('obj:2', mirrorArt, 6, 7),
      ],
    )
    expect(params).toEqual({
      kind: 'highlight',
      targets: [
        { x: 2, y: 7, w: 2, h: 2 },
        { x: 6, y: 7, w: 1, h: 1 },
      ],
    })
  })

  it('returns the place: pieces boxes for stride-core bloodied place, falling back to art match', () => {
    const shardArt = artUrl('objects', 'floating-shard')
    const otherArt = artUrl('objects', 'low-column')
    expect(shardArt).not.toBeNull()

    const withPlace = shiftParamsFor(
      { n: 1, bossId: 'stride-core', kind: 'place', which: 'bloodied' },
      [
        bossPiece(6, 6, 2),
        objectPiece('drop:1', shardArt, 1, 1, 1, 1),
        objectPiece('place:0', shardArt, 5, 5, 1, 1),
        objectPiece('place:1', shardArt, 8, 5, 1, 1),
        objectPiece('obj:0', otherArt, 3, 3, 1, 1),
      ],
    )
    expect(withPlace).toEqual({
      kind: 'place',
      targets: [
        { x: 5, y: 5, w: 1, h: 1 },
        { x: 8, y: 5, w: 1, h: 1 },
      ],
    })

    const fallback = shiftParamsFor(
      { n: 2, bossId: 'stride-core', kind: 'place', which: 'bloodied' },
      [
        bossPiece(6, 6, 2),
        objectPiece('drop:1', shardArt, 1, 1, 1, 1),
        objectPiece('obj:0', otherArt, 3, 3, 1, 1),
      ],
    )
    expect(fallback).toEqual({
      kind: 'place',
      targets: [{ x: 1, y: 1, w: 1, h: 1 }],
    })
  })

  it('returns { kind } for ophaniel halves', () => {
    const params = shiftParamsFor(
      { n: 1, bossId: 'ophaniel', kind: 'halves', which: 'shift' },
      [],
    )
    expect(params).toEqual({ kind: 'halves' })
  })

  it('maps action stamps to kind and target square coordinates', () => {
    expect(
      shiftParamsFor(
        { n: 1, bossId: 'tessellated-warden', kind: 'columnar-slam', which: 'action', x: 5, y: 6 },
        [],
      ),
    ).toEqual({
      kind: 'columnar-slam',
      target: { x: 5, y: 6 },
    })

    expect(
      shiftParamsFor(
        { n: 2, bossId: 'tessellated-warden', kind: 'raise-pillar', which: 'action', x: 8, y: 3 },
        [],
      ),
    ).toEqual({
      kind: 'raise-pillar',
      target: { x: 8, y: 3 },
    })
  })
})
