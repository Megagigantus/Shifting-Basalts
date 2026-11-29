import themes from '../data/floor-themes.json'
import type { Run } from '../model/run'

export type BackdropScene = 'boss' | 'reprieve' | 'postBoss' | 'vault' | null

const floorWashes: Record<string, { wash: string } | undefined> = themes.floors
const sceneWashes: Record<Exclude<BackdropScene, null>, { wash: string }> = themes.scenes

/** Which special scene (if any) overrides the floor's backdrop wash. */
export function sceneOf(run: Pick<Run, 'awaitingChoice' | 'vaultOpen' | 'roomView'>): BackdropScene {
  if (run.vaultOpen) return 'vault'
  if (run.awaitingChoice) return 'postBoss'
  if (run.roomView?.kind === 'reprieve') return 'reprieve'
  if (run.roomView?.kind === 'boss') return 'boss'
  return null
}

/** CSS background wash for the active scene or floor, or null when none applies. */
export function washFor(floor: number | null, scene: BackdropScene): string | null {
  if (scene) return sceneWashes[scene]?.wash ?? null
  if (floor === null) return null
  return floorWashes[String(floor)]?.wash ?? null
}
