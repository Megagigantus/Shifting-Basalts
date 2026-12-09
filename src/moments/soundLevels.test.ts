import { describe, expect, it } from 'vitest'
import soundLevelsData from '../data/sound-levels.json'
import { SOUND_DESIGN } from './soundDesign'
import { SYNTH_KEYS } from './synth'
import { flavorsFromData } from './soundBoard/boardModel'

interface MeasuredFlavorEntry {
  lufs?: unknown
  peakDb?: unknown
}

interface MeasuredEntry {
  lufs?: unknown
  minLufs?: unknown
  maxLufs?: unknown
  peakDb?: unknown
  flavors?: Record<string, MeasuredFlavorEntry>
}

interface SoundLevelsFile {
  tolerance: unknown
  peakMaxDb: unknown
  trims: Record<string, unknown>
  flavorTrims: Record<string, Record<string, unknown>>
  targets: Record<string, unknown>
  measured: Record<string, MeasuredEntry>
}

const soundLevels = soundLevelsData as unknown as SoundLevelsFile
const flavorsByKey = flavorsFromData(SOUND_DESIGN as unknown as Record<string, unknown>)

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

describe('sound-levels.json', () => {
  it('has a finite number in trims, targets, and measured[key].lufs for every synth key', () => {
    const errors: string[] = []

    for (const key of SYNTH_KEYS) {
      const trim = Object.hasOwn(soundLevels.trims, key) ? soundLevels.trims[key] : undefined
      if (!isFiniteNumber(trim)) {
        errors.push(`${key}: missing finite number in trims (got ${String(trim)})`)
      }

      const target = Object.hasOwn(soundLevels.targets, key) ? soundLevels.targets[key] : undefined
      if (!isFiniteNumber(target)) {
        errors.push(`${key}: missing finite number in targets (got ${String(target)})`)
      }

      const entry = Object.hasOwn(soundLevels.measured, key) ? soundLevels.measured[key] : undefined
      if (!isPlainObject(entry) || !isFiniteNumber(entry.lufs)) {
        errors.push(
          `${key}: missing finite number in measured.${key}.lufs (got ${String(isPlainObject(entry) ? entry.lufs : entry)})`,
        )
      }
    }

    expect(errors.join('\n')).toBe('')
  })

  it('keeps every measured key and flavor within tolerance of its target', () => {
    expect(
      isFiniteNumber(soundLevels.tolerance) && soundLevels.tolerance >= 0,
      `sound-levels.json: tolerance must be a finite number >= 0, got ${String(soundLevels.tolerance)}`,
    ).toBe(true)
    const tolerance = soundLevels.tolerance as number
    const errors: string[] = []

    for (const key of SYNTH_KEYS) {
      const target = Object.hasOwn(soundLevels.targets, key) ? soundLevels.targets[key] : undefined
      const entry = Object.hasOwn(soundLevels.measured, key) ? soundLevels.measured[key] : undefined
      if (!isFiniteNumber(target)) {
        errors.push(`${key}: missing finite target in targets`)
        continue
      }
      if (!isPlainObject(entry) || !isFiniteNumber(entry.lufs)) {
        errors.push(`${key}: missing finite measured.${key}.lufs`)
        continue
      }

      const diff = Math.abs(entry.lufs - target)
      if (diff > tolerance + 1e-9) {
        errors.push(
          `${key}: measured lufs ${entry.lufs} is ${diff.toFixed(1)} dB from target ${target} (tolerance ${tolerance})`,
        )
      }

      if (isPlainObject(entry.flavors)) {
        for (const [flavor, fm] of Object.entries(entry.flavors)) {
          if (flavor.startsWith('_')) continue
          if (!isPlainObject(fm) || !isFiniteNumber(fm.lufs)) {
            errors.push(`${key} (${flavor}): missing finite measured.${key}.flavors.${flavor}.lufs`)
            continue
          }
          const flavorDiff = Math.abs(fm.lufs - target)
          if (flavorDiff > tolerance + 1e-9) {
            errors.push(
              `${key} (${flavor}): measured lufs ${fm.lufs} is ${flavorDiff.toFixed(1)} dB from target ${target} (tolerance ${tolerance})`,
            )
          }
        }
      }
    }

    expect(errors.join('\n')).toBe('')
  })

  it('keeps every measured peak at or below peakMaxDb', () => {
    expect(
      isFiniteNumber(soundLevels.peakMaxDb),
      `sound-levels.json: peakMaxDb must be a finite number, got ${String(soundLevels.peakMaxDb)}`,
    ).toBe(true)
    const peakMaxDb = soundLevels.peakMaxDb as number
    const errors: string[] = []

    for (const key of SYNTH_KEYS) {
      const entry = Object.hasOwn(soundLevels.measured, key) ? soundLevels.measured[key] : undefined
      if (!isPlainObject(entry) || !isFiniteNumber(entry.peakDb)) {
        errors.push(`${key}: missing finite measured.${key}.peakDb`)
        continue
      }
      if (entry.peakDb > peakMaxDb) {
        errors.push(`${key}: measured peakDb ${entry.peakDb} exceeds peakMaxDb ${peakMaxDb}`)
      }

      if (isPlainObject(entry.flavors)) {
        for (const [flavor, fm] of Object.entries(entry.flavors)) {
          if (flavor.startsWith('_')) continue
          if (!isPlainObject(fm) || !isFiniteNumber(fm.peakDb)) {
            errors.push(
              `${key} (${flavor}): missing finite measured.${key}.flavors.${flavor}.peakDb`,
            )
            continue
          }
          if (fm.peakDb > peakMaxDb) {
            errors.push(
              `${key} (${flavor}): measured peakDb ${fm.peakDb} exceeds peakMaxDb ${peakMaxDb}`,
            )
          }
        }
      }
    }

    expect(errors.join('\n')).toBe('')
  })

  it('has a measured.flavors entry for every flavor listed in sound-design data', () => {
    const errors: string[] = []

    for (const [key, flavors] of Object.entries(flavorsByKey)) {
      if (flavors.length === 0) continue
      const entry = Object.hasOwn(soundLevels.measured, key) ? soundLevels.measured[key] : undefined
      const measuredFlavors = isPlainObject(entry) ? entry.flavors : undefined
      if (!isPlainObject(measuredFlavors)) {
        errors.push(`${key}: missing measured.${key}.flavors object for flavors [${flavors.join(', ')}]`)
        continue
      }
      for (const flavor of flavors) {
        const fm = Object.hasOwn(measuredFlavors, flavor) ? measuredFlavors[flavor] : undefined
        if (!isPlainObject(fm) || !isFiniteNumber(fm.lufs) || !isFiniteNumber(fm.peakDb)) {
          errors.push(`${key}: missing valid measured.${key}.flavors.${flavor} entry`)
        }
      }
    }

    expect(errors.join('\n')).toBe('')
  })

  it('has no extra keys in trims, targets, or measured outside SYNTH_KEYS', () => {
    const validKeys = new Set<string>(SYNTH_KEYS)
    const errors: string[] = []

    for (const [sectionName, section] of [
      ['trims', soundLevels.trims],
      ['targets', soundLevels.targets],
      ['measured', soundLevels.measured],
    ] as const) {
      if (!isPlainObject(section)) {
        errors.push(`${sectionName}: expected an object`)
        continue
      }
      for (const key of Object.keys(section)) {
        if (key.startsWith('_')) continue
        if (!validKeys.has(key)) {
          errors.push(`${sectionName}.${key}: extra key not in SYNTH_KEYS`)
        }
      }
    }

    expect(errors.join('\n')).toBe('')
  })
})
