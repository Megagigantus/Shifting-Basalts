import themes from '../data/floor-themes.json'
import type { Run } from '../model/run'

export type BackdropScene = 'boss' | 'reprieve' | 'postBoss' | 'vault' | null

type ThemeEntry = { wash: string; accent?: string }

const floorThemes: Record<string, ThemeEntry | undefined> = themes.floors
const sceneThemes: Record<Exclude<BackdropScene, null>, ThemeEntry> = themes.scenes

function entryFor(floor: number | null, scene: BackdropScene): ThemeEntry | undefined {
  if (scene) return sceneThemes[scene]
  if (floor === null) return undefined
  return floorThemes[String(floor)]
}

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
  return entryFor(floor, scene)?.wash ?? null
}

/** CSS rgb() accent color for the active scene or floor, or null when neither has an accent. */
export function accentFor(floor: number | null, scene: BackdropScene): string | null {
  return entryFor(floor, scene)?.accent ?? null
}
