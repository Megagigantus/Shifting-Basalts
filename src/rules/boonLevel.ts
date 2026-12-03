// Boon scaling and average boon level (design bible: Boon scaling).
import balanceData from '../data/balance.json'
import type { RunPlayer } from '../model/run'
import type { Slot } from './boons'

function slotLevel(slot: Slot): number {
  if (!slot) return 0
  if (slot.suppressed && !balanceData.suppressedBoonsCount) return 0
  if (slot.kind === 'boon') return slot.level
  if (slot.kind === 'evolution') return balanceData.evolvedFromLevel + balanceData.evolutionBoonLevels
  return balanceData.combinationBoonLevels
}

/** Total boon levels held across one player's boon slots (hidden boons don't count). */
export function playerBoonLevel(p: Pick<RunPlayer, 'slots'>): number {
  return (p.slots ?? []).reduce((sum, s) => sum + slotLevel(s), 0)
}

/** Average boon level across living players in the run (0 if none are living). */
export function averageBoonLevel(players: Pick<RunPlayer, 'alive' | 'slots'>[]): number {
  const living = players.filter((p) => p.alive)
  if (living.length === 0) return 0
  return living.reduce((sum, p) => sum + playerBoonLevel(p), 0) / living.length
}

/** Room XP budget multiplier for an average boon level. */
export function roomBoonFactor(avg: number): number {
  return 1 + balanceData.roomXpPerBoonLevel * avg
}

/** Boss HP multiplier for an average boon level. */
export function bossBoonFactor(avg: number): number {
  return 1 + balanceData.bossHpPerBoonLevel * avg
}
