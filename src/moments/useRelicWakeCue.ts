import { useEffect, useRef } from 'react'
import soundCuesData from '../data/sound-cues.json'
import type { Character } from '../model/character'
import { playSound } from './audio'
import { playFx } from './fx'

function relicKeys(characters: Character[] | null | undefined, state: 'dormant' | 'woken'): Set<string> {
  const keys = new Set<string>()
  if (!characters) return keys
  for (const character of characters) {
    for (const item of character.loot ?? []) {
      if (item.kind !== 'relic') continue
      const woken = item.relicState === 'woken'
      if (woken === (state === 'woken')) keys.add(`${character.id}:${item.uid}`)
    }
  }
  return keys
}

/** Collect `${characterId}:${item.uid}` keys for every woken relic owned by `characters`. */
export function wokenRelicKeys(characters: Character[] | null | undefined): Set<string> {
  return relicKeys(characters, 'woken')
}

/** Collect `${characterId}:${item.uid}` keys for every Dormant relic owned by `characters`. */
export function dormantRelicKeys(characters: Character[] | null | undefined): Set<string> {
  return relicKeys(characters, 'dormant')
}

/**
 * Return woken relic keys in `characters` that were Dormant in `prevDormant` (or `[]` on first load).
 * A relic that arrives already Awoken (from Thils's Vault at entry 11+) is not a wake: the Vault
 * cards show its Awoken glow during the run, so no cue plays when it lands at the end of the run.
 */
export function newlyWokenRelics(
  prevDormant: Set<string> | null,
  characters: Character[] | null | undefined,
): string[] {
  if (!prevDormant || !characters) return []
  return [...wokenRelicKeys(characters)].filter((key) => prevDormant.has(key))
}

/** Play the relicWake sound and effect on a player's phone when one of their Dormant relics wakes. */
export function useRelicWakeCue(characters: Character[] | null | undefined): void {
  const prevDormantRef = useRef<Set<string> | null>(null)

  useEffect(() => {
    if (!characters) return
    const prev = prevDormantRef.current
    prevDormantRef.current = dormantRelicKeys(characters)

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
