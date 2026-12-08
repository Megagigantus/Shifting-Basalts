// DM screen: the current room in full (the main stage), with a Reveal button
// for each part players can't see yet.
import { useState } from 'react'
import { Crown, DoorOpen, Eye, Sparkles, TriangleExclamationPoint } from 'lucide-react'
import type { RunState } from '../model/run'
import {
  changePuddles,
  clearPuddles,
  declineReprieve,
  enterRoom,
  nextRoomRound,
  previousRoomRound,
  puddlesInPlay,
  rerollBoss,
  rerollRoom,
  hide,
  reveal,
  ringAdvance,
  ringPullBack,
  ringReset,
  roomRound,
  springTrick,
  startFloor,
} from '../rules/roomFlow'
import {
  TRICK_LINE_DIRS,
  detectTrickLineDir,
  hasSpringLine,
  trickLineSquares,
  type TrickLineDir,
} from '../rules/trickLines'
import { ringOf } from '../rules/closingRing'
import { ClosingRingNote } from './ClosingRing'
import { PuddleBar } from './PuddleBar'
import { RoundStrip } from './RoundStrip'
import { bossOf } from '../rules/bosses'
import { EMBEDDED_LORE_DECK } from '../lore/deck'
import { DmFight } from './DmFight'
import { ForgeOptions } from './ForgePanel'
import { PostBossScene, ReprieveScene } from './Scene'
import { ShrinePanel } from './ShrinePanel'
import { RoomCard } from './RoomCard'
import { DmBattleMap } from './DmBattleMap'
import { RevealControl } from './RevealControl'
import { ReprieveChoices } from './ReprieveChoices'
import { applyChoice } from '../rules/draftChoice'
import { forgeUsesLeft } from '../rules/forge'
import { roomConditionMet } from '../rules/draftFlow'
import {
  conditionOf,
  elevationOf,
  flavorText,
  lightingName,
  oddityText,
  shapeOf,
  sizeOf,
  terrainOf,
  trickNumbers,
  trickOf,
  trueExitDC,
} from '../rules/rooms'
import { ConfirmButton } from '../ui/ConfirmButton'
import { Panel, SectionLabel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { PRIMARY_BUTTON, SMALL_BUTTON, WELL } from '../ui/styles'
import { cx, type Tone } from '../ui/tone'

type Step = (s: RunState) => RunState

interface Props {
  state: RunState
  busy: boolean
  act: (step: Step, confirmText?: string) => void
  part?: 'all' | 'map' | 'room' | 'fight'
}

const KIND_LABELS = { combat: 'Combat room', elite: 'Elite room', reprieve: 'Reprieve', boss: 'Boss room' }
const KIND_TONES: Record<keyof typeof KIND_LABELS, Tone> = { combat: 'stone', elite: 'amber', reprieve: 'emerald', boss: 'rose' }
const LINE_DIR_LABELS: Record<TrickLineDir, string> = {
  ns: 'N–S',
  ew: 'E–W',
  nesw: 'NE–SW',
  nwse: 'NW–SE',
}

export function DmRoom({ state, busy, act, part = 'all' }: Props) {
  const [showRoomArt, setShowRoomArt] = useState(false)
  const [linePicker, setLinePicker] = useState<{ trickId: string; dir: TrickLineDir } | null>(null)
  const { run } = state
  const room = state.dm?.room ?? null

  if (run.awaitingChoice) {
    return (
      <Panel>
        <PostBossScene
          state={state}
          forDm
          forgeBack={
            <ForgeOptions
              players={state.players}
              usesLeft={forgeUsesLeft(state)}
              busy={busy}
              onUse={(id, forge) => act((s) => applyChoice(s, id, { action: 'forge', forge }, Math.random))}
            />
          }
        />
        <ShrinePanel state={state} forDm />
      </Panel>
    )
  }

  if (!room) {
    return (
      <Panel title="No room yet">
        <p className="m-0 text-xs text-stone-400">No room has been generated here yet.</p>
        <button
          type="button"
          disabled={busy}
          className={`${PRIMARY_BUTTON} self-start`}
          onClick={() => act((s) => (s.dm?.floorPlan?.length ? enterRoom(s, Math.random) : startFloor(s, Math.random)))}
        >
          Generate this room
        </button>
      </Panel>
    )
  }

  const shape = shapeOf(room.shape)
  const numbers = trickNumbers(room.floor, run.partyLevel)
  const falseWall = room.terrain.includes('false-wall')
  const hiddenIcons = new Set([
    ...(falseWall && !room.revealed.falseWall ? ['false-wall'] : []),
    ...room.tricks.filter((t) => !t.revealed).map((t) => t.id),
  ])
  const where = `Floor ${room.floor}${room.kind !== 'boss' ? ` · Room ${room.room}` : ''} · ${KIND_LABELS[room.kind]}`
  const bossId = room.boss?.id
  const bossOpeningScene = bossId
    ? EMBEDDED_LORE_DECK.cards.find(
        (card) => card.trigger.key === `boss_defeated:${bossId}` && card.openingScene,
      )?.openingScene
    : undefined

  const isFight = room.kind === 'combat' || room.kind === 'elite' || room.kind === 'boss'
  const showMap = part === 'all' || part === 'map'
  const showRoom = part === 'all' || part === 'room'
  const showFight = part === 'all' || part === 'fight'

  // Round counter (in fight rooms), map first (what the table plays on), then the room in full, then the fight.
  return (
    <>
      {showMap && (
        <>
          {isFight && (
            <RoundStrip
              round={roomRound(room, run.pressures)}
              busy={busy}
              shiftReminder={room.kind === 'boss' || (room.shifts?.length ?? 0) > 0}
              onNext={() => act(nextRoomRound)}
              onBack={() => act(previousRoomRound)}
            />
          )}
          <DmBattleMap state={state} room={room} busy={busy} act={act} />
        </>
      )}

      {showRoom && (
        <Panel
          tone={KIND_TONES[room.kind]}
          title={`${KIND_LABELS[room.kind]} · floor ${room.floor}${room.kind !== 'boss' ? `, room ${room.room}` : ''}`}
          actions={
            <ConfirmButton tone="amber" disabled={busy} confirmLabel="Yes, reroll the room" onConfirm={() => act((s) => rerollRoom(s, Math.random))}>
              Reroll room
            </ConfirmButton>
          }
        >
          {room.kind === 'reprieve' ? (
            <>
              <ReprieveScene />
              <ReprieveChoices
                state={state}
                players={state.players}
                busy={busy}
                onChoose={(characterId, choice) => act((s) => applyChoice(s, characterId, choice, Math.random))}
              />
            </>
          ) : (
            <>
              {room.map && (
                <button
                  type="button"
                  aria-expanded={showRoomArt}
                  onClick={() => setShowRoomArt((v) => !v)}
                  className={cx(SMALL_BUTTON, 'self-start')}
                >
                  {showRoomArt ? 'Hide room art & icons' : 'Show room art & icons'}
                </button>
              )}
              {(!room.map || showRoomArt) && (
                <RoomCard
                  eyebrow={where}
                  shape={room.shape}
                  size={room.size}
                  lighting={room.lighting}
                  exits={room.exits}
                  trueExit={room.trueExit}
                  terrain={room.terrain}
                  tricks={room.tricks.map((t) => t.id)}
                  hidden={hiddenIcons}
                  arenaId={room.boss?.id}
                  arenaName={room.boss ? `${bossOf(room.boss.id).name}'s arena` : undefined}
                />
              )}
            </>
          )}

        <ClosingRingNote
          ring={ringOf(room, run.pressures)}
          pressures={run.pressures}
          floor={room.floor}
          partyLevel={run.partyLevel}
          room={room}
          controls={{
            busy,
            onAdvance: () => act(ringAdvance),
            onPullBack: () => act(ringPullBack),
            onReset: () => act(ringReset),
          }}
        />

        {isFight && puddlesInPlay(state) && (
          <PuddleBar
            puddles={room.puddles ?? {}}
            controls={{
              busy,
              onChange: (id, d) => act((s) => changePuddles(s, id, d)),
              onClear: () => act(clearPuddles),
            }}
          />
        )}

        {room.kind === 'reprieve' && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
            <span className="mr-auto">A safe room. Each player chooses Rest (a Short Rest without the hour) or Reflect (level up one boon).</span>
            <ConfirmButton
              tone="amber"
              disabled={busy}
              confirmLabel="Yes, fight instead"
              onConfirm={() => act((s) => declineReprieve(s, Math.random))}
            >
              Decline it and fight
            </ConfirmButton>
          </div>
        )}

        {state.dm?.bossId && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-stone-200">
            <Crown size={14} className="text-rose-300" />
            <span className="mr-auto">
              {room.kind === 'boss' ? "This floor's boss" : 'Waiting at the end of this floor'}:{' '}
              <strong className="text-rose-200">{bossOf(state.dm.bossId).name}</strong>{' '}
              <span className="text-stone-400">(DM only until its room starts)</span>
            </span>
            <ConfirmButton
              tone="amber"
              disabled={busy}
              confirmLabel="Yes, swap the boss"
              onConfirm={() => act((s) => rerollBoss(s, Math.random))}
            >
              Reroll boss
            </ConfirmButton>
          </div>
        )}

        {bossOpeningScene && (
          <div className="flex flex-col gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-stone-200">
            <SectionLabel className="text-rose-200">Opening scene (DM only)</SectionLabel>
            <p className="m-0 italic text-stone-200">{bossOpeningScene}</p>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {room.boss ? (
            <Pill tone="rose">Boss arena · 14 × 14 squares (70 ft)</Pill>
          ) : (
            <>
              <Pill title={shape.description}>Shape: {shape.name}</Pill>
              <Pill>
                Size: {sizeOf(room.size).name} ({sizeOf(room.size).feet} ft)
              </Pill>
              <Pill>Elevation: {elevationOf(room.elevation).name}</Pill>
            </>
          )}
          <Pill tone="amber">Lighting: {lightingName(room.lighting)}</Pill>
          <Pill tone="sky" icon={<DoorOpen size={11} />}>
            {room.exits} doorway{room.exits === 1 ? '' : 's'}
          </Pill>
        </div>
        {!room.boss && <p className="m-0 text-[0.6875rem] text-stone-400">{shape.description}</p>}

        {room.exits > 1 && (
          <div className={cx(WELL, 'flex flex-wrap items-center gap-2 text-xs')}>
            <span className="mr-auto">
              True exit: <strong className="text-emerald-300">#{room.trueExit}</strong>{' '}
              <span className="text-stone-400">(Survival DC {trueExitDC(room.floor)})</span>
            </span>
            <RevealControl shown={room.revealed.trueExit} busy={busy} onReveal={() => act((s) => reveal(s, 'trueExit'))} onHide={() => act((s) => hide(s, 'trueExit'))} />
          </div>
        )}

        <SectionLabel>Room details</SectionLabel>
        <ul className="m-0 list-none flex flex-col gap-1 p-0 text-xs text-stone-300">
          {flavorText(room).map((line) => (
            <li key={line}>• {line}</li>
          ))}
        </ul>

        <SectionLabel>Terrain</SectionLabel>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {room.terrain.map((id) => {
            const hiddenWall = id === 'false-wall' && falseWall && !room.revealed.falseWall
            return (
              <div key={id} className={cx(WELL, 'flex flex-col gap-1', hiddenWall && 'border-rose-500/40 bg-rose-950/30')}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <strong className="text-xs text-stone-100">{terrainOf(id).name}</strong>
                  {id === 'false-wall' && falseWall && (
                    <RevealControl shown={room.revealed.falseWall} busy={busy} onReveal={() => act((s) => reveal(s, 'falseWall'))} onHide={() => act((s) => hide(s, 'falseWall'))} />
                  )}
                </div>
                <p className="m-0 text-[0.6875rem] text-stone-400">{terrainOf(id).effect}</p>
              </div>
            )
          })}
        </div>

        {room.oddity !== null && (
          <div className="flex flex-col gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <strong className="flex items-center gap-1.5 text-xs text-violet-200">
                <Sparkles size={13} /> Oddity
              </strong>
              <RevealControl shown={room.revealed.oddity} busy={busy} onReveal={() => act((s) => reveal(s, 'oddity'))} onHide={() => act((s) => hide(s, 'oddity'))} />
            </div>
            <p className="m-0 text-[0.6875rem] text-stone-300">{oddityText(room.oddity)}</p>
          </div>
        )}

        {room.tricks.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <SectionLabel>Tricks</SectionLabel>
              <Pill tone="rose" mono>
                DC {numbers.dc}
              </Pill>
              <Pill tone="rose" mono>
                {numbers.damage}
              </Pill>
            </div>
            <div className="flex flex-col gap-2">
              {room.tricks.map((t) => {
                const trick = trickOf(t.id)
                const map = room.map ?? null
                const linePiece = map && hasSpringLine(t.id) ? map.pieces.find((p) => p.key === `trick:${t.id}`) : undefined
                const activeDir = linePicker?.trickId === t.id ? linePicker.dir : null
                const previewSquares =
                  activeDir !== null && map && linePiece
                    ? trickLineSquares(map.squares, linePiece.x, linePiece.y, activeDir)
                    : []
                return (
                  <div key={t.id} className="flex flex-col gap-1 rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <strong className="flex items-center gap-1.5 text-xs text-rose-200">
                        <TriangleExclamationPoint size={13} /> {trick.name}
                        <span className="font-normal text-stone-500">floor {trick.floor} trick</span>
                      </strong>
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        <RevealControl
                          shown={t.revealed}
                          busy={busy}
                          label="Show"
                          shownLabel="Shown"
                          onReveal={() => act((s) => reveal(s, { trick: t.id }))}
                          onHide={() => act((s) => hide(s, { trick: t.id }))}
                        />
                        <button
                          type="button"
                          className={SMALL_BUTTON}
                          disabled={busy}
                          onClick={() => {
                            if (map && linePiece) {
                              const initial =
                                detectTrickLineDir(map.areas) ??
                                TRICK_LINE_DIRS[Math.floor(Math.random() * TRICK_LINE_DIRS.length)]
                              setLinePicker({ trickId: t.id, dir: initial })
                            } else {
                              setLinePicker(null)
                              act((s) => springTrick(s, t.id))
                            }
                          }}
                        >
                          Spring
                        </button>
                        {(t.sprung ?? 0) > 0 && (
                          <span className="text-[0.6875rem] text-stone-400">Sprung ×{t.sprung}</span>
                        )}
                      </span>
                    </div>
                    {activeDir !== null && map && linePiece && (
                      <div className={cx(WELL, 'my-1 flex flex-wrap items-center gap-1.5')}>
                        {TRICK_LINE_DIRS.map((dir) => (
                          <button
                            key={dir}
                            type="button"
                            aria-pressed={activeDir === dir}
                            disabled={busy}
                            className={cx(
                              SMALL_BUTTON,
                              activeDir === dir && 'border-rose-400/70 bg-rose-500/25 text-rose-100',
                            )}
                            onClick={() => setLinePicker({ trickId: t.id, dir })}
                          >
                            {LINE_DIR_LABELS[dir]}
                          </button>
                        ))}
                        <span className="mr-auto text-[0.6875rem] text-stone-400">
                          Chasm: {previewSquares.length} squares
                        </span>
                        <button
                          type="button"
                          className={cx(SMALL_BUTTON, 'border-rose-400/70 bg-rose-500/25 text-rose-100')}
                          disabled={busy}
                          onClick={() => {
                            const squares = trickLineSquares(map.squares, linePiece.x, linePiece.y, activeDir)
                            setLinePicker(null)
                            act((s) => springTrick(s, t.id, squares))
                          }}
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          className={SMALL_BUTTON}
                          disabled={busy}
                          onClick={() => setLinePicker(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                    <p className="m-0 text-[0.6875rem] text-stone-300">
                      <span className="text-stone-500">Trigger:</span> {trick.trigger}
                    </p>
                    <p className="m-0 text-[0.6875rem] text-stone-300">
                      <span className="text-stone-500">Effect:</span> {trick.effect}
                    </p>
                    <p className="m-0 text-[0.6875rem] text-stone-300">
                      <span className="text-stone-500">Counterplay:</span> {trick.counterplay}
                    </p>
                  </div>
                )
              })}
            </div>
          </>
        )}

        {room.condition !== null && (
          <div className="flex flex-col gap-1.5 rounded-lg border border-rose-500/30 bg-stone-950/70 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <strong className="flex items-center gap-1.5 text-xs text-rose-300">
                <Eye size={13} /> DM secret condition
              </strong>
              {room.revealed.condition ? (
                <Pill tone="emerald">Met and shown</Pill>
              ) : (
                <ConfirmButton
                  tone="emerald"
                  disabled={busy}
                  confirmLabel="Yes, condition met"
                  onConfirm={() => act((s) => reveal(roomConditionMet(s, Math.random), 'condition'))}
                >
                  Condition met
                </ConfirmButton>
              )}
            </div>
            <p className="m-0 text-xs text-stone-200">{conditionOf(room.condition).condition}</p>
            <p className="m-0 text-[0.6875rem] text-stone-500">Hidden Sight hint: "{conditionOf(room.condition).hint}"</p>
            {!room.revealed.condition && (
              <p className="m-0 text-[0.625rem] text-stone-500">When met, players see it and every living player gets a hidden offer of 2 gifts.</p>
            )}
          </div>
        )}
        </Panel>
      )}

      {showFight && <DmFight state={state} room={room} busy={busy} act={act} />}
    </>
  )
}
