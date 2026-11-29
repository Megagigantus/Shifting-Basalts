import { useEffect, useRef } from 'react'
import type { TableCue } from '../model/run'
import { STOP_CUE, cueIdOf, newCueToPlay } from '../rules/tableCue'
import { playSound, stopAllSounds } from './audio'

interface SeenCue {
  runId: string | null
  seenId: number
}

/**
 * Play (or stop) DM-triggered live cues on the Table display when `cue` bumps its id.
 * Resets the baseline on run change so opening the TV mid-run never replays an earlier cue.
 */
export function useTableCue(cue: TableCue | null | undefined, runId: string | null): void {
  const seenRef = useRef<SeenCue>({ runId: null, seenId: 0 })

  useEffect(() => {
    if (seenRef.current.runId !== runId) {
      seenRef.current = { runId, seenId: cueIdOf(cue) }
      return
    }
    const key = newCueToPlay(seenRef.current.seenId, cue)
    if (key !== null && cue) {
      seenRef.current.seenId = cue.id
      if (key === STOP_CUE) {
        stopAllSounds()
      } else {
        playSound(key)
      }
    }
  }, [cue, runId])
}
