// Full-screen DM-controlled presentation overlays for the Table display (TV):
// a dark misty curtain (z-[95]) and a pushed-art showcase (z-[90]), both kept
// below the shared Lightbox (z-[100]).
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { artUrl } from '../art'
import type { TableArt, TableStage } from '../model/run'
import { cx } from '../ui/tone'

const LOGO_BANNER = artUrl('logo', 'logo-banner')

/**
 * Renders the Table display curtain and pushed-art overlays.
 * The curtain stays mounted so opacity transitions play smoothly in both directions;
 * the art overlay mounts keyed by `src` so each new image fades and scales in.
 */
export function TableStageOverlay({ stage, onExit }: { stage: TableStage; onExit?: () => void }) {
  return (
    <>
      {stage.art && <ArtOverlay key={stage.art.src} art={stage.art} hiddenByCurtain={stage.curtain} />}

      {onExit && (stage.curtain || stage.art) && (
        <button
          type="button"
          onClick={onExit}
          className="fixed right-3 top-3 z-[96] cursor-pointer rounded-lg border border-stone-700 bg-stone-900/90 px-2.5 py-1 text-xs text-stone-300 opacity-0 transition-opacity hover:opacity-100 focus:opacity-100"
        >
          Exit table display
        </button>
      )}

      <div
        aria-hidden={!stage.curtain || undefined}
        className={cx(
          'fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-stone-950 p-6 transition-opacity duration-700 motion-reduce:transition-none',
          stage.curtain ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-[pulse_6s_ease-in-out_infinite] motion-reduce:animate-none"
          style={{
            background:
              'radial-gradient(ellipse 70% 60% at 50% 45%, rgba(87, 83, 78, 0.28) 0%, rgba(41, 37, 36, 0.16) 45%, rgba(12, 10, 9, 0) 75%)',
          }}
        />

        {LOGO_BANNER ? (
          <img
            src={LOGO_BANNER}
            alt="The Shifting Basalts"
            className="relative block w-full max-w-[min(60vw,48rem)] rounded-2xl shadow-2xl shadow-black/60"
          />
        ) : (
          <p className="relative m-0 text-center font-display text-4xl font-bold tracking-wide text-amber-300 drop-shadow-lg sm:text-5xl">
            The Shifting Basalts
          </p>
        )}
      </div>
    </>
  )
}

/** Full-screen DM-pushed art overlay for players' devices when "No TV tonight" is on. */
export function PlayerStageArt({ art, onClose }: { art: TableArt; onClose: () => void }) {
  return <ArtOverlay key={art.src} art={art} onClose={onClose} />
}

function ArtOverlay({
  art,
  hiddenByCurtain = false,
  onClose,
}: {
  art: TableArt
  hiddenByCurtain?: boolean
  onClose?: () => void
}) {
  const [visible, setVisible] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const frame = requestAnimationFrame(() => setVisible(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  const closable = Boolean(onClose)
  useEffect(() => {
    if (!closable) return
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closable])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={art.title}
      aria-hidden={hiddenByCurtain || undefined}
      className={cx(
        'fixed inset-0 z-[90] flex items-center justify-center bg-black/90 p-6 backdrop-blur-sm transition-opacity duration-500 motion-reduce:transition-none',
        visible ? 'opacity-100' : 'opacity-0',
      )}
    >
      {onClose && (
        <button
          ref={closeRef}
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="box-border fixed right-3 top-3 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-stone-600/80 bg-stone-950/80 p-2 text-stone-200 backdrop-blur-sm transition-colors hover:bg-stone-800 hover:text-white"
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      <figure
        className={cx(
          'm-0 flex max-w-[90vw] flex-col items-center gap-3 transition duration-500 motion-reduce:transition-none',
          visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0',
        )}
      >
        <img
          src={art.src}
          alt={art.title}
          className="block max-h-[78vh] max-w-[90vw] rounded-xl border border-stone-800 bg-stone-950/60 object-contain shadow-2xl shadow-black/80"
        />
        <figcaption className="flex flex-col items-center gap-1 text-center">
          <h2 className="m-0 font-display text-2xl font-bold tracking-wide text-amber-300 sm:text-3xl">
            {art.title}
          </h2>
          {art.subtitle && (
            <p className="m-0 text-sm text-stone-400 sm:text-base">{art.subtitle}</p>
          )}
        </figcaption>
      </figure>
    </div>
  )
}
