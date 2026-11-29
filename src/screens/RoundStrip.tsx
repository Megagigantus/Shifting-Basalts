// DM screen: compact combat round counter for fight rooms, with Next round /
// back controls and an Initiative 20 Shift Action reminder when active.
import { ChevronRight, Minus, Zap } from 'lucide-react'
import { Pill } from '../ui/Pill'
import { PRIMARY_BUTTON, SMALL_BUTTON } from '../ui/styles'

interface Props {
  round: number
  busy: boolean
  shiftReminder?: boolean
  onNext: () => void
  onBack: () => void
}

export function RoundStrip({ round, busy, shiftReminder = false, onNext, onBack }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-800 bg-stone-900/90 px-4 py-2.5 text-stone-100">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="flex items-baseline gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">Round</span>
          <span className="font-mono text-2xl font-bold leading-none text-stone-100">{round}</span>
        </span>
        {shiftReminder && (
          <Pill tone="amber" icon={<Zap size={11} aria-hidden="true" />}>
            Initiative 20: Shift Action
          </Pill>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={SMALL_BUTTON}
          aria-label="Previous round"
          title="Previous round"
          disabled={busy || round <= 1}
          onClick={onBack}
        >
          <Minus size={13} aria-hidden="true" />
        </button>
        <button type="button" className={PRIMARY_BUTTON} disabled={busy} onClick={onNext}>
          Next round
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
