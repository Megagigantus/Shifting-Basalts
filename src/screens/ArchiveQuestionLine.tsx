// Player-safe line for the party's unanswered Caretaker-9 questions ("awaiting reply").
import { RadioTower } from 'lucide-react'
import { usePendingArchiveQuestions } from '../lore/dispatchStore'

export function ArchiveQuestionLine({ runId }: { runId: string }) {
  const pending = usePendingArchiveQuestions(runId)
  if (pending.length === 0) return null

  return (
    <div role="status" className="flex flex-col gap-1.5">
      {pending.map((item) => (
        <div
          key={item.id}
          className="flex items-start gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200"
        >
          <RadioTower size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-sky-300" />
          <p className="m-0 min-w-0 flex-1 break-words">
            Question sent to the Archive:{' '}
            <span className="font-semibold text-sky-100">“{item.question}”</span>{' '}
            <span className="text-sky-300/80">Awaiting reply.</span>
          </p>
        </div>
      ))}
    </div>
  )
}
