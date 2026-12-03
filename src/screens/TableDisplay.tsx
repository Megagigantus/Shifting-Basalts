// Player-safe shared screen for a second monitor or TV: shows only the
// current room, party status, and table moments, never DM-only state.
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Maximize2, Minimize2 } from 'lucide-react'
import type { RunState } from '../model/run'
import { stageOf } from '../rules/tableStage'
import { useHpStatuses } from '../runStore'
import { FxLayer } from '../moments/FxLayer'
import { MomentLayer } from '../moments/MomentLayer'
import { SoundPrompt, SoundSettingsButton } from '../moments/SoundControls'
import { useRunEndCue } from '../moments/useRunEndCue'
import { useSoundCues } from '../moments/useSoundCues'
import { useTableCue } from '../moments/useTableCue'
import { LoreRevealLayer } from './LoreRevealOverlay'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'
import { TableParty } from './TableParty'
import { TableRoom } from './TableRoom'
import { TableStageOverlay } from './TableStageOverlay'

function supportsFullscreen(): boolean {
  if (typeof document === 'undefined') return false
  return (
    document.fullscreenEnabled !== false &&
    typeof document.documentElement?.requestFullscreen === 'function' &&
    typeof document.exitFullscreen === 'function'
  )
}

/** Full-screen, player-safe table display showing the current room, party, and table moments. */
export function TableDisplay({ state, onExit }: { state: RunState | null; onExit: () => void }) {
  // Strip any DM-only properties before passing state to child components.
  const safe: RunState | null = state ? { run: state.run, players: state.players } : null
  const isActive = safe !== null && safe.run.status === 'active'
  const canFullscreen = supportsFullscreen()
  const rootRef = useRef<HTMLDivElement>(null)

  useSoundCues(isActive ? safe : null, { kind: 'table' })
  useRunEndCue(isActive ? safe.run.id : null)
  useTableCue(isActive ? safe.run.tableCue : null, isActive ? safe.run.id : null, isActive ? safe.run.roomView : null)
  const hpStatuses = useHpStatuses(safe?.run.id ?? null)

  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  )

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  const stage = isActive ? stageOf(safe.run) : null
  const round = isActive ? safe.run.roomView?.round : null
  const locationLabel = isActive
    ? safe.run.roomView
      ? `Floor ${safe.run.floor} · Room ${safe.run.room}${typeof round === 'number' ? ` · Round ${round}` : ''}`
      : 'Between floors'
    : 'Table display'

  return (
    <>
      {/* Full-screen overlays sit outside the shaking element: a transform on an
          ancestor would pin their fixed positioning to it while it shakes. */}
      {isActive && <MomentLayer runId={safe.run.id} viewer={{ kind: 'table' }} />}
      {/* Stays mounted after the run ends so the run-end effect can play. */}
      <FxLayer quality="full" shakeTargetRef={rootRef} />
      {isActive && <LoreRevealLayer runId={safe.run.id} characterIds={['_table']} />}
      {isActive && <SoundPrompt />}
      {isActive && stage && <TableStageOverlay stage={stage} onExit={onExit} />}
    <div ref={rootRef} className="flex min-h-screen flex-col gap-6 px-4 py-4 text-stone-100 sm:px-8 sm:py-6 lg:h-screen lg:gap-4 lg:overflow-hidden lg:py-4">

      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-800/90 bg-stone-900/85 px-4 py-2.5 backdrop-blur">
        <div className="text-sm font-semibold tracking-wide text-stone-200">{locationLabel}</div>

        {isActive && safe.players.length > 0 && <TableParty players={safe.players} statuses={hpStatuses} />}

        <div className="flex flex-wrap items-center gap-2">
          <SoundSettingsButton />
          {canFullscreen && (
            <button type="button" onClick={toggleFullscreen} className={SMALL_BUTTON}>
              {isFullscreen ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
              {isFullscreen ? 'Exit full screen' : 'Full screen'}
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            className={cx(
              SMALL_BUTTON,
              'border-stone-800 bg-transparent text-stone-400 hover:bg-stone-800/70 hover:text-stone-200',
            )}
          >
            <ArrowLeft size={13} aria-hidden="true" />
            Exit table display
          </button>
        </div>
      </header>

      <main className="flex flex-1 min-h-0 flex-col gap-4 lg:overflow-y-auto">
        {isActive && safe.run.roomView ? (
          <TableRoom state={safe} layout={stage?.layout ?? 'balanced'} />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            <p className="m-0 rounded-2xl border border-stone-800 bg-stone-900/75 px-6 py-4 text-sm text-stone-300 backdrop-blur">
              {isActive ? 'Waiting for the next room…' : 'No run in progress.'}
            </p>
          </div>
        )}
      </main>
    </div>
    </>
  )
}
