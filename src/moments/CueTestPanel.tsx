import { useEffect, useState } from 'react'
import { artUrl } from '../art'
import { BOSSES } from '../rules/bosses'
import { CONDITIONS } from '../rules/rooms'
import { RELICS } from '../rules/vault'
import { SectionLabel } from '../ui/Panel'
import { SMALL_BUTTON } from '../ui/styles'
import { cx } from '../ui/tone'
import { playSound, soundSource, unlockAudio } from './audio'
import { destroyFx, initFx, playFx, type FxName, type FxOptions, type FxRarity } from './fx'
import { SYNTH_KEYS, type SynthKey } from './synth'

interface EffectCue {
  id: string
  label: string
  fx: FxName
  sound: SynthKey
  atTarget?: boolean
  options?: () => FxOptions
}

const LOOT_RARITIES: { rarity: FxRarity; sound: SynthKey }[] = [
  { rarity: 'common', sound: 'lootCommon' },
  { rarity: 'uncommon', sound: 'lootUncommon' },
  { rarity: 'rare', sound: 'lootRare' },
  { rarity: 'very-rare', sound: 'lootVeryRare' },
  { rarity: 'legendary', sound: 'lootLegendary' },
]

const EFFECT_CUES: EffectCue[] = [
  { id: 'roomOpen', label: 'Room opens', fx: 'roomOpen', sound: 'roomOpen' },
  { id: 'shift', label: 'Shift', fx: 'shift', sound: 'shift' },
  {
    id: 'bossReveal',
    label: 'Boss reveal',
    fx: 'bossReveal',
    sound: 'bossReveal',
    options: () => ({
      text: BOSSES[0].name,
      subtitle: BOSSES[0].subtitle ?? 'Floor 1 Guardian',
      image: artUrl('bosses', BOSSES[0].id),
    }),
  },
  { id: 'trap', label: 'Trap', fx: 'trap', sound: 'trap' },
  {
    id: 'condition',
    label: 'Condition revealed',
    fx: 'condition',
    sound: 'trap',
    options: () => ({ text: CONDITIONS[0].condition }),
  },
  ...LOOT_RARITIES.map(({ rarity, sound }) => ({
    id: `loot-${rarity}`,
    label: `Loot (${rarity})`,
    fx: 'loot' as const,
    sound,
    options: (): FxOptions => ({ rarity, text: '+120 gp' }),
  })),
  { id: 'spendBasalts', label: 'Spend Basalts', fx: 'spendBasalts', sound: 'spendBasalts', atTarget: true },
  { id: 'spendDevotions', label: 'Spend Devotions', fx: 'spendDevotions', sound: 'spendDevotions', atTarget: true },
  {
    id: 'vaultOpen',
    label: 'Vault opens',
    fx: 'vaultOpen',
    sound: 'vaultOpen',
    options: () => ({ text: "Thils's Vault opens" }),
  },
  {
    id: 'relicClaimed',
    label: 'Relic claimed',
    fx: 'relicClaimed',
    sound: 'relicClaimed',
    options: () => ({ text: RELICS[0].name }),
  },
  {
    id: 'relicWake',
    label: 'Relic wakes',
    fx: 'relicWake',
    sound: 'relicWake',
    options: () => ({ text: 'Awoken' }),
  },
]

const SOURCE_BADGE_CLASS = {
  file: 'bg-emerald-500/20 text-emerald-300',
  loading: 'bg-amber-500/20 text-amber-300',
  synth: 'bg-stone-800 text-stone-400',
} as const

/**
 * Developer cue tester for every synthesized/file sound and canvas effect.
 * Mounts its own full-quality effects canvas while expanded.
 */
export function CueTestPanel() {
  const [, setTick] = useState(0)

  useEffect(() => {
    initFx({ quality: 'full', zIndex: 65 })
    const timer = setInterval(() => {
      setTick((n) => n + 1)
    }, 1000)
    return () => {
      clearInterval(timer)
      destroyFx()
    }
  }, [])

  function handlePlaySound(key: SynthKey) {
    unlockAudio()
    playSound(key)
    setTick((n) => n + 1)
  }

  function handlePlayEffect(cue: EffectCue, target: HTMLButtonElement) {
    unlockAudio()
    playSound(cue.sound)
    const opts: FxOptions = cue.options ? cue.options() : {}
    if (cue.atTarget) opts.at = target
    playFx(cue.fx, opts)
    setTick((n) => n + 1)
  }

  return (
    <div className="flex flex-col gap-3 border-t border-stone-800/80 pt-3">
      <div className="flex flex-col gap-1.5">
        <SectionLabel>Sounds</SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {SYNTH_KEYS.map((key) => {
            const source = soundSource(key)
            return (
              <button
                key={key}
                type="button"
                onClick={() => handlePlaySound(key)}
                className={cx(
                  SMALL_BUTTON,
                  'border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800',
                )}
              >
                <span>{key}</span>
                <span
                  className={cx(
                    'rounded px-1 py-0.5 text-[0.5625rem] font-bold uppercase leading-none',
                    SOURCE_BADGE_CLASS[source],
                  )}
                >
                  {source}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <SectionLabel>Effects with sound</SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {EFFECT_CUES.map((cue) => (
            <button
              key={cue.id}
              type="button"
              onClick={(e) => handlePlayEffect(cue, e.currentTarget)}
              className={cx(
                SMALL_BUTTON,
                'border-violet-500/40 bg-violet-500/20 text-violet-200 hover:bg-violet-500/30',
              )}
            >
              {cue.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
