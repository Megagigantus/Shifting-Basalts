// Checks the game-content files in src/data for mistakes.
// Run with: npm run check-data
// Exits with an error if anything is wrong, so it can also guard builds.
import { readdirSync, readFileSync } from 'node:fs'
import type { Boon, Combination, Evolution, HiddenBoon } from '../src/data/types.ts'
import { withGeneratedBlock } from './rules-generated.ts'

const TAGS = [
  'Core', 'Echo', 'Reaper', 'Spell', 'Crit', 'Stance', 'Volley', 'Shadow',
  'Rally', 'Guard', 'Bond', 'Flurry', 'Blood', 'Hunt', 'Payoff',
]
const KINDS = ['normal', 'core', 'payoff']
const STATUSES = ['locked', 'proposed']
const TRACKS = [
  'max-hp', 'spell-slot-recovery', 'martial-resource-recovery', 'opening-temp-hp', 'flat-damage',
  'healing-received', 'speed', 'fortune-dice',
]

function load<T>(file: string): T[] {
  const url = new URL(`../src/data/${file}`, import.meta.url)
  // Strip a leading byte order mark, which some Windows editors add.
  const text = readFileSync(url, 'utf8').replace(/^﻿/, '')
  try {
    return JSON.parse(text) as T[]
  } catch (err) {
    console.error(`${file} is not valid JSON: ${(err as Error).message}`)
    process.exit(1)
  }
}

const boons = load<Boon>('boons.json')
const evolutions = load<Evolution>('evolutions.json')
const combinations = load<Combination>('combinations.json')
const hiddenBoons = load<HiddenBoon>('hidden-boons.json')
const classIds = load<{ id: string }>('classes.json').map((c) => c.id)

const errors: string[] = []
const fail = (msg: string) => errors.push(msg)

// Ids must be unique across all three files, since they share one namespace.
const seen = new Map<string, string>()
for (const [file, items] of [
  ['boons.json', boons],
  ['evolutions.json', evolutions],
  ['combinations.json', combinations],
  ['hidden-boons.json', hiddenBoons],
] as const) {
  for (const item of items) {
    if (!item.id || !/^[a-z0-9-]+$/.test(item.id)) {
      fail(`${file}: "${item.name}" has a missing or badly formed id "${item.id}" (use lowercase-with-dashes)`)
    }
    const other = seen.get(item.id)
    if (other) fail(`${file}: id "${item.id}" is already used in ${other}`)
    seen.set(item.id, file)
    if (!item.name) fail(`${file}: "${item.id}" has no name`)
    if (!STATUSES.includes(item.status)) fail(`${file}: "${item.id}" has unknown status "${item.status}"`)
    const source = (item as { source?: string }).source
    if (source !== undefined && source !== 'thils') fail(`${file}: "${item.id}" has unknown source "${source}"`)
  }
}

const boonById = new Map(boons.map((b) => [b.id, b]))
const evoById = new Map(evolutions.map((e) => [e.id, e]))
const comboById = new Map(combinations.map((c) => [c.id, c]))

for (const b of boons) {
  const where = `boons.json "${b.id}"`
  if (!Array.isArray(b.tags) || b.tags.length === 0) fail(`${where}: needs at least one tag`)
  for (const t of b.tags ?? []) if (!TAGS.includes(t)) fail(`${where}: unknown tag "${t}"`)
  if (!KINDS.includes(b.kind)) fail(`${where}: unknown kind "${b.kind}"`)
  if (!Array.isArray(b.levels) || b.levels.length !== 3 || b.levels.some((l) => !l)) {
    fail(`${where}: needs exactly 3 non-empty level texts`)
  }

  if (b.kind === 'payoff') {
    if (!b.payoffTrack) fail(`${where}: payoff boons need a payoffTrack`)
    else if (!TRACKS.includes(b.payoffTrack)) fail(`${where}: unknown payoffTrack "${b.payoffTrack}"`)
    if (!b.tags.includes('Payoff')) fail(`${where}: payoff boons need the Payoff tag`)
  } else if (b.payoffTrack) {
    fail(`${where}: only payoff boons can have a payoffTrack`)
  }
  if (b.kind === 'core' && !b.tags.includes('Core')) fail(`${where}: core boons need the Core tag`)

  if (b.kind !== 'normal' && (b.evolvesTo || b.combinesWith?.length)) {
    fail(`${where}: ${b.kind} boons never evolve or combine`)
  }

  if (b.evolvesTo) {
    const evo = evoById.get(b.evolvesTo)
    if (!evo) fail(`${where}: evolvesTo "${b.evolvesTo}" is not in evolutions.json`)
    else if (evo.from !== b.id) fail(`${where}: evolvesTo "${evo.id}", but that evolution says it comes from "${evo.from}"`)
  }

  for (const cId of b.combinesWith ?? []) {
    const combo = comboById.get(cId)
    if (!combo) fail(`${where}: combinesWith "${cId}" is not in combinations.json`)
    else if (!combo.boons.includes(b.id)) fail(`${where}: lists combination "${cId}", but that combination doesn't use this boon`)
  }
}

for (const e of evolutions) {
  const where = `evolutions.json "${e.id}"`
  if (!e.effect) fail(`${where}: has no effect text`)
  const source = boonById.get(e.from)
  if (!source) fail(`${where}: from "${e.from}" is not in boons.json`)
  else if (source.evolvesTo !== e.id) fail(`${where}: boon "${e.from}" doesn't list this as its evolvesTo`)
}

for (const c of combinations) {
  const where = `combinations.json "${c.id}"`
  if (!c.effect) fail(`${where}: has no effect text`)
  if (!Array.isArray(c.boons) || c.boons.length !== 2 || c.boons[0] === c.boons[1]) {
    fail(`${where}: needs exactly 2 different boons`)
    continue
  }
  for (const bId of c.boons) {
    const boon = boonById.get(bId)
    if (!boon) fail(`${where}: boon "${bId}" is not in boons.json`)
    else if (!boon.combinesWith?.includes(c.id)) fail(`${where}: boon "${bId}" doesn't list this in its combinesWith`)
  }
}

for (const h of hiddenBoons) {
  const where = `hidden-boons.json "${h.id}"`
  if (!h.effect) fail(`${where}: has no effect text`)
  if (h.kind === 'class') {
    if (!classIds.includes(h.classId ?? '')) fail(`${where}: unknown classId "${h.classId}"`)
    if (!h.condition) fail(`${where}: class hidden boons need a condition`)
  } else if (h.kind !== 'gift') {
    fail(`${where}: kind must be "class" or "gift"`)
  }
}

for (const b of boons) {
  for (const r of b.requires ?? []) {
    if (r !== 'spells' && r !== 'summon') fail(`boons.json "${b.id}": unknown requirement "${r}"`)
  }
}

// class-tags.json: every class has a row, with real tags and no repeats.
const classTags = JSON.parse(
  readFileSync(new URL('../src/data/class-tags.json', import.meta.url), 'utf8').replace(/^﻿/, ''),
) as { classes: { classId: string; primary: string[]; secondary: string[] }[] }
// A homebrew class has no row: its player picks their own tags.
const homebrewIds = load<{ id: string; homebrew?: boolean }>('classes.json').filter((c) => c.homebrew).map((c) => c.id)
for (const id of classIds.filter((c) => !homebrewIds.includes(c))) {
  if (!classTags.classes.some((c) => c.classId === id)) fail(`class-tags.json: no row for class "${id}"`)
}

// classes.json training and gear-bases.json: real training tokens, weapons and armor types.
const bases = JSON.parse(readFileSync(new URL('../src/data/gear-bases.json', import.meta.url), 'utf8').replace(/^﻿/, '')) as {
  weapons: { id: string; mastery: string; category: string }[]
  armor: { id: string; type: string }[]
  masteries: Record<string, string>
}
const weaponTokens = ['simple', 'martial', 'martial-light', 'martial-finesse-or-light', ...bases.weapons.map((w) => w.id)]
const armorTypes = ['light', 'medium', 'heavy', 'shields']
for (const w of bases.weapons) {
  if (!bases.masteries[w.mastery]) fail(`gear-bases.json "${w.id}": unknown mastery "${w.mastery}"`)
  if (!['simple', 'martial'].includes(w.category)) fail(`gear-bases.json "${w.id}": unknown category "${w.category}"`)
}
for (const a of bases.armor) if (!armorTypes.includes(a.type)) fail(`gear-bases.json "${a.id}": unknown armor type "${a.type}"`)
type Grant = { weapons: string[]; armor: string[] }
const checkGrant = (where: string, g: Grant) => {
  for (const w of g.weapons) if (!weaponTokens.includes(w)) fail(`${where}: unknown weapon training "${w}"`)
  for (const a of g.armor) if (!armorTypes.includes(a)) fail(`${where}: unknown armor training "${a}"`)
}
for (const c of load<Grant & { id: string; multiclass: Grant; subclasses: string[]; subclassGrants?: Record<string, Grant>; order?: { options: (Grant & { id: string })[] } }>('classes.json')) {
  checkGrant(`classes.json "${c.id}"`, c)
  checkGrant(`classes.json "${c.id}" multiclass`, c.multiclass)
  for (const [sub, g] of Object.entries(c.subclassGrants ?? {})) {
    if (!c.subclasses.includes(sub)) fail(`classes.json "${c.id}": grant for unknown subclass "${sub}"`)
    checkGrant(`classes.json "${c.id}" ${sub}`, g)
  }
  for (const o of c.order?.options ?? []) checkGrant(`classes.json "${c.id}" ${o.id}`, o)
}
for (const row of classTags.classes) {
  const where = `class-tags.json "${row.classId}"`
  if (!classIds.includes(row.classId)) fail(`${where}: unknown class`)
  const all = [...row.primary, ...row.secondary]
  for (const t of all) if (!TAGS.includes(t)) fail(`${where}: unknown tag "${t}"`)
  if (new Set(all).size !== all.length) fail(`${where}: a tag is listed twice`)
}

// Encounters and bosses (Phase 5).
function loadObject<T>(file: string): T {
  return JSON.parse(readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8').replace(/^﻿/, '')) as T
}
interface EnemyData {
  families: { id: string; name: string; floorWeights: Record<string, number>; twist: string }[]
  roles: Record<string, string[]>
  creatures: {
    id: string
    name: string
    family: string
    role: string
    cr: number
    reskin: string
    ac: number
    hp: number
    hpMult: number
    abilities: Record<string, number>
    saves: Record<string, number>
  }[]
}
const ABILITY_KEYS = ['str', 'dex', 'con', 'int', 'wis', 'cha']
const sameKeys = (o: Record<string, unknown> | undefined) =>
  !!o && Object.keys(o).length === 6 && ABILITY_KEYS.every((k) => k in o)
const enemies = loadObject<EnemyData>('enemies.json')
const budgets = loadObject<{
  floors: { floor: number; budget: string }[]
  budgets: { level: number; low: number; moderate: number; high: number }[]
  creatureXp: Record<string, number>
  maxCreatureCr: number
}>('encounter-budgets.json')
const benchmarks = loadObject<{ benchmarks: { cr: number }[] }>('cr-benchmarks.json').benchmarks
const bossData = loadObject<{
  scaling: { floors: { floor: number; proficientSaves: number }[]; abilityBands: { minCr: number; maxCr: number }[] }
  bosses: {
    id: string
    name: string
    floor: number
    abilityRanks: Record<string, string>
    proficientSaves: string[]
    parts?: { name: string }[]
    partProfiles?: Record<string, { abilityRanks: Record<string, string>; proficientSaves: string[] }>
    attacks: { name: string; percent: number; count: number; die?: string }[]
    specials?: { text: string }[]
    legendaryOptions?: { text: string }[]
    shiftAction: { name: string; text: string; cycleFloors?: number[] }
  }[]
}>('bosses.json')

const familyIds = new Set(enemies.families.map((f) => f.id))
const allRoles = Object.values(enemies.roles).flat()
for (const f of enemies.families) {
  for (const floor of Object.keys(f.floorWeights)) {
    if (!['1', '2', '3', '4'].includes(floor)) fail(`enemies.json family "${f.id}": unknown floor "${floor}"`)
  }
}
for (let floor = 1; floor <= 4; floor++) {
  if (!enemies.families.some((f) => f.floorWeights[floor])) fail(`enemies.json: no family appears on floor ${floor}`)
}
const creatureIds = new Set<string>()
for (const c of enemies.creatures) {
  const where = `enemies.json creature "${c.id}"`
  if (creatureIds.has(c.id)) fail(`${where}: id used twice`)
  creatureIds.add(c.id)
  if (!familyIds.has(c.family)) fail(`${where}: unknown family "${c.family}"`)
  if (!allRoles.includes(c.role)) fail(`${where}: role "${c.role}" isn't listed in roles`)
  if (budgets.creatureXp[String(c.cr)] === undefined) fail(`${where}: no XP value for CR ${c.cr}`)
  if (!(c.ac > 0) || !(c.hp > 0) || !(c.hpMult > 0)) fail(`${where}: needs ac, hp and hpMult`)
  if (!sameKeys(c.abilities) || !sameKeys(c.saves)) fail(`${where}: abilities and saves need str, dex, con, int, wis and cha`)
}
for (const f of enemies.families) {
  if (!enemies.creatures.some((c) => c.family === f.id)) fail(`enemies.json family "${f.id}": has no creatures`)
}
budgets.budgets.forEach((row, i) => {
  if (row.level !== i + 1) fail(`encounter-budgets.json: budget rows must run 1, 2, 3... (row ${i + 1} says ${row.level})`)
})
for (let cr = 1; cr <= budgets.maxCreatureCr; cr++) {
  if (budgets.creatureXp[String(cr)] === undefined) fail(`encounter-budgets.json: no XP value for CR ${cr}`)
}
// An optional CR 1/2 row first, then CR 1, 2, 3...
const wholeRows = benchmarks[0]?.cr === 0.5 ? benchmarks.slice(1) : benchmarks
wholeRows.forEach((row, i) => {
  if (row.cr !== i + 1) fail(`cr-benchmarks.json: rows must run CR 1/2 (optional), 1, 2, 3... (found ${row.cr} where ${i + 1} belongs)`)
})
const bossIds = new Set<string>()
const PLACEHOLDER = /\{([a-z]+)(?::[\d.]+(?::d\d+)?)?\}/g
for (const b of bossData.bosses) {
  const where = `bosses.json "${b.id}"`
  if (bossIds.has(b.id)) fail(`${where}: id used twice`)
  bossIds.add(b.id)
  if (!bossData.scaling.floors.some((f) => f.floor === b.floor)) fail(`${where}: unknown floor ${b.floor}`)
  if (!b.attacks?.length) fail(`${where}: needs at least one attack`)
  for (const a of b.attacks ?? []) {
    if (!(a.percent > 0) || !(a.count >= 1)) fail(`${where}: attack "${a.name}" needs a percent and count`)
    if (!/^d(6|8|10|12)$/.test(a.die ?? '')) fail(`${where}: attack "${a.name}" needs a die (d6, d8, d10 or d12; bible: Damage dice)`)
  }
  if (!b.shiftAction?.name || !b.shiftAction.text) fail(`${where}: needs a Shift Action`)
  const RANKS = ['primary', 'strong', 'average', 'weak']
  const profiles = [['', b], ...Object.entries(b.partProfiles ?? {})] as const
  for (const [part, prof] of profiles) {
    const label = part ? `${where} part "${part}"` : where
    if (!sameKeys(prof.abilityRanks) || !Object.values(prof.abilityRanks).every((r) => RANKS.includes(r))) {
      fail(`${label}: abilityRanks needs str, dex, con, int, wis and cha, each primary, strong, average or weak`)
    }
    if (!prof.proficientSaves.every((s) => ABILITY_KEYS.includes(s))) fail(`${label}: unknown ability in proficientSaves`)
    if (part && !(b.parts ?? []).some((p) => p.name === part)) fail(`${label}: no part with that name`)
  }
  const floorSaves = bossData.scaling.floors.find((f) => f.floor === b.floor)?.proficientSaves
  if (b.proficientSaves.length !== floorSaves) fail(`${where}: floor ${b.floor} bosses are proficient in ${floorSaves} saves, not ${b.proficientSaves.length}`)
  const texts = [...(b.specials ?? []), ...(b.legendaryOptions ?? []), ...b.attacks, b.shiftAction].map((t) => ('text' in t ? t.text : ''))
  for (const text of texts) {
    for (const m of text.matchAll(PLACEHOLDER)) {
      if (!['dmg', 'hp', 'bpb', 'dc'].includes(m[1])) fail(`${where}: unknown placeholder "${m[0]}"`)
    }
  }
}
for (let floor = 1; floor <= 5; floor++) {
  const count = bossData.bosses.filter((b) => b.floor === floor).length
  if (count < 1) fail(`bosses.json: no boss for floor ${floor}`)
}
// Battle map (creature sizes, room grid, trick placement).
const battleMap = loadObject<{
  roomSquares: Record<string, number>
  sizeSquares: Record<string, number>
  entrance: { default: string; shapes: Record<string, string> }
  avoid?: Record<string, { x: number; y: number; w: number; h: number }[]>
  trickTerrain: Record<string, { floor: number; shapes: string[]; features: string[]; avoidShapes?: string[] }>
  areaArt?: Record<string, { art: string }>
}>('battle-map.json')
const mapLayouts = loadObject<{
  shapes: { id: string }[]
  sizes: { id: string }[]
  terrain: { id: string }[]
  lighting: { id: string }[]
  floor4GoldenLight: { id: string }
}>('room-layouts.json')
const mapTricks = loadObject<{ tricks: { id: string; floor: number; springLine?: unknown }[] }>('room-tricks.json').tricks
const SIDES = ['north', 'south', 'east', 'west']
const shapeIds = new Set(mapLayouts.shapes.map((s) => s.id))
const terrainIds = new Set(mapLayouts.terrain.map((t) => t.id))
for (const s of mapLayouts.sizes) {
  if (!(battleMap.roomSquares[s.id] > 0)) fail(`battle-map.json: roomSquares needs a square count for room size "${s.id}"`)
}
if (!SIDES.includes(battleMap.entrance.default)) fail(`battle-map.json: entrance.default must be north, south, east or west`)
for (const [shape, areas] of Object.entries(battleMap.avoid ?? {})) {
  if (!shapeIds.has(shape)) fail(`battle-map.json avoid: unknown shape "${shape}"`)
  for (const a of areas) {
    const ok = [a.x, a.y, a.w, a.h].every((v) => v >= 0 && v <= 1) && a.x + a.w <= 1 && a.y + a.h <= 1
    if (!ok) fail(`battle-map.json avoid "${shape}": areas are fractions of the map, from 0 to 1`)
  }
}
for (const [shape, side] of Object.entries(battleMap.entrance.shapes)) {
  if (!shapeIds.has(shape)) fail(`battle-map.json entrance: unknown shape "${shape}"`)
  if (!SIDES.includes(side)) fail(`battle-map.json entrance "${shape}": side must be north, south, east or west`)
}
for (const c of enemies.creatures as { id: string; size?: string }[]) {
  if (!c.size || battleMap.sizeSquares[c.size] === undefined) fail(`enemies.json creature "${c.id}": size "${c.size}" isn't in battle-map.json sizeSquares`)
}
for (const t of mapTricks) {
  if (t.springLine !== undefined && typeof t.springLine !== 'boolean') {
    fail(`room-tricks.json "${t.id}": springLine must be a boolean`)
  }
  const pref = battleMap.trickTerrain[t.id]
  if (!pref) continue
  if (pref.floor !== t.floor) fail(`battle-map.json trickTerrain "${t.id}": floor ${pref.floor} but the trick is floor ${t.floor}`)
}
for (const [id, pref] of Object.entries(battleMap.trickTerrain)) {
  if (!mapTricks.some((t) => t.id === id)) fail(`battle-map.json trickTerrain: unknown trick "${id}"`)
  for (const s of [...pref.shapes, ...(pref.avoidShapes ?? [])]) if (!shapeIds.has(s)) fail(`battle-map.json trickTerrain "${id}": unknown shape "${s}"`)
  for (const f of pref.features) if (!terrainIds.has(f)) fail(`battle-map.json trickTerrain "${id}": unknown terrain "${f}"`)
}

// Boss arenas (arenas.json): every boss has one, pieces fit the grid, art exists,
// and each token follows a real HP tracker.
type Box = { x: number; y: number; w: number; h: number }
const arenaData = loadObject<{
  squares: number
  arenas: Record<
    string,
    {
      entrance: Box
      tokens: { name: string; size: number; art: string; hp: string; x: number; y: number; forms?: Record<string, string> }[]
      objects: (Box & { art: string; name: string; phase?: number })[]
      areas: (Box & { kind: string; name: string; phase?: number })[]
      squareActions?: { id: string; label: string; art: string; note?: string }[]
      bossMoves?: { id: string; label: string; note?: string }[]
      shiftEffect?: Record<string, unknown>
      bloodiedEffect?: Record<string, unknown>
      phase2?: boolean
    }
  >
  palette: { art: string; name: string; w: number; h: number; floor?: boolean }[]
}>('arenas.json')
const artFiles = new Set<string>()
for (const folder of readdirSync(new URL('../src/art/', import.meta.url), { withFileTypes: true })) {
  if (!folder.isDirectory()) continue
  for (const f of readdirSync(new URL(`../src/art/${folder.name}/`, import.meta.url))) artFiles.add(`${folder.name}:${f.replace(/\.[a-z]+$/, '')}`)
}
const N = arenaData.squares
const inGrid = (b: Box) => b.x >= 0 && b.y >= 0 && b.w >= 1 && b.h >= 1 && b.x + b.w <= N && b.y + b.h <= N
const paletteArts = new Set(arenaData.palette.map((p) => p.art))
const EFFECT_KINDS = ['chasms', 'conveyor', 'eclipse', 'gravity', 'halves', 'highlight', 'march', 'mirror', 'orbit', 'place', 'push', 'rotate', 'sections', 'tilt', 'tracks']
const squareActionIds = new Set<string>()
const bossMoveIds = new Set<string>()
const bossParts = bossData.bosses as unknown as { id: string; parts?: { name: string; count: number }[] }[]
for (const b of bossParts) if (!arenaData.arenas[b.id]) fail(`arenas.json: no arena for boss "${b.id}"`)
for (const [id, arena] of Object.entries(arenaData.arenas)) {
  const where = `arenas.json "${id}"`
  const boss = bossParts.find((b) => b.id === id)
  if (!boss) fail(`${where}: unknown boss`)
  if (!inGrid(arena.entrance)) fail(`${where}: entrance is off the grid`)
  for (const t of arena.tokens) {
    if (!inGrid({ x: t.x, y: t.y, w: t.size, h: t.size })) fail(`${where} token "${t.name}": off the grid`)
    for (const art of [t.art, ...Object.values(t.forms ?? {})]) if (!artFiles.has(art)) fail(`${where} token "${t.name}": no art file "${art}"`)
    if (t.hp !== 'boss') {
      const m = /^part:(.+):(\d+)$/.exec(t.hp)
      const part = m && boss?.parts?.find((p) => p.name === m[1])
      if (!m || !part || Number(m[2]) >= part.count) fail(`${where} token "${t.name}": hp "${t.hp}" isn't one of the boss's part trackers`)
    }
  }
  for (const o of arena.objects) {
    if (!inGrid(o)) fail(`${where} object "${o.name}": off the grid`)
    if (!artFiles.has(`objects:${o.art}`)) fail(`${where} object "${o.name}": no art file "objects:${o.art}"`)
  }
  for (const a of arena.areas) if (!inGrid(a)) fail(`${where} area "${a.name}": off the grid`)
  for (const p of [...arena.objects, ...arena.areas]) {
    if (p.phase !== undefined && ![1, 2].includes(p.phase)) fail(`${where} "${p.name}": phase must be 1 or 2`)
    if (p.phase === 2 && !arena.phase2 && !arena.areas.some((a) => a.phase === 2)) fail(`${where} "${p.name}": phase 2 piece in an arena without phase 2`)
  }
  if (arena.phase2 && !artFiles.has(`arenas:${id}-phase-2`)) fail(`${where}: phase2 is on but there's no "arenas:${id}-phase-2" art`)
  if (arena.squareActions !== undefined) {
    if (!Array.isArray(arena.squareActions)) {
      fail(`${where}: squareActions must be an array`)
    } else {
      const seenActionIds = new Set<string>()
      for (const sa of arena.squareActions) {
        if (!sa || typeof sa !== 'object' || Array.isArray(sa)) {
          fail(`${where} squareActions: each entry must be an object`)
          continue
        }
        if (typeof sa.id !== 'string' || !sa.id.trim()) {
          fail(`${where} squareActions: entry needs a non-empty id`)
        } else {
          if (seenActionIds.has(sa.id)) fail(`${where} squareActions: duplicate id "${sa.id}"`)
          seenActionIds.add(sa.id)
          squareActionIds.add(sa.id)
        }
        if (typeof sa.label !== 'string' || !sa.label.trim()) {
          fail(`${where} squareActions "${String(sa.id)}": needs a non-empty label`)
        }
        if (typeof sa.art !== 'string' || !paletteArts.has(sa.art)) {
          fail(`${where} squareActions "${String(sa.id)}": art "${String(sa.art)}" isn't in palette`)
        }
      }
    }
  }
  if (arena.bossMoves !== undefined) {
    if (!Array.isArray(arena.bossMoves)) {
      fail(`${where}: bossMoves must be an array`)
    } else {
      const seenMoveIds = new Set<string>()
      for (const bm of arena.bossMoves) {
        if (!bm || typeof bm !== 'object' || Array.isArray(bm)) {
          fail(`${where} bossMoves: each entry must be an object`)
          continue
        }
        if (typeof bm.id !== 'string' || !bm.id.trim()) {
          fail(`${where} bossMoves: entry needs a non-empty id`)
        } else {
          if (seenMoveIds.has(bm.id)) fail(`${where} bossMoves: duplicate id "${bm.id}"`)
          seenMoveIds.add(bm.id)
          bossMoveIds.add(bm.id)
        }
        if (typeof bm.label !== 'string' || !bm.label.trim()) {
          fail(`${where} bossMoves "${String(bm.id)}": needs a non-empty label`)
        }
      }
    }
  }
  for (const field of ['shiftEffect', 'bloodiedEffect'] as const) {
    const eff = arena[field]
    if (!eff) continue
    const label = `${where} ${field}`
    if (typeof eff.kind !== 'string' || !EFFECT_KINDS.includes(eff.kind)) {
      fail(`${label}: unknown kind "${String(eff.kind)}"`)
      continue
    }
    if (eff.kind === 'conveyor') {
      if (typeof eff.squares !== 'number' || eff.squares < 1) fail(`${label}: conveyor squares must be at least 1`)
      if (!Array.isArray(eff.strips) || eff.strips.length < 1) fail(`${label}: conveyor needs at least one strip`)
      else {
        for (const s of eff.strips as { x?: unknown; w?: unknown; dy?: unknown }[]) {
          if (
            typeof s?.x !== 'number' ||
            typeof s?.w !== 'number' ||
            s.w < 1 ||
            s.x < 0 ||
            s.x + s.w > N ||
            (s.dy !== 1 && s.dy !== -1)
          ) {
            fail(`${label}: conveyor strip needs x inside the grid, w >= 1 and dy of 1 or -1`)
          }
        }
      }
    }
    if (eff.kind === 'push') {
      if (eff.zone !== 'walls' && eff.zone !== 'all') fail(`${label}: push zone must be "walls" or "all"`)
      if (eff.toward !== 'center' && eff.toward !== 'boss') fail(`${label}: push toward must be "center" or "boss"`)
      if (typeof eff.squares !== 'number' || eff.squares < 1) fail(`${label}: push squares must be at least 1`)
      if (eff.zone === 'walls' && (typeof eff.within !== 'number' || eff.within < 1)) {
        fail(`${label}: push with zone "walls" needs within >= 1`)
      }
    }
    if (eff.kind === 'tilt') {
      if (typeof eff.squares !== 'number' || eff.squares < 1) fail(`${label}: tilt squares must be at least 1`)
      if (!Array.isArray(eff.carry)) fail(`${label}: tilt needs a carry list`)
      else {
        for (const art of eff.carry) {
          if (typeof art !== 'string' || !paletteArts.has(art)) fail(`${label}: tilt carry "${String(art)}" isn't in palette`)
        }
      }
    }
    if (eff.kind === 'rotate') {
      if (typeof eff.within !== 'number' || eff.within < 1) fail(`${label}: rotate within must be at least 1`)
      if (eff.afterimage !== undefined && (typeof eff.afterimage !== 'string' || !paletteArts.has(eff.afterimage))) {
        fail(`${label}: rotate afterimage "${String(eff.afterimage)}" isn't in palette`)
      }
    }
    if (eff.kind === 'gravity') {
      if (typeof eff.squares !== 'number' || eff.squares < 1) fail(`${label}: gravity squares must be at least 1`)
    }
    if (eff.kind === 'sections') {
      if (!(Number(eff.count) >= 1 && Number(eff.w) >= 1 && Number(eff.h) >= 1)) fail(`${label}: sections need count, w and h of at least 1`)
      if (!Array.isArray(eff.outcomes) || eff.outcomes.length < 1) fail(`${label}: sections need at least one outcome`)
    }
    if (eff.kind === 'tracks') {
      if (typeof eff.art !== 'string' || !paletteArts.has(eff.art)) fail(`${label}: tracks art "${String(eff.art)}" isn't in palette`)
      if (!arena.areas.some((a) => a.kind === eff.track)) fail(`${label}: no "${String(eff.track)}" areas for the tracks`)
    }
    if (eff.kind === 'orbit') {
      if (typeof eff.art !== 'string' || !paletteArts.has(eff.art)) fail(`${label}: orbit art "${String(eff.art)}" isn't in palette`)
      if (typeof eff.squares !== 'number' || eff.squares < 1) fail(`${label}: orbit squares must be at least 1`)
    }
    if (eff.kind === 'chasms') {
      if (!Array.isArray(eff.areas) || eff.areas.length < 1) fail(`${label}: chasms need at least one area`)
      else for (const a of eff.areas as Box[]) if (!inGrid(a)) fail(`${label}: a chasm area is off the grid`)
      if (eff.suppressBoons !== undefined) {
        const sb = eff.suppressBoons as { count?: unknown; note?: unknown } | null
        if (!sb || typeof sb !== 'object' || Array.isArray(sb)) {
          fail(`${label}: suppressBoons must be an object with count and note`)
        } else {
          if (!Number.isInteger(sb.count) || (sb.count as number) < 1) {
            fail(`${label}: suppressBoons.count must be a whole number of at least 1`)
          }
          if (typeof sb.note !== 'string' || !sb.note.trim()) {
            fail(`${label}: suppressBoons.note must be a non-empty string`)
          }
        }
      }
    }
    if (eff.kind === 'halves') {
      const halves = eff as { first?: { kind?: string; name?: string }; second?: { kind?: string; name?: string } }
      if (!halves.first?.kind || !halves.first.name || !halves.second?.kind || !halves.second.name) fail(`${label}: halves need first and second kind and name`)
    }
    if (eff.kind === 'eclipse') {
      const ec = eff as { zenith?: { kind?: string; name?: string }; umbra?: { kind?: string; name?: string; within?: number } }
      if (!ec.zenith?.kind || !ec.zenith.name || !ec.umbra?.kind || !ec.umbra.name) fail(`${label}: eclipse needs zenith and umbra kind and name`)
      if (!(Number(ec.umbra?.within) >= 0)) fail(`${label}: eclipse umbra within must be 0 or more`)
    }
    if (eff.kind === 'highlight') {
      if (typeof eff.art !== 'string' || !paletteArts.has(eff.art)) fail(`${label}: highlight art "${String(eff.art)}" isn't in palette`)
    }
    if (eff.kind === 'place') {
      if (typeof eff.art !== 'string' || !paletteArts.has(eff.art)) fail(`${label}: place art "${String(eff.art)}" isn't in palette`)
      if (!Array.isArray(eff.spots) || eff.spots.length < 1) fail(`${label}: place needs at least one spot`)
    }
  }
}
for (const p of arenaData.palette) {
  if (!artFiles.has(`objects:${p.art}`)) fail(`arenas.json palette "${p.name}": no art file "objects:${p.art}"`)
  if (!(p.w >= 1 && p.h >= 1)) fail(`arenas.json palette "${p.name}": w and h must be at least 1`)
}

// 3D map planner parameters (map-3d.json).
// Keep these builder/effect lists in sync with src/map3d/plan/layout.ts.
const MAP3D_SHAPE_BUILDERS = [
  'avoid-blocks',
  'hanging-vault',
  'chasm-bridge',
  'ring-pit',
  'hex-walls',
  'switchback-walls',
  'honeycomb-ridges',
  'stair-tiers',
]
const MAP3D_ELEVATION_BUILDERS = ['ledge', 'stepped-patches', 'pit']
const MAP3D_FEATURE_EFFECTS = ['climb-column', 'jump-line', 'catwalk']
// Keep this profile list in sync with src/map3d/plan/heights.ts.
const MAP3D_HEIGHT_PROFILES = [
  'disc',
  'scatter',
  'rubble',
  'groove',
  'alcove',
  'sides',
  'pillar',
  'disc-over-void',
  'causeway',
]

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const checkRange = (where: string, r: unknown) => {
  if (!Array.isArray(r) || r.length !== 2 || !isFiniteNum(r[0]) || !isFiniteNum(r[1]) || r[0] > r[1]) {
    fail(`${where}: expected [min, max] with min <= max`)
  }
}

const map3d = loadObject<{
  tierHeight: unknown
  stepLimit: unknown
  wallTop: unknown
  pitDepth: unknown
  route: Record<string, unknown>
  shapes: Record<string, Record<string, unknown>>
  elevation: Record<string, Record<string, unknown>>
  features: Record<string, Record<string, unknown>>
  lattice: Record<string, unknown>
  pavers: Record<string, unknown>
  walls: Record<string, unknown>
  heights: Record<string, unknown>
  profiles: Record<string, Record<string, unknown>>
}>('map-3d.json')

if (!isFiniteNum(map3d.tierHeight) || map3d.tierHeight <= 0) fail('map-3d.json: tierHeight must be > 0')
if (!isFiniteNum(map3d.stepLimit) || map3d.stepLimit <= 0) fail('map-3d.json: stepLimit must be > 0')
if (!isFiniteNum(map3d.pitDepth) || map3d.pitDepth <= 0) fail('map-3d.json: pitDepth must be > 0')
checkRange('map-3d.json wallTop', map3d.wallTop)
for (const key of ['floorCost', 'jumpCost', 'climbCost', 'carveCost', 'stepCost']) {
  const val = map3d.route?.[key]
  if (!isFiniteNum(val) || val < 0) fail(`map-3d.json route.${key}: must be a number >= 0`)
}

for (const id of shapeIds) {
  if (!map3d.shapes?.[id]) fail(`map-3d.json shapes: missing entry for room shape "${id}"`)
}
for (const [id, cfg] of Object.entries(map3d.shapes ?? {})) {
  const where = `map-3d.json shapes "${id}"`
  if (!shapeIds.has(id)) fail(`${where}: unknown room shape`)
  if (typeof cfg.builder !== 'string' || !MAP3D_SHAPE_BUILDERS.includes(cfg.builder)) {
    fail(`${where}: unknown builder "${String(cfg.builder)}"`)
  }
  for (const rangeKey of ['blockTop', 'wallTop', 'hangingBottom', 'hangingRadius']) {
    if (rangeKey in cfg) checkRange(`${where}.${rangeKey}`, cfg[rangeKey])
  }
}

for (const [roll, cfg] of Object.entries(map3d.elevation ?? {})) {
  const where = `map-3d.json elevation "${roll}"`
  if (typeof cfg.builder !== 'string' || !MAP3D_ELEVATION_BUILDERS.includes(cfg.builder)) {
    fail(`${where}: unknown builder "${String(cfg.builder)}"`)
  }
}

for (const [id, cfg] of Object.entries(map3d.features ?? {})) {
  const where = `map-3d.json features "${id}"`
  if (!terrainIds.has(id) && !artFiles.has(`objects:${id}`)) {
    fail(`${where}: unknown terrain or object art id`)
  }
  if (typeof cfg.effect !== 'string' || !MAP3D_FEATURE_EFFECTS.includes(cfg.effect)) {
    fail(`${where}: unknown effect "${String(cfg.effect)}"`)
  }
  if ('top' in cfg) checkRange(`${where}.top`, cfg.top)
}

if (!map3d.lattice || typeof map3d.lattice !== 'object') {
  fail('map-3d.json: missing lattice section')
} else {
  for (const key of [
    'minAcross',
    'maxAcross',
    'skew',
    'noiseScale',
    'spacingFactor',
    'margin',
    'outsideStart',
    'outsideGrowRate',
    'outsideMaxScale',
    'relaxIterations',
    'samplerAttempts',
  ]) {
    const val = map3d.lattice[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json lattice.${key}: must be a number > 0`)
  }
  checkRange('map-3d.json lattice.noiseRange', map3d.lattice.noiseRange)
  if (
    isFiniteNum(map3d.lattice.minAcross) &&
    isFiniteNum(map3d.lattice.maxAcross) &&
    map3d.lattice.minAcross >= map3d.lattice.maxAcross
  ) {
    fail('map-3d.json lattice: minAcross must be < maxAcross')
  }
  const wb = map3d.lattice.wallBundles as Record<string, unknown> | undefined
  if (!wb || typeof wb !== 'object' || Array.isArray(wb)) {
    fail('map-3d.json lattice: missing wallBundles object')
  } else {
    if (!isFiniteNum(wb.cell) || wb.cell < 0.2 || wb.cell > 3) {
      fail('map-3d.json lattice.wallBundles.cell: must be a number from 0.2 to 3')
    }
    if (!isFiniteNum(wb.chance) || wb.chance < 0 || wb.chance > 1) {
      fail('map-3d.json lattice.wallBundles.chance: must be a number from 0 to 1')
    }
    for (const rangeKey of ['wide', 'narrow']) {
      checkRange(`map-3d.json lattice.wallBundles.${rangeKey}`, wb[rangeKey])
      const r = wb[rangeKey] as number[]
      if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && isFiniteNum(r[1]) && (r[0] < 0.1 || r[1] > 2)) {
        fail(`map-3d.json lattice.wallBundles.${rangeKey}: values must be from 0.1 to 2`)
      }
    }
  }
}

if (!map3d.pavers || typeof map3d.pavers !== 'object' || Array.isArray(map3d.pavers)) {
  fail('map-3d.json: missing pavers section')
} else {
  const p = map3d.pavers
  for (const key of ['across', 'drift', 'driftScale', 'jitter', 'margin']) {
    const val = p[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json pavers.${key}: must be a number > 0`)
  }
  if (isFiniteNum(p.across) && (p.across < 0.3 || p.across > 1.0)) {
    fail('map-3d.json pavers.across: must be from 0.3 to 1.0')
  }
  for (const key of ['jitter', 'drift']) {
    const val = p[key]
    if (isFiniteNum(val) && val >= 0.4) fail(`map-3d.json pavers.${key}: must be below 0.4`)
  }
  if (!isFiniteNum(p.blockAcross) || p.blockAcross < 0.3 || p.blockAcross > 1.2) {
    fail('map-3d.json pavers.blockAcross: must be a number from 0.3 to 1.2')
  }
  if (!isFiniteNum(p.blockJitter) || p.blockJitter < 0 || p.blockJitter > 0.4) {
    fail('map-3d.json pavers.blockJitter: must be a number from 0 to 0.4')
  }
  if (!isFiniteNum(p.seamRow) || p.seamRow < 0.2 || p.seamRow > 1) {
    fail('map-3d.json pavers.seamRow: must be a number from 0.2 to 1')
  }
  if (!isFiniteNum(p.seamClear) || p.seamClear < 0.3 || p.seamClear > 1.5) {
    fail('map-3d.json pavers.seamClear: must be a number from 0.3 to 1.5')
  }
  if (!isFiniteNum(p.minEdgeShare) || p.minEdgeShare < 0 || p.minEdgeShare > 0.8) {
    fail('map-3d.json pavers.minEdgeShare: must be a number from 0 to 0.8')
  }
}

if (!map3d.walls || typeof map3d.walls !== 'object' || Array.isArray(map3d.walls)) {
  fail('map-3d.json: missing walls section')
} else {
  const w = map3d.walls
  if (!isFiniteNum(w.stepWidth) || w.stepWidth <= 0 || w.stepWidth > 0.5) {
    fail('map-3d.json walls.stepWidth: must be a number > 0 and <= 0.5')
  }
  const wallSteps = w.steps
  if (
    !Array.isArray(wallSteps) ||
    wallSteps.length === 0 ||
    !wallSteps.every((v): v is number => isFiniteNum(v) && v > 0) ||
    wallSteps.some((v, i) => i > 0 && v <= wallSteps[i - 1])
  ) {
    fail('map-3d.json walls.steps: must be a non-empty array of numbers > 0 in increasing order')
  }
  if (!isFiniteNum(w.stepSkipChance) || (w.stepSkipChance as number) < 0 || (w.stepSkipChance as number) > 1) {
    fail('map-3d.json walls.stepSkipChance: must be a number from 0 to 1')
  }
  for (const key of ['bodyJitter', 'stepJitter', 'pilasterRaise', 'brokenJitter']) {
    const val = w[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json walls.${key}: must be a number >= 0`)
  }
  if (!Number.isInteger(w.pilasterSpacing) || (w.pilasterSpacing as number) < 2) {
    fail('map-3d.json walls.pilasterSpacing: must be a whole number >= 2')
  }
  if (!isFiniteNum(w.pilasterWidth) || w.pilasterWidth <= 0 || w.pilasterWidth > 1) {
    fail('map-3d.json walls.pilasterWidth: must be a number > 0 and <= 1')
  }
  if (!isFiniteNum(w.brokenChance) || w.brokenChance < 0 || w.brokenChance > 1) {
    fail('map-3d.json walls.brokenChance: must be a number from 0 to 1')
  }
  checkRange('map-3d.json walls.brokenDrop', w.brokenDrop)
  const brokenDrop = w.brokenDrop as number[]
  if (Array.isArray(brokenDrop) && brokenDrop.length === 2 && isFiniteNum(brokenDrop[0]) && brokenDrop[0] < 0) {
    fail('map-3d.json walls.brokenDrop: values must be >= 0')
  }
  const crown = w.crown as Record<string, unknown> | undefined
  if (!crown || typeof crown !== 'object' || Array.isArray(crown)) {
    fail('map-3d.json walls: missing crown object')
  } else {
    if (!isFiniteNum(crown.size) || crown.size < 0.2 || crown.size > 3) {
      fail('map-3d.json walls.crown.size: must be a number from 0.2 to 3')
    }
    const crownSteps = crown.steps
    if (
      !Array.isArray(crownSteps) ||
      crownSteps.length === 0 ||
      !crownSteps.every((v): v is number => isFiniteNum(v) && v >= -3 && v <= 3)
    ) {
      fail('map-3d.json walls.crown.steps: must be a non-empty array of numbers from -3 to 3')
    }
    if (!isFiniteNum(crown.jitter) || crown.jitter < 0 || crown.jitter > 1) {
      fail('map-3d.json walls.crown.jitter: must be a number from 0 to 1')
    }
  }
}

if (!map3d.heights || typeof map3d.heights !== 'object') {
  fail('map-3d.json: missing heights section')
} else {
  for (const key of ['voidDepth', 'holeDepth', 'corridorStart']) {
    if (!isFiniteNum(map3d.heights[key])) fail(`map-3d.json heights.${key}: must be a number`)
  }
  for (const key of [
    'wallJitter',
    'doorSideRaise',
    'dropJitter',
    'floorJitter',
    'stairJitter',
    'raiseJitter',
    'corridorJitter',
    'corridorDropStart',
    'corridorDropSlope',
    'corridorWallLengthExtra',
    'corridorWallJitter',
    'outsideBase',
    'outsideMaxDist',
    'outsideSlope',
    'outsideWaveAmp',
    'outsideJitter',
    'edgeTolerance',
  ]) {
    const val = map3d.heights[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json heights.${key}: must be a number >= 0`)
  }
  for (const key of [
    'stairTread',
    'corridorLength',
    'corridorHalfWidth',
    'corridorWallHalfWidth',
    'corridorWallHeight',
    'outsideWaveScale',
    'edgeBand',
    'edgeLimit',
    'raisedLimit',
    'noLimit',
  ]) {
    const val = map3d.heights[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json heights.${key}: must be a number > 0`)
  }
  const steps = map3d.heights.clusterSteps
  if (
    !Array.isArray(steps) ||
    steps.length === 0 ||
    !steps.every((v): v is number => isFiniteNum(v) && v >= 0 && v <= 1) ||
    steps.some((v, i) => i > 0 && v <= steps[i - 1])
  ) {
    fail('map-3d.json heights.clusterSteps: must be a non-empty ascending array of numbers from 0 to 1')
  }
  const cg = map3d.heights.clusterGroup as Record<string, unknown> | undefined
  if (!cg || typeof cg !== 'object' || Array.isArray(cg)) {
    fail('map-3d.json heights: missing clusterGroup object')
  } else {
    if (!isFiniteNum(cg.ringWidth) || cg.ringWidth < 0.05 || cg.ringWidth > 2) {
      fail('map-3d.json heights.clusterGroup.ringWidth: must be a number from 0.05 to 2')
    }
    if (!isFiniteNum(cg.groupSize) || cg.groupSize < 0.1 || cg.groupSize > 3) {
      fail('map-3d.json heights.clusterGroup.groupSize: must be a number from 0.1 to 3')
    }
    if (!isFiniteNum(cg.offset) || cg.offset < 0 || cg.offset > 1) {
      fail('map-3d.json heights.clusterGroup.offset: must be a number from 0 to 1')
    }
  }
}

const internalTags = new Set<string>()
for (const cfg of Object.values(map3d.shapes ?? {})) {
  for (const k of ['bridgeFeature', 'daisFeature']) {
    if (typeof cfg[k] === 'string') internalTags.add(cfg[k])
  }
}
for (const cfg of Object.values(map3d.features ?? {})) {
  for (const k of ['runFeature', 'dropFeature']) {
    if (typeof cfg[k] === 'string') internalTags.add(cfg[k])
  }
}
if (!map3d.profiles || typeof map3d.profiles !== 'object') {
  fail('map-3d.json: missing profiles section')
} else {
  for (const [id, cfg] of Object.entries(map3d.profiles)) {
    if (id === '_note') continue
    const where = `map-3d.json profiles "${id}"`
    if (!terrainIds.has(id) && !artFiles.has(`objects:${id}`) && !internalTags.has(id)) {
      fail(`${where}: unknown terrain, object art id, or internal tag`)
    }
    if (typeof cfg.profile !== 'string' || !MAP3D_HEIGHT_PROFILES.includes(cfg.profile)) {
      fail(`${where}: unknown profile "${String(cfg.profile)}"`)
    }
    for (const [k, v] of Object.entries(cfg)) {
      if (k === 'profile') continue
      if (!isFiniteNum(v)) fail(`${where}.${k}: must be a number`)
      if (k === 'limit' && isFiniteNum(v) && v <= 0) fail(`${where}.limit: must be > 0`)
      if (k === 'hexAcross' && isFiniteNum(v) && (cfg.profile !== 'pillar' || v <= 0.4 || v > 1.4)) {
        fail(`${where}.hexAcross: only for the pillar profile, a number above 0.4 and at most 1.4`)
      }
    }
    if (cfg.profile === 'causeway') {
      for (const k of ['raise', 'parapetWidth', 'parapetHeight', 'postSize', 'postHeight']) {
        const val = cfg[k]
        if (!isFiniteNum(val) || val <= 0) fail(`${where}.${k}: must be a number > 0`)
      }
      if (isFiniteNum(cfg.parapetWidth) && cfg.parapetWidth >= 0.5) {
        fail(`${where}.parapetWidth: must be < 0.5`)
      }
      if (isFiniteNum(cfg.postSize) && cfg.postSize >= 0.5) {
        fail(`${where}.postSize: must be < 0.5`)
      }
    }
  }
}

// 3D column face detail (map-3d.json faces). Keep in sync with src/map3d/plan/faces.ts.
const faces = (map3d as unknown as { faces?: Record<string, unknown> }).faces
if (!faces || typeof faces !== 'object') {
  fail('map-3d.json: missing faces section')
} else {
  for (const key of ['chamfer', 'chamferDrop', 'chipDrop', 'chipInset', 'brokenTopTilt', 'sideBevel', 'sideChipSize']) {
    checkRange(`map-3d.json faces.${key}`, faces[key])
    const r = faces[key] as number[]
    if (Array.isArray(r) && r[0] < 0) fail(`map-3d.json faces.${key}: values must be >= 0`)
  }
  checkRange('map-3d.json faces.wearRange', faces.wearRange)
  const wearRange = faces.wearRange as number[]
  if (Array.isArray(wearRange) && wearRange.length === 2 && (wearRange[0] < 0 || wearRange[1] > 3)) {
    fail('map-3d.json faces.wearRange: values must be from 0 to 3')
  }
  if (!Number.isInteger(faces.ringSegments) || (faces.ringSegments as number) < 1 || (faces.ringSegments as number) > 4) {
    fail('map-3d.json faces.ringSegments: must be a whole number from 1 to 4')
  }
  for (const key of ['chipChance', 'floorChipChance', 'topCrackChance', 'secondCrackChance', 'brokenTopChance', 'sideChipChance', 'sideFacetTone', 'sideMottle', 'sideEdgeWear', 'floorRoughness', 'gridStrength']) {
    const v = faces[key]
    if (!isFiniteNum(v) || v < 0 || v > 1) fail(`map-3d.json faces.${key}: must be a number from 0 to 1`)
  }
  if (!isFiniteNum(faces.hueMottle) || faces.hueMottle < 0 || faces.hueMottle > 0.5) {
    fail('map-3d.json faces.hueMottle: must be a number from 0 to 0.5')
  }
  if (!isFiniteNum(faces.edgeVariation) || faces.edgeVariation < 0 || faces.edgeVariation > 0.9) {
    fail('map-3d.json faces.edgeVariation: must be a number from 0 to 0.9')
  }
  if (!Array.isArray(faces.wallCapTone) || faces.wallCapTone.length !== 3 || !faces.wallCapTone.every((v: unknown) => isFiniteNum(v) && (v as number) >= 0 && (v as number) <= 2)) {
    fail('map-3d.json faces.wallCapTone: must be three numbers from 0 to 2')
  }
  if (!isFiniteNum(faces.gridWidth) || faces.gridWidth < 0 || faces.gridWidth > 0.05) {
    fail('map-3d.json faces.gridWidth: must be a number from 0 to 0.05')
  }
  if (!isFiniteNum(faces.sideGrit) || faces.sideGrit < 0 || faces.sideGrit > 2) {
    fail('map-3d.json faces.sideGrit: must be a number from 0 to 2')
  }
  for (const key of ['rimVariation', 'topTilt', 'floorTilt', 'lean', 'toneRange', 'toneMinStep', 'sideToneRange', 'lowerDarken', 'banding', 'grit', 'fracture', 'edgeWear', 'outsideFade', 'mottle']) {
    const v = faces[key]
    if (!isFiniteNum(v) || v < 0) fail(`map-3d.json faces.${key}: must be a number >= 0`)
  }
  const fb = faces.block as Record<string, unknown> | undefined
  if (!fb || typeof fb !== 'object' || Array.isArray(fb)) {
    fail('map-3d.json faces: missing block object')
  } else {
    for (const key of ['topTilt', 'lean']) {
      const v = fb[key]
      if (!isFiniteNum(v) || v < 0 || v > 0.2) {
        fail(`map-3d.json faces.block.${key}: must be a number from 0 to 0.2`)
      }
    }
    for (const key of ['chamfer', 'chamferDrop']) {
      checkRange(`map-3d.json faces.block.${key}`, fb[key])
      const r = fb[key] as number[]
      if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && isFiniteNum(r[1]) && (r[0] < 0 || r[1] > 0.2)) {
        fail(`map-3d.json faces.block.${key}: values must be from 0 to 0.2`)
      }
    }
    if (!isFiniteNum(fb.brokenTopChance) || fb.brokenTopChance < 0 || fb.brokenTopChance > 1) {
      fail('map-3d.json faces.block.brokenTopChance: must be a number from 0 to 1')
    }
    checkRange('map-3d.json faces.block.brokenTopTilt', fb.brokenTopTilt)
    const btt = fb.brokenTopTilt as number[]
    if (Array.isArray(btt) && btt.length === 2 && isFiniteNum(btt[0]) && isFiniteNum(btt[1]) && (btt[0] < 0 || btt[1] > 1)) {
      fail('map-3d.json faces.block.brokenTopTilt: values must be from 0 to 1')
    }
  }
  const fw = faces.walk as Record<string, unknown> | undefined
  if (fw !== undefined) {
    if (!fw || typeof fw !== 'object' || Array.isArray(fw)) {
      fail('map-3d.json faces.walk: must be an object')
    } else {
      for (const key of ['chamfer', 'chamferDrop']) {
        checkRange(`map-3d.json faces.walk.${key}`, fw[key])
        const r = fw[key] as number[]
        if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && isFiniteNum(r[1]) && (r[0] < 0 || r[1] > 0.2)) {
          fail(`map-3d.json faces.walk.${key}: values must be from 0 to 0.2`)
        }
      }
    }
  }
  const sj = faces.sideJoints as Record<string, unknown> | undefined
  if (!sj || typeof sj !== 'object' || Array.isArray(sj)) {
    fail('map-3d.json faces.sideJoints: must be an object')
  } else {
    checkRange('map-3d.json faces.sideJoints.count', sj.count)
    const count = sj.count as number[]
    if (Array.isArray(count) && count.length === 2 && (!Number.isInteger(count[0]) || !Number.isInteger(count[1]) || count[0] < 0)) {
      fail('map-3d.json faces.sideJoints.count: values must be whole numbers >= 0')
    }
    checkRange('map-3d.json faces.sideJoints.depth', sj.depth)
    const depth = sj.depth as number[]
    if (Array.isArray(depth) && depth[0] < 0) fail('map-3d.json faces.sideJoints.depth: values must be >= 0')
    if (!isFiniteNum(sj.width) || sj.width <= 0) fail('map-3d.json faces.sideJoints.width: must be a number > 0')
    if (!isFiniteNum(sj.darkness) || sj.darkness < 0 || sj.darkness > 1) {
      fail('map-3d.json faces.sideJoints.darkness: must be a number from 0 to 1')
    }
    if (!isFiniteNum(sj.wobble) || sj.wobble < 0) fail('map-3d.json faces.sideJoints.wobble: must be a number >= 0')
  }
  if (faces.drums !== undefined) {
    const drums = faces.drums as Record<string, unknown>
    if (!drums || typeof drums !== 'object' || Array.isArray(drums)) {
      fail('map-3d.json faces.drums: must be an object')
    } else {
      const count = drums.count as Record<string, unknown> | undefined
      if (!count || typeof count !== 'object' || Array.isArray(count)) {
        fail('map-3d.json faces.drums.count: must be an object')
      } else {
        for (const kind of ['walk', 'wall', 'block', 'outside']) {
          const r = count[kind]
          if (
            !Array.isArray(r) ||
            r.length !== 2 ||
            !Number.isInteger(r[0]) ||
            !Number.isInteger(r[1]) ||
            (r[0] as number) < 0 ||
            (r[0] as number) > (r[1] as number) ||
            (r[1] as number) > 8
          ) {
            fail(`map-3d.json faces.drums.count.${kind}: must be [min, max] whole numbers with 0 <= min <= max <= 8`)
          }
        }
      }
      checkRange('map-3d.json faces.drums.depth', drums.depth)
      const drumDepth = drums.depth as number[]
      if (Array.isArray(drumDepth) && drumDepth.length === 2 && isFiniteNum(drumDepth[0]) && drumDepth[0] <= 0) {
        fail('map-3d.json faces.drums.depth: min must be > 0')
      }
      for (const key of ['minLength', 'notch', 'shift']) {
        const v = drums[key]
        if (!isFiniteNum(v) || v < 0 || v > 1) {
          fail(`map-3d.json faces.drums.${key}: must be a number from 0 to 1`)
        }
      }
      checkRange('map-3d.json faces.drums.inset', drums.inset)
      const drumInset = drums.inset as number[]
      if (
        Array.isArray(drumInset) &&
        drumInset.length === 2 &&
        isFiniteNum(drumInset[0]) &&
        isFiniteNum(drumInset[1]) &&
        (drumInset[0] < 0 || drumInset[1] > 0.2)
      ) {
        fail('map-3d.json faces.drums.inset: values must be from 0 to 0.2')
      }
    }
  }
}

if (faces && typeof faces === 'object') {
  const tn = faces.treadNosing as Record<string, unknown> | undefined
  if (!tn || typeof tn !== 'object' || Array.isArray(tn)) {
    fail('map-3d.json faces: missing treadNosing object')
  } else {
    for (const key of ['width', 'drop', 'spread', 'lighten']) {
      const v = tn[key]
      if (!isFiniteNum(v) || v < 0) fail(`map-3d.json faces.treadNosing.${key}: must be a number >= 0`)
    }
    if (isFiniteNum(tn.spread) && tn.spread >= 1) fail('map-3d.json faces.treadNosing.spread: must be < 1')
    if (isFiniteNum(tn.lighten) && tn.lighten > 2) fail('map-3d.json faces.treadNosing.lighten: must be <= 2')
  }
}

for (const key of ['topColor', 'sideColor', 'outsideColor']) {
  const c = (map3d as unknown as { faces?: Record<string, unknown> }).faces?.[key]
  if (!Array.isArray(c) || c.length !== 3 || !c.every((v) => isFiniteNum(v) && v >= 0 && v <= 1)) fail(`map-3d.json faces.${key}: must be [r, g, b] with values from 0 to 1`)
}

// 3D grout and gold veins (map-3d.json grout, gold). Keep in sync with src/map3d/plan/veins.ts and field.ts.
const checkColor = (where: string, c: unknown) => {
  if (!Array.isArray(c) || c.length !== 3 || !c.every((v) => isFiniteNum(v) && v >= 0 && v <= 1)) {
    fail(`${where}: must be [r, g, b] with values from 0 to 1`)
  }
}
const extra = map3d as unknown as {
  grout?: Record<string, unknown>
  gold?: Record<string, unknown>
  doorways?: Record<string, unknown>
  plaque?: Record<string, unknown>
  void?: Record<string, unknown>
  lighting?: Record<string, unknown>
  darkness?: Record<string, unknown>
  shafts?: Record<string, unknown>
  atmosphere?: Record<string, unknown>
  camera?: Record<string, unknown>
  props?: Record<string, unknown>
  standees?: Record<string, unknown>
  tokens?: Record<string, unknown>
  picking?: Record<string, unknown>
  templates?: Record<string, unknown>
  trickTiles?: Record<string, unknown>
  trickSprings?: Record<string, unknown>
  falseWall?: Record<string, unknown>
  flavor?: Record<string, unknown>
  flavorProps?: Record<string, unknown>
}
if (!extra.grout || typeof extra.grout !== 'object') {
  fail('map-3d.json: missing grout section')
} else {
  const g = extra.grout
  if (!isFiniteNum(g.gap) || g.gap <= 0 || g.gap > 0.1) fail('map-3d.json grout.gap: must be a number above 0 and at most 0.1')
  checkColor('map-3d.json grout.color', g.color)
  for (const key of ['edge', 'depthFade']) {
    if (!isFiniteNum(g[key]) || (g[key] as number) < 0) fail(`map-3d.json grout.${key}: must be a number >= 0`)
  }
}
if (!extra.gold || typeof extra.gold !== 'object') {
  fail('map-3d.json: missing gold section')
} else {
  const g = extra.gold
  for (const key of ['length', 'branchLength', 'branchAngleDeg', 'sideLength', 'sideBranches']) {
    checkRange(`map-3d.json gold.${key}`, g[key])
  }
  const sideLen = g.sideLength as number[]
  if (Array.isArray(sideLen) && sideLen.length === 2 && isFiniteNum(sideLen[0]) && sideLen[0] < 0) {
    fail('map-3d.json gold.sideLength: values must be >= 0')
  }
  const sideBranches = g.sideBranches as number[]
  if (
    Array.isArray(sideBranches) &&
    sideBranches.length === 2 &&
    (!Number.isInteger(sideBranches[0]) || !Number.isInteger(sideBranches[1]) || sideBranches[0] < 0)
  ) {
    fail('map-3d.json gold.sideBranches: values must be whole numbers >= 0')
  }
  for (const key of ['seamShare', 'branchChance', 'sideChance']) {
    if (!isFiniteNum(g[key]) || (g[key] as number) < 0 || (g[key] as number) > 1) fail(`map-3d.json gold.${key}: must be a number from 0 to 1`)
  }
  for (const key of ['density', 'jitterDeg', 'restGlow', 'seamGlow', 'seamHalo', 'flareGlow', 'halo', 'margin', 'sideWander']) {
    if (!isFiniteNum(g[key]) || (g[key] as number) < 0) fail(`map-3d.json gold.${key}: must be a number >= 0`)
  }
  for (const key of ['step', 'width', 'branchWidth']) {
    if (!isFiniteNum(g[key]) || (g[key] as number) <= 0) fail(`map-3d.json gold.${key}: must be a number > 0`)
  }
  if (!isFiniteNum(g.widthVariation) || (g.widthVariation as number) < 0 || (g.widthVariation as number) > 0.9) {
    fail('map-3d.json gold.widthVariation: must be a number from 0 to 0.9')
  }
  if (![512, 1024, 2048, 4096].includes(g.textureSize as number)) fail('map-3d.json gold.textureSize: must be 512, 1024, 2048 or 4096')
  if (!isFiniteNum(g.groutBaseGlow) || g.groutBaseGlow < 0 || g.groutBaseGlow > 2) {
    fail('map-3d.json gold.groutBaseGlow: must be a number from 0 to 2')
  }
  if (!isFiniteNum(g.groutGlow) || g.groutGlow < 0 || g.groutGlow > 10) {
    fail('map-3d.json gold.groutGlow: must be a number from 0 to 10')
  }
  for (const key of ['groutWidth', 'groutColorMix']) {
    const val = g[key]
    if (!isFiniteNum(val) || val < 0 || val > 1) {
      fail(`map-3d.json gold.${key}: must be a number from 0 to 1`)
    }
  }
  if (!isFiniteNum(g.minPixelWidth) || g.minPixelWidth < 0 || g.minPixelWidth > 4) {
    fail('map-3d.json gold.minPixelWidth: must be a number from 0 to 4')
  }
  checkColor('map-3d.json gold.color', g.color)
  if (g.boss !== undefined) {
    const gb = g.boss as Record<string, unknown>
    const bossGoldKeys = ['densityMult', 'floorRunsMult', 'widthMult', 'sideChanceMult', 'glowMult', 'groutGlowMult']
    if (!gb || typeof gb !== 'object' || Array.isArray(gb)) {
      fail('map-3d.json gold.boss: must be an object')
    } else {
      for (const k of Object.keys(gb)) {
        if (k !== '_note' && k !== 'seamShare' && !bossGoldKeys.includes(k)) fail(`map-3d.json gold.boss: unknown key "${k}"`)
      }
      for (const k of bossGoldKeys) {
        const v = gb[k]
        if (!isFiniteNum(v) || v < 1 || v > 10) fail(`map-3d.json gold.boss.${k}: must be a number from 1 to 10 (a boss arena is never sparser than an ordinary room)`)
      }
      // Round-3 review: boss veins stay thin and soft (loud scribbles read as twigs), and follow the paver seams.
      if (isFiniteNum(gb.widthMult) && gb.widthMult > 1.25) fail('map-3d.json gold.boss.widthMult: must be at most 1.25 so boss veins stay thin')
      if (isFiniteNum(gb.glowMult) && gb.glowMult > 1.5) fail('map-3d.json gold.boss.glowMult: must be at most 1.5 so boss veins stay soft')
      if (isFiniteNum(gb.sideChanceMult) && gb.sideChanceMult > 2) fail('map-3d.json gold.boss.sideChanceMult: must be at most 2 (few side branches)')
      if (isFiniteNum(gb.floorRunsMult) && gb.floorRunsMult > 1.6) fail('map-3d.json gold.boss.floorRunsMult: must be at most 1.6 (few floor runs)')
      if (!isFiniteNum(gb.seamShare) || gb.seamShare < 0.5 || gb.seamShare > 1 || gb.seamShare < (g.seamShare as number)) {
        fail('map-3d.json gold.boss.seamShare: must be a number from 0.5 to 1, at least gold.seamShare (boss veins follow the paver seams)')
      }
    }
  }
  if (g.floor !== undefined) {
    const fl = g.floor as Record<string, unknown>
    if (!fl || typeof fl !== 'object' || Array.isArray(fl)) {
      fail('map-3d.json gold.floor: must be an object')
    } else {
      if (!Number.isInteger(fl.maxCellEdges) || (fl.maxCellEdges as number) < 1) {
        fail('map-3d.json gold.floor.maxCellEdges: must be a whole number >= 1')
      }
      if (!isFiniteNum(fl.minRunLength) || fl.minRunLength < 0) {
        fail('map-3d.json gold.floor.minRunLength: must be a number >= 0')
      }
      if (!isFiniteNum(fl.runsPer100) || fl.runsPer100 < 0 || fl.runsPer100 > 50) {
        fail('map-3d.json gold.floor.runsPer100: must be a number from 0 to 50')
      }
      for (const rangeKey of ['runLength', 'branchLength']) {
        checkRange(`map-3d.json gold.floor.${rangeKey}`, fl[rangeKey])
        const r = fl[rangeKey] as number[]
        if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && isFiniteNum(r[1]) && (r[0] < 0 || r[1] > 20)) {
          fail(`map-3d.json gold.floor.${rangeKey}: values must be from 0 to 20`)
        }
      }
      for (const key of ['branchChance', 'minFloorShare']) {
        const val = fl[key]
        if (!isFiniteNum(val) || val < 0 || val > 1) {
          fail(`map-3d.json gold.floor.${key}: must be a number from 0 to 1`)
        }
      }
    }
  }
}

// 3D void, pit depth fade, specks, and column foot contact darkness (map-3d.json void).
if (!extra.void || typeof extra.void !== 'object' || Array.isArray(extra.void)) {
  fail('map-3d.json: missing void section')
} else {
  const v = extra.void
  for (const key of ['visibleDepth', 'pitVisibleDepth', 'speckSize', 'speckBrightness', 'contactHeight']) {
    if (!isFiniteNum(v[key]) || (v[key] as number) < 0) {
      fail(`map-3d.json void.${key}: must be a number >= 0`)
    }
  }
  for (const key of ['fadeDepth', 'pitFadeDepth']) {
    if (!isFiniteNum(v[key]) || (v[key] as number) <= 0) {
      fail(`map-3d.json void.${key}: must be a number > 0`)
    }
  }
  for (const key of ['hazeShare', 'pitWallHaze', 'pitFloorHaze', 'pitGridKeep', 'speckDensity', 'contactStrength']) {
    if (!isFiniteNum(v[key]) || (v[key] as number) < 0 || (v[key] as number) > 1) {
      fail(`map-3d.json void.${key}: must be a number from 0 to 1`)
    }
  }
  checkColor('map-3d.json void.hazeColor', v.hazeColor)
  checkColor('map-3d.json void.speckColor', v.speckColor)
  const checkRim = (name: string, obj: unknown): Record<string, unknown> | null => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      fail(`map-3d.json void: missing ${name} object`)
      return null
    }
    const r = obj as Record<string, unknown>
    if (!isFiniteNum(r.width) || r.width < 0 || r.width > 1) {
      fail(`map-3d.json void.${name}.width: must be a number from 0 to 1`)
    }
    if (!isFiniteNum(r.gapChance) || r.gapChance < 0 || r.gapChance > 1) {
      fail(`map-3d.json void.${name}.gapChance: must be a number from 0 to 1`)
    }
    if (!Array.isArray(r.drops) || r.drops.length === 0) {
      fail(`map-3d.json void.${name}.drops: must be a non-empty array of [lo, hi] pairs`)
    } else {
      for (let i = 0; i < r.drops.length; i++) {
        const pair = r.drops[i]
        if (
          !Array.isArray(pair) ||
          pair.length !== 2 ||
          !isFiniteNum(pair[0]) ||
          !isFiniteNum(pair[1]) ||
          pair[0] <= 0 ||
          pair[0] > pair[1]
        ) {
          fail(`map-3d.json void.${name}.drops[${i}]: expected [lo, hi] with 0 < lo <= hi`)
        }
      }
    }
    return r
  }
  checkRim('rim', v.rim)
  const cw = v.chasmWall as Record<string, unknown> | undefined
  if (!cw || typeof cw !== 'object' || Array.isArray(cw)) {
    fail('map-3d.json void: missing chasmWall object')
  } else {
    if (!isFiniteNum(cw.width) || cw.width < 0.05 || cw.width > 2) {
      fail('map-3d.json void.chasmWall.width: must be a number from 0.05 to 2')
    }
    if (!isFiniteNum(cw.topDrop) || cw.topDrop < 0) {
      fail('map-3d.json void.chasmWall.topDrop: must be a number >= 0')
    }
    if (
      !isFiniteNum(cw.bottomDrop) ||
      cw.bottomDrop > 12 ||
      cw.bottomDrop <= 0 ||
      (isFiniteNum(cw.topDrop) && cw.bottomDrop <= cw.topDrop)
    ) {
      fail('map-3d.json void.chasmWall.bottomDrop: must be > topDrop and <= 12')
    }
    if (!isFiniteNum(cw.curve) || cw.curve < 0.2 || cw.curve > 4) {
      fail('map-3d.json void.chasmWall.curve: must be a number from 0.2 to 4')
    }
    if (!isFiniteNum(cw.jitter) || cw.jitter < 0 || cw.jitter > 1) {
      fail('map-3d.json void.chasmWall.jitter: must be a number from 0 to 1')
    }
    if (!isFiniteNum(cw.across) || cw.across < 0.1 || cw.across > 1) {
      fail('map-3d.json void.chasmWall.across: must be a number from 0.1 to 1')
    }
  }
  const dw = v.dropWall as Record<string, unknown> | undefined
  if (!dw || typeof dw !== 'object' || Array.isArray(dw)) {
    fail('map-3d.json void: missing dropWall object')
  } else {
    if (!isFiniteNum(dw.width) || dw.width < 0.05 || dw.width > 0.5) {
      fail('map-3d.json void.dropWall.width: must be a number from 0.05 to 0.5')
    }
    if (!isFiniteNum(dw.topDrop) || dw.topDrop < 0) {
      fail('map-3d.json void.dropWall.topDrop: must be a number >= 0')
    }
    if (!isFiniteNum(dw.curve) || dw.curve < 0.2 || dw.curve > 4) {
      fail('map-3d.json void.dropWall.curve: must be a number from 0.2 to 4')
    }
    if (!isFiniteNum(dw.jitter) || dw.jitter < 0 || dw.jitter > 1) {
      fail('map-3d.json void.dropWall.jitter: must be a number from 0 to 1')
    }
    if (!isFiniteNum(dw.rimWidth) || dw.rimWidth < 0 || (isFiniteNum(dw.width) && dw.rimWidth > dw.width)) {
      fail('map-3d.json void.dropWall.rimWidth: must be a number from 0 to width')
    }
    if (!isFiniteNum(dw.rimChance) || dw.rimChance < 0 || dw.rimChance > 1) {
      fail('map-3d.json void.dropWall.rimChance: must be a number from 0 to 1')
    }
    checkRange('map-3d.json void.dropWall.rimDrop', dw.rimDrop)
    const rd = dw.rimDrop as number[]
    if (Array.isArray(rd) && rd.length === 2 && isFiniteNum(rd[0]) && isFiniteNum(rd[1]) && (rd[0] < 0 || rd[1] > 0.1)) {
      fail('map-3d.json void.dropWall.rimDrop: values must be from 0 to 0.1')
    }
    if (!isFiniteNum(dw.across) || dw.across < 0.1 || dw.across > 1) {
      fail('map-3d.json void.dropWall.across: must be a number from 0.1 to 1')
    }
    if (!isFiniteNum(dw.floorFadeStart) || dw.floorFadeStart < 0 || dw.floorFadeStart > 4) {
      fail('map-3d.json void.dropWall.floorFadeStart: must be a number from 0 to 4')
    }
    if (!isFiniteNum(dw.clearRadius) || dw.clearRadius < 0 || dw.clearRadius >= 0.5) {
      fail('map-3d.json void.dropWall.clearRadius: must be a number from 0 up to (not including) 0.5')
    }
    if (!isFiniteNum(dw.floorAcross) || dw.floorAcross < 0.1 || dw.floorAcross > 1) {
      fail('map-3d.json void.dropWall.floorAcross: must be a number from 0.1 to 1')
    }
  }
  const dropRim = v.dropRim as Record<string, unknown> | undefined
  if (!dropRim || typeof dropRim !== 'object' || Array.isArray(dropRim)) {
    fail('map-3d.json void: missing dropRim object')
  } else {
    if (!isFiniteNum(dropRim.lipWidth) || dropRim.lipWidth < 0 || dropRim.lipWidth > 1) {
      fail('map-3d.json void.dropRim.lipWidth: must be a number from 0 to 1')
    }
    if (!isFiniteNum(dropRim.lipChance) || dropRim.lipChance < 0 || dropRim.lipChance > 1) {
      fail('map-3d.json void.dropRim.lipChance: must be a number from 0 to 1')
    }
    const ld = dropRim.lipDrop
    if (
      !Array.isArray(ld) ||
      ld.length !== 2 ||
      !isFiniteNum(ld[0]) ||
      !isFiniteNum(ld[1]) ||
      ld[0] < 0 ||
      ld[0] > ld[1]
    ) {
      fail('map-3d.json void.dropRim.lipDrop: expected [lo, hi] with 0 <= lo <= hi')
    }
  }
}

// 3D exit doorways (map-3d.json doorways). Keep in sync with src/map3d/scene/doorways.ts.
const isPow2Tex = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= 32 && (v as number) <= 2048 && (((v as number) & ((v as number) - 1)) === 0)

if (!extra.doorways || typeof extra.doorways !== 'object' || Array.isArray(extra.doorways)) {
  fail('map-3d.json: missing doorways section')
} else {
  const d = extra.doorways
  for (const key of [
    'lintelHeight',
    'lintelThickness',
    'lintelDepth',
    'lintelOverhang',
    'archChance',
    'brokenSideChance',
    'inscriptionStroke',
    'inscriptionGlow',
    'lampIntensity',
    'lampDistance',
    'trueExitGlow',
    'trueExitLampBoost',
    'trueExitSpill',
    'dmMarkerGlow',
  ]) {
    const val = d[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json doorways.${key}: must be a finite number >= 0`)
  }
  for (const key of ['archRise', 'archRing', 'jambWidth', 'jambProud', 'spillLength']) {
    const val = d[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json doorways.${key}: must be a finite number > 0`)
  }
  for (const key of ['archChance', 'brokenSideChance']) {
    const val = d[key]
    if (isFiniteNum(val) && (val < 0 || val > 1)) fail(`map-3d.json doorways.${key}: must be from 0 to 1`)
  }
  if (
    !Number.isInteger(d.archSegments) ||
    (d.archSegments as number) < 3 ||
    (d.archSegments as number) > 15 ||
    (d.archSegments as number) % 2 !== 1
  ) {
    fail('map-3d.json doorways.archSegments: must be an odd whole number from 3 to 15')
  }
  if (!Number.isInteger(d.brokenStones) || (d.brokenStones as number) < 0) {
    fail('map-3d.json doorways.brokenStones: must be a whole number >= 0')
  }
  if (!Array.isArray(d.inscriptionTexture) || d.inscriptionTexture.length !== 2 || !d.inscriptionTexture.every(isPow2Tex)) {
    fail('map-3d.json doorways.inscriptionTexture: must be two whole powers of two from 32 to 2048')
  }
  for (const key of ['inscriptionColor', 'lampColor', 'trueExitColor', 'dmMarkerColor']) {
    checkColor(`map-3d.json doorways.${key}`, d[key])
  }
}

// 3D stair rune plaque (map-3d.json plaque). Keep in sync with src/map3d/scene/doorways.ts.
if (!extra.plaque || typeof extra.plaque !== 'object' || Array.isArray(extra.plaque)) {
  fail('map-3d.json: missing plaque section')
} else {
  const p = extra.plaque
  if (!Array.isArray(p.size) || p.size.length !== 3 || !p.size.every((v) => isFiniteNum(v) && v > 0)) {
    fail('map-3d.json plaque.size: must be [width, height, depth] of 3 finite numbers > 0')
  }
  for (const key of ['proud', 'centreHeight', 'doorClearance', 'glow', 'lightIntensity']) {
    const val = p[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json plaque.${key}: must be a finite number >= 0`)
  }
  if (typeof p.overDoor !== 'boolean') {
    fail('map-3d.json plaque.overDoor: must be true or false')
  }
  if (!isFiniteNum(p.overDoorHeight) || p.overDoorHeight < 0.5 || p.overDoorHeight > 5) {
    fail('map-3d.json plaque.overDoorHeight: must be a finite number from 0.5 to 5')
  }
  for (const key of ['borderWidth', 'borderDepth', 'runeStroke', 'lightDistance', 'lightOffset']) {
    const val = p[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json plaque.${key}: must be a finite number > 0`)
  }
  if (
    Array.isArray(p.size) &&
    p.size.length === 3 &&
    isFiniteNum(p.size[0]) &&
    isFiniteNum(p.size[1]) &&
    isFiniteNum(p.borderWidth) &&
    (p.borderWidth * 2 >= p.size[0] || p.borderWidth * 2 >= p.size[1])
  ) {
    fail('map-3d.json plaque.borderWidth: must be less than half of plaque width and height')
  }
  if (!Number.isInteger(p.plaqueSalt)) {
    fail('map-3d.json plaque.plaqueSalt: must be a whole number')
  }
  if (!Array.isArray(p.runeTexture) || p.runeTexture.length !== 2 || !p.runeTexture.every(isPow2Tex)) {
    fail('map-3d.json plaque.runeTexture: must be two whole powers of two from 32 to 2048')
  }
  for (const key of ['color', 'lightColor', 'plateColor', 'frameColor']) {
    checkColor(`map-3d.json plaque.${key}`, p[key])
  }
  for (const key of ['plateMetalness', 'plateRoughness', 'frameMetalness', 'frameRoughness']) {
    const val = p[key]
    if (!isFiniteNum(val) || val < 0 || val > 1) fail(`map-3d.json plaque.${key}: must be a number from 0 to 1`)
  }
}

// 3D render quality tiers (map-3d.json quality). Keep in sync with src/map3d/scene/quality.ts.
const MAP3D_QUALITY_TIERS = ['high', 'medium', 'low']
const quality = (map3d as unknown as { quality?: { default?: unknown; tiers?: Record<string, Record<string, unknown>> } })
  .quality
if (!quality || typeof quality !== 'object') {
  fail('map-3d.json: missing quality section')
} else {
  if (typeof quality.default !== 'string' || !MAP3D_QUALITY_TIERS.includes(quality.default)) {
    fail('map-3d.json quality.default: must be high, medium or low')
  }
  for (const tier of MAP3D_QUALITY_TIERS) {
    const t = quality.tiers?.[tier]
    const where = `map-3d.json quality.tiers.${tier}`
    if (!t) {
      fail(`${where}: missing`)
      continue
    }
    if (!isFiniteNum(t.pixelRatio) || t.pixelRatio <= 0) fail(`${where}.pixelRatio: must be a number > 0`)
    if (!isFiniteNum(t.shadowMapSize) || t.shadowMapSize < 256) fail(`${where}.shadowMapSize: must be >= 256`)
    for (const k of ['antialias', 'shadows']) {
      if (typeof t[k] !== 'boolean') fail(`${where}.${k}: must be true or false`)
    }
    if (t.ao !== 'gtao' && t.ao !== 'baked') fail(`${where}.ao: must be "gtao" or "baked"`)
    for (const k of ['aoRadius', 'aoIntensity']) {
      if (!isFiniteNum(t[k]) || (t[k] as number) < 0) fail(`${where}.${k}: must be a number >= 0`)
    }
    const bloom = t.bloom as Record<string, unknown> | undefined
    if (!bloom || typeof bloom.enabled !== 'boolean') fail(`${where}.bloom.enabled: must be true or false`)
    for (const k of ['strength', 'radius', 'threshold']) {
      if (!isFiniteNum(bloom?.[k]) || (bloom?.[k] as number) < 0) fail(`${where}.bloom.${k}: must be a number >= 0`)
    }
    const detail = t.detail as Record<string, unknown> | undefined
    for (const k of ['surface', 'chips', 'grout', 'gold']) {
      if (typeof detail?.[k] !== 'boolean') fail(`${where}.detail.${k}: must be true or false`)
    }
    if (!Number.isInteger(detail?.maxDrums) || (detail?.maxDrums as number) < 0 || (detail?.maxDrums as number) > 8) {
      fail(`${where}.detail.maxDrums: must be a whole number from 0 to 8`)
    }
    const maxParts = detail?.maxCreatureParts
    if (!Number.isInteger(maxParts) || (maxParts as number) < 20 || (maxParts as number) > 2000) {
      fail(`${where}.detail.maxCreatureParts: must be a whole number from 20 to 2000`)
    }
  }
}

// 3D magical darkness volumes (map-3d.json darkness).
if (!extra.darkness || typeof extra.darkness !== "object") {
  fail("map-3d.json: missing darkness section")
} else {
  const d = extra.darkness
  if (typeof d.objectId !== "string" || !paletteArts.has(d.objectId)) fail("map-3d.json darkness.objectId: must be a palette object art id")
  if (!Number.isInteger(d.maxPatches) || (d.maxPatches as number) < 1 || (d.maxPatches as number) > 16) fail("map-3d.json darkness.maxPatches: must be a whole number from 1 to 16")
  if (!isFiniteNum(d.height) || d.height <= 0) fail("map-3d.json darkness.height: must be a number > 0")
  for (const key of ["opacity", "stoneDarken", "gridKeep"]) {
    if (!isFiniteNum(d[key]) || (d[key] as number) < 0 || (d[key] as number) > 1) fail(`map-3d.json darkness.${key}: must be a number from 0 to 1`)
  }
  if (!isFiniteNum(d.edgeWidth) || d.edgeWidth < 0) fail("map-3d.json darkness.edgeWidth: must be a number >= 0")
  checkColor("map-3d.json darkness.color", d.color)
}

// 3D overhead light shafts and dust (map-3d.json shafts). Keep in sync with src/map3d/scene/shafts.ts.
if (!extra.shafts || typeof extra.shafts !== 'object' || Array.isArray(extra.shafts)) {
  fail('map-3d.json: missing shafts section')
} else {
  const s = extra.shafts
  if (!Number.isInteger(s.maxShafts) || (s.maxShafts as number) < 0) {
    fail('map-3d.json shafts.maxShafts: must be a whole number >= 0')
  }
  checkRange('map-3d.json shafts.radius', s.radius)
  const rad = s.radius as number[]
  if (Array.isArray(rad) && rad.length === 2 && isFiniteNum(rad[0]) && rad[0] <= 0) {
    fail('map-3d.json shafts.radius: values must be > 0')
  }
  for (const key of ['length', 'edgeSoftness', 'topFade', 'minSpacing']) {
    const val = s[key]
    if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json shafts.${key}: must be a number > 0`)
  }
  if (!isFiniteNum(s.tiltDeg) || s.tiltDeg < 0 || s.tiltDeg >= 90) {
    fail('map-3d.json shafts.tiltDeg: must be a number from 0 to < 90')
  }
  if (!isFiniteNum(s.footFade) || s.footFade <= 0 || s.footFade > 1) {
    fail('map-3d.json shafts.footFade: must be a number > 0 and <= 1')
  }
  if (!Number.isInteger(s.wallClearance) || (s.wallClearance as number) < 0) {
    fail('map-3d.json shafts.wallClearance: must be a whole number >= 0')
  }
  if (typeof s.stairBias !== 'boolean') {
    fail('map-3d.json shafts.stairBias: must be true or false')
  }
  for (const key of ['opacity', 'floorPool', 'wallFade', 'floorBoost']) {
    const val = s[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json shafts.${key}: must be a number >= 0`)
  }
  checkColor('map-3d.json shafts.color', s.color)
  const dust = s.dust as Record<string, unknown> | undefined
  if (!dust || typeof dust !== 'object' || Array.isArray(dust)) {
    fail('map-3d.json shafts: missing dust object')
  } else {
    if (!Number.isInteger(dust.perShaft) || (dust.perShaft as number) < 0) {
      fail('map-3d.json shafts.dust.perShaft: must be a whole number >= 0')
    }
    for (const key of ['size', 'brightness', 'drift', 'sway']) {
      const val = dust[key]
      if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json shafts.dust.${key}: must be a number > 0`)
    }
  }
  const boss = s.boss as Record<string, unknown> | undefined
  if (!boss || typeof boss !== 'object' || Array.isArray(boss)) {
    fail('map-3d.json shafts: missing boss object')
  } else {
    const bossKeys = new Set(['_note', 'enabled', 'frontDistance', 'radius', 'length', 'tiltDeg', 'color', 'opacity', 'edgeSoftness', 'floorPool', 'footFade', 'floorBoost', 'wallFade', 'floorFade', 'poolStretch', 'poolFalloff', 'dust'])
    for (const key of Object.keys(boss)) {
      if (!bossKeys.has(key)) fail(`map-3d.json shafts.boss: unknown key "${key}"`)
    }
    if (typeof boss.enabled !== 'boolean') fail('map-3d.json shafts.boss.enabled: must be true or false')
    if (!isFiniteNum(boss.frontDistance) || boss.frontDistance < 0 || boss.frontDistance > 12) {
      fail('map-3d.json shafts.boss.frontDistance: must be a number from 0 to 12')
    }
    checkRange('map-3d.json shafts.boss.radius', boss.radius)
    const bossRad = boss.radius as number[]
    if (Array.isArray(bossRad) && bossRad.length === 2 && isFiniteNum(bossRad[0]) && bossRad[0] <= 0) {
      fail('map-3d.json shafts.boss.radius: values must be > 0')
    }
    for (const key of ['length', 'edgeSoftness']) {
      const val = boss[key]
      if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json shafts.boss.${key}: must be a number > 0`)
    }
    if (!isFiniteNum(boss.tiltDeg) || boss.tiltDeg < 0 || boss.tiltDeg >= 90) {
      fail('map-3d.json shafts.boss.tiltDeg: must be a number from 0 to < 90')
    }
    if (!isFiniteNum(boss.footFade) || boss.footFade <= 0 || boss.footFade > 1) {
      fail('map-3d.json shafts.boss.footFade: must be a number > 0 and <= 1')
    }
    for (const key of ['opacity', 'floorPool', 'floorBoost', 'wallFade']) {
      const val = boss[key]
      if (!isFiniteNum(val) || val < 0) fail(`map-3d.json shafts.boss.${key}: must be a number >= 0`)
    }
    if (!isFiniteNum(boss.floorFade) || boss.floorFade < 0 || boss.floorFade > 3) {
      fail('map-3d.json shafts.boss.floorFade: must be a number from 0 to 3')
    }
    if (!isFiniteNum(boss.poolStretch) || boss.poolStretch < 1 || boss.poolStretch > 4) {
      fail('map-3d.json shafts.boss.poolStretch: must be a number from 1 to 4')
    }
    if (!isFiniteNum(boss.poolFalloff) || boss.poolFalloff < 1 || boss.poolFalloff > 6) {
      fail('map-3d.json shafts.boss.poolFalloff: must be a number from 1 to 6')
    }
    // A boss beam stays soft and see-through so floor seams read through it (round-3 review): opacity and pool are capped.
    if (isFiniteNum(boss.opacity) && boss.opacity > 0.3) fail('map-3d.json shafts.boss.opacity: must be at most 0.3 so floor seams stay readable through the beam')
    if (isFiniteNum(boss.floorPool) && boss.floorPool > 0.2) fail('map-3d.json shafts.boss.floorPool: must be at most 0.2 (a soft pool, not a bright disc)')
    checkColor('map-3d.json shafts.boss.color', boss.color)
    const bossDust = boss.dust as Record<string, unknown> | undefined
    if (!bossDust || typeof bossDust !== 'object' || Array.isArray(bossDust)) {
      fail('map-3d.json shafts.boss: missing dust object')
    } else {
      if (!Number.isInteger(bossDust.perShaft) || (bossDust.perShaft as number) < 0) {
        fail('map-3d.json shafts.boss.dust.perShaft: must be a whole number >= 0')
      }
      for (const key of ['size', 'brightness', 'drift', 'sway']) {
        const val = bossDust[key]
        if (!isFiniteNum(val) || val <= 0) fail(`map-3d.json shafts.boss.dust.${key}: must be a number > 0`)
      }
    }
  }
}

// 3D room atmosphere, fog, and island-of-light falloff (map-3d.json atmosphere).
if (!extra.atmosphere || typeof extra.atmosphere !== 'object' || Array.isArray(extra.atmosphere)) {
  fail('map-3d.json: missing atmosphere section')
} else {
  const a = extra.atmosphere
  for (const key of ['background', 'fogColor', 'islandColor']) {
    checkColor(`map-3d.json atmosphere.${key}`, a[key])
  }
  for (const key of ['fogDensityScale', 'islandStart', 'islandFade']) {
    const val = a[key]
    if (!isFiniteNum(val) || val < 0) fail(`map-3d.json atmosphere.${key}: must be a number >= 0`)
  }
}

// 3D camera limits and controls (map-3d.json camera). Keep in sync with src/map3d/scene/cameraRig.ts.
if (!extra.camera || typeof extra.camera !== 'object' || Array.isArray(extra.camera)) {
  fail('map-3d.json: missing camera section')
} else {
  const c = extra.camera
  if (!isFiniteNum(c.minPitchDeg) || c.minPitchDeg <= 0 || c.minPitchDeg >= 90) {
    fail('map-3d.json camera.minPitchDeg: must be a number > 0 and < 90')
  }
  if (
    !isFiniteNum(c.playTiltDeg) ||
    c.playTiltDeg >= 90 ||
    (isFiniteNum(c.minPitchDeg) && c.playTiltDeg < c.minPitchDeg)
  ) {
    fail('map-3d.json camera.playTiltDeg: must be a number >= minPitchDeg and < 90')
  }
  for (const key of ['playFov', 'topFov']) {
    const val = c[key]
    if (!isFiniteNum(val) || val <= 0 || val >= 180) {
      fail(`map-3d.json camera.${key}: must be a number > 0 and < 180`)
    }
  }
  if (!isFiniteNum(c.maxZoom) || c.maxZoom < 1) {
    fail('map-3d.json camera.maxZoom: must be a number >= 1')
  }
  if (!isFiniteNum(c.wheelStep) || c.wheelStep <= 0) {
    fail('map-3d.json camera.wheelStep: must be a number > 0')
  }
  if (!isFiniteNum(c.buttonZoomStep) || c.buttonZoomStep <= 1) {
    fail('map-3d.json camera.buttonZoomStep: must be a number > 1')
  }
  for (const key of ['turnMs', 'dragThresholdPx', 'panMarginSquares']) {
    const val = c[key]
    if (!isFiniteNum(val) || val < 0) {
      fail(`map-3d.json camera.${key}: must be a number >= 0`)
    }
  }
  if (!isFiniteNum(c.portraitMarginSquares) || c.portraitMarginSquares < 0 || c.portraitMarginSquares > 2) {
    fail('map-3d.json camera.portraitMarginSquares: must be a number from 0 to 2')
  }
}

// 3D per-room lighting (map-3d.json lighting). Keep in sync with src/map3d/scene/stage.ts.
const LIGHTING_COLOR_KEYS = ['keyColor', 'hemiSky', 'hemiGround', 'rimColor', 'uplightColor', 'stairFillColor'] as const
const LIGHTING_NONNEG_KEYS = [
  'keyIntensity',
  'hemiIntensity',
  'rimIntensity',
  'seam',
  'runeGlow',
  'exposure',
  'uplight',
  'uplightHeight',
  'shaftStrength', 'stairFill', 'stairFillElevation', 'topShadowIntensity',
] as const
const LIGHTING_ALLOWED_KEYS = new Set<string>([
  ...LIGHTING_COLOR_KEYS,
  ...LIGHTING_NONNEG_KEYS,
  'keyPosition',
  'shaftCount',
  'flicker',
])
const lightingIds = new Set([
  ...mapLayouts.lighting.map((l) => l.id),
  mapLayouts.floor4GoldenLight.id,
])
const checkLightingFields = (where: string, obj: Record<string, unknown>, requireAll: boolean) => {
  for (const key of Object.keys(obj)) {
    if (key !== '_note' && !LIGHTING_ALLOWED_KEYS.has(key)) {
      fail(`${where}: unknown lighting field "${key}"`)
    }
  }
  for (const key of LIGHTING_COLOR_KEYS) {
    if (key in obj) checkColor(`${where}.${key}`, obj[key])
    else if (requireAll) fail(`${where}: missing ${key}`)
  }
  for (const key of LIGHTING_NONNEG_KEYS) {
    if (key in obj) {
      const val = obj[key]
      if (!isFiniteNum(val) || val < 0) fail(`${where}.${key}: must be a number >= 0`)
    } else if (requireAll) {
      fail(`${where}: missing ${key}`)
    }
  }
  if ('keyPosition' in obj) {
    const pos = obj.keyPosition
    if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(isFiniteNum)) {
      fail(`${where}.keyPosition: must be [x, y, z] of 3 numbers`)
    }
  } else if (requireAll) {
    fail(`${where}: missing keyPosition`)
  }
  if ('shaftCount' in obj) {
    const val = obj.shaftCount
    if (!Number.isInteger(val) || (val as number) < 0) {
      fail(`${where}.shaftCount: must be a whole number >= 0`)
    }
  } else if (requireAll) {
    fail(`${where}: missing shaftCount`)
  }
  if ('flicker' in obj) {
    const f = obj.flicker
    if (!f || typeof f !== 'object' || Array.isArray(f)) {
      fail(`${where}.flicker: must be an object`)
    } else {
      const flicker = f as Record<string, unknown>
      for (const k of ['dim', 'dark']) {
        const val = flicker[k]
        if (!isFiniteNum(val) || val < 0 || val > 1) {
          fail(`${where}.flicker.${k}: must be a number from 0 to 1`)
        }
      }
      if (!isFiniteNum(flicker.swellSeconds) || flicker.swellSeconds <= 0) {
        fail(`${where}.flicker.swellSeconds: must be a number > 0`)
      }
    }
  }
}
if (!extra.lighting || typeof extra.lighting !== 'object' || Array.isArray(extra.lighting)) {
  fail('map-3d.json: missing lighting section')
} else {
  const def = extra.lighting.default
  if (!def || typeof def !== 'object' || Array.isArray(def)) {
    fail('map-3d.json lighting: missing default object')
  } else {
    checkLightingFields('map-3d.json lighting.default', def as Record<string, unknown>, true)
  }
  const floors = extra.lighting.floors
  if (!floors || typeof floors !== 'object' || Array.isArray(floors)) {
    fail('map-3d.json lighting: missing floors object')
  } else {
    for (const [key, cfg] of Object.entries(floors as Record<string, unknown>)) {
      if (key === '_note') continue
      const where = `map-3d.json lighting.floors "${key}"`
      if (!/^[1-5]$/.test(key)) {
        fail(`${where}: floor key must be a whole number from 1 to 5`)
      }
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
        fail(`${where}: must be an object`)
        continue
      }
      const entry = cfg as Record<string, unknown>
      checkLightingFields(where, entry, false)
      for (const banned of ['uplight', 'shaftCount', 'flicker']) {
        if (banned in entry) {
          fail(`${where}: floor tones must not set "${banned}"`)
        }
      }
    }
  }
  const rooms = extra.lighting.rooms
  if (!rooms || typeof rooms !== 'object' || Array.isArray(rooms)) {
    fail('map-3d.json lighting: missing rooms object')
  } else {
    for (const [id, cfg] of Object.entries(rooms as Record<string, unknown>)) {
      const where = `map-3d.json lighting.rooms "${id}"`
      if (!lightingIds.has(id)) fail(`${where}: unknown lighting id`)
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
        fail(`${where}: must be an object`)
        continue
      }
      checkLightingFields(where, cfg as Record<string, unknown>, false)
    }
  }
}

// 3D terrain prop material colours (map-3d.json propMaterials).
{
  const pm = (map3d as unknown as Record<string, unknown>).propMaterials as Record<string, unknown> | undefined
  if (!pm || typeof pm !== "object") fail("map-3d.json propMaterials: missing")
  else {
    for (const key of ["wax", "brass", "placardInset", "chalk", "cable", "iron", "rope", "leather", "lanternGlass", "rune", "glass", "strideCore", "strideEdge", "strideRim", "grass", "grassDeep", "rootMat", "vine", "flowerLeaf", "blanket", "scratch", "beaconLens", "paper", "stone", "stoneCut", "shrineStone", "quantum", "quantumGlint", "paint", "dew"]) {
      checkColor(`map-3d.json propMaterials.${key}`, pm[key])
    }
    if (!isFiniteNum(pm.chalkGlow) || (pm.chalkGlow as number) < 0) fail("map-3d.json propMaterials.chalkGlow: must be a number >= 0")
    if (!isFiniteNum(pm.lanternGlassGlow) || (pm.lanternGlassGlow as number) < 0 || (pm.lanternGlassGlow as number) > 0.2) {
      fail("map-3d.json propMaterials.lanternGlassGlow: must be a number from 0 to 0.2")
    }
    if (!isFiniteNum(pm.quantumGlow) || (pm.quantumGlow as number) < 0 || (pm.quantumGlow as number) > 0.35) {
      fail("map-3d.json propMaterials.quantumGlow: must be a number from 0 to 0.35")
    }
  }
}

// 3D terrain feature props (map-3d.json props). Keep in sync with src/map3d/scene/props.ts.
const PROP_NONNEG_INT_KEYS = new Set(['candles', 'flowers', 'chalkMarks', 'count', 'glyphs', 'crackles', 'rimStones', 'matLobes', 'blades', 'vines', 'leavesPerVine', 'bandCount'])
const PROP_INT_KEYS = new Set([...PROP_NONNEG_INT_KEYS, 'rings', 'stumps', 'stumpWedges', 'drums', 'chunks', 'chips', 'fallenStones', 'ropeLoops', 'frayCount', 'dripRuns'])
const PROP_SIZE3_KEYS = new Set(['packSize', 'bootSize', 'placardSize'])
const isNonNegScalarKey = (k: string) =>
  k === 'glow' || k.endsWith('Glow') || k === 'lightIntensity' || k.endsWith('Intensity')
const isColorKey = (k: string) => k === 'color' || k.endsWith('Color')
if (!extra.props || typeof extra.props !== 'object' || Array.isArray(extra.props)) {
  fail('map-3d.json: missing props section')
} else {
  for (const [id, cfg] of Object.entries(extra.props)) {
    if (id === '_note') continue
    const where = `map-3d.json props "${id}"`
    if (!terrainIds.has(id)) {
      fail(`${where}: unknown terrain id`)
    }
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      fail(`${where}: must be an object`)
      continue
    }
    for (const [k, v] of Object.entries(cfg as Record<string, unknown>)) {
      if (k === '_note') continue
      const field = `${where}.${k}`
      const whole = PROP_INT_KEYS.has(k)
      if (k === 'flowerColors' || k === 'hillColors') {
        if (!Array.isArray(v) || v.length === 0) {
          fail(`${field}: must be a non-empty array of [r, g, b] colours`)
        } else {
          for (let i = 0; i < v.length; i++) checkColor(`${field}[${i}]`, v[i])
        }
      } else if (k === 'blinkPattern') {
        if (!Array.isArray(v) || v.length === 0 || !v.every((n) => n === 0 || n === 1)) {
          fail(`${field}: must be a non-empty array of 0 and 1`)
        } else if (v[0] !== 1) {
          fail(`${field}: must start with 1 so the beacon is on at t = 0`)
        }
      } else if (isColorKey(k)) {
        checkColor(field, v)
      } else if (PROP_SIZE3_KEYS.has(k)) {
        if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => isFiniteNum(n) && n > 0)) {
          fail(`${field}: expected [x, y, z] with numbers > 0`)
        }
      } else if (Array.isArray(v)) {
        if (v.length !== 2 || !isFiniteNum(v[0]) || !isFiniteNum(v[1]) || v[0] > v[1] || v[0] <= 0 || v[1] <= 0) {
          fail(`${field}: expected [min, max] with 0 < min <= max`)
        } else if (whole && (!Number.isInteger(v[0]) || !Number.isInteger(v[1]))) {
          fail(`${field}: range entries must be whole numbers`)
        }
      } else if (isFiniteNum(v)) {
        if (PROP_NONNEG_INT_KEYS.has(k)) {
          if (!Number.isInteger(v) || v < 0) fail(`${field}: must be a whole number >= 0`)
        } else if (isNonNegScalarKey(k)) {
          if (v < 0) fail(`${field}: must be a number >= 0`)
        } else if (v <= 0) {
          fail(`${field}: must be a number > 0`)
        } else if (whole && !Number.isInteger(v)) {
          fail(`${field}: must be a whole number`)
        }
      } else {
        fail(`${field}: must be a number, range, colour, or size vector`)
      }
    }
  }
  const shrine = extra.props['shrine-to-thils'] as Record<string, unknown> | undefined
  if (shrine && typeof shrine === 'object') {
    for (const reqKey of ['spiralGlow', 'spiralRoughness', 'lightLift', 'flowerSize', 'placardSize', 'placardTilt', 'dripRuns', 'dripRunRadius', 'dripPoolRadius', 'dripPoolHeight', 'flickerAmount', 'flickerSpeed']) {
      if (!(reqKey in shrine)) fail(`map-3d.json props "shrine-to-thils": missing ${reqKey}`)
    }
    if (isFiniteNum(shrine.spiralGlow) && shrine.spiralGlow > 0.12) {
      fail('map-3d.json props "shrine-to-thils".spiralGlow: must be <= 0.12')
    }
    if (isFiniteNum(shrine.spiralRoughness) && (shrine.spiralRoughness < 0 || shrine.spiralRoughness > 1)) {
      fail('map-3d.json props "shrine-to-thils".spiralRoughness: must be from 0 to 1')
    }
    if (isFiniteNum(shrine.placardTilt) && shrine.placardTilt > Math.PI * 0.5) {
      fail('map-3d.json props "shrine-to-thils".placardTilt: must be <= pi/2')
    }
    if (isFiniteNum(shrine.flickerAmount) && shrine.flickerAmount > 1) {
      fail('map-3d.json props "shrine-to-thils".flickerAmount: must be <= 1')
    }
  }
  const remains = extra.props['strider-remains'] as Record<string, unknown> | undefined
  if (remains && typeof remains === 'object') {
    for (const reqKey of ['packFlapThickness', 'bootShaftFlare']) {
      if (!(reqKey in remains)) fail(`map-3d.json props "strider-remains": missing ${reqKey}`)
    }
    if (isFiniteNum(remains.bootShaftFlare) && remains.bootShaftFlare < 1) {
      fail('map-3d.json props "strider-remains".bootShaftFlare: must be >= 1')
    }
  }
  const bcf = extra.props['broken-column-field'] as Record<string, unknown> | undefined
  if (bcf && typeof bcf === 'object') {
    for (const reqKey of [
      'stumps',
      'stumpRadius',
      'stumpHeight',
      'stumpTilt',
      'stumpWedges',
      'wedgeRadiusScale',
      'wedgeHeight',
      'wedgeTiltDeg',
      'drums',
      'drumRadius',
      'drumLength',
      'drumTiltDeg',
      'brokenEndChance',
      'brokenEndRadiusScale',
      'brokenEndLengthScale',
      'chunks',
      'chunkSize',
      'chunkLengthScale',
      'chunkTilt',
      'chipHeightRatio',
      'chipTilt',
      'spread',
      'stoneTone',
    ]) {
      if (!(reqKey in bcf)) fail(`map-3d.json props "broken-column-field": missing ${reqKey}`)
    }
    if (Array.isArray(bcf.stumps) && (bcf.stumps[0] < 1 || bcf.stumps[1] > 2)) {
      fail('map-3d.json props "broken-column-field".stumps: must be from 1 to 2')
    }
    if (Array.isArray(bcf.stumpHeight) && (bcf.stumpHeight[0] < 0.2 || bcf.stumpHeight[1] > 0.35)) {
      fail('map-3d.json props "broken-column-field".stumpHeight: must be from 0.2 to 0.35')
    }
    if (Array.isArray(bcf.stumpWedges) && bcf.stumpWedges[0] < 2) {
      fail('map-3d.json props "broken-column-field".stumpWedges: min must be >= 2')
    }
    if (Array.isArray(bcf.wedgeTiltDeg) && (bcf.wedgeTiltDeg[0] < 15 || bcf.wedgeTiltDeg[1] > 35)) {
      fail('map-3d.json props "broken-column-field".wedgeTiltDeg: must be from 15 to 35')
    }
    if (Array.isArray(bcf.drums) && (bcf.drums[0] < 2 || bcf.drums[1] > 4)) {
      fail('map-3d.json props "broken-column-field".drums: must be from 2 to 4')
    }
    if (Array.isArray(bcf.drumTiltDeg) && isFiniteNum(bcf.drumTiltDeg[1]) && bcf.drumTiltDeg[1] > 8) {
      fail('map-3d.json props "broken-column-field".drumTiltDeg: max must be <= 8')
    }
    if (isFiniteNum(bcf.brokenEndChance) && bcf.brokenEndChance > 1) {
      fail('map-3d.json props "broken-column-field".brokenEndChance: must be <= 1')
    }
    for (const tiltKey of ['stumpTilt', 'chunkTilt', 'chipTilt']) {
      if (isFiniteNum(bcf[tiltKey]) && (bcf[tiltKey] as number) > Math.PI * 0.5) {
        fail(`map-3d.json props "broken-column-field".${tiltKey}: must be <= pi/2`)
      }
    }
    if (isFiniteNum(bcf.spread) && bcf.spread > 0.495) {
      fail('map-3d.json props "broken-column-field".spread: must be <= 0.495')
    }
    if (Array.isArray(bcf.stoneTone) && (bcf.stoneTone[0] < 0.5 || bcf.stoneTone[1] > 1.5)) {
      fail('map-3d.json props "broken-column-field".stoneTone: must be within 0.5 to 1.5')
    }
  }
  const ca = extra.props['collapsed-archway'] as Record<string, unknown> | undefined
  if (ca && typeof ca === 'object') {
    for (const reqKey of ['stoneLengthScale', 'stoneTilt', 'pierDrumShare', 'pierCapHeight', 'pierCapTilt', 'lintelRadius', 'lintelLength']) {
      if (!(reqKey in ca)) fail(`map-3d.json props "collapsed-archway": missing ${reqKey}`)
    }
    if (Array.isArray(ca.pierDrumShare) && isFiniteNum(ca.pierDrumShare[1]) && ca.pierDrumShare[1] >= 1) {
      fail('map-3d.json props "collapsed-archway".pierDrumShare: max must be < 1')
    }
    for (const tiltKey of ['stoneTilt', 'pierCapTilt']) {
      const val = ca[tiltKey]
      const maxTilt = Array.isArray(val) ? val[1] : val
      if (isFiniteNum(maxTilt) && maxTilt > Math.PI * 0.5) {
        fail(`map-3d.json props "collapsed-archway".${tiltKey}: must be <= pi/2`)
      }
    }
  }
  const trp = extra.props['transit-rune-pair'] as Record<string, unknown> | undefined
  if (trp && typeof trp === 'object') {
    for (const reqKey of ['glyphSize', 'lightIntensity', 'lightDistance']) {
      if (!(reqKey in trp)) fail(`map-3d.json props "transit-rune-pair": missing ${reqKey}`)
    }
    if (isFiniteNum(trp.glyphSize) && trp.glyphSize < 0.05) {
      fail('map-3d.json props "transit-rune-pair".glyphSize: must be >= 0.05')
    }
  }
  const rcr = extra.props['rotating-column-ring'] as Record<string, unknown> | undefined
  if (rcr && typeof rcr === 'object') {
    for (const reqKey of ['topCapScale', 'arrowRadius', 'arrowWidth', 'arrowArcDegrees', 'arrowHeadLength', 'arrowHeadWidth', 'arrowGlow']) {
      if (!(reqKey in rcr)) fail(`map-3d.json props "rotating-column-ring": missing ${reqKey}`)
    }
    if (isFiniteNum(rcr.arrowGlow) && rcr.arrowGlow > 0.35) {
      fail('map-3d.json props "rotating-column-ring".arrowGlow: must be <= 0.35')
    }
  }
  const ggs = extra.props['gate-glass-shards'] as Record<string, unknown> | undefined
  if (ggs && typeof ggs === 'object') {
    for (const reqKey of ['envMapIntensity', 'opacity', 'outerHeight', 'outerTilt', 'iridescenceIOR', 'iridescenceThicknessRange']) {
      if (!(reqKey in ggs)) fail(`map-3d.json props "gate-glass-shards": missing ${reqKey}`)
    }
    if (isFiniteNum(ggs.opacity) && (ggs.opacity <= 0 || ggs.opacity > 1)) {
      fail('map-3d.json props "gate-glass-shards".opacity: must be > 0 and <= 1')
    }
    if (isFiniteNum(ggs.iridescenceIOR) && ggs.iridescenceIOR < 1) {
      fail('map-3d.json props "gate-glass-shards".iridescenceIOR: must be >= 1')
    }
    if (Array.isArray(ggs.outerTilt) && isFiniteNum(ggs.outerTilt[1]) && ggs.outerTilt[1] > Math.PI * 0.5) {
      fail('map-3d.json props "gate-glass-shards".outerTilt: max must be <= pi/2')
    }
  }
  const pool = extra.props['pool-of-raw-stride-energy'] as Record<string, unknown> | undefined
  if (pool && typeof pool === 'object') {
    for (const reqKey of ['rimRadius', 'rimStones', 'rimStoneRadius', 'rimStoneHeight']) {
      if (!(reqKey in pool)) fail(`map-3d.json props "pool-of-raw-stride-energy": missing ${reqKey}`)
    }
    if (isFiniteNum(pool.rimStones) && (pool.rimStones < 8 || pool.rimStones > 10)) {
      fail('map-3d.json props "pool-of-raw-stride-energy".rimStones: must be from 8 to 10')
    }
    if (isFiniteNum(pool.rimRadius) && isFiniteNum(pool.rimStoneRadius) && pool.rimRadius + pool.rimStoneRadius > 0.495) {
      fail('map-3d.json props "pool-of-raw-stride-energy": rimRadius + rimStoneRadius must be <= 0.495')
    }
    if (isFiniteNum(pool.radius) && isFiniteNum(pool.rimRadius) && pool.radius >= pool.rimRadius) {
      fail('map-3d.json props "pool-of-raw-stride-energy": radius must be < rimRadius')
    }
  }
  const hc = extra.props['hanging-cables'] as Record<string, unknown> | undefined
  if (hc && typeof hc === 'object') {
    for (const reqKey of ['bracketLength', 'bracketThickness', 'strutHeight', 'strutWidth', 'collarLength', 'collarRadius']) {
      if (!(reqKey in hc)) fail(`map-3d.json props "hanging-cables": missing ${reqKey}`)
    }
    if (isFiniteNum(hc.bracketLength) && hc.bracketLength > 0.99) {
      fail('map-3d.json props "hanging-cables".bracketLength: must be <= 0.99')
    }
  }
  const io = extra.props['inverted-overgrowth'] as Record<string, unknown> | undefined
  if (io && typeof io === 'object') {
    for (const reqKey of ['bladeWidth', 'spread', 'matSpan', 'matThickness', 'matLobes', 'vineRadius', 'leafSize']) {
      if (!(reqKey in io)) fail(`map-3d.json props "inverted-overgrowth": missing ${reqKey}`)
    }
    if (isFiniteNum(io.spread) && io.spread > 0.495) {
      fail('map-3d.json props "inverted-overgrowth".spread: must be <= 0.495')
    }
    if (Array.isArray(io.matSpan) && (io.matSpan[0] < 0.7 || io.matSpan[1] > 0.9)) {
      fail('map-3d.json props "inverted-overgrowth".matSpan: values must be from 0.7 to 0.9')
    }
    if (isFiniteNum(io.top) && isFiniteNum(io.lowest) && io.top <= io.lowest) {
      fail('map-3d.json props "inverted-overgrowth": top must be > lowest')
    }
  }
}

// 3D object standees (map-3d.json standees). Keep in sync with src/map3d/scene/standees.ts.
if (!extra.standees || typeof extra.standees !== 'object' || Array.isArray(extra.standees)) {
  fail('map-3d.json: missing standees section')
} else {
  const s = extra.standees
  if (!Array.isArray(s.skip) || !s.skip.every((id): id is string => typeof id === 'string')) {
    fail('map-3d.json standees.skip: must be an array of strings')
  } else {
    for (const id of s.skip) {
      if (!paletteArts.has(id)) {
        fail(`map-3d.json standees.skip: "${id}" is not a palette art name in arenas.json`)
      }
    }
  }
  for (const reqKey of [
    'floorLift',
    'floorInset',
    'floorEmissive',
    'baseRadius',
    'baseHeight',
    'baseBevel',
    'baseTone',
    'cardHeight',
    'cardTint',
    'cardSink',
    'cardLean',
    'flatLean',
    'topPitchDeg',
  ]) {
    if (!(reqKey in s)) fail(`map-3d.json standees: missing ${reqKey}`)
  }
  const standeeLift = s.lift
  if (!standeeLift || typeof standeeLift !== 'object' || Array.isArray(standeeLift)) {
    fail('map-3d.json standees.lift: must be an object keyed by object art id')
  } else {
    for (const [id, v] of Object.entries(standeeLift as Record<string, unknown>)) {
      if (!paletteArts.has(id)) fail(`map-3d.json standees.lift: "${id}" is not a palette art name in arenas.json`)
      if (!isFiniteNum(v) || v <= 0 || v > 5) fail(`map-3d.json standees.lift "${id}": must be a number above 0 and at most 5 (squares)`)
    }
  }
  for (const reqKey of ['liftBob', 'liftBobSeconds', 'liftShadowRadius', 'liftShadowOpacity', 'fadeSeconds', 'fadeSink']) {
    if (!(reqKey in s)) fail(`map-3d.json standees: missing ${reqKey}`)
  }
  const standeeGlow = s.glow
  if (!standeeGlow || typeof standeeGlow !== 'object' || Array.isArray(standeeGlow)) {
    fail('map-3d.json standees.glow: must be an object keyed by object art id')
  } else {
    const glowKeys = ['color', 'flameHeight', 'flameSize', 'flameOpacity', 'poolRadius', 'poolOpacity']
    for (const [id, raw] of Object.entries(standeeGlow as Record<string, unknown>)) {
      const where = `map-3d.json standees.glow "${id}"`
      if (!paletteArts.has(id)) fail(`${where}: not a palette art name in arenas.json`)
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        fail(`${where}: must be an object`)
        continue
      }
      const g = raw as Record<string, unknown>
      for (const k of Object.keys(g)) if (!glowKeys.includes(k)) fail(`${where}: unknown key "${k}"`)
      for (const k of glowKeys) if (!(k in g)) fail(`${where}: missing ${k}`)
      checkColor(`${where}.color`, g.color)
      for (const k of ['flameOpacity', 'poolOpacity']) {
        const v = g[k]
        if (!isFiniteNum(v) || v < 0 || v > 1) fail(`${where}.${k}: must be a number from 0 to 1`)
      }
      for (const k of ['flameHeight', 'flameSize', 'poolRadius']) {
        const v = g[k]
        if (!isFiniteNum(v) || v < 0 || v > 6) fail(`${where}.${k}: must be a number from 0 to 6`)
      }
    }
  }
  for (const [k, v] of Object.entries(s)) {
    if (k === '_note' || k === 'skip' || k === 'lift' || k === 'glow') continue
    const field = `map-3d.json standees.${k}`
    if (!isFiniteNum(v)) {
      fail(`${field}: must be a finite number`)
    } else if (k === 'floorEmissive') {
      if (v < 0) fail(`${field}: must be >= 0`)
    } else if (k === 'cardSink') {
      if (v < 0 || v > 0.5) fail(`${field}: must be from 0 to 0.5`)
    } else if (k === 'cardTint') {
      if (v <= 0 || v > 2) fail(`${field}: must be > 0 and <= 2`)
    } else if (k === 'baseBevel') {
      if (v < 0.5 || v > 1) fail(`${field}: must be from 0.5 to 1`)
    } else if (k === 'baseTone') {
      if (v <= 0 || v > 3) fail(`${field}: must be > 0 and <= 3`)
    } else if (k === 'cardLean') {
      if (v < 0 || v > 15) fail(`${field}: must be from 0 to 15`)
    } else if (k === 'flatLean') {
      if (v < 45 || v > 90) fail(`${field}: must be from 45 to 90`)
    } else if (k === 'topPitchDeg') {
      if (v < 45 || v > 89) fail(`${field}: must be from 45 to 89`)
    } else if (k === 'liftBob') {
      if (v < 0 || v > 0.5) fail(`${field}: must be from 0 to 0.5`)
    } else if (k === 'liftShadowOpacity') {
      if (v < 0 || v > 1) fail(`${field}: must be from 0 to 1`)
    } else if (k === 'fadeSeconds') {
      if (v < 0 || v > 5) fail(`${field}: must be from 0 to 5`)
    } else if (k === 'fadeSink') {
      if (v < 0 || v > 2) fail(`${field}: must be from 0 to 2`)
    } else if (v <= 0) {
      fail(`${field}: must be > 0`)
    }
  }
}

// 3D creature portrait tokens (map-3d.json tokens). Keep in sync with src/map3d/scene/tokens.ts.
if (!extra.tokens || typeof extra.tokens !== 'object' || Array.isArray(extra.tokens)) {
  fail('map-3d.json: missing tokens section')
} else {
  const t = extra.tokens
  const requiredKeys = [
    'baseRadius',
    'baseHeight',
    'baseTone',
    'cardHeight',
    'cardLift',
    'rimWidth',
    'portraitBrightness',
    'portraitContrast',
    'cardEmissive',
    'haloOpacity',
    'kindRim',
    'outlineOnly',
    'outlineWidth',
    'outlineFillOpacity',
    'outlineGlowPx',
    'maxGateLights',
    'families',
    'mineColor',
    'honorGold',
    'honorGreen',
    'honorBlue',
    'bloodiedColor',
    'downColor',
    'downTilt',
    'ghostTint',
    'ghostOpacity',
    'ghostRingColor',
    'hpHigh',
    'hpLow',
    'hpTrack',
    'hpRingWidth',
    'hpRingGap',
    'hopMs',
    'hopHeight',
    'portraitSwap',
    'wallFusedSetback',
    'wallFusedLeanDeg',
    'wallFusedClearance',
    'wallFusedShadowOpacity',
    'wallFusedShadowRadius',
    'wallFusedBaseMax',
    'wallFusedBaseLift',
    'floorGlow',
    'markerSize',
    'markerMinPx',
  ]
  for (const reqKey of requiredKeys) {
    if (!(reqKey in t)) fail(`map-3d.json tokens: missing ${reqKey}`)
  }
  const allowedKeys = new Set(['_note', ...requiredKeys, 'wallFusedPlinth', 'cardGroundShade'])
  for (const key of Object.keys(t)) {
    if (!allowedKeys.has(key)) fail(`map-3d.json tokens: unknown key "${key}"`)
  }
  for (const colorKey of [
    'mineColor',
    'honorGreen',
    'honorBlue',
    'bloodiedColor',
    'downColor',
    'ghostTint',
    'ghostRingColor',
    'hpHigh',
    'hpLow',
    'hpTrack',
  ]) {
    if (colorKey in t) checkColor(`map-3d.json tokens.${colorKey}`, t[colorKey])
  }
  if ('kindRim' in t) {
    const kr = t.kindRim as Record<string, unknown> | undefined
    if (!kr || typeof kr !== 'object' || Array.isArray(kr)) {
      fail('map-3d.json tokens.kindRim: must be an object')
    } else {
      const TOKEN_KINDS_CHECK = ['player', 'summon', 'enemy', 'boss']
      for (const k of TOKEN_KINDS_CHECK) {
        if (!(k in kr)) fail(`map-3d.json tokens.kindRim: missing "${k}"`)
        else checkColor(`map-3d.json tokens.kindRim.${k}`, kr[k])
      }
      for (const k of Object.keys(kr)) {
        if (!TOKEN_KINDS_CHECK.includes(k)) fail(`map-3d.json tokens.kindRim: unknown kind "${k}"`)
      }
    }
  }
  if ('outlineOnly' in t) {
    const oo = t.outlineOnly as Record<string, unknown> | undefined
    if (!oo || typeof oo !== 'object' || Array.isArray(oo)) {
      fail('map-3d.json tokens.outlineOnly: must be an object keyed by creature id')
    } else {
      for (const [id, entry] of Object.entries(oo)) {
        const where = `map-3d.json tokens.outlineOnly "${id}"`
        if (!creatureIds.has(id)) fail(`${where}: unknown creature "${id}"`)
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          fail(`${where}: must be an object with a path array`)
          continue
        }
        const path = (entry as Record<string, unknown>).path
        if (!Array.isArray(path) || path.length < 3) {
          fail(`${where}.path: must have at least 3 points`)
          continue
        }
        for (let i = 0; i < path.length; i++) {
          const pt = path[i]
          if (
            !Array.isArray(pt) ||
            pt.length !== 2 ||
            !isFiniteNum(pt[0]) ||
            !isFiniteNum(pt[1]) ||
            pt[0] < 0 ||
            pt[0] > 1 ||
            pt[1] < 0 ||
            pt[1] > 1
          ) {
            fail(`${where}.path[${i}]: expected [x, y] with coordinates in 0..1`)
          }
        }
      }
    }
  }
  if ('maxGateLights' in t) {
    if (!Number.isInteger(t.maxGateLights) || (t.maxGateLights as number) < 0) {
      fail('map-3d.json tokens.maxGateLights: must be a whole number >= 0')
    }
  }
  if ('families' in t) {
    const famMap = t.families as Record<string, unknown> | undefined
    if (!famMap || typeof famMap !== 'object' || Array.isArray(famMap)) {
      fail('map-3d.json tokens.families: must be an object')
    } else {
      for (const fid of familyIds) {
        if (!(fid in famMap)) fail(`map-3d.json tokens.families: missing entry for family "${fid}"`)
      }
      const FAMILY_EFFECTS = ['none', 'fade', 'echo', 'gateLight', 'shimmer', 'petals'] as const
      const EFFECT_PARAMS: Record<string, { scalars: { key: string; min: number; max?: number; inclusiveMin?: boolean; integer?: boolean }[]; colors: string[] }> = {
        none: { scalars: [], colors: [] },
        fade: {
          scalars: [
            { key: 'minOpacity', min: 0, max: 1, inclusiveMin: false },
            { key: 'period', min: 0, inclusiveMin: false },
            { key: 'slip', min: 0, max: 1, inclusiveMin: true },
          ],
          colors: [],
        },
        echo: {
          scalars: [
            { key: 'pale', min: 0, max: 1, inclusiveMin: true },
            { key: 'runeStrength', min: 0, inclusiveMin: true },
            { key: 'period', min: 0, inclusiveMin: false },
          ],
          colors: ['runeColor'],
        },
        gateLight: {
          scalars: [
            { key: 'intensity', min: 0, inclusiveMin: true },
            { key: 'distance', min: 0, inclusiveMin: false },
          ],
          colors: ['lightColor'],
        },
        shimmer: {
          scalars: [
            { key: 'amount', min: 0, max: 0.25, inclusiveMin: true },
            { key: 'speed', min: 0, inclusiveMin: true },
          ],
          colors: [],
        },
        petals: {
          scalars: [
            { key: 'count', min: 1, inclusiveMin: true, integer: true },
            { key: 'petalSize', min: 0, inclusiveMin: false },
            { key: 'fallHeight', min: 0, inclusiveMin: false },
            { key: 'speed', min: 0, inclusiveMin: false },
            { key: 'intensity', min: 0, inclusiveMin: true },
            { key: 'distance', min: 0, inclusiveMin: false },
          ],
          colors: ['petalColor', 'warmLightColor'],
        },
      }
      for (const [fid, rawCfg] of Object.entries(famMap)) {
        const where = `map-3d.json tokens.families "${fid}"`
        if (!familyIds.has(fid)) fail(`${where}: unknown enemy family`)
        if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) {
          fail(`${where}: must be an object`)
          continue
        }
        const cfg = rawCfg as Record<string, unknown>
        if (!('color' in cfg)) fail(`${where}: missing color`)
        else checkColor(`${where}.color`, cfg.color)
        if (!('glow' in cfg) || !isFiniteNum(cfg.glow) || cfg.glow < 0) {
          fail(`${where}.glow: must be a finite number >= 0`)
        }
        if (typeof cfg.effect !== 'string' || !(FAMILY_EFFECTS as readonly string[]).includes(cfg.effect)) {
          fail(`${where}.effect: unknown effect "${String(cfg.effect)}"`)
          continue
        }
        const spec = EFFECT_PARAMS[cfg.effect]
        const allowedFamKeys = new Set(['color', 'glow', 'effect', ...spec.scalars.map((s) => s.key), ...spec.colors])
        for (const k of Object.keys(cfg)) {
          if (!allowedFamKeys.has(k)) fail(`${where}: unknown parameter "${k}" for effect "${cfg.effect}"`)
        }
        for (const cKey of spec.colors) {
          if (!(cKey in cfg)) fail(`${where}: missing ${cKey}`)
          else checkColor(`${where}.${cKey}`, cfg[cKey])
        }
        for (const s of spec.scalars) {
          if (!(s.key in cfg)) {
            fail(`${where}: missing ${s.key}`)
            continue
          }
          const v = cfg[s.key]
          if (!isFiniteNum(v)) {
            fail(`${where}.${s.key}: must be a finite number`)
            continue
          }
          if (s.integer && !Number.isInteger(v)) {
            fail(`${where}.${s.key}: must be a whole number`)
          }
          const tooLow = s.inclusiveMin ? v < s.min : v <= s.min
          const tooHigh = s.max !== undefined && v > s.max
          if (tooLow || tooHigh) {
            fail(`${where}.${s.key}: out of range`)
          }
        }
      }
    }
  }
  if ('honorGold' in t) {
    const hg = t.honorGold
    if (!Array.isArray(hg) || hg.length !== 5 || !hg.every((v) => isFiniteNum(v) && v > 0)) {
      fail('map-3d.json tokens.honorGold: must be an array of 5 numbers > 0')
    }
  }
  const checkScalar = (k: string, min: number, max: number, inclusiveMin = false, inclusiveMax = true) => {
    if (!(k in t)) return
    const v = t[k]
    const field = `map-3d.json tokens.${k}`
    if (!isFiniteNum(v)) {
      fail(`${field}: must be a finite number`)
      return
    }
    if ((inclusiveMin ? v < min : v <= min) || (inclusiveMax ? v > max : v >= max)) {
      const lo = inclusiveMin ? '>=' : '>'
      const hi = inclusiveMax ? '<=' : '<'
      fail(`${field}: must be ${lo} ${min} and ${hi} ${max}`)
    }
  }
  checkScalar('baseRadius', 0, 0.5, false, true)
  checkScalar('baseHeight', 0, 1, false, true)
  checkScalar('baseTone', 0, 3, false, true)
  checkScalar('cardHeight', 0, 2, false, true)
  checkScalar('cardLift', 0, 0.5, true, true)
  checkScalar('rimWidth', 0, 0.25, false, true)
  checkScalar('portraitBrightness', 0.5, 3, false, true)
  checkScalar('portraitContrast', 0.5, 3, false, true)
  checkScalar('cardEmissive', 0, 0.5, true, true)
  checkScalar('haloOpacity', 0, 1, true, true)
  checkScalar('outlineWidth', 1, 24, true, true)
  checkScalar('outlineFillOpacity', 0, 1, true, true)
  checkScalar('outlineGlowPx', 0, 48, true, true)
  checkScalar('downTilt', 45, 90, true, true)
  checkScalar('ghostOpacity', 0, 1, false, false)
  checkScalar('hpRingWidth', 0, 0.25, false, true)
  checkScalar('hpRingGap', 0, 0.25, true, true)
  checkScalar('hopMs', 0, 5000, false, true)
  checkScalar('hopHeight', 0, 3, false, true)
  checkScalar('wallFusedSetback', 0, 1.5, true, true)
  checkScalar('wallFusedLeanDeg', 0, 30, true, true)
  checkScalar('wallFusedClearance', 0, 1, true, true)
  checkScalar('wallFusedShadowOpacity', 0, 1, true, true)
  checkScalar('wallFusedShadowRadius', 0.2, 3, false, true)
  // Round 4: the fused drum is never wider than the card (a share of the card's half-width) and is lit basalt, not near-black.
  checkScalar('wallFusedBaseMax', 0.3, 1.1, true, true)
  checkScalar('wallFusedBaseLift', 0.1, 2, true, true)
  if ('floorGlow' in t) {
    const fg = t.floorGlow as Record<string, unknown> | undefined
    const where = 'map-3d.json tokens.floorGlow'
    const glowKinds = ['player', 'summon', 'enemy', 'boss']
    if (!fg || typeof fg !== 'object' || Array.isArray(fg)) {
      fail(`${where}: must be an object { kinds, radius, maxRadius, opacity, lowOff }`)
    } else {
      for (const key of Object.keys(fg)) {
        if (!['kinds', 'radius', 'maxRadius', 'opacity', 'lowOff'].includes(key)) fail(`${where}: unknown key "${key}"`)
      }
      if (!Array.isArray(fg.kinds) || !fg.kinds.every((k) => typeof k === 'string' && glowKinds.includes(k))) {
        fail(`${where}.kinds: must be a list of token kinds (${glowKinds.join(', ')})`)
      }
      if (!isFiniteNum(fg.radius) || fg.radius <= 0 || fg.radius > 6) fail(`${where}.radius: must be a number above 0 and at most 6`)
      if (!isFiniteNum(fg.maxRadius) || fg.maxRadius <= 0 || fg.maxRadius > 4) {
        fail(`${where}.maxRadius: must be a number above 0 and at most 4`)
      }
      if (!isFiniteNum(fg.opacity) || fg.opacity < 0 || fg.opacity > 1) fail(`${where}.opacity: must be a number from 0 to 1`)
      if (typeof fg.lowOff !== 'boolean') fail(`${where}.lowOff: must be true or false`)
    }
  }
  if ('portraitSwap' in t) {
    const ps = t.portraitSwap as Record<string, unknown> | undefined
    if (!ps || typeof ps !== 'object' || Array.isArray(ps)) {
      fail('map-3d.json tokens.portraitSwap: must be an object { seconds, flashPeak }')
    } else {
      for (const key of Object.keys(ps)) {
        if (key !== 'seconds' && key !== 'flashPeak') fail(`map-3d.json tokens.portraitSwap: unknown key "${key}"`)
      }
      if (!isFiniteNum(ps.seconds) || ps.seconds < 0 || ps.seconds > 5) {
        fail('map-3d.json tokens.portraitSwap.seconds: must be a number from 0 to 5')
      }
      if (!isFiniteNum(ps.flashPeak) || ps.flashPeak < 0 || ps.flashPeak > 5) {
        fail('map-3d.json tokens.portraitSwap.flashPeak: must be a number from 0 to 5')
      }
    }
  }
  checkScalar('markerSize', 0, 1, false, true)
  checkScalar('markerMinPx', 4, 64, true, true)
}

// 3D token picking and drag preview (map-3d.json picking). Keep in sync with src/map3d/scene/picking.ts.
if (!extra.picking || typeof extra.picking !== 'object' || Array.isArray(extra.picking)) {
  fail('map-3d.json: missing picking section')
} else {
  const pk = extra.picking
  const requiredKeys = ['liftHeight', 'selectColor', 'targetColor', 'lineColor', 'lineDash', 'outlineWidth']
  for (const reqKey of requiredKeys) {
    if (!(reqKey in pk)) fail(`map-3d.json picking: missing ${reqKey}`)
  }
  const allowedKeys = new Set(['_note', ...requiredKeys])
  for (const key of Object.keys(pk)) {
    if (!allowedKeys.has(key)) fail(`map-3d.json picking: unknown key "${key}"`)
  }
  for (const colorKey of ['selectColor', 'targetColor', 'lineColor']) {
    if (colorKey in pk) checkColor(`map-3d.json picking.${colorKey}`, pk[colorKey])
  }
  if ('liftHeight' in pk && (!isFiniteNum(pk.liftHeight) || pk.liftHeight <= 0 || pk.liftHeight > 2)) {
    fail('map-3d.json picking.liftHeight: must be a number > 0 and <= 2')
  }
  if ('outlineWidth' in pk && (!isFiniteNum(pk.outlineWidth) || pk.outlineWidth <= 0 || pk.outlineWidth > 0.5)) {
    fail('map-3d.json picking.outlineWidth: must be a number > 0 and <= 0.5')
  }
  if ('lineDash' in pk) {
    const ld = pk.lineDash
    if (!Array.isArray(ld) || ld.length !== 2 || !isFiniteNum(ld[0]) || !isFiniteNum(ld[1]) || ld[0] <= 0 || ld[1] <= 0) {
      fail('map-3d.json picking.lineDash: expected [dash, gap] with values > 0')
    }
  }
}

// 3D spell area templates (map-3d.json templates). Keep in sync with src/map3d/scene/templates.ts.
if (!extra.templates || typeof extra.templates !== 'object' || Array.isArray(extra.templates)) {
  fail('map-3d.json: missing templates section')
} else {
  const tpl = extra.templates
  const requiredKeys = [
    'lift',
    'sampleStep',
    'fillCell',
    'fillInset',
    'circleSegments',
    'strokeColor',
    'strokeOpacity',
    'fillColor',
    'fillOpacity',
    'ribbonWidth',
    'handleRadius',
    'handleColor',
  ]
  for (const reqKey of requiredKeys) {
    if (!(reqKey in tpl)) fail(`map-3d.json templates: missing ${reqKey}`)
  }
  const allowedKeys = new Set(['_note', ...requiredKeys])
  for (const key of Object.keys(tpl)) {
    if (!allowedKeys.has(key)) fail(`map-3d.json templates: unknown key "${key}"`)
  }
  for (const colorKey of ['strokeColor', 'fillColor', 'handleColor']) {
    if (colorKey in tpl) checkColor(`map-3d.json templates.${colorKey}`, tpl[colorKey])
  }
  if ('lift' in tpl && (!isFiniteNum(tpl.lift) || tpl.lift <= 0 || tpl.lift > 1)) {
    fail('map-3d.json templates.lift: must be a number > 0 and <= 1')
  }
  if ('sampleStep' in tpl && (!isFiniteNum(tpl.sampleStep) || tpl.sampleStep <= 0 || tpl.sampleStep > 1)) {
    fail('map-3d.json templates.sampleStep: must be a number > 0 and <= 1')
  }
  if ('fillCell' in tpl && (!isFiniteNum(tpl.fillCell) || tpl.fillCell <= 0 || tpl.fillCell > 1)) {
    fail('map-3d.json templates.fillCell: must be a number > 0 and <= 1')
  }
  if ('fillInset' in tpl && (!isFiniteNum(tpl.fillInset) || tpl.fillInset < 0 || tpl.fillInset > 0.2)) {
    fail('map-3d.json templates.fillInset: must be a number from 0 to 0.2')
  }
  if (
    'circleSegments' in tpl &&
    (!Number.isInteger(tpl.circleSegments) || (tpl.circleSegments as number) < 12 || (tpl.circleSegments as number) > 128)
  ) {
    fail('map-3d.json templates.circleSegments: must be a whole number from 12 to 128')
  }
  for (const opKey of ['strokeOpacity', 'fillOpacity']) {
    if (opKey in tpl && (!isFiniteNum(tpl[opKey]) || (tpl[opKey] as number) <= 0 || (tpl[opKey] as number) > 1)) {
      fail(`map-3d.json templates.${opKey}: must be a number > 0 and <= 1`)
    }
  }
  if ('ribbonWidth' in tpl && (!isFiniteNum(tpl.ribbonWidth) || tpl.ribbonWidth <= 0 || tpl.ribbonWidth > 0.5)) {
    fail('map-3d.json templates.ribbonWidth: must be a number > 0 and <= 0.5')
  }
  if ('handleRadius' in tpl && (!isFiniteNum(tpl.handleRadius) || tpl.handleRadius <= 0 || tpl.handleRadius > 1)) {
    fail('map-3d.json templates.handleRadius: must be a number > 0 and <= 1')
  }
}

// 3D room trick icon tiles (map-3d.json trickTiles). Keep in sync with src/map3d/scene/trickTiles.ts.
if (!extra.trickTiles || typeof extra.trickTiles !== 'object' || Array.isArray(extra.trickTiles)) {
  fail('map-3d.json: missing trickTiles section')
} else {
  const tt = extra.trickTiles
  const requiredKeys = [
    'size',
    'lift',
    'rimColor',
    'rimOpacity',
    'rimWidth',
    'ghostOpacity',
    'sprungTint',
    'sprungRimColor',
    'sprungRimOpacity',
  ]
  for (const reqKey of requiredKeys) {
    if (!(reqKey in tt)) fail(`map-3d.json trickTiles: missing ${reqKey}`)
  }
  const allowedKeys = new Set(['_note', ...requiredKeys])
  for (const key of Object.keys(tt)) {
    if (!allowedKeys.has(key)) fail(`map-3d.json trickTiles: unknown key "${key}"`)
  }
  for (const colorKey of ['rimColor', 'sprungTint', 'sprungRimColor']) {
    if (colorKey in tt) checkColor(`map-3d.json trickTiles.${colorKey}`, tt[colorKey])
  }
  if ('size' in tt && (!isFiniteNum(tt.size) || tt.size <= 0 || tt.size > 1)) {
    fail('map-3d.json trickTiles.size: must be a number > 0 and <= 1')
  }
  if ('lift' in tt && (!isFiniteNum(tt.lift) || tt.lift <= 0 || tt.lift > 1)) {
    fail('map-3d.json trickTiles.lift: must be a number > 0 and <= 1')
  }
  if ('rimWidth' in tt && (!isFiniteNum(tt.rimWidth) || tt.rimWidth <= 0 || tt.rimWidth > 0.5)) {
    fail('map-3d.json trickTiles.rimWidth: must be a number > 0 and <= 0.5')
  }
  for (const opKey of ['rimOpacity', 'ghostOpacity', 'sprungRimOpacity']) {
    if (opKey in tt && (!isFiniteNum(tt[opKey]) || (tt[opKey] as number) <= 0 || (tt[opKey] as number) > 1)) {
      fail(`map-3d.json trickTiles.${opKey}: must be a number > 0 and <= 1`)
    }
  }
}

// 3D room trick spring motions and lasting results (map-3d.json trickSprings). Keep in sync with src/map3d/scene/trickSprings.ts.
if (!extra.trickSprings || typeof extra.trickSprings !== 'object' || Array.isArray(extra.trickSprings)) {
  fail('map-3d.json: missing trickSprings section')
} else {
  const ts = extra.trickSprings
  const trickIds = new Set(mapTricks.map((t) => t.id))
  const requiredByTrick: Record<string, readonly string[]> = {
    'snap-pillar': ['shudder', 'rise', 'diameter', 'height', 'tilt', 'shake'],
    'shatter-step': ['count', 'height', 'spread', 'stagger', 'pop', 'glassShare', 'shake'],
    'crushing-columns': ['rowLength', 'perRow', 'diameter', 'height', 'rest', 'meet', 'rise', 'slam', 'hold', 'reset', 'shake'],
    'static-vent': ['open', 'crackle', 'length', 'width', 'glow', 'arcs', 'arcHeight', 'arcSegments', 'flicker', 'color', 'shake'],
    'ricochet-monolith': ['width', 'height', 'tilt', 'flare', 'bounces', 'reach', 'speed', 'trail', 'color', 'spark'],
    'magnetic-floor': ['size', 'height', 'ringWidth', 'pulses', 'pulseEvery', 'pulseRadius', 'pulseLife', 'sparks', 'sparkRadius', 'sparkTime', 'spiral', 'color'],
    'gate-shear': ['energyDepth', 'energyGlow', 'arcs', 'crackle', 'color', 'shake'],
    'stride-vent': ['ventSize', 'lipStones', 'lipHeight', 'glow', 'burstHeight', 'burst', 'flash', 'flashIntensity', 'color', 'shake'],
    'gravity-inversion-tile': ['runeSize', 'glow', 'flare', 'motes', 'rise', 'riseTime', 'pebbles', 'color'],
    'unseen-aperture': ['riftWidth', 'riftHeight', 'riftGlow', 'open', 'bite', 'hold', 'close', 'teeth', 'toothLength', 'color', 'shake'],
    'looping-corridor': ['bandWidth', 'bandHeight', 'glow', 'ripple', 'rings', 'ringEvery', 'ringRadius', 'color', 'shake'],
    'memory-drain': ['pedestal', 'height', 'tearGlow', 'weep', 'drops', 'dropFall', 'pulse', 'color'],
  }
  const intKeys = new Set(['count', 'perRow', 'arcs', 'arcSegments', 'bounces', 'pulses', 'sparks', 'lipStones', 'motes', 'pebbles', 'teeth', 'rings', 'drops'])
  for (const [id, rawCfg] of Object.entries(ts)) {
    if (id === '_note') continue
    const where = `map-3d.json trickSprings "${id}"`
    if (!trickIds.has(id)) {
      fail(`${where}: unknown trick id (must be in room-tricks.json)`)
    }
    if (!rawCfg || typeof rawCfg !== 'object' || Array.isArray(rawCfg)) {
      fail(`${where}: must be an object`)
      continue
    }
    const cfg = rawCfg as Record<string, unknown>
    for (const reqKey of requiredByTrick[id] ?? []) {
      if (!(reqKey in cfg)) fail(`${where}: missing ${reqKey}`)
    }
    for (const [k, v] of Object.entries(cfg)) {
      if (k === '_note') continue
      const field = `${where}.${k}`
      if ((id === 'shatter-step' && k === 'height') || (id === 'stride-vent' && k === 'lipHeight')) {
        checkRange(field, v)
        const r = v as number[]
        if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && r[0] < 0) {
          fail(`${field}: values must be >= 0`)
        }
        continue
      }
      if (k === 'color') {
        checkColor(field, v)
        continue
      }
      if (!isFiniteNum(v) || v < 0) {
        fail(`${field}: must be a finite number >= 0`)
        continue
      }
      if (k === 'glassShare' && (v < 0 || v > 1)) {
        fail(`${field}: must be from 0 to 1`)
      }
      if (intKeys.has(k) && !Number.isInteger(v)) {
        fail(`${field}: must be a whole number`)
      }
      if (k === 'arcSegments' && v < 2) {
        fail(`${field}: must be >= 2`)
      }
    }
  }
}

// 3D revealed false wall overlay (map-3d.json falseWall). Keep in sync with src/map3d/scene/falseWall.ts.
if (!extra.falseWall || typeof extra.falseWall !== 'object' || Array.isArray(extra.falseWall)) {
  fail('map-3d.json: missing falseWall section')
} else {
  const fw = extra.falseWall
  const scalarKeys = [
    'openingWidth',
    'openingHeight',
    'openingDepth',
    'innerWidthScale',
    'innerHeightScale',
    'innerInset',
    'jambRadius',
    'jambMaxTilt',
    'jambOffset',
    'lintelHeight',
    'lintelMainShare',
    'passageFloorWidthScale',
    'passageFloorDepth',
    'passageFloorHeight',
    'passageFloorOutset',
    'lightIntensity',
    'lightDistance',
    'lightHeightRatio',
    'lightOffset',
  ]
  const rangeKeys = ['jambSegments', 'fallenStones', 'stoneSize', 'stoneLengthScale']
  for (const reqKey of [...scalarKeys, 'openingColor', 'innerColor', 'passageFloorColor', 'lightColor', ...rangeKeys]) {
    if (!(reqKey in fw)) fail(`map-3d.json falseWall: missing ${reqKey}`)
  }
  for (const key of scalarKeys) {
    if (key in fw && (!isFiniteNum(fw[key]) || (fw[key] as number) <= 0)) {
      fail(`map-3d.json falseWall.${key}: must be a number > 0`)
    }
  }
  for (const scaleKey of ['innerWidthScale', 'innerHeightScale', 'lintelMainShare', 'passageFloorWidthScale', 'lightHeightRatio']) {
    if (isFiniteNum(fw[scaleKey]) && (fw[scaleKey] as number) > 1) {
      fail(`map-3d.json falseWall.${scaleKey}: must be <= 1`)
    }
  }
  if (isFiniteNum(fw.jambMaxTilt) && fw.jambMaxTilt >= 0.03) {
    fail('map-3d.json falseWall.jambMaxTilt: must be < 0.03')
  }
  for (const colorKey of ['openingColor', 'innerColor', 'passageFloorColor', 'lightColor']) {
    if (colorKey in fw) {
      checkColor(`map-3d.json falseWall.${colorKey}`, fw[colorKey])
    }
  }
  for (const key of rangeKeys) {
    if (!(key in fw)) continue
    const r = fw[key]
    if (!Array.isArray(r) || r.length !== 2 || !isFiniteNum(r[0]) || !isFiniteNum(r[1]) || r[0] <= 0 || r[0] > r[1]) {
      fail(`map-3d.json falseWall.${key}: expected [min, max] with 0 < min <= max`)
    } else if (key === 'fallenStones' || key === 'jambSegments') {
      if (!Number.isInteger(r[0]) || !Number.isInteger(r[1])) {
        fail(`map-3d.json falseWall.${key}: range entries must be whole numbers`)
      } else if (key === 'jambSegments' && r[0] < 2) {
        fail('map-3d.json falseWall.jambSegments: min must be >= 2')
      }
    }
  }
}

// 3D rolled flavor detail table (map-3d.json flavor). Keep in sync with src/map3d/scene/flavorLook.ts.
const roomFlavor = loadObject<{
  floors: { floor: number; details: string[] }[]
}>('room-flavor.json')
if (!extra.flavor || typeof extra.flavor !== 'object' || Array.isArray(extra.flavor)) {
  fail('map-3d.json: missing flavor section')
} else {
  const floors = extra.flavor.floors
  if (!floors || typeof floors !== 'object' || Array.isArray(floors)) {
    fail('map-3d.json flavor: missing floors object')
  } else {
    const floorMap = floors as Record<string, unknown>
    for (const key of Object.keys(floorMap)) {
      if (!['1', '2', '3', '4'].includes(key)) {
        fail(`map-3d.json flavor.floors "${key}": floor key must be 1 to 4`)
      }
    }
    for (const f of [1, 2, 3, 4]) {
      const list = floorMap[String(f)]
      const expectedCount = roomFlavor.floors.find((rf) => rf.floor === f)?.details.length
      if (!Array.isArray(list)) {
        fail(`map-3d.json flavor.floors "${f}": must be an array`)
        continue
      }
      if (expectedCount === undefined) {
        fail(`room-flavor.json: missing floor ${f}`)
        continue
      }
      if (list.length !== expectedCount) {
        fail(`map-3d.json flavor.floors "${f}": expected ${expectedCount} entries to match room-flavor.json, found ${list.length}`)
      }
      for (let i = 0; i < list.length; i++) {
        const entry = list[i]
        const where = `map-3d.json flavor.floors "${f}"[${i}]`
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          fail(`${where}: must be an object`)
          continue
        }
        const e = entry as Record<string, unknown>
        if (typeof e.detail !== 'string' || !e.detail.trim()) {
          fail(`${where}.detail: must be a non-empty string`)
        }
        if (e.draw !== null && (typeof e.draw !== 'string' || !e.draw.trim())) {
          fail(`${where}.draw: must be a non-empty string or null`)
        }
        if ('lighting' in e && e.lighting !== undefined) {
          if (typeof e.lighting !== 'string' || !lightingIds.has(e.lighting)) {
            fail(`${where}.lighting: unknown lighting id "${String(e.lighting)}"`)
          }
        }
      }
    }
  }
}

// 3D floor 1 to 4 flavor prop parameters (map-3d.json flavorProps). Keep in sync with src/map3d/scene/flavorProps.ts.
const FLAVOR_PROP_KINDS = [
  'wax-flowers',
  'chalk-arrows',
  'swallowed-placard',
  'survey-beacon',
  'lodge-tag',
  'flickering-strider',
  'abandoned-gear',
  'scratched-tallies',
  'breathing-runes',
  'hanging-glass',
  'quantum-veins',
  'riveted-struts',
  'static-sparks',
  'folding-flowers',
  'ceiling-grass',
  'peeling-meadow',
]
const FLAVOR_PROP_INT_KEYS = new Set([
  'squares',
  'waxDrips',
  'flowers',
  'shaftSegments',
  'strokes',
  'groups',
  'marksPerGroup',
  'glyphs',
  'veins',
  'count',
  'faces',
  'strips',
  'nubs',
  'rivetRows',
  'missingRivets',
  'patches',
  'spots',
  'sparks',
  'matLobes',
  'blades',
  'dewDrops',
  'peels',
])
const FLAVOR_PROP_SIZE3_KEYS = new Set(['placardSize', 'insetScale', 'tagSize', 'bootSize', 'strutSize', 'panelSize', 'peelSize'])
const FLAVOR_PROP_NONNEG_KEYS = new Set(['sinkY', 'wallOffset', 'glow', 'lensGlow', 'lightIntensity', 'schematicGlow'])
if (!extra.flavorProps || typeof extra.flavorProps !== 'object' || Array.isArray(extra.flavorProps)) {
  fail('map-3d.json: missing flavorProps section')
} else {
  const fp = extra.flavorProps
  for (const kind of FLAVOR_PROP_KINDS) {
    if (!(kind in fp)) fail(`map-3d.json flavorProps: missing "${kind}"`)
  }
  for (const [kind, cfg] of Object.entries(fp)) {
    if (kind === '_note') continue
    const where = `map-3d.json flavorProps "${kind}"`
    if (!FLAVOR_PROP_KINDS.includes(kind)) {
      fail(`${where}: unknown flavor prop kind`)
      continue
    }
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) {
      fail(`${where}: must be an object`)
      continue
    }
    for (const [k, v] of Object.entries(cfg as Record<string, unknown>)) {
      if (k === '_note') continue
      const field = `${where}.${k}`
      const whole = FLAVOR_PROP_INT_KEYS.has(k)
      if (k === 'flowerColors' || k === 'hillColors') {
        if (!Array.isArray(v) || v.length === 0) {
          fail(`${field}: must be a non-empty array of [r, g, b] colours`)
        } else {
          for (let i = 0; i < v.length; i++) checkColor(`${field}[${i}]`, v[i])
        }
      } else if (k === 'blinkPattern') {
        if (!Array.isArray(v) || v.length === 0 || !v.every((n) => n === 0 || n === 1)) {
          fail(`${field}: must be a non-empty array of 0 and 1`)
        } else if (v[0] !== 1) {
          fail(`${field}: must start with 1 so the beacon is on at t = 0`)
        }
      } else if (isColorKey(k)) {
        checkColor(field, v)
      } else if (FLAVOR_PROP_SIZE3_KEYS.has(k)) {
        if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => isFiniteNum(n) && n > 0)) {
          fail(`${field}: expected [x, y, z] with numbers > 0`)
        }
      } else if (Array.isArray(v)) {
        if (v.length !== 2 || !isFiniteNum(v[0]) || !isFiniteNum(v[1]) || v[0] > v[1] || v[0] <= 0 || v[1] <= 0) {
          fail(`${field}: expected [min, max] with 0 < min <= max`)
        } else if (whole && (!Number.isInteger(v[0]) || !Number.isInteger(v[1]))) {
          fail(`${field}: range entries must be whole numbers`)
        }
      } else if (isFiniteNum(v)) {
        if (FLAVOR_PROP_NONNEG_KEYS.has(k)) {
          if (v < 0) fail(`${field}: must be a number >= 0`)
        } else if (v <= 0) {
          fail(`${field}: must be a number > 0`)
        } else if (whole && !Number.isInteger(v)) {
          fail(`${field}: must be a whole number`)
        }
      } else {
        fail(`${field}: must be a number, range, colour, or size vector`)
      }
    }
  }
  const wf = fp['wax-flowers'] as Record<string, unknown> | undefined
  if (wf && typeof wf === 'object') {
    if (Array.isArray(wf.dripHeight) && isFiniteNum(wf.dripHeight[1]) && wf.dripHeight[1] >= 0.03) {
      fail('map-3d.json flavorProps "wax-flowers".dripHeight: max must be < 0.03')
    }
    for (const hKey of ['petalHeight', 'leafHeight']) {
      if (isFiniteNum(wf[hKey]) && (wf[hKey] as number) >= 0.03) {
        fail(`map-3d.json flavorProps "wax-flowers".${hKey}: must be < 0.03`)
      }
    }
  }
  const caFp = fp['chalk-arrows'] as Record<string, unknown> | undefined
  if (caFp && typeof caFp === 'object') {
    if (isFiniteNum(caFp.minAngleDeg) && caFp.minAngleDeg < 45) {
      fail('map-3d.json flavorProps "chalk-arrows".minAngleDeg: must be >= 45')
    }
    if (Array.isArray(caFp.shaftSegments) && isFiniteNum(caFp.shaftSegments[0]) && caFp.shaftSegments[0] < 2) {
      fail('map-3d.json flavorProps "chalk-arrows".shaftSegments: min must be >= 2')
    }
  }
  const sbFp = fp['survey-beacon'] as Record<string, unknown> | undefined
  if (sbFp && typeof sbFp === 'object') {
    if (Array.isArray(sbFp.tiltDeg) && isFiniteNum(sbFp.tiltDeg[0]) && isFiniteNum(sbFp.tiltDeg[1]) && (sbFp.tiltDeg[0] < 10 || sbFp.tiltDeg[1] > 20)) {
      fail('map-3d.json flavorProps "survey-beacon".tiltDeg: must stay within [10, 20]')
    }
    if (isFiniteNum(sbFp.blinkOffFactor) && (sbFp.blinkOffFactor <= 0 || sbFp.blinkOffFactor >= 1)) {
      fail('map-3d.json flavorProps "survey-beacon".blinkOffFactor: must be > 0 and < 1')
    }
  }
  const fsFp = fp['flickering-strider'] as Record<string, unknown> | undefined
  if (fsFp && typeof fsFp === 'object') {
    if (isFiniteNum(fsFp.opacity) && (fsFp.opacity <= 0 || fsFp.opacity > 0.25)) {
      fail('map-3d.json flavorProps "flickering-strider".opacity: must be > 0 and <= 0.25')
    }
    if (isFiniteNum(fsFp.invisibleShare) && (fsFp.invisibleShare <= 0 || fsFp.invisibleShare >= 1)) {
      fail('map-3d.json flavorProps "flickering-strider".invisibleShare: must be > 0 and < 1')
    }
    if (isFiniteNum(fsFp.fadeShare) && (fsFp.fadeShare <= 0 || fsFp.fadeShare >= 0.5)) {
      fail('map-3d.json flavorProps "flickering-strider".fadeShare: must be > 0 and < 0.5')
    }
    if (isFiniteNum(fsFp.invisibleShare) && isFiniteNum(fsFp.fadeShare) && fsFp.invisibleShare + 2 * fsFp.fadeShare > 1) {
      fail('map-3d.json flavorProps "flickering-strider": invisibleShare + 2 * fadeShare must be <= 1')
    }
    if (isFiniteNum(fsFp.flickerAmp) && (fsFp.flickerAmp <= 0 || fsFp.flickerAmp >= 1)) {
      fail('map-3d.json flavorProps "flickering-strider".flickerAmp: must be > 0 and < 1')
    }
  }
  const agFp = fp['abandoned-gear'] as Record<string, unknown> | undefined
  if (agFp && typeof agFp === 'object' && Array.isArray(agFp.squares)) {
    if (isFiniteNum(agFp.squares[0]) && agFp.squares[0] < 2) {
      fail('map-3d.json flavorProps "abandoned-gear".squares: min must be >= 2')
    }
  }
  const stFp = fp['scratched-tallies'] as Record<string, unknown> | undefined
  if (stFp && typeof stFp === 'object') {
    if (Array.isArray(stFp.groups) && isFiniteNum(stFp.groups[0]) && stFp.groups[0] < 3) {
      fail('map-3d.json flavorProps "scratched-tallies".groups: min must be >= 3')
    }
    if (Array.isArray(stFp.heightAboveFloor) && isFiniteNum(stFp.heightAboveFloor[0]) && isFiniteNum(stFp.heightAboveFloor[1])) {
      if (stFp.heightAboveFloor[0] < 0.6 || stFp.heightAboveFloor[1] > 1.2) {
        fail('map-3d.json flavorProps "scratched-tallies".heightAboveFloor: must stay within [0.6, 1.2]')
      }
    }
  }
  const brFp = fp['breathing-runes'] as Record<string, unknown> | undefined
  if (brFp && typeof brFp === 'object') {
    if ('linkedGlyphs' in brFp) {
      fail('map-3d.json flavorProps "breathing-runes": linkedGlyphs must be removed')
    }
    if (Array.isArray(brFp.glyphs) && isFiniteNum(brFp.glyphs[0]) && isFiniteNum(brFp.glyphs[1]) && (brFp.glyphs[0] < 3 || brFp.glyphs[1] > 5)) {
      fail('map-3d.json flavorProps "breathing-runes".glyphs: must stay within [3, 5]')
    }
    if (Array.isArray(brFp.veins) && isFiniteNum(brFp.veins[0]) && isFiniteNum(brFp.veins[1]) && (brFp.veins[0] < 1 || brFp.veins[1] > 3)) {
      fail('map-3d.json flavorProps "breathing-runes".veins: must stay within [1, 3]')
    }
    if (Array.isArray(brFp.veinLength) && isFiniteNum(brFp.veinLength[1]) && brFp.veinLength[1] > 0.35) {
      fail('map-3d.json flavorProps "breathing-runes".veinLength: max must be <= 0.35')
    }
    if (isFiniteNum(brFp.breathMin) && (brFp.breathMin <= 0 || brFp.breathMin >= 1)) {
      fail('map-3d.json flavorProps "breathing-runes".breathMin: must be > 0 and < 1')
    }
  }
  const hgFp = fp['hanging-glass'] as Record<string, unknown> | undefined
  if (hgFp && typeof hgFp === 'object' && Array.isArray(hgFp.heightAboveFloor)) {
    if (isFiniteNum(hgFp.heightAboveFloor[0]) && isFiniteNum(hgFp.heightAboveFloor[1]) && (hgFp.heightAboveFloor[0] < 0.9 || hgFp.heightAboveFloor[1] > 1.6)) {
      fail('map-3d.json flavorProps "hanging-glass".heightAboveFloor: must stay within [0.9, 1.6]')
    }
  }
  const ffFp = fp['folding-flowers'] as Record<string, unknown> | undefined
  if (ffFp && typeof ffFp === 'object') {
    if (Array.isArray(ffFp.squares) && isFiniteNum(ffFp.squares[0]) && isFiniteNum(ffFp.squares[1]) && (ffFp.squares[0] < 4 || ffFp.squares[1] > 6)) {
      fail('map-3d.json flavorProps "folding-flowers".squares: must stay within [4, 6]')
    }
    if (isFiniteNum(ffFp.foldAmplitude) && ffFp.foldAmplitude > Math.PI * 0.5) {
      fail('map-3d.json flavorProps "folding-flowers".foldAmplitude: must be <= pi/2')
    }
  }
  const ssFp = fp['static-sparks'] as Record<string, unknown> | undefined
  if (ssFp && typeof ssFp === 'object' && isFiniteNum(ssFp.sparkChance) && (ssFp.sparkChance <= 0 || ssFp.sparkChance >= 1)) {
    fail('map-3d.json flavorProps "static-sparks".sparkChance: must be > 0 and < 1')
  }
  const cgFp = fp['ceiling-grass'] as Record<string, unknown> | undefined
  if (cgFp && typeof cgFp === 'object') {
    if (isFiniteNum(cgFp.lowest) && cgFp.lowest < 2.0) {
      fail('map-3d.json flavorProps "ceiling-grass".lowest: must be >= 2.0')
    }
    if (isFiniteNum(cgFp.top) && isFiniteNum(cgFp.lowest) && cgFp.top <= cgFp.lowest) {
      fail('map-3d.json flavorProps "ceiling-grass": top must be > lowest')
    }
    if (isFiniteNum(cgFp.dewFadeShare) && (cgFp.dewFadeShare <= 0 || cgFp.dewFadeShare >= 0.5)) {
      fail('map-3d.json flavorProps "ceiling-grass".dewFadeShare: must be > 0 and < 0.5')
    }
  }
  const pmFp = fp['peeling-meadow'] as Record<string, unknown> | undefined
  if (pmFp && typeof pmFp === 'object' && isFiniteNum(pmFp.curl) && pmFp.curl > Math.PI * 0.5) {
    fail('map-3d.json flavorProps "peeling-meadow".curl: must be <= pi/2')
  }
}

// 3D rune bands on wall pilasters (map-3d.json runeBands). Keep in sync with src/map3d/scene/runeBands.ts.
{
  const rb = (map3d as unknown as { runeBands?: Record<string, unknown> }).runeBands
  if (!rb || typeof rb !== 'object') {
    fail('map-3d.json: missing runeBands section')
  } else {
    const size = rb.size
    if (!Array.isArray(size) || size.length !== 2 || !size.every((v) => isFiniteNum(v) && v > 0)) {
      fail('map-3d.json runeBands.size: must be [width, height] of 2 numbers > 0')
    }
    for (const key of ['centreHeight', 'proud', 'stroke', 'glow', 'lightIntensity', 'lightDistance']) {
      if (!isFiniteNum(rb[key]) || (rb[key] as number) < 0) fail(`map-3d.json runeBands.${key}: must be a number >= 0`)
    }
    for (const key of ['salt', 'lights']) {
      if (!Number.isInteger(rb[key]) || (rb[key] as number) < 0) fail(`map-3d.json runeBands.${key}: must be a whole number >= 0`)
    }
    for (const key of ['color', 'lightColor']) checkColor(`map-3d.json runeBands.${key}`, rb[key])
  }
}

// 3D column animation parameters (map-3d.json motion). Keep in sync with src/map3d/scene/motion.ts.
{
  const motion = (map3d as unknown as { motion?: Record<string, unknown> }).motion
  if (!motion || typeof motion !== 'object' || Array.isArray(motion)) {
    fail('map-3d.json: missing motion section')
  } else {
    const checkSection = (
      section: string,
      required: readonly string[],
      checkField: (key: string, val: number) => void,
    ) => {
      const obj = motion[section]
      const where = `map-3d.json motion.${section}`
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        fail(`${where}: missing object`)
        return
      }
      const rec = obj as Record<string, unknown>
      for (const reqKey of required) {
        if (!(reqKey in rec)) fail(`${where}: missing ${reqKey}`)
      }
      for (const [k, v] of Object.entries(rec)) {
        if (k === '_note') continue
        if (!required.includes(k)) {
          fail(`${where}: unknown key "${k}"`)
          continue
        }
        if (!isFiniteNum(v)) {
          fail(`${where}.${k}: must be a finite number`)
          continue
        }
        checkField(k, v)
      }
    }

    checkSection(
      'wave',
      ['speed', 'jitter', 'duration', 'durationJitter', 'overshoot', 'ripple', 'flare'],
      (k, v) => {
        if (k === 'speed' || k === 'duration') {
          if (v <= 0) fail(`map-3d.json motion.wave.${k}: must be > 0`)
        } else if (v < 0) {
          fail(`map-3d.json motion.wave.${k}: must be >= 0`)
        }
      },
    )

    checkSection('drop', ['shudder', 'spread', 'jitter', 'gravity', 'floor'], (k, v) => {
      if (k === 'shudder' || k === 'gravity') {
        if (v <= 0) fail(`map-3d.json motion.drop.${k}: must be > 0`)
      } else if (k === 'floor') {
        if (v >= 0) fail('map-3d.json motion.drop.floor: must be < 0')
      } else if (v < 0) {
        fail(`map-3d.json motion.drop.${k}: must be >= 0`)
      }
    })

    checkSection('shake', ['seconds'], (_k, v) => {
      if (v <= 0) fail('map-3d.json motion.shake.seconds: must be > 0')
    })

    checkSection('cameraShake', ['amplitude', 'seconds'], (k, v) => {
      if (k === 'seconds') {
        if (v <= 0) fail('map-3d.json motion.cameraShake.seconds: must be > 0')
      } else if (v < 0) {
        fail('map-3d.json motion.cameraShake.amplitude: must be >= 0')
      }
    })

    const dustObj = motion.dust
    const dustWhere = 'map-3d.json motion.dust'
    if (!dustObj || typeof dustObj !== 'object' || Array.isArray(dustObj)) {
      fail(`${dustWhere}: missing object`)
    } else {
      const dustRec = dustObj as Record<string, unknown>
      const dustRequired = [
        'perColumn',
        'maxBursts',
        'maxParticles',
        'life',
        'rise',
        'spread',
        'size',
        'color',
        'opacity',
      ]
      for (const reqKey of dustRequired) {
        if (!(reqKey in dustRec)) fail(`${dustWhere}: missing ${reqKey}`)
      }
      for (const [k, v] of Object.entries(dustRec)) {
        if (k === '_note') continue
        if (!dustRequired.includes(k)) {
          fail(`${dustWhere}: unknown key "${k}"`)
          continue
        }
        if (k === 'color') {
          checkColor(`${dustWhere}.color`, v)
          continue
        }
        if (!isFiniteNum(v)) {
          fail(`${dustWhere}.${k}: must be a finite number`)
          continue
        }
        if (k === 'perColumn' || k === 'maxBursts' || k === 'maxParticles') {
          if (!Number.isInteger(v) || v <= 0) fail(`${dustWhere}.${k}: must be a positive integer`)
        } else if (k === 'life' || k === 'size') {
          if (v <= 0) fail(`${dustWhere}.${k}: must be > 0`)
        } else if (k === 'opacity') {
          if (v < 0 || v > 1) fail(`${dustWhere}.opacity: must be from 0 to 1`)
        } else if (v < 0) {
          fail(`${dustWhere}.${k}: must be >= 0`)
        }
      }
    }
  }
}

// 3D map area height overrides (map-3d.json areaHeights). Keep in sync with src/map3d/plan/areaHeights.ts.
{
  const areaHeights = (map3d as unknown as { areaHeights?: Record<string, unknown> }).areaHeights
  if (!areaHeights || typeof areaHeights !== 'object' || Array.isArray(areaHeights)) {
    fail('map-3d.json: missing areaHeights section')
  } else {
    for (const [kind, rawEntry] of Object.entries(areaHeights)) {
      if (kind === '_note') continue
      const where = `map-3d.json areaHeights "${kind}"`
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        fail(`${where}: must be an object`)
        continue
      }
      const entry = rawEntry as Record<string, unknown>
      for (const k of Object.keys(entry)) {
        if (k !== 'raise' && k !== 'hole' && k !== 'drop') {
          fail(`${where}: unknown key "${k}"`)
        }
      }
      const hasRaise = 'raise' in entry
      const hasHole = 'hole' in entry
      if (hasRaise && hasHole) {
        fail(`${where}: cannot set both raise and hole`)
      } else if (!hasRaise && !hasHole) {
        fail(`${where}: must set raise or hole`)
      }
      if (hasRaise && !isFiniteNum(entry.raise)) {
        fail(`${where}.raise: must be a finite number`)
      }
      if (hasHole && entry.hole !== true) {
        fail(`${where}.hole: must be true`)
      }
      if ('drop' in entry && (entry.drop !== true || !hasRaise || !isFiniteNum(entry.raise) || entry.raise >= 0)) {
        fail(`${where}.drop: must be true, with a raise below 0`)
      }
    }
  }
}

// 3D map area overlays (map-3d.json zones). Keep in sync with src/map3d/scene/zones.ts.
{
  const zones = (map3d as unknown as { zones?: Record<string, unknown> }).zones
  const ZONE_NUM_KEYS = ['lift', 'outlineWidth', 'softEdge', 'fadeSeconds', 'renderOrder'] as const
  const ZONE_ALLOWED_KEYS = ['_note', ...ZONE_NUM_KEYS, 'default', 'kinds']
  const ZONE_STYLE_KEYS = ['outline', 'outlineOpacity', 'outlineWidth', 'fill', 'fillOpacity', 'art', 'soft', 'outside', 'shape', 'sunk', 'baseShadow', 'edgeGlow']
  const ZONE_FLAG_KEYS = ['art', 'soft', 'outside', 'sunk'] as const

  const checkZoneStyle = (where: string, raw: unknown, kindName?: string) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      fail(`${where}: must be an object`)
      return
    }
    const style = raw as Record<string, unknown>
    for (const k of Object.keys(style)) {
      if (!ZONE_STYLE_KEYS.includes(k)) {
        fail(`${where}: unknown key "${k}"`)
      }
    }
    if ('outline' in style) checkColor(`${where}.outline`, style.outline)
    if ('fill' in style) checkColor(`${where}.fill`, style.fill)
    for (const opKey of ['outlineOpacity', 'fillOpacity'] as const) {
      if (opKey in style) {
        const v = style[opKey]
        if (!isFiniteNum(v) || v < 0 || v > 1) {
          fail(`${where}.${opKey}: must be a number from 0 to 1`)
        }
      }
    }
    if ('outlineWidth' in style && (!isFiniteNum(style.outlineWidth) || style.outlineWidth <= 0 || style.outlineWidth > 0.5)) {
      fail(`${where}.outlineWidth: must be a number above 0 and at most 0.5`)
    }
    if ('shape' in style && style.shape !== 'rect' && style.shape !== 'ellipse') {
      fail(`${where}.shape: must be "rect" or "ellipse"`)
    }
    if ('baseShadow' in style) {
      const bs = style.baseShadow as Record<string, unknown> | null
      if (!bs || typeof bs !== 'object' || Array.isArray(bs)) {
        fail(`${where}.baseShadow: must be an object { width, opacity, color }`)
      } else {
        for (const k of Object.keys(bs)) {
          if (k !== 'width' && k !== 'opacity' && k !== 'color' && k !== 'bias') fail(`${where}.baseShadow: unknown key "${k}"`)
        }
        if (!isFiniteNum(bs.width) || bs.width <= 0 || bs.width > 3) {
          fail(`${where}.baseShadow.width: must be a number above 0 and at most 3`)
        }
        if (!isFiniteNum(bs.opacity) || bs.opacity < 0 || bs.opacity > 1) {
          fail(`${where}.baseShadow.opacity: must be a number from 0 to 1`)
        }
        checkColor(`${where}.baseShadow.color`, bs.color)
        if ('bias' in bs) {
          const b = bs.bias as Record<string, unknown> | null
          if (!b || typeof b !== 'object' || Array.isArray(b)) {
            fail(`${where}.baseShadow.bias: must be an object { dir, boost, fade }`)
          } else {
            for (const k of Object.keys(b)) {
              if (k !== 'dir' && k !== 'boost' && k !== 'fade') fail(`${where}.baseShadow.bias: unknown key "${k}"`)
            }
            const d = b.dir
            if (!Array.isArray(d) || d.length !== 2 || !d.every(isFiniteNum) || (d[0] === 0 && d[1] === 0)) {
              fail(`${where}.baseShadow.bias.dir: must be [x, y] numbers, not both 0 (plan x is east, y is south)`)
            }
            if (!isFiniteNum(b.boost) || b.boost < 0 || b.boost > 2) fail(`${where}.baseShadow.bias.boost: must be a number from 0 to 2`)
            if (!isFiniteNum(b.fade) || b.fade < 0 || b.fade > 0.9) fail(`${where}.baseShadow.bias.fade: must be a number from 0 to 0.9`)
          }
        }
      }
    }
    if ('edgeGlow' in style) {
      const eg = style.edgeGlow as Record<string, unknown> | null
      if (!eg || typeof eg !== 'object' || Array.isArray(eg)) {
        fail(`${where}.edgeGlow: must be an object { width, opacity, color }`)
      } else {
        for (const k of Object.keys(eg)) {
          if (k !== 'width' && k !== 'opacity' && k !== 'color') fail(`${where}.edgeGlow: unknown key "${k}"`)
        }
        if (!isFiniteNum(eg.width) || eg.width <= 0 || eg.width > 1) fail(`${where}.edgeGlow.width: must be a number above 0 and at most 1`)
        if (!isFiniteNum(eg.opacity) || eg.opacity < 0 || eg.opacity > 0.6) fail(`${where}.edgeGlow.opacity: must be a number from 0 to 0.6 (a soft glow, not a bar)`)
        checkColor(`${where}.edgeGlow.color`, eg.color)
      }
    }
    for (const flagKey of ZONE_FLAG_KEYS) {
      if (flagKey in style && style[flagKey] !== true) {
        fail(`${where}.${flagKey}: must be true when present`)
      }
    }
    if (style.art === true && kindName !== undefined) {
      if (!battleMap.areaArt || !Object.hasOwn(battleMap.areaArt, kindName)) {
        fail(`${where}: art is true but "${kindName}" has no areaArt entry in battle-map.json`)
      }
    }
  }

  if (!zones || typeof zones !== 'object' || Array.isArray(zones)) {
    fail('map-3d.json: missing zones section')
  } else {
    for (const k of Object.keys(zones)) {
      if (!ZONE_ALLOWED_KEYS.includes(k)) {
        fail(`map-3d.json zones: unknown key "${k}"`)
      }
    }
    for (const key of ZONE_NUM_KEYS) {
      const val = zones[key]
      if (!isFiniteNum(val) || val < 0) {
        fail(`map-3d.json zones.${key}: must be a finite number >= 0`)
      }
    }
    checkZoneStyle('map-3d.json zones.default', zones.default)
    if (!zones.kinds || typeof zones.kinds !== 'object' || Array.isArray(zones.kinds)) {
      fail('map-3d.json zones: missing kinds object')
    } else {
      for (const [kind, style] of Object.entries(zones.kinds as Record<string, unknown>)) {
        checkZoneStyle(`map-3d.json zones.kinds "${kind}"`, style, kind)
      }
    }
  }
}

// 3D boss shift sweep recipes (map-3d.json shifts). Keep in sync with src/map3d/scene/shiftMotion.ts.
{
  const shifts = (map3d as unknown as { shifts?: Record<string, unknown> }).shifts
  const SHIFT_SWEEPS = ['edge', 'linear', 'centreLine', 'converge', 'radiate', 'spots', 'strips', 'ring']
  const SHIFT_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const SHIFT_AXES = ['ew', 'ns']
  const SHIFT_ALLOWED_KEYS = ['_note', 'sweep', 'speedScale', 'ripple', 'dir', 'axis', 'tilt', 'band', 'spotRadius', 'shudderSinking']
  if (!shifts || typeof shifts !== 'object' || Array.isArray(shifts)) {
    fail('map-3d.json: missing shifts section')
  } else {
    if (!Object.hasOwn(shifts, 'default') || !shifts.default || typeof shifts.default !== 'object' || Array.isArray(shifts.default)) {
      fail('map-3d.json shifts: missing default entry')
    }
    for (const [kind, rawEntry] of Object.entries(shifts)) {
      if (kind === '_note') continue
      const where = `map-3d.json shifts "${kind}"`
      if (kind !== 'default' && kind !== 'gate-shear' && !EFFECT_KINDS.includes(kind) && !squareActionIds.has(kind)) {
        fail(`${where}: unknown shift kind`)
      }
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        fail(`${where}: must be an object`)
        continue
      }
      const entry = rawEntry as Record<string, unknown>
      for (const k of Object.keys(entry)) {
        if (!SHIFT_ALLOWED_KEYS.includes(k)) {
          fail(`${where}: unknown key "${k}"`)
        }
      }
      if (typeof entry.sweep !== 'string' || !SHIFT_SWEEPS.includes(entry.sweep)) {
        fail(`${where}.sweep: must be one of ${SHIFT_SWEEPS.join(', ')}`)
      }
      if (!isFiniteNum(entry.speedScale) || entry.speedScale <= 0) {
        fail(`${where}.speedScale: must be a finite number > 0`)
      }
      if (!isFiniteNum(entry.ripple) || entry.ripple < 0) {
        fail(`${where}.ripple: must be a finite number >= 0`)
      }
      if ('tilt' in entry && (!isFiniteNum(entry.tilt) || entry.tilt < 0)) {
        fail(`${where}.tilt: must be a finite number >= 0`)
      }
      if ('band' in entry && typeof entry.band !== 'boolean') {
        fail(`${where}.band: must be true or false`)
      }
      if ('spotRadius' in entry && (!isFiniteNum(entry.spotRadius) || entry.spotRadius < 0)) {
        fail(`${where}.spotRadius: must be a finite number >= 0`)
      }
      if (entry.sweep === 'spots' && !('spotRadius' in entry)) {
        fail(`${where}: spots sweep requires spotRadius`)
      }
      if ('shudderSinking' in entry && typeof entry.shudderSinking !== 'boolean') {
        fail(`${where}.shudderSinking: must be true or false`)
      }
      if ('dir' in entry && (typeof entry.dir !== 'string' || !SHIFT_DIRS.includes(entry.dir))) {
        fail(`${where}.dir: must be one of ${SHIFT_DIRS.join(', ')}`)
      }
      if (entry.sweep === 'linear' && entry.tilt === undefined) {
        if (typeof entry.dir !== 'string' || !SHIFT_DIRS.includes(entry.dir)) {
          fail(`${where}: linear sweep requires a valid dir (${SHIFT_DIRS.join(', ')})`)
        }
      }
      if (entry.sweep === 'centreLine') {
        if (typeof entry.axis !== 'string' || !SHIFT_AXES.includes(entry.axis)) {
          fail(`${where}: centreLine sweep requires axis "ew" or "ns"`)
        }
      } else if ('axis' in entry && (typeof entry.axis !== 'string' || !SHIFT_AXES.includes(entry.axis))) {
        fail(`${where}.axis: must be "ew" or "ns"`)
      }
    }
  }
}

// 3D Wardstone creature bodies (map-3d.json wardstones). Keep in sync with src/map3d/scene/wardstones/common.ts.
{
  const WARDSTONE_COMMON_NUMBERS = [
    'tiltJitterDeg', 'lengthJitter', 'toneJitter', 'chamferRatio', 'platePacking', 'bodyTone', 'rimStrength', 'rimPower',
    'seamGlow', 'seamBloodiedGlow', 'seamFlickerHz', 'seamInset', 'swayAmpDeg', 'swayPeriod', 'breathAmp',
  ]
  const WARDSTONE_COMMON_COLORS = ['rimColor', 'seamColor']
  const wardstones = (map3d as unknown as { wardstones?: Record<string, unknown> }).wardstones
  if (!wardstones || typeof wardstones !== 'object' || Array.isArray(wardstones)) {
    fail('map-3d.json: missing wardstones section')
  } else {
    for (const [key, value] of Object.entries(wardstones)) {
      if (key === '_note' || key === 'common') continue
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        fail(`map-3d.json wardstones.${key}: must be an object`)
      }
    }
    const common = wardstones.common
    if (!common || typeof common !== 'object' || Array.isArray(common)) {
      fail('map-3d.json: missing wardstones.common section')
    } else {
      const c = common as Record<string, unknown>
      const allowed = [...WARDSTONE_COMMON_NUMBERS, ...WARDSTONE_COMMON_COLORS]
      for (const k of Object.keys(c)) {
        if (!allowed.includes(k)) fail(`map-3d.json wardstones.common: unknown key "${k}"`)
      }
      for (const k of WARDSTONE_COMMON_NUMBERS) {
        if (!(k in c)) {
          fail(`map-3d.json wardstones.common: missing key "${k}"`)
        } else if (!isFiniteNum(c[k]) || c[k] < 0) {
          fail(`map-3d.json wardstones.common.${k}: must be a number >= 0`)
        }
      }
      for (const k of WARDSTONE_COMMON_COLORS) {
        if (!(k in c)) {
          fail(`map-3d.json wardstones.common: missing key "${k}"`)
        } else {
          checkColor(`map-3d.json wardstones.common.${k}`, c[k])
        }
      }
    }
  }
}

// 3D code-built creatures (map-3d.json builtCreatures & warden). Keep in sync with src/map3d/scene/warden.ts and tokens.ts.
{
  const BUILT_CREATURE_BUILDERS = [
    'warden', 'hexling', 'columnSentinel', 'basaltHound', 'mazeWarden', 'monolithKeeper', 'labyrinthColossus',
  ]
  const QUALITY_LEVELS_CHECK = ['high', 'medium', 'low']
  const builtCreatures = (map3d as unknown as { builtCreatures?: Record<string, unknown> }).builtCreatures
  if (!builtCreatures || typeof builtCreatures !== 'object' || Array.isArray(builtCreatures)) {
    fail('map-3d.json: missing builtCreatures section')
  } else {
    for (const [artKey, rawEntry] of Object.entries(builtCreatures)) {
      if (artKey === '_note') continue
      const where = `map-3d.json builtCreatures "${artKey}"`
      if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(artKey)) {
        fail(`${where}: key must be "<art folder>:<file>"`)
      } else if (!artFiles.has(artKey)) {
        fail(`${where}: no art file "${artKey}"`)
      }
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        fail(`${where}: must be an object`)
        continue
      }
      const entry = rawEntry as Record<string, unknown>
      for (const k of Object.keys(entry)) {
        if (!['builder', 'enabled', 'minQuality', 'playScale', 'topViewBody'].includes(k)) {
          fail(`${where}: unknown key "${k}"`)
        }
      }
      if (typeof entry.builder !== 'string' || !BUILT_CREATURE_BUILDERS.includes(entry.builder)) {
        fail(`${where}.builder: must be one of ${BUILT_CREATURE_BUILDERS.join(', ')}`)
      }
      if (typeof entry.enabled !== 'boolean') {
        fail(`${where}.enabled: must be true or false`)
      }
      if (typeof entry.minQuality !== 'string' || !QUALITY_LEVELS_CHECK.includes(entry.minQuality)) {
        fail(`${where}.minQuality: must be one of ${QUALITY_LEVELS_CHECK.join(', ')}`)
      }
      if ('playScale' in entry && (!isFiniteNum(entry.playScale) || entry.playScale < 0.5 || entry.playScale > 3)) {
        fail(`${where}.playScale: must be a number from 0.5 to 3`)
      }
      if ('topViewBody' in entry && typeof entry.topViewBody !== 'boolean') {
        fail(`${where}.topViewBody: must be true or false`)
      }
    }
  }

  // Hovering bosses (map-3d.json tokenLift). Keep in sync with src/map3d/scene/tokens.ts.
  const tokenLift = (map3d as unknown as { tokenLift?: Record<string, unknown> }).tokenLift
  if (!tokenLift || typeof tokenLift !== 'object' || Array.isArray(tokenLift)) {
    fail('map-3d.json: missing tokenLift section')
  } else {
    for (const [artKey, lift] of Object.entries(tokenLift)) {
      if (artKey === '_note') continue
      const where = `map-3d.json tokenLift "${artKey}"`
      if (!/^[a-z0-9-]+:[a-z0-9-]+$/.test(artKey)) {
        fail(`${where}: key must be "<art folder>:<file>"`)
      } else if (!artFiles.has(artKey)) {
        fail(`${where}: no art file "${artKey}"`)
      }
      if (!isFiniteNum(lift) || lift <= 0 || lift > 10) {
        fail(`${where}: must be a number above 0 and at most 10 (squares)`)
      }
    }
  }

  // Wall-fused bosses (map-3d.json tokenWallFused). Keep in sync with src/map3d/scene/tokens.ts.
  const wallFused = (map3d as unknown as { tokenWallFused?: unknown }).tokenWallFused
  if (!Array.isArray(wallFused)) {
    fail('map-3d.json: tokenWallFused must be an array of "<art folder>:<file>" keys')
  } else {
    for (const artKey of wallFused) {
      const where = `map-3d.json tokenWallFused "${String(artKey)}"`
      if (typeof artKey !== 'string' || !/^[a-z0-9-]+:[a-z0-9-]+$/.test(artKey)) {
        fail(`${where}: key must be "<art folder>:<file>"`)
      } else if (!artFiles.has(artKey)) {
        fail(`${where}: no art file "${artKey}"`)
      }
    }
  }

  // Look-only arena decor (map-3d.json arenaDecor). Keep in sync with src/map3d/scene/arenaDecor.ts.
  const arenaDecor = (map3d as unknown as { arenaDecor?: Record<string, unknown> }).arenaDecor
  if (!arenaDecor || typeof arenaDecor !== 'object' || Array.isArray(arenaDecor)) {
    fail('map-3d.json: missing arenaDecor section')
  } else {
    const decorKeysByKind: Record<string, string[]> = {
      crater: [
        'phase', 'kind', 'center', 'radius', 'glow', 'rimWidth', 'rimColor', 'rimOpacity', 'shards', 'shardSize',
        'shardColor', 'shardOpacity', 'glowOpacity', 'pulseSeconds', 'pulseAmount', 'fadeSeconds',
      ],
      'stone-ring': [
        'phase', 'kind', 'center', 'radius', 'count', 'gapDeg', 'gapAngleDeg', 'height', 'width', 'depth', 'radialJitter',
        'tiltDeg', 'gapStoneScale', 'shardSides', 'taper', 'slant', 'rubble', 'rubbleSize', 'rubbleSpread', 'tone', 'toneJitter',
        'topLight', 'topBand', 'outerLight', 'contactShadow', 'fadeSeconds',
      ],
      boulders: [
        'phase', 'kind', 'spots', 'squash', 'lumpiness', 'facets', 'faceJitter', 'cracks', 'crackWidth', 'contactShadow', 'rubble',
        'rubbleSize', 'tone', 'toneJitter', 'fadeSeconds', 'topLighten', 'faceMottle', 'roughness', 'fractures', 'fractureColor',
      ],
      'antler-roots': [
        'phase', 'kind', 'spots', 'prongs', 'height', 'radius', 'tendrils', 'reach', 'branches', 'branchScale', 'branchAngleDeg',
        'color', 'glow', 'fadeSeconds',
      ],
    }
    const checkPair = (where: string, v: unknown): void => {
      if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => isFiniteNum(x) && x > 0) || v[0] > v[1]) {
        fail(`${where}: must be [min, max] with 0 < min <= max`)
      }
    }
    const checkSpots = (where: string, v: unknown, len: number): void => {
      if (!Array.isArray(v) || v.length === 0) {
        fail(`${where}: must be a non-empty list`)
        return
      }
      for (const spot of v) {
        if (
          !Array.isArray(spot) ||
          spot.length !== len ||
          !spot.every((x) => isFiniteNum(x) && x >= 0 && x <= N) ||
          (len === 3 && !((spot[2] as number) > 0))
        ) {
          fail(`${where}: every spot must be ${len === 3 ? '[x, y, radius]' : '[x, y]'} inside the grid`)
          break
        }
      }
    }
    const checkRubble = (where: string, d: Record<string, unknown>): void => {
      const rub = d.rubble
      if (!Array.isArray(rub) || rub.length !== 2 || !rub.every((x) => Number.isInteger(x) && x >= 0 && x <= 20) || rub[0] > rub[1]) {
        fail(`${where}.rubble: must be [min, max] whole numbers from 0 to 20 with min <= max`)
      }
      checkPair(`${where}.rubbleSize`, d.rubbleSize)
    }
    for (const [arenaId, rawList] of Object.entries(arenaDecor)) {
      if (arenaId === '_note') continue
      const arena = arenaData.arenas[arenaId]
      if (!arena) fail(`map-3d.json arenaDecor "${arenaId}": no arena with that boss id in arenas.json`)
      const entries = Array.isArray(rawList) ? rawList : [rawList]
      if (entries.length === 0) fail(`map-3d.json arenaDecor "${arenaId}": must hold at least one entry`)
      entries.forEach((raw, idx) => {
        const where = `map-3d.json arenaDecor "${arenaId}"[${idx}]`
        const d = raw as Record<string, unknown> | null
        if (!d || typeof d !== 'object' || Array.isArray(d)) {
          fail(`${where}: must be an object`)
          return
        }
        if (d.phase !== 1 && d.phase !== 2) fail(`${where}.phase: must be 1 or 2`)
        if (d.phase === 2 && arena && !arena.phase2) fail(`${where}.phase: the arena has no phase 2`)
        const kind = typeof d.kind === 'string' ? d.kind : ''
        const allowed = Object.hasOwn(decorKeysByKind, kind) ? decorKeysByKind[kind] : null
        if (!allowed) {
          fail(`${where}.kind: must be one of ${Object.keys(decorKeysByKind).join(', ')}`)
          return
        }
        if (!isFiniteNum(d.fadeSeconds) || d.fadeSeconds < 0 || d.fadeSeconds > 10) {
          fail(`${where}.fadeSeconds: must be a number from 0 to 10`)
        }
        if (kind === 'crater' || kind === 'stone-ring') {
          if (
            !Array.isArray(d.center) ||
            d.center.length !== 2 ||
            !d.center.every((v) => isFiniteNum(v) && v >= 0 && v <= N)
          ) {
            fail(`${where}.center: must be [x, y] in squares inside the grid`)
          }
          if (!isFiniteNum(d.radius) || d.radius <= 0 || d.radius > N / 2) {
            fail(`${where}.radius: must be a number above 0 and at most half the grid`)
          }
        }
        if (kind === 'crater') {
          for (const colorKey of ['glow', 'rimColor', 'shardColor']) checkColor(`${where}.${colorKey}`, d[colorKey])
          if (!isFiniteNum(d.rimWidth) || d.rimWidth <= 0 || (isFiniteNum(d.radius) && d.rimWidth >= d.radius)) {
            fail(`${where}.rimWidth: must be above 0 and less than radius`)
          }
          if (!Number.isInteger(d.shards) || (d.shards as number) < 0 || (d.shards as number) > 200) {
            fail(`${where}.shards: must be a whole number from 0 to 200`)
          }
          checkPair(`${where}.shardSize`, d.shardSize)
          for (const opKey of ['rimOpacity', 'shardOpacity', 'glowOpacity']) {
            const v = d[opKey]
            if (!isFiniteNum(v) || v < 0 || v > 1) fail(`${where}.${opKey}: must be a number from 0 to 1`)
          }
          if (!isFiniteNum(d.pulseSeconds) || d.pulseSeconds <= 0 || d.pulseSeconds > 60) {
            fail(`${where}.pulseSeconds: must be a number above 0 and at most 60`)
          }
          if (!isFiniteNum(d.pulseAmount) || d.pulseAmount < 0 || d.pulseAmount > 1) {
            fail(`${where}.pulseAmount: must be a number from 0 to 1`)
          }
        } else if (kind === 'stone-ring') {
          if (!Number.isInteger(d.count) || (d.count as number) < 1 || (d.count as number) > 200) {
            fail(`${where}.count: must be a whole number from 1 to 200`)
          }
          if (!isFiniteNum(d.gapDeg) || d.gapDeg < 0 || d.gapDeg >= 360) fail(`${where}.gapDeg: must be from 0 to under 360`)
          if (!isFiniteNum(d.gapAngleDeg) || d.gapAngleDeg < 0 || d.gapAngleDeg >= 360) {
            fail(`${where}.gapAngleDeg: must be from 0 to under 360`)
          }
          for (const rangeKey of ['height', 'width', 'depth']) checkPair(`${where}.${rangeKey}`, d[rangeKey])
          if (!isFiniteNum(d.radialJitter) || d.radialJitter < 0 || d.radialJitter > 1) {
            fail(`${where}.radialJitter: must be a number from 0 to 1`)
          }
          if (!isFiniteNum(d.tiltDeg) || d.tiltDeg < 0 || d.tiltDeg > 30) fail(`${where}.tiltDeg: must be a number from 0 to 30`)
          if (!isFiniteNum(d.gapStoneScale) || d.gapStoneScale < 1 || d.gapStoneScale > 3) {
            fail(`${where}.gapStoneScale: must be a number from 1 to 3`)
          }
          if (!Number.isInteger(d.shardSides) || (d.shardSides as number) < 3 || (d.shardSides as number) > 12) {
            fail(`${where}.shardSides: must be a whole number from 3 to 12`)
          }
          if (!isFiniteNum(d.taper) || d.taper < 0 || d.taper >= 1) fail(`${where}.taper: must be a number from 0 to under 1`)
          if (!isFiniteNum(d.slant) || d.slant < 0 || d.slant > 0.5) fail(`${where}.slant: must be a number from 0 to 0.5`)
          checkRubble(where, d)
          if (!isFiniteNum(d.rubbleSpread) || d.rubbleSpread < 0 || d.rubbleSpread > 2) {
            fail(`${where}.rubbleSpread: must be a number from 0 to 2`)
          }
          // Round 4: the ring is lit so it reads against the dark floor (lighter tone, lit top and outward face, a soft contact shadow).
          if (!isFiniteNum(d.tone) || d.tone < 0.9) fail(`${where}.tone: a stone ring must be at least 0.9 so it reads against the dark floor`)
          if (!isFiniteNum(d.topLight) || d.topLight < 0 || d.topLight > 1.5) fail(`${where}.topLight: must be a number from 0 to 1.5`)
          if (!isFiniteNum(d.topBand) || d.topBand <= 0 || d.topBand > 1) fail(`${where}.topBand: must be a number above 0 and at most 1`)
          if (!isFiniteNum(d.outerLight) || d.outerLight < 0 || d.outerLight > 1.5) fail(`${where}.outerLight: must be a number from 0 to 1.5`)
          const rcs = d.contactShadow as Record<string, unknown> | undefined
          if (!rcs || typeof rcs !== 'object' || Array.isArray(rcs)) {
            fail(`${where}.contactShadow: must be an object { radius, opacity, inward }`)
          } else {
            for (const k of Object.keys(rcs)) if (k !== 'radius' && k !== 'opacity' && k !== 'inward') fail(`${where}.contactShadow: unknown key "${k}"`)
            if (!isFiniteNum(rcs.radius) || rcs.radius <= 0 || rcs.radius > 2) fail(`${where}.contactShadow.radius: must be a number above 0 and at most 2`)
            if (!isFiniteNum(rcs.opacity) || rcs.opacity < 0 || rcs.opacity > 1) fail(`${where}.contactShadow.opacity: must be a number from 0 to 1`)
            if (!isFiniteNum(rcs.inward) || rcs.inward < 0 || rcs.inward > 1) fail(`${where}.contactShadow.inward: must be a number from 0 to 1`)
          }
        } else if (kind === 'boulders') {
          checkSpots(`${where}.spots`, d.spots, 3)
          if (!isFiniteNum(d.squash) || d.squash <= 0 || d.squash > 2) fail(`${where}.squash: must be a number above 0 and at most 2`)
          if (!isFiniteNum(d.lumpiness) || d.lumpiness < 0 || d.lumpiness > 0.5) {
            fail(`${where}.lumpiness: must be a number from 0 to 0.5`)
          }
          if (!Number.isInteger(d.facets) || (d.facets as number) < 8 || (d.facets as number) > 80) {
            fail(`${where}.facets: must be a whole number from 8 to 80`)
          }
          if (!isFiniteNum(d.faceJitter) || d.faceJitter < 0 || d.faceJitter > 0.6) {
            fail(`${where}.faceJitter: must be a number from 0 to 0.6`)
          }
          checkRubble(where, d)
          if (!Array.isArray(d.cracks) || d.cracks.length !== 2 || !d.cracks.every((x) => Number.isInteger(x) && x >= 0) || d.cracks[0] > d.cracks[1]) {
            fail(`${where}.cracks: must be [min, max] whole numbers with 0 <= min <= max`)
          }
          if (!isFiniteNum(d.crackWidth) || d.crackWidth <= 0 || d.crackWidth > 0.1) {
            fail(`${where}.crackWidth: must be a number above 0 and at most 0.1`)
          }
          const cs = d.contactShadow as Record<string, unknown> | undefined
          if (!cs || typeof cs !== 'object' || Array.isArray(cs)) {
            fail(`${where}.contactShadow: must be an object { radius, opacity }`)
          } else {
            for (const k of Object.keys(cs)) if (k !== 'radius' && k !== 'opacity') fail(`${where}.contactShadow: unknown key "${k}"`)
            if (!isFiniteNum(cs.radius) || cs.radius <= 0 || cs.radius > 4) fail(`${where}.contactShadow.radius: must be a number above 0 and at most 4`)
            if (!isFiniteNum(cs.opacity) || cs.opacity < 0 || cs.opacity > 1) fail(`${where}.contactShadow.opacity: must be a number from 0 to 1`)
          }
        } else if (kind === 'antler-roots') {
          checkSpots(`${where}.spots`, d.spots, 2)
          for (const rangeKey of ['prongs', 'height', 'radius', 'reach']) checkPair(`${where}.${rangeKey}`, d[rangeKey])
          if (!Number.isInteger(d.tendrils) || (d.tendrils as number) < 0 || (d.tendrils as number) > 12) {
            fail(`${where}.tendrils: must be a whole number from 0 to 12`)
          }
          checkColor(`${where}.color`, d.color)
          if (!Number.isInteger(d.branches) || (d.branches as number) < 0 || (d.branches as number) > 5) {
            fail(`${where}.branches: must be a whole number from 0 to 5`)
          }
          if (!isFiniteNum(d.branchScale) || d.branchScale <= 0 || d.branchScale >= 1) {
            fail(`${where}.branchScale: must be a number above 0 and under 1`)
          }
          if (!isFiniteNum(d.branchAngleDeg) || d.branchAngleDeg <= 0 || d.branchAngleDeg >= 90) {
            fail(`${where}.branchAngleDeg: must be a number above 0 and under 90`)
          }
          if (!isFiniteNum(d.glow) || d.glow < 0 || d.glow > 1) fail(`${where}.glow: must be a number from 0 to 1`)
        }
        if (kind === 'stone-ring' || kind === 'boulders') {
          if (!isFiniteNum(d.tone) || d.tone <= 0 || d.tone > 3) fail(`${where}.tone: must be a number above 0 and at most 3`)
          if (!isFiniteNum(d.toneJitter) || d.toneJitter < 0 || d.toneJitter > 0.6) {
            fail(`${where}.toneJitter: must be a number from 0 to 0.6`)
          }
        }
        for (const key of Object.keys(d)) {
          if (!allowed.includes(key)) fail(`${where}: unknown key "${key}"`)
        }
      })
    }
  }

  const warden = (map3d as unknown as { warden?: Record<string, unknown> }).warden
  if (!warden || typeof warden !== 'object' || Array.isArray(warden)) {
    fail('map-3d.json: missing warden section')
  } else {
    const intKeys = [
      'legColumns',
      'footStubs',
      'waistColumns',
      'torsoColumns',
      'headColumns',
      'shoulderColumns',
      'upperArmColumns',
      'forearmColumns',
      'fistColumns',
    ]
    const rangeKeys = ['legRadius', 'torsoRadiusRange', 'headRadius', 'armRadius', 'fistRadius']
    const scalarKeys = [
      'height',
      'shoulderWidth',
      'hipWidth',
      'waistHeight',
      'torsoRadius',
      'torsoDepth',
      'torsoHeight',
      'headHeight',
      'chamferRatio',
      'tiltJitterDeg',
      'lengthJitter',
      'toneJitter',
      'socketRadius',
      'socketHeight',
      'socketDepth',
      'swayAmpDeg',
      'swayPeriod',
      'bobAmp',
      'turnSpeed',
      'bandHeight',
      'bandRadiusOffset',
      'bandThickness',
      'bandStroke',
      'bandPulsePeriod',
      'lensBulge',
      'lensFlareGlow',
      'lensGlowScale',
      'bodyTone',
      'rimPower',
      'bloodiedCrackWidth',
      'bloodiedFlareSeconds',
      'bloodiedFlarePeak',
      'reducedMoveGlowBoost',
    ]
    const nonNegKeys = ['bandPulseStagger', 'bandBaseGlow', 'lensRestGlow', 'lensCrackGlow', 'lensCrackFlareGlow', 'lensRestHalo', 'rimStrength']
    const unitKeys = ['bandMetalness', 'bandRoughness', 'lensRadiusScale', 'lensSheenStrength', 'lensGlowOpacity', 'bloodiedFlareRiseShare']
    const colorKeys = [
      'bandMetalColor',
      'bandRuneColor',
      'lensFallbackSky',
      'lensFallbackMeadow',
      'lensEmissiveColor',
      'lensCrackColor',
      'lensGlowColor',
      'rimColor',
    ]
    const extraKeys = ['bandTexture', 'bandGlow', 'lensCrop', 'lensDepthOffset', 'lensCrackTextureSize', 'moves', 'motions']
    const allRequired = [...intKeys, ...rangeKeys, ...scalarKeys, ...nonNegKeys, ...unitKeys, ...colorKeys, ...extraKeys]
    const allowed = new Set(['_note', ...allRequired])
    for (const reqKey of allRequired) {
      if (!(reqKey in warden)) fail(`map-3d.json warden: missing ${reqKey}`)
    }
    for (const k of Object.keys(warden)) {
      if (!allowed.has(k)) fail(`map-3d.json warden: unknown key "${k}"`)
    }
    for (const k of intKeys) {
      const v = warden[k]
      if (!Number.isInteger(v) || (v as number) < 1) {
        fail(`map-3d.json warden.${k}: must be a positive integer`)
      }
    }
    for (const k of rangeKeys) {
      const r = warden[k]
      checkRange(`map-3d.json warden.${k}`, r)
      if (Array.isArray(r) && r.length === 2 && isFiniteNum(r[0]) && r[0] <= 0) {
        fail(`map-3d.json warden.${k}: values must be > 0`)
      }
    }
    for (const k of scalarKeys) {
      const v = warden[k]
      if (!isFiniteNum(v) || v <= 0) {
        fail(`map-3d.json warden.${k}: must be a finite number > 0`)
      }
    }
    for (const k of nonNegKeys) {
      const v = warden[k]
      if (!isFiniteNum(v) || v < 0) {
        fail(`map-3d.json warden.${k}: must be a finite number >= 0`)
      }
    }
    for (const k of unitKeys) {
      const v = warden[k]
      if (!isFiniteNum(v) || v < 0 || v > 1) {
        fail(`map-3d.json warden.${k}: must be a number from 0 to 1`)
      }
    }
    for (const k of colorKeys) {
      checkColor(`map-3d.json warden.${k}`, warden[k])
    }
    if (!isFiniteNum(warden.lensDepthOffset)) {
      fail('map-3d.json warden.lensDepthOffset: must be a finite number')
    }
    if (!Array.isArray(warden.bandTexture) || warden.bandTexture.length !== 2 || !warden.bandTexture.every(isPow2Tex)) {
      fail('map-3d.json warden.bandTexture: must be two whole powers of two from 32 to 2048')
    }
    if (!isPow2Tex(warden.lensCrackTextureSize)) {
      fail('map-3d.json warden.lensCrackTextureSize: must be a whole power of two from 32 to 2048')
    }
    checkRange('map-3d.json warden.bandGlow', warden.bandGlow)
    const bg = warden.bandGlow as number[]
    if (Array.isArray(bg) && bg.length === 2 && isFiniteNum(bg[0]) && isFiniteNum(bg[1]) && (bg[0] < 0 || bg[1] <= 0)) {
      fail('map-3d.json warden.bandGlow: values must have min >= 0 and max > 0')
    }
    // Round 3 (play-view read): the bands and lens must stay clearly emissive, with a rest halo and a rim light, so the dark body reads.
    if (Array.isArray(bg) && bg.length === 2 && isFiniteNum(bg[0]) && bg[0] < 1) {
      fail('map-3d.json warden.bandGlow: the minimum must be at least 1 so the gold rune bands read clearly at play distance')
    }
    if (isFiniteNum(warden.lensRestGlow) && warden.lensRestGlow < 0.6) fail('map-3d.json warden.lensRestGlow: must be at least 0.6 so the meadow lens reads as a bright spot')
    if (isFiniteNum(warden.lensRestHalo) && (warden.lensRestHalo <= 0 || warden.lensRestHalo > 1)) fail('map-3d.json warden.lensRestHalo: must be above 0 and at most 1')
    // Round 4: the stone matches its charcoal portrait (not pale), the rim is a thin cool edge only, the bands are wide, and the chest lens is the focal point.
    if (isFiniteNum(warden.bodyTone) && (warden.bodyTone < 0.7 || warden.bodyTone > 1.15)) fail('map-3d.json warden.bodyTone: must be a number from 0.7 to 1.15 (dark charcoal basalt like the portrait)')
    if (isFiniteNum(warden.rimStrength) && (warden.rimStrength <= 0 || warden.rimStrength > 0.5)) fail('map-3d.json warden.rimStrength: must be above 0 and at most 0.5 (a thin cool edge, not a glow)')
    if (isFiniteNum(warden.bandHeight) && (warden.bandHeight < 0.12 || warden.bandHeight > 0.2)) fail('map-3d.json warden.bandHeight: must be a number from 0.12 to 0.2 so the gold rings read at play distance')
    if (isFiniteNum(warden.bandBaseGlow) && warden.bandBaseGlow > 0.6) fail('map-3d.json warden.bandBaseGlow: must be at most 0.6')
    if (isFiniteNum(warden.socketRadius) && (warden.socketRadius < 0.26 || warden.socketRadius > 0.4)) fail('map-3d.json warden.socketRadius: must be a number from 0.26 to 0.4 so the chest lens is the focal point')
    const brc = warden.bandRuneColor as number[]
    if (Array.isArray(brc) && brc.length === 3 && !(brc[0] > brc[1] && brc[1] > brc[2])) fail('map-3d.json warden.bandRuneColor: must be warm gold (red above green above blue)')
    if (isFiniteNum(warden.height) && (warden.height < 2.6 || warden.height > 3.6)) fail('map-3d.json warden.height: must be a number from 2.6 to 3.6')
    const lc = warden.lensCrop as number[]
    if (
      !Array.isArray(lc) ||
      lc.length !== 4 ||
      !lc.every((v) => isFiniteNum(v) && v >= 0 && v <= 1) ||
      lc[0] >= lc[2] ||
      lc[1] >= lc[3]
    ) {
      fail('map-3d.json warden.lensCrop: must be [x0, y0, x1, y1] in [0, 1] with x0 < x1 and y0 < y1')
    }
    if (isFiniteNum(warden.chamferRatio) && warden.chamferRatio >= 0.5) {
      fail('map-3d.json warden.chamferRatio: must be < 0.5')
    }
    if (isFiniteNum(warden.lengthJitter) && warden.lengthJitter >= 1) {
      fail('map-3d.json warden.lengthJitter: must be < 1')
    }
    if (isFiniteNum(warden.toneJitter) && warden.toneJitter >= 1) {
      fail('map-3d.json warden.toneJitter: must be < 1')
    }
    if (isFiniteNum(warden.bloodiedFlareRiseShare) && (warden.bloodiedFlareRiseShare <= 0 || warden.bloodiedFlareRiseShare >= 1)) {
      fail('map-3d.json warden.bloodiedFlareRiseShare: must be > 0 and < 1')
    }

    const MOTION_SPEC: Record<string, { keys: readonly string[]; shares: readonly string[] }> = {
      slam: {
        keys: [
          'duration',
          'windupShare',
          'strikeShare',
          'holdShare',
          'windupTorsoLeanDeg',
          'windupTorsoTwistDeg',
          'windupArmPitchDeg',
          'windupFistPitchDeg',
          'strikeTorsoLeanDeg',
          'strikeTorsoTwistDeg',
          'strikeArmPitchDeg',
          'strikeArmInwardDeg',
          'strikeFistPitchDeg',
          'offArmCounterPitchDeg',
          'headPitchDeg',
          'bandGlowBoost',
        ],
        shares: ['windupShare', 'strikeShare', 'holdShare'],
      },
      stamp: {
        keys: [
          'duration',
          'liftShare',
          'slamShare',
          'holdShare',
          'legLiftPitchDeg',
          'legLiftOutDeg',
          'torsoLeanBackDeg',
          'torsoTiltDeg',
          'impactDrop',
          'armClenchPitchDeg',
          'armClenchInwardDeg',
          'fistClenchDeg',
          'bandGlowBoost',
        ],
        shares: ['liftShare', 'slamShare', 'holdShare'],
      },
      pull: {
        keys: [
          'duration',
          'reachShare',
          'drawShare',
          'holdShare',
          'reachTorsoLeanDeg',
          'reachArmPitchDeg',
          'reachArmInwardDeg',
          'reachFistPitchDeg',
          'drawTorsoLeanDeg',
          'drawArmPitchDeg',
          'drawArmInwardDeg',
          'drawFistPitchDeg',
          'bandGlowBoost',
        ],
        shares: ['reachShare', 'drawShare', 'holdShare'],
      },
      brace: {
        keys: [
          'duration',
          'downShare',
          'holdShare',
          'legPitchDeg',
          'legOutDeg',
          'torsoSink',
          'torsoLeanDeg',
          'headPitchDeg',
          'armSpreadDeg',
          'armPitchDeg',
          'fistPitchDeg',
          'bandGlowBoost',
        ],
        shares: ['downShare', 'holdShare'],
      },
    }

    const motions = warden.motions as Record<string, unknown> | undefined
    const validMotionNames = new Set<string>()
    if (!motions || typeof motions !== 'object' || Array.isArray(motions)) {
      fail('map-3d.json warden: missing motions object')
    } else {
      for (const motionName of Object.keys(MOTION_SPEC)) {
        if (!(motionName in motions)) fail(`map-3d.json warden.motions: missing "${motionName}"`)
      }
      for (const [motionName, rawMotion] of Object.entries(motions)) {
        if (motionName === '_note') continue
        const where = `map-3d.json warden.motions "${motionName}"`
        const spec = MOTION_SPEC[motionName]
        if (!spec) {
          fail(`${where}: unknown motion "${motionName}"`)
          continue
        }
        if (!rawMotion || typeof rawMotion !== 'object' || Array.isArray(rawMotion)) {
          fail(`${where}: must be an object`)
          continue
        }
        validMotionNames.add(motionName)
        const m = rawMotion as Record<string, unknown>
        for (const reqKey of spec.keys) {
          if (!(reqKey in m)) fail(`${where}: missing ${reqKey}`)
        }
        for (const [k, v] of Object.entries(m)) {
          if (k === '_note') continue
          if (!spec.keys.includes(k)) {
            fail(`${where}: unknown key "${k}"`)
            continue
          }
          if (!isFiniteNum(v)) {
            fail(`${where}.${k}: must be a finite number`)
          }
        }
        if (isFiniteNum(m.duration) && m.duration <= 0) {
          fail(`${where}.duration: must be > 0`)
        }
        if (isFiniteNum(m.bandGlowBoost) && m.bandGlowBoost < 0) {
          fail(`${where}.bandGlowBoost: must be >= 0`)
        }
        for (const posNonNeg of ['impactDrop', 'torsoSink']) {
          if (posNonNeg in m && isFiniteNum(m[posNonNeg]) && (m[posNonNeg] as number) < 0) {
            fail(`${where}.${posNonNeg}: must be >= 0`)
          }
        }
        let prevShare = 0
        for (const sk of spec.shares) {
          const val = m[sk]
          if (isFiniteNum(val)) {
            if (val <= prevShare || val >= 1) {
              fail(`${where}.${sk}: must increase strictly inside (0, 1)`)
            }
            prevShare = val
          }
        }
      }
    }

    const moves = warden.moves as Record<string, unknown> | undefined
    if (!moves || typeof moves !== 'object' || Array.isArray(moves)) {
      fail('map-3d.json warden: missing moves object')
    } else {
      const moveEntries = Object.entries(moves).filter(([k]) => k !== '_note')
      if (moveEntries.length === 0) {
        fail('map-3d.json warden.moves: must map at least one stamp kind')
      }
      for (const [stampKind, targetMotion] of moveEntries) {
        const where = `map-3d.json warden.moves "${stampKind}"`
        if (!EFFECT_KINDS.includes(stampKind) && !squareActionIds.has(stampKind) && !bossMoveIds.has(stampKind)) {
          fail(`${where}: unknown stamp kind "${stampKind}"`)
        }
        if (typeof targetMotion !== 'string' || !validMotionNames.has(targetMotion)) {
          fail(`${where}: unknown motion "${String(targetMotion)}"`)
        }
      }
    }
  }
}

// 3D Wardstone stone step animation (map-3d.json stoneStep). Keep in sync with StoneStepConfig in src/map3d/scene/tokens.ts.
{
  const stoneStep = (map3d as unknown as { stoneStep?: Record<string, unknown> }).stoneStep
  if (!stoneStep || typeof stoneStep !== 'object' || Array.isArray(stoneStep)) {
    fail('map-3d.json: missing stoneStep section')
  } else {
    const STONE_STEP_NUMBERS = ['sinkSec', 'holdSec', 'riseSec', 'extraDepth', 'overshoot', 'columnDip', 'columnLift']
    for (const key of Object.keys(stoneStep)) {
      if (key !== '_note' && key !== 'dust' && !STONE_STEP_NUMBERS.includes(key)) {
        fail(`map-3d.json stoneStep: unknown key "${key}"`)
      }
    }
    for (const key of STONE_STEP_NUMBERS) {
      const val = stoneStep[key]
      if (!isFiniteNum(val) || val < 0) fail(`map-3d.json stoneStep.${key}: must be a finite number >= 0`)
    }
    if (typeof stoneStep.dust !== 'boolean') fail('map-3d.json stoneStep.dust: must be true or false')
  }
}

// 3D lintel inscriptions and rune alphabet (rune-alphabet.json, lintel-inscriptions.json).
const runeAlphabet = loadObject<{
  cell?: unknown
  advance?: unknown
  spaceAdvance?: unknown
  glyphs?: unknown
}>('rune-alphabet.json')

let cellW = 0
let cellH = 0
if (
  !Array.isArray(runeAlphabet.cell) ||
  runeAlphabet.cell.length !== 2 ||
  !Number.isInteger(runeAlphabet.cell[0]) ||
  !Number.isInteger(runeAlphabet.cell[1]) ||
  (runeAlphabet.cell[0] as number) <= 0 ||
  (runeAlphabet.cell[1] as number) <= 0
) {
  fail('rune-alphabet.json cell: must be two positive whole numbers [width, height]')
} else {
  cellW = runeAlphabet.cell[0] as number
  cellH = runeAlphabet.cell[1] as number
}

if (!isFiniteNum(runeAlphabet.advance) || runeAlphabet.advance <= 0) {
  fail('rune-alphabet.json advance: must be a positive number')
}
if (!isFiniteNum(runeAlphabet.spaceAdvance) || runeAlphabet.spaceAdvance <= 0) {
  fail('rune-alphabet.json spaceAdvance: must be a positive number')
}

const runeGlyphs =
  runeAlphabet.glyphs && typeof runeAlphabet.glyphs === 'object' && !Array.isArray(runeAlphabet.glyphs)
    ? (runeAlphabet.glyphs as Record<string, unknown>)
    : null

if (!runeGlyphs) {
  fail('rune-alphabet.json glyphs: must be an object mapping characters to stroke arrays')
} else {
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (!Object.hasOwn(runeGlyphs, ch)) {
      fail(`rune-alphabet.json glyphs: missing glyph for "${ch}"`)
    }
  }
  for (const [ch, strokes] of Object.entries(runeGlyphs)) {
    const where = `rune-alphabet.json glyphs["${ch}"]`
    if (!Array.isArray(strokes) || strokes.length === 0) {
      fail(`${where}: must be a non-empty array of strokes`)
      continue
    }
    for (let i = 0; i < strokes.length; i++) {
      const s = strokes[i]
      if (!Array.isArray(s) || s.length !== 4 || !s.every((v) => Number.isInteger(v))) {
        fail(`${where}[${i}]: stroke must be 4 whole numbers [x0, y0, x1, y1]`)
        continue
      }
      if (cellW > 0 && cellH > 0) {
        const [x0, y0, x1, y1] = s as number[]
        if (x0 < 0 || x0 > cellW || x1 < 0 || x1 > cellW || y0 < 0 || y0 > cellH || y1 < 0 || y1 > cellH) {
          fail(`${where}[${i}]: stroke coordinates must lie inside [0..${cellW}, 0..${cellH}]`)
        }
      }
    }
  }
}

const lintelInscriptions = loadObject<{ lines?: unknown }>('lintel-inscriptions.json')
const INSCRIPTION_RE = /^[A-Z ,.]{1,28}$/
const INSCRIPTION_BANNED = ['sonder', 'thilsavrass', 'lorebook']
if (!Array.isArray(lintelInscriptions.lines) || lintelInscriptions.lines.length === 0) {
  fail('lintel-inscriptions.json lines: must be a non-empty array of strings')
} else {
  for (let i = 0; i < lintelInscriptions.lines.length; i++) {
    const line = lintelInscriptions.lines[i]
    const where = `lintel-inscriptions.json lines[${i}]`
    if (typeof line !== 'string' || !INSCRIPTION_RE.test(line)) {
      fail(`${where}: must be a string matching /^[A-Z ,.]{1,28}$/`)
      continue
    }
    const lower = line.toLowerCase()
    for (const term of INSCRIPTION_BANNED) {
      if (lower.includes(term)) fail(`${where}: contains banned term "${term}"`)
    }
    if (runeGlyphs) {
      for (const ch of line) {
        if (ch !== ' ' && !Object.hasOwn(runeGlyphs, ch)) {
          fail(`${where}: character "${ch}" has no glyph in rune-alphabet.json`)
        }
      }
    }
  }
}

// Loot (Phase 6).
const lootRolls = loadObject<{
  rarities: { id: string }[]
  floorRoll: { floor: number; table: { upTo: number; kind: string }[] }[]
  amounts: { floor: number; rarity: Record<string, { base: string; onSix?: string }> }[]
}>('loot-rolls.json')
const lootItems = loadObject<{
  trinkets: string[]
  consumables: { id: string; name: string; effect: string }[]
  gear: { id: string; name: string; bases: string[]; property: string }[]
  wondrous: Record<string, { id: string; name: string; effect: string }[]>
  trophies: { bossId: string; id: string; name: string; rarity: string; effect: string }[]
}>('loot-items.json')
const relicData = loadObject<{ relics: { id: string; name: string; tags: string[]; dormant: string; woken: string }[] }>('relics.json')
const rarityIds = lootRolls.rarities.map((r) => r.id)
const LOOT_KINDS = ['credits', 'trinket', 'consumable', 'gear', 'wondrous', 'basalts']
for (let floor = 1; floor <= 4; floor++) {
  const row = lootRolls.floorRoll.find((r) => r.floor === floor)
  if (!row) fail(`loot-rolls.json: no floor roll for floor ${floor}`)
  else {
    if (row.table[row.table.length - 1]?.upTo !== 100) fail(`loot-rolls.json floor ${floor}: the d100 table must end at 100`)
    for (const r of row.table) if (!LOOT_KINDS.includes(r.kind)) fail(`loot-rolls.json floor ${floor}: unknown kind "${r.kind}"`)
  }
  const amounts = lootRolls.amounts.find((a) => a.floor === floor)
  if (!amounts) fail(`loot-rolls.json: no amounts for floor ${floor}`)
  for (const tier of ['1', '2', '3']) {
    const r = amounts?.rarity[tier]
    if (!r || !rarityIds.includes(r.base) || (r.onSix && !rarityIds.includes(r.onSix))) {
      fail(`loot-rolls.json floor ${floor}: tier ${tier} needs known rarities`)
    }
  }
}
if (lootItems.trinkets.length !== 20) fail(`loot-items.json: expected 20 trinkets (d20), found ${lootItems.trinkets.length}`)
if (lootItems.consumables.length !== 12) fail(`loot-items.json: expected 12 consumables (d12)`)
if (lootItems.gear.length !== 20) fail(`loot-items.json: expected 20 gear items (d20), found ${lootItems.gear.length}`)
if (bases.weapons.length !== 38) fail(`gear-bases.json: expected all 38 weapons (2024), found ${bases.weapons.length}`)
if (bases.armor.length !== 13) fail(`gear-bases.json: expected all 13 armors (2024), found ${bases.armor.length}`)
// Every gear row rolls at least one base, and every base is in gear-bases.json.
const baseIds = [...bases.weapons.map((w) => w.id), ...bases.armor.map((a) => a.id)]
for (const g of lootItems.gear) {
  if (!g.bases?.length) fail(`loot-items.json gear "${g.id}": no bases`)
  for (const b of g.bases ?? []) if (!baseIds.includes(b)) fail(`loot-items.json gear "${g.id}": unknown base "${b}"`)
}
// Every base can drop: it's in at least one gear row (so a class can't be left out).
for (const b of baseIds) if (!lootItems.gear.some((g) => g.bases.includes(b))) fail(`gear-bases.json "${b}": in no gear row, so it can never drop`)
for (const r of relicData.relics as { id: string; base?: string }[]) {
  if (r.base && !baseIds.includes(r.base)) fail(`relics.json "${r.id}": unknown base "${r.base}"`)
}
for (const id of rarityIds) if (!lootItems.wondrous[id]?.length) fail(`loot-items.json: no wondrous items for ${id}`)
for (const b of bossData.bosses) {
  if (!lootItems.trophies.some((t) => t.bossId === b.id)) fail(`loot-items.json: no trophy for boss "${b.id}"`)
}
for (const t of lootItems.trophies) {
  if (!bossIds.has(t.bossId)) fail(`loot-items.json trophy "${t.id}": unknown boss "${t.bossId}"`)
  if (!rarityIds.includes(t.rarity)) fail(`loot-items.json trophy "${t.id}": unknown rarity "${t.rarity}"`)
}
const lootIds = new Set<string>()
for (const item of [...lootItems.consumables, ...lootItems.gear, ...Object.values(lootItems.wondrous).flat(), ...lootItems.trophies, ...relicData.relics]) {
  if (lootIds.has(item.id)) fail(`loot: id "${item.id}" is used twice`)
  lootIds.add(item.id)
}
for (const r of relicData.relics) {
  if (!r.dormant || !r.woken) fail(`relics.json "${r.id}": needs Dormant and Woken text`)
  for (const t of r.tags) if (!TAGS.includes(t)) fail(`relics.json "${r.id}": unknown tag "${t}"`)
}

// Lore check (bible: Content safety, Loot defaults). Every data file ships in
// the app, so campaign truths must stay out. Some words may appear only inside
// approved names players meet in play.
const lore = JSON.parse(readFileSync(new URL('./lore-allowlist.json', import.meta.url), 'utf8').replace(/^﻿/, '')) as {
  bannedEverywhere: string[]
  bannedExceptNames: string[]
  approvedNames: string[]
  approvedIds: string[]
}
const approved = [...lore.approvedNames, ...lore.approvedIds].sort((a, b) => b.length - a.length)
// lore-deck.json is skipped: the DM's lore deck ships in the app on purpose
// (bible: Lore moments), and src/lore/deck.test.ts checks its banned terms.
for (const file of readdirSync(new URL('../src/data/', import.meta.url)).filter((f) => f.endsWith('.json') && f !== 'lore-deck.json')) {
  const text = readFileSync(new URL(`../src/data/${file}`, import.meta.url), 'utf8')
  for (const word of lore.bannedEverywhere) {
    if (text.toLowerCase().includes(word)) fail(`${file}: mentions "${word}", which must never ship in the app (Content safety)`)
  }
  let scrubbed = text
  for (const name of approved) scrubbed = scrubbed.split(name).join('')
  for (const word of lore.bannedExceptNames) {
    for (const line of scrubbed.split('\n')) {
      if (line.toLowerCase().includes(word)) {
        fail(`${file}: "${word}" appears outside an approved name (scripts/lore-allowlist.json): ${line.trim().slice(0, 120)}`)
      }
    }
  }
}

// Closing Ring and Closing Ring II need ring settings the app can draw from.
const pressureData = load<{ id: string; ring?: Record<string, unknown> }>('pressures.json')
for (const id of ['closing-ring', 'closing-ring-2']) {
  const ring = pressureData.find((p) => p.id === id)?.ring
  if (!ring) {
    fail(`pressures.json: ${id} needs a "ring" block`)
    continue
  }
  for (const key of ['everyRounds', 'startSquares', 'growSquares']) {
    if (!Number.isInteger(ring[key]) || (ring[key] as number) < 1) fail(`pressures.json: ${id} ring.${key} must be a whole number of at least 1`)
  }
  if (!Number.isInteger(ring.safeCentreSquares) || (ring.safeCentreSquares as number) < 0) {
    fail(`pressures.json: ${id} ring.safeCentreSquares must be 0 or more`)
  }
  if (typeof ring.damageType !== 'string' || !ring.damageType) fail(`pressures.json: ${id} ring.damageType is missing`)
  if (typeof ring.hazardText !== 'string' || !ring.hazardText.includes('{damage}')) {
    fail(`pressures.json: ${id} ring.hazardText must say what the hazard does, with {damage}`)
  }
}

// firestore.rules carries a generated copy of upgrade prices and track caps.
const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
if (withGeneratedBlock(rulesText) !== rulesText) {
  fail('firestore.rules is out of date with upgrades.json or stat-tracks.json. Run: npm run sync-rules')
}

if (errors.length) {
  console.error(`Found ${errors.length} problem(s) in the data files:\n`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}

console.log(
  `Data OK: ${boons.length} boons, ${evolutions.length} evolutions, ${combinations.length} combinations, ${hiddenBoons.length} hidden boons, ${enemies.creatures.length} creatures, ${bossData.bosses.length} bosses, ${lootIds.size} loot items and relics.`,
)
