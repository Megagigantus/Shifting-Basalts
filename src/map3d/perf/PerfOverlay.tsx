// Dev performance overlay for the 3D map (?perf=1): live fps, quality override, stress switch, and Copy report.
import { useEffect, useRef, useState } from 'react'
import type { Stage } from '../scene/stage'
import { QUALITY_LEVELS, type QualityLevel } from '../scene/quality'
import { stressConfig } from './perfConfig'
import { writeFallback2d, writeStoredTier } from './perfStore'
import { buildPerfReport, readDeviceInfo } from './report'
import type { FrameStats, FrameSampler } from './frameStats'
import type { RenderStats } from './renderStats'

/** How often the overlay re-reads sampler and render stats (UI timing, ms). */
const REFRESH_MS = 500

/** How long the "Copied" confirmation stays on the button (UI timing, ms). */
const COPIED_MS = 1500

const TIER_LABELS: Record<'auto' | QualityLevel, string> = {
  auto: 'Auto',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

function fmtFps(value: number | null): string {
  return value !== null ? value.toFixed(1) : '--'
}

/**
 * Dev-only overlay on the 3D map (?perf=1): shows fps, quality tier, draw calls,
 * triangles, pixel ratio, GPU name, room-ready time and the device, with a quality
 * override select, a dev stress switch and a "Copy report" button. Shows only
 * device and render numbers, never game information, so DM and players see the same.
 */
export function PerfOverlay(props: {
  getStage: () => Stage | null
  getSampler: () => FrameSampler | null
  tierSource: string
  roomReadyMs: number | null
  override: 'auto' | QualityLevel
  onOverride: (v: 'auto' | QualityLevel) => void
}) {
  const { getStage, getSampler, tierSource, roomReadyMs, override, onOverride } = props

  const [expanded, setExpanded] = useState(true)
  const [frame, setFrame] = useState<FrameStats | null>(null)
  const [render, setRender] = useState<RenderStats | null>(null)
  const [tier, setTier] = useState<QualityLevel | null>(null)
  const [stressMs, setStressMs] = useState(0)
  const [copied, setCopied] = useState(false)
  const [report, setReport] = useState<string | null>(null)
  const copiedTimerRef = useRef<number | null>(null)
  // The parent passes fresh getter functions each render; read them through refs so the
  // interval and the unmount cleanup (which turns stress off) run once, not on every render.
  const gettersRef = useRef({ getStage, getSampler })
  useEffect(() => {
    gettersRef.current = { getStage, getSampler }
  })

  useEffect(() => {
    const read = () => {
      const { getStage: stageOf, getSampler: samplerOf } = gettersRef.current
      setFrame(samplerOf()?.stats() ?? null)
      setRender(stageOf()?.getRenderStats() ?? null)
      setTier(stageOf()?.getQuality() ?? null)
    }
    read()
    const id = window.setInterval(read, REFRESH_MS)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    return () => {
      gettersRef.current.getStage()?.setStressMs(0)
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
    }
  }, [])

  const copyReport = async () => {
    const text = buildPerfReport({
      at: new Date(),
      tier: tier ?? override,
      tierSource,
      frame,
      render,
      roomReadyMs,
      stressMs,
      device: readDeviceInfo(),
    })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current)
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), COPIED_MS)
    } catch {
      setReport(text)
    }
  }

  const stressSteps = stressConfig().stepsMs
  const selectCls =
    'min-h-[24px] rounded-sm border-0 bg-stone-800/80 px-1 font-mono text-[0.65rem] text-stone-200'

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute top-2.5 left-2.5 z-20 max-w-[16rem] rounded-md border border-stone-700/80 bg-stone-950/85 p-1.5 font-mono text-[0.65rem] leading-tight text-stone-200 shadow-md"
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="inline-flex min-h-[24px] items-center rounded-sm border-0 bg-transparent px-0.5 font-mono text-[0.65rem] font-semibold text-stone-300 hover:text-stone-100"
        title={expanded ? 'Collapse perf overlay' : 'Expand perf overlay'}
      >
        {expanded ? 'perf ▾' : `${fmtFps(frame !== null ? frame.avgFps : null)} fps ▸`}
      </button>
      {expanded && (
        <div className="mt-0.5 flex flex-col gap-0.5">
          <div>
            fps {fmtFps(frame !== null ? frame.avgFps : null)}&ensp;1% {fmtFps(frame !== null ? frame.low1Fps : null)}
          </div>
          <div>
            tier {tier ?? '--'} ({tierSource})
          </div>
          <div>
            calls {render !== null ? render.drawCalls : '--'}&ensp;tris{' '}
            {render !== null ? render.triangles.toLocaleString('en-US') : '--'}
          </div>
          <div>
            px {render !== null ? render.pixelRatio : '--'}&ensp;
            {render !== null ? `${render.width}x${render.height}` : '--'}
          </div>
          <div
            className="truncate"
            title={render?.gpu ?? 'unknown'}
          >
            gpu {render?.gpu ?? 'unknown'}
          </div>
          <div>ready {roomReadyMs !== null ? `${roomReadyMs} ms` : '--'}</div>
          <label className="flex items-center gap-1">
            Quality
            <select
              aria-label="Quality"
              value={override}
              onChange={(e) => onOverride(e.target.value as 'auto' | QualityLevel)}
              className={selectCls}
            >
              <option value="auto">{TIER_LABELS.auto}</option>
              {QUALITY_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {TIER_LABELS[level]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1">
            Stress
            <select
              aria-label="Stress"
              value={stressMs}
              onChange={(e) => {
                const ms = Number(e.target.value)
                setStressMs(ms)
                getStage()?.setStressMs(ms)
                getSampler()?.reset()
              }}
              className={selectCls}
            >
              {stressSteps.map((ms) => (
                <option key={ms} value={ms}>
                  {ms === 0 ? 'off' : `${ms} ms`}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={copyReport}
              className="min-h-[24px] rounded-sm border border-stone-700 bg-stone-800/80 px-1.5 font-mono text-[0.65rem] text-stone-200 hover:bg-stone-700"
            >
              {copied ? 'Copied' : 'Copy report'}
            </button>
            <button
              type="button"
              title="Forget this device's tier and 2D switch, then reload so the first-visit check runs again"
              onClick={() => {
                writeStoredTier(null)
                writeFallback2d(false)
                window.location.reload()
              }}
              className="min-h-[24px] rounded-sm border border-stone-700 bg-stone-800/80 px-1.5 font-mono text-[0.65rem] text-stone-200 hover:bg-stone-700"
            >
              Re-run speed check
            </button>
          </div>
          {report !== null && (
            <div className="flex flex-col gap-0.5">
              <textarea
                readOnly
                value={report}
                rows={10}
                className="w-full resize-y rounded-sm border-0 bg-stone-900 p-1 font-mono text-[0.65rem] text-stone-200"
              />
              <button
                type="button"
                onClick={() => setReport(null)}
                className="self-start min-h-[24px] rounded-sm border border-stone-700 bg-stone-800/80 px-1.5 font-mono text-[0.65rem] text-stone-200 hover:bg-stone-700"
              >
                Close
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}