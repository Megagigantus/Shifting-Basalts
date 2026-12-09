// Fixed rooms for the preview-only 3D map perf test page (map3d-perf.html).
// Pure helpers so the page can open R1, R5 and the Warden arena without a run.
import { shiftEffectOf } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { ShiftStamp } from '../../rules/rooms'
import type { BoardPiece } from '../../screens/BattleBoard'
import { reviewArena } from './room'
import { REVIEW_SHOTS, shotLook } from './shots'

/** The rooms the perf page can open, in button order. */
export const PERF_ROOMS = [
  { id: 'r1', label: 'R1 medium' },
  { id: 'r5', label: 'R5 large' },
  { id: 'warden', label: 'Warden arena' },
]

const WARDEN = { bossId: 'tessellated-warden', seed: 707 }

/** The public look, board pieces and shift kind for a perf room; `shifted` picks the Warden arena after its shift. */
export function perfRoom(id: string, shifted: boolean): { look: RoomLook; pieces: BoardPiece[]; shiftKind: string | null } {
  if (id === 'warden') {
    const { look, pieces } = reviewArena({ ...WARDEN, shift: shifted })
    return { look, pieces, shiftKind: shiftEffectOf(WARDEN.bossId)?.kind ?? null }
  }
  const shot = REVIEW_SHOTS.find((s) => s.id === id)
  if (!shot) throw new Error(`Unknown perf room: "${id}"`)
  return { look: shotLook(shot), pieces: [], shiftKind: null }
}

/** The next public shift stamp for the Warden; `n` rises by one each time. */
export function nextStamp(prev: ShiftStamp | null, kind: string): ShiftStamp {
  return { n: (prev?.n ?? 0) + 1, bossId: WARDEN.bossId, kind, which: 'shift' }
}
