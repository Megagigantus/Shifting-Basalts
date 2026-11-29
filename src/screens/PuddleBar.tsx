// Elemental Residue puddles in the current room. Public: the DM gets buttons
// to drop, remove and clear puddles; players and the Table see a read-only
// list of active puddles with their riders.
import { Droplets } from 'lucide-react'
import { PUDDLES, PUDDLE_SUMMARY } from '../rules/roomFlow'
import { Pill } from '../ui/Pill'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

interface Props {
  puddles: Record<string, number>
  /** DM only: add, remove and clear controls. */
  controls?: {
    busy: boolean
    onChange: (id: string, delta: 1 | -1) => void
    onClear: () => void
  }
}

export function PuddleBar({ puddles, controls }: Props) {
  const active = PUDDLES.filter((p) => (puddles[p.id] ?? 0) > 0)
  if (!controls && active.length === 0) return null

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
      <div className="flex flex-col gap-0.5">
        <p className="m-0 flex items-center gap-1.5 font-semibold text-sky-200" title={controls ? PUDDLE_SUMMARY : undefined}>
          <Droplets size={14} className="shrink-0 text-sky-300" aria-hidden="true" />
          <span>Puddles</span>
        </p>
        <p className="m-0 text-[0.6875rem] text-sky-200/75">{PUDDLE_SUMMARY}</p>
      </div>

      {controls ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {PUDDLES.map((p) => {
            const count = puddles[p.id] ?? 0
            return (
              <span key={p.id} className="inline-flex items-center gap-0.5">
                <button
                  type="button"
                  className={cx(SMALL_BUTTON, count > 0 && 'border-sky-500/60 bg-sky-500/20 text-sky-100')}
                  disabled={controls.busy}
                  title={p.rider ? `${p.label}: ${p.rider}` : undefined}
                  onClick={() => controls.onChange(p.id, 1)}
                >
                  {p.label}
                  {count > 0 && (
                    <>
                      {' '}
                      <span className="rounded-full bg-sky-400/25 px-1.5 font-mono text-[0.625rem] font-bold text-sky-100">
                        {count}
                      </span>
                    </>
                  )}
                </button>
                {count > 0 && (
                  <button
                    type="button"
                    className={cx(SMALL_BUTTON, '!px-1.5 text-sky-200')}
                    disabled={controls.busy}
                    aria-label={`Remove a ${p.label} puddle`}
                    title={`Remove a ${p.label} puddle`}
                    onClick={() => controls.onChange(p.id, -1)}
                  >
                    −
                  </button>
                )}
              </span>
            )
          })}
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={controls.busy || active.length === 0}
            onClick={controls.onClear}
          >
            Clear
          </button>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {active.map((p) => (
            <li key={p.id} className="flex flex-wrap items-baseline gap-2">
              <Pill tone="sky">
                {p.label} × {puddles[p.id] ?? 0}
              </Pill>
              {p.rider && <span className="text-[0.6875rem] text-sky-200/80">{p.rider}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
