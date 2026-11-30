import { useEffect, useRef } from 'react'
import soundCuesData from '../data/sound-cues.json'
import type { TableCue } from '../model/run'
import type { RoomView } from '../rules/rooms'
import { STOP_CUE, cueIdOf, newCueToPlay } from '../rules/tableCue'
import { playSound, stopAllSounds } from './audio'
import { playFx } from './fx'
import { bossRevealFx, safeBossName, type CueFx } from './soundCues'

interface SeenCue {
  runId: string | null
  seenId: number
}

const { labels } = soundCuesData

/**
 * Map a DM live cue key and the current room to its Table canvas effect, or null
 * when the key has no visual (such as the stop command or an unknown key).
 * Keeps trap and conditionMet text-free so hidden room secrets are never shown.
 */
export function tableCueFx(key: string, roomView: RoomView | null | undefined): CueFx | null {
  switch (key) {
    case 'shift':
      return { name: 'shift' }
    case 'trap':
      return { name: 'trap' }
    case 'conditionMet':
      return { name: 'conditionMet' }
    case 'vaultOpen':
      return { name: 'vaultOpen', text: labels.vaultOpen }
    case 'bossReveal':
      return bossRevealFx(roomView?.bossId, roomView?.floor ?? 1)
    case 'bossPhase2': {
      const name = safeBossName(roomView?.bossId)
      return name
        ? { name: 'bossPhase2', text: name, subtitle: labels.bossPhase2Subtitle }
        : { name: 'bossPhase2', subtitle: labels.bossPhase2Subtitle }
    }
    default:
      return null
  }
}

/**
 * Play (or stop) DM-triggered live cues on the Table display when `cue` bumps its id.
 * Resets the baseline on run change so opening the TV mid-run never replays an earlier cue.
 */
export function useTableCue(
  cue: TableCue | null | undefined,
  runId: string | null,
  roomView?: RoomView | null,
): void {
  const seenRef = useRef<SeenCue>({ runId: null, seenId: 0 })
  const roomViewRef = useRef<RoomView | null | undefined>(roomView)

  useEffect(() => {
    roomViewRef.current = roomView
  })

  useEffect(() => {
    if (seenRef.current.runId !== runId) {
      seenRef.current = { runId, seenId: cueIdOf(cue) }
      return
    }
    const key = newCueToPlay(seenRef.current.seenId, cue)
    if (key !== null && cue) {
      seenRef.current.seenId = cue.id
      if (key === STOP_CUE) {
        stopAllSounds()
      } else {
        playSound(key)
        try {
          const fx = tableCueFx(key, roomViewRef.current)
          if (fx) {
            playFx(fx.name, {
              text: fx.text,
              subtitle: fx.subtitle,
              image: fx.image,
            })
          }
        } catch {
          // An effect error must never stop the sound.
        }
      }
    }
  }, [cue, runId])
}
