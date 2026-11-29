// Collapsible DM live cue bar: triggers one-shot sound cues (or stop all audio)
// on the Table display via run.tableCue, and lets the DM skip a playing moment.
import { useState } from 'react'
import { Music, SkipForward, VolumeX } from 'lucide-react'
import type { RunState } from '../model/run'
import { setMomentStatus, useMomentQueue } from '../moments/momentStore'
import { DM_CUES, STOP_CUE, sendTableCue } from '../rules/tableCue'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

const CUE_BAR_OPEN_KEY = 'sb.cueBarOpen'

function savedCueBarOpen(): boolean {
  try {
    return localStorage.getItem(CUE_BAR_OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function saveCueBarOpen(open: boolean): void {
  try {
    localStorage.setItem(CUE_BAR_OPEN_KEY, open ? '1' : '0')
  } catch {
    // Storage blocked (private window): the toggle still works for this session.
  }
}

/** Collapsible DM bar for triggering live audio cues and skipping active moments on the Table display. */
export function StageCueBar({
  state,
  busy,
  act,
}: {
  state: RunState
  busy: boolean
  act: (step: (s: RunState) => RunState) => void
}) {
  const [open, setOpen] = useState(savedCueBarOpen)
  const [skippingId, setSkippingId] = useState<string | null>(null)
  const { run } = state
  const { current } = useMomentQueue(run.id, { kind: 'dm' })

  const currentMomentId = current?.moment.id ?? null
  const isSkipping = currentMomentId !== null && skippingId === currentMomentId

  function toggleOpen() {
    const next = !open
    setOpen(next)
    saveCueBarOpen(next)
  }

  async function handleSkip() {
    if (!current || isSkipping) return
    const id = current.moment.id
    setSkippingId(id)
    try {
      await setMomentStatus(run.id, id, 'skipped')
    } catch {
      // MomentIndicator handles skip error feedback; avoid unhandled rejection here.
    } finally {
      setSkippingId((prev) => (prev === id ? null : prev))
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-800 bg-stone-950/70 px-3 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggleOpen}
        className={cx(
          SMALL_BUTTON,
          open && 'border-amber-500/40 bg-amber-500/20 text-amber-200',
        )}
      >
        <Music size={12} aria-hidden="true" />
        Live cues
      </button>

      {open && (
        <>
          {DM_CUES.map((cue) => (
            <button
              key={cue.key}
              type="button"
              disabled={busy}
              onClick={() => act((s) => sendTableCue(s, cue.key))}
              className={SMALL_BUTTON}
            >
              {cue.label}
            </button>
          ))}

          <button
            type="button"
            disabled={busy}
            onClick={() => act((s) => sendTableCue(s, STOP_CUE))}
            className={cx(
              SMALL_BUTTON,
              'border-rose-500/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30',
            )}
          >
            <VolumeX size={12} aria-hidden="true" />
            Stop all audio
          </button>

          <button
            type="button"
            disabled={busy || !current || isSkipping}
            onClick={handleSkip}
            className={SMALL_BUTTON}
          >
            <SkipForward size={12} aria-hidden="true" />
            Skip moment
          </button>

          <span className="text-[0.6875rem] text-stone-500">Plays on the Table display.</span>
        </>
      )}
    </div>
  )
}
