// DM screen: the run in progress. Every button runs one step from
// rules/runFlow.ts or rules/draftFlow.ts, then saves the new state. While
// open, it also applies players' draft choices sent from their devices.
import { portraitHonors } from '../rules/portraitHonors'
import { Portrait } from '../ui/Portrait'
import { useEffect, useRef, useState } from 'react'
import { Compass, Crosshair, Hourglass, LayoutGrid, Skull, Sparkles } from 'lucide-react'
import { lostAndFoundLeft, returnFromMaze, vanishNote, vanishTiming } from '../rules/lostAndFound'
import type { Character } from '../model/character'
import type { RoomKind, RunPlayer, RunResult, RunState } from '../model/run'
import { floorInfo, LAST_FLOOR, PRESSURES, passQuantumBasalts } from '../rules/run'
import {
  canExtract,
  descend,
  isBossRoom,
  lootKeptIfExtracting,
  markDead,
  waitingOn,
} from '../rules/runFlow'
import { canTriggerClass, classTriggerMet, rerollsLeft } from '../rules/draftFlow'
import { finishRoom } from '../rules/progress'
import { DmLootPanel, ExtractPanel, VaultPanel } from './LootScreens'
import { FortuneDiceBadge } from './FortuneDice'
import { setFortuneDice, spendFortuneDie } from '../rules/fortune'
import { RecoveryEditor, RecoveryPanel } from './RecoveryPanel'
import { RECOVERY_TRACKS, refreshRecovery, trackRank } from '../rules/recovery'
import { describeReprieve } from '../rules/reprieve'
import { CounterList, CountersEditor } from './CountersPanel'
import { clearLootDone, useExitVotes, useLootDone, useLootRequests, usePlayerHp } from '../runStore'
import { maxHpParts } from '../rules/playerHp'
import { PlayerHpCard } from './PlayerHpCard'
import { ExitVoteTally } from './ExitVote'
import { StageControls } from './StageControls'
import { StageCueBar } from './StageCueBar'
import { CustomLoreCard } from './CustomLoreCard'
import { DmScratchpad } from './DmScratchpad'
import { useTelemetryRecorder } from './useTelemetryRecorder'
import { TelemetryPanel } from './TelemetryPanel'
import { applyChoice } from '../rules/draftChoice'
import { classHiddenBoon } from '../rules/draft'
import { applyChoiceDoc, cancelRun, saveRunState, useChoices, type ChoiceDoc } from '../runStore'
import { boonSummary, hiddenBoon } from '../rules/boons'
import { PlayerBoons } from './PlayerBoons'
import { DraftOffers } from './DraftOffers'
import { DmRoom } from './DmRoom'
import { DispatchPanel } from './DispatchPanel'
import { startFloor } from '../rules/roomFlow'
import { proficiencyBonus } from '../rules/proficiency'
import { ConfirmButton } from '../ui/ConfirmButton'
import { Panel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { QUIET_BUTTON } from '../ui/styles'
import { cx, toneClasses } from '../ui/tone'
import { averageBoonLevel } from '../rules/boonLevel'

const ROOM_LABELS = { combat: 'Combat', elite: 'Elite', reprieve: 'Reprieve', boss: 'Boss' }

const SMALL_BUTTON = 'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50'
const ACTION_BUTTON = 'inline-flex items-center gap-1.5 rounded-lg border-0 px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50'

// Combat Focus is the default; this remembers when the DM picks the Detailed view instead.
const DETAILED_VIEW_KEY = 'sb.detailedView'

type FocusTab = 'fight' | 'room' | 'party'
const FOCUS_TABS: readonly { id: FocusTab; label: string }[] = [
  { id: 'fight', label: 'Fight & HP' },
  { id: 'room', label: 'Room & Secrets' },
  { id: 'party', label: 'Party' },
]

function savedCombatFocus(): boolean {
  try {
    return localStorage.getItem(DETAILED_VIEW_KEY) !== '1'
  } catch {
    return true
  }
}

function saveCombatFocus(on: boolean) {
  try {
    localStorage.setItem(DETAILED_VIEW_KEY, on ? '0' : '1')
  } catch {
    // Storage blocked (private window): the toggle still works for this session.
  }
}

interface Props {
  state: RunState
  characters: Character[]
  onEnded: (results: RunResult[], state: RunState) => void
}

export function RunTracker({ state, characters, onEnded }: Props) {
  const [busy, setBusy] = useState(false)
  // Which player's boons or draft panel is open, if any.
  const [open, setOpen] = useState<{ id: string; kind: 'boons' | 'draft' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshOnClear, setRefreshOnClear] = useState(true)
  const [combatFocus, setCombatFocus] = useState(savedCombatFocus)
  const [focusTab, setFocusTab] = useState<FocusTab>('fight')
  const { run, players } = state
  const requests = useLootRequests(run.id)
  const lootDone = useLootDone(run.id)
  const votes = useExitVotes(run.id)
  const playerHp = usePlayerHp(
    run.id,
    players.map((p) => p.characterId),
  )
  const telemetry = useTelemetryRecorder(state, characters, playerHp)
  const floor = floorInfo(run.floor)
  const bossRoom = isBossRoom(state)
  const waiting = waitingOn(state)
  const passValue = passQuantumBasalts(run.entryMultiplier)

  /** Run one step and save it. Steps throw if they aren't allowed right now. */
  async function act(step: (s: RunState) => RunState) {
    setError(null)
    let next: RunState
    try {
      next = step(state)
    } catch (err) {
      setError((err as Error).message)
      return
    }
    setBusy(true)
    try {
      const results = await saveRunState(next, state, characters)
      if (results) onEnded(results, next)
    } catch {
      setError('Could not save. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  /** Clear a room (or beat the boss): its loot, then everyone's draft (or Thils's Vault after the legendary boss). */
  const clearAndDraft = (kind: RoomKind) => {
    let cleared = false
    act((s) => {
      const next = finishRoom(s, kind, Math.random, { refreshRecovery: refreshOnClear })
      cleared = true
      return next
    })
    if (cleared) setRefreshOnClear(true)
  }
  const hasRecovery = players.some((p) => RECOVERY_TRACKS.some((t) => trackRank(p, t) > 0))
  // The generated room's kind (elite, Reprieve...), when this run has rooms.
  const roomKind = state.dm?.room?.kind ?? null

  // Apply players' choices as they arrive, one at a time. When one finishes,
  // bump `applied` so the effect looks again: if two choices arrived together,
  // the second would otherwise wait until something else on screen changed.
  const choices = useChoices(run.id)
  const applying = useRef(false)
  // The last choice applied (who, plus the whole doc, timestamp included), so
  // a choice is never applied twice while its deletion is still on its way.
  const lastApplied = useRef<string | null>(null)
  const [applied, setApplied] = useState(0)
  useEffect(() => {
    if (applying.current) return
    const next = Object.entries(choices).find(([id, c]) => !c.error && `${id}:${JSON.stringify(c)}` !== lastApplied.current)
    if (!next) return
    applying.current = true
    lastApplied.current = `${next[0]}:${JSON.stringify(next[1])}`
    applyChoiceDoc(state, next[0], next[1])
      .catch(() => setError('Could not apply a player\'s choice. Check your connection.'))
      .finally(() => {
        applying.current = false
        setApplied((n) => n + 1)
      })
  }, [choices, state, applied])

  async function cancel() {
    setBusy(true)
    try {
      await cancelRun(state)
    } catch {
      setError('Could not cancel the run.')
      setBusy(false)
    }
  }

  const isFightRoom = roomKind === 'combat' || roomKind === 'elite' || roomKind === 'boss'
  const applies = !run.awaitingChoice && isFightRoom
  const focusOn = combatFocus && applies

  const toggleCombatFocus = () => {
    const next = !combatFocus
    setCombatFocus(next)
    saveCombatFocus(next)
  }

  const toggle = (id: string, kind: 'boons' | 'draft') => {
    const next = open?.id === id && open.kind === kind ? null : { id, kind }
    setOpen(next)
    if (next && focusOn) setFocusTab('party')
  }

  const where = run.awaitingChoice
    ? `Floor ${run.floor} boss defeated`
    : bossRoom
      ? run.floor === LAST_FLOOR
        ? 'Floor 5: the legendary boss'
        : `Floor ${run.floor}: boss room`
      : `Floor ${run.floor}: room ${run.room} of ${floor.rooms}`
  const roomLabel = run.awaitingChoice ? 'Post-boss' : bossRoom ? 'Boss' : roomKind ? ROOM_LABELS[roomKind] : null

  const blocked = busy || waiting.length > 0
  const roomButton = (label: string, onClick: () => void, tone: 'emerald' | 'sky' | 'indigo' = 'emerald') => (
    <button type="button" disabled={blocked} onClick={onClick} className={cx(ACTION_BUTTON, toneClasses[tone].button)}>
      {label}
    </button>
  )

  // The open panel hides itself once there's nothing to show (e.g. the draft was picked).
  const openPlayer = open
    ? players.find((p) => p.characterId === open.id && p.alive && (open.kind === 'boons' || p.draft || p.hiddenOffer))
    : undefined
  const openCharacter = openPlayer ? characters.find((c) => c.id === openPlayer.characterId) : undefined

  const openPlayerPanel = openPlayer && open && (
    <Panel
      tone={open.kind === 'draft' ? 'violet' : 'stone'}
      title={open.kind === 'draft' ? `${openPlayer.name}'s draft` : `${openPlayer.name}'s boons`}
      actions={
        <button type="button" onClick={() => setOpen(null)} className={QUIET_BUTTON}>
          Close
        </button>
      }
    >
      {open.kind === 'boons' ? (
        <>
          <PlayerBoons player={openPlayer} character={openCharacter} busy={busy} act={act} />
          <CountersEditor player={openPlayer} busy={busy} act={act} />
          <RecoveryEditor player={openPlayer} busy={busy} act={act} />
        </>
      ) : (
        <DraftOffers
          player={openPlayer}
          who={openPlayer.name}
          passValue={passValue}
          rerollsLeft={rerollsLeft(openPlayer, run.floor)}
          busy={busy}
          onChoose={(choice) => act((s) => applyChoice(s, openPlayer.characterId, choice, Math.random))}
        />
      )}
    </Panel>
  )

  const partyCards = players.map((p) => (
    <PlayerCard
      key={p.characterId}
      runId={run.id}
      player={p}
      character={characters.find((c) => c.id === p.characterId)}
      storedHp={playerHp[p.characterId]}
      sent={choices[p.characterId]}
      open={open?.id === p.characterId ? open.kind : null}
      floor={run.floor}
      canTrigger={canTriggerClass(state, p)}
      busy={busy}
      act={act}
      onToggle={(kind) => toggle(p.characterId, kind)}
    />
  ))

  const roomsClearedPanel = run.log.length > 0 && (
    <Panel title={`Rooms cleared (${run.log.length})`}>
      <ol className="m-0 max-h-40 flex flex-col gap-0.5 overflow-y-auto pl-5 font-mono text-[0.6875rem] text-stone-400">
        {run.log.map((entry, i) => (
          <li key={i}>
            Floor {entry.floor}, {entry.kind === 'boss' ? 'boss' : `room ${entry.room}`}: {ROOM_LABELS[entry.kind]}
          </li>
        ))}
      </ol>
    </Panel>
  )

  return (
    <div className="flex flex-col gap-4">
      {/* Run banner: where the party is, the rules in force, and the room buttons. */}
      <Panel hero tone="amber" className="floor-glow">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone="amber">
                Floor {run.floor} of {LAST_FLOOR}
              </Pill>
              {roomLabel && <Pill tone={bossRoom ? 'rose' : 'stone'}>{roomLabel}</Pill>}
              <Pill tone="stone">Hazard {floor.hazard}</Pill>
              {run.pressures.map((id) => (
                <Pill key={id} tone="rose">
                  {PRESSURES.find((p) => p.id === id)?.name ?? id}
                </Pill>
              ))}
            </div>
            <h2 className="m-0 text-base font-bold text-stone-50">{where}</h2>
            <p className="m-0 text-[0.6875rem] text-stone-400">
              Party level {run.partyLevel} · avg boon level {+averageBoonLevel(state.players).toFixed(1)} · rewards ×{run.entryMultiplier}
              {run.pressureBonusPercent > 0 && ` · Pressures +${run.pressureBonusPercent}%`}
              {(run.extraPressuresBonusPercent ?? 0) > 0 && ` · Extra Pressures +${run.extraPressuresBonusPercent}%`}
              {(run.deepPocketsPercent ?? 0) > 0 && ` · Deep Pockets +${run.deepPocketsPercent}% loot kept`}
              {' · '}
              Loot kept if extracting now:{' '}
              <span className="font-semibold text-stone-200">
                {canExtract(state) ? `${lootKeptIfExtracting(state)}%` : 'opens after a boss'}
              </span>
            </p>
          </div>
          <div
            className="rounded-xl border border-stone-800 bg-stone-950/80 px-3 py-1.5 text-center"
            title="Players find this run automatically when they sign in"
          >
            <div className="text-[0.625rem] font-semibold uppercase tracking-wider text-stone-500">Join code</div>
            <div className="font-mono text-base font-bold tracking-widest text-amber-300">{run.joinCode}</div>
          </div>
        </div>

        {waiting.length > 0 && (
          <p className="m-0 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <Hourglass size={14} /> Waiting on choices from {waiting.join(', ')}.
          </p>
        )}

        <ExitVoteTally state={state} votes={votes} />

        {/* Two columns on wide screens: TV + Live cues, then Custom lore card + DM notes. */}
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
          <StageControls state={state} busy={busy} act={act} />
          <StageCueBar state={state} busy={busy} act={act} />
          <CustomLoreCard runId={run.id} />
          <DmScratchpad runId={run.id} />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-800 bg-stone-950/70 p-2.5">
          {run.awaitingChoice ? (
            <>
              {run.floor < LAST_FLOOR &&
                roomButton(`Descend to floor ${run.floor + 1}`, () => act((s) => startFloor(descend(s), Math.random)), 'indigo')}
              <button
                type="button"
                disabled={busy || Boolean(run.lootCall)}
                onClick={() => {
                  // A fresh loot call: everyone chooses again, then the share opens.
                  const doneIds = Object.keys(lootDone).filter((id) => lootDone[id])
                  clearLootDone(run.id, doneIds)
                    .catch(() => {})
                    .finally(() => act((s) => ({ ...s, run: { ...s.run, lootCall: true } })))
                }}
                className={cx(ACTION_BUTTON, toneClasses.sky.button)}
              >
                {run.floor >= LAST_FLOOR ? 'Finish the full clear…' : `Extract (keep ${lootKeptIfExtracting(state)}%)…`}
              </button>
            </>
          ) : bossRoom ? (
            roomButton('Boss defeated', () => clearAndDraft('boss'))
          ) : roomKind === 'reprieve' ? (
            roomButton('Take the Reprieve', () => clearAndDraft('reprieve'))
          ) : roomKind ? (
            roomButton(roomKind === 'elite' ? 'Elite room cleared' : 'Room cleared', () => clearAndDraft(roomKind))
          ) : (
            <>
              {roomButton('Combat room cleared', () => clearAndDraft('combat'))}
              {roomButton('Elite room cleared', () => clearAndDraft('elite'))}
              {roomButton('Reprieve room', () => clearAndDraft('reprieve'))}
            </>
          )}
          {!run.awaitingChoice && hasRecovery && (
            <>
              <label
                className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-300"
                title="Untick to skip the recovery point refresh on the next clear."
              >
                <input
                  type="checkbox"
                  checked={refreshOnClear}
                  disabled={busy}
                  onChange={(e) => setRefreshOnClear(e.target.checked)}
                  className="cursor-pointer accent-amber-500"
                />
                Refresh recovery points
              </label>
              <ConfirmButton
                disabled={busy}
                tone="amber"
                confirmLabel="Yes, replace leftover points"
                keepLabel="Keep"
                onConfirm={() => act((s) => refreshRecovery(s))}
                className={cx(SMALL_BUTTON, 'border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800')}
              >
                Refresh points now
              </ConfirmButton>
            </>
          )}
          {busy && <span className="text-xs text-stone-400">Saving…</span>}
          <span className="ml-auto">
            <ConfirmButton disabled={busy} confirmLabel="Yes, cancel the run" keepLabel="Keep the run" onConfirm={cancel}>
              Cancel run
            </ConfirmButton>
          </span>
        </div>
        <p className="m-0 text-[0.6875rem] text-stone-500">
          Cancelling rolls the run back: it's deleted, and nobody gets its Basalts, Devotions, loot or lockouts. Characters are left
          as they were before it started, except anything a player spent from their bank during the run.
        </p>
        {error && <p className="m-0 text-xs text-rose-300">{error}</p>}
      </Panel>

      {run.awaitingChoice && <DispatchPanel state={state} characters={characters} runEnded={false} />}

      {applies && (
        <div className="hidden lg:flex items-center justify-end">
          <div
            role="group"
            aria-label="Fight layout"
            className="inline-flex items-center gap-0.5 rounded-lg border border-stone-800 bg-stone-900/80 p-0.5"
          >
            {[
              { focus: true, label: 'Combat focus', icon: <Crosshair size={14} /> },
              { focus: false, label: 'Detailed view', icon: <LayoutGrid size={14} /> },
            ].map((option) => {
              const active = combatFocus === option.focus
              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) toggleCombatFocus()
                  }}
                  className={cx(
                    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors',
                    active
                      ? 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                      : 'border-transparent bg-transparent text-stone-400 hover:bg-stone-800 hover:text-stone-200',
                  )}
                >
                  {option.icon} {option.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {focusOn ? (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="min-w-0 flex flex-col gap-4 lg:col-span-7">
              <DmRoom state={state} busy={busy} act={act} part="map" />
            </div>

            <div className="min-w-0 flex flex-col gap-3 lg:col-span-5 lg:self-start lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
              <div
                role="tablist"
                aria-label="Combat focus panels"
                className="flex shrink-0 gap-1 overflow-x-auto rounded-xl border border-stone-800 bg-stone-950/80 p-1"
              >
                {FOCUS_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={focusTab === t.id}
                    onClick={() => setFocusTab(t.id)}
                    className={cx(
                      SMALL_BUTTON,
                      'flex-1 justify-center whitespace-nowrap',
                      focusTab === t.id
                        ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                        : 'border-transparent bg-transparent text-stone-400 hover:bg-stone-800 hover:text-stone-200',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {focusTab === 'fight' && <DmRoom state={state} busy={busy} act={act} part="fight" />}
              {focusTab === 'room' && <DmRoom state={state} busy={busy} act={act} part="room" />}
              {focusTab === 'party' && (
                <>
                  {openPlayerPanel}
                  <div className="flex flex-col gap-3" aria-label="Party">
                    {partyCards}
                  </div>
                </>
              )}
            </div>
          </div>

          <DmLootPanel state={state} busy={busy} act={act} requests={requests} />

          {roomsClearedPanel}

          <TelemetryPanel runId={run.id} entries={telemetry} />
        </>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Main column: the open player panel, then the room and the party's shared things. */}
          <div className="min-w-0 flex flex-col gap-4 lg:col-span-8">
            {openPlayerPanel}

            {run.lootCall && run.awaitingChoice && (
              <ExtractPanel
                state={state}
                busy={busy}
                act={act}
                requests={requests}
                done={lootDone}
                onClose={() => act((s) => ({ ...s, run: { ...s.run, lootCall: false } }))}
              />
            )}

            <VaultPanel state={state} busy={busy} act={act} />

            <DmRoom state={state} busy={busy} act={act} />

            <DmLootPanel state={state} busy={busy} act={act} requests={requests} />

            {roomsClearedPanel}

            <TelemetryPanel runId={run.id} entries={telemetry} />
          </div>

          {/* Sidebar: one card per player. */}
          <aside className="min-w-0 flex flex-col gap-3 lg:col-span-4" aria-label="Party">
            {partyCards}
          </aside>
        </div>
      )}
    </div>
  )
}

type Act = (step: (s: RunState) => RunState) => Promise<void>

interface CardProps {
  runId: string
  player: RunPlayer
  character: Character | undefined
  storedHp: number | undefined
  sent: ChoiceDoc | undefined
  open: 'boons' | 'draft' | null
  floor: number
  /** The class trigger can still fire for this player in this room. */
  canTrigger: boolean
  busy: boolean
  act: Act
  onToggle: (kind: 'boons' | 'draft') => void
}

/** A player's card in the sidebar: rewards so far, boons, counters, slot recovery and the DM's buttons. */
function PlayerCard({ runId, player: p, character, storedHp, sent, open, floor, canTrigger, busy, act, onToggle }: CardProps) {
  const vanishing = p.alive && !p.vanished ? vanishTiming(p) : null
  const classBoonId = p.draftProfile ? classHiddenBoon(p.draftProfile.classId) : null
  const classBoon = classBoonId ? hiddenBoon(classBoonId) : null
  const choosing = p.alive && (p.draft || p.hiddenOffer)
  const summary = boonSummary(p.slots, p.hiddenBoonId)
  const toggleClass = (on: boolean) =>
    cx(SMALL_BUTTON, on ? 'border-amber-500/40 bg-amber-500/20 text-amber-200' : 'border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800')

  return (
    <section
      className={cx(
        'flex flex-col gap-2.5 rounded-xl border bg-stone-900/90 p-3.5 text-stone-100',
        p.alive ? 'border-stone-800' : 'border-rose-500/30 opacity-75',
      )}
    >
      <header className="flex items-start gap-3">
        <Portrait portrait={character?.portrait} name={p.name} size="h-11 w-11" honors={portraitHonors(character)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="m-0 truncate text-sm font-bold">{p.name}</h3>
            {!p.alive ? (
              <Pill tone="rose" icon={<Skull size={11} />}>
                Fallen
              </Pill>
            ) : p.vanished ? (
              <Pill tone="amber" icon={<Compass size={11} />}>
                In the maze
              </Pill>
            ) : (
              choosing && <Pill tone={sent && !sent.error ? 'emerald' : 'violet'}>{sent && !sent.error ? 'Sent a choice' : 'Choosing…'}</Pill>
            )}
          </div>
          {character && (
            <div className="text-[0.6875rem] text-stone-400">
              Lv {character.level} · PB +{proficiencyBonus(character.level)}
            </div>
          )}
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-1.5">
        <Pill tone="purple" mono title="Boss Quantum Basalts, before Pressure bonuses. Lost on death.">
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
          busy={busy}
          onUse={() => act((s) => spendFortuneDie(s, p.characterId))}
          onSet={(n) => act((s) => setFortuneDice(s, p.characterId, n))}
        />
      </div>

      {p.alive && character && (
        <PlayerHpCard
          runId={runId}
          characterId={p.characterId}
          parts={maxHpParts(character, p)}
          stored={storedHp}
          canEdit
        />
      )}

      {summary && <p className="m-0 text-[0.6875rem] text-stone-300">{summary}</p>}
      {sent?.error && <p className="m-0 text-[0.6875rem] text-amber-300">Their last choice failed: {sent.error}</p>}
      <CounterList player={p} />
      {(p.reprieves?.length ?? 0) > 0 && (
        <p className="m-0 text-[0.6875rem] text-emerald-200/80">
          {p.reprieves!.map((r) => `Floor ${r.floor} Reprieve: ${describeReprieve(r)}`).join(' · ')}
        </p>
      )}
      <RecoveryPanel player={p} busy={busy} onSpend={(choice) => act((s) => applyChoice(s, p.characterId, choice, Math.random))} />

      {!p.alive && (
        <p className="m-0 text-[0.6875rem] text-rose-300">
          Fell on floor {p.diedOnFloor} · locked out {p.lockoutDays} days (rolled {p.lockoutRolls?.join(' + ')}
          {(p.quickReturnDays ?? 0) > 0 && `, Quick Return −${p.quickReturnDays}, minimum 1`})
        </p>
      )}

      {p.vanished && <p className="m-0 text-[0.6875rem] text-amber-200">{vanishNote(p.vanished)}</p>}

      {p.alive && (
        <div className="flex flex-wrap gap-1.5 border-t border-stone-800 pt-2.5">
          {(p.draft || p.hiddenOffer) && (
            <button type="button" aria-pressed={open === 'draft'} onClick={() => onToggle('draft')} className={toggleClass(open === 'draft')}>
              <Sparkles size={12} /> Draft
            </button>
          )}
          <button type="button" aria-pressed={open === 'boons'} onClick={() => onToggle('boons')} className={toggleClass(open === 'boons')}>
            Boons
          </button>
          {classBoon && (
            <ConfirmButton
              tone="violet"
              disabled={busy || !canTrigger}
              confirmLabel={`Yes, offer ${classBoon.name}`}
              onConfirm={() => act((s) => classTriggerMet(s, p.characterId))}
            >
              {canTrigger ? 'Class trigger' : 'Class trigger used'}
            </ConfirmButton>
          )}
          <span className="ml-auto">
            {p.vanished ? (
              <ConfirmButton
                tone="amber"
                disabled={busy}
                confirmLabel={`Yes, ${p.name} is back`}
                onConfirm={() => act((s) => returnFromMaze(s, p.characterId))}
              >
                <Compass size={12} /> Back in the room
              </ConfirmButton>
            ) : (
              <ConfirmButton
                disabled={busy}
                confirmLabel={vanishing ? `Yes, ${p.name} vanishes` : `Yes, ${p.name} died`}
                onConfirm={() => act((s) => markDead(s, p.characterId))}
              >
                <Skull size={12} /> Died
              </ConfirmButton>
            )}
          </span>
        </div>
      )}
      {p.alive && !p.vanished && (
        <p className="m-0 text-[0.625rem] text-stone-500">
          {vanishing
            ? `Died: Lost and Found (${lostAndFoundLeft(p)} left this run). They vanish into the maze instead of being expelled and ${
                vanishing === 'nextRoom' ? 'reappear at the start of the next room.' : 'return at the end of the round.'
              }`
            : `Died: expelled, loses this run's boss Basalts, locked out ${floor}d4 days.`}
        </p>
      )}
      {p.alive && classBoon && (
        <p className="m-0 text-[0.625rem] text-violet-300/80">
          Class trigger, once per room: {classBoon.condition}. Offers {classBoon.name}: {classBoon.effect}
        </p>
      )}
    </section>
  )
}
