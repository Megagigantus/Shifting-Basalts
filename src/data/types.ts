// The shapes of the game-content data files in this folder.
// Content comes from docs/design-bible.md. To add a boon, add an entry to
// boons.json; no code changes needed. Run `npm run check-data` afterwards.

/** "locked" = settled in the bible. "proposed" = current plan, may change. */
export type Status = 'locked' | 'proposed'

/** Where a boon comes from, for presentation only (reveal accents). Missing means the dungeon pool. */
export type BoonSource = 'thils'

export type Tag =
  | 'Core'
  | 'Echo'
  | 'Reaper'
  | 'Spell'
  | 'Crit'
  | 'Stance'
  | 'Volley'
  | 'Shadow'
  | 'Rally'
  | 'Guard'
  | 'Bond'
  | 'Flurry'
  | 'Blood'
  | 'Hunt'
  | 'Payoff'

/** Stat tracks a Payoff boon can read from. */
export type StatTrackId =
  | 'max-hp'
  | 'spell-slot-recovery'
  | 'martial-resource-recovery'
  | 'opening-temp-hp'
  | 'flat-damage'
  | 'healing-received'
  | 'speed'
  | 'fortune-dice'

/**
 * normal: levels 1 to 3, then evolves or combines.
 * core:   any character can draft it; never evolves or combines.
 * payoff: reads from a stat track; never evolves or combines.
 */
export type BoonKind = 'normal' | 'core' | 'payoff'

export interface Boon {
  id: string
  name: string
  tags: Tag[]
  kind: BoonKind
  /** Rules text for Level 1, Level 2 and Level 3, in that order. */
  levels: [string, string, string]
  /** Max HP added per character level at Level 1, 2 and 3 (e.g. Hardy). */
  maxHpPerCharacterLevel?: [number, number, number]
  /** Evolution id, if this boon evolves. */
  evolvesTo?: string
  /** Combination ids this boon can be part of. */
  combinesWith?: string[]
  /** Payoff boons only: the stat track it reads from. */
  payoffTrack?: StatTrackId
  /** Payoff boons only: track rank needed before it is offered (default 1). */
  payoffMinRank?: number
  /**
   * Extra things a character needs to be offered this boon, beyond its tag
   * (Spell boons always need spells; Bond boons always need a summon).
   */
  requires?: ('spells' | 'summon')[]
  /** Presentation only: drives reveal accents (moment-theme.json). */
  source?: BoonSource
  status: Status
}

export interface Evolution {
  id: string
  name: string
  /** Boon id this evolves from. */
  from: string
  effect: string
  /** Presentation only: drives reveal accents (moment-theme.json). */
  source?: BoonSource
  status: Status
}

/**
 * A hidden boon: sits in its own extra slot and never levels, evolves or combines.
 * class = earned by a class's signature condition; gift = one of Thils's hidden
 * gifts, offered when a room's secret condition is met.
 */
export interface HiddenBoon {
  id: string
  name: string
  kind: 'class' | 'gift'
  /** Class hidden boons only: class id from classes.json. */
  classId?: string
  /** Class hidden boons only: what earns it. */
  condition?: string
  effect: string
  /** Presentation only: drives reveal accents (moment-theme.json). */
  source?: BoonSource
  status: Status
}

export interface Combination {
  id: string
  name: string
  /** The two boon ids that fuse, both at Level 3. */
  boons: [string, string]
  effect: string
  status: Status
}
