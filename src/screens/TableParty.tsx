// Compact party strip for the Table display header: each character's
// portrait (with honor glow), name, and Fallen / Vanished status pill.
import type { RunPlayer } from '../model/run'
import type { HpStatus } from '../rules/playerHp'
import { portraitHonors } from '../rules/portraitHonors'
import { Pill } from '../ui/Pill'
import { Portrait } from '../ui/Portrait'
import { cx } from '../ui/tone'
import { useLooks } from './mapPieces'

export function TableParty({ players, statuses }: { players: RunPlayer[]; statuses: Record<string, HpStatus> }) {
  const looks = useLooks()

  return (
    <div className="flex flex-wrap items-center justify-center gap-2" aria-label="Party">
      {players.map((p) => {
        const look = looks[p.characterId]
        const fallen = !p.alive
        const vanished = p.alive && p.vanished != null
        const status = p.alive ? statuses[p.characterId] : undefined

        return (
          <div
            key={p.characterId}
            className={cx(
              'flex items-center gap-2 rounded-xl border px-2.5 py-1',
              fallen
                ? 'border-stone-800 bg-stone-950/50 text-stone-400 opacity-55'
                : vanished
                  ? 'border-violet-500/40 bg-stone-950/80 text-stone-100'
                  : 'border-stone-700/80 bg-stone-950/80 text-stone-100',
            )}
          >
            <Portrait
              portrait={look?.portrait}
              name={p.name}
              size="h-9 w-9"
              badgeSize={10}
              honors={portraitHonors(look)}
              className={fallen ? 'grayscale' : undefined}
            />
            <span title={p.name} className="max-w-36 truncate text-sm font-semibold">
              {p.name}
            </span>
            {fallen && <Pill tone="stone">Fallen</Pill>}
            {vanished && <Pill tone="violet">Vanished</Pill>}
            {status === 'bloodied' && <Pill tone="amber">Bloodied</Pill>}
            {status === 'down' && <Pill tone="rose">Down</Pill>}
          </div>
        )
      })}
    </div>
  )
}
