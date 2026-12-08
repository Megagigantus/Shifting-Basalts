// Pure conversion from a public ShiftStamp and board pieces to Stage shift motion parameters.
import { bloodiedEffectOf, shiftEffectOf } from '../rules/battleMap'
import type { ShiftStamp } from '../rules/rooms'
import type { BoardPiece } from '../screens/BattleBoard'
import type { ShiftMotionParams } from './scene/shiftMotion'

/** Turn a public ShiftStamp and current board pieces into Stage shift motion parameters. */
export function shiftParamsFor(stamp: ShiftStamp, pieces: readonly BoardPiece[]): ShiftMotionParams {
  const params: ShiftMotionParams = { kind: stamp.kind }
  if (stamp.dir !== undefined) params.dir = stamp.dir

  const effect = stamp.which === 'bloodied' ? bloodiedEffectOf(stamp.bossId) : shiftEffectOf(stamp.bossId)
  if (!effect || effect.kind !== stamp.kind) return params

  if (effect.kind === 'conveyor') {
    params.strips = effect.strips.map((s) => ({ ...s }))
  } else if (effect.kind === 'push' && effect.toward === 'boss') {
    const boss = pieces.find((p) => p.kind === 'boss')
    if (boss) {
      params.target = {
        x: boss.x + Math.floor((boss.w ?? boss.size) / 2),
        y: boss.y + Math.floor((boss.h ?? boss.size) / 2),
      }
    }
  } else if (effect.kind === 'rotate') {
    params.within = effect.within
  }

  return params
}
