// DM controls for the Table display (TV): curtain toggle, layout switch, and
// clearing pushed art. Changes are saved to run.tableStage via act().
import { EyeOff, Monitor, MonitorOff, X } from 'lucide-react'
import type { RunState } from '../model/run'
import { clearTable, setCurtain, setGridLabels, setNoTv, setTableLayout, stageOf } from '../rules/tableStage'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

const LAYOUTS: readonly { id: 'balanced' | 'map'; label: string }[] = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'map', label: 'Map Focus' },
]

/** Compact DM stage bar for controlling what appears on the Table display (TV). */
export function StageControls({
  state,
  busy,
  act,
}: {
  state: RunState
  busy: boolean
  act: (step: (s: RunState) => RunState) => void
}) {
  const stage = stageOf(state.run)

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-800 bg-stone-950/70 px-3 py-2">
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-300">
        <Monitor size={14} className="text-stone-400" aria-hidden="true" />
        TV
      </span>

      <button
        type="button"
        aria-pressed={stage.noTv}
        disabled={busy}
        onClick={() => act((s) => setNoTv(s, !stage.noTv))}
        title="Play TV-only sounds, effects and pushed art on players' devices instead"
        className={cx(
          SMALL_BUTTON,
          stage.noTv && 'border-violet-500/40 bg-violet-500/20 text-violet-200',
        )}
      >
        <MonitorOff size={12} aria-hidden="true" /> No TV tonight
      </button>

      {stage.noTv && (
        <span className="text-[0.6875rem] text-violet-300">Playing on players' devices</span>
      )}

      <button
        type="button"
        aria-pressed={stage.curtain}
        disabled={busy}
        onClick={() => act((s) => setCurtain(s, !stage.curtain))}
        className={cx(
          SMALL_BUTTON,
          stage.curtain && 'border-rose-500/40 bg-rose-500/20 text-rose-200',
        )}
      >
        {stage.curtain ? (
          <>
            <EyeOff size={12} aria-hidden="true" /> Curtain is down
          </>
        ) : (
          'Curtain TV'
        )}
      </button>

      <div
        role="group"
        aria-label="TV layout"
        className="inline-flex items-center gap-0.5 rounded-lg border border-stone-800 bg-stone-900/80 p-0.5"
      >
        {LAYOUTS.map((option) => {
          const active = stage.layout === option.id
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              disabled={busy}
              onClick={() => act((s) => setTableLayout(s, option.id))}
              className={cx(
                SMALL_BUTTON,
                active
                  ? 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                  : 'border-transparent bg-transparent text-stone-400 hover:bg-stone-800 hover:text-stone-200',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        aria-pressed={stage.labels}
        disabled={busy}
        onClick={() => act((s) => setGridLabels(s, !stage.labels))}
        title="Show the A–N / 1–14 grid labels on the TV map"
        className={cx(SMALL_BUTTON, stage.labels && 'border-sky-500/40 bg-sky-500/15 text-sky-200')}
      >
        Grid labels
      </button>

      {stage.art && (
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="min-w-0 max-w-56 truncate text-xs text-stone-400"
            title={stage.art.title}
          >
            {`Showing: ${stage.art.title}`}
          </span>
          <button
            type="button"
            disabled={busy}
            onClick={() => act((s) => clearTable(s))}
            className={cx(SMALL_BUTTON, 'shrink-0')}
          >
            <X size={12} aria-hidden="true" /> Clear from TV
          </button>
        </div>
      )}
    </div>
  )
}
