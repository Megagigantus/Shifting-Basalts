// Collapsible DM-only scratchpad for the run in progress. Autosaves to
// runs/{runId}/dmOnly/notes (readable and writable only by the DM).
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { NotebookPen } from 'lucide-react'
import { saveDmNotes, useDmNotes } from '../runStore'
import { FIELD, SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

const NOTES_OPEN_KEY = 'sb.notesOpen'
const AUTOSAVE_DELAY_MS = 1000

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

function savedNotesOpen(): boolean {
  try {
    return localStorage.getItem(NOTES_OPEN_KEY) === '1'
  } catch {
    return false
  }
}

function saveNotesOpen(open: boolean): void {
  try {
    localStorage.setItem(NOTES_OPEN_KEY, open ? '1' : '0')
  } catch {
    // Storage blocked (private window): the toggle still works for this session.
  }
}

/** Collapsible DM-only scratchpad that autosaves notes for the current run. */
export function DmScratchpad({ runId }: { runId: string }) {
  const [open, setOpen] = useState(savedNotesOpen)

  function toggleOpen() {
    const next = !open
    setOpen(next)
    saveNotesOpen(next)
  }

  return <DmScratchpadSession key={runId} runId={runId} open={open} onToggle={toggleOpen} />
}

function DmScratchpadSession({
  runId,
  open,
  onToggle,
}: {
  runId: string
  open: boolean
  onToggle: () => void
}) {
  const { text: remoteText, error: loadError } = useDmNotes(runId)
  // Null until the DM edits, so loaded notes populate without overwriting typing.
  const [draft, setDraft] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')

  const activeRef = useRef(true)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSavedRef = useRef<string | null>(null)
  const draftRef = useRef<string>('')
  const inFlightRef = useRef(false)
  const queuedRef = useRef(false)

  useEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (remoteText === null) return
    if (draft === null) {
      lastSavedRef.current = remoteText
      draftRef.current = remoteText
    } else if (lastSavedRef.current === null) {
      lastSavedRef.current = remoteText
    }
  }, [remoteText, draft])

  function clearPendingTimer() {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  async function persist(value: string) {
    if (inFlightRef.current) {
      queuedRef.current = true
      return
    }
    if (value === lastSavedRef.current) return
    inFlightRef.current = true
    setSaveStatus('saving')
    try {
      await saveDmNotes(runId, value)
      lastSavedRef.current = value
      if (activeRef.current && draftRef.current === value) {
        setSaveStatus('saved')
      }
    } catch {
      if (activeRef.current) {
        setSaveStatus('error')
      }
    } finally {
      inFlightRef.current = false
      if (activeRef.current && queuedRef.current) {
        queuedRef.current = false
        if (draftRef.current !== lastSavedRef.current) {
          void persist(draftRef.current)
        }
      }
    }
  }

  function handleChange(e: ChangeEvent<HTMLTextAreaElement>) {
    const next = e.target.value
    draftRef.current = next
    setDraft(next)
    setSaveStatus((prev) => (prev === 'saving' ? prev : 'idle'))
    clearPendingTimer()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void persist(draftRef.current)
    }, AUTOSAVE_DELAY_MS)
  }

  function handleBlur() {
    clearPendingTimer()
    if (draft === null) return
    if (draftRef.current !== lastSavedRef.current) {
      void persist(draftRef.current)
    }
  }

  const value = draft ?? remoteText ?? ''
  const hasSavedText = Boolean(remoteText && remoteText.trim().length > 0)

  const statusNode =
    saveStatus === 'saving' ? (
      <span role="status" className="text-[0.6875rem] text-stone-400">
        Saving…
      </span>
    ) : saveStatus === 'saved' ? (
      <span role="status" className="text-[0.6875rem] text-emerald-300">
        Saved
      </span>
    ) : saveStatus === 'error' ? (
      <span role="status" className="text-[0.6875rem] text-rose-300">
        Couldn't save, still typing is safe here
      </span>
    ) : loadError ? (
      <span role="status" className="text-[0.6875rem] text-rose-300">
        {loadError}
      </span>
    ) : null

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cx(
            SMALL_BUTTON,
            open && 'border-amber-500/40 bg-amber-500/20 text-amber-200',
          )}
        >
          <NotebookPen size={12} aria-hidden="true" />
          DM notes
          {hasSavedText && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-amber-400"
            />
          )}
        </button>

        {open && statusNode}
      </div>

      {open && (
        <textarea
          rows={6}
          aria-label="DM notes"
          value={value}
          placeholder="Private notes for this run. Players never see these."
          onChange={handleChange}
          onBlur={handleBlur}
          className={cx(FIELD, 'w-full resize-y font-sans')}
        />
      )}
    </div>
  )
}
