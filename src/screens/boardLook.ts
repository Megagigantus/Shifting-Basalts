// Shared look helpers for the room banner and the battle map board, kept out of
// the component files so instant reload keeps working.
import type { CSSProperties } from 'react'

/**
 * A wash over the banner or board so the lighting shows. Flickering uses the
 * room-flicker animation from index.css.
 */
export const LIGHT_TINT: Record<string, CSSProperties> = {
  'dim-seam-light': { background: 'rgb(10 10 20 / 0.45)' },
  'golden-light': { background: 'linear-gradient(to top, rgb(230 170 60 / 0.35), transparent 70%)' },
  flickering: { background: 'rgb(10 10 20 / 0.55)' },
  'magical-darkness': {
    background:
      'radial-gradient(circle at 25% 35%, rgb(0 0 0 / 0.85) 0 18%, transparent 30%), radial-gradient(circle at 70% 65%, rgb(0 0 0 / 0.85) 0 15%, transparent 27%)',
  },
}

export const lightFlickerClass = (lighting: string) =>
  lighting === 'flickering' ? 'animate-[room-flicker_3s_steps(2,jump-none)_infinite] motion-reduce:animate-none' : ''

/** Zero-based column index to spreadsheet-style label: 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function columnLabel(i: number): string {
  if (i < 0) return ''
  let n = i
  let out = ''
  do {
    out = String.fromCharCode(65 + (n % 26)) + out
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return out
}
