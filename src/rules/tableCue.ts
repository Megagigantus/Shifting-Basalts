// DM-to-TV one-shot sound command channel. Always writes the full TableCue
// object (with no undefined values) since Firestore merge keeps omitted keys.
import soundCues from '../data/sound-cues.json'
import type { RunState, TableCue } from '../model/run'

export const DM_CUES: { key: string; label: string }[] = soundCues.dmCues
export const STOP_CUE = 'stop'

const VALID_KEYS = new Set<string>([STOP_CUE, ...DM_CUES.map((c) => c.key)])

/** Records a new sound cue (or stop command) on the run with a bumped id. */
export function sendTableCue(state: RunState, key: string): RunState {
  if (!VALID_KEYS.has(key)) {
    throw new Error('Unknown cue.')
  }
  const tableCue: TableCue = {
    id: (state.run.tableCue?.id ?? 0) + 1,
    key,
  }
  return {
    ...state,
    run: {
      ...state.run,
      tableCue,
    },
  }
}

/** The cue number a TV should remember when it first sees the run (0 when no cue was sent yet). */
export function cueIdOf(cue: TableCue | null | undefined): number {
  return cue?.id ?? 0
}

/**
 * The cue key to play when the run's cue differs from the last one this TV saw
 * (`seenId` from cueIdOf at first sight, then updated after each play), or null.
 * A TV that opens mid-run starts from the current cue, so it never replays it.
 */
export function newCueToPlay(seenId: number, next: TableCue | null | undefined): string | null {
  if (!next || next.id === seenId) return null
  return next.key
}
