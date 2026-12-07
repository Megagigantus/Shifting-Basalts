// Deterministic lintel inscription selection, rune layout, and distance-field mask.
// Pure TypeScript (no three, no trig); units: glyph-grid units for layout, texels for mask.
import inscriptionsData from '../../data/lintel-inscriptions.json'
import runeAlphabetData from '../../data/rune-alphabet.json'

/** One straight rune stroke [x0, y0, x1, y1] in integer glyph-grid coordinates (y up). */
export type RuneStroke = [number, number, number, number]

/** Carved rune alphabet loaded from src/data/rune-alphabet.json. */
export interface RuneAlphabet {
  cell: [number, number]
  advance: number
  spaceAdvance: number
  glyphs: Record<string, RuneStroke[]>
}

/** Doorway lintel prayer lines loaded from src/data/lintel-inscriptions.json. */
export interface LintelInscriptions {
  lines: string[]
}

/** One laid-out line segment in glyph-grid units. */
export interface RuneSegment {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** Laid-out stroke segments and bounding dimensions in glyph-grid units. */
export interface RuneLayout {
  segments: RuneSegment[]
  width: number
  height: number
}

/** Parsed rune alphabet from src/data/rune-alphabet.json. */
export const RUNES: RuneAlphabet = runeAlphabetData as unknown as RuneAlphabet

/** Parsed lintel inscription lines from src/data/lintel-inscriptions.json. */
export const INSCRIPTIONS: LintelInscriptions = inscriptionsData as unknown as LintelInscriptions

/** Deterministically picks a lintel inscription line from room seed and exit index. */
export function inscriptionFor(seed: number, exit: number): string {
  const lines = INSCRIPTIONS.lines
  if (lines.length === 0) return ''
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(exit | 0, 0x85ebca77)) | 0
  h = Math.imul(h ^ (h >>> 16), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39)
  const idx = ((h ^ (h >>> 16)) >>> 0) % lines.length
  return lines[idx]
}

/**
 * Lays out rune glyph strokes left to right in glyph-grid units.
 * Unknown characters are skipped; width is total advance minus the trailing gap.
 */
export function runeLayout(text: string): RuneLayout {
  const [cellW, cellH] = RUNES.cell
  const gap = Math.max(0, RUNES.advance - cellW)
  const segments: RuneSegment[] = []
  let cursor = 0

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === ' ') {
      cursor += RUNES.spaceAdvance
      continue
    }
    if (!Object.hasOwn(RUNES.glyphs, ch)) continue
    const strokes = RUNES.glyphs[ch]
    for (let si = 0; si < strokes.length; si++) {
      const [x0, y0, x1, y1] = strokes[si]
      segments.push({
        x0: cursor + x0,
        y0,
        x1: cursor + x1,
        y1,
      })
    }
    cursor += RUNES.advance
  }

  const width = cursor > 0 ? Math.max(0, cursor - gap) : 0
  return { segments, width, height: cellH }
}

/**
 * Rasterizes the text layout centred and uniformly scaled into a width x height
 * single-channel distance mask (row 0 at the top). Values encode distance from
 * the texel centre to the nearest stroke in units of text height: 0 on the
 * centreline and 255 at 2 * stroke or farther.
 */
export function runeMask(
  text: string,
  width: number,
  height: number,
  stroke = 0.09,
  margin = 0.06,
): Uint8Array {
  const w = Math.floor(width)
  const h = Math.floor(height)
  if (w <= 0 || h <= 0) return new Uint8Array(0)

  const data = new Uint8Array(w * h)
  data.fill(255)

  const layout = runeLayout(text)
  if (layout.segments.length === 0 || layout.width <= 0 || layout.height <= 0 || stroke <= 0) {
    return data
  }

  const pad = margin * Math.min(w, h)
  const availW = w - 2 * pad
  const availH = h - 2 * pad
  if (availW <= 0 || availH <= 0) return data

  const scale = Math.min(availW / layout.width, availH / layout.height)
  const scaledW = layout.width * scale
  const scaledH = layout.height * scale
  const offsetX = (w - scaledW) * 0.5
  const offsetY = (h - scaledH) * 0.5

  const cutoff = 2 * stroke
  const maxDistTex = cutoff * scaledH

  for (let si = 0; si < layout.segments.length; si++) {
    const seg = layout.segments[si]
    const ax = offsetX + seg.x0 * scale
    const ay = offsetY + (layout.height - seg.y0) * scale
    const bx = offsetX + seg.x1 * scale
    const by = offsetY + (layout.height - seg.y1) * scale

    const ix0 = Math.max(0, Math.floor(Math.min(ax, bx) - maxDistTex))
    const ix1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + maxDistTex))
    const iy0 = Math.max(0, Math.floor(Math.min(ay, by) - maxDistTex))
    const iy1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + maxDistTex))
    if (ix0 > ix1 || iy0 > iy1) continue

    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy

    for (let iy = iy0; iy <= iy1; iy++) {
      const py = iy + 0.5 - ay
      const row = iy * w
      for (let ix = ix0; ix <= ix1; ix++) {
        const px = ix + 0.5 - ax
        let t = len2 > 1e-12 ? (px * dx + py * dy) / len2 : 0
        if (t < 0) t = 0
        else if (t > 1) t = 1
        const cx = px - t * dx
        const cy = py - t * dy
        const d = Math.sqrt(cx * cx + cy * cy) / scaledH
        if (d < cutoff) {
          const val = Math.min(255, Math.round((d / cutoff) * 255))
          const idx = row + ix
          if (val < data[idx]) data[idx] = val
        }
      }
    }
  }

  return data
}
