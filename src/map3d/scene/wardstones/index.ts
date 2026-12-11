// Registry of the code-built Wardstone creature bodies, by builder name (map-3d.json builtCreatures).
import type { CreatureBuilder } from '../creatureBody'
import { buildBasaltHound } from './basaltHound'
import { buildColumnSentinel } from './columnSentinel'
import { buildHexling } from './hexling'
import { buildLabyrinthColossus } from './labyrinthColossus'
import { buildMazeWarden } from './mazeWarden'
import { buildMonolithKeeper } from './monolithKeeper'

/** Builder names a builtCreatures entry may use besides 'warden'. */
export type WardstoneBuilderName =
  | 'hexling'
  | 'columnSentinel'
  | 'basaltHound'
  | 'mazeWarden'
  | 'monolithKeeper'
  | 'labyrinthColossus'

/** The Wardstone body builders that exist so far (later tasks add entries). */
export const WARDSTONE_BUILDERS: Partial<Record<WardstoneBuilderName, CreatureBuilder>> = {
  hexling: buildHexling,
  columnSentinel: buildColumnSentinel,
  basaltHound: buildBasaltHound,
  mazeWarden: buildMazeWarden,
  monolithKeeper: buildMonolithKeeper,
  labyrinthColossus: buildLabyrinthColossus,
}
