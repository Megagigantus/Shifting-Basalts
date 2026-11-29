// DM-only "Fix mistakes" pop-up on the character hub: between-run corrections
// to banked currencies, lockout, deepest floor, stat tracks, upgrades and loot.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Wrench } from 'lucide-react'
import { saveDmFix } from '../characterStore'
import type { Character } from '../model/character'
import {
  fixNumber,
  fixTrackDevotions,
  fixUpgradeRank,
  grantLoot,
  grantOptions,
  removeLoot,
  setRelicState,
  type DmFix,
  type DmNumberField,
} from '../rules/dmFix'
import { itemName, rarityName, type ItemKind, type Rarity } from '../rules/loot'
import { LAST_FLOOR } from '../rules/run'
import { devotionsForRank, MAX_RANK, rankProgress, STAT_TRACKS } from '../rules/statTracks'
import { UPGRADES } from '../rules/upgrades'
import { ConfirmButton } from '../ui/ConfirmButton'
import { Modal } from '../ui/Modal'
import { SectionLabel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { FIELD, FIELD_LABEL, PRIMARY_BUTTON, SMALL_BUTTON, WELL } from '../ui/styles'
import { cx, type Tone } from '../ui/tone'

const NUMBER_FIELDS: { field: DmNumberField; label: string; max?: number }[] = [
  { field: 'bankedQuantumBasalts', label: 'Quantum Basalts' },
  { field: 'bankedDevotions', label: 'Devotions' },
  { field: 'lockoutDays', label: 'Lockout days' },
  { field: 'deepestFloor', label: 'Deepest floor', max: LAST_FLOOR },
]

const ITEM_KINDS: { id: ItemKind; label: string }[] = [
  { id: 'trinket', label: 'Trinket' },
  { id: 'consumable', label: 'Consumable' },
  { id: 'gear', label: 'Gear' },
  { id: 'wondrous', label: 'Wondrous' },
  { id: 'trophy', label: 'Trophy' },
  { id: 'relic', label: 'Relic' },
]

const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'very-rare', 'legendary']

const RARITY_TONES: Record<Rarity, Tone> = {
  common: 'stone',
  uncommon: 'emerald',
  rare: 'sky',
  'very-rare': 'purple',
  legendary: 'amber',
}

const MAX_TRACK_DEVOTIONS = devotionsForRank(MAX_RANK)

interface DraftNumberFieldProps {
  label: string
  inlineLabel?: string
  savedValue: number
  max?: number
  busy: boolean
  onSave: (value: number) => void
}

/** Local number draft that re-syncs when keyed on `savedValue`, paired with a Save button. */
function DraftNumberField({ label, inlineLabel, savedValue, max, busy, onSave }: DraftNumberFieldProps) {
  const [draft, setDraft] = useState(String(savedValue))
  const parsed = Number(draft)
  const canSave = draft.trim() !== '' && Number.isFinite(parsed) && parsed !== savedValue

  return (
    <>
      <label className={FIELD_LABEL}>
        <span>{inlineLabel ?? label}</span>
        <input
          type="number"
          min={0}
          max={max}
          step={1}
          value={draft}
          disabled={busy}
          aria-label={inlineLabel ? label : undefined}
          onChange={(e) => setDraft(e.target.value)}
          className={cx(FIELD, 'w-28 py-1.5')}
        />
      </label>
      <button
        type="button"
        disabled={busy || !canSave}
        onClick={() => onSave(parsed)}
        className={cx(SMALL_BUTTON, 'self-end')}
      >
        Save
      </button>
    </>
  )
}

function DmFixPanel({ character }: { character: Character }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [kind, setKind] = useState<ItemKind>('trinket')
  const [itemRef, setItemRef] = useState('')
  const [rarity, setRarity] = useState<Rarity>('common')
  const [relicState, setRelicStateChoice] = useState<'dormant' | 'woken'>('dormant')

  const options = useMemo(() => grantOptions(kind), [kind])
  const chosenOption = options.find((o) => o.ref === itemRef) ?? null
  const loot = character.loot ?? []

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) clearTimeout(savedTimerRef.current)
    }
  }, [])

  async function runFix(buildFix: () => DmFix, onSuccess?: () => void) {
    if (busy) return
    setError(null)
    setSaved(false)
    if (savedTimerRef.current !== null) {
      clearTimeout(savedTimerRef.current)
      savedTimerRef.current = null
    }
    setBusy(true)
    try {
      const fix = buildFix()
      await saveDmFix(character.id, fix)
      onSuccess?.()
      setSaved(true)
      savedTimerRef.current = setTimeout(() => {
        setSaved(false)
        savedTimerRef.current = null
      }, 2000)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="m-0 text-xs text-stone-300">
          Corrections for mistakes. Nothing is charged, and players see the result right away.
        </p>
        {character.activeRunId && (
          <p className="m-0 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100">
            This character is in a run. Fixes apply now; the run&apos;s own rewards still add on when it ends.
          </p>
        )}
        {error && (
          <p role="alert" className="m-0 text-xs text-rose-300">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" className="m-0 text-xs font-semibold text-emerald-300">
            Saved
          </p>
        )}
      </div>

      <section className={cx(WELL, 'flex flex-col gap-2.5')}>
        <SectionLabel>Bank and status</SectionLabel>
        {NUMBER_FIELDS.map(({ field, label, max }) => {
          const savedValue = character[field] ?? 0
          return (
            <div key={field} className="flex flex-wrap items-center gap-2">
              <DraftNumberField
                key={savedValue}
                label={label}
                savedValue={savedValue}
                max={max}
                busy={busy}
                onSave={(value) => void runFix(() => fixNumber(field, value))}
              />
            </div>
          )
        })}
      </section>

      <section className={cx(WELL, 'flex flex-col gap-2.5')}>
        <SectionLabel>Stat tracks</SectionLabel>
        {STAT_TRACKS.map((track) => {
          const invested = character.trackDevotions?.[track.id] ?? 0
          const { rank } = rankProgress(invested)
          return (
            <div key={track.id} className="flex flex-wrap items-center gap-2">
              <div className="mr-auto flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-stone-200">{track.name}</span>
                <Pill tone="indigo" mono>
                  Rank {rank}
                </Pill>
              </div>
              <DraftNumberField
                key={invested}
                label={`${track.name} Devotions`}
                inlineLabel="Devotions"
                savedValue={invested}
                max={MAX_TRACK_DEVOTIONS}
                busy={busy}
                onSave={(value) => void runFix(() => fixTrackDevotions(character, track.id, value))}
              />
            </div>
          )
        })}
      </section>

      <section className={cx(WELL, 'flex flex-col gap-2.5')}>
        <SectionLabel>Upgrades</SectionLabel>
        {UPGRADES.map((u) => {
          const owned = character.upgrades?.[u.id] ?? 0
          return (
            <div key={u.id} className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-xs font-semibold text-stone-200">{u.name}</span>
              <select
                aria-label={u.name}
                value={owned}
                disabled={busy}
                onChange={(e) => void runFix(() => fixUpgradeRank(character, u.id, Number(e.target.value)))}
                className={cx(FIELD, 'py-1.5')}
              >
                <option value={0}>Not owned</option>
                {u.costs.map((_, idx) => {
                  const rank = idx + 1
                  return (
                    <option key={rank} value={rank}>
                      {u.costs.length === 1 ? 'Owned' : `Rank ${rank}`}
                    </option>
                  )
                })}
              </select>
            </div>
          )
        })}
      </section>

      <section className={cx(WELL, 'flex flex-col gap-3')}>
        <SectionLabel>Loot</SectionLabel>
        {loot.length === 0 ? (
          <p className="m-0 text-xs text-stone-500">No loot yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {loot.map((item) => {
              const currentState = item.relicState ?? 'dormant'
              const name = itemName(item)
              return (
                <li
                  key={`${item.runId}-${item.uid}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-800 bg-stone-900/60 px-2.5 py-2"
                >
                  <span className="mr-auto text-xs font-semibold text-stone-100">{name}</span>
                  {item.rarity && <Pill tone={RARITY_TONES[item.rarity]}>{rarityName(item.rarity)}</Pill>}
                  {item.source === 'dm' && <Pill tone="stone">DM granted</Pill>}
                  {item.kind === 'relic' && (
                    <span className="inline-flex items-center gap-1" role="group" aria-label={`${name} state`}>
                      <button
                        type="button"
                        aria-pressed={currentState === 'dormant'}
                        disabled={busy}
                        onClick={() => void runFix(() => setRelicState(character, item.uid, 'dormant'))}
                        className={cx(
                          SMALL_BUTTON,
                          currentState === 'dormant' && 'border-fuchsia-500/40 bg-fuchsia-500/20 text-fuchsia-200',
                        )}
                      >
                        Dormant
                      </button>
                      <button
                        type="button"
                        aria-pressed={currentState === 'woken'}
                        disabled={busy}
                        onClick={() => void runFix(() => setRelicState(character, item.uid, 'woken'))}
                        className={cx(
                          SMALL_BUTTON,
                          currentState === 'woken' && 'border-amber-500/40 bg-amber-500/20 text-amber-200',
                        )}
                      >
                        Awoken
                      </button>
                    </span>
                  )}
                  <ConfirmButton
                    disabled={busy}
                    confirmLabel="Remove item"
                    onConfirm={() => void runFix(() => removeLoot(character, item.uid))}
                  >
                    Remove
                  </ConfirmButton>
                </li>
              )
            })}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void runFix(
              () =>
                grantLoot(
                  character,
                  { kind, ref: itemRef },
                  {
                    ...(chosenOption?.needsRarity ? { rarity } : {}),
                    ...(kind === 'relic' ? { relicState } : {}),
                  },
                ),
              () => setItemRef(''),
            )
          }}
          className="flex flex-col gap-2 border-t border-stone-800 pt-2.5"
        >
          <SectionLabel>Give an item</SectionLabel>
          <div className="flex flex-wrap items-center gap-2">
            <label className={FIELD_LABEL}>
              <span>Kind</span>
              <select
                value={kind}
                disabled={busy}
                onChange={(e) => {
                  setKind(e.target.value as ItemKind)
                  setItemRef('')
                }}
                className={cx(FIELD, 'py-1.5')}
              >
                {ITEM_KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>

            <label className={cx(FIELD_LABEL, 'min-w-[10rem] flex-1')}>
              <span>Item</span>
              <select
                value={itemRef}
                disabled={busy}
                onChange={(e) => setItemRef(e.target.value)}
                className={cx(FIELD, 'w-full py-1.5')}
              >
                <option value="">Choose an item…</option>
                {options.map((opt) => (
                  <option key={opt.ref} value={opt.ref}>
                    {opt.name}
                  </option>
                ))}
              </select>
            </label>

            {chosenOption?.needsRarity && (
              <label className={FIELD_LABEL}>
                <span>Rarity</span>
                <select
                  value={rarity}
                  disabled={busy}
                  onChange={(e) => setRarity(e.target.value as Rarity)}
                  className={cx(FIELD, 'py-1.5')}
                >
                  {RARITIES.map((r) => (
                    <option key={r} value={r}>
                      {rarityName(r)}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {kind === 'relic' && (
              <label className={FIELD_LABEL}>
                <span>State</span>
                <select
                  value={relicState}
                  disabled={busy}
                  onChange={(e) => setRelicStateChoice(e.target.value as 'dormant' | 'woken')}
                  className={cx(FIELD, 'py-1.5')}
                >
                  <option value="dormant">Dormant</option>
                  <option value="woken">Awoken</option>
                </select>
              </label>
            )}

            <button type="submit" disabled={busy || !itemRef} className={cx(PRIMARY_BUTTON, 'self-end')}>
              Give item
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

/** DM-only button on the character hub that opens the "Fix mistakes" modal. */
export function DmFixButton({ character }: { character: Character }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={SMALL_BUTTON}>
        <Wrench size={12} aria-hidden="true" />
        Fix mistakes
      </button>
      {open && (
        <Modal title={`Fix mistakes: ${character.name}`} onClose={() => setOpen(false)} wide>
          <DmFixPanel character={character} />
        </Modal>
      )}
    </>
  )
}
