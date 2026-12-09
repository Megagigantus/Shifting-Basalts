import { useEffect, useRef } from 'react'
import type { RunState } from '../model/run'
import { stageOf } from '../rules/tableStage'
import { playSound, preloadSounds, startSoundBank } from './audio'
import { playFx } from './fx'
import { SOUND_CUES, cuePlaysOn, cueSynthOptions, cuesFromChange, type CueEvent } from './soundCues'
import type { MomentViewer } from './types'

/** Play sound cues and their visual effects on the Table display or a player's phone when the shared run changes. */
export function useSoundCues(state: RunState | null, viewer: MomentViewer): void {
  const prevStateRef = useRef<RunState | null>(null)
  const viewerRef = useRef(viewer)

  useEffect(() => {
    viewerRef.current = viewer
  })

  useEffect(() => {
    const keys = Object.entries(SOUND_CUES)
      .filter(([, screens]) => screens !== 'own')
      .map(([key]) => key)
    void preloadSounds(keys)
  }, [])

  // Depend on the inner objects: TableDisplay rebuilds the wrapper on every render.
  const run = state?.run ?? null
  const players = state?.players ?? null
  const bossId = run?.roomView?.bossId ?? null

  useEffect(() => {
    startSoundBank({ bossId })
  }, [bossId])

  useEffect(() => {
    const current: RunState | null = run && players ? { run, players } : null
    const prev = prevStateRef.current
    prevStateRef.current = current
    if (!current) return

    const noTv = stageOf(current.run).noTv
    const eventsToPlay = new Map<string, CueEvent>()
    for (const event of cuesFromChange(prev, current)) {
      if (cuePlaysOn(event, viewerRef.current, SOUND_CUES, noTv) && !eventsToPlay.has(event.key)) {
        eventsToPlay.set(event.key, event)
      }
    }
    for (const event of eventsToPlay.values()) {
      playSound(event.key, cueSynthOptions(event, viewerRef.current.kind, current.run.roomView))
      if (event.fx) {
        try {
          playFx(event.fx.name, {
            text: event.fx.text,
            subtitle: event.fx.subtitle,
            image: event.fx.image,
            rarity: event.fx.rarity,
          })
        } catch {
          // An effect error must never stop subsequent sound cues.
        }
      }
    }
  }, [run, players])
}
