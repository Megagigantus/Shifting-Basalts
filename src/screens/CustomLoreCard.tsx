// DM-only modal form for writing an ad-hoc whisper/vision lore card, picking
// existing lore art, checking spoiler words, and queuing it into the Lore drawer.
import { useEffect, useState } from 'react'
import { Feather } from 'lucide-react'
import { artUrl } from '../art'
import {
  bannedTermsIn,
  buildCustomCard,
  customCardProblems,
  newCustomCardId,
  type CustomCardFields,
} from '../lore/customCard'
import { EMBEDDED_LORE_DECK } from '../lore/deck'
import { saveCard } from '../lore/loreStore'
import { queueReplay } from '../lore/revealStore'
import { Modal } from '../ui/Modal'
import { FIELD, FIELD_LABEL, PRIMARY_BUTTON, QUIET_BUTTON, SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

interface ArtOption {
  id: string
  title: string
  url: string
}

const LORE_ART_OPTIONS: ArtOption[] = EMBEDDED_LORE_DECK.cards
  .flatMap((card) => {
    const url = artUrl('lore', card.id)
    return url ? [{ id: card.id, title: card.title, url }] : []
  })
  .sort((a, b) => a.title.localeCompare(b.title))

const EMPTY_FIELDS: CustomCardFields = {
  title: '',
  readAloud: '',
  push: '',
  artCardId: null,
}

/** Button + modal for queuing an ad-hoc whisper or vision into the run's Lore queue. */
export function CustomLoreCard({ runId }: { runId: string }) {
  const [open, setOpen] = useState(false)
  const [fields, setFields] = useState<CustomCardFields>(EMPTY_FIELDS)
  const [problems, setProblems] = useState<string[]>([])
  const [bannedTerms, setBannedTerms] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [addedNotice, setAddedNotice] = useState(false)

  useEffect(() => {
    if (!addedNotice) return
    const timer = setTimeout(() => setAddedNotice(false), 3000)
    return () => clearTimeout(timer)
  }, [addedNotice])

  const chosenArt = LORE_ART_OPTIONS.find((option) => option.id === fields.artCardId) ?? null

  function updateField<K extends keyof CustomCardFields>(key: K, value: CustomCardFields[K]) {
    setFields((prev) => ({ ...prev, [key]: value }))
    setConfirmed(false)
    setBannedTerms([])
    setProblems([])
    setError(null)
  }

  function handleOpen() {
    setAddedNotice(false)
    setProblems([])
    setBannedTerms([])
    setError(null)
    setOpen(true)
  }

  function handleClose() {
    if (sending) return
    setOpen(false)
  }

  async function submit(allowBanned = confirmed) {
    if (sending) return
    setProblems([])
    setError(null)

    const nextProblems = customCardProblems(fields)
    if (nextProblems.length > 0) {
      setProblems(nextProblems)
      return
    }

    const card = buildCustomCard(fields, newCustomCardId())
    if (!allowBanned) {
      const hits = bannedTermsIn(card)
      if (hits.length > 0) {
        setBannedTerms(Array.from(new Set(hits.map((hit) => hit.term))))
        return
      }
    }

    setSending(true)
    try {
      const saveErrors = await saveCard(card, { allowBannedTerms: allowBanned })
      if (saveErrors.length > 0) {
        setProblems(saveErrors)
        return
      }
      await queueReplay(runId, card.id)
      setFields(EMPTY_FIELDS)
      setProblems([])
      setBannedTerms([])
      setConfirmed(false)
      setError(null)
      setOpen(false)
      setAddedNotice(true)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not add custom lore card.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={handleOpen} className={SMALL_BUTTON}>
        <Feather size={12} aria-hidden="true" />
        Custom lore card
      </button>

      {addedNotice && (
        <span role="status" className="text-xs font-semibold text-emerald-300">
          Added to your Lore queue
        </span>
      )}

      {open && (
        <Modal title="Send a custom lore card" onClose={handleClose}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
            className="flex flex-col gap-3"
          >
            <label className={FIELD_LABEL}>
              <span>Title</span>
              <input
                type="text"
                value={fields.title}
                disabled={sending}
                onChange={(e) => updateField('title', e.target.value)}
                className={cx(FIELD, 'w-full')}
              />
            </label>

            <label className={FIELD_LABEL}>
              <span className="flex items-baseline justify-between gap-2">
                <span>Read aloud</span>
                <span className="font-normal text-stone-400">Players see this</span>
              </span>
              <textarea
                rows={4}
                value={fields.readAloud}
                disabled={sending}
                onChange={(e) => updateField('readAloud', e.target.value)}
                className={cx(FIELD, 'w-full resize-y font-sans')}
              />
            </label>

            <label className={FIELD_LABEL}>
              <span className="flex items-baseline justify-between gap-2">
                <span>Push line</span>
                <span className="font-normal text-stone-400">Shown when you choose More</span>
              </span>
              <textarea
                rows={2}
                value={fields.push}
                disabled={sending}
                onChange={(e) => updateField('push', e.target.value)}
                className={cx(FIELD, 'w-full resize-y font-sans')}
              />
            </label>

            <label className={FIELD_LABEL}>
              <span>Picture</span>
              <select
                value={fields.artCardId ?? ''}
                disabled={sending}
                onChange={(e) => updateField('artCardId', e.target.value || null)}
                className={cx(FIELD, 'w-full')}
              >
                <option value="">No picture</option>
                {LORE_ART_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.title}
                  </option>
                ))}
              </select>
            </label>

            {chosenArt && (
              <div className="flex items-center gap-2.5 rounded-lg border border-stone-800 bg-stone-950/70 p-2">
                <img
                  src={chosenArt.url}
                  alt={chosenArt.title}
                  className="h-14 w-24 shrink-0 rounded border border-stone-700 bg-stone-950 object-cover"
                />
                <span className="text-xs text-stone-300">{chosenArt.title}</span>
              </div>
            )}

            {problems.length > 0 && (
              <ul role="alert" className="m-0 flex list-disc flex-col gap-0.5 pl-5 text-xs text-rose-300">
                {problems.map((problem, index) => (
                  <li key={`${index}:${problem}`}>{problem}</li>
                ))}
              </ul>
            )}

            {bannedTerms.length > 0 && !confirmed && (
              <div
                role="alert"
                className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
              >
                <p className="m-0">These words are on your spoiler list: {bannedTerms.join(', ')}</p>
                <div>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setConfirmed(true)
                      void submit(true)
                    }}
                    className={cx(
                      QUIET_BUTTON,
                      'border-amber-500/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30',
                    )}
                  >
                    Send anyway
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p role="alert" className="m-0 text-xs text-rose-300">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button type="submit" disabled={sending} className={PRIMARY_BUTTON}>
                {sending ? 'Sending…' : 'Add to Lore queue'}
              </button>
              <button type="button" disabled={sending} onClick={handleClose} className={QUIET_BUTTON}>
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
