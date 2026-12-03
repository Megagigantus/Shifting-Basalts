// Compact HP card shown to a character's owner and the DM during a run.
// Other players and the Table display never render this card; they see only
// Bloodied / Down status pills.
import { useState } from 'react'
import { Heart } from 'lucide-react'
import { applyHpChange, currentHp, hpStatus, type MaxHpParts } from '../rules/playerHp'
import { setPlayerHp } from '../runStore'
import { Pill } from '../ui/Pill'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

interface Props {
  runId: string
  characterId: string
  parts: MaxHpParts
  stored: number | undefined
  canEdit: boolean
}

export function PlayerHpCard({ runId, characterId, parts, stored, canEdit }: Props) {
  const [input, setInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (parts.total === null) {
    return (
      <div className="flex flex-col gap-1 rounded-lg border border-stone-800 bg-stone-950/70 p-2.5">
        <div className="flex items-center gap-1.5 text-[0.6875rem] text-stone-400">
          <Heart size={12} className="shrink-0 text-stone-500" aria-hidden="true" />
          <span>Base max HP not set</span>
        </div>
        {canEdit && <p className="m-0 text-[0.6875rem] text-stone-500">Set it on the character page.</p>}
      </div>
    )
  }

  const max = parts.total
  const current = currentHp(stored, max)
  const status = hpStatus(current, max)
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0

  const breakdown: string[] = []
  if (parts.base !== null) breakdown.push(`Base ${parts.base}`)
  if (parts.track > 0) breakdown.push(`Max HP track +${parts.track}`)
  for (const b of parts.boons) {
    if (b.amount > 0) breakdown.push(`${b.name} +${b.amount}`)
  }

  const trimmed = input.trim()
  const parsed = trimmed === '' ? NaN : Number(trimmed)
  const canApply = !saving && trimmed !== '' && Number.isFinite(parsed) && parsed >= 0

  async function apply(kind: 'damage' | 'heal' | 'set') {
    if (!canApply) return
    setError(null)
    setSaving(true)
    try {
      const next = applyHpChange(current, max, { kind, amount: Math.floor(parsed) })
      await setPlayerHp(runId, characterId, next, hpStatus(next, max))
      setInput('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save HP.')
    } finally {
      setSaving(false)
    }
  }

  const barTone = status === 'down' ? 'bg-rose-500' : status === 'bloodied' ? 'bg-amber-400' : 'bg-emerald-500'

  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-stone-800 bg-stone-950/70 p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-xs font-bold text-stone-100">
          <Heart
            size={12}
            className={cx(
              'shrink-0',
              status === 'down' ? 'text-rose-400' : status === 'bloodied' ? 'text-amber-300' : 'text-emerald-400',
            )}
            aria-hidden="true"
          />
          <span>
            {current} / {max} HP
          </span>
        </div>
        {status === 'bloodied' && <Pill tone="amber">Bloodied</Pill>}
        {status === 'down' && <Pill tone="rose">Down</Pill>}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-800" aria-hidden="true">
        <div className={cx('h-full rounded-full transition-all', barTone)} style={{ width: `${pct}%` }} />
      </div>

      {breakdown.length > 0 && <p className="m-0 text-[0.6875rem] text-stone-400">{breakdown.join(' · ')}</p>}

      {canEdit && (
        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={input}
            disabled={saving}
            onChange={(e) => setInput(e.target.value)}
            placeholder="HP"
            aria-label="HP amount"
            className="box-border w-16 rounded-lg border border-stone-700 bg-stone-950 px-2 py-1 font-mono text-xs text-stone-100 placeholder:text-stone-600 focus:border-amber-500/60 focus:outline-none"
          />
          <button
            type="button"
            disabled={!canApply}
            onClick={() => apply('damage')}
            className={cx(SMALL_BUTTON, 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25')}
          >
            Damage
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => apply('heal')}
            className={cx(SMALL_BUTTON, 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25')}
          >
            Heal
          </button>
          <button type="button" disabled={!canApply} onClick={() => apply('set')} className={SMALL_BUTTON}>
            Set
          </button>
        </div>
      )}

      {error && <p className="m-0 text-[0.6875rem] text-rose-300">{error}</p>}
    </div>
  )
}
