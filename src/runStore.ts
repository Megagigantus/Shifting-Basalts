// Loading and saving runs in Firestore.
//   runs/{runId}                  the run
//   runs/{runId}/players/{charId} each player's run state
//   runs/{runId}/choices/{charId} a player's pending draft choice
//   runHistory/{runId}            summary written when a run ends
import { useEffect, useState } from 'react'
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import type { Character } from './model/character'
import type { DmRunState, Run, RunPlayer, RunResult, RunState } from './model/run'
import { shrineHereThils } from './rules/loot'
import { recordEchoes } from './rules/echoes'
import { spendHiddenSight } from './rules/roomFlow'
import { runResults } from './rules/runFlow'
import { applyChoice, draftKey, isDraftChoice, type DraftChoice } from './rules/draftChoice'
import type { HpStatus } from './rules/playerHp'
import type { TelemetryEntry } from './rules/telemetry'
import type { ExitVote, ExitVoteDoc } from './rules/votes'
import { reclaim, type Pledge } from './rules/shrine'
import { wakeRelic } from './rules/vault'
import { addMomentToBatch, deleteRunMoments } from './moments/momentStore'
import { revealsFromChange } from './moments/boonReveal/triggers'
import { runLoreAfterSave } from './lore/loreEngine'

/**
 * Live view of the run currently in progress, if any. Only the DM's screen
 * passes includeDm, which also loads the DM-only part (floor plan and full
 * room); players' screens never ask for it, and the rules would refuse anyway.
 */
export function useActiveRun(includeDm = false): { state: RunState | null; loading: boolean; error: string | null } {
  const [run, setRun] = useState<Run | null>(null)
  // Players are tagged with the run they belong to, so a stale list from a
  // previous run is never shown against a new one.
  const [loaded, setLoaded] = useState<{ runId: string; players: RunPlayer[] } | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!db) return
    const active = query(collection(db, 'runs'), where('status', '==', 'active'), limit(1))
    return onSnapshot(
      active,
      (snapshot) => {
        const found = snapshot.docs[0]
        setRun(found ? ({ ...found.data(), id: found.id } as Run) : null)
        setLoading(false)
      },
      () => {
        setError('Could not load the current run.')
        setLoading(false)
      },
    )
  }, [])

  const runId = run?.id
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(
      collection(db, 'runs', runId, 'players'),
      (snapshot) => setLoaded({ runId, players: snapshot.docs.map((d) => d.data() as RunPlayer) }),
      () => setError('Could not load the party.'),
    )
  }, [runId])

  const players = loaded && loaded.runId === runId ? loaded.players : null

  const [dmLoaded, setDmLoaded] = useState<{ runId: string; dm: DmRunState | null } | null>(null)
  useEffect(() => {
    if (!db || !runId || !includeDm) return
    return onSnapshot(doc(db, 'runs', runId, 'dmOnly', 'room'), (snap) =>
      setDmLoaded({ runId, dm: snap.exists() ? (snap.data() as DmRunState) : null }),
    )
  }, [runId, includeDm])
  const dm = dmLoaded && dmLoaded.runId === runId ? dmLoaded.dm : null

  const state =
    run && players
      ? {
          run,
          // Keep the party in the order they were picked.
          players: run.characterIds
            .map((id) => players.find((p) => p.characterId === id))
            .filter((p): p is RunPlayer => Boolean(p)),
          ...(dm ? { dm } : {}),
        }
      : null
  return { state, loading: loading || Boolean(run && !players), error }
}

/** A fresh id for a new run document. */
export function newRunId(): string {
  if (!db) throw new Error('Firebase is not set up.')
  return doc(collection(db, 'runs')).id
}

/**
 * Save a run's new state. If this step ended the run, the same batch also
 * applies each character's results and writes the run history, so it all
 * succeeds or fails together.
 */
export async function saveRunState(
  nextIn: RunState,
  previous: RunState | null,
  characters: Character[],
): Promise<RunResult[] | null> {
  if (!db) throw new Error('Firebase is not set up.')
  const next = recordEchoes(nextIn)
  const batch = writeBatch(db)
  const { id, ...runData } = next.run
  // Only write what changed, so a save never overwrites a player's choice
  // that another device applied a moment earlier.
  if (!previous || !same(previous.run, next.run)) {
    batch.set(doc(db, 'runs', id), { ...runData, updatedAt: serverTimestamp() }, { merge: true })
  }
  // The DM-only part (floor plan and full room), when it changed.
  if (next.dm && (!previous?.dm || !same(previous.dm, next.dm))) {
    batch.set(doc(db, 'runs', id, 'dmOnly', 'room'), next.dm)
  }
  for (const player of next.players) {
    const before = previous?.players.find((p) => p.characterId === player.characterId)
    if (!before || !same(before, player)) {
      batch.set(doc(db, 'runs', id, 'players', player.characterId), player)
    }
  }

  // A new run locks its characters' Banish and Attunement until it ends.
  if (previous === null && next.run.status === 'active') {
    for (const characterId of next.run.characterIds) {
      batch.update(doc(db, 'characters', characterId), { activeRunId: id, updatedAt: serverTimestamp() })
      // Their Pressure wishes were for this run; clear them for the next one.
      batch.delete(doc(db, 'pressureWishes', characterId))
    }
  }

  const justEnded = next.run.status !== 'active' && (previous === null || previous.run.status === 'active')
  let results: RunResult[] | null = null
  if (justEnded) {
    results = runResults(next)
    for (const r of results) {
      const character = characters.find((c) => c.id === r.characterId)
      const newLoot = r.loot.map((item) => ({ ...item, runId: id }))
      const traded = r.relicsTradedIn
      // A trade-in rewrites the whole loot list, so it needs the character's
      // current loot; without it, only add (never wipe their loot).
      const lootUpdate = traded?.length && character
        ? {
            loot: [
              ...(character.loot ?? []).filter((item) => !(item.kind === 'relic' && traded.includes(item.ref))),
              ...newLoot,
            ],
          }
        : newLoot.length
          ? { loot: arrayUnion(...newLoot) }
          : {}
      const echoes = r.echoes
      batch.update(doc(db, 'characters', r.characterId), {
        bankedQuantumBasalts: increment(r.quantumBasaltsGained),
        bankedDevotions: increment(r.devotions),
        deepestFloor: Math.max(character?.deepestFloor ?? 0, r.deepestFloor),
        ...(r.fullClear ? { fullClears: increment(1) } : {}),
        ...(r.lockoutDays !== null ? { lockoutDays: r.lockoutDays } : {}),
        ...lootUpdate,
        ...(echoes?.boons.length ? { 'echoes.boons': arrayUnion(...echoes.boons) } : {}),
        ...(echoes?.evolutions.length ? { 'echoes.evolutions': arrayUnion(...echoes.evolutions) } : {}),
        ...(echoes?.combinations.length ? { 'echoes.combinations': arrayUnion(...echoes.combinations) } : {}),
        ...(echoes?.hidden.length ? { 'echoes.hidden': arrayUnion(...echoes.hidden) } : {}),
        ...(r.banished ? { banished: r.banished } : {}),
        ...(r.banishedThisRun?.length ? { banishHistory: arrayUnion(...r.banishedThisRun) } : {}),
        activeRunId: null,
        updatedAt: serverTimestamp(),
      })
    }
    batch.set(doc(db, 'runHistory', id), {
      status: next.run.status,
      partyLevel: next.run.partyLevel,
      partySize: next.run.partySize,
      pressures: next.run.pressures,
      floorReached: next.run.floor,
      lastBossFloor: next.run.lastBossFloor,
      lootKeptPercent: next.run.lootKeptPercent,
      lootShare: next.run.lootShare ?? null,
      rooms: next.run.log,
      results,
      endedAt: serverTimestamp(),
    })
    if (next.dm) {
      try {
        const notesSnap = await getDoc(doc(db, 'runs', id, 'dmOnly', 'notes'))
        const text = notesSnap.exists() ? notesSnap.data().text : null
        if (typeof text === 'string' && text.trim().length > 0) {
          batch.set(doc(db, 'runHistory', id, 'dmNotes', 'main'), { text, savedAt: serverTimestamp() })
        }
      } catch {
        // DM notes are optional: never block ending the run.
      }
      try {
        const telemetrySnap = await getDoc(doc(db, 'runs', id, 'dmOnly', 'telemetry'))
        const entries = telemetrySnap.exists() ? telemetrySnap.data().entries : null
        if (Array.isArray(entries) && entries.length > 0) {
          batch.set(doc(db, 'runHistory', id, 'dmNotes', 'telemetry'), { entries, savedAt: serverTimestamp() })
        }
      } catch {
        // Balance telemetry is optional: never block ending the run.
      }
    }
  }

  if (previous !== null) {
    try {
      for (const m of revealsFromChange(previous, next)) addMomentToBatch(batch, id, m)
    } catch {
      // Moments are presentation only: never block saving game state.
    }
  }

  await batch.commit()
  runLoreAfterSave(previous, next)
  // The run is over: its moments (reveal animations) are no longer needed.
  if (justEnded) await deleteRunMoments(id).catch(() => {})
  return results
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// ---------------------------------------------------------------------------
// Player draft choices: runs/{runId}/choices/{characterId}
// A player's device writes only this small note; the DM's app applies it with
// the draft rules and then deletes it (or marks it with an error).

export interface ChoiceDoc {
  action: DraftChoice['action']
  index?: number
  replaceSlot?: number | null
  hiddenBoonId?: string
  /** Forge uses: what to do, and to which slot or Combination. */
  forgeKind?: 'level' | 'evolve' | 'combine'
  slotIndex?: number
  combinationId?: string
  /** Thils's Vault: the relic taken (or woken at a Shrine to Thils). */
  relicId?: string
  /** Recovery spend: the recovery track id and cost preset id. */
  recoveryTrack?: string
  presetId?: string
  /** Recovery payoff spend or Level 3 refund: the payoff boon id. */
  boonId?: string
  /** Shrine to Thils offering: the trinket given up and the floor roll rerolled. */
  trinketUid?: string
  targetUid?: string
  /** The offer this choice was made against (null for hidden-offer choices). */
  draftKey: string | null
  /** Set by the DM's app when the choice couldn't be applied. */
  error?: string
}

/** A player sends their draft choice. */
export async function submitChoice(runId: string, characterId: string, choice: DraftChoice, key: string | null) {
  if (!db) throw new Error('Firebase is not set up.')
  const data: Record<string, unknown> = { action: choice.action, draftKey: key, createdAt: serverTimestamp() }
  if (choice.action === 'take') {
    data.index = choice.index
    data.replaceSlot = choice.replaceSlot ?? null
  }
  if (choice.action === 'hidden') data.hiddenBoonId = choice.hiddenBoonId
  if (choice.action === 'banish') {
    // boonId carries the listed boon to drop when the Banish list is full.
    data.index = choice.index
    data.boonId = choice.dropBoonId ?? null
  }
  if (choice.action === 'relic' || choice.action === 'wakeRelic') data.relicId = choice.relicId
  if (choice.action === 'recover') {
    data.recoveryTrack = choice.track
    data.presetId = choice.presetId
  }
  if (choice.action === 'payoffSpend' || choice.action === 'payoffRefund') data.boonId = choice.boonId
  if (choice.action === 'reprieveReflect') data.slotIndex = choice.slotIndex
  if (choice.action === 'shrineOffering') {
    data.trinketUid = choice.trinketUid
    data.targetUid = choice.targetUid
  }
  if (choice.action === 'forge') {
    data.forgeKind = choice.forge.kind
    if (choice.forge.kind === 'combine') data.combinationId = choice.forge.combinationId
    else data.slotIndex = choice.forge.slotIndex
  }
  await setDoc(doc(db, 'runs', runId, 'choices', characterId), data)
}

/** A player takes back a choice that hasn't been applied yet. */
export async function cancelChoice(runId: string, characterId: string) {
  if (!db) throw new Error('Firebase is not set up.')
  await deleteDoc(doc(db, 'runs', runId, 'choices', characterId))
}

/** Live map of characterId -> pending choice for a run. */
export function useChoices(runId: string | null): Record<string, ChoiceDoc> {
  const [loaded, setLoaded] = useState<{ runId: string; choices: Record<string, ChoiceDoc> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'choices'), (snapshot) => {
      const choices: Record<string, ChoiceDoc> = {}
      for (const d of snapshot.docs) choices[d.id] = d.data() as ChoiceDoc
      setLoaded({ runId, choices })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.choices : {}
}

function choiceFromDoc(c: ChoiceDoc): DraftChoice {
  switch (c.action) {
    case 'take':
      return { action: 'take', index: c.index ?? -1, replaceSlot: c.replaceSlot ?? null }
    case 'hidden':
      return { action: 'hidden', hiddenBoonId: c.hiddenBoonId ?? '' }
    case 'banish':
      return { action: 'banish', index: c.index ?? -1, dropBoonId: c.boonId ?? null }
    case 'relic':
      return { action: 'relic', relicId: c.relicId ?? '' }
    case 'wakeRelic':
      return { action: 'wakeRelic', relicId: c.relicId ?? '' }
    case 'recover':
      return { action: 'recover', track: c.recoveryTrack ?? '', presetId: c.presetId ?? '' }
    case 'payoffSpend':
      return { action: 'payoffSpend', boonId: c.boonId ?? '' }
    case 'payoffRefund':
      return { action: 'payoffRefund', boonId: c.boonId ?? '' }
    case 'reprieveReflect':
      return { action: 'reprieveReflect', slotIndex: c.slotIndex ?? -1 }
    case 'shrineOffering':
      return { action: 'shrineOffering', trinketUid: c.trinketUid ?? '', targetUid: c.targetUid ?? '' }
    case 'forge':
      return {
        action: 'forge',
        forge:
          c.forgeKind === 'combine'
            ? { kind: 'combine', combinationId: c.combinationId ?? '' }
            : { kind: c.forgeKind === 'evolve' ? 'evolve' : 'level', slotIndex: c.slotIndex ?? -1 },
      }
    default:
      return { action: c.action }
  }
}

/**
 * DM's app: apply one player's pending choice. Saves the changed player and
 * deletes the choice together; if the choice is stale or not allowed, marks
 * it with an error the player can see instead.
 */
export async function applyChoiceDoc(state: RunState, characterId: string, choice: ChoiceDoc): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const choiceRef = doc(db, 'runs', state.run.id, 'choices', characterId)
  const player = state.players.find((p) => p.characterId === characterId)
  const parsed = choiceFromDoc(choice)
  // A draft or hidden-offer answer with nothing left to answer (e.g. the DM
  // already picked for them): just clear it.
  if (parsed.action === 'hiddenSight') {
    await applyHiddenSight(state, characterId, choiceRef)
    return
  }
  if (parsed.action === 'wakeRelic') {
    await wakeRelicAtShrine(state, characterId, parsed.relicId, choiceRef)
    return
  }
  // Only boon draft and hidden-offer answers depend on an open offer.
  const answersOffer = ['take', 'pass', 'reroll', 'hidden', 'passHidden'].includes(parsed.action)
  if (player && answersOffer && !player.draft && !player.hiddenOffer) {
    await deleteDoc(choiceRef)
    return
  }
  let next: RunState
  try {
    if (!player) throw new Error('That character isn\'t in this run.')
    if (isDraftChoice(parsed) && choice.draftKey !== draftKey(player)) {
      throw new Error('Your offer changed before your choice arrived. Please choose again.')
    }
    next = applyChoice(state, characterId, parsed, Math.random)
    next = recordEchoes(next)
  } catch (err) {
    await updateDoc(choiceRef, { error: (err as Error).message })
    return
  }
  const batch = writeBatch(db)
  const updated = next.players.find((p) => p.characterId === characterId)!
  batch.set(doc(db, 'runs', state.run.id, 'players', characterId), updated)
  // Forge uses also change the run (uses left).
  if (!same(state.run, next.run)) {
    const { id, ...runData } = next.run
    batch.set(doc(db, 'runs', id), { ...runData, updatedAt: serverTimestamp() }, { merge: true })
  }
  batch.delete(choiceRef)
  try {
    for (const m of revealsFromChange(state, next)) addMomentToBatch(batch, state.run.id, m)
  } catch {
    // Moments are presentation only: never block applying the player's choice.
  }
  await batch.commit()
  // A player's own choice (a draft pick, a hidden boon) can trigger lore too.
  runLoreAfterSave(state, next)
}

/**
 * Throw away a run without applying any results (for mistakes and test runs).
 * This is a full rollback of the run: Quantum Basalts, Devotions, deepest
 * floor, lockouts and loot only reach characters in the batch that ends a run
 * (saveRunState), so a cancelled run never touched them. Devotions or Basalts
 * a player spent from their bank during the run stay spent (their own choice).
 */
export async function cancelRun(state: RunState): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  await deleteRunMoments(state.run.id)
  const batch = writeBatch(db)
  for (const player of state.players) {
    batch.delete(doc(db, 'runs', state.run.id, 'players', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'choices', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'requests', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'tokens', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'votes', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'pledges', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'private', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'hp', player.characterId))
    batch.delete(doc(db, 'runs', state.run.id, 'hpStatus', player.characterId))
    batch.update(doc(db, 'characters', player.characterId), { activeRunId: null, updatedAt: serverTimestamp() })
  }
  batch.delete(doc(db, 'runs', state.run.id, 'dmOnly', 'room'))
  batch.delete(doc(db, 'runs', state.run.id, 'dmOnly', 'notes'))
  batch.delete(doc(db, 'runs', state.run.id, 'dmOnly', 'telemetry'))
  batch.delete(doc(db, 'runs', state.run.id))
  await batch.commit()
}

// ---------------------------------------------------------------------------
// DM notes: runs/{runId}/dmOnly/notes holds the DM's private scratchpad for
// a run. Players can never read dmOnly documents.

/** Live DM scratchpad text for a run ('' if none yet, null while loading). */
export function useDmNotes(runId: string | null): { text: string | null; error: string | null } {
  const [loaded, setLoaded] = useState<{ runId: string; text: string | null; error: string | null } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(
      doc(db, 'runs', runId, 'dmOnly', 'notes'),
      (snap) => {
        const raw = snap.exists() ? snap.data().text : ''
        setLoaded({ runId, text: typeof raw === 'string' ? raw : '', error: null })
      },
      () =>
        setLoaded((prev) => ({
          runId,
          text: prev && prev.runId === runId ? prev.text : null,
          error: 'Could not load DM notes.',
        })),
    )
  }, [runId])
  if (!runId || !loaded || loaded.runId !== runId) return { text: null, error: null }
  return { text: loaded.text, error: loaded.error }
}

/** Save the DM's private scratchpad text for a run. */
export async function saveDmNotes(runId: string, text: string): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  await setDoc(doc(db, 'runs', runId, 'dmOnly', 'notes'), { text, updatedAt: serverTimestamp() })
}

// ---------------------------------------------------------------------------
// Balance telemetry: runs/{runId}/dmOnly/telemetry holds DM-only per-room
// balance numbers (rounds, average boon level, party HP % in and out).

/** Live balance telemetry entries for a run (null while loading, [] if none yet). */
export function useTelemetry(runId: string | null): TelemetryEntry[] | null {
  const [loaded, setLoaded] = useState<{ runId: string; entries: TelemetryEntry[] | null } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(
      doc(db, 'runs', runId, 'dmOnly', 'telemetry'),
      (snap) => {
        const raw = snap.exists() ? snap.data().entries : []
        setLoaded({ runId, entries: Array.isArray(raw) ? (raw as TelemetryEntry[]) : [] })
      },
      () =>
        setLoaded((prev) => ({
          runId,
          entries: prev && prev.runId === runId ? prev.entries : null,
        })),
    )
  }, [runId])
  if (!runId || !loaded || loaded.runId !== runId) return null
  return loaded.entries
}

/** Save the DM's balance telemetry entries for a run. */
export async function saveTelemetry(runId: string, entries: TelemetryEntry[]): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  await setDoc(doc(db, 'runs', runId, 'dmOnly', 'telemetry'), { entries, updatedAt: serverTimestamp() })
}

/** DM only: load the balance telemetry entries for an ended run, or null if none. */
export async function fetchHistoryTelemetry(runId: string): Promise<TelemetryEntry[] | null> {
  if (!db) return null
  try {
    const snap = await getDoc(doc(db, 'runHistory', runId, 'dmNotes', 'telemetry'))
    if (!snap.exists()) return null
    const entries = snap.data().entries
    return Array.isArray(entries) ? (entries as TelemetryEntry[]) : null
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Run history: runHistory/{runId}, written when a run ends (saveRunState).

export interface RunHistoryEntry {
  id: string
  status: RunState['run']['status']
  partyLevel: number
  partySize: number
  pressures: string[]
  floorReached: number
  lastBossFloor: number
  lootKeptPercent: number | null
  lootShare?: RunState['run']['lootShare']
  rooms: { floor: number; room: number; kind: string }[]
  results: RunResult[]
  endedAt: Date | null
}

/**
 * DM only: delete one run's history entry (and any saved DM notes). This
 * removes the record only; the rewards the run already gave its characters
 * stay with them.
 */
export async function deleteRunHistory(runId: string): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const batch = writeBatch(db)
  batch.delete(doc(db, 'runHistory', runId))
  batch.delete(doc(db, 'runHistory', runId, 'dmNotes', 'main'))
  batch.delete(doc(db, 'runHistory', runId, 'dmNotes', 'telemetry'))
  await batch.commit()
}

/** DM only: load the DM's private notes for an ended run, or null if none. */
export async function fetchHistoryNotes(runId: string): Promise<string | null> {
  if (!db) return null
  try {
    const snap = await getDoc(doc(db, 'runHistory', runId, 'dmNotes', 'main'))
    if (!snap.exists()) return null
    const text = snap.data().text
    return typeof text === 'string' && text.trim().length > 0 ? text : null
  } catch {
    return null
  }
}

/** The latest finished runs, newest first. */
export function useRunHistory(max = 50): { entries: RunHistoryEntry[] | null; error: string | null } {
  const [entries, setEntries] = useState<RunHistoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(
      query(collection(db, 'runHistory'), orderBy('endedAt', 'desc'), limit(max)),
      (snapshot) =>
        setEntries(
          snapshot.docs.map((d) => {
            const data = d.data()
            return { ...(data as Omit<RunHistoryEntry, 'id' | 'endedAt'>), id: d.id, endedAt: data.endedAt?.toDate?.() ?? null }
          }),
        ),
      () => setError('Could not load run history.'),
    )
  }, [max])
  return { entries, error }
}

// ---------------------------------------------------------------------------
// Loot requests: runs/{runId}/requests/{characterId} lists the pool items a
// player would like at extraction. The DM decides; this is only a wish list.

/** A player sets the items they'd like from the party's loot. */
export async function setLootRequests(runId: string, characterId: string, uids: string[], done = false) {
  if (!db) throw new Error('Firebase is not set up.')
  await setDoc(doc(db, 'runs', runId, 'requests', characterId), { uids, done, updatedAt: serverTimestamp() })
}

/** A player taps Done on their loot requests. */
export async function markLootDone(runId: string, characterId: string, uids: string[]) {
  await setLootRequests(runId, characterId, uids, true)
}

/** DM's app: clear everyone's Done flag when a new loot call opens (requests stay). */
export async function clearLootDone(runId: string, characterIds: string[]) {
  if (!db || characterIds.length === 0) return
  const batch = writeBatch(db)
  for (const id of characterIds) batch.set(doc(db, 'runs', runId, 'requests', id), { done: false }, { merge: true })
  await batch.commit()
}

/** A player's descend-or-extract vote for the floor whose boss was just beaten. */
export async function setExitVote(runId: string, characterId: string, vote: ExitVote, floor: number) {
  if (!db) throw new Error('Firebase is not set up.')
  await setDoc(doc(db, 'runs', runId, 'votes', characterId), { vote, floor, updatedAt: serverTimestamp() })
}

/** Live map of characterId -> descend-or-extract vote for a run. */
export function useExitVotes(runId: string | null): Record<string, ExitVoteDoc> {
  const [loaded, setLoaded] = useState<{ runId: string; votes: Record<string, ExitVoteDoc> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'votes'), (snapshot) => {
      const votes: Record<string, ExitVoteDoc> = {}
      for (const d of snapshot.docs) votes[d.id] = { vote: d.data().vote, floor: d.data().floor }
      setLoaded({ runId, votes })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.votes : {}
}

// ---------------------------------------------------------------------------
// Reclamation Shrine pledges: runs/{runId}/pledges/{characterId} holds the
// Basalts a player offers toward bringing back one fallen ally. The DM's app
// checks them against the rules (rules/shrine.ts) when the DM reclaims.

/** A player pledges Basalts toward reclaiming an ally (amount 0 withdraws). */
export async function setPledge(runId: string, characterId: string, pledge: Pledge) {
  if (!db) throw new Error('Firebase is not set up.')
  const ref = doc(db, 'runs', runId, 'pledges', characterId)
  if (pledge.amount <= 0) await deleteDoc(ref)
  else await setDoc(ref, { ...pledge, updatedAt: serverTimestamp() })
}

/** Live map of characterId -> Shrine pledge for a run. */
export function usePledges(runId: string | null): Record<string, Pledge> {
  const [loaded, setLoaded] = useState<{ runId: string; pledges: Record<string, Pledge> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'pledges'), (snapshot) => {
      const pledges: Record<string, Pledge> = {}
      for (const d of snapshot.docs) {
        const data = d.data()
        pledges[d.id] = { targetId: data.targetId as string, amount: data.amount as number, floor: data.floor as number }
      }
      setLoaded({ runId, pledges })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.pledges : {}
}

/**
 * DM's app: bring an ally back at the Shrine. Saves the revived ally and each
 * payer, and deletes every pledge toward that ally, in one batch.
 */
export async function reclaimAlly(state: RunState, targetId: string, pledges: Record<string, Pledge>): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const { state: next } = reclaim(state, targetId, pledges)
  const batch = writeBatch(db)
  for (const player of next.players) {
    const before = state.players.find((p) => p.characterId === player.characterId)
    if (!same(before, player)) batch.set(doc(db, 'runs', state.run.id, 'players', player.characterId), player)
  }
  for (const [characterId, pledge] of Object.entries(pledges)) {
    if (pledge.targetId === targetId) batch.delete(doc(db, 'runs', state.run.id, 'pledges', characterId))
  }
  await batch.commit()
}

/** Live map of characterId -> requested item uids for a run. */
export function useLootRequests(runId: string | null): Record<string, string[]> {
  const [loaded, setLoaded] = useState<{ runId: string; requests: Record<string, string[]> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'requests'), (snapshot) => {
      const requests: Record<string, string[]> = {}
      for (const d of snapshot.docs) requests[d.id] = (d.data().uids as string[]) ?? []
      setLoaded({ runId, requests })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.requests : {}
}

/** Live map of characterId -> whether that player tapped Done on loot requests. */
export function useLootDone(runId: string | null): Record<string, boolean> {
  const [loaded, setLoaded] = useState<{ runId: string; done: Record<string, boolean> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'requests'), (snapshot) => {
      const done: Record<string, boolean> = {}
      for (const d of snapshot.docs) done[d.id] = d.data().done === true
      setLoaded({ runId, done })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.done : {}
}

// ---------------------------------------------------------------------------
// Battle map tokens: runs/{runId}/tokens/{characterId} holds where a player's
// token stands, and in which room ("floor-room"). A token from an earlier
// room counts as not placed, so it starts at the entrance again.

export interface TokenSpot {
  x: number
  y: number
  /** The character's summon, if they have one. */
  sx?: number
  sy?: number
  roomKey: string
}

/** The key that ties a token to the room it was moved in. */
export const roomKeyOf = (view: { floor: number; room: number }) => `${view.floor}-${view.room}`

/**
 * Save where a character's token (and summon, if any) stands in this room
 * (the owning player, or the DM). Both positions are written each time, so a
 * move never leaves the other one from an earlier room.
 */
export async function moveToken(runId: string, characterId: string, spot: Omit<TokenSpot, 'roomKey'>, roomKey: string) {
  if (!db) throw new Error('Firebase is not set up.')
  const data: Record<string, unknown> = { x: Math.round(spot.x), y: Math.round(spot.y), roomKey, updatedAt: serverTimestamp() }
  if (spot.sx !== undefined && spot.sy !== undefined) {
    data.sx = Math.round(spot.sx)
    data.sy = Math.round(spot.sy)
  }
  await setDoc(doc(db, 'runs', runId, 'tokens', characterId), data)
}

/** Live map of characterId -> token spot for a run. */
export function useTokens(runId: string | null): Record<string, TokenSpot> {
  const [loaded, setLoaded] = useState<{ runId: string; tokens: Record<string, TokenSpot> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'tokens'), (snapshot) => {
      const tokens: Record<string, TokenSpot> = {}
      for (const d of snapshot.docs) {
        const data = d.data()
        tokens[d.id] = {
          x: data.x as number,
          y: data.y as number,
          ...(typeof data.sx === 'number' && typeof data.sy === 'number' ? { sx: data.sx, sy: data.sy } : {}),
          roomKey: data.roomKey as string,
        }
      }
      setLoaded({ runId, tokens })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.tokens : {}
}

// ---------------------------------------------------------------------------
// Hidden Sight: runs/{runId}/private/{characterId} holds a player's hints,
// readable only by that player and the DM.

export interface PrivateHint {
  floor: number
  room: number
  hint: string
}

/**
 * Spend a player's Hidden Sight on the current room: mark it used and write
 * the hint where only they (and the DM) can read it. `choiceRef`, if given,
 * is the player's request, cleared on success or marked with the error.
 */
export async function applyHiddenSight(
  state: RunState,
  characterId: string,
  choiceRef?: ReturnType<typeof doc>,
): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  let result: ReturnType<typeof spendHiddenSight>
  try {
    result = spendHiddenSight(state, characterId)
  } catch (err) {
    if (choiceRef) await updateDoc(choiceRef, { error: (err as Error).message })
    else throw err
    return
  }
  const batch = writeBatch(db)
  const updated = result.state.players.find((p) => p.characterId === characterId)!
  batch.set(doc(db, 'runs', state.run.id, 'players', characterId), updated)
  const hint: PrivateHint = { floor: state.run.floor, room: state.run.room, hint: result.hint }
  batch.set(doc(db, 'runs', state.run.id, 'private', characterId), { hints: arrayUnion(hint) }, { merge: true })
  if (choiceRef) batch.delete(choiceRef)
  await batch.commit()
}

/** A player's own Hidden Sight hints for this run (players read only their own). */
export function usePrivateHints(runId: string | null, characterId: string | null): PrivateHint[] {
  const [loaded, setLoaded] = useState<{ key: string; hints: PrivateHint[] } | null>(null)
  const key = `${runId}/${characterId}`
  useEffect(() => {
    if (!db || !runId || !characterId) return
    return onSnapshot(
      doc(db, 'runs', runId, 'private', characterId),
      (snap) => setLoaded({ key: `${runId}/${characterId}`, hints: (snap.data()?.hints as PrivateHint[]) ?? [] }),
      () => setLoaded({ key: `${runId}/${characterId}`, hints: [] }),
    )
  }, [runId, characterId])
  return loaded && loaded.key === key ? loaded.hints : []
}

/**
 * Wake one of a living player's Dormant relics at a Shrine to Thils, paying
 * from their character's banked Quantum Basalts. `choiceRef`, if given, is the
 * player's request, deleted in the same transaction on success or marked with
 * the error on failure.
 */
export async function wakeRelicAtShrine(
  state: RunState,
  characterId: string,
  relicId: string,
  choiceRef?: ReturnType<typeof doc>,
): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const firestore = db
  try {
    if (!shrineHereThils(state)) throw new Error('There\'s no Shrine to Thils in this room.')
    if (state.run.status !== 'active') throw new Error('The run isn\'t active.')
    const player = state.players.find((p) => p.characterId === characterId)
    if (!player || !player.alive) throw new Error('Only a living player can wake a relic.')

    await runTransaction(firestore, async (tx) => {
      const charRef = doc(firestore, 'characters', characterId)
      const snapshot = await tx.get(charRef)
      if (!snapshot.exists()) throw new Error('That character no longer exists.')
      const data = snapshot.data() as Partial<Character>
      const { bankedQuantumBasalts, loot } = wakeRelic(
        { level: data.level ?? 0, bankedQuantumBasalts: data.bankedQuantumBasalts ?? 0, loot: data.loot },
        relicId,
      )
      tx.update(charRef, { bankedQuantumBasalts, loot, updatedAt: serverTimestamp() })
      if (choiceRef) tx.delete(choiceRef)
    })
  } catch (err) {
    if (choiceRef) {
      await updateDoc(choiceRef, { error: err instanceof Error ? err.message : String(err) })
      return
    }
    throw err
  }
}

// ---------------------------------------------------------------------------
// Player HP: runs/{runId}/hp/{characterId} holds a character's private current
// HP (readable only by the owner and DM), and runs/{runId}/hpStatus/{characterId}
// holds the public ok/bloodied/down status everyone invited can read.

/** Save a character's current HP (private) and public status (ok/bloodied/down) in one batch. */
export async function setPlayerHp(
  runId: string,
  characterId: string,
  current: number,
  status: HpStatus,
): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const value = Math.max(0, Math.min(5000, Math.floor(current)))
  const batch = writeBatch(db)
  batch.set(doc(db, 'runs', runId, 'hp', characterId), { current: value, updatedAt: serverTimestamp() })
  batch.set(doc(db, 'runs', runId, 'hpStatus', characterId), { status, updatedAt: serverTimestamp() })
  await batch.commit()
}

/**
 * Live map of characterId -> private current HP for a run. Pass only the ids
 * this viewer is allowed to read (a player passes their own id; the DM passes
 * everyone's). Missing docs are left out (meaning full HP).
 */
export function usePlayerHp(runId: string | null, characterIds: string[]): Record<string, number> {
  const [loaded, setLoaded] = useState<{ key: string; hp: Record<string, number> } | null>(null)
  const idsKey = [...new Set(characterIds.filter(Boolean))].join('\0')
  const stateKey = `${runId ?? ''}|${idsKey}`

  useEffect(() => {
    if (!db || !runId || !idsKey) return
    const firestore = db
    const ids = idsKey.split('\0')
    const unsubs = ids.map((characterId) =>
      onSnapshot(
        doc(firestore, 'runs', runId, 'hp', characterId),
        (snap) => {
          const raw = snap.exists() ? snap.data().current : undefined
          setLoaded((prev) => {
            const base = prev && prev.key === stateKey ? { ...prev.hp } : {}
            if (typeof raw === 'number') base[characterId] = raw
            else delete base[characterId]
            return { key: stateKey, hp: base }
          })
        },
        (err) => {
          console.warn(`Could not read HP for ${characterId}:`, err)
        },
      ),
    )
    return () => {
      for (const unsub of unsubs) unsub()
    }
  }, [runId, idsKey, stateKey])

  return loaded && loaded.key === stateKey ? loaded.hp : {}
}

/** Live map of characterId -> public HP status (ok/bloodied/down) for a run. */
export function useHpStatuses(runId: string | null): Record<string, HpStatus> {
  const [loaded, setLoaded] = useState<{ runId: string; statuses: Record<string, HpStatus> } | null>(null)
  useEffect(() => {
    if (!db || !runId) return
    return onSnapshot(collection(db, 'runs', runId, 'hpStatus'), (snapshot) => {
      const statuses: Record<string, HpStatus> = {}
      for (const d of snapshot.docs) {
        const status = d.data().status
        if (status === 'ok' || status === 'bloodied' || status === 'down') statuses[d.id] = status
      }
      setLoaded({ runId, statuses })
    })
  }, [runId])
  return loaded && loaded.runId === runId ? loaded.statuses : {}
}
