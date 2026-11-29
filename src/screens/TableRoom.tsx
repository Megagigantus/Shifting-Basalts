// Table display room layout: widescreen two-column view on large screens
// (viewport-fitted battle map on the left, compact room/fight rail on the
// right) with fallback to PlayerRoom when the room has no map (e.g. Reprieve).
// Built only from run.roomView; never touches DM-only state.
import type { RunState } from '../model/run'
import { conditionOf, lightingName, trickNumbers, trickOf } from '../rules/rooms'
import { creatureOf } from '../rules/encounters'
import { bossOf, floorBossDc } from '../rules/bosses'
import { artUrl, phase2ArtId } from '../art'
import { Panel, SectionLabel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { WELL } from '../ui/styles'
import { cx, initials } from '../ui/tone'
import { ClosingRingNote } from './ClosingRing'
import { PlayerBattleMap } from './PlayerBattleMap'
import { stageOf } from '../rules/tableStage'
import { PhaseReveal } from './PhaseReveal'
import { PlayerRoom } from './PlayerRoom'
import { PuddleBar } from './PuddleBar'

/** "Bloodied" for one creature, "2 Bloodied" for some of a group, "all Bloodied" for the whole group. */
const bloodiedLabel = (count: number, bloodied: number) =>
  count === 1 ? 'Bloodied' : bloodied >= count ? 'all Bloodied' : `${bloodied} Bloodied`

const KIND_LABELS = { combat: 'Room', elite: 'Elite room', reprieve: 'Reprieve', boss: 'Boss room' }

interface Props {
  state: RunState
  layout?: 'balanced' | 'map'
}

export function TableRoom({ state, layout = 'balanced' }: Props) {
  const { run } = state
  const view = run.roomView
  if (!view) return null

  if (!view.map) {
    return <PlayerRoom state={state} me={null} readOnly myCharacterIds={[]} tableView />
  }

  const phaseReveal = view.bossId ? (
    <PhaseReveal runId={run.id} bossId={view.bossId} bloodied={Boolean(view.bossBloodied)} />
  ) : null

  if (layout === 'map') {
    return (
      <>
        {phaseReveal}
        <div className="flex flex-1 min-h-0 items-center justify-center">
          <div className="w-full">
            <PlayerBattleMap state={state} myIds={[]} readOnly showNote={false} labels={stageOf(state.run).labels} boardMaxWidth="min(calc(100vh - 7rem), 100%)" />
          </div>
        </div>
      </>
    )
  }

  const numbers = trickNumbers(view.floor, run.partyLevel)
  const bossArt = view.bossId
    ? (view.bossBloodied ? artUrl('bosses', phase2ArtId(view.bossId)) : null) ?? artUrl('bosses', view.bossId)
    : null
  const roomTone = view.kind === 'boss' ? 'rose' : view.kind === 'elite' ? 'amber' : view.kind === 'reprieve' ? 'emerald' : 'stone'

  return (
    <>
      {phaseReveal}
      <div className="grid grid-cols-1 gap-4 lg:h-full lg:min-h-0 lg:grid-cols-12">
      <div className="flex items-center justify-center lg:col-span-8 lg:min-h-0">
        <div className="w-full">
          <PlayerBattleMap state={state} myIds={[]} readOnly showNote={false} labels={stageOf(state.run).labels} boardMaxWidth="min(calc(100vh - 11rem), 100%)" />
        </div>
      </div>

      <aside className="flex flex-col gap-3 lg:col-span-4 lg:min-h-0 lg:overflow-y-auto">
        <Panel
          tone={roomTone}
          title={
            <span className="font-display text-base">
              {KIND_LABELS[view.kind]} · floor {view.floor}
              {view.kind !== 'boss' ? `, room ${view.room}` : ''}
            </span>
          }
          actions={typeof view.round === 'number' ? <Pill className="text-xs">Round {view.round}</Pill> : undefined}
        >
          <div className="flex flex-wrap gap-1.5">
            <Pill tone="amber" className="text-xs">
              {lightingName(view.lighting)}
            </Pill>
            <Pill tone="sky" className="text-xs">
              {view.exits} doorway{view.exits === 1 ? '' : 's'}
              {view.exits > 1 && (view.trueExit ? ` · #${view.trueExit} is the true exit` : ' · only one leads on')}
            </Pill>
          </div>
        </Panel>

        {view.bossId && (
          <Panel tone="rose">
            <div className="flex items-center gap-3">
              {bossArt && (
                <div className="box-border h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-rose-500/40 bg-stone-950">
                  <img src={bossArt} alt="" className="h-full w-full object-cover" />
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-1">
                <strong className="font-display text-lg font-bold text-rose-100">{bossOf(view.bossId).name}</strong>
                {view.bossBloodied && (
                  <Pill tone="rose" className="self-start text-xs">
                    Bloodied
                  </Pill>
                )}
              </div>
            </div>
          </Panel>
        )}

        {(view.enemies?.length ?? 0) > 0 && (
          <Panel>
            <SectionLabel>Enemies</SectionLabel>
            {/* Only revealed creatures are in view.enemies. */}
            <div className="flex flex-col gap-2">
              {view.enemies!.map((e, i) => {
                const url = artUrl('creatures', e.creatureId)
                const name = creatureOf(e.creatureId).name
                return (
                  <div key={`${e.creatureId}-${i}`} className={cx(WELL, 'flex items-center gap-2.5')}>
                    {url ? (
                      <div className="box-border h-10 w-10 shrink-0 overflow-hidden rounded-full border border-stone-700 bg-stone-950">
                        <img src={url} alt="" className="h-full w-full object-cover" />
                      </div>
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-stone-700 bg-stone-800 font-mono text-xs text-stone-400">
                        {initials(name)}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 text-sm font-semibold text-stone-100">
                      {e.count > 1 && `${e.count} × `}
                      {name}
                    </span>
                    {(e.bloodied ?? 0) > 0 && (
                      <Pill tone="rose" className="text-xs">
                        {bloodiedLabel(e.count, e.bloodied!)}
                      </Pill>
                    )}
                  </div>
                )
              })}
            </div>
          </Panel>
        )}

        <ClosingRingNote ring={view.ring ?? null} pressures={run.pressures} floor={view.floor} partyLevel={run.partyLevel} room={view} />
        <PuddleBar puddles={Object.fromEntries((view.puddles ?? []).map((p) => [p.id, p.count]))} />

        {view.shifts?.map((id) => {
          const action = bossOf(id).shiftAction
          return (
            <p key={id} className="m-0 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-sm text-amber-100">
              <strong>Shift Action: {action.name}.</strong> {action.text.replace(/\{dc\}/g, String(floorBossDc(view.floor, run.partyLevel)))}
            </p>
          )
        })}

        {view.tricks.length > 0 && (
          <Panel tone="rose">
            <SectionLabel>Room tricks found</SectionLabel>
            <div className="flex flex-col gap-2">
              {view.tricks.map((id) => (
                <div key={id} className="flex flex-col gap-1 rounded-lg border border-rose-500/30 bg-rose-950/20 p-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm text-rose-200">{trickOf(id).name}</strong>
                    <Pill tone="rose" mono className="text-xs">
                      DC {numbers.dc}
                    </Pill>
                    <Pill tone="rose" mono className="text-xs">
                      {numbers.damage}
                    </Pill>
                  </div>
                  <p className="m-0 text-xs text-stone-300">{trickOf(id).effect}</p>
                </div>
              ))}
            </div>
          </Panel>
        )}

        {view.condition !== null && (
          <p className="m-0 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-100">
            <strong>Thils approves:</strong> {conditionOf(view.condition).condition}
          </p>
        )}
      </aside>
      </div>
    </>
  )
}
