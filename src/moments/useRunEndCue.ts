import { useEffect, useRef } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import type { Run, RunStatus } from '../model/run'
import { LAST_FLOOR } from '../rules/run'
import { playSound } from './audio'

export type RunEndCue = 'extractSuccess' | 'fullClear' | 'partyWipe'

/**
 * Return the end-of-run sound cue key for a transition from `prevStatus` to `run.status`,
 * or `null` when the run has not just ended.
 */
export function endCueFor(
  prevStatus: RunStatus | null,
  run: Pick<Run, 'status' | 'lastBossFloor'>,
): RunEndCue | null {
  if (prevStatus !== 'active') return null
  if (run.status === 'wiped') return 'partyWipe'
  if (run.status === 'extracted') {
    return run.lastBossFloor >= LAST_FLOOR ? 'fullClear' : 'extractSuccess'
  }
  return null
}

/**
 * Subscribe to the most recent active run document so it still hears the
 * transition to `'extracted'` or `'wiped'` after the active-run query drops it.
 * When `options.onlyWhenNoTv` is true, only plays if `tableStage.noTv === true`.
 */
export function useRunEndCue(
  activeRunId: string | null,
  options: { onlyWhenNoTv?: boolean } = {},
): void {
  const watchedRunIdRef = useRef<string | null>(null)
  const lastStatusRef = useRef<RunStatus | null>(null)
  const unsubRef = useRef<(() => void) | null>(null)
  const onlyWhenNoTvRef = useRef(Boolean(options.onlyWhenNoTv))

  useEffect(() => {
    onlyWhenNoTvRef.current = Boolean(options.onlyWhenNoTv)
  })

  useEffect(() => {
    if (!db || !activeRunId) return
    if (watchedRunIdRef.current === activeRunId) return

    unsubRef.current?.()
    unsubRef.current = null
    watchedRunIdRef.current = activeRunId
    lastStatusRef.current = null

    const id = activeRunId
    unsubRef.current = onSnapshot(
      doc(db, 'runs', id),
      (snap) => {
        if (watchedRunIdRef.current !== id || !snap.exists()) return
        const raw = snap.data() as Partial<Pick<Run, 'status' | 'lastBossFloor' | 'tableStage'>> | undefined
        if (!raw || (raw.status !== 'active' && raw.status !== 'extracted' && raw.status !== 'wiped')) {
          return
        }
        const data: Pick<Run, 'status' | 'lastBossFloor'> = {
          status: raw.status,
          lastBossFloor: typeof raw.lastBossFloor === 'number' ? raw.lastBossFloor : 0,
        }
        const noTv = raw.tableStage?.noTv === true
        const cue = endCueFor(lastStatusRef.current, data)
        lastStatusRef.current = data.status
        if (cue && (!onlyWhenNoTvRef.current || noTv)) playSound(cue)
      },
      () => {
        // Ignore listener errors so a transient or permission failure never crashes the TV.
      },
    )
  }, [activeRunId])

  useEffect(() => {
    return () => {
      unsubRef.current?.()
      unsubRef.current = null
      watchedRunIdRef.current = null
      lastStatusRef.current = null
    }
  }, [])
}
