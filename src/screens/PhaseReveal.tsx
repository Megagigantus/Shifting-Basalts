// Players & Table TV: a one-time full-screen look at a boss's phase 2 portrait
// and the name of its new phase, the first time the boss is Bloodied. Closes
// with a tap or after a few seconds. The browser remembers it was seen, per run
// and boss (if storage is blocked, it just shows again next time).
import { useEffect, useState } from 'react'
import { bossOf } from '../rules/bosses'
import { artUrl, phase2ArtId } from '../art'
import { usePrefersReducedMotion } from '../moments/device'
import { cx } from '../ui/tone'

const seenKey = (runId: string, bossId: string) => `phase-reveal:${runId}:${bossId}`

const CRACK_PATHS = [
  'M 49 51 L 34 42 L 19 27 L 23 16 L 14 0',
  'M 49 51 L 62 43 L 77 31 L 72 20 L 85 5',
  'M 49 51 L 41 53 L 28 59 L 17 50 L 0 56',
  'M 49 51 L 44 62 L 30 72 L 36 82 L 28 100',
  'M 49 51 L 61 58 L 75 71 L 83 62 L 100 69',
] as const

function wasSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function markSeen(key: string) {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Storage blocked: the reveal may show again, which is harmless.
  }
}

/** The phase 2 name from the boss's specials, e.g. "The Gate Opens". */
function phaseName(bossId: string): string | null {
  const special = (bossOf(bossId).specials ?? []).find((s) => /phase 2/i.test(s.name))
  return special ? special.name.replace(/\s*\(.*\)\s*$/, '') : null
}

export function PhaseReveal({ runId, bossId, bloodied }: { runId: string; bossId: string; bloodied: boolean }) {
  const key = seenKey(runId, bossId)
  const art = artUrl('bosses', phase2ArtId(bossId))
  const [closed, setClosed] = useState(() => wasSeen(key))
  const [entered, setEntered] = useState(false)
  const [cracksSettled, setCracksSettled] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  const open = bloodied && Boolean(art) && !closed

  useEffect(() => {
    if (!open) return
    markSeen(key)
    const timer = setTimeout(() => setClosed(true), 7000)
    return () => clearTimeout(timer)
  }, [open, key])

  useEffect(() => {
    if (!open || reducedMotion) return
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true))
    })
    const fadeTimer = setTimeout(() => setCracksSettled(true), 750)
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      clearTimeout(fadeTimer)
      setEntered(false)
      setCracksSettled(false)
    }
  }, [open, reducedMotion])

  if (!open) return null
  const boss = bossOf(bossId)
  const phase = phaseName(bossId) ?? 'Phase 2'
  const isEntered = entered || reducedMotion
  const isSettled = cracksSettled || reducedMotion

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${boss.name}: phase 2`}
      onClick={() => setClosed(true)}
      className="fixed inset-0 z-[80] flex cursor-pointer select-none flex-col items-center justify-center overflow-hidden p-4 sm:p-8"
    >
      <div
        aria-hidden="true"
        className={cx(
          'pointer-events-none fixed inset-0 bg-stone-950/95 transition-opacity duration-500 ease-out motion-reduce:opacity-100 motion-reduce:transition-none',
          isEntered ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          backgroundImage:
            'radial-gradient(ellipse at center, rgba(60, 14, 24, 0.38) 0%, rgba(10, 8, 12, 0.88) 58%, rgba(0, 0, 0, 1) 100%)',
        }}
      />

      <div
        aria-hidden="true"
        className={cx(
          'pointer-events-none fixed inset-0 z-20 bg-white transition-opacity duration-[600ms] ease-out motion-reduce:hidden',
          isEntered ? 'opacity-0' : 'opacity-[0.85]',
        )}
      />

      <figure className="relative z-10 m-0 flex max-w-full flex-col items-center text-center">
        <div
          className={cx(
            'relative overflow-hidden rounded-2xl border border-rose-500/40 bg-stone-950 shadow-[0_0_50px_rgba(225,29,72,0.45)] transition-opacity duration-300 ease-out motion-reduce:opacity-100 motion-reduce:transition-none',
            isEntered ? 'opacity-100' : 'opacity-0',
          )}
        >
          <img
            src={art!}
            alt={`${boss.name}, phase 2`}
            className={cx(
              'block h-auto max-h-[62vh] w-auto max-w-[min(90vw,40rem)] object-contain transition-transform duration-[6000ms] ease-out motion-reduce:scale-100 motion-reduce:transition-none',
              isEntered ? 'scale-100' : 'scale-[1.06]',
            )}
          />
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            className={cx(
              'pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-1000 ease-out motion-reduce:opacity-40 motion-reduce:transition-none',
              isSettled ? 'opacity-40' : 'opacity-95',
            )}
          >
            {CRACK_PATHS.map((d) => (
              <g key={d}>
                <path
                  d={d}
                  fill="none"
                  stroke="#fb7185"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  pathLength={100}
                  strokeDasharray={100}
                  strokeDashoffset={isEntered ? 0 : 100}
                  style={{
                    transition: reducedMotion ? 'none' : 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <path
                  d={d}
                  fill="none"
                  stroke="#fff1f2"
                  strokeWidth={1.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                  pathLength={100}
                  strokeDasharray={100}
                  strokeDashoffset={isEntered ? 0 : 100}
                  style={{
                    transition: reducedMotion ? 'none' : 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
              </g>
            ))}
          </svg>
        </div>

        <figcaption
          className={cx(
            'mt-5 flex flex-col items-center gap-1.5 transition-all duration-700 delay-150 ease-out motion-reduce:translate-y-0 motion-reduce:opacity-100 motion-reduce:transition-none',
            isEntered ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
          )}
        >
          <h2 className="m-0 font-display text-3xl font-bold tracking-wide text-stone-100 drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)] sm:text-5xl">
            {boss.name}
          </h2>
          <p className="m-0 text-sm font-semibold uppercase tracking-wide text-rose-400 sm:text-base">{phase}</p>
          <p className="m-0 mt-2 text-xs text-stone-400">Tap to close</p>
        </figcaption>
      </figure>
    </div>
  )
}
