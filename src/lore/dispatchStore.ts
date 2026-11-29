// Firestore actions and live hook for Caretaker-9 dispatches.
// Never logs card text or questions.
import { useEffect, useState } from 'react'
import {
  collection,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '../firebase'
import {
  adHocAnswerCard,
  askedThisRoom,
  dispatchFromDoc,
  newAdHocId,
  pendingQuestionsFromDoc,
  type LoreDispatch,
  type PendingArchiveQuestion,
} from './dispatches'
import { loreImageUrl } from './loreArt'
import { saveCard } from './loreStore'
import { fileNotes, queueReplay } from './revealStore'
import type { LoreCard, LoreTier } from './types'

export interface AnswerDispatchInput {
  dispatch: LoreDispatch
  card: LoreCard
  runActive: boolean
  runId: string
  emails: string[]
  imageUrl: string | null
}

export interface WriteAndAnswerInput {
  dispatch: LoreDispatch
  fields: {
    title: string
    readAloud: string
    push: string
    dmTruth: string
    tier: LoreTier
  }
  runActive: boolean
  runId: string
  emails: string[]
}

/** Log one party question for the current post-boss room, rejecting empty or duplicate rooms. */
export async function askDispatch(
  runId: string,
  floor: number,
  question: string,
): Promise<string> {
  if (!db) throw new Error('Firebase is not set up.')
  const trimmed = question.trim()
  if (!trimmed) throw new Error('Type a question first.')

  const firestore = db
  const existingSnap = await getDocs(
    query(collection(firestore, 'loreDispatches'), where('runId', '==', runId)),
  )
  const existing = existingSnap.docs.map((d) => dispatchFromDoc(d.id, d.data()))
  if (askedThisRoom(existing, runId, floor)) {
    throw new Error('This room already sent a question.')
  }

  const askedAtMs = Date.now()
  const ref = doc(collection(firestore, 'loreDispatches'))
  const batch = writeBatch(firestore)
  batch.set(ref, {
    question: trimmed,
    runId,
    floor,
    status: 'pending',
    createdAt: serverTimestamp(),
    createdAtMs: askedAtMs,
  })
  batch.set(
    doc(firestore, 'runs', runId, 'archive', 'pending'),
    { [ref.id]: { question: trimmed, floor, askedAtMs } },
    { merge: true },
  )
  await batch.commit()
  return ref.id
}

/**
 * Deliver a dispatch answer card: queue it in the reveal drawer while the run is active,
 * or file it straight into players' Libraries and mark it seen after the run ends.
 */
export async function answerDispatch({
  dispatch,
  card,
  runActive,
  runId,
  emails,
  imageUrl,
}: AnswerDispatchInput): Promise<void> {
  if (!db) throw new Error('Firebase is not set up.')
  const firestore = db

  if (runActive) {
    await queueReplay(runId, card.id)
  } else {
    await fileNotes({
      card,
      imageUrl,
      emails,
      revealId: crypto.randomUUID(),
      fills: {},
      shown: { more: Boolean(card.push.trim()) },
    })
    await setDoc(
      doc(firestore, 'loreState', 'main'),
      { seen: { [card.id]: Date.now() } },
      { merge: true },
    )
  }

  const batch = writeBatch(firestore)
  batch.update(doc(firestore, 'loreDispatches', dispatch.id), {
    status: 'answered',
    answerCardId: card.id,
    answeredAt: serverTimestamp(),
  })
  batch.set(
    doc(firestore, 'runs', runId, 'archive', 'pending'),
    { [dispatch.id]: deleteField() },
    { merge: true },
  )
  await batch.commit()
}

/**
 * Build and validate a DM-written ad-hoc answer card; if valid, save and deliver it,
 * returning validation errors if any.
 */
export async function writeAndAnswer({
  dispatch,
  fields,
  runActive,
  runId,
  emails,
}: WriteAndAnswerInput): Promise<string[]> {
  if (!db) throw new Error('Firebase is not set up.')
  const card = adHocAnswerCard(
    {
      question: dispatch.question,
      title: fields.title,
      readAloud: fields.readAloud,
      push: fields.push,
      dmTruth: fields.dmTruth,
      tier: fields.tier,
    },
    newAdHocId(),
  )
  const errors = await saveCard(card)
  if (errors.length > 0) return errors

  await answerDispatch({
    dispatch,
    card,
    runActive,
    runId,
    emails,
    imageUrl: loreImageUrl(card),
  })
  return []
}

/** Listen to `loreDispatches` for a run, returning an empty list when `runId` is null or Firebase is absent. */
export function useDispatches(runId: string | null): LoreDispatch[] {
  const [loaded, setLoaded] = useState<{ runId: string; items: LoreDispatch[] } | null>(null)

  useEffect(() => {
    if (!db || !runId) return
    const firestore = db
    const activeRunId = runId
    return onSnapshot(
      query(collection(firestore, 'loreDispatches'), where('runId', '==', activeRunId)),
      (snapshot) => {
        const items = snapshot.docs.map((d) =>
          dispatchFromDoc(d.id, d.data({ serverTimestamps: 'estimate' })),
        )
        setLoaded({ runId: activeRunId, items })
      },
      () => setLoaded({ runId: activeRunId, items: [] }),
    )
  }, [runId])

  return runId && loaded && loaded.runId === runId ? loaded.items : []
}

/** Listen to `runs/{runId}/archive/pending` for unanswered party questions, returning `[]` when unavailable. */
export function usePendingArchiveQuestions(runId: string | null): PendingArchiveQuestion[] {
  const [loaded, setLoaded] = useState<{
    runId: string
    items: PendingArchiveQuestion[]
  } | null>(null)

  useEffect(() => {
    if (!db || !runId) return
    const firestore = db
    const activeRunId = runId
    return onSnapshot(
      doc(firestore, 'runs', activeRunId, 'archive', 'pending'),
      (snap) => {
        const items = pendingQuestionsFromDoc(snap.exists() ? snap.data() : null)
        setLoaded({ runId: activeRunId, items })
      },
      () => setLoaded({ runId: activeRunId, items: [] }),
    )
  }, [runId])

  return runId && loaded && loaded.runId === runId ? loaded.items : []
}
