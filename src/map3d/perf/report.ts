// Plain-text performance report for the ?perf=1 dev overlay: device and render numbers only.
import type { FrameStats } from './frameStats'
import type { RenderStats } from './renderStats'

/** Device snapshot read from navigator and window, used by the perf report. */
export interface DeviceInfo {
  userAgent: string
  screenW: number
  screenH: number
  dpr: number
  /** navigator.deviceMemory is non-standard; null when missing. */
  deviceMemoryGb: number | null
  /** hardwareConcurrency is null when missing or 0. */
  cores: number | null
}

/** Input for buildPerfReport: one snapshot of the overlay's stats plus the device. */
export interface PerfReportInput {
  at: Date
  tier: string
  tierSource: string
  frame: FrameStats | null
  render: RenderStats | null
  roomReadyMs: number | null
  stressMs: number
  device: DeviceInfo
}

/** Read the device snapshot from navigator/window; returns zeros/nulls when either is undefined. */
export function readDeviceInfo(): DeviceInfo {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  const win = typeof window !== 'undefined' ? window : undefined

  const deviceMemoryGb =
    nav !== undefined && 'deviceMemory' in nav ? (nav as { deviceMemory?: number }).deviceMemory : undefined
  const coresRaw = nav !== undefined ? nav.hardwareConcurrency : 0
  const cores = typeof coresRaw === 'number' && coresRaw > 0 ? coresRaw : null

  return {
    userAgent: nav?.userAgent ?? '',
    screenW: win?.screen?.width ?? 0,
    screenH: win?.screen?.height ?? 0,
    dpr: win?.devicePixelRatio ?? 0,
    deviceMemoryGb:
      deviceMemoryGb !== undefined && Number.isFinite(deviceMemoryGb) ? deviceMemoryGb : null,
    cores,
  }
}

function fmtFps(value: number): string {
  return value.toFixed(1)
}

/** Build the multi-line plain-text perf report (one `Label: value` line per readout). */
export function buildPerfReport(input: PerfReportInput): string {
  const { at, tier, tierSource, frame, render, roomReadyMs, stressMs, device } = input

  const lines: string[] = []
  lines.push(`Time: ${at.toISOString()}`)
  lines.push(`Tier: ${tier} (${tierSource})`)
  lines.push(`Avg fps: ${frame !== null ? fmtFps(frame.avgFps) : 'n/a'}`)
  lines.push(`Median fps: ${frame !== null ? fmtFps(frame.medianFps) : 'n/a'}`)
  lines.push(`1% low fps: ${frame !== null ? fmtFps(frame.low1Fps) : 'n/a'}`)
  lines.push(
    `Frames: ${frame !== null ? frame.frames : 'n/a'} over ${frame !== null ? frame.spanSec.toFixed(1) : 'n/a'} s`,
  )
  lines.push(`Room ready: ${roomReadyMs !== null ? `${roomReadyMs} ms` : 'n/a'}`)
  lines.push(`Draw calls: ${render !== null ? render.drawCalls : 'n/a'}`)
  lines.push(`Triangles: ${render !== null ? render.triangles.toLocaleString('en-US') : 'n/a'}`)
  lines.push(`Pixel ratio: ${render !== null ? render.pixelRatio : 'n/a'}`)
  lines.push(`Buffer: ${render !== null ? `${render.width}x${render.height}` : 'n/a'}`)
  lines.push(`GPU: ${render?.gpu ?? 'unknown'}`)
  lines.push(`Stress: ${stressMs > 0 ? `${stressMs} ms/frame` : 'off'}`)
  lines.push(`Screen: ${device.screenW}x${device.screenH} @ ${device.dpr}`)
  lines.push(`Memory: ${device.deviceMemoryGb !== null ? `${device.deviceMemoryGb} GB` : 'n/a'}`)
  lines.push(`Cores: ${device.cores !== null ? device.cores : 'n/a'}`)
  lines.push(`User agent: ${device.userAgent}`)

  return lines.join('\n')
}
