import { describe, expect, it } from 'vitest'
import { buildPerfReport, readDeviceInfo, type DeviceInfo, type PerfReportInput } from './report'
import type { FrameStats } from './frameStats'
import type { RenderStats } from './renderStats'

const FRAME: FrameStats = {
  avgFps: 59.987,
  medianFps: 60.02,
  low1Fps: 11.25,
  frames: 1234,
  spanSec: 20.571326,
}

const RENDER: RenderStats = {
  drawCalls: 42,
  triangles: 1234567,
  pixelRatio: 2,
  width: 1170,
  height: 2532,
  gpu: 'Apple GPU',
}

const DEVICE: DeviceInfo = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',
  screenW: 390,
  screenH: 844,
  dpr: 3,
  deviceMemoryGb: 8,
  cores: 6,
}

function makeInput(overrides: Partial<PerfReportInput> = {}): PerfReportInput {
  return {
    at: new Date('2026-12-09T18:30:00.000Z'),
    tier: 'medium',
    tierSource: 'probe',
    frame: FRAME,
    render: RENDER,
    roomReadyMs: 187.4,
    stressMs: 0,
    device: DEVICE,
    ...overrides,
  }
}

describe('readDeviceInfo', () => {
  it('returns a DeviceInfo with numeric screen fields in this environment', () => {
    const info = readDeviceInfo()
    expect(typeof info.userAgent).toBe('string')
    expect(typeof info.screenW).toBe('number')
    expect(typeof info.screenH).toBe('number')
    expect(Number.isFinite(info.dpr)).toBe(true)
    expect(info.deviceMemoryGb === null || typeof info.deviceMemoryGb === 'number').toBe(true)
    expect(info.cores === null || (typeof info.cores === 'number' && info.cores > 0)).toBe(true)
  })

  it('handles a missing window and navigator without throwing', () => {
    const origWindow = globalThis.window
    const origNavigator = globalThis.navigator
    try {
      // @ts-expect-error -- simulate a bare node environment
      delete globalThis.window
      // @ts-expect-error -- simulate a bare node environment
      delete globalThis.navigator
      const info = readDeviceInfo()
      expect(info).toEqual({
        userAgent: '',
        screenW: 0,
        screenH: 0,
        dpr: 0,
        deviceMemoryGb: null,
        cores: null,
      })
    } finally {
      globalThis.window = origWindow
      globalThis.navigator = origNavigator
    }
  })
})

describe('buildPerfReport', () => {
  it('renders one Label: value line per readout in order for a full input', () => {
    const report = buildPerfReport(makeInput())

    expect(report).toContain('Time: 2026-12-09T18:30:00.000Z')
    expect(report).toContain('Tier: medium (probe)')
    expect(report).toContain('Avg fps: 60.0')
    expect(report).toContain('Median fps: 60.0')
    expect(report).toContain('1% low fps: 11.3')
    expect(report).toContain('Frames: 1234 over 20.6 s')
    expect(report).toContain('Room ready: 187.4 ms')
    expect(report).toContain('Draw calls: 42')
    expect(report).toContain('Triangles: 1,234,567')
    expect(report).toContain('Pixel ratio: 2')
    expect(report).toContain('Buffer: 1170x2532')
    expect(report).toContain('GPU: Apple GPU')
    expect(report).toContain('Stress: off')
    expect(report).toContain('Screen: 390x844 @ 3')
    expect(report).toContain('Memory: 8 GB')
    expect(report).toContain('Cores: 6')
    expect(report).toContain('User agent: Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')

    const order = [
      'Time: ',
      'Tier: ',
      'Avg fps: ',
      'Median fps: ',
      '1% low fps: ',
      'Frames: ',
      'Room ready: ',
      'Draw calls: ',
      'Triangles: ',
      'Pixel ratio: ',
      'Buffer: ',
      'GPU: ',
      'Stress: ',
      'Screen: ',
      'Memory: ',
      'Cores: ',
      'User agent: ',
    ]
    let prev = -1
    for (const marker of order) {
      const index = report.indexOf(marker)
      expect(index).toBeGreaterThan(prev)
      prev = index
    }
    expect(report.split('\n')).toHaveLength(order.length)
  })

  it('shows n/a for null frame, render and roomReady', () => {
    const report = buildPerfReport(makeInput({ frame: null, render: null, roomReadyMs: null }))

    expect(report).toContain('Avg fps: n/a')
    expect(report).toContain('1% low fps: n/a')
    expect(report).toContain('Frames: n/a over n/a s')
    expect(report).toContain('Room ready: n/a')
    expect(report).toContain('Draw calls: n/a')
    expect(report).toContain('Triangles: n/a')
    expect(report).toContain('Pixel ratio: n/a')
    expect(report).toContain('Buffer: n/a')
    expect(report).toContain('GPU: unknown')
  })

  it('reports stress as off at 0 and as N ms/frame otherwise', () => {
    expect(buildPerfReport(makeInput({ stressMs: 0 }))).toContain('Stress: off')
    expect(buildPerfReport(makeInput({ stressMs: 25 }))).toContain('Stress: 25 ms/frame')
  })
})
