// React hook wiring the first-visit quality probe and the adaptive downgrade into the 3D map.
import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Stage } from '../scene/stage'
import type { QualityLevel } from '../scene/quality'
import type { FrameSampler } from './frameStats'
import { capFromHints, pickStartTier } from './probe'
import { readDeviceInfo } from './report'
import { readStoredTier, writeStoredTier } from './perfStore'
import { DowngradeController } from './downgrade'
import { probeConfig } from './perfConfig'

/** Milliseconds between downgrade polls of the sampler; UI timing, not a game rule. */
const POLL_INTERVAL_MS = 500

/** Where the current auto tier came from, shown in the dev overlay next to the tier. */
export type TierSource = 'remembered' | 'probing' | 'probe' | 'downgrade' | 'override'

interface AdaptiveQualityResult {
  autoTier: QualityLevel
  source: TierSource
}

/**
 * Picks the starting quality tier for a visit and steps it down while the
 * device is slow. A remembered tier (localStorage) wins outright; otherwise a
 * short continuous-render probe measures the device on the hint-capped tier
 * and remembers the result. Afterwards a DowngradeController judges sampler
 * readings every POLL_INTERVAL_MS: a drop writes the new tier to storage, and
 * fallback2d reports through onFallback2d. While a dev override is active
 * (override !== 'auto') neither the probe nor the downgrade acts and the
 * source is 'override'.
 */
export function useAdaptiveQuality(opts: {
  stageRef: RefObject<Stage | null>
  samplerRef: RefObject<FrameSampler | null>
  ready: boolean
  override: 'auto' | QualityLevel
  onFallback2d?: () => void
}): AdaptiveQualityResult {
  const { stageRef, samplerRef, ready, override, onFallback2d } = opts

  const [autoTier, setAutoTier] = useState<QualityLevel>(() => {
    const remembered = readStoredTier()
    return remembered ?? capFromHints(readDeviceInfo())
  })
  const [source, setSource] = useState<TierSource>(() => (readStoredTier() !== null ? 'remembered' : 'probing'))
  const [probeDone, setProbeDone] = useState(() => readStoredTier() !== null)

  const autoTierRef = useRef(autoTier)
  autoTierRef.current = autoTier
  const onFallback2dRef = useRef(onFallback2d)
  onFallback2dRef.current = onFallback2d
  const downgradeRef = useRef<DowngradeController | null>(null)
  const lastOverrideRef = useRef(override)

  // First-visit probe: render continuously on the hint-capped tier, then pick
  // the start tier from the warm-up measurement. Working values live in refs
  // so state updates during the probe do not restart it.
  useEffect(() => {
    if (!ready || probeDone || override !== 'auto') return
    const cfg = probeConfig()
    stageRef.current?.setLive(true)

    const settleTimer = window.setTimeout(() => {
      samplerRef.current?.reset()
    }, cfg.settleMs)

    const warmupTimer = window.setTimeout(() => {
      const stats = samplerRef.current?.stats() ?? null
      const tier = pickStartTier({ tried: autoTierRef.current, avgFps: stats?.medianFps ?? null })
      writeStoredTier(tier)
      setAutoTier(tier)
      setSource('probe')
      setProbeDone(true)
      stageRef.current?.setLive(false)
    }, cfg.warmupMs)

    return () => {
      window.clearTimeout(settleTimer)
      window.clearTimeout(warmupTimer)
      // Cleaned up early: stop rendering and leave the probe needed so it
      // runs again on the next mount.
      stageRef.current?.setLive(false)
    }
  }, [ready, probeDone, override, stageRef, samplerRef])

  // Adaptive downgrade: poll the sampler and act on the controller. The
  // controller is re-armed whenever the tier changes (the probe result) or a
  // dev override returns to Auto, so the fresh tier gets its own cooldown.
  useEffect(() => {
    const previousOverride = lastOverrideRef.current
    lastOverrideRef.current = override
    if (!ready || !probeDone || override !== 'auto') return

    const now = performance.now()
    const hasBodies = () => stageRef.current?.hasBuiltBodies() ?? false
    if (downgradeRef.current === null) {
      downgradeRef.current = new DowngradeController(autoTierRef.current, now, undefined, hasBodies)
    } else if (downgradeRef.current.tier() !== autoTierRef.current || previousOverride !== 'auto') {
      // Re-armed: let bodies come back before the controller judges the new tier.
      stageRef.current?.setBodiesSuppressed(false)
      downgradeRef.current.restart(autoTierRef.current, now, hasBodies)
    }

    const interval = window.setInterval(() => {
      const controller = downgradeRef.current
      if (!controller) return
      const action = controller.update(performance.now(), samplerRef.current?.stats() ?? null)
      if (action.kind === 'downgrade') {
        writeStoredTier(action.to)
        setAutoTier(action.to)
        setSource('downgrade')
      } else if (action.kind === 'cardsOnly') {
        stageRef.current?.setBodiesSuppressed(true)
      } else if (action.kind === 'fallback2d') {
        onFallback2dRef.current?.()
      }
    }, POLL_INTERVAL_MS)

    return () => {
      window.clearInterval(interval)
    }
  }, [ready, probeDone, override, autoTier, samplerRef, stageRef])

  return override !== 'auto' ? { autoTier, source: 'override' } : { autoTier, source }
}