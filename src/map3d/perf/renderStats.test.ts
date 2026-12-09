import { describe, expect, it } from 'vitest'
import { burnCpu, readGpuName, type GlRendererInfo } from './renderStats'

const UNMASKED_RENDERER = 0x9246

function makeGl(overrides: Partial<GlRendererInfo> = {}): GlRendererInfo {
  const gl: Partial<GlRendererInfo> = {
    RENDERER: 0x1f01,
    getExtension: ((name: string) =>
      name === 'WEBGL_debug_renderer_info'
        ? { UNMASKED_RENDERER_WEBGL: UNMASKED_RENDERER }
        : null) as GlRendererInfo['getExtension'],
    getParameter: (p: number) => (p === gl.RENDERER ? 'Fake GL Renderer' : ''),
    ...overrides,
  }
  return gl as GlRendererInfo
}

describe('readGpuName', () => {
  it('returns the unmasked renderer name when the debug extension exists', () => {
    const gl = makeGl({ getParameter: (p) => (p === UNMASKED_RENDERER ? 'Apple GPU' : 'Fake GL Renderer') })
    expect(readGpuName(gl)).toBe('Apple GPU')
  })

  it('falls back to RENDERER when getExtension returns null', () => {
    const gl = makeGl({ getExtension: () => null })
    expect(readGpuName(gl)).toBe('Fake GL Renderer')
  })

  it('returns null when getParameter throws', () => {
    const gl = makeGl({
      getParameter: () => {
        throw new Error('context lost')
      },
    })
    expect(readGpuName(gl)).toBeNull()
  })

  it('returns null when getParameter returns an empty string', () => {
    const gl = makeGl({ getParameter: () => '' })
    expect(readGpuName(gl)).toBeNull()
  })
})

describe('burnCpu', () => {
  it('busy-waits until the fake clock has advanced by ms', () => {
    let t = 1000
    let calls = 0
    burnCpu(5, () => {
      calls += 1
      t += 1
      return t
    })
    expect(calls).toBe(6) // start read plus 5 one-ms polls
  })

  it('returns at once for ms <= 0 without polling', () => {
    let calls = 0
    const count = (): number => {
      calls += 1
      return calls
    }
    burnCpu(0, count)
    burnCpu(-5, count)
    expect(calls).toBe(0) // no clock reads at all
  })

  it('returns at once for non-finite ms', () => {
    let calls = 0
    const count = (): number => {
      calls += 1
      return 0
    }
    burnCpu(Number.NaN, count)
    burnCpu(Number.POSITIVE_INFINITY, count)
    expect(calls).toBe(0)
  })
})
