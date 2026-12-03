// Player screen: the run their character is in, read-only. Shows where the
// party is and everyone's boons; never anything from the DM-only data.
// Wide screens: main column (draft, room, loot) plus a party sidebar. Phones:
// one column, with the party cards (yours first) right after the banner.
import { portraitHonors, type PortraitHonors } from '../rules/portraitHonors'
import { Portrait } from '../ui/Portrait'
import { useState } from 'react'
import { Compass, Skull } from 'lucide-react'
import { vanishNote } from '../rules/lostAndFound'
import type { Character } from '../model/character'
import type { RunPlayer, RunState } from '../model/run'
import { boonSummary } from '../rules/boons'
import { maxHpParts, type HpStatus } from '../rules/playerHp'
import { floorInfo, LAST_FLOOR, PRESSURES } from '../rules/run'
import { canExtract, isBossRoom, lootKeptIfExtracting } from '../rules/runFlow'
import { BoonList } from './BoonList'
import { PlayerDraft, PlayerForge } from './PlayerDraft'
import { PlayerRoom } from './PlayerRoom'
import { LootCallPopup } from './LootCallPopup'
import { RoomClearedPopup } from './RoomClearedPopup'
import {
  submitChoice,
  useChoices,
  useExitVotes,
  useHpStatuses,
  useLootDone,
  useLootRequests,
  usePlayerHp,
  type ChoiceDoc,
} from '../runStore'
import { useCharacters } from '../useCharacters'
import { PlayerHpCard } from './PlayerHpCard'
import { ExitVoteButtons, ExitVoteTally } from './ExitVote'
import { useExitVote } from './useExitVote'
import { PlayerLoot } from './LootScreens'
import { FortuneDiceBadge } from './FortuneDice'
import { RecoveryPanel } from './RecoveryPanel'
import { describeReprieve } from '../rules/reprieve'
import { CounterList } from './CountersPanel'
import { PostBossScene } from './Scene'
import { ShrinePanel } from './ShrinePanel'
import { ThilsShrinePanel } from './ThilsShrinePanel'
import { useLooks } from './mapPieces'
import { ArchiveQuestionLine } from './ArchiveQuestionLine'
import { Panel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { cx } from '../ui/tone'

interface Props {
  state: RunState
  myCharacterIds: string[]
  /** The DM's read-only preview. */
  readOnly?: boolean
}

export function PlayerRun({ state, myCharacterIds, readOnly = false }: Props) {
  const { run, players } = state
  const choices = useChoices(run.id)
  const requests = useLootRequests(run.id)
  const lootDone = useLootDone(run.id)
  const votes = useExitVotes(run.id)
  const { characters } = useCharacters()
  const myHp = usePlayerHp(run.id, myCharacterIds)
  const hpStatuses = useHpStatuses(run.id)
  const looks = useLooks()
  const [open, setOpen] = useState<string | null>(myCharacterIds[0] ?? null)
  const floor = floorInfo(run.floor)
  const bossRoom = isBossRoom(state)
  const mine = players.filter((p) => myCharacterIds.includes(p.characterId))
  const aliveMine = mine.filter((p) => p.alive)
  const ballot = useExitVote(state, mine, votes, readOnly)
  // Your characters first, then the rest of the party.
  const party = [...mine, ...players.filter((p) => !myCharacterIds.includes(p.characterId))]

  const where = run.awaitingChoice
    ? `Floor ${run.floor} boss defeated: descend or extract?`
    : bossRoom
      ? run.floor === LAST_FLOOR
        ? 'Floor 5: the legendary boss'
        : `Floor ${run.floor}: boss room`
      : `Floor ${run.floor}: room ${run.room} of ${floor.rooms}`

  return (
    <div className="mt-6 flex flex-col gap-4">
      {/* One pop-up per character you play; they stack, and closing one shows the next. */}
      {!readOnly && aliveMine.map((p) => (
        <RoomClearedPopup
          key={p.characterId}
          state={state}
          player={p}
          sent={choices[p.characterId]}
          requests={requests}
          who={aliveMine.length > 1 ? p.name : undefined}
        />
      ))}
      {!readOnly && aliveMine.map((p) => (
        <LootCallPopup
          key={p.characterId}
          state={state}
          player={p}
          requests={requests}
          done={lootDone}
          who={aliveMine.length > 1 ? p.name : undefined}
        />
      ))}
      <Panel hero tone="amber" className="floor-glow">
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill tone="amber">
            Floor {run.floor} of {LAST_FLOOR}
          </Pill>
          {bossRoom && !run.awaitingChoice && <Pill tone="rose">Boss</Pill>}
          <Pill>Hazard {floor.hazard}</Pill>
          {run.pressures.map((id) => (
            <Pill key={id} tone="rose">
              {PRESSURES.find((p) => p.id === id)?.name ?? id}
            </Pill>
          ))}
        </div>
        <h2 className="m-0 text-base font-bold text-stone-50">{where}</h2>
        <p className="m-0 text-[0.6875rem] text-stone-400">
          Party level {run.partyLevel} · rewards ×{run.entryMultiplier} · Loot kept if the party extracts now:{' '}
          <span className="font-semibold text-stone-200">
            {canExtract(state) ? `${lootKeptIfExtracting(state)}%` : 'opens after a boss'}
          </span>
        </p>
        <ArchiveQuestionLine runId={run.id} />
      </Panel>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-8">
          {mine.map((p) => (
            // In the DM's preview (readOnly), the DM can still pick boons for the player.
            <PlayerDraft key={p.characterId} state={state} player={p} sent={choices[p.characterId]} readOnly={readOnly} dmChoosing={readOnly} />
          ))}

          {run.awaitingChoice && (
            <Panel>
              <PostBossScene
                state={state}
                vote={{ current: ballot.current, onVote: ballot.castAll, disabled: readOnly || ballot.sending }}
                forgeBack={
                  aliveMine.length > 0 ? (
                    <>
                      {aliveMine.map((p) => (
                        <PlayerForge
                          key={p.characterId}
                          state={state}
                          player={p}
                          sent={choices[p.characterId]}
                          readOnly={readOnly}
                          dmChoosing={readOnly}
                        />
                      ))}
                    </>
                  ) : undefined
                }
              />
              <ShrinePanel state={state} mine={mine} readOnly={readOnly} />
              <ExitVoteButtons state={state} mine={mine} votes={votes} readOnly={readOnly} ballot={ballot} />
              <ExitVoteTally state={state} votes={votes} />
            </Panel>
          )}

          <PlayerRoom
            key={`${run.floor}-${run.room}`}
            state={state}
            me={mine[0] ?? null}
            myCharacterIds={myCharacterIds}
            readOnly={readOnly}
          />

          {aliveMine.map((p) => (
            <ThilsShrinePanel
              key={p.characterId}
              mode="player"
              state={state}
              player={p}
              sent={choices[p.characterId]}
              readOnly={readOnly}
              dmChoosing={readOnly}
            />
          ))}

          <PlayerLoot state={state} myCharacterIds={myCharacterIds} requests={requests} done={lootDone} readOnly={readOnly} />
        </div>

        {/* On phones this comes right after the banner, so your own card is near the top. */}
        <aside className="order-first flex min-w-0 flex-col gap-3 lg:order-none lg:col-span-4" aria-label="Party">
          {party.map((p) => {
            const isMine = myCharacterIds.includes(p.characterId)
            return (
              <PartyCard
                key={p.characterId}
                runId={run.id}
                player={p}
                character={characters?.find((c) => c.id === p.characterId)}
                storedHp={isMine ? myHp[p.characterId] : undefined}
                hpStatus={hpStatuses[p.characterId]}
                portrait={looks[p.characterId]?.portrait}
                honors={portraitHonors(looks[p.characterId])}
                isMine={isMine}
                open={open === p.characterId}
                onToggle={() => setOpen(open === p.characterId ? null : p.characterId)}
                sent={choices[p.characterId]}
                readOnly={readOnly}
                onSpend={(choice) => submitChoice(run.id, p.characterId, choice, null)}
                onUseFortune={() => submitChoice(run.id, p.characterId, { action: 'fortuneUse' }, null)}
              />
            )
          })}
        </aside>
      </div>
    </div>
  )
}

interface CardProps {
  runId: string
  player: RunPlayer
  character: Character | undefined
  storedHp: number | undefined
  hpStatus: HpStatus | undefined
  portrait: string | undefined
  /** Full-clear glow, diamonds and full-collection badge for the portrait. */
  honors: PortraitHonors
  isMine: boolean
  open: boolean
  onToggle: () => void
  sent: ChoiceDoc | undefined
  readOnly: boolean
  onSpend: Parameters<typeof RecoveryPanel>[0]['onSpend']
  onUseFortune: () => void
}

/** One party member: rewards so far, boons (tap to open), counters, and your own slot recovery. */
function PartyCard({
  runId,
  player: p,
  character,
  storedHp,
  hpStatus,
  portrait,
  honors,
  isMine,
  open,
  onToggle,
  sent,
  readOnly,
  onSpend,
  onUseFortune,
}: CardProps) {
  const summary = boonSummary(p.slots, p.hiddenBoonId)
  return (
    <section
      className={cx(
        'flex flex-col gap-2.5 rounded-xl border bg-stone-900/90 p-3.5 text-stone-100',
        !p.alive ? 'border-rose-500/30 opacity-75' : isMine ? 'border-sky-500/40' : 'border-stone-800',
      )}
    >
      <header className="flex flex-wrap items-center gap-2">
        <Portrait portrait={portrait} name={p.name} size="h-11 w-11" honors={honors} />
        <h3 className="m-0 min-w-0 flex-1 truncate text-sm font-bold">{p.name}</h3>
        {isMine && <Pill tone="sky">You</Pill>}
        {!p.alive && (
          <Pill tone="rose" icon={<Skull size={11} />}>
            Fallen
          </Pill>
        )}
        {p.alive && !isMine && hpStatus === 'bloodied' && <Pill tone="amber">Bloodied</Pill>}
        {p.alive && !isMine && hpStatus === 'down' && <Pill tone="rose">Down</Pill>}
        {p.vanished && (
          <Pill tone="amber" icon={<Compass size={11} />}>
            In the maze
          </Pill>
        )}
      </header>
      {p.vanished && <p className="m-0 text-[0.6875rem] text-amber-200">{vanishNote(p.vanished)}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone="purple" mono title="Boss Quantum Basalts, before bonuses. Lost on death.">
          {p.alive ? `Run Quantum Basalts ${p.quantumBasaltsEarned}` : `Run Quantum Basalts ${p.quantumBasaltsEarned} (forfeit)`}
        </Pill>
        <Pill tone="emerald" mono title="Quantum Basalts from passing. Kept even on death.">
          Safe Quantum Basalts {p.quantumBasaltsPassed}
        </Pill>
        <Pill tone="indigo" mono title="Devotions earned this run">
          {p.devotions} Devotions
        </Pill>
        <FortuneDiceBadge
          player={p}
          busy={readOnly || Boolean(sent && !sent.error)}
          onUse={isMine && !readOnly ? onUseFortune : undefined}
        />
      </div>
      {p.alive && isMine && character && (
        <PlayerHpCard
          runId={runId}
          characterId={p.characterId}
          parts={maxHpParts(character, p)}
          stored={storedHp}
          canEdit={!readOnly}
        />
      )}
      {summary && !open && <p className="m-0 text-[0.6875rem] text-stone-300">{summary}</p>}
      <CounterList player={p} />
      {(p.reprieves?.length ?? 0) > 0 && (
        <p className="m-0 text-[0.6875rem] text-emerald-200/80">
          {p.reprieves!.map((r) => `Floor ${r.floor} Reprieve: ${describeReprieve(r)}`).join(' · ')}
        </p>
      )}
      {isMine && <RecoveryPanel player={p} busy={readOnly || Boolean(sent && !sent.error)} onSpend={onSpend} />}
      {!p.alive && (
        <p className="m-0 text-[0.6875rem] text-rose-300">
          Fell on floor {p.diedOnFloor} · locked out {p.lockoutDays} days
        </p>
      )}
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cx(
          'cursor-pointer self-start rounded-lg border px-2.5 py-1.5 text-xs font-semibold',
          open ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : 'border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800',
        )}
      >
        {open ? 'Hide boons' : 'Boons'}
      </button>
      {open && <BoonList player={p} />}
    </section>
  )
}
