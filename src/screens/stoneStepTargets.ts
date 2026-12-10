// Stone step targets the DM picker offers: the rules targets minus squares under player or summon tokens.
import { dims, stoneStepTargets, type BattleMap } from '../rules/battleMap'
import type { BoardPiece } from './BattleBoard'

const TOKEN_KINDS = new Set<BoardPiece['kind']>(['player', 'summon'])

/**
 * The rules' stone step targets for this Wardstone, minus any whose footprint
 * would cover a player or summon token (those tokens are not map pieces).
 */
export function freeStepTargets(map: BattleMap, key: string, pieces: readonly Pick<BoardPiece, 'kind' | 'x' | 'y' | 'size' | 'w' | 'h'>[]): { x: number; y: number }[] {
  const piece = map.pieces.find((p) => p.key === key)
  if (!piece) return []
  const { w, h } = dims(piece)
  const taken = new Set<string>()
  for (const p of pieces) {
    if (!TOKEN_KINDS.has(p.kind)) continue
    const t = dims(p)
    for (let dy = 0; dy < t.h; dy++) {
      for (let dx = 0; dx < t.w; dx++) taken.add(`${Math.round(p.x) + dx},${Math.round(p.y) + dy}`)
    }
  }
  return stoneStepTargets(map, key).filter((t) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) if (taken.has(`${t.x + dx},${t.y + dy}`)) return false
    }
    return true
  })
}
