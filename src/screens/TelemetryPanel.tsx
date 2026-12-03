// DM-only balance telemetry table and panel (design bible: App requirements, Balance telemetry).
// Shows per-room avg boon level, boss rounds, and party HP % in/out/lost.
import { useRef, useState } from 'react'
import {
  hpLost,
  onTarget,
  setRounds,
  telemetrySummary,
  type FightRoomKind,
  type TelemetryEntry,
} from '../rules/telemetry'
import { saveTelemetry } from '../runStore'
import { Panel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { cx, toneClasses } from '../ui/tone'

const KIND_LABELS: Record<FightRoomKind, string> = {
  combat: 'Combat',
  elite: 'Elite',
  boss: 'Boss',
}

function formatPercent(value: number | null): string {
  return value === null ? '–' : `${value.toFixed(1)}%`
}

function formatFloors(floors: number[]): string {
  if (floors.length === 0) return ''
  if (floors.length > 1 && floors.every((f, i) => i === 0 || f === floors[i - 1]! + 1)) {
    return `${floors[0]}–${floors[floors.length - 1]}`
  }
  return floors.join(', ')
}

function targetColor(ok: boolean | null): string {
  if (ok === true) return toneClasses.emerald.text
  if (ok === false) return toneClasses.amber.text
  return ''
}

function formatSummary(entries: TelemetryEntry[]): string {
  const { bossRounds, hpLost: hpSummary } = telemetrySummary(entries)

  const bossPart =
    bossRounds.count > 0 && bossRounds.average !== null
      ? `Boss rounds: avg ${bossRounds.average.toFixed(1)} (target ${bossRounds.min}–${bossRounds.max}, ${bossRounds.count} ${bossRounds.count === 1 ? 'fight' : 'fights'})`
      : `Boss rounds: no data yet (target ${bossRounds.min}–${bossRounds.max})`

  const floorsText = formatFloors(hpSummary.floors)
  const hpPart =
    hpSummary.count > 0 && hpSummary.average !== null
      ? `HP lost per room on floors ${floorsText}: avg ${hpSummary.average.toFixed(1)}% (target ${hpSummary.min}–${hpSummary.max}%, ${hpSummary.count} ${hpSummary.count === 1 ? 'room' : 'rooms'})`
      : `HP lost per room on floors ${floorsText}: no data yet (target ${hpSummary.min}–${hpSummary.max}%)`

  return `${bossPart} · ${hpPart}`
}

function BossRoundsInput({
  entry,
  targetClass,
  onSetRounds,
}: {
  entry: TelemetryEntry
  targetClass: string
  onSetRounds: (key: string, rounds: number | null) => Promise<void>
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const savingRef = useRef(false)

  const value = draft ?? (entry.rounds === null ? '' : String(entry.rounds))

  async function commit() {
    if (savingRef.current || draft === null) return

    const trimmed = draft.trim()
    let nextRounds: number | null
    if (trimmed === '') {
      nextRounds = null
    } else {
      const parsed = Number(trimmed)
      if (!Number.isInteger(parsed) || parsed < 1) {
        setError('Enter a whole number ≥ 1.')
        return
      }
      nextRounds = parsed
    }

    if (nextRounds === entry.rounds) {
      setDraft(null)
      setError(null)
      return
    }

    savingRef.current = true
    setSaving(true)
    setError(null)
    try {
      await onSetRounds(entry.key, nextRounds)
      setDraft(null)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not save.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          aria-label={`Boss rounds for floor ${entry.floor}`}
          placeholder="–"
          disabled={saving}
          value={value}
          onChange={(e) => {
            setDraft(e.target.value)
            if (error) setError(null)
          }}
          onBlur={() => {
            void commit()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              void commit()
            } else if (e.key === 'Escape') {
              setDraft(null)
              setError(null)
              e.currentTarget.blur()
            }
          }}
          className={cx(
            'box-border w-14 rounded border border-stone-700 bg-stone-950 px-1.5 py-0.5 font-mono text-[0.6875rem] placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none disabled:opacity-50',
            targetClass || 'text-stone-100',
          )}
        />
        {saving && (
          <span role="status" className="text-[0.625rem] text-stone-400">
            Saving…
          </span>
        )}
      </div>
      {error && (
        <span role="alert" className="text-[0.625rem] text-rose-300">
          {error}
        </span>
      )}
    </div>
  )
}

/** Compact DM-only balance telemetry table, optionally allowing boss round edits. */
export function TelemetryTable({
  entries,
  onSetRounds,
}: {
  entries: TelemetryEntry[]
  onSetRounds?: (key: string, rounds: number | null) => Promise<void>
}) {
  if (entries.length === 0) {
    return (
      <p className="m-0 text-xs text-stone-500">
        Nothing logged yet. Rooms are logged as the party moves through them.
      </p>
    )
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="m-0 text-[0.6875rem] text-stone-400">{formatSummary(entries)}</p>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[0.6875rem] text-stone-200">
          <thead>
            <tr className="border-b border-stone-800 text-[0.625rem] font-semibold uppercase tracking-wider text-stone-400">
              <th className="whitespace-nowrap py-1.5 pr-2">Floor</th>
              <th className="whitespace-nowrap px-2 py-1.5">Room</th>
              <th className="whitespace-nowrap px-2 py-1.5">Type</th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right">Avg boon lvl</th>
              <th className="whitespace-nowrap px-2 py-1.5">Rounds</th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right">HP in</th>
              <th className="whitespace-nowrap px-2 py-1.5 text-right">HP out</th>
              <th className="whitespace-nowrap py-1.5 pl-2 text-right">Lost</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const target = onTarget(entry)
              const lost = hpLost(entry)
              const roundsClass = targetColor(target.rounds)
              const lostClass = targetColor(target.hpLost)
              return (
                <tr key={entry.key} className="border-b border-stone-800/60 last:border-b-0">
                  <td className="whitespace-nowrap py-1.5 pr-2 font-mono tabular-nums">{entry.floor}</td>
                  <td className={cx('whitespace-nowrap px-2 py-1.5', entry.kind !== 'boss' && 'font-mono tabular-nums')}>
                    {entry.kind === 'boss' ? 'Boss' : entry.room}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-stone-300">{KIND_LABELS[entry.kind]}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums">
                    {entry.avgBoonLevel.toFixed(1)}
                  </td>
                  <td className={cx('whitespace-nowrap px-2 py-1.5 font-mono tabular-nums', roundsClass)}>
                    {entry.kind !== 'boss' ? (
                      <span className="text-stone-500">–</span>
                    ) : onSetRounds ? (
                      <BossRoundsInput entry={entry} targetClass={roundsClass} onSetRounds={onSetRounds} />
                    ) : entry.rounds === null ? (
                      <span className="text-stone-500">–</span>
                    ) : (
                      entry.rounds
                    )}
                  </td>
                  <td
                    className={cx(
                      'whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums',
                      entry.hpIn === null && 'text-stone-500',
                    )}
                  >
                    {formatPercent(entry.hpIn)}
                  </td>
                  <td
                    className={cx(
                      'whitespace-nowrap px-2 py-1.5 text-right font-mono tabular-nums',
                      entry.hpOut === null && 'text-stone-500',
                    )}
                  >
                    {formatPercent(entry.hpOut)}
                  </td>
                  <td
                    className={cx(
                      'whitespace-nowrap py-1.5 pl-2 text-right font-mono tabular-nums',
                      lostClass || (lost === null && 'text-stone-500'),
                    )}
                  >
                    {formatPercent(lost)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Live DM-only balance telemetry panel for the active run tracker. */
export function TelemetryPanel({ runId, entries }: { runId: string; entries: TelemetryEntry[] | null }) {
  return (
    <Panel title="Balance telemetry" actions={<Pill>DM only</Pill>}>
      {entries === null ? (
        <p className="m-0 text-xs text-stone-400">Loading…</p>
      ) : (
        <TelemetryTable
          entries={entries}
          onSetRounds={async (key, rounds) => saveTelemetry(runId, setRounds(entries, key, rounds))}
        />
      )}
    </Panel>
  )
}
