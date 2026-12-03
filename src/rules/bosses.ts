// The boss builder (design bible: Bosses, Boss stat scaling, CR benchmarks,
// Boss templates, Encounter and boss defaults). Boss stats are original,
// built from the benchmarks; the content lives in data/bosses.json.
import bossData from '../data/bosses.json'
import balanceData from '../data/balance.json'
import type { Random } from './draft'
import { ABILITIES, benchmark, type Ability } from './encounters'

type Rank = 'primary' | 'strong' | 'average' | 'weak'
interface ProfileData {
  abilityRanks: Record<Ability, Rank>
  proficientSaves: Ability[]
}

type BossTemplate = Omit<(typeof bossData.bosses)[number], 'abilityRanks' | 'proficientSaves' | 'partProfiles' | 'shiftAction'> &
  ProfileData & {
  partProfiles?: Record<string, ProfileData>
  profileNote?: string
  parts?: { name: string; count: number; acAdjust?: number; hpMultiplier?: number; hpShare?: number }[]
  sharedHp?: boolean
  traits?: string[]
  legendaryOptions?: { name: string; text: string }[]
  phase2ExtraLegendaryActions?: number
  shiftAction: { name: string; text: string; cycleFloors?: number[] }
  /** Optional line under the boss's name on the Table title card (DM-written flavor, no mechanics). */
  subtitle?: string
}

export const BOSSES = bossData.bosses as unknown as BossTemplate[]
const SCALING = bossData.scaling

export const bossOf = (id: string) => BOSSES.find((b) => b.id === id)!
export const bossesOnFloor = (floor: number) => BOSSES.filter((b) => b.floor === floor)

const pick = <T,>(items: T[], random: Random): T => items[Math.floor(random() * items.length)]

/** Pick a floor's boss when it starts (optionally not the one it had). */
export function pickBoss(floor: number, random: Random, exclude?: string | null): string {
  const all = bossesOnFloor(floor)
  const options = all.filter((b) => b.id !== exclude)
  return pick(options.length ? options : all, random).id
}

/** Restless Stone: Shift Actions from the floor's other bosses (never the floor's own boss). */
export function restlessShiftActions(floor: number, bossId: string | null, count: number, random: Random): string[] {
  const options = bossesOnFloor(floor)
    .filter((b) => b.id !== bossId)
    .map((b) => b.id)
  const out: string[] = []
  const wanted = Math.min(count, options.length)
  while (out.length < wanted) {
    out.push(options.splice(Math.floor(random() * options.length), 1)[0])
  }
  return out
}

export interface Damage {
  expression: string
  average: number
}

/**
 * Turn a damage target into dice (design bible: Damage dice). Dice: 0.75 x
 * target / the die's average, rounded down, at least 1. Flat bonus: whatever's
 * left, so the average lands on the target (General Vane: 23.4 -> 3d10 + 7).
 */
export function damageDice(target: number, die = SCALING.defaultDie): Damage {
  const avg = (Number(die.slice(1)) + 1) / 2
  const n = Math.max(1, Math.floor((SCALING.diceShare * target) / avg))
  const flat = Math.round(target - n * avg)
  const sign = flat > 0 ? ` + ${flat}` : flat < 0 ? ` − ${-flat}` : ''
  return { expression: `${n}${die}${sign}`, average: Math.max(1, Math.floor(n * avg + flat)) }
}

export interface BossAttack {
  name: string
  group?: string
  count: number
  kind: string
  save?: string
  type: string
  damage: Damage
  text: string
}

export interface BossPart {
  name: string
  count: number
  ac: number
  /** Per creature; null when the boss shares one HP pool. */
  hp: number | null
}

/** One ability: score, modifier and save bonus. */
export interface AbilityLine {
  score: number
  mod: number
  save: number
  proficient: boolean
}
export type AbilityProfile = Record<Ability, AbilityLine>

/**
 * A boss's ability scores and saves (stats sheet rules): the modifier comes
 * from the ability band containing its CR and the ability's rank; score =
 * 10 + 2 x modifier; save = modifier + PB when proficient.
 */
export function abilityProfile(data: ProfileData, cr: number): AbilityProfile {
  const bands = SCALING.abilityBands
  const band = bands.find((b) => cr >= b.minCr && cr <= b.maxCr) ?? (cr < bands[0].minCr ? bands[0] : bands[bands.length - 1])
  const pb = benchmark(cr).pb
  return Object.fromEntries(
    ABILITIES.map((a) => {
      const mod = band[data.abilityRanks[a]]
      const proficient = data.proficientSaves.includes(a)
      return [a, { score: 10 + 2 * mod, mod, save: mod + (proficient ? pb : 0), proficient }]
    }),
  ) as AbilityProfile
}

export interface BossStats {
  bossId: string
  name: string
  floor: number
  role: string
  cr: number
  pb: number
  ac: number
  hp: number
  attack: number
  dc: number
  dpr: number
  boonFactor: number
  sharedHp: boolean
  parts: BossPart[]
  traits: string[]
  attacks: BossAttack[]
  specials: { name: string; text: string }[]
  legendaryActions: number
  legendaryResistances: number
  phase2ExtraLegendaryActions: number
  legendaryOptions: { name: string; text: string }[]
  /** "Regains spent Legendary Actions at the start of its turn." */
  legendaryRefresh: string
  /** The boss's own ability scores and saves. */
  abilities: AbilityProfile
  /** Parts with their own profile (the Herd's hounds, Vyr). */
  partAbilities: { name: string; abilities: AbilityProfile }[]
  /** How to read the profiles, e.g. Kaelen and Vyr's active form. */
  profileNote: string | null
  shiftAction: { name: string; text: string }
}

/** Veteran Heavy Crown: half or more of the party's characters have a full clear on record. */
export function isVeteranParty(party: { fullClears?: number }[]): boolean {
  return party.length > 0 && party.filter((c) => (c.fullClears ?? 0) > 0).length * 2 >= party.length
}

/**
 * Veteran Heavy Crown (optional rule, balance.json veteranHeavyCrown): a veteran party's
 * floor 5 boss always has Heavy Crown's extra Legendary Action. A party that already
 * picked Heavy Crown (or Heavy Crown II) gets no second one. Rewards still read the
 * Pressures the party picked, so the payout is unchanged.
 */
export function veteranCrownApplies(floor: number, veteranParty: boolean | undefined, pressures: string[]): boolean {
  return (
    balanceData.veteranHeavyCrown &&
    floor === 5 &&
    Boolean(veteranParty) &&
    !pressures.some((id) => (balanceData.veteranCrownSkippedBy as string[]).includes(id))
  )
}

/** The Pressures a boss is built with: the party's, plus Heavy Crown for a veteran crown. */
export function bossPressures(pressures: string[], boss: { veteranCrown?: boolean } | null | undefined): string[] {
  return boss?.veteranCrown ? [...pressures, balanceData.veteranCrownPressure] : pressures
}

/** Target CR for a floor's boss: party level + the floor's offset, at least 1. */
export function bossCr(floor: number, partyLevel: number): number {
  const row = SCALING.floors.find((f) => f.floor === floor)!
  return Math.max(1, partyLevel + row.crOffset)
}

/** The save DC Shift Actions use on a floor (the floor's boss DC). */
export function floorBossDc(floor: number, partyLevel: number): number {
  return benchmark(bossCr(Math.min(floor, 5), partyLevel)).dc
}

/** The signature hazard(s) for one round of a cycling boss's Shift Action (e.g. Grand Reconstruction). */
export function signatureHazards(
  bossId: string,
  index: number,
  bossesBeaten: Record<string, string> | undefined,
): { floor: number; hazards: { bossId: string; bossName: string; name: string; text: string }[] } | null {
  const floors = bossOf(bossId)?.shiftAction.cycleFloors
  if (!floors?.length) return null
  const pos = ((index % floors.length) + floors.length) % floors.length
  const floor = floors[pos]
  const beatenId = bossesBeaten?.[String(floor)]
  const beaten = beatenId ? BOSSES.find((b) => b.id === beatenId) : undefined
  const bosses = beaten ? [beaten] : bossesOnFloor(floor)
  return {
    floor,
    hazards: bosses.map((b) => ({
      bossId: b.id,
      bossName: b.name,
      name: b.shiftAction.name,
      text: b.shiftAction.text,
    })),
  }
}

/** Build a boss's stat block for this party. `partySize`: living players; `boonFactor`: HP multiplier from party boons. */
export function buildBoss(bossId: string, partyLevel: number, partySize: number, pressures: string[], boonFactor = 1): BossStats {
  const t = bossOf(bossId)
  const floorRow = SCALING.floors.find((f) => f.floor === t.floor)!
  const cr = bossCr(t.floor, partyLevel)
  const b = benchmark(cr)
  const sizeFactor = Math.max(1, partySize) / SCALING.basePartySize
  const damageSize = balanceData.bossDamageScalesWithParty ? sizeFactor : 1
  const dpr = b.dpr * damageSize
  const totalHp = Math.round(b.hp * t.hpMultiplier * sizeFactor * boonFactor)

  const parts: BossPart[] = (t.parts ?? []).map((p) => ({
    name: p.name,
    count: p.count,
    ac: b.ac + (p.acAdjust ?? t.acAdjust),
    hp: t.sharedHp
      ? null
      : p.hpMultiplier !== undefined
        ? Math.round(b.hp * p.hpMultiplier * sizeFactor * boonFactor)
        : Math.round(totalHp * (p.hpShare ?? 1)),
  }))
  const hp = parts.length && !t.sharedHp ? parts.reduce((s, p) => s + (p.hp ?? 0) * p.count, 0) : totalHp

  let la = floorRow.legendaryActions
  let lr = floorRow.legendaryResistances
  if (partySize >= SCALING.bigPartySize) la += SCALING.bigPartyExtraLegendaryActions
  for (const id of pressures) {
    const extra = (SCALING.pressures as Record<string, { legendaryActions: number; legendaryResistances: number }>)[id]
    if (extra) {
      la += extra.legendaryActions
      lr += extra.legendaryResistances
    }
  }

  const fillText = (text: string) =>
    text.replace(/\{([a-z]+)(?::([\d.]+))?(?::(d\d+))?\}/g, (_, kind: string, n?: string, die?: string) => {
      const value = Number(n ?? 0)
      if (kind === 'dc') return String(b.dc)
      if (kind === 'bpb') return String(value * b.pb)
      if (kind === 'hp') return String(Math.round((hp * value) / 100))
      const d = damageDice((dpr * value) / 100, die ?? 'd6')
      return `${d.average} (${d.expression})`
    })

  return {
    bossId: t.id,
    name: t.name,
    floor: t.floor,
    role: t.role,
    cr,
    pb: b.pb,
    ac: b.ac + t.acAdjust,
    hp,
    attack: b.attack,
    dc: b.dc,
    dpr,
    boonFactor,
    sharedHp: Boolean(t.sharedHp),
    parts,
    traits: t.traits ?? [],
    attacks: t.attacks.map((a) => ({
      name: a.name,
      group: (a as { group?: string }).group,
      count: a.count,
      kind: a.kind,
      save: (a as { save?: string }).save,
      type: a.type,
      damage: damageDice((dpr * a.percent) / 100, (a as { die?: string }).die),
      text: fillText(a.text),
    })),
    specials: (t.specials ?? []).map((s) => ({ name: s.name, text: fillText(s.text) })),
    legendaryActions: la,
    legendaryResistances: lr,
    phase2ExtraLegendaryActions: t.phase2ExtraLegendaryActions ?? 0,
    legendaryOptions:
      la > 0
        ? (t.legendaryOptions ?? SCALING.genericLegendaryActions).map((o) => ({ name: o.name, text: fillText(o.text) }))
        : [],
    legendaryRefresh: SCALING.legendaryRefresh,
    abilities: abilityProfile(t, cr),
    partAbilities: Object.entries(t.partProfiles ?? {}).map(([name, data]) => ({ name, abilities: abilityProfile(data, cr) })),
    profileNote: t.profileNote ?? null,
    shiftAction: { name: t.shiftAction.name, text: fillText(t.shiftAction.text) },
  }
}
