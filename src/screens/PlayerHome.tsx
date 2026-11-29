// What an invited player sees: the run their character is in (if any), then
// their own characters' hubs (profile, Basalt Shrine, Basalt Markets) and
// their past runs. The DM can also open this read-only via "Player view".
import { useState } from 'react'
import { ScrollText, Swords, User, UserPlus } from 'lucide-react'
import { createCharacter } from '../characterStore'
import { emptyProfile, type CharacterProfile } from '../model/character'
import { stageOf } from '../rules/tableStage'
import { useActiveRun } from '../runStore'
import { useCharacters } from '../useCharacters'
import { PlayerRun } from './PlayerRun'
import { CharacterForm } from './CharacterForm'
import { CharacterHub } from './CharacterHub'
import { Roster } from './Roster'
import { RunHistory } from './RunHistory'
import { RunEntryVideo } from './RunEntryVideo'
import { PressureWishes } from './PressureWishes'
import { FxLayer } from '../moments/FxLayer'
import { MomentLayer } from '../moments/MomentLayer'
import { SoundPrompt } from '../moments/SoundControls'
import { useRelicWakeCue } from '../moments/useRelicWakeCue'
import { useRunEndCue } from '../moments/useRunEndCue'
import { useSoundCues } from '../moments/useSoundCues'
import { useTableCue } from '../moments/useTableCue'
import { LoreRevealLayer } from './LoreRevealOverlay'
import { PlayerStageArt } from './TableStageOverlay'
import { Panel } from '../ui/Panel'
import { PRIMARY_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'

type PlayerTab = 'run' | 'character' | 'history'

const RUN_TABS: { id: PlayerTab; label: string; icon: typeof Swords }[] = [
  { id: 'run', label: 'Active Run', icon: Swords },
  { id: 'character', label: 'My Character', icon: User },
  { id: 'history', label: 'History', icon: ScrollText },
]

interface Props {
  email: string
  /** True for the DM's preview: everything shows, nothing can be spent. */
  readOnly?: boolean
}

export function PlayerHome({ email, readOnly = false }: Props) {
  const { characters, error } = useCharacters()
  const { state } = useActiveRun()
  const [selected, setSelected] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [dismissedArt, setDismissedArt] = useState<string | null>(null)
  // The chosen phone tab, remembered with the run it was chosen in: a new run starts on Active Run.
  const [picked, setPicked] = useState<{ runId: string | null; tab: PlayerTab }>({ runId: null, tab: 'run' })

  const mine = (characters ?? []).filter((c) => c.playerEmail === email.toLowerCase())
  const myIds = mine.map((c) => c.id)
  const myRun = state && state.run.characterIds.some((id) => myIds.includes(id)) ? state : null
  const runId = myRun?.run.id ?? null
  const stage = myRun ? stageOf(myRun.run) : null
  const noTv = Boolean(stage?.noTv) && !readOnly
  const stageArt = noTv && stage?.art && stage.art.src !== dismissedArt ? stage.art : null
  const current = mine.find((c) => c.id === selected) ?? mine[0] ?? null
  const tab: PlayerTab = picked.runId === runId ? picked.tab : 'run'

  useSoundCues(myRun && !readOnly ? myRun : null, { kind: 'player', characterIds: myIds })
  useRelicWakeCue(readOnly || !characters ? null : mine)
  useTableCue(myRun && noTv ? myRun.run.tableCue : null, myRun && noTv ? myRun.run.id : null)
  useRunEndCue(myRun && !readOnly ? myRun.run.id : null, { onlyWhenNoTv: true })

  function selectTab(next: PlayerTab) {
    setPicked({ runId, tab: next })
    window.scrollTo(0, 0)
  }

  async function handleCreate(profile: CharacterProfile) {
    const newId = await createCharacter(profile)
    setCreating(false)
    setSelected(newId)
  }

  return (
    <>
      {/* The tunnel video plays for players only, never in the DM's preview. */}
      {myRun && !readOnly && <RunEntryVideo runId={myRun.run.id} />}
      {myRun && !readOnly && <MomentLayer runId={myRun.run.id} viewer={{ kind: 'player', characterIds: myIds }} />}
      {!readOnly && <FxLayer quality="lite" />}
      {myRun && !readOnly && (
        <LoreRevealLayer
          runId={myRun.run.id}
          characterIds={myIds.filter((id) => myRun.run.characterIds.includes(id))}
        />
      )}
      {stageArt && <PlayerStageArt art={stageArt} onClose={() => setDismissedArt(stageArt.src)} />}
      {myRun && !readOnly && <SoundPrompt />}
      <div className={myRun ? 'pb-20 lg:pb-0' : undefined}>
        {myRun && (
          <div className={tab !== 'run' ? 'hidden lg:block' : undefined}>
            <PlayerRun state={myRun} myCharacterIds={myIds} readOnly={readOnly} />
          </div>
        )}

        <div className={cx('mt-6 flex-col gap-4', myRun && tab !== 'character' ? 'hidden lg:flex' : 'flex')}>
          {characters === null && !error && <p className="m-0 text-sm text-stone-400">Loading…</p>}
          {error && <p className="m-0 text-sm text-rose-300">{error}</p>}
          {characters && mine.length === 0 && (!creating || readOnly) && (
            <Panel title="No character yet">
              <p className="m-0 text-xs text-stone-300">
                {readOnly
                  ? `Your DM hasn't assigned you a character yet. They set the player email on your character to ${email.toLowerCase()}.`
                  : "You don't have a character yet. Use New character to make one, or ask your DM to assign you one."}
              </p>
            </Panel>
          )}
          {!myRun && mine.length > 0 && <p className="m-0 text-xs text-stone-400">You're not in a run right now.</p>}

          {!readOnly && characters && (
            <div>
              <button type="button" className={PRIMARY_BUTTON} disabled={creating} onClick={() => setCreating(true)}>
                <UserPlus size={15} /> New character
              </button>
            </div>
          )}

          {!readOnly && creating && (
            <Panel hero tone="amber" title="New character">
              <CharacterForm
                mode="player"
                initial={{ ...emptyProfile(), playerEmail: email.toLowerCase() }}
                onSave={handleCreate}
                onCancel={() => setCreating(false)}
              />
            </Panel>
          )}

          {current && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {mine.length > 1 && (
                <div className="lg:col-span-3">
                  <Roster characters={mine} selectedId={current.id} onSelect={setSelected} title="Your characters" />
                </div>
              )}
              <div className={mine.length > 1 ? 'min-w-0 lg:col-span-9' : 'min-w-0 lg:col-span-12'}>
                <div className="flex flex-col gap-4">
                  <PressureWishes key={`wish-${current.id}`} character={current} everyone={characters ?? []} readOnly={readOnly} />
                  <CharacterHub key={current.id} character={current} mode={readOnly ? 'preview' : 'player'} />
                </div>
              </div>
            </div>
          )}
        </div>

        {mine.length > 0 && (
          <div className={myRun && tab !== 'history' ? 'hidden lg:block' : undefined}>
            <RunHistory characterIds={myIds} title="Your past runs" />
          </div>
        )}
      </div>

      {myRun && (
        <nav
          aria-label="Run sections"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-800 bg-stone-950/90 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <div role="tablist" className="grid grid-cols-3">
            {RUN_TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectTab(id)}
                  className={cx(
                    'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-none border-0 px-2 py-2.5 text-[0.6875rem] font-semibold transition-colors',
                    active
                      ? 'bg-amber-500/10 text-amber-300'
                      : 'bg-transparent text-stone-400 hover:bg-stone-900/60 hover:text-stone-200',
                  )}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </nav>
      )}
    </>
  )
}
