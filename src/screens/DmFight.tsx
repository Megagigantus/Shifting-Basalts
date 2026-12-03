// DM screen: the fight in the current room. An encounter's creatures (with
// roster CR, reskin source, twist and echo boons) or a boss's full stat block
// built from the benchmarks. Players never receive any of this.
import { useEffect, useState, type ReactNode } from 'react'
import { Crown, RotateCcw, Skull, Swords, Undo2, Zap } from 'lucide-react'
import type { RunState } from '../model/run'
import type { Room } from '../rules/rooms'
import { crLabel, creatureOf, creatureStats, creatureXp, familyOf, pushedStats, type Encounter } from '../rules/encounters'
import { bossBloodied, hpTrackers, type Tracker } from '../rules/hp'
import { BloodiedControl, HpList, StatLine, type HpMarks } from './HpTracker'
import { bossOf, bossPressures, buildBoss, floorBossDc, signatureHazards, type AbilityProfile, type BossStats } from '../rules/bosses'
import { ABILITIES, type Ability } from '../rules/encounters'
import { boon } from '../rules/boons'
import { currentForm } from '../rules/battleMap'
import { changeHp, cycleShift, legendaryLimits, refreshLegendaryActions, rerollEncounter, hide, restoreHp, reveal, setBossBloodied, spendLegendary, swapBossForm, toggleMark } from '../rules/roomFlow'
import { artUrl, partArtId, phase2ArtId, type ArtKind } from '../art'
import { RevealControl } from './RevealControl'
import { useShiftMap } from './useShiftMap'
import { ConfirmButton } from '../ui/ConfirmButton'
import { useLightbox } from '../ui/lightboxContext'
import { Panel, SectionLabel } from '../ui/Panel'
import { Pill } from '../ui/Pill'
import { PRIMARY_BUTTON, SMALL_BUTTON, WELL } from '../ui/styles'
import { cx, initials } from '../ui/tone'

type Step = (s: RunState) => RunState
type Act = (step: Step, confirmText?: string) => void

interface UndoControl {
  label: string
  onUndo: () => void
}

interface HpEdit {
  key: string
  label: string
  amount: number
  before: number | undefined
}

function UndoHpButton({ undo, busy }: { undo: UndoControl; busy: boolean }) {
  return (
    <button type="button" className={cx(SMALL_BUTTON, 'self-start text-stone-200')} disabled={busy} onClick={undo.onUndo}>
      <Undo2 size={12} />
      Undo: {undo.label}
    </button>
  )
}

/** A round (or rounded-square) portrait that enlarges on click, or initials when there's no art. */
function Portrait({ kind, id, name, size = 'h-12 w-12', square }: { kind: ArtKind; id: string; name: string; size?: string; square?: boolean }) {
  const showArt = useLightbox()
  const url = artUrl(kind, id)
  const shape = square ? 'rounded-lg' : 'rounded-full'
  if (!url) {
    return (
      <span className={cx(size, shape, 'flex shrink-0 items-center justify-center border border-stone-700 bg-stone-800 font-mono text-xs font-bold text-stone-400')}>
        {initials(name)}
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={() => showArt({ src: url, title: name })}
      aria-label={`Enlarge ${name}`}
      className={cx(size, shape, 'box-border shrink-0 cursor-pointer overflow-hidden border border-stone-700 bg-stone-950 p-0')}
    >
      <img src={url} alt="" className="h-full w-full object-cover" />
    </button>
  )
}

export function EncounterPanel({
  encounter,
  trackers = [],
  busy,
  act,
  onHpChange,
  undo,
  marks,
}: {
  encounter: Encounter
  /** HP rows for this room's creatures (from hpTrackers). */
  trackers?: Tracker[]
  busy: boolean
  act: Act
  onHpChange?: (key: string, amount: number) => void
  undo?: UndoControl | null
  marks?: HpMarks
}) {
  const family = familyOf(encounter.family)
  const families = [family, ...(encounter.splashFamily ? [familyOf(encounter.splashFamily)] : [])]
  const total = encounter.groups.reduce((s, g) => s + creatureXp(g.cr) * g.count, 0)
  const allShown = encounter.groups.every((g) => g.revealed)
  return (
    <Panel
      tone="rose"
      icon={<Swords size={15} />}
      title={`DM encounter: ${family.name}${encounter.splashFamily ? ` + ${familyOf(encounter.splashFamily).name}` : ''}`}
      subtitle={
        <>
          Budget {encounter.budget.toLocaleString()} XP{encounter.budgetEstimated && ' (estimated)'}
          {(encounter.boonFactor ?? 1) > 1 && ` (×${(encounter.boonFactor ?? 1).toFixed(2)} boons)`} · used {encounter.xp.toLocaleString()} XP
          {encounter.elite &&
            ` · elite extra (${encounter.elite === 'push' ? 'one creature +2 CR' : "a next floor's creature"}): ${total.toLocaleString()} XP in all`}{' '}
          · CR cap {encounter.maxCr}
        </>
      }
      actions={
        <>
          {!allShown && (
            <button type="button" className={SMALL_BUTTON} disabled={busy} onClick={() => act((s) => reveal(s, 'enemies'))}>
              Reveal all
            </button>
          )}
          <ConfirmButton tone="amber" disabled={busy} confirmLabel="Yes, reroll" onConfirm={() => act((s) => rerollEncounter(s, Math.random))}>
            Reroll encounter
          </ConfirmButton>
        </>
      }
    >
      {undo && <UndoHpButton undo={undo} busy={busy} />}
      <div className="flex flex-col gap-2">
        {encounter.groups.map((g, i) => {
          const c = creatureOf(g.creatureId)
          const pushed = pushedStats(g)
          return (
            <div key={`${g.creatureId}-${g.cr}-${i}`} className={cx(WELL, 'flex flex-col gap-2', !g.revealed && 'border-dashed')}>
              <div className="flex items-start gap-3">
                <Portrait kind="creatures" id={g.creatureId} name={c.name} />
                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm text-stone-100">
                      {g.count} × {c.name}
                    </strong>
                    <Pill tone="amber" mono>
                      CR {crLabel(g.cr)}
                    </Pill>
                    <Pill>{c.role}</Pill>
                    {g.source === 'splash' && <Pill tone="violet">Splash</Pill>}
                    {g.source === 'elite' && <Pill tone="amber">Elite extra</Pill>}
                  </div>
                  <div className="text-[0.6875rem] text-stone-400">Reskin of {c.reskin}</div>
                </div>
                <RevealControl shown={g.revealed} busy={busy} onReveal={() => act((s) => reveal(s, { enemy: i }))} onHide={() => act((s) => hide(s, { enemy: i }))} />
              </div>
              {pushed && (
                <p className="m-0 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-1 text-[0.6875rem] text-amber-100">
                  Pushed from CR {crLabel(c.cr)}: use AC {pushed.ac}, HP {pushed.hp}, +{pushed.attack} to hit, about {pushed.dpr} damage per
                  round, save DC {pushed.dc}. The saves below include the higher PB.
                </p>
              )}
              {g.boons?.map((b, j) => {
                const data = boon(b.id)
                return (
                  <p key={j} className="m-0 rounded-md border border-violet-500/25 bg-violet-500/10 px-2 py-1 text-[0.6875rem] text-violet-100">
                    Echo {g.count > 1 ? j + 1 : ''} carries <strong>{data.name}</strong> (Level {b.level}): {data.levels.slice(0, b.level).join(' ')}
                  </p>
                )
              })}
              <StatLine {...creatureStats(g)} />
              <HpList
                trackers={trackers.filter((t) => t.group === i)}
                busy={busy}
                onChange={onHpChange ?? ((key, amount) => act((s) => changeHp(s, key, amount)))}
                marks={marks}
              />
            </div>
          )
        })}
      </div>
      {families.map((f) => (
        <div key={f.id} className="flex items-center gap-3 rounded-lg border border-amber-500/20 bg-stone-950/60 p-2">
          <Portrait kind="families" id={f.id} name={f.name} size="h-9 w-9" square />
          <p className="m-0 text-[0.6875rem] text-stone-300">
            <strong className="text-amber-200">{f.name} twist:</strong> {f.twist}
          </p>
        </div>
      ))}
    </Panel>
  )
}

const attackLine = (a: BossStats['attacks'][number], boss: BossStats) =>
  a.kind === 'save'
    ? `DC ${boss.dc} ${a.save} save, ${a.damage.average} (${a.damage.expression}) ${a.type} damage`
    : `+${boss.attack} to hit (${a.kind}), ${a.damage.average} (${a.damage.expression}) ${a.type} damage`

/** HP tracking for a boss block (DM's live fight only). */
interface BossHp {
  trackers: Tracker[]
  bloodied: boolean
  override: boolean | null
  onChange: (key: string, amount: number) => void
  onSetBloodied: (value: boolean | null) => void
  undo?: UndoControl | null
  marks?: HpMarks
}

/** Floor geometry cycle for a boss's Shift Action (e.g. Grand Reconstruction). */
interface ShiftCycle {
  floor: number
  hazards: { bossId: string; bossName: string; name: string; text: string }[]
  dc: number
  onNext: () => void
  onBack: () => void
}

/** Clickable Legendary Action / Resistance usage for a boss block (DM's live fight only). */
interface BossLegendary {
  actions: number
  resistances: number
  actionsUsed: number
  resistancesUsed: number
  onUse: (kind: 'action' | 'resistance', delta: 1 | -1) => void
  onRefresh: () => void
}

const PIP_TONES = {
  amber: {
    filled: 'border-amber-400 bg-amber-400 hover:bg-amber-300',
    hollow: 'border-amber-500/50 bg-transparent hover:border-amber-400 hover:bg-amber-500/15',
  },
  rose: {
    filled: 'border-rose-400 bg-rose-400 hover:bg-rose-300',
    hollow: 'border-rose-500/50 bg-transparent hover:border-rose-400 hover:bg-rose-500/15',
  },
} as const

/** One row of clickable Legendary pips (filled = available, hollow = spent). */
function LegendaryRow({
  label,
  singular,
  emptyText,
  limit,
  used,
  tone,
  busy,
  onToggle,
  after,
}: {
  label: string
  singular: string
  emptyText: string
  limit: number
  used: number
  tone: keyof typeof PIP_TONES
  busy: boolean
  onToggle: (delta: 1 | -1) => void
  after?: ReactNode
}) {
  if (limit <= 0) return <div className="text-stone-400">{emptyText}</div>
  const clampedUsed = Math.max(0, Math.min(limit, used))
  const available = limit - clampedUsed
  const classes = PIP_TONES[tone]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-semibold text-stone-200">{label}</span>
      <span className="inline-flex items-center gap-1.5">
        {Array.from({ length: limit }, (_, i) => {
          const isAvailable = i < available
          return (
            <button
              key={i}
              type="button"
              disabled={busy}
              aria-label={`${singular} ${i + 1} of ${limit}, ${isAvailable ? 'available' : 'spent'}`}
              title={isAvailable ? 'Spend' : 'Restore'}
              onClick={() => onToggle(isAvailable ? 1 : -1)}
              className={cx(
                'h-4 w-4 shrink-0 cursor-pointer rounded-full border p-0 transition-colors disabled:cursor-default disabled:opacity-50',
                isAvailable ? classes.filled : classes.hollow,
              )}
            />
          )
        })}
      </span>
      {after}
    </div>
  )
}

const scoresOf = (p: AbilityProfile) => Object.fromEntries(ABILITIES.map((a) => [a, p[a].score])) as Record<Ability, number>
const savesOf = (p: AbilityProfile) => Object.fromEntries(ABILITIES.map((a) => [a, p[a].save])) as Record<Ability, number>

/** One labelled block inside the boss card. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <SectionLabel>{label}</SectionLabel>
      <div className="text-xs text-stone-300">{children}</div>
    </div>
  )
}

export function BossBlock({
  boss,
  revealed,
  busy,
  onTrigger,
  hp,
  cycle,
  form,
  legendary,
}: {
  boss: BossStats
  revealed: boolean
  busy: boolean
  onTrigger?: () => void
  hp?: BossHp
  cycle?: ShiftCycle
  form?: { current: string; onSwap: () => void }
  legendary?: BossLegendary
}) {
  const showArt = useLightbox()
  const mainArt = artUrl('bosses', boss.bossId)
  const phase2Art = artUrl('bosses', phase2ArtId(boss.bossId))
  const bloodied = hp?.bloodied ?? false
  const current = hp && bloodied && phase2Art ? phase2Art : mainArt
  const formKey = form?.current.toLowerCase() ?? null
  const activePart = formKey !== null ? boss.parts.find((p) => p.name.toLowerCase() === formKey) : undefined
  const formLabel = activePart?.name ?? (form ? form.current.charAt(0).toUpperCase() + form.current.slice(1) : '')
  const activeProfile = form
    ? (boss.partAbilities.find((p) => p.name.toLowerCase() === formLabel.toLowerCase())?.abilities ?? boss.abilities)
    : boss.abilities
  return (
    <Panel tone="rose" hero icon={<Crown size={16} />} title={boss.name} subtitle={boss.role} actions={<Pill tone="rose" mono>CR {boss.cr}</Pill>}>
      <div className="flex flex-col gap-4 sm:flex-row">
        {current && (
          <div className="w-full shrink-0 flex flex-col gap-1.5 sm:w-48">
            <button
              type="button"
              onClick={() =>
                showArt({
                  src: mainArt ?? current,
                  title: boss.name,
                  subtitle: boss.role,
                  primaryLabel: 'Phase 1',
                  alternate: phase2Art ? { label: 'Phase 2', src: phase2Art } : undefined,
                })
              }
              aria-label={`Enlarge ${boss.name}`}
              className="box-border block aspect-square w-full cursor-pointer overflow-hidden rounded-xl border border-rose-500/40 bg-stone-950 p-0"
            >
              <img src={current} alt="" className="h-full w-full object-cover" />
            </button>
            {phase2Art && (
              <p className="m-0 text-center text-[0.6875rem] text-stone-400">
                {hp && bloodied ? 'Phase 2 (Bloodied)' : 'Phase 1'} · click for both
              </p>
            )}
          </div>
        )}
        <div className="min-w-0 flex-1 flex flex-col gap-3">
          {hp && (
            <div className="flex flex-col gap-2 rounded-lg border border-rose-500/25 bg-stone-950/60 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <BloodiedControl bloodied={hp.bloodied} override={hp.override} busy={busy} onSet={hp.onSetBloodied} />
                {hp.undo && <UndoHpButton undo={hp.undo} busy={busy} />}
              </div>
              <HpList trackers={hp.trackers} busy={busy} onChange={hp.onChange} marks={hp.marks} />
            </div>
          )}
          <Fact label="Defense">
            AC {boss.ac} · {boss.hp} HP{boss.sharedHp && ' (shared)'}
            {boss.boonFactor > 1 && ` (×${boss.boonFactor.toFixed(2)} boons)`}
            {form && (
              <div className="mt-1.5">
                <button type="button" className={SMALL_BUTTON} disabled={busy} onClick={form.onSwap}>
                  Swap form (now {formLabel})
                </button>
              </div>
            )}
            {boss.parts.length > 0 && (
              <div className="mt-1.5 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {boss.parts.map((p) => {
                  const isActive = formKey !== null && p.name.toLowerCase() === formKey
                  return (
                    <div
                      key={p.name}
                      className={cx(
                        'flex items-center gap-2 rounded-lg border p-1.5',
                        isActive ? 'border-fuchsia-400 bg-fuchsia-500/10' : 'border-fuchsia-500/25 bg-stone-950/60',
                        formKey !== null && !isActive && 'opacity-60',
                      )}
                    >
                      <Portrait kind="boss-parts" id={partArtId(boss.bossId, p.name)} name={p.name} size="h-8 w-8" square />
                      <span className="text-[0.6875rem]">
                        {p.count > 1 && `${p.count} × `}
                        <strong className="text-fuchsia-200">{p.name}</strong>: AC {p.ac}
                        {p.hp !== null && `, ${p.hp} HP${p.count > 1 ? ' each' : ''}`}
                      </span>
                      {isActive && (
                        <Pill tone="fuchsia" className="ml-auto">
                          Active
                        </Pill>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </Fact>
          <Fact label="Numbers">
            +{boss.attack} to hit · save DC {boss.dc} · Boss PB +{boss.pb} · about {boss.dpr} damage per round
          </Fact>
        </div>
      </div>

      <Fact label="Abilities">
        {form ? (
          <div className="flex flex-col gap-1">
            <span className="text-[0.6875rem] text-stone-400">{formLabel}:</span>
            <StatLine abilities={scoresOf(activeProfile)} saves={savesOf(activeProfile)} />
          </div>
        ) : (
          <>
            <StatLine abilities={scoresOf(boss.abilities)} saves={savesOf(boss.abilities)} />
            {boss.partAbilities.map((p) => (
              <div key={p.name} className="mt-1.5 flex flex-col gap-1">
                <span className="text-[0.6875rem] text-stone-400">{p.name}:</span>
                <StatLine abilities={scoresOf(p.abilities)} saves={savesOf(p.abilities)} />
              </div>
            ))}
          </>
        )}
        {boss.profileNote && <p className="m-0 mt-1 text-[0.6875rem] text-stone-500">{boss.profileNote}</p>}
      </Fact>

      {boss.traits.length > 0 && <Fact label="Traits">{boss.traits.join(' ')}</Fact>}

      <Fact label="Attacks">
        <ul className="m-0 list-none flex flex-col gap-1.5 p-0">
          {boss.attacks.map((a, i) => {
            const heading = a.group && a.group !== boss.attacks[i - 1]?.group ? a.group : null
            const dimmed = Boolean(formKey !== null && a.group && a.group.toLowerCase() !== formKey)
            return (
              <li key={a.name} className={dimmed ? 'opacity-50' : undefined}>
                {heading && <div className="text-[0.6875rem] font-semibold text-stone-500">{heading}:</div>}
                <strong className="text-stone-100">
                  {a.name}
                  {a.count > 1 && ` ×${a.count}`}
                </strong>
                : {attackLine(a, boss)}. {a.text}
              </li>
            )
          })}
        </ul>
      </Fact>

      {boss.specials.length > 0 && (
        <Fact label="Specials">
          <ul className="m-0 list-none flex flex-col gap-1.5 p-0">
            {boss.specials.map((s) => (
              <li key={s.name}>
                <strong className="text-stone-100">{s.name}</strong>: {s.text}
              </li>
            ))}
          </ul>
        </Fact>
      )}

      <Fact label="Legendary">
        {legendary ? (
          <div className="flex flex-col gap-1.5">
            <LegendaryRow
              label="Legendary Actions"
              singular="Legendary Action"
              emptyText="No Legendary Actions"
              limit={legendary.actions}
              used={legendary.actionsUsed}
              tone="amber"
              busy={busy}
              onToggle={(delta) => legendary.onUse('action', delta)}
              after={
                <>
                  {!bloodied && boss.phase2ExtraLegendaryActions > 0 && (
                    <span className="text-stone-400">(+{boss.phase2ExtraLegendaryActions} in phase 2)</span>
                  )}
                  <button
                    type="button"
                    className={SMALL_BUTTON}
                    disabled={busy || legendary.actionsUsed <= 0}
                    onClick={legendary.onRefresh}
                  >
                    <RotateCcw size={12} />
                    Refresh
                  </button>
                </>
              }
            />
            {legendary.actions > 0 && (
              <p className="m-0 text-stone-300">
                {boss.legendaryOptions.length > 0 && `${boss.legendaryOptions.map((o) => `${o.name} (${o.text})`).join('; ')}. `}
                {boss.legendaryRefresh}
              </p>
            )}
            <LegendaryRow
              label="Legendary Resistances"
              singular="Legendary Resistance"
              emptyText="no Legendary Resistances"
              limit={legendary.resistances}
              used={legendary.resistancesUsed}
              tone="rose"
              busy={busy}
              onToggle={(delta) => legendary.onUse('resistance', delta)}
            />
          </div>
        ) : (
          <>
            {boss.legendaryActions > 0 ? (
              <>
                {boss.legendaryActions} Legendary Action{boss.legendaryActions === 1 ? '' : 's'}
                {boss.phase2ExtraLegendaryActions > 0 && ` (+${boss.phase2ExtraLegendaryActions} in phase 2)`}:{' '}
                {boss.legendaryOptions.map((o) => `${o.name} (${o.text})`).join('; ')}. {boss.legendaryRefresh}
              </>
            ) : (
              'No Legendary Actions'
            )}
            {' · '}
            {boss.legendaryResistances > 0
              ? `${boss.legendaryResistances} Legendary Resistance${boss.legendaryResistances === 1 ? '' : 's'}`
              : 'no Legendary Resistances'}
          </>
        )}
      </Fact>

      <div className="flex flex-col gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <strong className="flex items-center gap-1.5 text-xs text-amber-200">
            <Zap size={13} /> Shift Action: {boss.shiftAction.name}
            <span className="font-normal text-stone-400">(initiative count 20)</span>
          </strong>
          {onTrigger && <RevealControl shown={revealed} busy={busy} onReveal={onTrigger} label="Trigger Shift Action" shownLabel="Triggered" />}
        </div>
        <p className="m-0 text-xs text-stone-200">{boss.shiftAction.text}</p>
        {cycle && (
          <div className="mt-1 flex flex-col gap-1.5 border-t border-amber-500/20 pt-2">
            <div className="text-[0.6875rem] font-semibold text-amber-200">
              {boss.shiftAction.name}: floor {cycle.floor} geometry
            </div>
            {cycle.hazards.length > 1 && (
              <p className="m-0 text-[0.6875rem] text-stone-400">
                This run didn&apos;t record floor {cycle.floor}&apos;s boss, so all three are shown.
              </p>
            )}
            <ul className="m-0 list-none flex flex-col gap-1 p-0 text-xs text-stone-200">
              {cycle.hazards.map((h) => (
                <li key={h.bossId}>
                  <strong className="text-stone-100">
                    {h.name} ({h.bossName})
                  </strong>
                  : {h.text.replace(/\{dc\}/g, String(cycle.dc))}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={SMALL_BUTTON} disabled={busy} onClick={cycle.onBack}>
                Back
              </button>
              <button type="button" className={SMALL_BUTTON} disabled={busy} onClick={cycle.onNext}>
                Next round
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}

/** Restless Stone's Shift Actions in a non-boss room. */
export function RestlessShifts({ room, partyLevel, busy, act }: { room: Room; partyLevel: number; busy: boolean; act: Act }) {
  if (!room.shifts?.length || room.kind === 'boss') return null
  const dc = floorBossDc(room.floor, partyLevel)
  return (
    <Panel tone="amber" icon={<Zap size={15} />} title="Restless Stone">
      {room.shifts.map((s) => {
        const action = bossOf(s.bossId).shiftAction
        return (
          <div key={s.bossId} className={cx(WELL, 'flex flex-col gap-1')}>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <strong className="text-xs text-amber-200">{action.name}</strong>
              <RevealControl
                shown={s.revealed}
                busy={busy}
                label="Trigger Shift Action"
                shownLabel="Triggered"
                onReveal={() => act((st) => reveal(st, { shift: s.bossId }))}
              />
            </div>
            <p className="m-0 text-[0.6875rem] text-stone-300">{action.text.replace(/\{dc\}/g, String(dc))}</p>
          </div>
        )
      })}
    </Panel>
  )
}

/** The fight for a room, as the DM sees it. */
export function DmFight({ state, room, busy, act }: { state: RunState; room: Room; busy: boolean; act: Act }) {
  const { run } = state
  const ctx = { partyLevel: run.partyLevel, pressures: run.pressures }
  const trackers = hpTrackers(room, ctx)
  const shift = useShiftMap(state, room, act)
  const roomKey = `${room.floor}:${room.room}:${room.kind}`
  const [edits, setEdits] = useState<HpEdit[]>([])
  useEffect(() => {
    setEdits([])
  }, [roomKey])
  const onChange = (key: string, amount: number) => {
    if (!Number.isFinite(amount) || amount === 0) return
    const label = trackers.find((t) => t.key === key)?.label ?? key
    const before = room.hp?.damage[key]
    setEdits((prev) => [...prev, { key, label, amount, before }].slice(-5))
    act((s) => changeHp(s, key, amount))
  }
  const latest = edits[edits.length - 1]
  const undo: UndoControl | null = latest
    ? {
        label: `${latest.label} ${latest.amount > 0 ? `−${latest.amount}` : `+${-latest.amount}`}`,
        onUndo: () => {
          setEdits((prev) => prev.slice(0, -1))
          act((s) => restoreHp(s, latest.key, latest.before))
        },
      }
    : null
  const marks: HpMarks = {
    tags: room.marks ?? {},
    onToggle: (key, id) => act((s) => toggleMark(s, key, id)),
  }
  if (room.boss) {
    const boss = buildBoss(room.boss.id, run.partyLevel, room.boss.partySize, bossPressures(run.pressures, room.boss), room.boss.boonFactor)
    const roomShift = room.shifts?.find((s) => s.bossId === room.boss!.id)
    const hazards = signatureHazards(room.boss.id, room.cycle ?? 0, state.dm?.bossesBeaten)
    const activeForm = currentForm(room.map)
    const bloodied = bossBloodied(room, ctx)
    const limits = state.dm?.room?.boss
      ? legendaryLimits(state)
      : {
          actions: boss.legendaryActions + (bloodied ? boss.phase2ExtraLegendaryActions : 0),
          resistances: boss.legendaryResistances,
        }
    return (
      <>
        <BossBlock
          boss={boss}
          revealed={Boolean(roomShift?.revealed)}
          busy={busy}
          onTrigger={shift ? shift.trigger : () => act((s) => reveal(s, { shift: room.boss!.id }))}
          form={activeForm !== null ? { current: activeForm, onSwap: () => act((s) => swapBossForm(s)) } : undefined}
          cycle={
            hazards
              ? {
                  ...hazards,
                  dc: floorBossDc(room.floor, run.partyLevel),
                  onNext: () => act((s) => cycleShift(s, 1)),
                  onBack: () => act((s) => cycleShift(s, -1)),
                }
              : undefined
          }
          hp={{
            trackers,
            bloodied,
            override: room.hp?.bossBloodied ?? null,
            onChange,
            onSetBloodied: (value) => act((s) => setBossBloodied(s, value)),
            undo,
            marks,
          }}
          legendary={{
            ...limits,
            actionsUsed: room.legendary?.actionsUsed ?? 0,
            resistancesUsed: room.legendary?.resistancesUsed ?? 0,
            onUse: (kind, delta) => act((s) => spendLegendary(s, kind, delta)),
            onRefresh: () => act((s) => refreshLegendaryActions(s)),
          }}
        />
        {shift?.picker}
      </>
    )
  }
  const needsEncounter = !room.encounter && (room.kind === 'combat' || room.kind === 'elite')
  return (
    <>
      {needsEncounter && (
        <Panel tone="rose" icon={<Skull size={15} />} title="No encounter yet">
          <button type="button" disabled={busy} className={`${PRIMARY_BUTTON} self-start`} onClick={() => act((s) => rerollEncounter(s, Math.random))}>
            Roll the encounter
          </button>
        </Panel>
      )}
      {room.encounter && <EncounterPanel encounter={room.encounter} trackers={trackers} busy={busy} act={act} onHpChange={onChange} undo={undo} marks={marks} />}
      <RestlessShifts room={room} partyLevel={run.partyLevel} busy={busy} act={act} />
    </>
  )
}
