// DM tools for the fight: an HP row per tracked creature or boss part, and a
// compact ability/save line. Players never see any of this.
import { useState } from 'react'
import { X } from 'lucide-react'
import type { Tracker } from '../rules/hp'
import { ABILITIES, type Ability } from '../rules/encounters'
import { ENEMY_CONDITIONS } from '../rules/roomFlow'
import { Pill } from '../ui/Pill'
import { FIELD, SMALL_BUTTON } from '../ui/styles'
import { cx, toneClasses } from '../ui/tone'

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`)
const mod = (score: number) => Math.floor((score - 10) / 2)
const conditionLabel = new Map(ENEMY_CONDITIONS.map((c) => [c.id, c.label]))

/** DM-only condition reminder tags keyed by HP tracker key. */
export interface HpMarks {
  tags: Record<string, string[]>
  onToggle: (key: string, conditionId: string) => void
}

interface RowMarks {
  tags: string[]
  onToggle: (conditionId: string) => void
}

/** AC, HP and the six abilities with their saves, as small chips. */
export function StatLine({
  ac,
  hp,
  abilities,
  saves,
}: {
  ac?: number
  hp?: number
  abilities: Record<Ability, number>
  saves: Record<Ability, number>
}) {
  const chip = 'rounded-md border border-stone-800 bg-stone-950/80 px-1.5 py-0.5 font-mono text-[0.625rem] text-stone-300'
  return (
    <div className="flex flex-wrap gap-1">
      {ac !== undefined && <span className={cx(chip, 'text-sky-200')}>AC {ac}</span>}
      {hp !== undefined && <span className={cx(chip, 'text-rose-200')}>HP {hp}</span>}
      {ABILITIES.map((a) => (
        <span key={a} className={chip} title={`${a.toUpperCase()} ${abilities[a]} (${signed(mod(abilities[a]))}), save ${signed(saves[a])}`}>
          <span className="font-bold text-stone-400">{a.toUpperCase()}</span> {abilities[a]} ({signed(mod(abilities[a]))}) · sv{' '}
          {signed(saves[a])}
        </span>
      ))}
    </div>
  )
}

/** One HP row: current / max, a bar, Bloodied or Down, and damage/heal buttons. */
function HpRow({ t, busy, onChange, marks }: { t: Tracker; busy: boolean; onChange: (amount: number) => void; marks?: RowMarks }) {
  const [value, setValue] = useState('')
  const amount = Number(value)
  const ok = value.trim() !== '' && Number.isFinite(amount) && amount > 0
  const apply = (sign: 1 | -1) => {
    if (!ok) return
    onChange(sign * Math.round(amount))
    setValue('')
  }
  const pct = t.max > 0 ? (t.current / t.max) * 100 : 0
  const half = Math.floor(t.current / 2)
  const quickBtn = cx(SMALL_BUTTON, 'px-1.5 text-rose-200')
  const active = marks ? new Set(marks.tags) : null
  const available = active ? ENEMY_CONDITIONS.filter((c) => !active.has(c.id)) : []
  return (
    <li
      className={cx(
        'flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-2 py-1.5',
        t.down ? 'border-stone-800 bg-stone-950/40 opacity-60' : t.bloodied ? 'border-rose-500/30 bg-rose-950/20' : 'border-stone-800 bg-stone-950/60',
      )}
    >
      <span className="min-w-28 flex-1 truncate text-xs font-semibold text-stone-200">{t.label}</span>
      <span className={cx('font-mono text-xs font-bold', t.down ? 'text-stone-500' : t.bloodied ? 'text-rose-300' : 'text-emerald-300')}>
        {t.current} / {t.max}
      </span>
      {t.down ? <Pill>Down</Pill> : t.bloodied && <Pill tone="rose">Bloodied</Pill>}
      <span className="flex flex-wrap items-center gap-1">
        <input
          type="number"
          min={1}
          inputMode="numeric"
          aria-label={`Amount for ${t.label}`}
          title="Enter: damage · Shift+Enter: heal"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') apply(e.shiftKey ? -1 : 1)
          }}
          className={cx(FIELD, 'w-16 px-2 py-1 text-xs')}
        />
        <button type="button" className={cx(SMALL_BUTTON, 'text-rose-200')} disabled={busy || !ok} onClick={() => apply(1)}>
          Damage
        </button>
        <button type="button" className={cx(SMALL_BUTTON, 'text-emerald-200')} disabled={busy || !ok} onClick={() => apply(-1)}>
          Heal
        </button>
        <button type="button" className={quickBtn} disabled={busy || t.down} onClick={() => onChange(5)}>
          -5
        </button>
        <button type="button" className={quickBtn} disabled={busy || t.down} onClick={() => onChange(10)}>
          -10
        </button>
        <button type="button" className={quickBtn} title="Half its current HP" disabled={busy || t.down || half === 0} onClick={() => onChange(half)}>
          ½
        </button>
        <button type="button" className={quickBtn} title="Drop to 0 HP" disabled={busy || t.down} onClick={() => onChange(t.current)}>
          Down
        </button>
      </span>
      <span className="block h-1.5 w-full overflow-hidden rounded-full bg-stone-800" aria-hidden="true">
        <span
          className={cx(
            'block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none',
            t.down ? 'bg-stone-600' : t.bloodied ? 'bg-rose-500' : 'bg-emerald-500',
          )}
          style={{ width: `${pct}%` }}
        />
      </span>
      {marks && (
        <div className="flex w-full flex-wrap items-center gap-1 pt-0.5">
          {marks.tags.map((id) => {
            const label = conditionLabel.get(id) ?? id
            return (
              <button
                key={id}
                type="button"
                disabled={busy}
                aria-label={`Remove ${label}`}
                onClick={() => marks.onToggle(id)}
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-semibold leading-4 whitespace-nowrap hover:bg-violet-500/30 disabled:cursor-default disabled:opacity-50',
                  toneClasses.violet.pill,
                )}
              >
                {label}
                <X size={11} aria-hidden="true" />
              </button>
            )
          })}
          <select
            value=""
            disabled={busy}
            aria-label={`Add a condition to ${t.label}`}
            onChange={(e) => {
              const id = e.target.value
              if (!id) return
              e.target.value = ''
              marks.onToggle(id)
            }}
            className={cx(FIELD, 'px-2 py-0.5 text-[0.6875rem] text-stone-300 disabled:opacity-50')}
          >
            <option value="">+ Condition</option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </li>
  )
}

export function HpList({
  trackers,
  busy,
  onChange,
  marks,
}: {
  trackers: Tracker[]
  busy: boolean
  onChange: (key: string, amount: number) => void
  marks?: HpMarks
}) {
  if (trackers.length === 0) return null
  return (
    <ul className="m-0 list-none flex flex-col gap-1.5 p-0">
      {trackers.map((t) => (
        <HpRow
          key={t.key}
          t={t}
          busy={busy}
          onChange={(amount) => onChange(t.key, amount)}
          marks={marks ? { tags: marks.tags[t.key] ?? [], onToggle: (id) => marks.onToggle(t.key, id) } : undefined}
        />
      ))}
    </ul>
  )
}

/** The boss's Bloodied control: follow HP (Auto), or force it on or off. */
export function BloodiedControl({
  bloodied,
  override,
  busy,
  onSet,
}: {
  bloodied: boolean
  override: boolean | null
  busy: boolean
  onSet: (value: boolean | null) => void
}) {
  const options: { label: string; value: boolean | null }[] = [
    { label: 'Auto', value: null },
    { label: 'On', value: true },
    { label: 'Off', value: false },
  ]
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-300">
      <span>
        Bloodied: <strong className={bloodied ? 'text-rose-300' : 'text-stone-100'}>{bloodied ? 'yes' : 'no'}</strong>
        <span className="text-stone-500">{override === null ? ' (from HP)' : ' (set by hand)'}</span>
      </span>
      <span className="inline-flex rounded-lg border border-stone-800 bg-stone-950/80 p-0.5" role="group" aria-label="Boss Bloodied">
        {options.map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={override === o.value}
            disabled={busy}
            onClick={() => onSet(o.value)}
            className={cx(
              'cursor-pointer rounded-md border px-2.5 py-0.5 text-[0.6875rem] font-semibold',
              override === o.value ? 'border-rose-500/40 bg-rose-500/20 text-rose-200' : 'border-transparent bg-transparent text-stone-400 hover:text-stone-200',
            )}
          >
            {o.label}
          </button>
        ))}
      </span>
    </div>
  )
}
