// Pure conversion from a public ShiftStamp and board pieces to Stage shift motion parameters.
import { artUrl } from '../art'
import { bloodiedEffectOf, shiftEffectOf } from '../rules/battleMap'
import type { ShiftStamp } from '../rules/rooms'
import type { BoardPiece } from '../screens/BattleBoard'
import type { ShiftMotionParams } from './scene/shiftMotion'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

function pieceBox(p: BoardPiece): Box {
  return {
    x: p.x,
    y: p.y,
    w: p.w ?? p.size,
    h: p.h ?? p.size,
  }
}

function bossCenterTarget(pieces: readonly BoardPiece[]): { x: number; y: number } | undefined {
  const boss = pieces.find((p) => p.kind === 'boss')
  if (!boss) return undefined
  return {
    x: boss.x + Math.floor((boss.w ?? boss.size) / 2),
    y: boss.y + Math.floor((boss.h ?? boss.size) / 2),
  }
}

function objectBoxesMatchingArt(pieces: readonly BoardPiece[], artId: string): Box[] {
  const url = artUrl('objects', artId)
  if (url === null) return []
  return pieces.filter((p) => p.kind === 'object' && p.art === url).map(pieceBox)
}

/** Turn a public ShiftStamp and current board pieces into Stage shift motion parameters. */
export function shiftParamsFor(stamp: ShiftStamp, pieces: readonly BoardPiece[]): ShiftMotionParams {
  const params: ShiftMotionParams = { kind: stamp.kind }
  if (stamp.dir !== undefined) params.dir = stamp.dir

  if (stamp.which === 'action') {
    if (stamp.x !== undefined && stamp.y !== undefined) {
      params.target = { x: stamp.x, y: stamp.y }
    }
    return params
  }

  const effect = stamp.which === 'bloodied' ? bloodiedEffectOf(stamp.bossId) : shiftEffectOf(stamp.bossId)
  if (!effect || effect.kind !== stamp.kind) return params

  if (effect.kind === 'conveyor') {
    params.strips = effect.strips.map((s) => ({ ...s }))
  } else if ((effect.kind === 'push' && effect.toward === 'boss') || effect.kind === 'eclipse') {
    const target = bossCenterTarget(pieces)
    if (target) params.target = target
  } else if (effect.kind === 'rotate') {
    params.within = effect.within
  } else if (effect.kind === 'chasms') {
    if (effect.areas.length > 0) {
      let sumX = 0
      let sumY = 0
      for (const area of effect.areas) {
        sumX += area.x + area.w / 2
        sumY += area.y + area.h / 2
      }
      params.target = {
        x: Math.floor(sumX / effect.areas.length),
        y: Math.floor(sumY / effect.areas.length),
      }
    }
  } else if (effect.kind === 'highlight') {
    const targets = objectBoxesMatchingArt(pieces, effect.art)
    if (targets.length > 0) params.targets = targets
  } else if (effect.kind === 'place') {
    const placed = pieces
      .filter((p) => p.kind === 'object' && p.key.startsWith('place:'))
      .map(pieceBox)
    const targets = placed.length > 0 ? placed : objectBoxesMatchingArt(pieces, effect.art)
    if (targets.length > 0) params.targets = targets
  }

  return params
}
