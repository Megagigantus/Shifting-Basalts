// Tests for the per-device quality tier and 2D fallback localStorage store in perfStore.ts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FALLBACK_2D_KEY, TIER_KEY, readFallback2d, readStoredTier, writeFallback2d, writeStoredTier } from './perfStore'

function createFakeStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(initial))
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
}

function stubWindow(storage: Storage) {
  vi.stubGlobal('window', { localStorage: storage })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('readStoredTier / writeStoredTier', () => {
  it('round-trips each valid tier', () => {
    stubWindow(createFakeStorage())
    for (const tier of ['high', 'medium', 'low'] as const) {
      writeStoredTier(tier)
      expect(readStoredTier()).toBe(tier)
    }
  })

  it('returns null when nothing is stored', () => {
    stubWindow(createFakeStorage())
    expect(readStoredTier()).toBeNull()
  })

  it('removes the stored tier when writing null', () => {
    const storage = createFakeStorage()
    stubWindow(storage)
    writeStoredTier('high')
    writeStoredTier(null)
    expect(readStoredTier()).toBeNull()
    expect(storage.getItem(TIER_KEY)).toBeNull()
  })

  it('reads an invalid stored value as null', () => {
    stubWindow(createFakeStorage({ [TIER_KEY]: 'ultra' }))
    expect(readStoredTier()).toBeNull()
  })
})

describe('readFallback2d / writeFallback2d', () => {
  it('round-trips the 2D fallback flag', () => {
    stubWindow(createFakeStorage())
    expect(readFallback2d()).toBe(false)
    writeFallback2d(true)
    expect(readFallback2d()).toBe(true)
    writeFallback2d(false)
    expect(readFallback2d()).toBe(false)
  })

  it('stores "1" for on and removes the key for off', () => {
    const storage = createFakeStorage()
    stubWindow(storage)
    writeFallback2d(true)
    expect(storage.getItem(FALLBACK_2D_KEY)).toBe('1')
    writeFallback2d(false)
    expect(storage.getItem(FALLBACK_2D_KEY)).toBeNull()
  })
})

describe('storage failure handling', () => {
  it('reads return defaults when every storage call throws', () => {
    const throwing: Storage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      },
      clear: () => undefined,
      key: () => null,
      get length() {
        return 0
      },
    }
    stubWindow(throwing)
    expect(() => readStoredTier()).not.toThrow()
    expect(readStoredTier()).toBeNull()
    expect(() => readFallback2d()).not.toThrow()
    expect(readFallback2d()).toBe(false)
    expect(() => writeStoredTier('low')).not.toThrow()
    expect(() => writeFallback2d(true)).not.toThrow()
    expect(() => writeStoredTier(null)).not.toThrow()
    expect(() => writeFallback2d(false)).not.toThrow()
  })

  it('reads return defaults when window has no localStorage', () => {
    stubWindow({} as Storage)
    expect(readStoredTier()).toBeNull()
    expect(readFallback2d()).toBe(false)
    expect(() => writeStoredTier('medium')).not.toThrow()
    expect(() => writeFallback2d(true)).not.toThrow()
  })
})
