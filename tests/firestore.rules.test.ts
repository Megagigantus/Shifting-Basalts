// Proves firestore.rules keeps the app invite-only.
// Runs against a local Firestore emulator with a fake "demo-" project,
// so it never touches the real database. Run with: npm run test:rules
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  FieldPath,
  runTransaction,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  type DocumentData,
} from 'firebase/firestore'
import { arrivalsFromChanges, EMPTY_QUEUE, inAudience, reduceQueue, type QueueState } from '../src/moments/queue'
import type { Moment } from '../src/moments/types'

const DM = 'dm@example.com'
const PLAYER = 'player@example.com'
const OTHER_PLAYER = 'other@example.com'
const STRANGER = 'stranger@example.com'

let env: RulesTestEnvironment

/** A signed-in Google user with the given email. */
function as(email: string, emailVerified = true) {
  return env
    .authenticatedContext(`uid-${email}`, { email, email_verified: emailVerified })
    .firestore()
}

beforeAll(async () => {
  setLogLevel('error')
  env = await initializeTestEnvironment({
    projectId: 'demo-shifting-basalts',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})

afterAll(async () => {
  await env.cleanup()
})

// Fresh sample data before every test, written with the rules switched off.
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'invites', DM), { role: 'dm' })
    await setDoc(doc(db, 'invites', PLAYER), { role: 'player' })
    await setDoc(doc(db, 'invites', OTHER_PLAYER), { role: 'player' })
    await setDoc(doc(db, 'characters', 'c1'), { name: 'Test Character' })
    await setDoc(doc(db, 'runs', 'r1'), { floor: 1 })
    await setDoc(doc(db, 'runs', 'r1', 'players', 'c1'), { slots: [] })
    await setDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current'), { hiddenCondition: 3 })
    await setDoc(doc(db, 'runHistory', 'h1'), { result: 'extracted' })
    await setDoc(doc(db, 'runHistory', 'h1', 'dmNotes', 'main'), { text: 'Secret DM note' })
  })
})

const sharedDocs = [
  ['characters', 'c1'],
  ['runs', 'r1'],
  ['runs', 'r1', 'players', 'c1'],
  ['runHistory', 'h1'],
] as const

describe('signed out', () => {
  it('can read nothing', async () => {
    const db = env.unauthenticatedContext().firestore()
    for (const path of sharedDocs) await assertFails(getDoc(doc(db, ...(path as [string, string]))))
    await assertFails(getDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current')))
    await assertFails(getDoc(doc(db, 'invites', DM)))
  })
})

describe('signed in but not invited', () => {
  it('can read nothing', async () => {
    const db = as(STRANGER)
    for (const path of sharedDocs) await assertFails(getDoc(doc(db, ...(path as [string, string]))))
    await assertFails(getDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current')))
    await assertFails(getDoc(doc(db, 'invites', DM)))
  })

  it('can check its own (missing) invite', async () => {
    await assertSucceeds(getDoc(doc(as(STRANGER), 'invites', STRANGER)))
  })

  it('cannot invite itself', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'invites', STRANGER), { role: 'player' }))
    await assertFails(setDoc(doc(as(STRANGER), 'invites', STRANGER), { role: 'dm' }))
  })

  it('cannot write data', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'characters', 'c2'), { name: 'Intruder' }))
  })
})

describe('invited email that Google has not verified', () => {
  it('is treated as not invited', async () => {
    const db = as(DM, false)
    await assertFails(getDoc(doc(db, 'characters', 'c1')))
    await assertFails(getDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current')))
  })
})

describe('invited player', () => {
  it('can read shared data', async () => {
    const db = as(PLAYER)
    for (const path of sharedDocs) await assertSucceeds(getDoc(doc(db, ...(path as [string, string]))))
  })

  it('can never read DM-only data', async () => {
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'r1', 'dmOnly', 'current')))
  })

  it('can read its own invite but not anyone else\'s', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'invites', PLAYER)))
    await assertFails(getDoc(doc(as(PLAYER), 'invites', DM)))
    await assertFails(getDoc(doc(as(PLAYER), 'invites', OTHER_PLAYER)))
  })

  it('cannot promote itself, invite others or remove anyone', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'invites', PLAYER), { role: 'dm' }))
    await assertFails(setDoc(doc(as(PLAYER), 'invites', STRANGER), { role: 'player' }))
    await assertFails(deleteDoc(doc(as(PLAYER), 'invites', OTHER_PLAYER)))
  })

  it('cannot write shared or DM-only data (yet)', async () => {
    const db = as(PLAYER)
    await assertFails(setDoc(doc(db, 'characters', 'c1'), { name: 'Edited' }))
    await assertFails(setDoc(doc(db, 'runs', 'r1'), { floor: 5 }))
    await assertFails(setDoc(doc(db, 'runs', 'r1', 'players', 'c1'), { slots: ['x'] }))
    await assertFails(setDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current'), { hiddenCondition: 1 }))
  })
})

describe('DM', () => {
  it('can read and write everything, including DM-only data', async () => {
    const db = as(DM)
    for (const path of sharedDocs) await assertSucceeds(getDoc(doc(db, ...(path as [string, string]))))
    await assertSucceeds(getDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current')))
    await assertSucceeds(setDoc(doc(db, 'characters', 'c2'), { name: 'New' }))
    await assertSucceeds(setDoc(doc(db, 'runs', 'r1'), { floor: 2 }))
    await assertSucceeds(setDoc(doc(db, 'runs', 'r1', 'players', 'c1'), { slots: [] }))
    await assertSucceeds(setDoc(doc(db, 'runs', 'r1', 'dmOnly', 'current'), { hiddenCondition: 7 }))
    await assertSucceeds(setDoc(doc(db, 'runHistory', 'h2'), { result: 'wipe' }))
  })

  it('still matches when Google reports the email with capitals', async () => {
    await assertSucceeds(getDoc(doc(as('DM@Example.com'), 'runs', 'r1', 'dmOnly', 'current')))
  })

  it('can invite and remove players', async () => {
    const db = as(DM)
    await assertSucceeds(setDoc(doc(db, 'invites', STRANGER), { role: 'player' }))
    await assertSucceeds(deleteDoc(doc(db, 'invites', OTHER_PLAYER)))
    await assertSucceeds(getDoc(doc(db, 'invites', PLAYER)))
  })

  it('cannot save an invite with a bad role or a capitalised email', async () => {
    const db = as(DM)
    await assertFails(setDoc(doc(db, 'invites', STRANGER), { role: 'admin' }))
    await assertFails(setDoc(doc(db, 'invites', 'Stranger@Example.com'), { role: 'player' }))
  })

  it('cannot delete its own invite and get locked out', async () => {
    await assertFails(deleteDoc(doc(as(DM), 'invites', DM)))
  })

  it('cannot write to collections the rules do not mention', async () => {
    await assertFails(setDoc(doc(as(DM), 'somethingElse', 'x'), { a: 1 }))
  })
})

// ---------------------------------------------------------------------------
// Players spending their own Devotions and Quantum Basalts (Phase 2).
// A level 7 character's tier cap is 15 Devotions per track.

const OWNED = 'owned'
const OTHERS = 'others'

async function seedCharacters(owned: DocumentData = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'characters', OWNED), {
      name: 'Owned',
      level: 7,
      playerEmail: PLAYER,
      bankedDevotions: 10,
      trackDevotions: { 'max-hp': 2 },
      bankedQuantumBasalts: 50,
      upgrades: { reroll: 1, 'starting-boon': 1 },
      ...owned,
    })
    await setDoc(doc(db, 'characters', OTHERS), {
      name: 'Someone else',
      level: 7,
      playerEmail: OTHER_PLAYER,
      bankedDevotions: 10,
      trackDevotions: {},
      bankedQuantumBasalts: 50,
      upgrades: {},
    })
  })
}

const now = serverTimestamp

describe('player spending Devotions', () => {
  beforeEach(() => seedCharacters())
  const owned = () => doc(as(PLAYER), 'characters', OWNED)

  it('can invest in an existing or a new track, paying exactly from the bank', async () => {
    await assertSucceeds(updateDoc(owned(), { 'trackDevotions.max-hp': 5, bankedDevotions: 7, updatedAt: now() }))
    await assertSucceeds(updateDoc(owned(), { 'trackDevotions.speed': 1, bankedDevotions: 6, updatedAt: now() }))
  })

  it('must pay exactly what it invests', async () => {
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 5, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 5, bankedDevotions: 8, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { bankedDevotions: 100, updatedAt: now() }))
  })

  it('cannot overspend the bank', async () => {
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 14, bankedDevotions: -2, updatedAt: now() }))
  })

  it('stays within the tier cap for its level', async () => {
    await seedCharacters({ bankedDevotions: 20, trackDevotions: { 'max-hp': 14 } })
    await assertSucceeds(updateDoc(owned(), { 'trackDevotions.max-hp': 15, bankedDevotions: 19, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 16, bankedDevotions: 18, updatedAt: now() }))
  })

  it('cannot refund, touch two tracks at once, or invent a track', async () => {
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 1, bankedDevotions: 11, updatedAt: now() }))
    await assertFails(
      updateDoc(owned(), { 'trackDevotions.max-hp': 3, 'trackDevotions.speed': 1, bankedDevotions: 8, updatedAt: now() }),
    )
    await assertFails(updateDoc(owned(), { 'trackDevotions.flying': 1, bankedDevotions: 9, updatedAt: now() }))
  })

  it('must stamp the server time', async () => {
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 3, bankedDevotions: 9, updatedAt: new Date(0) }))
  })

  it('cannot spend while the character is in a run', async () => {
    await seedCharacters({ activeRunId: 'run-1' })
    await assertFails(updateDoc(owned(), { 'trackDevotions.max-hp': 5, bankedDevotions: 7, updatedAt: now() }))
  })
})

describe('Pressure wishes', () => {
  beforeEach(() => seedCharacters())

  it('a player sets wishes for their own character only; everyone invited can read them', async () => {
    const ref = doc(as(PLAYER), 'pressureWishes', OWNED)
    await assertSucceeds(setDoc(ref, { pressures: ['brittle-ground', 'narrow-seam'], updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(DM), 'pressureWishes', OWNED)))
    await assertFails(setDoc(doc(as(PLAYER), 'pressureWishes', OTHERS), { pressures: ['narrow-seam'], updatedAt: now() }))
    await assertFails(setDoc(ref, { pressures: 'narrow-seam', updatedAt: now() }))
    await assertFails(setDoc(ref, { pressures: [], weight: 3, updatedAt: now() }))
    await assertFails(setDoc(ref, { pressures: [], updatedAt: new Date(0) }))
    await assertFails(getDoc(doc(as(STRANGER), 'pressureWishes', OWNED)))
  })
})

describe('player buying upgrades', () => {
  beforeEach(() => seedCharacters())
  const owned = () => doc(as(PLAYER), 'characters', OWNED)

  it('can buy the next rank at exactly its price', async () => {
    await assertSucceeds(updateDoc(owned(), { 'upgrades.reroll': 2, bankedQuantumBasalts: 30, updatedAt: now() }))
    await assertSucceeds(updateDoc(owned(), { 'upgrades.forge': 1, bankedQuantumBasalts: 0, updatedAt: now() }))
  })

  it('can buy upgrades late in the list (the check stays under the rules work limit)', async () => {
    await assertSucceeds(updateDoc(owned(), { 'upgrades.quick-return': 1, bankedQuantumBasalts: 40, updatedAt: now() }))
  })

  it('cannot pay the wrong price, skip ranks or go past the max', async () => {
    await assertFails(updateDoc(owned(), { 'upgrades.reroll': 2, bankedQuantumBasalts: 49, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { 'upgrades.reroll': 3, bankedQuantumBasalts: 15, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { 'upgrades.starting-boon': 2, bankedQuantumBasalts: 35, updatedAt: now() }))
  })

  it('cannot afford more than its bank, or invent an upgrade', async () => {
    await assertFails(updateDoc(owned(), { 'upgrades.extra-boon-slot': 1, bankedQuantumBasalts: -10, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { 'upgrades.free-stuff': 1, bankedQuantumBasalts: 50, updatedAt: now() }))
  })

  it('cannot buy two upgrades at once or refund', async () => {
    await assertFails(
      updateDoc(owned(), { 'upgrades.forge': 1, 'upgrades.reroll': 2, bankedQuantumBasalts: 0, updatedAt: now() }),
    )
    await assertFails(updateDoc(owned(), { 'upgrades.reroll': 0, bankedQuantumBasalts: 60, updatedAt: now() }))
  })

  it('cannot buy while the character is in a run', async () => {
    await seedCharacters({ activeRunId: 'run-1' })
    await assertFails(updateDoc(owned(), { 'upgrades.reroll': 2, bankedQuantumBasalts: 30, updatedAt: now() }))
  })

  it('can buy full-clear rewards only after a survived full clear', async () => {
    await assertFails(updateDoc(owned(), { 'upgrades.lost-and-found': 1, bankedQuantumBasalts: 20, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { fullClears: 1, updatedAt: now() }))
    await seedCharacters({ fullClears: 1 })
    await assertSucceeds(updateDoc(owned(), { 'upgrades.lost-and-found': 1, bankedQuantumBasalts: 20, updatedAt: now() }))
  })
})

describe('players and characters', () => {
  beforeEach(() => seedCharacters())

  it('cannot change their own profile, banks or anything else', async () => {
    const owned = doc(as(PLAYER), 'characters', OWNED)
    await assertFails(updateDoc(owned, { level: 20, updatedAt: now() }))
    await assertFails(updateDoc(owned, { playerEmail: OTHER_PLAYER, updatedAt: now() }))
    await assertFails(updateDoc(owned, { bankedQuantumBasalts: 999, updatedAt: now() }))
    await assertFails(updateDoc(owned, { lockoutDays: 0, updatedAt: now() }))
  })

  it('cannot spend from someone else\'s character', async () => {
    const theirs = doc(as(PLAYER), 'characters', OTHERS)
    await assertFails(updateDoc(theirs, { 'trackDevotions.max-hp': 1, bankedDevotions: 9, updatedAt: now() }))
    await assertFails(updateDoc(theirs, { 'upgrades.forge': 1, bankedQuantumBasalts: 20, updatedAt: now() }))
  })

  it('cannot create or delete characters', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'characters', 'new'), { name: 'Mine', playerEmail: PLAYER }))
    await assertFails(deleteDoc(doc(as(PLAYER), 'characters', OWNED)))
  })

  it('a stranger with a matching playerEmail but no invite gets nothing', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'characters', OTHERS), { playerEmail: STRANGER }))
    await assertFails(
      updateDoc(doc(as(STRANGER), 'characters', OTHERS), { 'upgrades.forge': 1, bankedQuantumBasalts: 20, updatedAt: now() }),
    )
  })

  it('the DM can still correct anything, including refunds', async () => {
    const asDM = doc(as(DM), 'characters', OWNED)
    await assertSucceeds(updateDoc(asDM, { 'trackDevotions.max-hp': 0, bankedDevotions: 12 }))
    await assertSucceeds(updateDoc(asDM, { 'upgrades.reroll': 0, bankedQuantumBasalts: 60, level: 8 }))
  })
})

describe('the app\'s own save path (transaction with field paths)', () => {
  beforeEach(() => seedCharacters())

  it('a player\'s Devotion spend and upgrade purchase go through exactly as the app writes them', async () => {
    const db = as(PLAYER)
    const ref = doc(db, 'characters', OWNED)
    await assertSucceeds(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref)
        const banked = snap.data()!.bankedDevotions
        const invested = snap.data()!.trackDevotions['max-hp']
        tx.update(ref, new FieldPath('trackDevotions', 'max-hp'), invested + 3, 'bankedDevotions', banked - 3, 'updatedAt', serverTimestamp())
      }),
    )
    await assertSucceeds(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(ref)
        tx.update(ref, new FieldPath('upgrades', 'extra-boon-slot'), 1, 'bankedQuantumBasalts', snap.data()!.bankedQuantumBasalts - 40, 'updatedAt', serverTimestamp())
      }),
    )
  })
})

describe('player draft choices', () => {
  beforeEach(async () => {
    await seedCharacters()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'runs', 'live'), { status: 'active', characterIds: [OWNED, OTHERS] })
      await setDoc(doc(db, 'runs', 'over'), { status: 'extracted', characterIds: [OWNED] })
      await setDoc(doc(db, 'runs', 'without'), { status: 'active', characterIds: [OTHERS] })
    })
  })
  const choice = (extra: DocumentData = {}) => ({ action: 'take', index: 1, replaceSlot: null, draftKey: '1-1-1-0', createdAt: now(), ...extra })

  it('a player can send, change and cancel a choice for their own character', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'choices', OWNED)
    await assertSucceeds(setDoc(ref, choice()))
    await assertSucceeds(setDoc(ref, { action: 'pass', draftKey: '1-1-1-0', createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'hidden', hiddenBoonId: 'trapwise', draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'forge', forgeKind: 'level', slotIndex: 0, draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'forge', forgeKind: 'combine', combinationId: 'super-normal', draftKey: null, createdAt: now() }))
    await assertSucceeds(deleteDoc(ref))
  })

  it('a player cannot choose for someone else\'s character', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'choices', OTHERS), choice()))
  })

  it('only for an active run their character is in', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'choices', OWNED), choice()))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'without', 'choices', OWNED), choice()))
  })

  it('cannot add extra fields, invent actions, fake the time or set the error', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'choices', OWNED)
    await assertFails(setDoc(ref, choice({ error: 'nope' })))
    await assertFails(setDoc(ref, choice({ quantumBasalts: 999 })))
    await assertFails(setDoc(ref, choice({ action: 'win' })))
    await assertFails(setDoc(ref, choice({ createdAt: new Date(0) })))
  })

  it('players still cannot write run or player state directly', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'players', OWNED), { slots: [] }))
  })

  it('strangers get nothing; the DM can write choices and errors', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'runs', 'live', 'choices', OWNED), choice()))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'choices', OWNED)))
    await assertSucceeds(setDoc(doc(as(DM), 'runs', 'live', 'choices', OWNED), { action: 'pass', error: 'stale' }))
  })
})

describe('character builds', () => {
  const owned = () => doc(as(PLAYER), 'characters', OWNED)
  beforeEach(() => seedCharacters({ classId: 'fighter', classLevel: 7, subclass: '' }))
  const build = (extra: Record<string, unknown> = {}) => ({
    classId: 'fighter',
    subclass: 'Champion',
    classLevel: 6,
    secondClassId: 'wizard',
    secondClassLevel: 3,
    secondSubclass: 'Evoker',
    classOrders: {},
    extraWeapons: ['rapier'],
    extraArmor: [],
    masteries: ['longsword', 'greatsword'],
    homebrewTags: { primary: [], secondary: [] },
    level: 9,
    updatedAt: now(),
    ...extra,
  })

  it('a player can save their own build between runs, with level the total of both classes', async () => {
    await assertSucceeds(updateDoc(owned(), build()))
    await assertSucceeds(updateDoc(owned(), build({ secondClassId: '', secondClassLevel: 0, secondSubclass: '', level: 6 })))
  })

  it('rejects a wrong total, a run in progress, someone else\'s character or other fields', async () => {
    await assertFails(updateDoc(owned(), build({ level: 12 })))
    await assertFails(updateDoc(owned(), build({ bankedQuantumBasalts: 999 })))
    await assertFails(updateDoc(doc(as(PLAYER), 'characters', OTHERS), build()))
    await seedCharacters({ activeRunId: 'run-1' })
    await assertFails(updateDoc(owned(), build()))
  })
})

describe('Banish list and Attunement tag', () => {
  const owned = () => doc(as(PLAYER), 'characters', OWNED)
  beforeEach(() =>
    seedCharacters({ upgrades: { banish: 2, attunement: 1 }, banished: [], banishHistory: ['hardy', 'honed', 'fleet-foot'], attuneTag: null }),
  )

  it('a player can set a Banish list up to their rank, from boons they banished at a draft', async () => {
    await assertSucceeds(updateDoc(owned(), { banished: ['hardy', 'honed'], updatedAt: now() }))
    await assertSucceeds(updateDoc(owned(), { banished: [], updatedAt: now() }))
  })

  it('refuses a boon never banished from a draft, but keeps what is already listed', async () => {
    await assertFails(updateDoc(owned(), { banished: ['steady-will'], updatedAt: now() }))
    await seedCharacters({ upgrades: { banish: 2 }, banished: ['steady-will'], banishHistory: ['hardy'] })
    await assertSucceeds(updateDoc(owned(), { banished: ['steady-will', 'hardy'], updatedAt: now() }))
    await seedCharacters({ upgrades: { banish: 2 }, banished: [] })
    await assertFails(updateDoc(owned(), { banished: ['hardy'], updatedAt: now() }))
  })

  it('refuses a list that is too long, repeats, or names unknown boons', async () => {
    await assertFails(updateDoc(owned(), { banished: ['hardy', 'honed', 'fleet-foot'], updatedAt: now() }))
    await assertFails(updateDoc(owned(), { banished: ['hardy', 'hardy'], updatedAt: now() }))
    await assertFails(updateDoc(owned(), { banished: ['not-a-boon'], updatedAt: now() }))
  })

  it('a player without Banish can\'t banish anything', async () => {
    await seedCharacters({ upgrades: {}, banished: [] })
    await assertFails(updateDoc(owned(), { banished: ['hardy'], updatedAt: now() }))
  })

  it('a player can set or clear their Attunement tag, only with the upgrade', async () => {
    await assertSucceeds(updateDoc(owned(), { attuneTag: 'Guard', updatedAt: now() }))
    await assertSucceeds(updateDoc(owned(), { attuneTag: null, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { attuneTag: 'Dragons', updatedAt: now() }))
    await seedCharacters({ upgrades: {}, attuneTag: null })
    await assertFails(updateDoc(owned(), { attuneTag: 'Guard', updatedAt: now() }))
  })

  it('neither can change during a run', async () => {
    await seedCharacters({ upgrades: { banish: 2, attunement: 1 }, banished: [], activeRunId: 'live' })
    await assertFails(updateDoc(owned(), { banished: ['hardy'], updatedAt: now() }))
    await assertFails(updateDoc(owned(), { attuneTag: 'Guard', updatedAt: now() }))
  })

  it('can\'t be combined with other changes, or done for someone else', async () => {
    await assertFails(updateDoc(owned(), { banished: ['hardy'], level: 20, updatedAt: now() }))
    await assertFails(updateDoc(doc(as(PLAYER), 'characters', OTHERS), { banished: [], updatedAt: now() }))
  })
})

describe('portrait and summon art', () => {
  const owned = () => doc(as(PLAYER), 'characters', OWNED)
  beforeEach(() => seedCharacters())

  it('a player can pick or clear their portrait and summon art, even during a run', async () => {
    await assertSucceeds(updateDoc(owned(), { portrait: 'portrait-07', summonArt: 'beast', updatedAt: now() }))
    await assertSucceeds(updateDoc(owned(), { portrait: '', summonArt: '', updatedAt: now() }))
    await seedCharacters({ activeRunId: 'live' })
    await assertSucceeds(updateDoc(owned(), { portrait: 'portrait-12', updatedAt: now() }))
  })

  it('only short file names, only their own character, and nothing else at the same time', async () => {
    await assertFails(updateDoc(owned(), { portrait: 'https://example.com/me.png', updatedAt: now() }))
    await assertFails(updateDoc(owned(), { portrait: 'Portrait 7', updatedAt: now() }))
    await assertFails(updateDoc(owned(), { portrait: 7, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { portrait: 'portrait-07', level: 20, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { portrait: 'portrait-07', updatedAt: new Date(0) }))
    await assertFails(updateDoc(doc(as(PLAYER), 'characters', OTHERS), { portrait: 'portrait-07', updatedAt: now() }))
  })
})

describe('private Hidden Sight hints and the DM-only room', () => {
  beforeEach(async () => {
    await seedCharacters()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'runs', 'live'), { status: 'active', characterIds: [OWNED, OTHERS], roomView: { floor: 1 } })
      await setDoc(doc(db, 'runs', 'live', 'private', OWNED), { hints: [{ floor: 1, room: 1, hint: 'Stand your ground.' }] })
      await setDoc(doc(db, 'runs', 'live', 'private', OTHERS), { hints: [] })
      await setDoc(doc(db, 'runs', 'live', 'dmOnly', 'room'), { floorPlan: ['combat'], room: { condition: 18 } })
    })
  })

  it('a player can read their own hints, but not anyone else\'s, and can\'t write them', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'live', 'private', OWNED)))
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'live', 'private', OTHERS)))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'private', OWNED), { hints: [] }))
  })

  it('players read the room view but never the DM-only room; the DM reads both', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'live')))
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'live', 'dmOnly', 'room')))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'dmOnly', 'room')))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'private', OWNED)))
  })

  it('a player can ask to use Hidden Sight', async () => {
    await assertSucceeds(
      setDoc(doc(as(PLAYER), 'runs', 'live', 'choices', OWNED), { action: 'hiddenSight', draftKey: null, createdAt: now() }),
    )
  })
})

describe('Thils\'s Vault and loot requests', () => {
  beforeEach(async () => {
    await seedCharacters()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'runs', 'live'), { status: 'active', characterIds: [OWNED, OTHERS] })
      await setDoc(doc(db, 'runs', 'over'), { status: 'extracted', characterIds: [OWNED] })
    })
  })

  it('a player can spend their own slot recovery points', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'choices', OWNED)
    await assertSucceeds(
      setDoc(ref, { action: 'recover', recoveryTrack: 'spell-slot-recovery', presetId: 'slot-3', draftKey: null, createdAt: now() }),
    )
    await assertSucceeds(setDoc(ref, { action: 'payoffSpend', boonId: 'leyline-surge', draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'payoffRefund', boonId: 'leyline-surge', draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'fortuneUse', draftKey: null, createdAt: now() }))
    await assertFails(
      setDoc(doc(as(PLAYER), 'runs', 'live', 'choices', OTHERS), {
        action: 'payoffSpend',
        boonId: 'leyline-surge',
        draftKey: null,
        createdAt: now(),
      }),
    )
    await assertFails(
      setDoc(ref, {
        action: 'recover',
        recoveryTrack: 'spell-slot-recovery',
        presetId: 'slot-3',
        points: 99,
        draftKey: null,
        createdAt: now(),
      }),
    )
    await assertFails(setDoc(ref, { action: 'surge', draftKey: null, createdAt: now() }))
  })

  it('a player can send their own Reprieve choice, and nothing extra', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'choices', OWNED)
    await assertSucceeds(setDoc(ref, { action: 'reprieveRest', draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'reprieveReflect', slotIndex: 0, draftKey: null, createdAt: now() }))
    await assertSucceeds(setDoc(ref, { action: 'reprieveBasalts', draftKey: null, createdAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'choices', OTHERS), { action: 'reprieveRest', draftKey: null, createdAt: now() }))
    await assertFails(setDoc(ref, { action: 'reprieveBasalts', basalts: 50, draftKey: null, createdAt: now() }))
    await assertFails(setDoc(ref, { action: 'reprieveNap', draftKey: null, createdAt: now() }))
  })

  it('a player can take a relic for their own character', async () => {
    const choiceRef = (id: string) => doc(as(PLAYER), 'runs', 'live', 'choices', id)
    await assertSucceeds(setDoc(choiceRef(OWNED), { action: 'relic', relicId: 'breakers-wraps', draftKey: null, createdAt: now() }))
    await assertFails(setDoc(choiceRef(OTHERS), { action: 'relic', relicId: 'breakers-wraps', draftKey: null, createdAt: now() }))
  })

  it('a player can pass the Vault for their own character', async () => {
    const choiceRef = (id: string) => doc(as(PLAYER), 'runs', 'live', 'choices', id)
    await assertSucceeds(setDoc(choiceRef(OWNED), { action: 'relicPass', draftKey: null, createdAt: now() }))
    await assertFails(setDoc(choiceRef(OTHERS), { action: 'relicPass', draftKey: null, createdAt: now() }))
  })

  it('a player can send a Shrine to Thils offering for their own character, and not for another', async () => {
    const choiceRef = (id: string) => doc(as(PLAYER), 'runs', 'live', 'choices', id)
    await assertSucceeds(
      setDoc(choiceRef(OWNED), {
        action: 'shrineOffering',
        trinketUid: 'L1',
        targetUid: 'L2',
        draftKey: null,
        createdAt: now(),
      }),
    )
    await assertFails(
      setDoc(choiceRef(OTHERS), {
        action: 'shrineOffering',
        trinketUid: 'L1',
        targetUid: 'L2',
        draftKey: null,
        createdAt: now(),
      }),
    )
  })

  it('a player can ask to wake a Dormant relic at a Shrine to Thils for their own character, and not for another', async () => {
    const choiceRef = (id: string) => doc(as(PLAYER), 'runs', 'live', 'choices', id)
    await assertSucceeds(
      setDoc(choiceRef(OWNED), {
        action: 'wakeRelic',
        relicId: 'breakers-wraps',
        draftKey: null,
        createdAt: now(),
      }),
    )
    await assertFails(
      setDoc(choiceRef(OTHERS), {
        action: 'wakeRelic',
        relicId: 'breakers-wraps',
        draftKey: null,
        createdAt: now(),
      }),
    )
  })

  it('a player can set and clear their own loot requests, and everyone invited can read them', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'requests', OWNED)
    await assertSucceeds(setDoc(ref, { uids: ['L1', 'L4'], updatedAt: now() }))
    await assertSucceeds(setDoc(ref, { uids: ['L1'], done: true, updatedAt: now() }))
    await assertSucceeds(setDoc(ref, { uids: [], updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'requests', OWNED)))
    await assertSucceeds(deleteDoc(ref))
  })

  it('a player can move their own battle map token, and everyone invited can see it', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'tokens', OWNED)
    await assertSucceeds(setDoc(ref, { x: 3, y: 9, roomKey: '1-2', updatedAt: now() }))
    await assertSucceeds(setDoc(ref, { x: 0, y: 13, roomKey: '1-2', updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(OTHER_PLAYER), 'runs', 'live', 'tokens', OWNED)))
    await assertSucceeds(setDoc(doc(as(DM), 'runs', 'live', 'tokens', OWNED), { x: 5, y: 5, roomKey: '1-2', updatedAt: now() }))
    await assertSucceeds(deleteDoc(ref))
  })

  it('a player can move their summon\'s token too, on the grid', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'tokens', OWNED)
    await assertSucceeds(setDoc(ref, { x: 3, y: 9, sx: 4, sy: 9, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 3, y: 9, sx: 14, sy: 9, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 3, y: 9, sx: 'near', sy: 9, roomKey: '1-2', updatedAt: now() }))
  })

  it('a token is only a square on the grid, for their own character, in an active run', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'tokens', OWNED)
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'tokens', OTHERS), { x: 1, y: 1, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'tokens', OWNED), { x: 1, y: 1, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 14, y: 1, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: -1, y: 1, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 1.5, y: 1, roomKey: '1-2', updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 1, y: 1, roomKey: '1-2', hp: 99, updatedAt: now() }))
    await assertFails(setDoc(ref, { x: 1, y: 1, roomKey: '1-2', updatedAt: new Date(0) }))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'tokens', OWNED)))
  })

  it('requests are only a list of ids, for their own character, in an active run', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'requests', OWNED)
    await assertFails(setDoc(ref, { uids: ['L1'], assignedTo: OWNED, updatedAt: now() }))
    await assertFails(setDoc(ref, { uids: 'L1', updatedAt: now() }))
    await assertFails(setDoc(ref, { uids: ['L1'], done: 'yes', updatedAt: now() }))
    await assertFails(setDoc(ref, { uids: ['L1'], updatedAt: new Date(0) }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'requests', OTHERS), { uids: ['L1'], updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'requests', OTHERS), { uids: ['L1'], done: true, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'requests', OWNED), { uids: ['L1'], updatedAt: now() }))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'requests', OWNED)))
  })

  it('a player votes descend or extract for their own character; everyone invited sees the votes', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'votes', OWNED)
    await assertSucceeds(setDoc(ref, { vote: 'descend', floor: 2, updatedAt: now() }))
    await assertSucceeds(setDoc(ref, { vote: 'extract', floor: 2, updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'votes', OWNED)))
    await assertFails(setDoc(ref, { vote: 'stay', floor: 2, updatedAt: now() }))
    await assertFails(setDoc(ref, { vote: 'extract', floor: '2', updatedAt: now() }))
    await assertFails(setDoc(ref, { vote: 'extract', floor: 2, weight: 9, updatedAt: now() }))
    await assertFails(setDoc(ref, { vote: 'extract', floor: 2, updatedAt: new Date(0) }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'votes', OTHERS), { vote: 'extract', floor: 2, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'votes', OWNED), { vote: 'extract', floor: 2, updatedAt: now() }))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'votes', OWNED)))
  })

  it('a player pledges Basalts at the Reclamation Shrine for their own character; everyone invited sees pledges', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'pledges', OWNED)
    await assertSucceeds(setDoc(ref, { targetId: OTHERS, amount: 5, floor: 1, updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'pledges', OWNED)))
    await assertSucceeds(deleteDoc(ref))
    await assertFails(setDoc(ref, { targetId: OTHERS, amount: -1, floor: 1, updatedAt: now() }))
    await assertFails(setDoc(ref, { targetId: OTHERS, amount: 2.5, floor: 1, updatedAt: now() }))
    await assertFails(setDoc(ref, { targetId: OTHERS, amount: 5, floor: 1, paid: true, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'pledges', OTHERS), { targetId: OWNED, amount: 5, floor: 1, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'pledges', OWNED), { targetId: OTHERS, amount: 5, floor: 1, updatedAt: now() }))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'pledges', OWNED)))
  })
})

describe('player creating a character', () => {
  const newCharacter = (extra: Record<string, unknown> = {}) => ({
    name: 'New Hero',
    playerEmail: PLAYER,
    classId: 'fighter',
    subclass: '',
    level: 5,
    classLevel: 5,
    secondClassId: '',
    secondClassLevel: 0,
    secondSubclass: '',
    classOrders: {},
    extraWeapons: [],
    extraArmor: [],
    masteries: [],
    homebrewTags: { primary: [], secondary: [] },
    casterType: 'none',
    hasSummon: false,
    attackStyle: 'melee',
    favoredTags: [],
    portrait: '',
    summonArt: '',
    bankedQuantumBasalts: 0,
    bankedDevotions: 0,
    trackDevotions: {},
    deepestFloor: 0,
    fullClears: 0,
    lockoutDays: 0,
    upgrades: {},
    banished: [],
    banishHistory: [],
    attuneTag: null,
    activeRunId: null,
    loot: [],
    echoes: { boons: [], evolutions: [], combinations: [], hidden: [] },
    createdAt: now(),
    updatedAt: now(),
    ...extra,
  })

  it('a player can create a valid character for themselves', async () => {
    await assertSucceeds(setDoc(doc(as(PLAYER), 'characters', 'new-hero'), newCharacter()))
  })

  it('a player cannot create one assigned to someone else or unassigned', async () => {
    await assertFails(setDoc(doc(as(PLAYER), 'characters', 'new-hero'), newCharacter({ playerEmail: OTHER_PLAYER })))
    await assertFails(setDoc(doc(as(PLAYER), 'characters', 'new-hero'), newCharacter({ playerEmail: '' })))
  })

  it('a player cannot start with any dungeon progress or rewards', async () => {
    const ref = doc(as(PLAYER), 'characters', 'new-hero')
    await assertFails(setDoc(ref, newCharacter({ bankedQuantumBasalts: 10 })))
    await assertFails(setDoc(ref, newCharacter({ bankedDevotions: 5 })))
    await assertFails(setDoc(ref, newCharacter({ trackDevotions: { 'max-hp': 1 } })))
    await assertFails(setDoc(ref, newCharacter({ upgrades: { reroll: 1 } })))
    await assertFails(setDoc(ref, newCharacter({ loot: [{ uid: 'L1' }] })))
    await assertFails(setDoc(ref, newCharacter({ echoes: { boons: ['hardy'], evolutions: [], combinations: [], hidden: [] } })))
    await assertFails(setDoc(ref, newCharacter({ fullClears: 1 })))
    await assertFails(setDoc(ref, newCharacter({ deepestFloor: 1 })))
    await assertFails(setDoc(ref, newCharacter({ lockoutDays: 1 })))
    await assertFails(setDoc(ref, newCharacter({ activeRunId: 'r1' })))
  })

  it('a player cannot add an unknown extra field or set favoredTags', async () => {
    const ref = doc(as(PLAYER), 'characters', 'new-hero')
    await assertFails(setDoc(ref, newCharacter({ extraField: 'nope' })))
    await assertFails(setDoc(ref, newCharacter({ favoredTags: ['Guard'] })))
  })

  it('a player cannot create with a mismatched level or a level over 20', async () => {
    const ref = doc(as(PLAYER), 'characters', 'new-hero')
    await assertFails(setDoc(ref, newCharacter({ level: 10, classLevel: 5 })))
    await assertFails(
      setDoc(ref, newCharacter({ secondClassId: 'wizard', classLevel: 5, secondClassLevel: 2, level: 8 })),
    )
    await assertFails(setDoc(ref, newCharacter({ level: 21, classLevel: 21 })))
  })

  it('a player can create a valid multiclass character', async () => {
    await assertSucceeds(
      setDoc(doc(as(PLAYER), 'characters', 'multi'), newCharacter({ secondClassId: 'wizard', classLevel: 5, secondClassLevel: 3, level: 8 })),
    )
  })

  it('a player cannot create with a blank name or an unknown caster type', async () => {
    const ref = doc(as(PLAYER), 'characters', 'new-hero')
    await assertFails(setDoc(ref, newCharacter({ name: '' })))
    await assertFails(setDoc(ref, newCharacter({ casterType: 'triple' })))
  })

  it('a player cannot delete their own character', async () => {
    await seedCharacters()
    await assertFails(deleteDoc(doc(as(PLAYER), 'characters', OWNED)))
  })

  it('the DM can still create any character', async () => {
    await assertSucceeds(setDoc(doc(as(DM), 'characters', 'dm-hero'), { name: 'DM Hero', playerEmail: '' }))
  })

  it('an uninvited stranger cannot create a character', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'characters', 'stranger-hero'), newCharacter({ playerEmail: STRANGER })))
  })
})

describe('moments', () => {
  const moment = (createdBy: string, extra: DocumentData = {}) => ({
    type: 'boonReveal',
    payload: { offers: {} },
    audience: { players: 'all', table: true },
    createdAt: now(),
    createdBy,
    status: 'playing',
    ...extra,
  })

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'runs', 'r1', 'moments', 'm1'), { ...moment(`uid-${DM}`), createdAt: new Date() })
    })
  })

  it('only the DM can create one, as playing, signed with their own id', async () => {
    await assertSucceeds(setDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm2'), moment(`uid-${DM}`)))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'r1', 'moments', 'm3'), moment(`uid-${PLAYER}`)))
    await assertFails(setDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm4'), moment('someone-else')))
    await assertFails(setDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm5'), moment(`uid-${DM}`, { status: 'done' })))
    await assertFails(setDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm6'), moment(`uid-${DM}`, { extra: 1 })))
  })

  it('invited players can read moments; strangers cannot', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'r1', 'moments', 'm1')))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'r1', 'moments', 'm1')))
  })

  it('the DM can skip, finish or delete one; players cannot, and nothing but status changes', async () => {
    await assertFails(updateDoc(doc(as(PLAYER), 'runs', 'r1', 'moments', 'm1'), { status: 'skipped' }))
    await assertFails(deleteDoc(doc(as(PLAYER), 'runs', 'r1', 'moments', 'm1')))
    await assertFails(updateDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm1'), { payload: { offers: { x: 1 } } }))
    await assertFails(updateDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm1'), { status: 'paused' }))
    await assertSucceeds(updateDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm1'), { status: 'skipped' }))
    await assertSucceeds(updateDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm1'), { status: 'done' }))
    await assertSucceeds(deleteDoc(doc(as(DM), 'runs', 'r1', 'moments', 'm1')))
  })
})

// The moment listener's query and the play queue together (mirrors
// useMomentQueue): moments already there when a screen starts listening never
// play, a new one does, one for someone else is ignored, a second one queues,
// and a skip reaches the screen.
describe('moment listener', () => {
  const newMoment = (players: 'all' | string[] = 'all') => ({
    type: 'boonReveal',
    payload: {},
    audience: { players, table: false },
    createdAt: now(),
    createdBy: `uid-${DM}`,
    status: 'playing',
  })
  const until = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50))
    expect(check()).toBe(true)
  }

  it('ignores old moments, plays new ones in order, and hears skips', async () => {
    const dm = as(DM)
    await setDoc(doc(dm, 'runs', 'r1', 'moments', 'old'), newMoment())

    let state: QueueState = EMPTY_QUEUE
    let first = true
    const viewer = { kind: 'player' as const, characterIds: ['c1'] }
    const q = query(collection(as(PLAYER), 'runs', 'r1', 'moments'), orderBy('createdAt', 'desc'), limit(20))
    const stop = onSnapshot(q, (snap) => {
      const changes = snap.docChanges().map((c) => {
        const data = c.doc.data({ serverTimestamps: 'estimate' })
        const moment = { id: c.doc.id, ...data, createdAtMs: data.createdAt?.toMillis() ?? null } as unknown as Moment
        return { type: c.type, moment }
      })
      for (const action of arrivalsFromChanges(changes, first, Date.now())) {
        if (action.type === 'arrive' && !inAudience(action.moment, viewer)) continue
        state = reduceQueue(state, action)
      }
      first = false
    })
    await until(() => !first)
    expect(state.current).toBeNull()

    await setDoc(doc(dm, 'runs', 'r1', 'moments', 'a'), newMoment())
    await until(() => state.current?.moment.id === 'a')
    await setDoc(doc(dm, 'runs', 'r1', 'moments', 'other'), newMoment(['c9']))
    await setDoc(doc(dm, 'runs', 'r1', 'moments', 'b'), newMoment())
    await until(() => state.waiting.length === 1)
    expect(state.waiting[0].id).toBe('b')

    await updateDoc(doc(dm, 'runs', 'r1', 'moments', 'a'), { status: 'skipped' })
    await until(() => state.current?.skipped === true)
    state = reduceQueue(state, { type: 'finish', id: 'a' })
    expect(state.current?.moment.id).toBe('b')
    stop()
  })
})

describe('lore moments', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'characters', 'c1'), { name: 'Test Character', playerEmail: PLAYER })
      await setDoc(doc(db, 'characters', 'c2'), { name: 'Other Character', playerEmail: OTHER_PLAYER })
      await setDoc(doc(db, 'runs', 'r1'), { floor: 1, status: 'active', characterIds: ['c1', 'c2'] })
      await setDoc(doc(db, 'loreCards', 'arr-welcome'), { title: 'Welcome', dmTruth: 'Campaign secret' })
      await setDoc(doc(db, 'loreGroups', 'g1'), { name: 'Arrival' })
      await setDoc(doc(db, 'loreSummary', 'main'), { groups: [{ id: 'g1', name: 'Arrival', count: 1 }] })
      await setDoc(doc(db, 'loreState', 'main'), { activeGroupId: 'g1' })
      await setDoc(doc(db, 'loreDispatches', 'd1'), { cardId: 'arr-welcome' })
      await setDoc(doc(db, 'runs', 'r1', 'loreQueue', 'q1'), { cardId: 'arr-welcome' })
      await setDoc(doc(db, 'runs', 'r1', 'loreReveal', 'c1'), { cardId: 'arr-welcome', title: 'Welcome' })
      await setDoc(doc(db, 'runs', 'r1', 'loreReveal', 'c2'), { cardId: 'arr-welcome', title: 'Welcome' })
      await setDoc(doc(db, 'loreNotes', PLAYER, 'notes', 'n1'), { cardId: 'arr-welcome', title: 'Welcome' })
      await setDoc(doc(db, 'loreNotes', OTHER_PLAYER, 'notes', 'n2'), { cardId: 'arr-welcome', title: 'Welcome' })
    })
  })

  it('a player cannot read loreCards, loreGroups, loreState, loreDispatches or the run\'s loreQueue', async () => {
    const db = as(PLAYER)
    await assertFails(getDoc(doc(db, 'loreCards', 'arr-welcome')))
    await assertFails(getDoc(doc(db, 'loreGroups', 'g1')))
    await assertFails(getDoc(doc(db, 'loreState', 'main')))
    await assertFails(getDoc(doc(db, 'loreDispatches', 'd1')))
    await assertFails(getDoc(doc(db, 'runs', 'r1', 'loreQueue', 'q1')))
  })

  it('the DM can read and write loreCards, loreState and loreQueue', async () => {
    const db = as(DM)
    await assertSucceeds(getDoc(doc(db, 'loreCards', 'arr-welcome')))
    await assertSucceeds(setDoc(doc(db, 'loreCards', 'arr-welcome'), { title: 'Updated', dmTruth: 'Secret' }))
    await assertSucceeds(getDoc(doc(db, 'loreState', 'main')))
    await assertSucceeds(setDoc(doc(db, 'loreState', 'main'), { activeGroupId: 'g2' }))
    await assertSucceeds(getDoc(doc(db, 'runs', 'r1', 'loreQueue', 'q1')))
    await assertSucceeds(setDoc(doc(db, 'runs', 'r1', 'loreQueue', 'q1'), { cardId: 'arr-welcome', order: 1 }))
  })

  it('a player can read their own character\'s reveal', async () => {
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'r1', 'loreReveal', 'c1')))
  })

  it('a player cannot read another player\'s reveal', async () => {
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'r1', 'loreReveal', 'c2')))
  })

  it('a player cannot read a reveal when the run is not active', async () => {
    await env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'runs', 'r1'), { status: 'done' }))
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'r1', 'loreReveal', 'c1')))
  })

  it('a player can read loreSummary; a player cannot write it', async () => {
    const db = as(PLAYER)
    await assertSucceeds(getDoc(doc(db, 'loreSummary', 'main')))
    await assertFails(setDoc(doc(db, 'loreSummary', 'main'), { groups: [] }))
  })

  it('a player can read their own loreNotes and not another player\'s', async () => {
    const db = as(PLAYER)
    await assertSucceeds(getDoc(doc(db, 'loreNotes', PLAYER, 'notes', 'n1')))
    await assertFails(getDoc(doc(db, 'loreNotes', OTHER_PLAYER, 'notes', 'n2')))
  })

  it('a player cannot write anything under lore paths', async () => {
    const db = as(PLAYER)
    await assertFails(setDoc(doc(db, 'loreCards', 'arr-welcome'), { title: 'Edited' }))
    await assertFails(setDoc(doc(db, 'loreSummary', 'main'), { groups: [] }))
    await assertFails(setDoc(doc(db, 'loreNotes', PLAYER, 'notes', 'n1'), { title: 'Edited' }))
    await assertFails(setDoc(doc(db, 'runs', 'r1', 'loreReveal', 'c1'), { title: 'Edited' }))
    await assertFails(setDoc(doc(db, 'runs', 'r1', 'loreQueue', 'q1'), { cardId: 'arr-welcome' }))
    await assertFails(setDoc(doc(db, 'loreDispatches', 'd1'), { cardId: 'arr-welcome' }))
  })

  it('players can read the run\'s pending Archive questions, but only the DM writes them', async () => {
    await assertSucceeds(
      setDoc(doc(as(DM), 'runs', 'r1', 'archive', 'pending'), { d1: { question: 'Who is Thils?', floor: 1, askedAtMs: 1 } }),
    )
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'r1', 'archive', 'pending')))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'r1', 'archive', 'pending'), { d2: { question: 'Hi', floor: 1 } }))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'r1', 'archive', 'pending')))
  })

  it('any invited player can read loreProgress counts, but only the DM writes them', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'loreProgress', OTHER_PLAYER), { count: 3 }))
    await assertSucceeds(getDoc(doc(as(PLAYER), 'loreProgress', OTHER_PLAYER)))
    await assertFails(setDoc(doc(as(PLAYER), 'loreProgress', PLAYER), { count: 99 }))
    await assertSucceeds(setDoc(doc(as(DM), 'loreProgress', PLAYER), { count: 1 }))
    await assertFails(getDoc(doc(as(STRANGER), 'loreProgress', OTHER_PLAYER)))
  })

  it('a signed-in user who is not invited cannot read loreSummary or loreNotes', async () => {
    const db = as(STRANGER)
    await assertFails(getDoc(doc(db, 'loreSummary', 'main')))
    await assertFails(getDoc(doc(db, 'loreNotes', PLAYER, 'notes', 'n1')))
    await assertFails(getDoc(doc(db, 'loreNotes', STRANGER, 'notes', 'n1')))
  })
})

describe('run history DM notes', () => {
  it('the DM can read and write them', async () => {
    const ref = doc(as(DM), 'runHistory', 'h1', 'dmNotes', 'main')
    await assertSucceeds(getDoc(ref))
    await assertSucceeds(setDoc(ref, { text: 'Updated note' }))
    await assertSucceeds(deleteDoc(ref))
  })

  it('a player cannot read or write them', async () => {
    const ref = doc(as(PLAYER), 'runHistory', 'h1', 'dmNotes', 'main')
    await assertFails(getDoc(ref))
    await assertFails(setDoc(ref, { text: 'Sneaky edit' }))
    await assertFails(deleteDoc(ref))
  })

  it('a stranger cannot read or write them', async () => {
    const ref = doc(as(STRANGER), 'runHistory', 'h1', 'dmNotes', 'main')
    await assertFails(getDoc(ref))
    await assertFails(setDoc(ref, { text: 'Intruder note' }))
    await assertFails(deleteDoc(ref))
  })
})

describe('player HP', () => {
  beforeEach(async () => {
    await seedCharacters()
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'runs', 'live'), { status: 'active', characterIds: [OWNED, OTHERS] })
      await setDoc(doc(db, 'runs', 'over'), { status: 'extracted', characterIds: [OWNED] })
      await setDoc(doc(db, 'runs', 'live', 'hp', OTHERS), { current: 30, updatedAt: new Date() })
      await setDoc(doc(db, 'runs', 'live', 'hpStatus', OTHERS), { status: 'bloodied', updatedAt: new Date() })
    })
  })

  it('a player can set baseMaxHp on their own character (in a run or not), with valid bounds; the DM can set any', async () => {
    const owned = () => doc(as(PLAYER), 'characters', OWNED)
    await assertSucceeds(updateDoc(owned(), { baseMaxHp: 45, updatedAt: now() }))
    await seedCharacters({ activeRunId: 'live' })
    await assertSucceeds(updateDoc(owned(), { baseMaxHp: 52, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { baseMaxHp: 0, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { baseMaxHp: 2001, updatedAt: now() }))
    await assertFails(updateDoc(owned(), { baseMaxHp: '45', updatedAt: now() }))
    await assertFails(updateDoc(owned(), { baseMaxHp: 45, level: 20, updatedAt: now() }))
    await assertFails(updateDoc(doc(as(PLAYER), 'characters', OTHERS), { baseMaxHp: 45, updatedAt: now() }))
    await assertSucceeds(updateDoc(doc(as(DM), 'characters', OWNED), { baseMaxHp: 60, updatedAt: now() }))
    await assertSucceeds(updateDoc(doc(as(DM), 'characters', OTHERS), { baseMaxHp: 70, updatedAt: now() }))
  })

  it('a player can create and update their own hp doc in a live run, and nothing invalid or elsewhere', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'hp', OWNED)
    await assertSucceeds(setDoc(ref, { current: 40, updatedAt: now() }))
    await assertSucceeds(setDoc(ref, { current: 25, updatedAt: now() }))
    await assertFails(setDoc(ref, { current: -1, updatedAt: now() }))
    await assertFails(setDoc(ref, { current: '25', updatedAt: now() }))
    await assertFails(setDoc(ref, { current: 25, extra: true, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'hp', OTHERS), { current: 10, updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'over', 'hp', OWNED), { current: 10, updatedAt: now() }))
  })

  it('a player can read their own hp doc but not another character\'s; the DM can read and write any', async () => {
    await assertSucceeds(setDoc(doc(as(DM), 'runs', 'live', 'hp', OWNED), { current: 40, updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'live', 'hp', OWNED)))
    await assertFails(getDoc(doc(as(PLAYER), 'runs', 'live', 'hp', OTHERS)))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'hp', OWNED)))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'hp', OTHERS)))
    await assertSucceeds(setDoc(doc(as(DM), 'runs', 'live', 'hp', OTHERS), { current: 15, updatedAt: now() }))
  })

  it('a player can write their own hpStatus; any invited player can read every hpStatus doc', async () => {
    const ref = doc(as(PLAYER), 'runs', 'live', 'hpStatus', OWNED)
    await assertSucceeds(setDoc(ref, { status: 'bloodied', updatedAt: now() }))
    await assertFails(setDoc(ref, { status: 'dying', updatedAt: now() }))
    await assertFails(setDoc(doc(as(PLAYER), 'runs', 'live', 'hpStatus', OTHERS), { status: 'down', updatedAt: now() }))
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'live', 'hpStatus', OWNED)))
    await assertSucceeds(getDoc(doc(as(PLAYER), 'runs', 'live', 'hpStatus', OTHERS)))
    await assertSucceeds(getDoc(doc(as(OTHER_PLAYER), 'runs', 'live', 'hpStatus', OWNED)))
    await assertSucceeds(getDoc(doc(as(DM), 'runs', 'live', 'hpStatus', OWNED)))
    await assertFails(getDoc(doc(as(STRANGER), 'runs', 'live', 'hpStatus', OWNED)))
  })

  it('a new own character may include baseMaxHp', async () => {
    await assertSucceeds(
      setDoc(doc(as(PLAYER), 'characters', 'new-with-hp'), {
        name: 'New Hero',
        playerEmail: PLAYER,
        classId: 'fighter',
        subclass: '',
        level: 5,
        baseMaxHp: 42,
        classLevel: 5,
        secondClassId: '',
        secondClassLevel: 0,
        secondSubclass: '',
        classOrders: {},
        extraWeapons: [],
        extraArmor: [],
        masteries: [],
        homebrewTags: { primary: [], secondary: [] },
        casterType: 'none',
        hasSummon: false,
        attackStyle: 'melee',
        favoredTags: [],
        portrait: '',
        summonArt: '',
        bankedQuantumBasalts: 0,
        bankedDevotions: 0,
        trackDevotions: {},
        deepestFloor: 0,
        fullClears: 0,
        lockoutDays: 0,
        upgrades: {},
        banished: [],
        banishHistory: [],
        attuneTag: null,
        activeRunId: null,
        loot: [],
        echoes: { boons: [], evolutions: [], combinations: [], hidden: [] },
        createdAt: now(),
        updatedAt: now(),
      }),
    )
  })
})
