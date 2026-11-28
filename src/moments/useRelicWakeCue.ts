import { useEffect, useRef } from 'react'
import soundCuesData from '../data/sound-cues.json'
import type { Character } from '../model/character'
import { playSound } from './audio'
import { playFx } from './fx'

/** Collect `${characterId}:${item.uid}` keys for every woken relic owned by `characters`. */
export function wokenRelicKeys(characters: Character[] | null | undefined): Set<string> {
  const keys = new Set<string>()
  if (!characters) return keys
  for (const character of characters) {
    for (const item of character.loot ?? []) {
      if (item.kind === 'relic' && item.relicState === 'woken') {
        keys.add(`${character.id}:${item.uid}`)
      }
    }
  }
  return keys
}

/** Return woken relic keys present in `characters` that were not in `prev` (or `[]` on first load). */
export function newlyWokenRelics(
  prev: Set<string> | null,
  characters: Character[] | null | undefined,
): string[] {
  if (!prev || !characters) return []
  const woken: string[] = []
  for (const key of wokenRelicKeys(characters)) {
    if (!prev.has(key)) {
      woken.push(key)
    }
  }
  return woken
}

/** Play the relicWake sound and effect on a player's phone when one of their relics wakes. */
export function useRelicWakeCue(characters: Character[] | null | undefined): void {
  const prevWokenRef = useRef<Set<string> | null>(null)

  useEffect(() => {
    if (!characters) return
    const prev = prevWokenRef.current
    const current = wokenRelicKeys(characters)
    prevWokenRef.current = current

    if (newlyWokenRelics(prev, characters).length > 0) {
      playSound('relicWake')
      try {
        playFx('relicWake', { text: soundCuesData.labels.relicWake })
      } catch {
        // An effect error must never disrupt audio or subsequent updates.
      }
    }
  }, [characters])
}
