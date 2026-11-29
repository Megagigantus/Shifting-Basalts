// One shared viewer for enlarged art. Any screen calls
//   const showArt = useLightbox()
//   showArt({ src, title, ... })
// and the picture opens over the page. Esc, the X button or a click outside
// the picture closes it. A boss can pass a second picture (e.g. its part art
// or phase 2) and the viewer shows a toggle between the two.
//
// Callers decide visibility: only pass pictures and text the viewer may see.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { MonitorUp, X } from 'lucide-react'
import {
  LightboxContext,
  LightboxTableContext,
  type LightboxArt,
  type ShowOnTable,
} from './lightboxContext'
import { cx } from './tone'
import { useDialog, useEntered } from './useDialog'

type TvStatus = 'idle' | 'sending' | 'sent' | 'error'

export function LightboxProvider({ children }: { children: ReactNode }) {
  const [art, setArt] = useState<LightboxArt | null>(null)
  const [onShowOnTable, setOnShowOnTable] = useState<ShowOnTable | null>(null)
  const open = useCallback((next: LightboxArt) => setArt(next), [])
  // Wrap in a functional updater so React stores the handler instead of calling it.
  const registerShowOnTable = useCallback((handler: ShowOnTable | null) => {
    setOnShowOnTable(() => handler)
  }, [])

  return (
    <LightboxContext.Provider value={open}>
      <LightboxTableContext.Provider value={registerShowOnTable}>
        {children}
        {art && <LightboxView art={art} onClose={() => setArt(null)} onShowOnTable={onShowOnTable} />}
      </LightboxTableContext.Provider>
    </LightboxContext.Provider>
  )
}

function LightboxView({
  art,
  onClose,
  onShowOnTable,
}: {
  art: LightboxArt
  onClose: () => void
  onShowOnTable: ShowOnTable | null
}) {
  const [showAlternate, setShowAlternate] = useState(false)
  const [tvStatus, setTvStatus] = useState<TvStatus>('idle')
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const mountedRef = useRef(true)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useDialog(dialogRef, onClose, closeRef)
  const entered = useEntered()

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    }
  }, [])

  const showingAlternate = Boolean(showAlternate && art.alternate)
  const src = showingAlternate && art.alternate ? art.alternate.src : art.src
  const tableTitle = showingAlternate && art.alternate ? `${art.title} · ${art.alternate.label}` : art.title
  const toggleButton = 'rounded-md px-2.5 py-1 text-xs font-semibold border cursor-pointer'

  function switchPicture(nextAlternate: boolean) {
    setShowAlternate(nextAlternate)
    if (tvStatus !== 'sending') {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current)
        timerRef.current = null
      }
      setTvStatus('idle')
    }
  }

  async function handleShowOnTable() {
    if (!onShowOnTable || tvStatus === 'sending') return
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setTvStatus('sending')
    try {
      await onShowOnTable({ src, title: tableTitle, subtitle: art.subtitle ?? null })
      if (!mountedRef.current) return
      setTvStatus('sent')
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        if (mountedRef.current) setTvStatus('idle')
      }, 2000)
    } catch {
      if (!mountedRef.current) return
      setTvStatus('error')
    }
  }

  const toPlayers = Boolean(onShowOnTable?.toPlayers)
  const tvLabel =
    tvStatus === 'sending'
      ? 'Sending…'
      : tvStatus === 'sent'
        ? toPlayers
          ? "On players' screens"
          : 'On the TV'
        : tvStatus === 'error'
          ? "Couldn't send"
          : toPlayers
            ? 'Show to players'
            : 'Show on TV'

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={art.title}
      className={cx(
        'fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none',
        entered ? 'opacity-100' : 'opacity-0',
      )}
      onClick={onClose}
    >
      <div
        className={cx(
          'relative box-border flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-stone-700 bg-stone-900 text-stone-100 shadow-2xl transition duration-200 motion-reduce:transition-none',
          entered ? 'opacity-100 scale-100' : 'opacity-0 scale-95',
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-2 top-2 z-10 rounded-full border border-stone-700 bg-stone-950/80 p-1.5 text-stone-200 hover:bg-stone-800 cursor-pointer"
        >
          <X size={16} />
        </button>
        <img src={src} alt={art.title} className="max-h-[70vh] w-full bg-stone-950 object-contain" />
        <div className="flex flex-col gap-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-base font-bold text-amber-300">{art.title}</h2>
              {art.subtitle && <p className="m-0 text-xs text-stone-400">{art.subtitle}</p>}
            </div>
            {(art.alternate || onShowOnTable) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {art.alternate && (
                  <div className="flex gap-1.5" role="group" aria-label="Which picture">
                    <button
                      type="button"
                      aria-pressed={!showAlternate}
                      onClick={() => switchPicture(false)}
                      className={cx(toggleButton, !showAlternate ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : 'border-stone-700 bg-stone-800 text-stone-300')}
                    >
                      {art.primaryLabel ?? 'Main'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={showAlternate}
                      onClick={() => switchPicture(true)}
                      className={cx(toggleButton, showAlternate ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : 'border-stone-700 bg-stone-800 text-stone-300')}
                    >
                      {art.alternate.label}
                    </button>
                  </div>
                )}
                {onShowOnTable && (
                  <button
                    type="button"
                    disabled={tvStatus === 'sending'}
                    onClick={() => void handleShowOnTable()}
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default disabled:opacity-60',
                      tvStatus === 'error'
                        ? 'border-rose-500/40 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : tvStatus === 'sent'
                          ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
                          : 'border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700',
                    )}
                  >
                    <MonitorUp size={13} aria-hidden="true" />
                    {tvLabel}
                  </button>
                )}
              </div>
            )}
          </div>
          {art.description && <p className="m-0 text-sm text-stone-300">{art.description}</p>}
        </div>
      </div>
    </div>
  )
}
