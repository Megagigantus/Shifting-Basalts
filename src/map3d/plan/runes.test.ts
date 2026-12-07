import { describe, expect, it } from 'vitest'
import { INSCRIPTIONS, RUNES, inscriptionFor, runeLayout, runeMask, type RuneStroke } from './runes'
import runesText from './runes.ts?raw'

function canonicalGlyph(strokes: RuneStroke[]): string {
  return strokes
    .map(([x0, y0, x1, y1]) => (x0 < x1 || (x0 === x1 && y0 <= y1) ? `${x0},${y0}-${x1},${y1}` : `${x1},${y1}-${x0},${y0}`))
    .sort()
    .join('|')
}

describe('runes & lintel inscriptions', () => {
  it('picks inscriptions deterministically for the same seed and exit', () => {
    for (let seed = 1; seed <= 20; seed++) {
      for (let exit = 0; exit < 3; exit++) {
        expect(inscriptionFor(seed, exit)).toBe(inscriptionFor(seed, exit))
        expect(INSCRIPTIONS.lines).toContain(inscriptionFor(seed, exit))
      }
    }
  })

  it('spreads inscriptionFor across at least 6 different lines over seeds 1..50 and exit 1', () => {
    const picked = new Set<string>()
    for (let seed = 1; seed <= 50; seed++) {
      picked.add(inscriptionFor(seed, 1))
    }
    expect(picked.size).toBeGreaterThanOrEqual(6)
  })

  it('usually assigns different lines to different exits in the same room', () => {
    let multiLineRooms = 0
    for (let seed = 1; seed <= 20; seed++) {
      const exits = new Set([inscriptionFor(seed, 0), inscriptionFor(seed, 1), inscriptionFor(seed, 2)])
      if (exits.size > 1) multiLineRooms++
    }
    expect(multiLineRooms).toBeGreaterThanOrEqual(15)
  })

  it('lays out every inscription line with positive width and no skipped characters', () => {
    expect(INSCRIPTIONS.lines.length).toBeGreaterThan(0)
    for (const line of INSCRIPTIONS.lines) {
      let expectedSegments = 0
      for (const ch of line) {
        if (ch === ' ') continue
        expect(Object.hasOwn(RUNES.glyphs, ch), `missing glyph for "${ch}" in "${line}"`).toBe(true)
        expectedSegments += RUNES.glyphs[ch].length
      }
      const layout = runeLayout(line)
      expect(layout.width).toBeGreaterThan(0)
      expect(layout.height).toBe(RUNES.cell[1])
      expect(layout.segments.length).toBe(expectedSegments)
    }

    const single = runeLayout('A')
    expect(single.width).toBe(RUNES.cell[0])
    expect(single.height).toBe(RUNES.cell[1])

    const spaced = runeLayout('A B')
    expect(spaced.width).toBe(RUNES.advance + RUNES.spaceAdvance + RUNES.cell[0])

    expect(runeLayout('A?B')).toEqual(runeLayout('AB'))
    expect(runeLayout('')).toEqual({ segments: [], width: 0, height: RUNES.cell[1] })
  })

  it('rasterizes runeMask deterministically with stroke centrelines near 0 and background at 255', () => {
    const sample = INSCRIPTIONS.lines[0]
    const w = 512
    const h = 64
    const maskA = runeMask(sample, w, h)
    const maskB = runeMask(sample, w, h)

    expect(maskA).toBeInstanceOf(Uint8Array)
    expect(maskA.length).toBe(w * h)
    expect(maskA).toEqual(maskB)

    let minVal = 255
    let nearZero = 0
    let atMax = 0
    for (let i = 0; i < maskA.length; i++) {
      const v = maskA[i]
      if (v < minVal) minVal = v
      if (v <= 15) nearZero++
      if (v === 255) atMax++
    }
    expect(minVal).toBeLessThanOrEqual(15)
    expect(nearZero).toBeGreaterThan(0)
    expect(atMax).toBeGreaterThan(maskA.length * 0.5)

    const empty = runeMask('', 32, 16)
    expect(empty.length).toBe(32 * 16)
    expect(empty.every((v) => v === 255)).toBe(true)
  })

  it('orients glyphs with y up so row 0 is the top of the carved mask', () => {
    // 'T' has its horizontal bar at y = cell[1] (top) and only a stem at y = 0 (bottom).
    const w = 64
    const h = 64
    const mask = runeMask('T', w, h)
    let topHalfDark = 0
    let bottomHalfDark = 0
    for (let iy = 0; iy < h; iy++) {
      for (let ix = 0; ix < w; ix++) {
        if (mask[iy * w + ix] < 128) {
          if (iy < h / 2) topHalfDark++
          else bottomHalfDark++
        }
      }
    }
    expect(topHalfDark).toBeGreaterThan(bottomHalfDark)
  })

  it('gives every pair of glyphs a distinct stroke set', () => {
    const seen = new Map<string, string>()
    for (const [ch, strokes] of Object.entries(RUNES.glyphs)) {
      const key = canonicalGlyph(strokes)
      const prev = seen.get(key)
      expect(prev, `glyph "${ch}" duplicates "${prev}"`).toBeUndefined()
      seen.set(key, ch)
    }
  })

  it('contains no banned terms in lintel inscription lines', () => {
    const banned = ['sonder', 'thilsavrass', 'lorebook']
    for (const line of INSCRIPTIONS.lines) {
      const lower = line.toLowerCase()
      for (const term of banned) {
        expect(lower, `"${line}" contains banned term "${term}"`).not.toContain(term)
      }
    }
  })

  it('contains no banned Math calls or rendering imports in runes.ts', () => {
    const bannedMath = /\bMath\.(random|sin|cos|tan|pow|exp|log|hypot)\b/
    expect(runesText).not.toMatch(bannedMath)
    expect(runesText).not.toMatch(/concepts\/|['"]three(?:\/[^'"]*)?['"]|['"]react['"]|['"]react-dom['"]/)
  })

  it('gives all 26 letter glyphs distinct normalized stroke sets', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
    const seen = new Map<string, string>()
    for (const ch of letters) {
      const strokes = RUNES.glyphs[ch]
      expect(strokes, `missing glyph for "${ch}"`).toBeDefined()
      const key = canonicalGlyph(strokes)
      const prev = seen.get(key)
      expect(prev, `letter "${ch}" duplicates "${prev}"`).toBeUndefined()
      seen.set(key, ch)
    }
    expect(seen.size).toBe(26)
  })

  it('builds every letter glyph on a vertical stave at x = 2 at least 5 units tall', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const strokes = RUNES.glyphs[ch]
      const hasStave = strokes.some(([x0, y0, x1, y1]) => x0 === 2 && x1 === 2 && Math.abs(y1 - y0) >= 5)
      expect(hasStave, `letter "${ch}" needs a vertical stave at x = 2 at least 5 units tall`).toBe(true)
    }
  })

  it('includes at least one diagonal stroke in every letter glyph', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const strokes = RUNES.glyphs[ch]
      const hasDiagonal = strokes.some(([x0, y0, x1, y1]) => x0 !== x1 && y0 !== y1)
      expect(hasDiagonal, `letter "${ch}" needs at least one diagonal stroke`).toBe(true)
    }
  })

  it('avoids parallel tall verticals and long horizontal strokes in every letter glyph', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
      const strokes = RUNES.glyphs[ch]
      const tallVerticalXs = new Set<number>()
      for (const [x0, y0, x1, y1] of strokes) {
        if (x0 === x1 && Math.abs(y1 - y0) >= 4) tallVerticalXs.add(x0)
        if (y0 === y1) {
          expect(Math.abs(x1 - x0), `letter "${ch}" has horizontal stroke longer than 2 units`).toBeLessThanOrEqual(2)
        }
      }
      expect(tallVerticalXs.size, `letter "${ch}" has two tall vertical strokes at different x`).toBeLessThanOrEqual(1)
    }
  })
})
