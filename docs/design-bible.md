# The Shifting Basalts: Design Bible

Nov 18, 2026 · @Brian Mahy

## Overview

The Shifting Basalts is a rogue-lite dungeon of columnar basalt that rebuilds itself every time someone exits, so no two runs share floors or rooms. Parties fight room to room, draft boons that grow into builds, and decide after each boss whether to extract or go deeper.

- **System:** D&D 5e, 2024 rules.
- **No XP:** the dungeon pays out loot and Quantum Basalts only, so it can't be farmed for levels. Parties level through striding and story, and the Basalts reshapes itself to match them, beckoning the challenge.
- **Entry levels 5 to 20:** higher entry levels earn greater rewards. A level 20 full clear pays differently than a level 5 full clear.
- **Stakes:** extracting keeps a share of the loot based on depth. Dying expels the character and locks them out for a time set by the dungeon's magic.

Items marked *(proposed)* came out of brainstorming and are not locked yet.

### Design principles

- **Evolutions should feel game-changing:** reaching one is a big moment, so it changes how a character plays rather than adding a few numbers.
- **Keep systems light:** avoid new tracks, currencies and bookkeeping math unless they clearly earn their place. Extra systems make play less engaging, not more.
- **No rests inside:** the party takes no short or long rests in the Basalts, which is why the spell slot recovery track exists.

* **Boons are echoes of striders:** a possessive boon name (Travert's, Elemain's, Ulma's) belongs to a past visitor whose technique Thils absorbed. Gods, places and monsters only appear in a boon's flavor or as a relic a strider carried, like the Token of Whim. Thils's Favor is the one exception: it's the god's own gift.

## Campaign context

The Shifting Basalts is one stop in The Archive In Between, a multiyear campaign. Unlike one-off destinations such as the All-color Prairie or Titan Canyon National Park, it's a place players can return to throughout the campaign.

- **The setting:** the players are striders for the Archive, which sits between all universes as A-0001, the prime universe. Stride gates make universe-hopping common enough for tourism, and the farther you stride, the weirder universes get.
- **Reputation:** the Archive fully knows the Basalts. It's a popular destination for glory seekers, get-rich-quickers and Archive researchers, and a holy place for locals, who welcome tourists because every visitor adds to the knowledge and skills of their god, Thils, the true god of mazes, traps and lost things.
- **The truth (DM only):** the Basalts is a fractured stride gate. It was built as a two-way gate to a paradise universe, then exploded and inverted. Runs should only hint at this; it pays off in the larger story.
- **Sonder:** the campaign's big bad, a multi-planar true god who exists only in the spaces you aren't looking at or trying to perceive. Glimpses in the Basalts point toward Sonder.
- **Gods:** the setting has true gods, false gods, demigods and single-plane gods, plus mixes of those.

* **Location (DM only):** the Basalts sits within the Labyrinth of Thilsavrass, per the Campaign Lorebook. A broken, lost stridegate is exactly what the labyrinth of the god of lost things collects.

- **Sonder glimpses (DM only):** never tracked in the app or shown on screen. Outside the Blind Architect fight, catching even a hint of Sonder takes a DC 35 Wisdom (Perception) check.

### Possible tie-ins *(proposed)*

- **The Shift:** the dungeon rebuilds when no one is perceiving it, which is where Sonder lives.
- **Glimpses:** come from negative space or from not looking, rather than from searching harder.
- **Named boons:** echoes of past visitors absorbed by the local god, which is also why boons can't leave the dungeon.
- **Lockout:** could double as Archive quarantine for striders who die inside.

## Run structure

A run is a stack of floors, each a set of rooms ending in a boss. After every boss the party chooses to extract with a share of the loot or descend to a harder floor.

- **Floors 1 to 4:** 4 rooms, then a boss room.
- **Post-boss room:** holds the party's purchased upgrades, such as the Forge and Healing Font, and is where they choose to descend or extract.
- **Floor 5:** a single legendary boss. Beating it is a full clear and pays each living player 3 Devotions instead of 1.

* **Rooms:** each cleared room triggers a boon draft (see Boon system rules). Floors 1 to 4 each hold 4 rooms and a boss room.
* **Bosses:** a boss closes every floor. Extraction is only possible after a boss.
* **The Shift:** every exit reshuffles floors, rooms and encounters, so a returning party never sees the same layout.
* **Death:** the character is expelled, is locked out, and forfeits this run's Quantum Basalts except passed ones. The party's loot pool stays whole as long as anyone extracts; only a wipe loses it (see Loot, extraction and death).
* **Encounter scaling** *(proposed)***:** encounters use the 2024 XP budget for the party's actual level plus each floor's offset, so entering low never makes a run easier, only less rewarding.
* **Difficulty curve** *(proposed)***:** each floor is keyed to an offset from the party's level, starting below it and ending well beyond it (see Difficulty by floor). Bosses don't use the floor's XP budget; they're built from Boss stat scaling (target CR by floor) and take Shift Actions.
* **Shift actions** *(proposed)***:** lair-style terrain changes on initiative count 20, such as walls sliding, floors tilting or exits rearranging.

- **Escalation:** each floor raises enemy HP and damage, and room tricks (traps and hazards that damage players directly) grow more frequent and more complex.

### Difficulty by floor *(proposed)*

Floors are keyed to the party's level: the first two sit at it with lighter budgets, and the legendary boss sits well beyond it. A fresh party can't beat floor 5; it takes several runs of Devotions, upgrades and practice. Every run still accomplishes something, and there's always a reason to go back.

| Floor | Encounter level | Budget |
| --- | --- | --- |
| 1 | Party level | Low |
| 2 | Party level | Moderate |
| 3 | Party level | High |
| 4 | Party level +2 | High |
| 5 (legendary) | Boss only: CR party level +7 | See Boss stat scaling |

- **Small low-level parties:** if the party has 4 or fewer players and its level is 5 or 6, floor 1 uses party level −2 at Moderate instead.
- **Boons raise the budget:** every room's budget is multiplied by the boon factor (see Boon scaling), so a strong build meets a matching fight.
- **Leveling up doesn't trivialize it:** the whole ladder moves with the party's level, so permanent power inside the Basalts comes from Devotions and upgrades, not character levels.
- **Playtest targets:** a fresh party should reach floor 2 or 3, most parties should reach floor 4 by their third to fifth run, and a first legendary clear should take around six to eight runs, usually after the 4th boon slot, the Forge and a few stat track ranks.
- **Tuning dial:** if parties hit the legendary boss too early or too late, adjust the floor 5 offset first, since it's the wall the whole progression builds toward.

### Boon scaling *(proposed)*

Drafted boons make a party far stronger than its level, so room budgets and boss HP grow with the party's average boon level.

- **Boon level:** a player's boon level adds up their boon slots: a boon counts its level (1 to 3), an Evolution counts 5 (the Level 3 boon it came from, plus 2), and a Combination counts 6 (its two Level 3 boons). Suppressed boons still count. The hidden boon never levels, so it doesn't count. A full 5-slot build lands around 15 to 25.
- **Average boon level:** averaged across the living players still in the run. Expelled players don't count.
- **Rooms:** a room's XP budget is multiplied by 1 + 0.015 × average boon level, worked out when the room is generated, so drafts from earlier rooms on the floor count. The generator then fills that budget as usual, and elite rooms add their push or next-floor creature on top.
- **Bosses:** boss HP is multiplied by 1 + 0.05 × average boon level, worked out when the party enters the boss room. Boss damage is not boon-scaled.
- **DM view:** the run screen shows the average boon level, and boss HP shows its boon multiplier, for example "HP 413 (×1.60 boons)".
- **Tuning dial:** the 5% and 1.5% values assume mid-strength boons. If bosses still die in 2 rounds at the table, raise the boss value first. Every value lives in one config file.

### Optional balance rules *(proposed)*

Both are off by default and untested in simulation.

- **Trick damage by floor:** room trick damage becomes PB d6 / d8 / d10 / d12 on floors 1 / 2 / 3 / 4, instead of PB d6 on floors 1 and 2 and PB d8 on floors 3 and 4. Save DCs don't change.
- **Veteran Heavy Crown:** once half or more of the party's characters have a full clear on record (checked at run start), the floor 5 boss always gets Heavy Crown's extra Legendary Action, whether or not they own or picked it. A party that picked Heavy Crown or Heavy Crown II already has that Legendary Action and gets no second one. Its +20% reward stays as it is until Brian decides whether it still pays.
- **Trick counts:** unchanged. Trick counts are no longer the difficulty dial, but the d6 count table stays as is.

### Run math *(proposed)*

A full run has 20 drafts (one per room on floors 1 to 4, boss rooms included) and 20 Devotions. A boon takes 3 picks to reach Level 3.

| By the end of | Drafts | With 3 slots | With 5 slots |
| --- | --- | --- | --- |
| Floor 1 | 5 | 3 boons, two at Level 2 | 5 boons at Level 1 |
| Floor 2 | 10 | All 3 at Level 3, 1 spare pick | 5 boons at Level 2 |
| Floor 3 | 15 | 6 spare picks | All 5 at Level 3 |
| Floor 4 | 20 | 11 spare picks | 5 spare picks for combining and refilling |

- **Spare picks:** a 3-slot player maxes out on floor 2, so Pass converts spare picks into Quantum Basalts that extract even on death. Early players then earn the currency that buys more slots.
- **Reprieve:** replaces a room, so taking one costs a draft.

## Boon system rules

Each player starts with 3 boon slots and can buy up to 5 with Quantum Basalts. Every boon climbs Level 1 to 3, then either evolves in its slot or combines with a partner boon to free a slot.

### Drafting

- **Personal offer:** after each room, each player sees their own 4 boons, weighted toward their class and the tags they hold (see Offer weighting under Build clarifications), and picks one. Two players can still end up with the same boon.
- **Hidden boon:** a 5th offer unlocks for every player when the room's secret condition was met, or for one player when they meet their class trigger. Hidden boons sit in their own extra slot and never level, evolve or combine; they're flavor for really playing your character. A player who earns a second hidden boon can replace the one they hold, or pass for the normal Pass bonus.
- **Offer mix** *(proposed)***:** 1 offer is a boon you already hold, so leveling stays within reach, 2 are random, and 1 is a wildcard (an Evolution or Combination if anyone qualifies).

### Draft choices

- **Replace:** drop a held boon entirely to take the new one.
- **Pass:** skip any draft, even with open slots, to earn 1 Quantum Basalt, times the entry-level multiplier. Passed Basalts are guaranteed to extract with the player, even if they die.

### Evolve or combine

- **Evolve:** a Level 3 boon becomes its Evolution and stays in its slot. This is the game-changing, high-ceiling path.
- **Combine:** two specific Level 3 boons fuse into one, opening a slot for a new boon. The new boon starts at Level 1, so the build gains variety but carries a weak boon into harder floors.
- **Combinations are final** *(proposed)***:** they can't evolve further, which keeps Evolution's ceiling higher.
- **Gating** *(proposed)***:** Evolutions and Combinations happen at a Forge room or through the wildcard offer.
- **Full slots first:** the wildcard never offers an Evolution or Combination while a player has an empty boon slot. After a Combination frees a slot, that slot must be filled before the next wildcard Evolution or Combination. This stops a player from leveling one boon three rooms in a row and evolving it on room 4.

### Stat tracks

- **Earned every room:** each room clear grants each player a Devotion to put toward a stat track they choose, separate from the boon draft. Devotions are named for the locals' reverence for the Basalts and their god. A few Devotions complete a rank *(proposed)*.
- **Permanent and dungeon-only:** tracks persist run after run, even after death, but only work inside the Shifting Basalts.
- **No slots:** tracks never use boon slots, never evolve and never combine.
- **Safe stats only:** tracks grow numbers 5e lets scale freely. Ability scores, skills, attack bonus, AC and save DCs are off limits to protect bounded accuracy.
- **Tier caps** *(proposed)***:** maximum ranks rise with the 2024 tiers of play, so higher-level runs have new ceilings to reach.
- **Payoff boons:** a tag in the regular boon pool. A payoff boon reads from a stat track, such as A Healthy Dose of Pain reading from Max HP, so drafting one shows players why their tracks matter. Payoff boons don't evolve or combine, because they already grow with their track. A payoff only appears in your offers once you have at least 1 rank in its track. Exception: Gleam Dealer's Gamble needs rank 5 in Fortune Dice, the first rank that grants a die.

### Hidden boon conditions (examples)

- No one drops below half HP.
- An enemy is killed by terrain.
- The room is cleared in 3 rounds or fewer.
- Every player triggers a different boon tag.
- No spell slots are spent.

* **Class triggers** *(proposed)***:** each class can have a signature condition. Example: a fight ends with an enemy charmed, frightened or talked into surrender, and the Bard or Sorcerer earns Charm the Pants Off.

### Room condition pool (d20) *(proposed)*

The generator rolls one secret condition per non-boss room. Meeting it unlocks a hidden offer for every player, drawn from Thils's hidden gifts in the Boon catalogue. The Hidden Sight upgrade hints at it.

| d20 | Condition |
| --- | --- |
| 1 | No one drops below half HP. |
| 2 | An enemy is killed by terrain or a room trick. |
| 3 | The room is cleared in 3 rounds or fewer. |
| 4 | Every player triggers a different boon tag. |
| 5 | No spell slots are spent. |
| 6 | No one takes damage from a room trick. |
| 7 | Every player drops at least one enemy. |
| 8 | The last enemy falls to a critical hit. |
| 9 | No healing is used. |
| 10 | Every player uses a terrain feature, like a rune, column, cable or ledge. |
| 11 | An enemy is defeated by a room trick it armed itself. |
| 12 | Someone leaves an offering at a shrine to Thils mid-fight, and the shrine survives. |
| 13 | The true exit is found before the fight ends. |
| 14 | A player brings an ally back up from 0 HP. |
| 15 | No one misses an attack in the final round. |
| 16 | No player ends a turn more than 30 ft from an ally. |
| 17 | An Absorbed Echo is defeated by a player using the same boon it carried. |
| 18 | No one takes the Dash or Disengage action. |
| 19 | A player finishes the room Bloodied without being healed. |
| 20 | DM's choice: the party did something clever, in character or funny enough to earn it. |

### Supporting rules *(proposed)*

- **Tags:** boons carry tags (Core, Echo, Reaper, Spell, Crit, Stance, Volley, Shadow, Rally, Guard, Bond, Flurry, Blood, Hunt, Payoff) for offer weighting and Resonance.
- **Resonance:** when 2 or more players hold boons with the same tag, each gains a small shared rider. Keying it to tags keeps Resonance alive now that exact duplicate boons are rarer. See Resonance riders below.
- **Scaling:** boon values use proficiency bonus (PB) where possible, so one boon pool works from level 5 to 20. Offers only include boons a character can use, so no Spell boons for a character without spells and no Bond boons without a summon or companion.
- **Extra Attack:** per-hit riders trigger once per turn unless the boon says otherwise.
- **2024 hooks:** Weapon Mastery properties (Vex, Topple, Push) and the Bloodied state make clean boon triggers.

### Resonance riders

When 2 or more players hold at least one boon with the same tag, each of them gains that tag's rider. Core and Payoff tags are excluded, so Resonance stays a reward for build synergy.

| Tag | Rider |
| --- | --- |
| Echo | Once per round, when an Echo-tagged ally triggers an echo within 30 ft of you, your next hit this round deals +PB force damage. |
| Reaper | When any Reaper-tagged player drops an enemy, every Reaper-tagged player gains +10 ft speed until the end of their next turn. |
| Spell | Once per round, when a Spell-tagged ally casts a leveled spell, your next cantrip or spell this round adds +PB to one damage roll. |
| Crit | When a Crit-tagged ally scores a critical hit, your crit range expands by 1 until you score a critical hit or the room ends. |
| Stance | While two or more Stance-tagged players are within 15 ft of each other, both gain +1 AC. |
| Volley | Ranged attacks by Volley-tagged players ignore cover from other creatures and deal +PB damage against targets another Volley player hit this round. |
| Shadow | Enemies within 5 ft of a Shadow-tagged player take a −PB penalty to passive Perception, and Shadow-tagged allies don't reveal each other when attacking from the same cover. |
| Rally | When you grant temp HP, healing or a buff to another Rally-tagged player, you both gain PB temp HP. |
| Guard | When a Guard-tagged ally within 15 ft takes damage, you can use your reaction to take half of it for them, reducing the total by PB. |
| Bond | Summons and companions count as allies for other Bond players' features, and gain +PB to damage rolls within 10 ft of another Bond player's summon or companion. |
| Flurry | Hits other Flurry-tagged players land on your target this round count as 1 hit toward your own multi-hit thresholds, like The Express or Thousand Cuts. |
| Blood | While any Blood-tagged player is Bloodied, all Blood-tagged players gain +PB to weapon and unarmed damage rolls. |
| Hunt | When a Hunt-tagged player marks, studies or hits a boss or a Large or larger creature, the next Hunt-tagged player to attack it this round has advantage. |

### Reveal tiers (proposed)

Boons have no fixed rarity. Every boon should be a valid pick, so a "common" label would only tell players some boons are worse. Instead, the app gives each offered card a reveal tier based on what the offer is, which sets how its reveal looks and sounds. It adds no tracking, no tagging and no balance changes.

| Tier | When it applies | How it reveals |
| --- | --- | --- |
| Hidden | A hidden boon: a class trigger or a gift from a met room condition | Veiled card that names the condition that was met |
| Evolved | An Evolution, from the wildcard or a Forge room | Longest pause, trembling card, light rays, a ghostly silhouette of the past strider |
| Fused | A Combination | The two source boons slide together into one card |
| Deepened | A held boon leveling to 2 or 3 | Its own color and a visible level tick |
| New | Any fresh Level 1 boon, payoff boons included | Clean, quick flip |

The first matching row wins. Cards flip in rising tier order, so the biggest one lands last.

Thils accent: Thils's Favor, Thils's Maze and Thils's hidden gifts get an extra overlay on top of their tier, marking them as the god's own gifts.

Table spotlight: offers are personal, so the full reveal plays on each player's device. The table display only celebrates Hidden, Evolved and Fused cards, naming the player, plus one party-wide reveal when a room condition unlocks hidden offers for everyone.

Look: boons are echoes of striders, so reveals use afterimages, light motes and silhouettes rather than lava or embers.

## Boon catalogue

Fifteen draft boons are in the main table: ten from Brian and five proposed. Four more batches follow it, bringing the pool to 70. Payoff boons sit in the same pool and read from the stat tracks listed after this table. Status tracks what still needs work before the boon goes into the app.

### Boons

| Boon | Tag | Level 1 | Level 2 | Level 3 | Next step | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Travert's Echoes | Echo | A physical attack hit echoes 25% of its damage in a 10 ft ring or a 10 ft directional rectangle. | Echoes twice. | Echoes 3 times. If an echo kills an enemy, bank an echo to release whenever you want. | Evolves into Chain of Echoes; combines with Elemain's Flight of Fancy | Locked |
| Reaper's Sprint | Reaper | On a kill, teleport up to 30 ft to a space behind another enemy. Your next hit has advantage and crits. | As Level 1, and killing the second enemy lets you jump to a third. | Adds another jump. Full of the Reaper's energy, you unleash a guaranteed hit for triple crit damage. | Evolves into Nothing Personal | Locked |
| Spellslinger's Delight | Spell | When a leveled spell hits, cast a cantrip for free. | A second known cantrip is also cast for free. | The second cantrip is cast at 3 targets for free. | Evolves into And You Get a Spell! | Locked |
| Critical Delight | Crit | Crit range 17 to 20, but non-crits deal 75% damage. | Crit range 15 to 20. | Crit range 10 to 20. Crits deal double, non-crits fall to 10%, and each crit adds another multiplier until you fail to crit or your turn ends. | Combines with Crits Are for Suckers or Elemain's Flight of Fancy | Locked |
| Crits Are for Suckers | Crit | You can't crit, but damage increases by 25%. | Damage +35%. | Damage +50%. | Combines with Critical Delight | Locked |
| A Fine Steel's Glint | Stance | As a bonus action, sheathe your weapon and anchor in place. You can't attack, but you have resistance to bludgeoning, piercing and slashing damage, and each turn you hold the stance adds one weapon damage die to your strike (up to PB). | You have resistance to all damage, and your strike carries you 10 ft forward from your spot. | You instantly teleport to the target enemy and hit, guaranteed. | Evolves into Samurai's Wake; combines with Stand Off | Locked |
| Stand Off | Stance | When you approach a group of 2 or more enemies, enter stand off. When one attacks you, roll a challenge against it, up to a number of times per round equal to this boon's level. Win and the attack misses and you roll a counterattack; lose and you exit stand off and the attack resolves normally. | You can shrug off one hit and stay in stand off. | When you counter, you deflect the attack onto a nearby enemy. | Combines with A Fine Steel's Glint | Locked |
| Elemain's Flight of Fancy | Volley | A fired or thrown projectile ricochets once for 50% damage. | 2 ricochets. | 3 ricochets. Each ricochet rolls a d20 and crits only on a 20. | Evolves into Elemain's Retribution; combines with Critical Delight or Travert's Echoes | Locked |
| Overhealing | Guard | Healing beyond max HP becomes temp HP. | Overhealed targets gain resistance. | The healer gains temp HP equal to half the amount overhealed. | Evolves into Overflowing Cup | Locked |
| Hardened Hide | Guard | Reduce damage taken by PB. | Attackers who hit you take PB damage. | Enemies within 10 ft have disadvantage attacking anyone but you. | Evolves into Titan's Hide | Locked |
| Cleansing Nova | Guard | Your heals end one condition on the target. | Heals pulse 10 ft, granting allies PB temp HP. | Enemies in the pulse take radiant damage equal to half the healing. | Evolves into Hex Unwoven | Locked |
| Riposte Step | Guard | When an attack misses you, move 5 ft without provoking, and your next attack against that attacker has advantage. | While Dodging, a miss lets you counterattack as a reaction. | Once per round, the counterattack is free and has advantage. | Evolves into Mirror Step | Locked |
| A Healthy Dose of Pain | Payoff (Max HP) | Once per turn, a hit adds damage equal to the HP your Max HP track grants. | The bonus also applies to reaction attacks. | When you take damage, your next hit also adds the damage you took. | Grows with its track | Locked |
| Avalanche Stride | Payoff (Speed) | Once per turn, a hit deals +1 damage for every 5 ft you moved this turn. | The bonus also applies to your first ranged attack after moving. | A hit after moving 20 ft or more knocks the target prone. | Grows with its track | Locked |
| Spillover | Payoff (Healing received) | Overhealing bursts as radiant damage on adjacent enemies. | The burst becomes a 10 ft radius. | Allies in the burst regain HP equal to half the damage it deals. | Grows with its track | Locked |

### Batch 1: caster, ranged, stealth and support boons

Thirteen boons for casters, ranged builds, stealth and support.

| Boon | Tag | Level 1 | Level 2 | Level 3 | Next step | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Overchannel | Spell | Once per room, cast a spell one level higher than the slot you spend. | Twice per room. | Once per room, cast it two levels higher instead. | Evolves into Pull From the Weave | Locked |
| Conduit | Spell | Once per turn, a creature your spell damages takes extra damage equal to PB. | The extra damage also hits one other creature within 10 ft of it. | The extra damage becomes 2 × PB and ignores resistance. | Evolves into Arc Conduit | Locked |
| Unbroken Focus | Spell | Advantage on saves to maintain concentration. | Once per turn, taking damage while concentrating grants PB temp HP. | Once per room, when you would lose concentration, you don't. | Evolves into Twin Focus | Locked |
| Elemental Residue | Spell | When a creature fails a save against your damaging spell, a 5 ft puddle of that spell's damage type forms in its space until the end of your next turn. Creatures entering or starting their turn there take PB damage of that type. | Puddles last the whole room, deal 2 × PB, and gain their element's rider. | A creature that fails a save while standing in a puddle of the same element takes maximum damage from the spell. | Evolves into Battlefield Artist | Locked |
| Leyline Surge | Payoff (Spell slot recovery) | Once per turn, unspent recovery points can be spent on a damaging spell for +1d6 force damage per point. | The force dice become d8s. | Each creature the boosted spell kills refunds 1 point. | Grows with its track | Locked |
| Momentum | Payoff (Martial resource recovery) | Once per turn, on a weapon hit, unspent martial recovery points can be spent for +1d6 damage of the weapon's type per point. | The dice become d8s. | Each creature the boosted hit kills refunds 1 point. | Grows with its track | Proposed |
| Deadeye Stance | Volley | If you haven't moved this turn, your ranged attacks ignore half cover and deal +PB damage. | They also ignore three-quarters cover. | Once per round, a hit pins the target: its speed is 0 until the end of its next turn. | Evolves into Every Moving Thing | Locked |
| Scatter Volley | Volley | Once per room, as an action, make a ranged attack against up to 3 creatures within 10 ft of a point you can see. | Up to PB creatures. | Twice per room, and creatures hit are pushed 10 ft. | Evolves into Rain of Splinters | Locked |
| Fading Veil | Shadow | Once per turn, after you drop an enemy, take the Hide action without spending an action. | You can Hide while only lightly obscured. | If an attack you make from hiding drops the target, you stay hidden. | Evolves into Gone in the Gaps | Locked |
| First Strike | Shadow | In the first round of a room, your attacks against creatures that haven't taken a turn deal +PB damage. | You also have advantage on initiative. | Your first hit in each room is a critical hit. | Evolves into Opening Contract | Locked |
| Vanishing Step | Shadow | Once per room, as a bonus action, teleport to an unoccupied space you can see within 30 ft and become Invisible until the start of your next turn. | Range becomes 60 ft. | Twice per room, and your first attack after teleporting has advantage. | Evolves into Stride Step | Locked |
| Twin Flame | Rally | When you cast a spell that targets only one ally, they also gain PB temp HP. | Single-target buff spells of 2nd level or lower can target one extra ally. | The extra target works for buff spells up to 4th level. | Evolves into Shared Flame | Locked |
| Bolster | Rally | Twice per room, as a bonus action, give an ally within 30 ft a d4 to add to one attack roll or saving throw. | The die becomes a d6, three times per room. | The die becomes a d8, and a use recharges when that ally drops an enemy. | Evolves into Lodge Backing | Locked |
| Kindled Ally | Rally | Once per turn, when you hit an enemy, the next ally to hit it deals +PB damage. | That ally also gains +10 ft speed until the end of their turn. | Once per round, that ally can attack the enemy as a reaction. | Evolves into Hunting Party | Locked |

- **First Strike:** overlaps the 2024 Assassin Rogue's Assassinate feature, so it stacks hard on that subclass.
- **Elemain's Flight of Fancy:** each ricochet rolls a d20 and crits only on a 20, which is what makes Elemain's Fancy Criticals pay off. Still to set: a range per bounce (for example 15 ft). Ricochets trigger once per turn, even with Extra Attack. Elemain's Retribution raises this to 3 + PB ricochets, and the 25% reduction on repeat hits compounds. Against one target, 9 ricochets add up to about 185% of a hit; spread across a group, every new target takes the full 50%.
- **Twin Flame:** at Level 3 it doubles Haste, so it may belong behind a Forge.

* **Elemental Residue riders:** fire puddles deal their damage again to creatures that end their turn in them, cold puddles are difficult terrain, lightning stops reactions, necrotic stops healing, poison leaves creatures Poisoned, and radiant reveals Invisible creatures. The app should track puddles per room.

### Batch 2: gap fillers

Twelve boons for control casters, summoners, many-hit builds, Bloodied builds, traps and boss hunting, plus payoffs for the three tracks that lacked one. Names echo figures from across the Archive's multiverse, fitting the idea that the local god hands back what past visitors taught it.

| Boon | Tag | Level 1 | Level 2 | Level 3 | Next step | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Ostra's Coin | Spell | Once per room, when a creature fails a save against your spell, flip a coin. Heads: an ally within 30 ft regains HP equal to PB × the spell's level. Tails: the creature takes that much necrotic damage. | Once per turn instead of once per room. | Call the side before flipping. Call it right and both sides happen. | Evolves into Token of Whim | Locked |
| Lenn's Descent | Spell | You know the remaining HP of every creature that failed a save against your spell this room. | Allies have advantage on their first attack each turn against a creature that failed a save against your spell this turn. | Once per room, a creature that fails a save against your control spell is also Incapacitated until the end of its next turn. | Evolves into The Rift Below | Locked |
| Corrow's Lure | Spell | When a creature fails a save against your spell, pull it up to 10 ft toward you or toward a point in the spell's area. | Pull up to 20 ft, and pulled creatures can't take reactions until the start of their next turn. | Once per room, every creature that fails a save against your area spell is pulled to the spell's center. | Evolves into Living Labyrinth | Locked |
| Collector's Menagerie | Bond | Your summons, familiar, companion and Wild Shape forms gain PB temp HP at the start of each room and deal +PB damage once per turn. | Once per room, when your summon or companion would drop to 0 HP, it drops to 1 instead and reappears within 5 ft of you. | Once per room, when you cast a spell that summons one creature, a second copy appears with half the HP. | Evolves into The Hoard | Locked |
| Thalisane's Weave | Bond | When you or your companion or summon takes damage, you can split it evenly between you. | When either of you regains HP, the other regains half as much. | Once per room, when either of you would drop to 0 HP, both of you drop to 1 instead. | Evolves into Life Weaver | Locked |
| The Express | Flurry | Each attack hit in a turn after your first deals +1 damage per earlier hit that turn. Weapon, unarmed and spell attacks all count. | +2 per earlier hit. | If you land 4 or more hits in a turn, your last hit pushes the target 15 ft and knocks it prone. | Evolves into Express Line | Locked |
| Breaker's Last Stand | Blood | While Bloodied, your weapon and unarmed hits deal +PB damage. | While Bloodied, you gain +10 ft speed and can't be Frightened. | While Bloodied, your crit range expands by 1, and your crits restore PB HP. | Evolves into Champion of the Ring | Locked |
| Thils's Favor | Shadow | Advantage on checks to detect and disarm room tricks, and you take half damage from them. | When you disarm a room trick, you can reset it so it only triggers on enemies. | Once per room, as a reaction, redirect a room trick that targets you onto an enemy within 30 ft. | Evolves into Thils's Maze | Locked |
| Zolic's Nine Eyes | Hunt | Against bosses and Large or larger creatures, your hits deal +PB damage. | Each time a boss uses a Legendary Resistance or Legendary Action, gain an Eye (up to 9). Each Eye adds +1d4 to your hits against that boss. | At 9 Eyes, your next hit against that boss is a critical hit, and your Eyes reset. | Evolves into God-Slayer | Locked |
| Deflector Burst | Payoff (Opening temp HP) | When the temp HP from your Opening temp HP track runs out, it bursts, dealing force damage equal to that amount to creatures within 5 ft. | The burst reaches 10 ft. | The burst also grants allies in range temp HP equal to half the damage. | Grows with its track | Locked |
| Hunter's Tally | Payoff (Flat damage) | Against Bloodied creatures, your flat damage bonus applies to every hit instead of once per turn. | Allies also add your bonus to their first hit each turn against a creature you hit. | When your hit drops a creature, your next hit adds double the bonus. | Grows with its track | Locked |
| Gleam Dealer's Gamble | Payoff (Fortune Dice) | Before rolling, stake a Fortune Die. If the roll succeeds, keep the die and deal +1d6 damage; if it fails, lose the die. | Stake up to 2 dice at once, +1d6 each. | Stake up to PB dice at once. | Grows with its track | Locked |

- **Ostra's Coin:** cantrips count as level 1 for the coin.
- **Bond boons:** summons and companions don't inherit their summoner's other boons, which keeps summoner builds from doubling every effect.
- **The Express:** built for Monks, dual wielders using the Nick mastery, and multi-beam Eldritch Blast.
- **Warlocks:** slot recovery can buy Pact Magic slots at the same point cost as their level, so Warlocks aren't left out of the track.
- **Zolic's Nine Eyes:** pairs with the Heavy Crown Pressure, since extra Legendary Actions feed Eyes faster.
- **Lore names:** swap any of them if you'd rather keep certain figures out of the Basalts.

### Batch 3: core boons and thin tags

Ten Core boons any character can draft, built from Brian's list, plus sixteen boons for the thinnest tags.

| Boon | Tag | Level 1 | Level 2 | Level 3 | Next step | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Fleet Foot | Core | +10 ft speed. | +15 ft speed. | +20 ft speed. | Core: no evolution | Locked |
| Unshackled | Core | Advantage on saves and checks to avoid or escape Grappled and Restrained. | Your speed can't be reduced by spells or effects. | You can't be Grappled or Restrained. | Core: no evolution | Locked |
| Elemental Ward | Core | Resistance to one of acid, cold, fire, lightning or thunder, chosen when drafted. | Resistance to a second of those types. | Resistance to all five. | Core: no evolution | Locked |
| Pocket Sweep | Core | Once per turn, loot or pick up an item within reach without using an action. | You can also loot a fallen creature within 15 ft. | Once per room, use a consumable you looted this room without any action. | Core: no evolution | Locked |
| Quick Cantrip | Core | Once per room, cast a cantrip as a bonus action. | Twice per room. | Once per turn, any cantrip that takes an action can be cast as a bonus action instead. | Core: no evolution | Locked |
| Hardy | Core | +1 max HP per character level. | +2 max HP per character level. | +3 max HP per character level. | Core: no evolution | Locked |
| Honed | Core | +1 to one ability score, up to 20. | +2 total, split or stacked. | +2 total, and that score can go up to 22 this run. | Core: no evolution | Locked |
| Keen Reflexes | Core | +2 to initiative. | +PB to initiative instead. | You also have advantage on initiative. | Core: no evolution | Locked |
| Steady Will | Core | Advantage on saves against being Charmed or Frightened. | You can't be Frightened. | You can't be Charmed either. | Core: no evolution | Locked |
| Night Eyes | Core | Darkvision 60 ft, or +60 ft if you already have it. | You can see through magical darkness within 30 ft. | Blindsight 15 ft. | Core: no evolution | Locked |
| Resounding Blow | Echo | Once per turn, when you hit, the target takes 25% of the damage again at the start of its next turn. | The delayed echo deals 40%. | If the delayed echo kills, it jumps to the nearest enemy. | Evolves into Seismic Aftershock | Locked |
| Echoing Step | Echo | After you move at least 20 ft, the first attack against you before your next turn has disadvantage. | When that attack misses, the attacker takes PB force damage. | Your first hit each turn after moving 20 ft echoes 50% of its damage onto a second creature within 10 ft. | Evolves into Phantom Phalanx | Locked |
| Last Rites | Reaper | Your hits against Bloodied creatures deal +PB damage. | When you drop a creature, gain PB temp HP. | A non-boss creature with fewer than 5 × PB HP drops to 0 when you hit it. | Evolves into Bell Tolls | Locked |
| Harvest | Reaper | Each creature you drop grants a Soul (up to PB per room). Spend one to add 1d8 necrotic damage to a hit. | As a reaction, spend a Soul to reduce damage you take by 1d8 + PB. | Souls carry over between rooms on the same floor. | Evolves into Soul Furnace | Locked |
| Marked Quarry | Hunt | Once per room, as a bonus action, mark a creature. Your hits on it deal +1d6 damage, no concentration needed. | You always know where the marked creature is within 60 ft, even if it's hidden. | When the mark drops, move it for free, and the bonus becomes +2d6. | Evolves into Apex Predator | Locked |
| Weak Point | Hunt | Once per room, as a bonus action, study a creature to learn its lowest save and one resistance or vulnerability. | Your first hit each turn against it ignores resistance. | Your crit range against it expands by 2. | Evolves into Fatal Anatomy | Locked |
| Thousand Cuts | Flurry | Each hit after your first on the same creature in a turn reduces its speed by 5 ft until your next turn. | At 3 hits on one creature in a turn, it has disadvantage on its next attack. | At 4 hits, it must make a Con save against your DC or be Stunned until the start of your next turn. | Evolves into Death by a Thousand | Locked |
| Second Hand | Flurry | Once per turn, an attack you make as a bonus action (Nick, Flurry of Blows, two-weapon fighting) deals +PB damage. | That attack has advantage. | If your action attack and bonus attack both hit the same creature, it's knocked prone. | Evolves into Twin Tempest | Locked |
| Bleed Out | Blood | As a bonus action, lose PB HP to add 2 × PB damage to your next hit this turn. | If that hit drops the target, the lost HP returns as temp HP. | Once per room, lose half your current HP to make your next hit a critical hit. | Evolves into Crimson Sovereign | Locked |
| Red Mist | Blood | When you become Bloodied, gain PB temp HP and +10 ft speed until your next turn. | When you become Bloodied, make one attack as a reaction. | Once per room, when you drop to 0 HP, keep acting until the end of your next turn before falling. | Evolves into Undying Rage | Locked |
| Lucky Break | Crit | Once per room, reroll a natural 1 on an attack roll. | Once per room, after you hit, turn the hit into a critical hit. | Each critical hit you score restores one use of Level 2. | Evolves into House Always Wins | Locked |
| Iron Root | Stance | As a bonus action, root yourself: you can't move, but you can't be moved or knocked prone. | While rooted, enemies that end their turn within your reach take PB damage. | While rooted, your melee reach increases by 5 ft. | Evolves into Tectonic Anchor | Locked |
| Pack Tactics | Bond | When you and your summon or companion hit the same creature in a round, the second hit deals +PB damage. | Once per round, your companion can make an opportunity attack without using its reaction. | When your companion drops a creature, you gain PB temp HP and it can move up to half its speed. | Evolves into Alpha's Call | Locked |
| Swap Places | Bond | Once per room, as a bonus action, swap places with your summon or companion. | Once per round instead. | After swapping, you both have advantage on your next attack. | Evolves into Entanglement Rift | Locked |
| Elemental Quiver | Volley | Once per turn, a ranged hit deals +PB fire, cold or lightning damage, your choice. | Cold also slows the target by 10 ft, lightning stops its reactions, and fire burns for PB at the start of its turn. | You can apply two elements to one hit. | Evolves into Prismatic Barrage | Locked |
| Battle Standard | Rally | Once per room, as a bonus action, plant a standard. Allies within 10 ft add +PB to one damage roll per turn until it's knocked over (AC 15, 5 × PB HP). | Allies near the standard have advantage on saves against being Frightened, and the radius becomes 15 ft. | Allies near the standard regain PB HP at the start of their turns. | Evolves into Immortal Banner | Locked |

- **Core tag:** every character can draft Core boons. Like payoffs, they don't evolve or combine, so they're steady slot fillers rather than build-defining picks.
- **Honed:** boons can touch ability scores because they reset every run; stat tracks still can't. Level 3 lets one score reach 22 for the run.
- **Quick Cantrip:** the 2024 bonus-action spell rule only blocks spells cast with slots, so Level 3 allows two cantrips a turn. That's very strong for Warlocks with Eldritch Blast.
- **Unshackled:** 5e has no "immobilized" condition, so it covers Grappled, Restrained and speed reductions.
- **Pocket Sweep:** 2024 already makes drinking a potion a bonus action, so Level 3 goes one step further.

### Batch 4: lore boons

Three boons for casters, healers and anyone fighting the dungeon itself, each an echo of a strider Thils absorbed.

| Boon | Tag | Level 1 | Level 2 | Level 3 | Next step | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Ulma's Thread | Shadow | You always know the way back to the room's entrance. Once per room, as a reaction, ignore a room trick or Shift Action that would move or teleport you. | Advantage on saves against room tricks, and difficult terrain costs you no extra movement. | Once per room, as a bonus action, pull yourself and one willing ally within 30 ft back to any space you occupied this room. | Evolves into Ball of Yarn | Locked |
| The Archivist's Index | Spell | Once per room, swap one prepared or known spell for another on your class list. | Twice per room, and a swapped-in spell deals or heals +PB the first time you cast it. | Once per room, cast a spell from your class list that you don't have prepared, using a slot. | Evolves into The Whole Shelf | Locked |
| Weaver's Mending | Guard | Your healing spells and features restore +PB HP. | A single-target healing spell can target one more creature within range. | Once per room, a healing spell restores its maximum amount. | Evolves into Master Weaver | Locked |

| Evolution | From | Effect | Status |
| --- | --- | --- | --- |
| Ball of Yarn | Ulma's Thread | Once per run, extract the whole party from any room, not just after a boss, keeping loot as if you'd beaten the last boss you passed. | Locked |
| The Whole Shelf | The Archivist's Index | While in the Basalts, you have every spell on your class list prepared. | Locked |
| Master Weaver | Weaver's Mending | Once per room, when an ally within 60 ft drops to 0 HP, use your reaction to cast a healing spell on them without spending a slot. | Locked |

- **Ulma's Thread:** Ulma Unar, "Ball of Yarn," is the only Pale Lodge member to escape the Labyrinth of Thilsavrass with her target three times, and she now recruits to kill its god. That Thils absorbed her technique anyway makes a great table moment, and a strong hook.
- **Weaver's Mending:** named for the Pale Lodge's Weaver order of healers, whose master is Thalisane.

### Hidden boons: class triggers (proposed)

| Class | Condition | Hidden boon | Effect |
| --- | --- | --- | --- |
| Barbarian | Clear a room while Bloodied without being healed in it | Unbroken | While Bloodied, your Rage damage bonus doubles. |
| Bard | A fight ends with an enemy charmed, frightened or talked into surrender | Charm the Pants Off | Once per room, a creature that fails a save against your charm spell fights for you until the end of its next turn. |
| Cleric | Restore an ally from 0 HP and deal radiant damage in the same turn | Divine Witness | Channel Divinity regains one use after each boss. |
| Druid | Drop an enemy in Wild Shape and another with a spell in the same room | Many Faces | You can cast cantrips while in Wild Shape. |
| Fighter | Hit with every attack you make in a room (at least 6 attacks) | Perfect Form | Action Surge regains one use after each boss. |
| Monk | Clear a room using only unarmed strikes | Empty Hand | Flurry of Blows makes one extra strike. |
| Paladin | Heal an ally and Divine Smite in the same turn | Oathkeeper | Once per room, Divine Smite costs no spell slot. |
| Ranger | Hit your Hunter's Mark target with every attack you make in a room | Pog's Path | You ignore difficult terrain, and room tricks never reveal your position. |
| Rogue | Drop an enemy that never saw you | Unseen Hand | Your Sneak Attack dice become d8s. |
| Sorcerer | Spend every Sorcery Point you have in a single room | Wild Overflow | Regain half your Sorcery Points at the end of each room. |
| Warlock | Hit with every Eldritch Blast beam in a turn of 3 or more beams | Pact Echo | Your Pact Magic slots refresh after each boss. |
| Wizard | Keep three different spell effects active on enemies at once | The Archivist | Once per floor, cast a spell of 5th level or lower from your spellbook without spending a slot. |

### Thils's hidden gifts *(proposed)*

The hidden boons unlocked by room conditions. Like class hidden boons, they sit in the hidden slot and never level, evolve or combine. They come straight from Thils, god of mazes, traps and lost things.

| Gift | Effect |
| --- | --- |
| Lost and Found | Once per run, recover one consumable you used up this run. |
| Thils's Wink | Once per room, reroll a d20 test made against a room trick. |
| Pilgrim's Due | Gain 1 extra Devotion when you extract. |
| Keeper of Ways | You always see a room's true exit. |
| Collector's Eye | Your share of run loot increases by 10%. |
| Trapwise | Room tricks you trigger deal half damage to you. |
| Maze Runner | +10 ft speed in rooms with more than one exit. |
| Offering Accepted | Once per floor, when you drop to 0 HP, drop to 1 instead. |

### Stat tracks

| Track | Per rank | Status |
| --- | --- | --- |
| Max HP | +2 max HP | Draft |
| Spell slot recovery | 1 recovery point per room clear, spent to recover spell slots. Rank 20 means 20 points a room. | Draft |
| Martial resource recovery | 1 martial recovery point per room clear, spent to recover class resources. Kept in its own pool, separate from slot recovery points. | Proposed |
| Opening temp HP | +2 temp HP at the start of each room | Proposed |
| Flat damage | +1 to one damage roll per turn | Proposed |
| Healing received | +1 HP to every heal you receive | Proposed |
| Speed | +5 ft for every 4 ranks | Proposed |
| Fortune Dice | 1 reroll die for every 5 ranks, refreshed each run | Proposed |

- **Devotions per rank** *(proposed)***:** ranks 1 to 5 cost 3 Devotions each, ranks 6 to 10 cost 5, and ranks 11 to 20 cost 8. Maxing one track takes 120 Devotions, about six full runs.
- **Tier caps** *(proposed)***:** max rank 5 at levels 5 to 10, rank 10 at levels 11 to 16, and rank 20 at levels 17 to 20. Devotions earned past a cap are banked until the character reaches the next tier.

* **Slot recovery costs** *(proposed)***:** use the 2024 Sorcerer's Font of Magic costs: 2 points for a 1st-level slot, 3 for 2nd, 5 for 3rd, 6 for 4th and 7 for 5th. Slots above 5th level can't be recovered this way, which keeps 20 points a room from refilling 9th-level slots. Points can be spent any time until the next room clear, then leftovers fade, so Leyline Surge has a window to spend them as damage.
* **Martial recovery costs** *(proposed)***:** 1 point for a Focus Point (Monk), 2 for a Superiority die (Battle Master), 2 for a Psionic Energy die (Psi Warrior, Soulknife) and 3 for a Rage use (Barbarian). Points fade at the next room clear the same way, so Momentum has a window to spend them as damage.

### Evolutions

| Evolution | From | Effect | Status |
| --- | --- | --- | --- |
| Chain of Echoes | Travert's Echoes | Keeps Level 3. If echoes hit the same enemy 4 times in one turn, you rise 10 ft and slam down, causing a 30 ft echo for 50% damage. The slam adds an echo to the next echo that hits an enemy other than the big echo's main target. | Locked |
| Nothing Personal | Reaper's Sprint | Hitting an enemy from behind lets you teleport behind another enemy for a free attack at 50% damage. On a hit it repeats, up to PB times, until you miss or kill. A kill during the chain earns the Reaper's favor: his scythe lands on the first attack of your next hit for significant damage. | Locked |
| And You Get a Spell! | Spellslinger's Delight | When a single-target spell hits, cast it for free at another target. If that hits, you also get your three-target cantrip cast. Spells of 6th level or higher can be copied only once per room. | Locked |
| Samurai's Wake | A Fine Steel's Glint | You get the Level 3 teleport, and enemies in the line from you to the target take lightning damage. You then turn and teleport back to your starting position, hitting the target again. | Locked |
| Elemain's Retribution | Elemain's Flight of Fancy | Ricochets 3 + PB times. Crits split into two projectiles, and splits don't ricochet. Ricochets can return to the same target, dealing 25% less damage for each repeated hit, compounding (50%, then about 38%, 28%, 21% and so on). Built for groups, but still useful against a single target. | Locked |
| Battlefield Artist | Elemental Residue | Keeps Level 3. Puddles now form whether a creature fails or succeeds on its save. Puddles of different elements combine when they touch: fire and cold make steam that heavily obscures the area, and lightning arcs between any puddles it touches. | Locked |

### More evolutions

One evolution for every boon that lacked one. Each keeps its boon's Level 3 effect and adds to it.

| Evolution | From | Effect | Status |
| --- | --- | --- | --- |
| Overflowing Cup | Overhealing | Temp HP from Overhealing stacks with other temp HP instead of replacing it. | Locked |
| Titan's Hide | Hardened Hide | Once per room, as a bonus action, gain resistance to all damage until the start of your next turn, and enemies within 10 ft can only attack you. | Locked |
| Hex Unwoven | Cleansing Nova | Your heals also end curses and remove one level of Exhaustion, and the pulse reaches 20 ft. | Locked |
| Mirror Step | Riposte Step | You no longer need to Dodge: when an attack misses you, teleport up to 10 ft and counterattack for +PB damage. | Locked |
| Pull From the Weave | Overchannel | Your spell slots no longer have levels: any slot can cast any spell you know, at any level up to your highest slot. Wish and other reality-altering spells still need a slot of their own level. | Locked |
| Arc Conduit | Conduit | The extra damage chains to every creature within 10 ft of the first target. | Locked |
| Twin Focus | Unbroken Focus | Once per room, concentrate on two spells at once until the end of your next turn. | Locked |
| Every Moving Thing | Deadeye Stance | Once per round while you haven't moved, make a ranged opportunity attack against any creature that moves within your range. | Locked |
| Rain of Splinters | Scatter Volley | The area grows to 20 ft, and you choose which creatures in it are hit. | Locked |
| Gone in the Gaps | Fading Veil | While hidden, you can move through creatures' spaces, and your first hit each turn deals +2 × PB damage. | Locked |
| Opening Contract | First Strike | Your first hit in each room also deals maximum damage on its dice. | Locked |
| Stride Step | Vanishing Step | Bring one willing ally within 5 ft with you; both of you are Invisible until the start of your next turn. | Locked |
| Shared Flame | Twin Flame | Once per room, a single-target buff spell of any level can target one extra ally. | Locked |
| Lodge Backing | Bolster | The die becomes a d10, and you can grant it as a reaction after the ally sees their roll. | Locked |
| Hunting Party | Kindled Ally | Every ally who hits the enemy this round deals +PB damage, not just the first. | Locked |
| The Hoard | Collector's Menagerie | Once per floor, keep one extra summon from a spell for a whole room without concentrating on it. | Locked |
| Life Weaver | Thalisane's Weave | You can weave one ally into the link as well. | Locked |
| Express Line | The Express | Your hit bonus carries into your next turn as long as you hit at least once each turn. | Locked |
| Champion of the Ring | Breaker's Last Stand | While Bloodied, you make one extra attack when you take the Attack action. | Locked |
| Thils's Maze | Thils's Favor | Once per room, set your own trick: a 10 ft square where entering enemies must make a Dex save against your DC or take 4 × PB damage and be Restrained. | Locked |
| God-Slayer | Zolic's Nine Eyes | Eyes build against any creature, and at 9 Eyes your hit ignores resistance and immunity. | Locked |
| Token of Whim | Ostra's Coin | Once per floor, flip the token. Heads: a dying ally returns at half HP. Tails: a non-boss enemy below PB × 10 HP drops to 0. | Locked |
| The Rift Below | Lenn's Descent | Creatures affected by your control spells take 2 × PB psychic damage at the start of each of their turns. | Locked |
| Living Labyrinth | Corrow's Lure | Pulled creatures are also Restrained until the end of their next turn. | Locked |

### Batch 3 evolutions

Each keeps its boon's Level 3 effect and adds a capstone that changes how the character plays.

| Evolution | From | Effect | Status |
| --- | --- | --- | --- |
| Seismic Aftershock | Resounding Blow | When your delayed echo triggers, it erupts in a 10 ft radius around the target, dealing its 40% damage to every enemy there and knocking them prone. | Locked |
| Phantom Phalanx | Echoing Step | Every 20 ft you move leaves a solid afterimage in the space you left (up to PB). Once per turn, when you attack, each afterimage makes an echo strike against an enemy within 5 ft of it for 50% damage. | Locked |
| Bell Tolls | Last Rites | Your execution threshold (5 × PB HP) triggers whenever an enemy starts its turn within 15 ft of you, dropping it to 0 HP with no attack roll. Bosses below 10 × PB HP take 3 × PB necrotic damage at the start of their turns instead. | Locked |
| Soul Furnace | Harvest | Your Soul cap doubles, and you can spend 3 Souls at once, with no action, to take an extra turn after this one (once per floor) or turn a hit into a critical hit. | Locked |
| Apex Predator | Marked Quarry | Mark up to 3 creatures at once. Your attacks against any marked creature also deal your 2d6 mark damage to every other marked creature within 30 ft. | Locked |
| Fatal Anatomy | Weak Point | Once per room, declare an enemy vulnerable to your next attack's damage type until the end of your turn. Immunity becomes resistance, and resistance becomes normal damage. | Locked |
| Death by a Thousand | Thousand Cuts | Once per room, when a creature fails its save against your 4-hit Stun, immediately make PB free attacks against it. | Locked |
| Twin Tempest | Second Hand | Your bonus action attack becomes two attacks, and both get Second Hand's damage and prone riders. | Locked |
| Crimson Sovereign | Bleed Out | Spending your own HP can't drop you below 1. Whenever you spend HP for Bleed Out, every enemy within 15 ft takes necrotic damage equal to the HP you lost. | Locked |
| Undying Rage | Red Mist | When your Level 3 effect triggers at 0 HP, dropping an enemy before the end of your next turn ends the fall, restores you to 3 × PB HP and refreshes the Level 3 use for the room. | Locked |
| House Always Wins | Lucky Break | When you roll a natural 1 on any d20 Test, or an enemy rolls a natural 20 against you, it becomes a critical success for you and a normal miss for the enemy. | Locked |
| Tectonic Anchor | Iron Root | While rooted, the ground within your reach is difficult terrain for enemies, and as a bonus action you can stomp to pull every creature within 20 ft into your reach. | Locked |
| Alpha's Call | Pack Tactics | When you take the Attack action, your summon or companion makes one free attack against your target without using its action or reaction. | Locked |
| Entanglement Rift | Swap Places | You can also swap places with an unwilling enemy within 30 ft of your companion if it fails a Cha save against your DC, and you and your companion each get a free reaction attack against it. | Locked |
| Prismatic Barrage | Elemental Quiver | Your ranged hits apply fire, cold and lightning at once for +3 × PB total damage, and hitting a target already carrying all three triggers a 10 ft elemental explosion for 2 × PB damage. | Locked |
| Immortal Banner | Battle Standard | Wear the standard on your back so the aura moves with you and can't be knocked over. Once per room, allies in the aura who drop to 0 HP drop to 1 instead. | Locked |

### Balance and wording notes

- **Reaper's Sprint:** a guaranteed crit at Level 1 is strong for Rogues and Paladins, since Sneak Attack and Divine Smite dice double. Consider advantage plus crit on 18 to 20 at Level 1, with the auto crit at Level 2. Add a teleport range, such as 30 ft, and confirm whether "behind them" means the killed enemy or the next one.
- **Nothing Personal:** cap the chain at PB extra attacks per turn. Against low AC, a high-level fighter could otherwise chain a dozen times or more.
- **And You Get a Spell!:** free copies of Disintegrate or Power Word Kill will melt bosses. Consider a free copy once per room, then a copy costs a slot one level lower.
- **Critical Delight:** the Level 3 multiplier can reach ×5 with Extra Attack. Cap it at ×4 or reset it each turn. "Double" means the whole damage total is doubled.
- **Crits Are for Suckers:** the Level 2 step is small. Consider 25%, 35%, then 50%.
- **Travert's Echoes:** echoes trigger once per turn, even with Extra Attack. Still to decide: whether echoes hit allies, whether several echoes can hit the same enemy, how many echoes can be banked, and whether banked echoes expire after a room.
- **Chain of Echoes:** the final clause needs a pass to pin down which target gains the extra echo.
- **"Behind":** means physically behind the target. Some attacks only hit in one direction, so being behind also keeps you out of them.
- **Spell "hits":** a failed saving throw counts as a hit.

* **A Fine Steel's Glint:** define "less damage" (for example, damage reduced by PB at Level 1 and resistance at Level 2), the damage added per turn held (for example, +1 weapon die, up to PB turns), the Level 3 teleport range, and whether you can use reactions or cast spells in stance.
* **Stand Off:** the challenge is a contest using your highest ability against the attacker's same ability, so a Strength-based warrior rolls Strength against Strength. Counters don't use your reaction; instead, you can counter a number of times per round equal to the boon's level. Entering stand off is a free action, once per turn.
* **Overhealing:** 5e temp HP don't stack; new temp HP only replace old if higher. Decide the resistance type and duration, such as all damage until the start of the healer's next turn. It pairs with Spillover: Overhealing rewards big heals, and Spillover turns the excess into damage. Both stay separate boons.
* **Samurai's Wake:** set the lightning damage and decide whether the return hit is also guaranteed.
* **A Healthy Dose of Pain:** Level 1 now adds the HP your Max HP track grants, once per turn, so it grows with the track instead of adding full HP (around +90 a hit at level 10) to every attack.

## Combinations

A Combination fuses two specific Level 3 boons into one slot, trading the Evolution path for an open slot. Super Normal is the first designed pair.

| Combination | Boons | Effect | Status |
| --- | --- | --- | --- |
| Super Normal | Critical Delight + Crits Are for Suckers | You lose Critical Delight's non-crit penalty and never critically fail an attack roll: a natural 1 still misses if it doesn't meet AC, but triggers no fumble effects. Your crit range is 18 to 20, non-crits deal +50% damage, and crits deal triple damage plus PB d20. | Locked |
| Still Water | A Fine Steel's Glint + Stand Off | Entering either stance activates both, and you can still counter while in stance. In stance, you take half damage from all sources and can make up to 3 Stand Off counters per round. Each successful counter deflects the attack onto a nearby enemy and adds 1 turn of stored damage (up to PB) to your guaranteed teleporting strike. | Locked |
| Elemain's Fancy Criticals | Elemain's Flight of Fancy + Critical Delight | Your ricochets use your Critical Delight crit range (10 to 20) instead of only a natural 20, and each ricochet crit builds and benefits from Critical Delight's multiplier. | Locked |
| Shooting Gallery | Elemain's Flight of Fancy + Travert's Echoes | Each ricochet triggers a Level 3 Travert's Echo (three pulses for 25% of the ricochet's damage in a 10 ft ring around each target hit), and any kill from a ricochet or its echoes banks an echo. | Locked |

- **Eligibility** *(proposed)***:** only listed pairs can combine, and both boons must be at Level 3. The app flags a player as eligible when they hold both.
- **Super Normal d20s** *(proposed)***:** PB d20s on a crit, so the bonus scales from level 5 to 20.

### More combinations

| Combination | Boons | Effect | Status |
| --- | --- | --- | --- |
| Dragnet | Corrow's Lure + Elemental Residue | Pulled creatures trigger every puddle they're dragged through. | Locked |
| Rush Hour | The Express + Travert's Echoes | Your echoes gain The Express's hit bonus. | Locked |
| Immovable Object | Hardened Hide + Stand Off | While in stand off, your damage reduction doubles, and counters deal extra damage equal to the damage you reduced this round. | Locked |
| Blood and Glory | Breaker's Last Stand + Critical Delight | While Bloodied, Critical Delight's non-crit penalty doesn't apply. | Locked |
| Pack Leader | Collector's Menagerie + Twin Flame | Buff spells you cast on yourself also affect your summon or companion. | Locked |
| Contract Kill | Zolic's Nine Eyes + First Strike | Your first hit on a boss each room grants 3 Eyes. | Locked |
| Ghost Reaper | Fading Veil + Reaper's Sprint | Every Reaper's Sprint teleport leaves you hidden. | Locked |

### Batch 3 combinations

| Combination | Boons | Effect | Status |
| --- | --- | --- | --- |
| Seismic Waltz | Resounding Blow + Echoing Step | Moving 20 ft detonates any pending Resounding Blows on enemies within 30 ft for 50% damage instead of 40%, and each detonation triggers Echoing Step's 10 ft splash. | Locked |
| The Ferryman's Toll | Last Rites + Harvest | Your execution threshold rises by PB HP for every Soul you hold (up to 10 × PB HP), and executing a creature grants 2 Souls instead of 1. | Locked |
| Dead to Rights | Marked Quarry + Weak Point | Marking a quarry also applies Weak Point with the same bonus action. Your +2d6 mark damage ignores resistance and doubles to +4d6 on a crit, which now triggers on 18 to 20. | Locked |
| Blender | Thousand Cuts + Second Hand | Each hit from your bonus action attacks counts as 2 hits toward Thousand Cuts. Against a prone creature, the Stun threshold drops from 4 hits to 3. | Locked |
| Martyr's Engine | Bleed Out + Red Mist | Spending HP on Bleed Out triggers all of Red Mist's Bloodied effects even if you aren't Bloodied. At 0 HP during Red Mist's extra turn, Bleed Out's Level 3 auto-crit costs no HP and works on every attack that turn. | Locked |
| Loaded Dice | Lucky Break + Ostra's Coin | When you score a crit or spend a Lucky Break use, Ostra's Coin flips and lands on your called side, triggering both the heal and the necrotic damage. | Locked |
| Living Bastion | Iron Root + Battle Standard | Using Iron Root plants your Battle Standard in your space for free, with no once-per-room limit, and the standard can't be damaged or knocked over while you stay rooted. | Locked |
| Pack Swap | Pack Tactics + Swap Places | Swapping places with your companion deals 2 × PB force damage to every enemy adjacent to either space and gives your companion a free opportunity attack. | Locked |
| Tempest Volley | Elemental Quiver + Scatter Volley | Scatter Volley can be used once per turn instead of twice per room (up to 3 creatures), and every creature hit suffers both of your chosen Elemental Quiver effects. | Locked |
| Hemomancer | Bleed Out + Cleansing Nova | Spending HP for Bleed Out releases a 10 ft Cleansing Nova pulse that heals allies for the HP spent and deals that much radiant damage to enemies in it. | Locked |

## Pressures

Pressures are optional challenges that raise the payout of loot and Quantum Basalts. The name is locked; the list and bonus values below are proposed.

| Pressure | Effect | Loot and QB bonus |
| --- | --- | --- |
| Closing Ring | The room's outer ring becomes hazardous terrain, growing inward every 3 rounds. | +15% |
| Brittle Ground | Critical hits against players crack the floor beneath them. | +10% |
| Narrow Seam | Boon offers drop from 4 to 3. | +15% |
| Restless Stone | A shift action triggers mid-fight in every room, not just boss rooms. | +15% |
| Heavy Crown | Bosses gain one extra Legendary Action. | +20% |

- **Selection** *(proposed)***:** the party picks Pressures before entering, and bonuses stack. Percentage bonuses round up per player.
- **Upgrades:** buying extra Pressures, or harsher versions of them, is part of the permanent upgrade path.
- **Closing Ring details** *(proposed)***:** the ring applies in combat, elite and boss rooms, not the Reprieve. It starts 5 ft deep at round 1 and grows 5 ft at the start of rounds 3, 6, 9 (2, 4, 6 for Closing Ring II). A creature that enters the ring or starts its turn there takes room trick damage for the floor (PB d6, or PB d8 from floor 3) as force damage. It never covers the centre 10 by 10 ft. The DM advances it each round, and players see it on their battle map.

* **Pale Lodge contracts** *(proposed)***:** the Lodge could list each run as a contract whose lethality rating rises with every Pressure, an in-world way to show the risk the party is choosing.

### Availability

Parties start with the Pressures that make rooms harder, and unlock the ones that make bosses harder through Extra Pressures. One owner unlocks them for the whole party.

- **From the start:** Brittle Ground, Narrow Seam and Closing Ring.
- **Extra Pressures, rank 1:** unlocks Restless Stone and Heavy Crown.
- **Extra Pressures, rank 2:** unlocks the harsher versions below. Each one replaces its base version rather than stacking with it.

| Harsher version | Change | Loot and QB bonus |
| --- | --- | --- |
| Closing Ring II | The ring grows every 2 rounds instead of 3. | +25% |
| Brittle Ground II | The crack also knocks the player prone. | +20% |
| Narrow Seam II | Boon offers drop to 2. | +25% |
| Restless Stone II | Two Shift Actions per fight. | +25% |
| Heavy Crown II | Bosses gain +1 Legendary Action and +1 Legendary Resistance. | +30% |

## Loot, extraction and death

The deeper a party goes before extracting, the larger the share of loot it keeps. Rewards also scale with entry level, using the 2024 tiers of play. All values here are proposed.

| Extract after | Loot kept |
| --- | --- |
| Floor 1 boss | 25% |
| Floor 2 boss | 40% |
| Floor 3 boss | 60% |
| Floor 4 boss | 80% |
| Full clear (floor 5 legendary boss) | 100% |

| Entry level | Reward multiplier |
| --- | --- |
| 5 to 10 | ×1 |
| 11 to 16 | ×2 |
| 17 to 20 | ×4 |

| Boss defeated | Quantum Basalts | Running total |
| --- | --- | --- |
| Floor 1 | 5 | 5 |
| Floor 2 | 8 | 13 |
| Floor 3 | 12 | 25 |
| Floor 4 | 15 | 40 |
| Legendary boss (floor 5) | 25 | 65 |

- **Quantum Basalt payout:** set per boss (table below), times the entry-level multiplier, and awarded to each player on extraction. Dying forfeits them, except Basalts earned by passing.
- **Death lockout:** the dungeon seals itself against the character for 1d4 days per floor reached.
- **Boons reset:** every run starts with empty boon slots unless an upgrade says otherwise.

### What leaves the dungeon

Boons and stat tracks stay in the Basalts. Characters leave with loot only:

- Magic items
- Resources, including Quantum Basalts
- Weapons and armor
- For the very perceptive, a glimpse of the bad guy behind the bad guy

## Loot tables *(proposed)*

Loot is what someone lost. Thils collects lost things, so the Basalts pay out what past striders, pilgrims, tourists and the gate's builders left behind, not stone or fire gear. Floors 1 and 2 pay trinkets, consumables and mild gear, floor 4 pays rare items, and a full clear opens Thils's Vault, where each player drafts a build-defining relic.

### Value ladder

A Quantum Basalt sells for 1,000 credits, and a portable personal stepgate costs 10,000,000. Item values are the 2024 DMG prices read as credits (1 credit = 1 gp).

| Thing | Credits | Quantum Basalts |
| --- | --- | --- |
| Common magic item | 100 | 0.1 |
| Uncommon magic item | 400 | 0.4 |
| One Quantum Basalt | 1,000 | 1 |
| Rare magic item | 4,000 | 4 |
| Very rare magic item | 40,000 | 40 |
| One player's tier 1 full clear | 65,000 | 65 |
| Legendary magic item | 200,000 | 200 |
| One player's tier 3 full clear (×4) | 260,000 | 260 |
| Every upgrade rank | about 1,000,000 | about 1,000 |
| Portable personal stepgate | 10,000,000 | 10,000 |

- **Selling:** items sell for half their value, but Basalts always sell at full value, which keeps them the currency everyone wants.
- **The stepgate is a campaign goal:** four players pooling every Basalt from tier 3 full clears need about 10 clears, and every Basalt spent on upgrades pushes it further out.

### When loot drops

| Source | Loot |
| --- | --- |
| Combat room | 1 roll on the floor loot roll. |
| Elite room | 2 rolls. |
| Strider remains (terrain) | Search with Investigation (DC 10 + floor number): 1 trinket, plus 1 consumable if you beat the DC by 5 or more. |
| Shrine to Thils (terrain) | Leave any trinket as an offering: one player rerolls one loot roll from this floor. |
| Boss cache (every boss, floor 5 included) | 2 floor rolls, 1 item one rarity above the floor's, and the boss's trophy on a d6 roll of 6. |
| Full clear | Thils's Vault: every player drafts one relic, on top of the floor 5 boss cache. |

- **Shared pool:** everything but Quantum Basalts goes into the party's run loot, and nothing in it can be used until extraction. That's the gamble every post-boss room asks: bank what's been found, or push deeper and risk it all. On extraction the party keeps its loot share by credit value and chooses which items make up that share.
- **Trophies are free:** boss trophies always extract and never count against the loot share. They don't add to the value the share is cut from, and they don't use any of it.
- **Basalts in loot:** every player receives the amount rolled, banked like boss Basalts: forfeit on death, never cut by the loot share.
- **Bonuses:** Pressures multiply credits and Basalts, Extra Loot multiplies its owner's Basalts, and every full 50% of bonus also adds 1 roll to each boss cache. Collector's Eye and Deep Pockets still raise the share kept.
- **Entry tier:** the ×2 and ×4 multipliers apply to credits and Basalts. For items, entry tier raises rarity instead (see the next table).
- **Item numbers:** PB in an item means its user's proficiency bonus, and item save DCs are 10 + PB, so every table here works from level 5 to 20.
- **Item uses inside:** items carried in from earlier runs recharge their per-day uses after each boss, since the party can't rest in the Basalts.

### Floor loot roll (d100)

Roll d100 for each loot roll. Deeper floors trade credits and trinkets for items and Basalts.

| Result | Floor 1 | Floor 2 | Floor 3 | Floor 4 |
| --- | --- | --- | --- | --- |
| Credits | 01–25 | 01–20 | 01–15 | 01–10 |
| Trinket | 26–55 | 21–40 | 16–25 | 11–15 |
| Consumable | 56–75 | 41–60 | 26–45 | 16–35 |
| Gear | 76–90 | 61–80 | 46–65 | 36–55 |
| Wondrous item | 91–95 | 81–90 | 66–85 | 56–80 |
| Quantum Basalts | 96–00 | 91–00 | 86–00 | 81–00 |

### Amounts and rarity by floor

Credits and Basalts are before the entry multiplier. Rarity picks the wondrous table, sets the gear bonus and the healing potion's grade; everything else scales with PB.

| Floor | Credits (party) | Basalts (each player) | Rarity, entry 5–10 | Rarity, entry 11–16 | Rarity, entry 17–20 |
| --- | --- | --- | --- | --- | --- |
| 1 | 2d6 × 10 | 1 | Common | Uncommon | Rare |
| 2 | 2d6 × 25 | 1d2 | Uncommon | Rare | Very rare |
| 3 | 2d6 × 100 | 1d4 | Uncommon, rare on a d6 roll of 6 | Rare, very rare on a 6 | Very rare |
| 4 | 4d6 × 100 | 1d4 + 2 | Rare | Very rare | Very rare, legendary on a 6 |

Pacing check: at tier 1, loot adds about 9 Basalts per player to a full clear's 65 from bosses, roughly a 15% bump, so the upgrade pacing holds.

### Trinkets (d20)

Trinkets are flavor first. Each sells for 10 credits, Corky trades more for one with a story attached, and any trinket counts as an offering at a shrine to Thils.

| d20 | Trinket |
| --- | --- |
| 1 | A stub of tourist chalk that only draws arrows. They always point back the way you came. |
| 2 | A brass placard fragment reading "...ind the Shift." |
| 3 | A Pale Lodge contract tag, faded past reading, except under moonlight, where one name shows clearly. |
| 4 | A pressed flower from a pilgrim's offering. It smells like whoever you miss most. |
| 5 | A dented Archive survey beacon blinking a dead expedition's code. Caretaker-9 can look it up. |
| 6 | One boot. Its pair turns up in a later run, always one floor deeper. |
| 7 | A hex tile that clicks softly whenever it's set down, settling. |
| 8 | A shrine candle stub that relights itself once a day for 1 minute. |
| 9 | A tally stick notched to 41, then nothing. |
| 10 | A sliver of gate-glass. Held to the eye, it shows a sunlit meadow for one heartbeat. |
| 11 | A die blank on every face but one, which always lands facing down. |
| 12 | A key with no teeth. If the party ever finds the door with no keyhole, this opens it. |
| 13 | A Corky's coaster with a stranger's story scrawled on the back, unfinished. |
| 14 | A ball of red thread, knotted every 10 feet. |
| 15 | A pilgrim's hymn page. Humming it makes the nearest column hum back. |
| 16 | A punched stride ticket to a destination the Archive has no record of. |
| 17 | A jar of honey that tastes of rain. |
| 18 | A brass maze puzzle with no solution. Solving it anyway (DC 20 Intelligence) makes it an offering worth two rerolls. |
| 19 | A pilgrim's prayer card: "Let what is lost be found by someone." |
| 20 | Something you lost years ago, outside the Basalts. Thils returns it, a little worn. |

### Consumables (d12)

Each is used up when used. Several mirror room tricks the party has learned to bottle.

| d12 | Item | Effect |
| --- | --- | --- |
| 1 | Healing potion | A Potion of Healing of the floor's grade: common Healing, uncommon Greater, rare Superior, very rare and up Supreme. |
| 2 | Pilgrim's wax | Light it as a Bonus Action. For 1 minute, you and allies within 10 ft have advantage on saves against traps and room tricks. |
| 3 | Tourist's chalk | Draw an arrow on a wall. You learn which exit leads on, and the arrow keeps pointing there for 1 hour. |
| 4 | Vial of upward dew | Drink it: for 10 minutes you can walk on walls and ceilings, and you can choose to fall upward. |
| 5 | Gate-glass splinter | Throw it at a creature within 30 ft: Charisma save or it's teleported up to 15 ft to a space you choose. |
| 6 | Paradise honey | Eat it as a Bonus Action: gain 5 × PB temp HP, and you can't be Frightened while they last. |
| 7 | Echo phial | Uncork it as a Bonus Action: your next hit before the end of your next turn repeats as an echo for half its damage, as force. |
| 8 | Snap-pillar charge | A disarmed room trick. As an action, arm it in an adjacent space; it triggers as a Snap-Pillar on the next enemy to step there. |
| 9 | Lodge contract ink | Write a creature's name on any tag as a Bonus Action. For 1 minute, your attacks against it deal +PB damage. |
| 10 | Capped static vent | Throw it up to 30 ft: creatures within 10 ft make a Constitution save or take PB d6 lightning damage and lose Reactions until their next turn. |
| 11 | Thils's lucky pip | A single die face. Spend it to reroll one d20 test after you see the result. |
| 12 | Stride spark | Crush it as a Bonus Action to teleport 30 ft, or crush it before a stride roll to add +PB to the roll. |

### Gear (d20)

Weapons and armor with one small property. Rarity sets the bonus: common has the property only, uncommon +1, rare +2, very rare +3, and legendary +3 with a second property rolled from this table. Items marked Focus are spellcasting focuses: their bonus also applies to spell attack rolls and spell save DCs (common Focus gear has no bonus, so only the property). Item save DCs are 10 + PB. Each row rolls its exact base, or the DM picks one that suits someone in the party, and the drop shows as an item card with full stats (see Gear item cards).

| d20 | Item | Base (roll) | Property |
| --- | --- | --- | --- |
| 1 | Lodge hunting blade | d3: 1 dagger, 2 shortsword, 3 scimitar | Your first hit against a creature that hasn't acted yet this combat deals +1d6 damage. |
| 2 | Columnbreaker | d3: 1 light hammer, 2 warhammer, 3 maul | Double damage to objects and structures. Hitting a column or pillar can topple it onto a creature within 10 ft: Dexterity save or PB d6 bludgeoning damage and Prone. |
| 3 | Ricochet sling | d8: 1 sling, 2 dagger, 3 dart, 4 handaxe, 5 javelin, 6 light hammer, 7 spear, 8 trident | Once per turn, when you miss, the shot bounces: attack another creature within 10 ft of the first. |
| 4 | Cable-lash | Whip | Reach 15 ft. As a Bonus Action, swing on it up to 15 ft to a column, cable or ledge you can see. |
| 5 | Hymn-tuned polearm | d4: 1 glaive, 2 halberd, 3 pike, 4 spear | On a hit, the weapon hums: the next ally to attack that target before your next turn adds 1d4 to the roll. |
| 6 | Gate-glass edge | d6: 1 dagger, 2 shortsword, 3 scimitar, 4 rapier, 5 longsword, 6 greatsword | Deals force damage instead of its normal type when you choose. When drawn, its light shows a meadow. |
| 7 | Wardstone mail | d4: 1 ring mail, 2 chain mail, 3 splint, 4 plate | When an effect would push, pull or knock you Prone, you can use your Reaction to stay put. |
| 8 | Surveyor's coat | d3: 1 padded, 2 leather, 3 studded leather | Advantage on checks to spot traps, room tricks and false walls. |
| 9 | Echo-stitched leathers | d3: 1 leather, 2 studded leather, 3 hide | When an attack misses you, you can use your Reaction to move 5 ft without provoking Opportunity Attacks. |
| 10 | Choir shield | Shield | When you take the Dodge action, allies within 5 ft of you have half cover. |
| 11 | Lodestone shield | Shield | You ignore magnetic pulls like the Magnetic Floor. Once per day, as an action, pull a metal weapon from a creature within 10 ft (Strength save or it lands at your feet). |
| 12 | Meadowlight breastplate | Breastplate | While Bloodied, you shed golden light in a 10 ft radius and have advantage on Death Saving Throws. |
| 13 | Finder's staff (Focus) | d4: 1 club, 2 quarterstaff, 3 sickle, 4 mace | Spellcasting focus. Once per turn, when you hit a creature or it fails a save against your spell, it's found: it sheds dim light in a 5 ft radius and can't benefit from being Invisible until the end of your next turn. |
| 14 | Bellringer | d4: 1 greatclub, 2 flail, 3 morningstar, 4 mace | Once per turn, when you hit, the strike rings like a shrine bell: the target can't take Reactions until the start of its next turn. |
| 15 | Bentshot bow | d4: 1 shortbow, 2 longbow, 3 light crossbow, 4 heavy crossbow | Your shots ignore half cover. Once per turn, a shot can curve around one column or corner to hit a creature whose location you know, even without line of sight. |
| 16 | Lodge hush-piece | d2: 1 blowgun, 2 hand crossbow | Attacks with it make no sound, and a miss doesn't reveal you while you're hidden or Invisible. Your first hit each turn against a creature that can't see you deals +1d6 poison damage. |
| 17 | Stranger's sidearm | d2: 1 pistol, 2 musket | Left behind by a strider from a tech-heavy world. Once per turn, when you hit, the report echoes through the halls: the target makes a Wisdom save or is Frightened of you until the end of its next turn. |
| 18 | Seamsplitter | d3: 1 battleaxe, 2 greataxe, 3 war pick | A gate-builder's tool for splitting stone. The first time you hit a creature each turn, you open a seam: its AC drops by 1 until the start of your next turn (doesn't stack). |
| 19 | Charge-pole | d3: 1 lance, 2 pike, 3 spear | If you move at least 20 ft straight toward a creature and hit it with this weapon on the same turn, it takes +1d8 damage and you can push it 10 ft. |
| 20 | Offering scale | d3: 1 chain shirt, 2 scale mail, 3 half plate | Its scales are pilgrims' offering tokens. Once per day, when you would drop to 0 HP, a scale breaks off and you drop to 1 HP instead. |

### Who gear drops for

Gear only drops in forms someone in the run can use. Each gear roll is aimed at one character, and the party still decides at extraction who takes it.

- **Aim:** each gear roll picks a character in the run at random, fallen ones included, since kept loot can still go to them.
- **Usable only:** the row and base are rolled from what that character is trained in: weapon training must cover the base's category, armor training its type. Rows with no usable base are skipped. Without the app, reroll anything they can't use.
- **Mastery weighting:** bases the character has Weapon Mastery with weigh ×2.
- **Card tag:** the card names who it was rolled for and flags anyone in the run who isn't trained for it.
- **DM override:** the DM can still pick the base, or aim the roll at a different character.
- **Training:** class defaults below prefill the profile. Multiclass, subclass and other grants are added in Character setup, and the DM confirms them at run setup.

| Class | Weapon training | Armor training |
| --- | --- | --- |
| Barbarian | Simple, martial | Light, medium, shields |
| Bard | Simple | Light |
| Cleric | Simple | Light, medium, shields |
| Druid | Simple | Light, shields |
| Fighter | Simple, martial | Light, medium, heavy, shields |
| Monk | Simple, martial with Light | None |
| Paladin | Simple, martial | Light, medium, heavy, shields |
| Ranger | Simple, martial | Light, medium, shields |
| Rogue | Simple, martial with Finesse or Light | Light |
| Sorcerer | Simple | None |
| Warlock | Simple | Light |
| Wizard | Simple | None |

Common additions: Protector clerics gain martial weapons and heavy armor, and Warden druids gain martial weapons and medium armor.

### Gear item cards

Every gear drop shows as a card with its full stats, bonus already applied, so players can weigh it against what they carry before the party picks its loot share. Cards are named Item (base) +bonus.

- **Fields:** name, rarity, value in credits, attunement, type, the base's stats with the bonus applied, the property, and weight.
- **Value:** rarity value plus the base item's cost, so magic plate is worth more than magic leather.
- **Attunement:** gear never needs it, except legendary gear.
- **Spellcasting:** Focus gear adds a line such as "+2 to spell attacks and save DCs", hidden when the bonus is 0.
- **Mastery:** the card shows the base's mastery, flagged as usable only by characters with Weapon Mastery for that weapon.
- **Comparison** *(proposed)*: if a player's profile records their AC and main weapon, the card also shows the change, such as AC 16 to 19.

**Example: weapon card**

| Field | Columnbreaker (warhammer) +1 |
| --- | --- |
| Rarity and value | Uncommon, 415 credits |
| Attunement | No |
| Type | Martial melee weapon |
| Attack and damage | +1 to attack rolls; 1d8 + 1 bludgeoning, or 1d10 + 1 two-handed |
| Properties | Versatile (1d10) |
| Mastery | Push |
| Property | Double damage to objects and structures. Hitting a column or pillar can topple it onto a creature within 10 ft: Dexterity save or PB d6 bludgeoning damage and Prone. |
| Weight | 5 lb |

**Example: armor card**

| Field | Wardstone mail (splint) +2 |
| --- | --- |
| Rarity and value | Rare, 4,200 credits |
| Attunement | No |
| Type | Heavy armor |
| AC | 19 (17 + 2) |
| Strength | 15, or speed drops by 10 ft |
| Stealth | Disadvantage |
| Property | When an effect would push, pull or knock you Prone, you can use your Reaction to stay put. |
| Weight | 60 lb |

**Relic cards**

A relic built on a weapon or armor uses the same card, with three fields changed. Relics without a base (gauntlets, rings, wraps and the like) use a short wondrous card: name, state, attunement and effect.

- **Value:** None, can't be sold.
- **Attunement:** Required.
- **State:** the card shows Dormant or Awoken, with the bonus and stats for that state, and updates when the relic wakes.

**Vault offer cards:** each relic offered in Thils's Vault shows its picture on the front, ringed in a golden glow when it's Awoken. Clicking the card flips it to the back: the relic's lore, then its relic card (the weapon card for a relic with a base, like the Sword of Apotheos; the short wondrous card otherwise). The back shows the Awoken effect only when the relic is Awoken. A Dormant relic's back instead reads "Wakes when its bearer reaches level 11 and offers 40 Quantum Basalts at a shrine to Thils."

**Example: relic card (Dormant)**

| Field | The Sword of Apotheos (longsword) +2 |
| --- | --- |
| Rarity and value | Relic, Dormant (very rare strength); none, can't be sold |
| Attunement | Required |
| Type | Martial melee weapon |
| Attack and damage | +2 to attack rolls; 1d8 + 2 slashing, or 1d10 + 2 two-handed |
| Properties | Versatile (1d10) |
| Mastery | Sap |
| Property | When an ally within 30 ft drops to 0 HP, your next hit before the end of your next turn deals +PB d8 radiant damage. |
| When Awoken | Becomes +3 (1d8 + 3, or 1d10 + 3 two-handed). Once per day, become Apotheos for 1 minute: you're Large, have resistance to all damage, and your hits deal +PB d6 radiant damage. |
| Weight | 3 lb |

### Base weapons

The 2024 Player's Handbook stats for every base the gear table can roll. Costs are in gp, and 1 gp = 1 credit.

| Weapon | Category | Damage | Properties | Mastery | Weight | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Club | Simple melee | 1d4 bludgeoning | Light | Slow | 2 lb | 1 sp |
| Dagger | Simple melee | 1d4 piercing | Finesse, Light, Thrown (20/60) | Nick | 1 lb | 2 gp |
| Greatclub | Simple melee | 1d8 bludgeoning | Two-Handed | Push | 10 lb | 2 sp |
| Handaxe | Simple melee | 1d6 slashing | Light, Thrown (20/60) | Vex | 2 lb | 5 gp |
| Javelin | Simple melee | 1d6 piercing | Thrown (30/120) | Slow | 2 lb | 5 sp |
| Light hammer | Simple melee | 1d4 bludgeoning | Light, Thrown (20/60) | Nick | 2 lb | 2 gp |
| Mace | Simple melee | 1d6 bludgeoning | None | Sap | 4 lb | 5 gp |
| Quarterstaff | Simple melee | 1d6 bludgeoning | Versatile (1d8) | Topple | 4 lb | 2 sp |
| Sickle | Simple melee | 1d4 slashing | Light | Nick | 2 lb | 1 gp |
| Spear | Simple melee | 1d6 piercing | Thrown (20/60), Versatile (1d8) | Sap | 3 lb | 1 gp |
| Dart | Simple ranged | 1d4 piercing | Finesse, Thrown (20/60) | Vex | 1/4 lb | 5 cp |
| Light crossbow | Simple ranged | 1d8 piercing | Ammunition (80/320, bolt), Loading, Two-Handed | Slow | 5 lb | 25 gp |
| Shortbow | Simple ranged | 1d6 piercing | Ammunition (80/320, arrow), Two-Handed | Vex | 2 lb | 25 gp |
| Sling | Simple ranged | 1d4 bludgeoning | Ammunition (30/120, bullet) | Slow | None | 1 sp |
| Battleaxe | Martial melee | 1d8 slashing | Versatile (1d10) | Topple | 4 lb | 10 gp |
| Flail | Martial melee | 1d8 bludgeoning | None | Sap | 2 lb | 10 gp |
| Glaive | Martial melee | 1d10 slashing | Heavy, Reach, Two-Handed | Graze | 6 lb | 20 gp |
| Greataxe | Martial melee | 1d12 slashing | Heavy, Two-Handed | Cleave | 7 lb | 30 gp |
| Greatsword | Martial melee | 2d6 slashing | Heavy, Two-Handed | Graze | 6 lb | 50 gp |
| Halberd | Martial melee | 1d10 slashing | Heavy, Reach, Two-Handed | Cleave | 6 lb | 20 gp |
| Lance | Martial melee | 1d10 piercing | Heavy, Reach, Two-Handed (unless mounted) | Topple | 6 lb | 10 gp |
| Longsword | Martial melee | 1d8 slashing | Versatile (1d10) | Sap | 3 lb | 15 gp |
| Maul | Martial melee | 2d6 bludgeoning | Heavy, Two-Handed | Topple | 10 lb | 10 gp |
| Morningstar | Martial melee | 1d8 piercing | None | Sap | 4 lb | 15 gp |
| Pike | Martial melee | 1d10 piercing | Heavy, Reach, Two-Handed | Push | 18 lb | 5 gp |
| Rapier | Martial melee | 1d8 piercing | Finesse | Vex | 2 lb | 25 gp |
| Scimitar | Martial melee | 1d6 slashing | Finesse, Light | Nick | 3 lb | 25 gp |
| Shortsword | Martial melee | 1d6 piercing | Finesse, Light | Vex | 2 lb | 10 gp |
| Trident | Martial melee | 1d8 piercing | Thrown (20/60), Versatile (1d10) | Topple | 4 lb | 5 gp |
| War pick | Martial melee | 1d8 piercing | Versatile (1d10) | Sap | 2 lb | 5 gp |
| Warhammer | Martial melee | 1d8 bludgeoning | Versatile (1d10) | Push | 5 lb | 15 gp |
| Whip | Martial melee | 1d4 slashing | Finesse, Reach | Slow | 3 lb | 2 gp |
| Blowgun | Martial ranged | 1 piercing | Ammunition (25/100, needle), Loading | Vex | 1 lb | 10 gp |
| Hand crossbow | Martial ranged | 1d6 piercing | Ammunition (30/120, bolt), Light, Loading | Vex | 3 lb | 75 gp |
| Heavy crossbow | Martial ranged | 1d10 piercing | Ammunition (100/400, bolt), Heavy, Loading, Two-Handed | Push | 18 lb | 50 gp |
| Longbow | Martial ranged | 1d8 piercing | Ammunition (150/600, arrow), Heavy, Two-Handed | Slow | 2 lb | 50 gp |
| Musket | Martial ranged | 1d12 piercing | Ammunition (40/120, bullet), Loading, Two-Handed | Slow | 10 lb | 500 gp |
| Pistol | Martial ranged | 1d10 piercing | Ammunition (30/90, bullet), Loading | Vex | 3 lb | 250 gp |

A magic bonus adds to both attack and damage rolls. On a weapon with the Ammunition property, the bonus applies to the weapon, not its ammunition. Ranged gear with the Ammunition property drops with 20 pieces of its ammunition, and after each room the party recovers half the ammunition spent (round down). Players track ammunition on their own sheets; the app doesn't.

### Base armor

The 2024 Player's Handbook stats for every base the gear table can roll. A magic bonus adds to AC.

| Armor | Type | AC | Strength | Stealth | Weight | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Padded | Light | 11 + Dex | None | Disadvantage | 8 lb | 5 gp |
| Leather | Light | 11 + Dex | None | Normal | 10 lb | 10 gp |
| Studded leather | Light | 12 + Dex | None | Normal | 13 lb | 45 gp |
| Hide | Medium | 12 + Dex (max 2) | None | Normal | 12 lb | 10 gp |
| Chain shirt | Medium | 13 + Dex (max 2) | None | Normal | 20 lb | 50 gp |
| Scale mail | Medium | 14 + Dex (max 2) | None | Disadvantage | 45 lb | 50 gp |
| Breastplate | Medium | 14 + Dex (max 2) | None | Normal | 20 lb | 400 gp |
| Half plate | Medium | 15 + Dex (max 2) | None | Disadvantage | 40 lb | 750 gp |
| Ring mail | Heavy | 14 | None | Disadvantage | 40 lb | 30 gp |
| Chain mail | Heavy | 16 | 13 | Disadvantage | 55 lb | 75 gp |
| Splint | Heavy | 17 | 15 | Disadvantage | 60 lb | 200 gp |
| Plate | Heavy | 18 | 15 | Disadvantage | 65 lb | 1,500 gp |
| Shield | Shield | +2 | None | Normal | 6 lb | 10 gp |

- **Strength:** wearing heavy armor below its Strength score cuts speed by 10 ft.
- **Training:** a character without training in the armor's type has disadvantage on Strength and Dexterity checks and attacks and can't cast spells, so cards flag anyone in the run who isn't trained for the armor.
- **Swapping:** donning takes 1 minute for light, 5 for medium and 10 for heavy armor; a shield takes the Utilize action.

### Weapon mastery key

The 2024 masteries the bases carry, for players weighing a weapon they'd have mastery with.

| Mastery | On the card it means |
| --- | --- |
| Cleave | Once per turn, after a melee hit, attack a second creature within 5 ft of the first; that hit adds no ability modifier to damage. |
| Graze | On a miss, the target still takes damage equal to your attack's ability modifier. |
| Nick | The Light weapon's extra attack becomes part of the Attack action instead of a Bonus Action, once per turn. |
| Push | On a hit, push a Large or smaller creature up to 10 ft straight away from you. |
| Sap | On a hit, the creature has disadvantage on its next attack roll before your next turn. |
| Slow | On a hit that deals damage, the creature's speed drops by 10 ft until your next turn. |
| Topple | On a hit, the creature makes a Constitution save (DC 8 + your ability modifier + PB) or falls Prone. |
| Vex | On a hit that deals damage, you have advantage on your next attack against it before the end of your next turn. |

### Wondrous items

Roll on the table for the item's rarity. For variety, the DM can swap in any 2024 DMG item of the same rarity and reskin it as something a strider lost.

**Common (d8)**

| d8 | Item | Effect |
| --- | --- | --- |
| 1 | Wayward compass | Points to the last thing you lost. |
| 2 | Pilgrim's bell | Chimes softly when you come within 10 ft of an armed trap or room trick, without showing where. |
| 3 | "Ask Me About the Shift" pin | Locals of the Basalts treat the wearer as a fellow pilgrim. |
| 4 | Self-humming hymnal | Quietly plays any hymn you've heard once, up to 1 hour a day. |
| 5 | Meadow locket | Opening it smells of rain and honey. Once per day, open it to end the Frightened condition on yourself. |
| 6 | Echo spool | Records 6 seconds of sound and replays it on command. |
| 7 | Hourglass that falls up | Its sand runs upward and keeps exact time on any plane. Caretaker-9 finds it deeply annoying. |
| 8 | Lost-and-found pouch | Anything that once sat in the pouch and is then lost reappears in it at the next dawn, once per item. |

**Uncommon (d8)**

| d8 | Item | Effect |
| --- | --- | --- |
| 1 | Gamewright's dice | Twice per day, when a creature within 30 ft makes a d20 test, roll 1d6 and add it to or subtract it from the roll. |
| 2 | Survey beacon | Plant it as an action. Within 1 mile, you always know its direction. Once per day, it sends a 25-word message to your Stride Anchor with no delay. |
| 3 | Gate-glass monocle | Once per day, as a Bonus Action, see invisible creatures and objects within 30 ft through it for 1 minute. |
| 4 | Rune-pair tiles | Once per day, set both tiles down up to 60 ft apart. For 1 hour, a creature on one can spend 5 ft of movement to teleport to the other, once per round. |
| 5 | Cloak of the unregarded | You can Hide while only lightly obscured, as long as no creature is looking directly at you. |
| 6 | Paradise seed | Plant it and it grows overnight into a shrub with 1d4 + PB golden berries. Each restores 1 HP and feeds a creature for a day. The shrub leaves a new seed after 7 days. |
| 7 | Collector's loupe | Touch a magic item through it to identify it, learn its value in credits, and learn the name of the last person who lost it. |
| 8 | Ball of red thread | Tie it off at a doorway. While you hold the ball, you always know the way back, and once per day you can teleport to that doorway as an action if it's within 120 ft. |

**Rare (d8)**

| d8 | Item | Effect |
| --- | --- | --- |
| 1 | Wardstone heart | Once per day, as an action, it unfolds into a Column Sentinel (Gargoyle stat block) that obeys you for 1 hour. |
| 2 | Contract seal | Once per day, as a Bonus Action, seal a contract on a creature you can see. For 1 minute, you score critical hits against it on a 19 or 20, and you know its location while it's within 1 mile. |
| 3 | Anchoring spike | Once per day, drive it into the ground as an action. For 1 minute, creatures within 30 ft can't be teleported, pushed or pulled against their will. |
| 4 | Folded room | A hex tile that unfolds into a 20 ft hexagonal room with one door, for up to 8 hours a day (as Leomund's Tiny Hut, but solid). It won't unfold in the Basalts: Thils allows no rooms he didn't build. |
| 5 | Echo locket | Once per day, when you drop to 0 HP, an echo takes your place: you drop to 1 HP instead and are Invisible until the start of your next turn. |
| 6 | Pressed bookmark | When you cast a healing spell, one target also ends the Charmed, Frightened or Poisoned condition. |
| 7 | Dead surveyor's log | Once per day, ask it a yes-or-no question about the place you're in. The answer writes itself in a dead surveyor's hand. |
| 8 | Doorwright's calipers | Once per day, measure a doorway you're touching and one you touched in the last 24 hours within 500 ft. For 1 minute, they're linked as a two-way portal. |

**Very rare (d6)**

| d6 | Item | Effect |
| --- | --- | --- |
| 1 | The thousandth key | Once per day, turn it in any door. For 1 minute, the door opens onto any door you've passed through on this plane. |
| 2 | Pilgrim-saint's censer | Once per day, swing it as an action to fill a 30 ft radius with golden smoke for 1 minute. Allies starting a turn in it regain PB HP, and enemies starting a turn in it take PB necrotic damage. |
| 3 | Collector's satchel | Works as a Bag of Holding. Once per day, reach in to find one consumable you used up since the last dawn. |
| 4 | Duelist's echo mask | Once per day, as a Bonus Action, call a past strider's echo for 1 minute. It shares your AC and attack bonus, has 5 × PB HP, and makes one weapon attack whenever you take the Attack action. |
| 5 | Gate-glass eye | You have Truesight to 30 ft, and you always know the way out of any maze or labyrinth you're in, except Thils's own. |
| 6 | Hourglass of the Shift | Once per day, as a Reaction at the start of another creature's turn, swap two creatures you can see within 60 ft (Charisma save for an unwilling creature). |

**Legendary (d4)**

| d4 | Item | Effect |
| --- | --- | --- |
| 1 | Thils's cast-off die | A d20 the god lost in a game. Once per day, replace any d20 roll you can see with a 20 or a 1. |
| 2 | Meadow in a jar | A living patch of the paradise universe, sealed. Once per day, open it for 1 minute: allies within 30 ft regain 10 HP at the start of each turn, and the first time each would drop to 0 HP, they drop to 1 instead. |
| 3 | Ring of many exits | Cast Dimension Door at will, as long as you leave from and arrive at a doorway, archway or other opening. |
| 4 | First Expedition's stride compass | When you stride, you can choose your stride roll's result instead of rolling. Once per day, it points to the nearest stride gate or tear on your plane. |

### Boss trophies

Every boss has one trophy, found in its cache on a d6 roll of 6. Trophies are free to extract: they never count against the loot share. Trophies keep the rarity below at every entry tier and scale with PB instead, so they stay collectible without outpacing tier 3 loot.

| Floor | Boss | Trophy | Rarity | Effect |
| --- | --- | --- | --- | --- |
| 1 | The Tessellated Warden | Warden's cracked lens | Uncommon | Once per day, as an action, hold it up: a creature within 30 ft that can see it makes a Wisdom save or is Charmed for 1 minute, walking toward a golden meadow only it can see. It repeats the save at the end of each of its turns. |
| 1 | Choir of the Hollow Column | Hollow pipe | Uncommon | 3 charges, regained at dawn. As an action, spend 1 to blast a 15 ft cone: Constitution save or PB d6 thunder damage and pushed 10 ft, half damage and no push on a success. |
| 1 | Gilded Excavation Herd | Gilded tether | Uncommon | Once per day, as a Bonus Action, tether a creature within 30 ft to a column or object (Dexterity save). For 1 minute, it can't move more than 15 ft from that point. |
| 2 | Kaelen and Vyr | Twin-swap bands | Rare | A pair of bracers for two wearers. Once per round, as a Bonus Action, either wearer can swap places with the other within 60 ft. |
| 2 | Senior Tracker Halvard Quill | Quill's longshot scope | Rare | Fits any ranged weapon. Normal range doubles, and your hits deal +PB damage to the Bloodied creature with the lowest HP you can see. |
| 2 | The Lattice Spinner | Spinner's spool | Rare | As a Bonus Action, string a glowing cable between two points within 60 ft (up to 2 at once, 1 minute each). Allies touching one can teleport 15 ft along it as part of their move, and enemies crossing it take PB d4 lightning damage. |
| 3 | The Stride Core | Core shard | Rare | Once per day, as an action, open a 10 ft pool of raw stride energy within 60 ft for 1 minute. It's difficult terrain, and creatures ending a turn in it make a Strength save or are Restrained. |
| 3 | General Vane of the Tenth Stride | Tenth Stride pauldron | Rare | Switch stance as a Bonus Action. Phalanx: ranged attacks that miss you rebound at the attacker. Stampede: +10 ft speed, and you can move through hostile creatures' spaces (Strength save or Prone). |
| 3 | The Glass Hydra | Hydra prism | Rare | When a ray, line or beam spell targets or includes you, use your Reaction to roll a d20. On 11 or higher, you're unaffected and it strikes another creature you choose within 30 ft. |
| 4 | The Blind Architect | Seamless veil | Very rare | Once per day, for 1 minute, creatures looking at you have disadvantage on attacks against you. A creature can avert its eyes to attack normally, but is Blinded to you until its next turn. |
| 4 | The Chorus of Unseen Angles | Three black angles | Very rare | Three polyhedrons orbit you. Once per day, for 1 minute, you take half damage from any creature that moved closer to you this turn. |
| 4 | The Inverted Reliquary | Reliquary lock | Very rare | 2 charges, regained at dawn. Spend 1 to cast Dispel Magic at 6th level. A creature that loses an effect this way takes PB d8 necrotic damage. |
| 5 | Ophaniel of the Inverted Bloom | Inverted bloom | Legendary | While you hold it, allies within 10 ft regain PB HP at the start of their turns. Once per day, as an action, release Paradise Spores in a 30 ft cone: Wisdom save or Charmed for 1 minute, spending each turn walking toward you. |
| 5 | The Sun-Eater's Husk | Sun-eater's antler | Legendary | 3 charges, regained at dawn. As a Bonus Action, spend 1 to devour a light source or one magical effect within 60 ft (as Dispel Magic at 9th level) and regain 5 × PB HP. |
| 5 | The Gatewright | Gatewright's three keys | Legendary | Once per day, for 1 minute, open three portals within 60 ft. Your attacks and spells can come from any portal, and creatures can step from one portal to another. |

### Thils's Vault: relics

A full clear opens Thils's Vault, his private collection of what legendary striders lost in the labyrinth. Each player drafts one relic. Boons are the techniques Thils kept; relics are the things those striders carried, so they work anywhere.

- **Draft:** each player sees 3 relics weighted to their class and boon tags (4 at entry 17 to 20) and takes one, like a boon offer. A relic anyone in the party owns never appears.
- **Dormant and Awoken:** entry 5 to 10 clears give a Dormant relic (very rare strength); entry 11 and up gives it Awoken (legendary). A Dormant relic wakes when its bearer reaches level 11 and offers 40 Quantum Basalts at a shrine to Thils.
- **One per character** *(proposed)*: a character can own only one relic. A player who already owns one still sees an offer, but must either trade theirs in for one of the offered relics (the old relic leaves them on extraction and returns to the Vault) or pass for a flat 40 Quantum Basalts, which extract like passed Basalts.
- **Attunement:** required, unlike totems.
- **No market:** relics can't be sold. Thils reclaims any relic traded for credits, and it returns to the Vault.

| Relic | Lost by | Build | Dormant | Awoken (adds) |
| --- | --- | --- | --- | --- |
| Travert's tuning gauntlet | Travert, whose blows rang twice | Melee striker | Once per turn, when you hit with a weapon or unarmed strike, an echo hits another creature within 10 ft of the target for half the damage, as force. | The echo hits every enemy you choose within 10 ft of the target, and a creature dropped by an echo echoes again from its own space. |
| Elemain's ricochet ring | Elemain, who never missed twice | Ranged | Once per turn, a ranged hit bounces to a second creature within 15 ft for half damage. | Bounces up to PB times, each to a new creature. Each bounce rolls a d20 and is a critical hit on a 20. |
| The Reaper's toll | The strider called the Reaper | Assassin or skirmisher | Once per turn, when you drop a creature, teleport up to 30 ft to a space within 5 ft of another enemy. Your next attack against it has advantage. | That attack is a critical hit if it hits, and the chain repeats up to PB times per turn. |
| Lenn's plumb line | Lenn, who measured how far down things go | Control caster | You know the HP of any creature that fails a save against your spell, and it has disadvantage on its next save against your spells before the end of your next turn. | Creatures Charmed, Frightened, Restrained or Incapacitated by your spells take PB d8 psychic damage at the start of each of their turns. |
| Corrow's fishhook | Corrow, who fished the lost out of the maze | Area caster or grappler | When a creature fails a save against your spell, or you grapple it, pull it up to 15 ft toward you or toward a point in the spell's area. | Once per turn, every creature that fails a save against your area spell is pulled to its center and can't take Reactions until its next turn. |
| Thalisane's shuttle | Thalisane, master of the Pale Lodge's Weavers (she may want it back) | Healer or companion | As a Bonus Action, link yourself to one ally or companion for 1 hour. Either of you can split damage taken between you, and when either regains HP, the other regains half as much. | Link up to PB creatures. Once per day, when a linked creature would drop to 0 HP, it drops to 1 instead and every linked creature regains 5 × PB HP. |
| Zolic's ninth eye | Zolic, who hunted things larger than worlds | Giant and boss slayer | Your hits against Large or larger creatures deal +PB damage. Each time a creature you can see uses a Legendary Action or Resistance, gain an Eye (up to 9, lost after combat) that adds +1d4 to your hits against it. | At 9 Eyes, your next hit against that creature is a critical hit that ignores resistance and immunity, and your Eyes reset. |
| Breaker's wraps | Breaker, who fought best when broken | Barbarian or berserker | While Bloodied, your weapon and unarmed hits deal +PB damage, you have +10 ft speed, and you can't be Frightened. | While Bloodied, you make one extra attack when you take the Attack action, and your critical hits restore 2 × PB HP. |
| The Gleam Dealer's deck | The Gleam Dealer, who bet against gods | Bard, rogue or gambler | At dawn, draw PB cards. After any creature you can see rolls a d20, spend a card to add or subtract 1d6. | Once per day, call double or nothing on a d20 test you or an ally makes. On a success, an attack becomes a critical hit and any damage or healing is maximized; on a failure, you lose every card you hold. |
| Pog's unfinished map | Pog, who mapped a labyrinth that wouldn't hold still | Ranger or explorer | You and allies within 30 ft ignore difficult terrain and can't become lost. You always know the way back to where you entered a place, and you have advantage on Initiative. | Once per day, cast Find the Path without components. It can even find the way out of the Labyrinth of Thilsavrass. |
| The Sword of Apotheos | Apo, legendary hero of the Aranphere (canon) | Paladin or front-line hero | A +2 longsword. When an ally within 30 ft drops to 0 HP, your next hit before the end of your next turn deals +PB d8 radiant damage. | A +3 longsword. Once per day, become Apotheos for 1 minute: you're Large, have resistance to all damage, and your hits deal +PB d6 radiant damage. |
| The Spellslinger's holster | The Spellslinger, an Archive strider who never stopped casting | Blaster caster | Once per turn, when your leveled spell hits or a creature fails its save against it, cast a cantrip you know as a Bonus Action. | That cantrip can target up to three creatures. Once per day, a single-target leveled spell you cast also hits a second target without a slot. |
| The Express's pocket watch | The Express, who ran a hundred rooms without stopping | Monk or multi-hit | Each hit after your first in a turn deals +2 damage per earlier hit that turn. | Land 4 or more hits in a turn and the last pushes the target 15 ft and knocks it Prone, and your speed doubles until your next turn. |
| The Glint's scabbard | The Glint, a duelist who struck once | Duelist | As a Bonus Action, sheathe and anchor. Until you draw, you can't attack but have resistance to bludgeoning, piercing and slashing damage, and each of your turns stores a weapon damage die (up to PB). Your first hit after drawing adds them. | Your draw strike teleports you to any creature within 60 ft and hits automatically, then you can return to where you started. |
| The Collector's cage | The Collector, who kept one of everything | Summoner, druid or beast master | Your summons, familiar, companion and Wild Shape forms gain 2 × PB temp HP when they appear and deal +PB damage once per turn. | Once per day, when you cast a spell that summons one creature, a second copy appears with half its HP, and neither needs your Concentration. |

**Relic lore** (ships in the app and names who lost each relic; player-safe):

- **Travert's tuning gauntlet:** Travert struck every blow twice, once with the fist and once with the note that rang after it. Somewhere deep in the labyrinth the second ring faded, and Thils kept the gauntlet.
- **Elemain's ricochet ring:** Elemain claimed she never missed twice because her shots never stopped looking for a target. The ring reached the Vault still warm.
- **The Reaper's toll:** No one remembers the Reaper's real name, only the bell that rang each time another foe fell. It rang one last time in the Basalts, and then it belonged to Thils.
- **Lenn's plumb line:** Lenn dropped this line into every pit, shaft and stairwell of the labyrinth to learn how far down things go. One day the cord came back up without her.
- **Corrow's fishhook:** Corrow spent years fishing lost striders out of the maze's dead ends. Thils collects lost things, and eventually he reeled in the fisher.
- **Thalisane's shuttle:** Thalisane, master of the Pale Lodge's Weavers, spun lifelines between hunters so no one fell alone. She left the labyrinth alive, but her shuttle stayed behind.
- **Zolic's ninth eye:** Zolic ground each lens from the eye of something larger than a world, one per kill. The ninth was meant for one more hunt.
- **Breaker's wraps:** Breaker fought best with broken knuckles and mended these wraps with gold after every fight. The gold held them together long after Breaker came apart.
- **The Gleam Dealer's deck:** The Gleam Dealer once bet against a god and won. This deck is what was left on the table the night the luck ran out.
- **Pog's unfinished map:** Pog swore the labyrinth could be mapped if you drew fast enough. Half the map is finished; the other half is still waiting for Pog.
- **The Sword of Apotheos:** The blade of Apo, legendary hero of the Aranphere, lost in the Basalts. Hunters still take contracts to retrieve it, and few come back.
- **The Spellslinger's holster:** An Archive strider who drew spells faster than most draw breath, the Spellslinger never stopped casting, not even at the end. The holster still smells of spent magic.
- **The Express's pocket watch:** The Express ran a hundred rooms without stopping and timed every one. The watch never wound down; its owner did.
- **The Glint's scabbard:** The Glint struck once per duel, and once was always enough. The blade hasn't left this scabbard since its owner's last draw.
- **The Collector's cage:** The Collector kept one of everything, holding each creature just long enough to know it before letting it go. The door has stood open ever since Thils collected the Collector.

Canon tie: the Pale Lodge rates retrieving the Sword of Apotheos at lethality 6.2 to 9.8, and clients want it for a war, so its bearer turns up on contract boards.

## Quantum Basalts and permanent upgrades

Quantum Basalts are a rare resource awarded to each player on extraction. They are valuable in the wider universe, so every one spent on a permanent upgrade is one not sold or used elsewhere.

- **Payout:** every player receives the same amount, unless they've bought the Extra Loot upgrade. Basalts earned by passing a draft come on top of that and are guaranteed, even on death.
- **Tracking:** upgrades are bought and tracked per player, but their effects are shared with the whole party. Several owners in one party add uses (see Room types).
- **Cost curve** *(proposed)***:** escalating ranks priced against run payouts (see the upgrade table), so early unlocks feel quick and late ones feel earned.

### Upgrade path (starting list)

| Upgrade | Ranks | Cost per rank | Effect | Origin |
| --- | --- | --- | --- | --- |
| Starting Boon | 1 | 15 | At the start of floor 1, room 1, roll a random boon at Level 1. Banish, Reroll and Attunement apply to it (Attunement rolls it from the chosen tag; a reroll rolls from every eligible boon). Speeds up early floors on repeat runs. | Brian |
| Forge | 1 | 30 | Unlocks a Forge in post-boss rooms. | Brian |
| Healing Font | 1 | 30 | Unlocks a Healing Font in post-boss rooms. | Brian |
| Extra Boon Slot | 2 | 40, then 120 | A 4th slot at rank 1 and a 5th at rank 2. | Brian |
| Reroll | 3 | 10, 20, 35 | Reroll your boon offer 1, 2, then 3 times per floor. | Brian |
| Extra Loot | 3 | 15, 30, 50 | +10% to your own Quantum Basalts per rank. | Brian |
| Extra Pressures | 2 | 20, 40 | Rank 1 unlocks Restless Stone and Heavy Crown; rank 2 unlocks the harsher version of every Pressure. Each owner in the party adds 5% to rewards. | Brian |
| Reprieve | 4 | 20, 35, 55, 80 | A 20%, 35%, 50%, then 65% chance of a Reprieve room mid-floor. Every owner rolls separately. | Brian |
| Attunement | 1 | 15 | Your Starting Boon and your first offer of each run include a tag you choose. | Proposed |
| Banish | 3 | 10, 20, 30 | Keep a standing list of 1, 2, then 3 boons that never appear in your offers. Banish a boon straight from a draft offer; between runs, swap the list among boons you've banished before. | Proposed |
| Hidden Sight | 1 | 20 | One hint per floor about a room's secret condition. | Proposed |
| Deep Pockets | 3 | 25, 50, 80 | +5% loot kept on extraction per rank, up to 100%. Party-wide: the highest rank in the party applies. | Proposed |
| Quick Return | 3 | 10, 20, 30 | Shorten your death lockout by 1 day per rank, to a minimum of 1 day. | Proposed |

### Full clear rewards *(proposed)*

These only appear in the Basalt Markets once a character has survived a full clear: beaten the floor 5 legendary boss and extracted alive. A character with a full clear wears a golden glow around their portrait and battle map token. The glow grows stronger with each full clear up to 5. From the 6th to the 10th full clear, each one adds a diamond to the top of the portrait (up to 5 diamonds). Battle map tokens show the glow but not the diamonds.

**Full collection *(proposed)*:** Basalt Echoes are tracked per player, not per character: a player's collection is everything any of their characters has held. A player who has held every entry (every boon, Evolution, Combination, and every hidden boon they can receive: Thils's gifts plus the class hidden boons of every class any of their characters has) wears a green glow on all of their characters, on top of any golden glow, with an open book at the bottom center of the portrait ring. Battle map tokens show the green glow but not the book. The Echoes log keeps hidden boons out of sight until the first one is received, and its hidden and overall totals count only hidden boons already found, so the full count is never spoiled.

| Upgrade | Ranks | Cost per rank | Effect | Origin |
| --- | --- | --- | --- | --- |
| Lost and Found | 3 | 30, 75, 150 | Personal. When you would be expelled, you vanish into the maze instead. Rank 1: once per run, you reappear at the start of the next room at half HP, with your boons intact. You miss the rest of that fight and its draft, Devotion and boss Basalts. If it happens in a boss room, you reappear in the post-boss room. Rank 2: you return at the end of the current round instead, somewhere in the room of the DM's choosing. Still once per run. Rank 3: twice per run; the second use always uses Rank 1 timing. | Brian |
| Reclamation Shrine | 1 | 50 | Party fixture. Once anyone in the party owns it, a shrine appears in post-boss rooms beside the Forge and Healing Font. The party can reclaim any ally expelled on that floor by paying 5 × floor number × entry multiplier Quantum Basalts (5 on floor 1, 20 on floor 4 at tier 1). | Brian |

- **Why Lost and Found works:** the Rank 1 delay keeps death painful. You survive, but the party finishes that fight a person down.
- **Lost and Found and a wipe:** if every other player falls while someone is vanished (Rank 1 timing), nobody is left to finish the fight, so the vanished player is expelled too and the run wipes. A Rank 2 return counts as still in the fight.
- **Reclamation cost:** paid from this run's unbanked boss Basalts (not passed Basalts, which are already safe), pledged by any living players on their own devices. The DM confirms the reclaim once pledges cover the cost.
- **Reclaimed ally:** comes back with their boons, no lockout, and their forfeited run Basalts restored. They don't get the Devotion or Basalts of the boss they missed.
- **Limit:** only allies lost on the current floor. Lost things don't stay findable for long.
- **Owners:** the Shrine appears if anyone in the party owns it, fallen owners included.
- **Pricing anchor:** Lost and Found Rank 1 is about two runs to floor 3, or half a tier 1 full clear; Rank 3 is about two full clears. These sit outside the roughly 1,000 Basalt base tree.

### Pacing *(proposed)*

- **Typical run:** a tier 1 party extracting after floor 2 or 3 earns 13 to 25 Quantum Basalts each. A full clear earns 65, plus any passes.
- **First big buy:** the 4th boon slot (40) takes 2 to 3 typical tier 1 runs.
- **5th slot:** 120 takes about two tier 1 full clears, or one tier 2 full clear at ×2.
- **Passing:** worth 1 Basalt per pass at tier 1, against 5 to 25 per boss, so it's a safety net rather than a strategy.
- **Everything:** buying every rank of every upgrade costs about 1,000 Basalts, so players choose what to chase and still have reasons to sell Basalts elsewhere in the multiverse.

## Room types

Combat rooms drive the boon draft, and post-boss rooms are where Quantum Basalt upgrades show up mid-run.

| Room | What happens | When it appears |
| --- | --- | --- |
| Combat | A fight, then the shared boon draft and any hidden boon. | Most rooms on every floor |
| Elite *(proposed)* | A harder fight: next floor's families or one creature +2 CR, plus one extra room trick. It pays an extra Devotion per player and an extra loot roll, and its offer always includes the wildcard. | 1 in 4 non-boss rooms, at most 2 per floor, never the first room of floor 1 |
| Boss | Closes the floor with shift actions, then extract or descend. | End of every floor |
| Forge | Level up a held boon, or evolve or combine eligible Level 3 boons. One use per owner in the party, then it cools. | Post-boss, once unlocked |
| Healing Font | Restores the party between floors. Each owner beyond the first adds temp HP for everyone (proposed: +5 each). | Post-boss, once unlocked |
| Reprieve | A safe room. Each player chooses Rest (a Short Rest's benefits, including Hit Point Dice and short-rest features, without the hour) or Reflect (level up one boon; a player with no boon that can level up takes catch-up Quantum Basalts instead, see Build clarification 6). | Mid-floor, by chance, once bought. It replaces a combat room, and the party can decline it and fight that room instead. |
| Post-boss room | Holds purchased upgrades like the Forge and Healing Font, then the choice to descend or extract. | After each boss on floors 1 to 4 |

- **Shared upgrades:** every upgrade is shared by the whole party, and the Forge and Healing Font can both be used after the same boss. Each extra owner in the party adds more: the Forge gets one more use before it cools, the Healing Font grants more temp HP, and each owner of Extra Pressures adds 5% to rewards.

## Bosses

Every run pulls one random boss per floor from three options, so repeat runs stay fresh. Bosses are built from Boss stat scaling (a target CR by floor), not the floor's XP budget, and take a Shift Action on initiative count 20.

- **Rewards:** a boss room awards the standard draft, 1 Devotion per player and the floor's Quantum Basalt payout. Bosses never drop boss-specific boons.
- **Hazard classes:** the Archive rates each floor on its own scale: floor 1 Yellow, floors 2 and 3 Red, floor 4 Black, and the legendary floor Quarantine.

### Floor 1 (Yellow, boss CR party level −1)

| Boss | Lore | Role and mechanics | Shift Action |
| --- | --- | --- | --- |
| The Tessellated Warden | An animated assembly of hexagonal basalt columns bound by gold-veined transit runes, built from the original stridegate's outer frame. A cracked lens in its chest shows a still image of a sunlit golden meadow. | Heavy tank and zone controller. Columnar Slam pushes 10 ft and raises a 5 ft pillar; Magnetic Pull draws creatures in a 30 ft line toward it. | Piston Floor: three 10 ft hex sections rise 15 ft into pillars or drop 10 ft into pits. Creatures on them make a Dex save or fall prone. |
| Choir of the Hollow Column | A cluster of fluted basalt pipes that absorbed the hymns of local pilgrims. | Stationary artillery with 4 destructible pipe clusters. Resonant Blasts deal thunder damage in a 30 ft cone, Deafen and push 10 ft. Destroying a cluster shrinks its aura. | Acoustic Shift: the outer walls slide into new chambers. Creatures within 10 ft of a wall make a Con save or take PB d6 thunder damage and are pushed 15 ft toward the center. |
| Gilded Excavation Herd | An Archive survey golem overgrown with golden crystal, tethered to two minor basalt hounds. | Summoner and pack controller. Tether Beam links a player to a pillar, limiting movement to 15 ft of it until the pillar is smashed. | Conveyor Shift: two 15 ft strips of floor slide 20 ft in opposite directions, carrying creatures and pillars and breaking or stretching tethers. |

### Floor 2 (Red, boss CR party level +1)

| Boss | Lore | Role and mechanics | Shift Action |
| --- | --- | --- | --- |
| Kaelen and Vyr, the Fractured Striders | Two fused echoes of an early Archive expedition absorbed by the local god: a heavy vanguard and an arcane sniper sharing one flickering silhouette. They speak over each other, repeating their final expedition log from before the gate inverted. | Dual-form skirmisher that swaps forms each round or after heavy damage. Kaelen rushes the front with Cleave and Topple; Vyr teleports to high ground and fires ricocheting force bolts. | Echo Swap: the walls rotate 90 degrees, carrying creatures within 5 ft of them, and the active form leaves a crystal afterimage that explodes for force damage at the end of the round. |
| Senior Tracker Halvard Quill | The absorbed echo of a Pale Lodge Tracker who died here chasing a high-lethality contract. | Trap-setter and single-target executioner. Snare Shards arm into room tricks the next round, and a Lethality Contract marks the lowest-HP player for +PB damage. | Trophy Gallery: four statues of past victims slide across the arena on floor tracks. Creatures in their path take PB d8 bludgeoning damage (Dex save halves), and the statues block line of sight. |
| The Lattice Spinner | A many-limbed arachnid built from stridegate transit cables and shattered transit lenses. | High-mobility controller. Strings Transit Cables between columns; a creature crossing one takes PB d6 lightning damage and is teleported 15 ft toward the Spinner. | Loom Rotation: every column shifts 15 ft clockwise, dragging its cables along. Creatures in the sweep make Dex saves. |

### Floor 3 (Red, boss CR party level +2)

| Boss | Lore | Role and mechanics | Shift Action |
| --- | --- | --- | --- |
| The Stride Core | A volatile sphere of compressed stride energy suspended over a grated floor, venting raw gate energy. Quantum Basalts crystallize on its shell as it surges and settles. | Artillery and hazard generator. Surge Aura deals force damage to creatures starting their turn within 10 ft; Rift Barrages leave pools of raw stride energy that are difficult terrain and Restrain creatures ending their turn in them. | Tilt the Gate: the room tilts 20 degrees in a random direction. Every creature makes a Str or Dex save or slides 15 ft downhill, and the pools slide with it. |
| General Vane of the Tenth Stride | A multiplanar conqueror whose entire platoon was compressed into one towering suit of basalt armor. | Stance-switching juggernaut. Phalanx Stance reduces damage from the front and reflects ranged attacks; Stampede Stance tramples through creatures' spaces, knocking them prone. | Marching Columns: a phalanx of stone walls rises at one end and marches 15 ft each round, crushing anyone caught against the room's edge. |
| The Glass Hydra | A crystalline beast grown from gate-glass fused where the stridegate's core first ruptured. | Multi-headed brawler whose heads deal fire, lightning or cold damage. Severing a head (8 × PB damage in one turn) leaves an Elemental Residue puddle before two refracted light-heads grow back. | Refraction Shift: floor panels flip to polished mirrors. Any beam, line or ranged spell this round reflects to hit a second random creature within 15 ft. |

### Floor 4 (Black, boss CR party level +4)

| Boss | Lore | Role and mechanics | Shift Action |
| --- | --- | --- | --- |
| The Blind Architect | A towering, faceless figure of negative space and floating basalt shards, tending the seams of the fractured gate. It's the dungeon's closest brush with Sonder: looking away from it during the fight is how perceptive players earn a glimpse. | Control and sight manipulation. Unseen Seams give disadvantage to attacks made while looking directly at it; creatures that avert their eyes or use Blindsight attack normally. | Fold Space: the room folds in half or swaps its north and south halves, changing who is adjacent and breaking line of sight. |
| The Chorus of Unseen Angles | Three floating polyhedrons of empty black space, where Sonder ate away part of the local god's memory. | Shared-HP trio in different corners. Immune to damage from any creature that moved closer to them this turn, so players must attack while moving parallel or away, or use ricochets and echoes. | Perspective Collapse: gravity reorients to the wall nearest the member with the most HP, dropping creatures up to 20 ft onto the new floor. |
| The Inverted Reliquary | The vault heart of the local temple, turned inside out so its wards now try to erase whatever is inside. | Mimics the party's builds. Each round it attunes to the party's two most common tags and gains corrupted versions of their Resonance riders. | Slot Scramble: the floor breaks into 4 islands over 15 ft chasms of void, and each player has one random non-evolved boon suppressed until they cross to a different island. |

- **Fold Space on the map:** each time it triggers, the arena mirrors north to south. Every creature and object moves to its mirrored square, except the Architect, which stays put.

### Floor 5 (Quarantine, boss CR party level +7)

| Boss | Lore | Role and mechanics | Shift Action |
| --- | --- | --- | --- |
| Ophaniel of the Inverted Bloom | A vast paradise-side being, part seraphic beast and part living cathedral of golden glass and blooming light, turned inside out when the gate inverted. | The Wounded Idol: sweeping wings of petrified light, Paradise Spores that Charm targets into walking toward it, and Inverted Gravity Beams. The Gate Opens (at Bloodied): its chest splits to reveal the raw tear to paradise, its damage gains radiant or necrotic riders, and it gains an extra Legendary Action. | Paradise Bleed: half the arena becomes the paradise universe, where creatures regain HP each turn but take double damage, and half becomes airless shattered stone with Silence and necrotic damage. The halves swap or rotate every round. |
| The Sun-Eater's Husk | A colossal golden-antlered leviathan that grazed on sunlight in the paradise universe, dragged halfway through the gate as it imploded and fused with the bedrock. | Starving Gold: Antler Rakes (20 ft cone, Topple and Push), and it devours light sources and magical buffs to heal. Supernova Core (at Bloodied): its shell shatters around a miniature collapsing star, and a Gravitational Pulse pulls everyone 15 ft toward it each round. | Eclipse Cycle: rounds alternate between Blinding Zenith (2 × PB radiant damage and Blinded for creatures out of cover) and Total Umbra (magical darkness beyond 10 ft of the boss, with 2 × PB cold or necrotic damage in the dark). |
| The Gatewright | The engineer who built the two-way gate to paradise, fused with the gate's core and the first thousand minds the local god absorbed. | The Master Builder: reshapes the arena with every attack, raising walls and triggering two floor 4 room tricks per round. The Fractured Horizon (at Bloodied): tears open three portals, to the Archive, to paradise and into Sonder's negative space, and its attacks fire from all three at once. | Grand Reconstruction: the arena cycles through the geometry of floors 1 to 4 each round, triggering that floor's signature hazard. |

- **Signature hazard:** a floor's signature hazard is the Shift Action of the boss the party beat on that floor this run. If that isn't known, the DM picks from that floor's three bosses' Shift Actions. It uses the Gatewright's save DC.

### Boss stat scaling *(proposed)*

Boss stats are built at the table from four inputs: party level, party size, floor and Pressures. The floor sets a target CR, the benchmark table turns that CR into numbers, and each boss's template adjusts them to fit its role.

| Floor | Target CR | Legendary Actions | Legendary Resistances |
| --- | --- | --- | --- |
| 1 | Party level −1 | None | None |
| 2 | Party level +1 | None | 1 |
| 3 | Party level +2 | 2 | 1 |
| 4 | Party level +4 | 2 | 2 |
| 5 (legendary) | Party level +7 | 3 | 3 |

- **Party size:** multiply boss HP and damage per round by party size ÷ 4. For 6 or more players, add 1 Legendary Action.
- **Boons:** multiply boss HP (not damage) by 1 + 0.05 × the party's average boon level (see Boon scaling).
- **Order of operations:** target CR by floor, then benchmark HP and DPR at that CR, then party size (HP and DPR), then boons (HP only), then template adjustments. Round HP to the nearest whole number and each attack to the nearest dice expression.
- **Pressures:** Heavy Crown adds 1 Legendary Action on every floor, including floors 1 and 2.
- **DPR:** each template splits the benchmark damage per round across its attacks as percentages. Round each attack to the nearest dice expression.
- **Shift Actions:** use the boss's save DC.
- **Roster creatures:** when the generator needs a creature above what the roster offers, push it up CR with the same benchmarks. A pushed creature uses the new CR's attack bonus, damage per round and save DC. Its HP is the new CR's benchmark HP × its HP multiplier (its Monster Manual HP ÷ its own CR's benchmark HP), and each save rises by the difference in proficiency bonus. Its AC and ability scores stay the same. Room creatures never take the boss party-size HP multiplier.
- **Ability scores and saves:** each boss template ranks its six abilities as primary, strong, average or weak. The ability band for the boss's CR turns each rank into a modifier (table below). Score = 10 + 2 × modifier. Save = modifier, plus PB in the saves the template is proficient in. Floor 1 and 2 bosses are proficient in 2 saves, floors 3 and 4 in 3, floor 5 in 4. Parts with their own profile (the Herd's hounds, Vyr) use their own ranks.
- **Legendary Actions:** a boss regains spent Legendary Actions at the start of its turn. Floor 1 and 2 templates list their own options, used only when Heavy Crown or a party of 6+ grants Legendary Actions.

| CR | Primary | Strong | Average | Weak |
| --- | --- | --- | --- | --- |
| 1–4 | +4 | +2 | +0 | −2 |
| 5–10 | +5 | +3 | +1 | −1 |
| 11–16 | +6 | +4 | +1 | −1 |
| 17–22 | +7 | +5 | +2 | +0 |
| 23–30 | +8 | +6 | +3 | +1 |

### CR benchmarks

These are the monster-building benchmarks from the 2014 Dungeon Master's Guide, still the standard yardstick. HP and DPR are the middle of each band; tune by feel.

| CR | Prof. | AC | HP | Attack | DPR | Save DC |
| --- | --- | --- | --- | --- | --- | --- |
| 1/2 | +2 | 13 | 60 | +3 | 5 | 13 |
| 1 | +2 | 13 | 78 | +3 | 12 | 13 |
| 2 | +2 | 13 | 93 | +3 | 18 | 13 |
| 3 | +2 | 13 | 108 | +4 | 24 | 13 |
| 4 | +2 | 14 | 123 | +5 | 30 | 14 |
| 5 | +3 | 15 | 138 | +6 | 36 | 15 |
| 6 | +3 | 15 | 153 | +6 | 42 | 15 |
| 7 | +3 | 15 | 168 | +6 | 48 | 15 |
| 8 | +3 | 16 | 183 | +7 | 54 | 16 |
| 9 | +4 | 16 | 198 | +7 | 60 | 16 |
| 10 | +4 | 17 | 213 | +7 | 66 | 16 |
| 11 | +4 | 17 | 228 | +8 | 72 | 17 |
| 12 | +4 | 17 | 243 | +8 | 78 | 17 |
| 13 | +5 | 18 | 258 | +8 | 84 | 18 |
| 14 | +5 | 18 | 273 | +8 | 90 | 18 |
| 15 | +5 | 18 | 288 | +8 | 96 | 18 |
| 16 | +5 | 18 | 303 | +9 | 102 | 18 |
| 17 | +6 | 19 | 318 | +10 | 108 | 19 |
| 18 | +6 | 19 | 333 | +10 | 114 | 19 |
| 19 | +6 | 19 | 348 | +10 | 120 | 19 |
| 20 | +6 | 19 | 378 | +10 | 132 | 19 |
| 21 | +7 | 19 | 423 | +11 | 150 | 20 |
| 22 | +7 | 19 | 468 | +11 | 168 | 20 |
| 23 | +7 | 19 | 513 | +11 | 186 | 20 |
| 24 | +7 | 19 | 558 | +12 | 204 | 21 |
| 25 | +8 | 19 | 603 | +12 | 222 | 21 |
| 26 | +8 | 19 | 648 | +12 | 240 | 21 |
| 27 | +8 | 19 | 693 | +13 | 258 | 22 |
| 28 | +8 | 19 | 738 | +13 | 276 | 22 |
| 29 | +9 | 19 | 783 | +13 | 294 | 22 |
| 30 | +9 | 19 | 828 | +14 | 312 | 23 |

### Boss templates

AC and HP adjust the benchmark; attack percentages are shares of benchmark DPR. "Boss PB" is the proficiency bonus for the boss's CR.

| Boss | Defense | Offense | Specials | Legendary and phases |
| --- | --- | --- | --- | --- |
| The Tessellated Warden | AC +2, HP ×1. Resistance to piercing damage. | Two Columnar Slams at 40% each: push 10 ft and raise a 5 ft pillar in the target's old space. Magnetic Pull (recharge 5–6): 30 ft line, Str save or be pulled adjacent with speed 0 until its next turn. | When Bloodied, its lens flares: one creature looking at it makes a Wis save or is Charmed until the end of its next turn, drawn toward the meadow. | None. |
| Choir of the Hollow Column | AC +0, HP ×1.2 split across 4 pipe clusters. Speed 0. | Resonant Blast: 30 ft cone, Con save, 60% thunder damage, Deafened and pushed 10 ft. | Hymn Aura: creatures starting a turn within 5 ft per surviving cluster take 15% thunder damage. Each destroyed cluster cuts Resonant Blast's damage by a quarter. | None. |
| Gilded Excavation Herd | Golem: AC +1, HP ×0.7. Two hounds: AC −1, HP ×0.15 each. | Golem Slam at 30%. Each hound's Bite at 20%, plus a Str save or prone. | Tether Beam (bonus action, recharge 4–6): 60 ft, Dex save or be tethered to the nearest pillar until it's smashed (AC 15, 10 × Boss PB HP). | None. |
| Kaelen and Vyr | Shared HP ×1.1. Kaelen AC +1, Vyr AC −1. | Kaelen: two Cleaves at 35%, each splashing 10% onto a second creature within 5 ft; Topple on a failed Str save. Vyr: Ricochet Bolt at 50% force, bouncing to a second target for half. | Swaps forms at the start of each turn, or when it takes a quarter of its max HP in one turn. Vyr teleports 30 ft to high ground as a bonus action. | 1 Legendary Resistance. |
| Senior Tracker Halvard Quill | AC +1, HP ×0.9. | Two Hunting Blade strikes or two Longshots (150 ft) at 30% each. | Snare Shard (bonus action): next round it arms as a random floor 1 or 2 room trick. Lethality Contract: the lowest-HP player takes +Boss PB damage from him, and he regains 10% HP when they drop. Lodge Escape (reaction, once): below a quarter HP, he moves half his speed without provoking. | 1 Legendary Resistance. |
| The Lattice Spinner | AC +1, HP ×0.9. Climb speed; walks on walls and ceilings. | Bite at 40%, plus a Con save or Poisoned. Web Shot (recharge 5–6): Dex save or Restrained. | Transit Cable (bonus action): strings a cable between two columns within 60 ft, up to 4 at once. Crossing one deals 25% lightning damage and teleports the creature 15 ft toward the Spinner. | 1 Legendary Resistance. |
| The Stride Core | AC −1, HP ×1. Hovers. Immune to force damage. | Rift Barrage: three ranged spell attacks at 25% force, each leaving a pool of raw stride energy. | Surge Aura: 15% force damage to creatures starting a turn within 10 ft. When Bloodied, three Quantum Basalt shards crystallize on its shell (AC 15, 5 × Boss PB HP each); breaking all three Stuns it until the end of its next turn. | 2 LA: Pulse (aura damage again), Drift (move half speed). 1 LR. |
| General Vane of the Tenth Stride | AC +2, HP ×1.2. | Three Halberd strikes at 30% each, reach 10 ft. | Phalanx Stance: resistance to damage from the front, and ranged attacks that miss him rebound at the attacker. Stampede Stance: +20 ft speed, moves through creatures (Str save or prone and 15% damage). Swaps stance as a bonus action. | 2 LA: Shield Bash (15% and push 10 ft), Swap Stance, March (move half speed). 1 LR. |
| The Glass Hydra | AC +0, HP ×1.3. | One Bite per head at 25% (fire, lightning or cold); light-heads bite at 15% radiant. | Starts with 3 heads, one each for fire, lightning and cold. A head is severed by 8 × PB damage in one turn (the players' PB), leaving an Elemental Residue puddle; two light-heads grow back at the end of its turn, up to 6 heads. Light-heads never regrow. | 2 LA: Bite (one head), Refract (move 10 ft). 1 LR. |
| The Blind Architect | AC +1, HP ×1. | Two Seam Cuts at 40% force, melee or ranged 60 ft. | Unseen Seams: attacks from creatures looking at it have disadvantage. A creature can avert its eyes, becoming Blinded to the Architect alone until the start of its next turn. Fold (recharge 5–6): one creature within 60 ft makes a Cha save or is teleported to a space the Architect chooses. | 2 LA: Seam Cut, Fold (costs 2), Shift Sight (move 30 ft without provoking). 2 LR. |
| The Chorus of Unseen Angles | Three members with shared HP ×1.1, each AC +1. | Each member fires an Angle Ray at 33% psychic, range 120 ft. | Immune to damage from any creature that moved closer to that member this turn. | 2 LA: Ray (one member), Reposition (one member teleports 30 ft). 2 LR. |
| The Inverted Reliquary | AC +2, HP ×1. Hovers 20 ft. | Three Ward Lashes at 30% force, reach 15 ft. | Attunement: at the start of each round, gains corrupted versions of the party's two most common tags' Resonance riders. Erasure (recharge 5–6): 30 ft sphere, Wis save, 50% necrotic damage, and one non-evolved boon is suppressed until the end of the target's next turn. | 2 LA: Ward Lash, Re-attune. 2 LR. |
| Ophaniel of the Inverted Bloom | AC +1, HP ×1.5. | Phase 1: two Wings of Petrified Light at 35% radiant (reach 15 ft); Paradise Spores (recharge 5–6, 30 ft cone, Wis save or Charmed and moving toward it); Inverted Gravity Beam (60 ft line, Dex save, 50% force, and the target falls upward 20 ft). | Phase 2 (Bloodied): the Gate Opens, and all its damage gains a 20% radiant or necrotic rider. | 3 LA, plus 1 more in Phase 2: Wing, Beam (costs 2), Bloom (regain 5% HP). 3 LR. |
| The Sun-Eater's Husk | AC +2, HP ×1.6. Gargantuan. | Phase 1: two Antler Rakes (20 ft cone, Dex save, 45%, Topple and push 15 ft). Devour Light (bonus action): ends one magical effect or light source within 60 ft and regains 5% HP. | Phase 2 (Bloodied): the shell shatters, AC drops by 2, a Gravitational Pulse pulls everyone 15 ft at the start of its turn, and Core Flare (recharge 5–6) deals 60% radiant damage in a 20 ft sphere. | 3 LA: Rake, Pulse, Devour Light. 3 LR. |
| The Gatewright | AC +1, HP ×1.5. | Phase 1: two Builder's Strikes at 35% force; each hit raises a 10 ft wall segment within 30 ft. | Phase 1: triggers two floor 4 room tricks each round on initiative 0. Phase 2 (Bloodied): three portals open, and it makes three attacks at 30% force, each fired from any portal. | 3 LA: Strike, Raise Wall, Shift Portal. 3 LR. |

**Worked example:** a party of 4 at level 10 on floor 3 meets General Vane at CR 12. He has AC 19, 292 HP, +8 to hit and DC 17, and each of his three Halberd strikes deals about 23 damage (3d10 + 7).

### Boss abilities and saves *(proposed)*

Boss ability scores scale with target CR, like the rest of their stats. Each boss ranks its six abilities as Primary, Strong, Average or Weak, and the ability band in Boss stat scaling turns the rank into a modifier. A save is that modifier, plus Boss PB if the boss is proficient. The ability score shown in the app is 10 + 2 × the modifier.

Proficient saves by floor: 2 on floors 1 and 2, 3 on floors 3 and 4, and 4 on floor 5.

| Boss | Primary | Strong | Average | Weak | Proficient saves |
| --- | --- | --- | --- | --- | --- |
| The Tessellated Warden | Str | Con | Wis | Dex, Int, Cha | Str, Con |
| Choir of the Hollow Column | Con | Wis, Cha | Int | Str, Dex | Con, Wis |
| Gilded Excavation Herd (golem) | Str | Con | Int, Wis | Dex, Cha | Str, Con |
| Gilded Excavation Herd (hounds) | None | Str, Dex, Wis | Con | Int, Cha | None |
| Kaelen (Kaelen and Vyr) | Str | Con | Dex, Int, Wis, Cha | None | Str, Con |
| Vyr (Kaelen and Vyr) | Int | Dex, Wis | Con, Cha | Str | Dex, Int |
| Senior Tracker Halvard Quill | Dex | Con, Wis | Str, Int, Cha | None | Dex, Wis |
| The Lattice Spinner | Dex | Str, Wis | Con | Int, Cha | Dex, Wis |
| The Stride Core | Con | Int, Cha | Wis | Str, Dex | Con, Int, Cha |
| General Vane of the Tenth Stride | Str | Con, Cha | Dex, Int, Wis | None | Str, Con, Wis |
| The Glass Hydra | Con | Str | Dex, Wis | Int, Cha | Str, Con, Wis |
| The Blind Architect | Int | Wis, Cha | Dex, Con | Str | Int, Wis, Cha |
| The Chorus of Unseen Angles | Cha | Dex, Wis | Int, Con | Str | Dex, Wis, Cha |
| The Inverted Reliquary | Cha | Con, Wis | Dex, Int | Str | Con, Wis, Cha |
| Ophaniel of the Inverted Bloom | Cha | Con, Wis | Str, Dex, Int | None | Str, Con, Wis, Cha |
| The Sun-Eater's Husk | Str | Con, Wis | Cha | Dex, Int | Str, Con, Wis, Cha |
| The Gatewright | Int | Str, Con | Dex, Wis, Cha | None | Str, Con, Int, Wis |

- **Kaelen and Vyr:** use the active form's abilities and saves.
- **Example:** General Vane at CR 12 (Boss PB +4) has Str +6, Con +4, Cha +4, Dex +1, Int +1 and Wis +1, so his saves are Str +10, Con +8, Wis +5, Cha +4, Dex +1 and Int +1.

### Legendary actions for floors 1 and 2 *(proposed)*

Floor 1 and 2 bosses have no Legendary Actions by default (see Boss stat scaling for each floor's counts), but Heavy Crown, the extra-Legendary-Action Pressure and parties of 6 or more can give them some. When they do, they use these. Each costs 1 unless noted, and the boss regains spent uses at the start of its turn.

| Boss | Legendary Actions |
| --- | --- |
| The Tessellated Warden | Slam: one Columnar Slam. Raise Pillar: a 5 ft pillar rises in an empty space within 30 ft. Pull (costs 2): Magnetic Pull, even if it hasn't recharged. |
| Choir of the Hollow Column | Resonate: every surviving cluster's Hymn Aura pulses again. Swell: one creature within 30 ft makes a Con save or is pushed 10 ft. |
| Gilded Excavation Herd | Bite: one hound makes a Bite. Lumber: the golem moves half its speed. Retether (costs 2): move an existing tether to a different pillar. |
| Kaelen and Vyr | Strike: one Cleave (Kaelen) or Ricochet Bolt (Vyr). Blink: the active form teleports 15 ft. Swap (costs 2): swap forms now. |
| Senior Tracker Halvard Quill | Longshot: one Longshot. Slip: move half his speed without provoking. Spring (costs 2): an armed Snare Shard triggers now. |
| The Lattice Spinner | Bite: one Bite. Skitter: move half its speed along walls or ceiling. Reel (costs 2): one creature touching a Transit Cable is teleported 15 ft toward the Spinner. |

- **Legendary Resistances:** need no menu. Each use turns a failed save into a success.

### Damage dice

Each attack's die sets its feel; the template's percentage sets its average. Build every attack the same way:

1. **Target damage:** the attack's percentage of the benchmark DPR.
2. **Number of dice:** 0.75 × target ÷ the die's average, rounded down, minimum 1.
3. **Flat bonus:** whatever's left, so the average lands on the target. For Vane at CR 12: 30% of 78 is 23.4, so 3d10 (16.5) + 7 = 23.5.

Dice averages: d6 = 3.5, d8 = 4.5, d10 = 5.5, d12 = 6.5.

| Boss | Attack and die |
| --- | --- |
| The Tessellated Warden | Columnar Slam d10 bludgeoning |
| Choir of the Hollow Column | Resonant Blast d8 thunder; Hymn Aura d6 thunder |
| Gilded Excavation Herd | Golem Slam d10 bludgeoning; hound Bite d8 piercing |
| Kaelen and Vyr | Kaelen's Cleave d12 slashing; Vyr's Ricochet Bolt d10 force |
| Senior Tracker Halvard Quill | Hunting Blade d8 slashing; Longshot d8 piercing |
| The Lattice Spinner | Bite d8 piercing; Transit Cable d6 lightning |
| The Stride Core | Rift Barrage d10 force; Surge Aura d6 force |
| General Vane of the Tenth Stride | Halberd d10 slashing; Shield Bash and Stampede d6 bludgeoning |
| The Glass Hydra | Elemental Bite d10 fire, lightning or cold; light-head Bite d6 radiant |
| The Blind Architect | Seam Cut d8 force |
| The Chorus of Unseen Angles | Angle Ray d8 psychic |
| The Inverted Reliquary | Ward Lash d8 force; Erasure d6 necrotic |
| Ophaniel of the Inverted Bloom | Wings of Petrified Light d10 radiant; Inverted Gravity Beam d8 force |
| The Sun-Eater's Husk | Antler Rake d12 slashing; Core Flare d8 radiant |
| The Gatewright | Builder's Strike d10 force, including Phase 2 portal shots |

- **Area and aura attacks:** use smaller dice (d6 or d8), since they hit several creatures.
- **Shift Actions and room tricks:** keep the dice written in their entries, which scale with the players' PB.

## Room tricks

Room tricks scale from level 5 to 20: save DCs are 10 + PB + the floor number, and damage is PB d6 on floors 1 and 2 and PB d8 on floors 3 and 4 (or PB d6 / d8 / d10 / d12 by floor with the optional Trick damage by floor rule, under Optional balance rules). Characters with Thils's Favor have advantage to detect and disarm them and can turn them on enemies.

| Floor | Trick | Trigger | Effect | Counterplay |
| --- | --- | --- | --- | --- |
| 1 | Snap-Pillar | Stepping on a hairline seam hex | Dex save or be launched 15 ft into the air, taking PB d6 bludgeoning damage and landing prone. | Perception spots the seam; Athletics or thieves' tools jams it, or push an enemy onto it. |
| 1 | Static Vent | Ending a turn within 5 ft of a glowing fissure | Con save or take PB d6 lightning damage and lose reactions until the start of your next turn. | Cap the vent with a heavy object, or seal it with cold damage. |
| 1 | Shatter-Step | Moving more than 15 ft in one turn across tiled stone | The tiles burst into caltrops: PB piercing damage per 5 ft moved, unless moving at half speed. | Jump the section, teleport, or blast the tiles with an area effect first. |
| 2 | Crushing Columns | Initiative count 0 each round | Two rows of pillars slam together across a 10 ft lane. Str or Dex save or take PB d8 bludgeoning damage and be Restrained until the pillars reset. | Dust shows the lane a round early; Arcana or thieves' tools locks a pillar in place. |
| 2 | Ricochet Monolith | Any ranged attack or spell within 15 ft of the crystal | The monolith absorbs it and fires a wild bolt at the nearest creature within 30 ft for PB d6 force damage. | Shatter the crystal (AC 14, 4 × PB HP) for a 10 ft burst on nearby enemies. |
| 2 | Magnetic Floor | Wearing metal armor or wielding metal weapons in the zone | Speed is halved, and at the end of the turn you're pulled 10 ft toward the center lodestone. | Disarm the lodestone runes (Arcana or thieves' tools) to reverse polarity and hurl enemies away. |
| 3 | Gate Shear | Any creature in the room becomes Bloodied | The floor splits along a 5 ft chasm of raw stride energy. Creatures on the line make a Dex save or take PB d8 force damage and fall into the trench. | Knock down a column to bridge the chasm and splash energy onto adjacent enemies. |
| 3 | Stride Vent | Casting a leveled spell or using a bonus action within 20 ft | A vent erupts under the caster at the end of their turn: Dex save or take PB d8 force damage and be Blinded by the flash until the end of their next turn. | Bait the vent and step away, leaving a charged pool for enemies. |
| 3 | Gravity Inversion Tile | Stepping onto an inverted rune tile | Str save or fall upward 30 ft to the ceiling, taking falling damage and staying stuck there until you crawl off the tile's column. | Push enemies onto the tile to take melee threats off the floor. |
| 4 | Unseen Aperture | Ending a turn in a corner no ally can see | Jaws bite from negative space: Wis save or take PB d8 psychic or force damage and be teleported to a random space in the room. | Keep sightlines on allies, or isolate an enemy in a corner to trigger it on them. |
| 4 | Looping Corridor | Moving within 5 ft of the room's outer boundary | You wrap to the opposite wall with momentum intact and take PB d8 force damage unless you pass an Acrobatics or Arcana check. | Shove enemies through the boundary into the opposite wall's hazards. |
| 4 | Memory Drain | Starting a turn within 15 ft of a weeping statue | Int or Cha save or take PB d8 necrotic damage and lose one random Level 1 to 3 boon until the statue is destroyed. | Destroy the statue (AC 16, 6 × PB HP) for a shockwave that stuns nearby enemies. |

### Trick frequency *(proposed)*

| Floor | Tricks per non-boss room (d6) |
| --- | --- |
| 1 | 1 to 3: none; 4 to 6: one |
| 2 | 1 to 4: one; 5 or 6: two |
| 3 | 1 to 3: one; 4 to 6: two |
| 4 | 1 to 4: two; 5 or 6: three |

- **Drawing tricks:** usually from the current floor's list. From floor 2 down, 1 roll in 3 pulls from an earlier floor instead, using the current floor's DC and damage, so the pool stays varied.
- **Room types:** elite rooms add one trick, Reprieve rooms have none, and boss rooms rely on their Shift Action.
- **Difficulty dial:** if runs feel too easy, raise these counts before touching anything else.

## Enemy roster *(proposed)*

Room encounters draw from six families tied to the lore. The generator picks a family by floor, then fills the floor's XP budget from that family, mixing roles. Each creature reskins a 2024 Monster Manual stat block near its CR; check that stat block when you prep, since a few CRs shifted from 2014.

### Families

| Family | Floors | Lore | Signature twist |
| --- | --- | --- | --- |
| Wardstones | 1 to 3 | Guardians of Thils's labyrinth, carved from the dungeon's own basalt. | Once per fight, each can step into one column and out of another within 30 ft. |
| Mazework | 1 to 4 | Traps and lost things Thils collected that learned to hunt. | When one drops, it arms a room trick in its space. |
| The Lost | 2 to 4 | People who never found their way out of the labyrinth, now overlooked and half-forgotten. | They're easy to lose track of: they gain advantage on Stealth and can Hide as a bonus action. |
| Absorbed Echoes | 2 to 4 | Flickering silhouettes of past striders, like Kaelen and Vyr on floor 2. | Each echo fights with one Level 1 or 2 boon from the pool, rolled by the generator. |
| Gate-Born | 3 to 4 | Things formed from raw stride energy and gate-glass where the gate's core ruptured. | They deal force damage and leave a pool of raw stride energy when they drop. |
| Inverted Paradise | 4 | Paradise-side life turned inside out when the gate inverted. | Their healing harms the party, and they regain HP when they deal radiant or necrotic damage. |

### Creatures

| Creature | Family | Role | CR | Reskin from |
| --- | --- | --- | --- | --- |
| Hexling | Wardstones | Minion | 1 | Animated Armor |
| Column Sentinel | Wardstones | Brute | 2 | Gargoyle |
| Basalt Hound | Wardstones | Skirmisher | 3 | Hell Hound, with force breath |
| Maze Warden | Wardstones | Controller | 7 | Shield Guardian |
| Monolith Keeper | Wardstones | Elite | 10 | Stone Golem |
| Labyrinth Colossus | Wardstones | Elite | 16 | Iron Golem |
| Lost-Thing Mimic | Mazework | Ambusher | 2 | Mimic |
| Corner Bull | Mazework | Brute | 3 | Minotaur |
| Snarecrawler | Mazework | Controller | 3 | Phase Spider |
| Wrong-Turn Stalker | Mazework | Skirmisher | 6 | Invisible Stalker |
| Doorcloak | Mazework | Ambusher | 8 | Cloaker |
| The Overlooked | The Lost | Minion | 1 | Specter |
| Hollow Pilgrim | The Lost | Brute | 2 | Ghast |
| Forgotten One | The Lost | Skirmisher | 2 | Nothic |
| Mourning Wanderer | The Lost | Controller | 4 | Banshee |
| Lost Regent | The Lost | Elite | 5 | Wraith |
| Echo Scout | Absorbed Echoes | Skirmisher | 1/2 | Scout |
| Echo Duelist | Absorbed Echoes | Skirmisher | 3 | Knight |
| Echo Gladiator | Absorbed Echoes | Brute | 5 | Gladiator |
| Echo Arcanist | Absorbed Echoes | Artillery | 6 | Mage |
| Echo Assassin | Absorbed Echoes | Elite | 8 | Assassin |
| Echo Archmage | Absorbed Echoes | Elite | 12 | Archmage |
| Stride Wisp | Gate-Born | Artillery | 2 | Will-o'-Wisp |
| Blinkstalker | Gate-Born | Skirmisher | 3 | Displacer Beast |
| Rift Elemental | Gate-Born | Brute | 5 | Air Elemental, dealing force damage |
| Gate-Glass Golem | Gate-Born | Elite | 9 | Clay Golem |
| Cable Wyrm | Gate-Born | Elite | 11 | Behir |
| Wilting Dryad | Inverted Paradise | Controller | 1 | Dryad |
| Bloomrot Mound | Inverted Paradise | Brute | 5 | Shambling Mound |
| Inverted Unicorn | Inverted Paradise | Skirmisher | 5 | Unicorn |
| Inverted Treant | Inverted Paradise | Brute | 9 | Treant |
| Hollow Seraph | Inverted Paradise | Elite | 10 | Deva |
| Fallen Planetar | Inverted Paradise | Elite | 16 | Planetar |

### Creature stats *(proposed)*

Base stats from the 2024 Monster Manual for each creature's reskin, at its roster CR. The app uses these for HP, AC and saving throws; the creature's own stat block still covers its attacks and traits.

| Creature | AC | HP | HP mult | Str | Dex | Con | Int | Wis | Cha | Proficient saves |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Hexling | 18 | 33 | ×0.42 | 14 (+2) | 11 (+0) | 13 (+1) | 1 (−5) | 3 (−4) | 1 (−5) | None |
| Column Sentinel | 15 | 67 | ×0.72 | 15 (+2) | 11 (+0) | 16 (+3) | 6 (−2) | 11 (+0) | 7 (−2) | None |
| Basalt Hound | 15 | 58 | ×0.54 | 17 (+3) | 12 (+1) | 14 (+2) | 6 (−2) | 13 (+1) | 6 (−2) | None |
| Maze Warden | 17 | 142 | ×0.85 | 18 (+4) | 8 (−1) | 18 (+4) | 7 (−2) | 10 (+0) | 3 (−4) | None |
| Monolith Keeper | 18 | 220 | ×1.03 | 22 (+6) | 9 (−1) | 20 (+5) | 3 (−4) | 11 (+0) | 1 (−5) | None |
| Labyrinth Colossus | 20 | 252 | ×0.83 | 24 (+7) | 9 (−1) | 20 (+5) | 3 (−4) | 11 (+0) | 1 (−5) | None |
| Lost-Thing Mimic | 12 | 58 | ×0.62 | 17 (+3) | 12 (+1) | 15 (+2) | 5 (−3) | 13 (+1) | 8 (−1) | None |
| Corner Bull | 14 | 85 | ×0.79 | 18 (+4) | 11 (+0) | 16 (+3) | 6 (−2) | 16 (+3) | 9 (−1) | None |
| Snarecrawler | 14 | 45 | ×0.42 | 15 (+2) | 16 (+3) | 12 (+1) | 6 (−2) | 10 (+0) | 6 (−2) | None |
| Wrong-Turn Stalker | 14 | 97 | ×0.63 | 16 (+3) | 19 (+4) | 14 (+2) | 10 (+0) | 15 (+2) | 11 (+0) | None |
| Doorcloak | 14 | 91 | ×0.50 | 17 (+3) | 15 (+2) | 12 (+1) | 13 (+1) | 14 (+2) | 7 (−2) | None |
| The Overlooked | 12 | 22 | ×0.28 | 1 (−5) | 14 (+2) | 11 (+0) | 10 (+0) | 10 (+0) | 11 (+0) | None |
| Hollow Pilgrim | 13 | 36 | ×0.39 | 16 (+3) | 17 (+3) | 10 (+0) | 11 (+0) | 10 (+0) | 8 (−1) | Wis +2 |
| Forgotten One | 15 | 45 | ×0.48 | 14 (+2) | 16 (+3) | 16 (+3) | 13 (+1) | 10 (+0) | 8 (−1) | None |
| Mourning Wanderer | 12 | 54 | ×0.44 | 1 (−5) | 14 (+2) | 10 (+0) | 12 (+1) | 11 (+0) | 17 (+3) | Wis +2 |
| Lost Regent | 13 | 67 | ×0.49 | 6 (−2) | 16 (+3) | 16 (+3) | 12 (+1) | 14 (+2) | 15 (+2) | None |
| Echo Scout | 13 | 16 | ×0.27 | 11 (+0) | 14 (+2) | 12 (+1) | 11 (+0) | 13 (+1) | 11 (+0) | None |
| Echo Duelist | 18 | 52 | ×0.48 | 16 (+3) | 11 (+0) | 14 (+2) | 11 (+0) | 11 (+0) | 15 (+2) | Con +4, Wis +2 |
| Echo Gladiator | 16 | 112 | ×0.81 | 18 (+4) | 15 (+2) | 16 (+3) | 10 (+0) | 12 (+1) | 15 (+2) | Str +7, Dex +5, Con +6, Wis +4 |
| Echo Arcanist | 15 | 81 | ×0.53 | 9 (−1) | 14 (+2) | 11 (+0) | 17 (+3) | 12 (+1) | 11 (+0) | Int +6, Wis +4 |
| Echo Assassin | 16 | 97 | ×0.53 | 11 (+0) | 18 (+4) | 14 (+2) | 16 (+3) | 11 (+0) | 10 (+0) | Dex +7, Int +6 |
| Echo Archmage | 17 | 170 | ×0.70 | 10 (+0) | 14 (+2) | 12 (+1) | 20 (+5) | 15 (+2) | 16 (+3) | Int +9, Wis +6 |
| Stride Wisp | 19 | 27 | ×0.29 | 1 (−5) | 28 (+9) | 10 (+0) | 13 (+1) | 14 (+2) | 11 (+0) | None |
| Blinkstalker | 13 | 76 | ×0.70 | 18 (+4) | 15 (+2) | 16 (+3) | 6 (−2) | 12 (+1) | 8 (−1) | None |
| Rift Elemental | 15 | 90 | ×0.65 | 14 (+2) | 20 (+5) | 14 (+2) | 6 (−2) | 10 (+0) | 6 (−2) | None |
| Gate-Glass Golem | 14 | 123 | ×0.62 | 20 (+5) | 9 (−1) | 18 (+4) | 3 (−4) | 8 (−1) | 1 (−5) | None |
| Cable Wyrm | 17 | 168 | ×0.74 | 23 (+6) | 16 (+3) | 18 (+4) | 7 (−2) | 14 (+2) | 12 (+1) | None |
| Wilting Dryad | 16 | 22 | ×0.28 | 10 (+0) | 12 (+1) | 11 (+0) | 14 (+2) | 15 (+2) | 18 (+4) | None |
| Bloomrot Mound | 15 | 110 | ×0.80 | 18 (+4) | 8 (−1) | 16 (+3) | 5 (−3) | 10 (+0) | 5 (−3) | None |
| Inverted Unicorn | 12 | 97 | ×0.70 | 18 (+4) | 14 (+2) | 15 (+2) | 11 (+0) | 17 (+3) | 16 (+3) | None |
| Inverted Treant | 16 | 138 | ×0.70 | 23 (+6) | 8 (−1) | 21 (+5) | 12 (+1) | 16 (+3) | 12 (+1) | None |
| Hollow Seraph | 17 | 229 | ×1.08 | 18 (+4) | 18 (+4) | 18 (+4) | 17 (+3) | 20 (+5) | 20 (+5) | Wis +9, Cha +9 |
| Fallen Planetar | 19 | 262 | ×0.86 | 24 (+7) | 20 (+5) | 24 (+7) | 19 (+4) | 22 (+6) | 25 (+7) | Str +12, Con +12, Wis +11, Cha +12 |

- **Saving throws:** a creature's save is its ability modifier, or the listed bonus where it's proficient.
- **HP when pushed:** HP = the benchmark HP at the new CR × the creature's HP mult, rounded. At its base CR this returns the Monster Manual number, so a minion pushed up stays a minion. The Echo Scout's CR 1/2 benchmark is 60 HP.
- **Saves when pushed:** add the difference between the new CR's proficiency bonus and the base CR's to all six saves. Ability scores, AC and attacks don't change; the benchmark attack bonus and DPR cover offense.
- **Party size:** room creatures never take the boss party-size HP multiplier, since the XP budget already scales with the party.

### How the generator builds an encounter

- **Family weights by floor:** floor 1 is Wardstones and Mazework evenly. Floor 2 adds Echoes and the Lost. Floor 3 leans Gate-Born and Echoes, and floor 4 leans Inverted Paradise and Gate-Born.
- **Splash:** about 1 room in 4 adds one creature from a second family on that floor.
- **Filling the budget:** start with one brute or elite, add support roles, then fill the remainder with minions.
- **Elite rooms:** add one creature from the next floor's families, or push one creature 2 CR higher.
- **Locals never fight:** pilgrims and worshippers of Thils are never enemies.
- **High tiers:** levels 17 to 20 lean on the CR 10 to 16 elites in multiples. If that feels thin in play, this is the first place to add creatures.

## Room layouts *(proposed)*

The generator builds each room from a shape, a size, an elevation, two or three terrain features, exits and lighting. Room tricks are then placed where the terrain fits them, like a Snap-Pillar on a hex floor or Crushing Columns in a lane.

### Shape (d8)

| d8 | Shape | Description |
| --- | --- | --- |
| 1 | Hex hall | One large hexagon, with columns lining the walls. |
| 2 | Column forest | An open floor crowded with basalt columns of uneven heights. |
| 3 | Split chamber | Two halves joined by a narrow bridge or a gap to jump. |
| 4 | Ring | A circular path around a central pit, pillar or dais. |
| 5 | Switchback | A zigzag room that doubles back on itself, like a maze in miniature. |
| 6 | Tiered stair | Three or four levels of stepped column tops. |
| 7 | Honeycomb | A cluster of small hex cells joined by gaps. |
| 8 | Twisted vault | Floor 3 and deeper: features hang from the ceiling as often as they rise from the floor. Below floor 3, reroll. |

### Size, elevation, exits and lighting

- **Size:** small (30 ft across), medium (50 ft) or large (70 ft). Boss rooms are always large.
- **Elevation (d4):** 1, flat; 2, one 10 ft ledge; 3, columns of varied heights to climb; 4, a 20 ft pit.
- **Exits (d3):** 1 to 3 doorways. Only one leads on; the others loop back, like every maze of Thils. Spotting the true exit takes a Survival check (DC 10 + floor number), and Ulma's Thread finds it automatically.
- **Lighting (d6):** 1 to 3, dim seam-light; 4, bright rune-light; 5, flickering, which alternates dim and dark each round; 6, patches of magical darkness. On floor 4, a 5 or 6 becomes golden light from below instead.
- **Entrance:** the party enters from the south edge of the battle map, except in a Split chamber, where the chasm runs north to south and the party enters from the east edge.
- **Tiered stair:** each tier is 10 ft above the one below. Climbing up a tier costs extra movement (5 ft of climbing costs 10 ft of movement); the middle recesses work as stairs at normal cost. Climbing down a tier costs nothing extra.
- **Split chamber:** the chasm is 10 ft across. A running long jump clears it with Strength 10 or more; anyone who comes up short falls in. The bridge is the only other way across, which keeps it worth fighting over.

### Terrain features (d20)

| d20 | Feature | Effect |
| --- | --- | --- |
| 1 | Low columns | Half cover. |
| 2 | Tall columns | Full cover; climbing one is a DC 12 Athletics check. |
| 3 | Broken column field | Difficult terrain. |
| 4 | Fissure | A 5 ft wide crack running across the room, 15 ft deep. |
| 5 | Hex dais | A raised platform that grants high ground. |
| 6 | Transit rune pair | Once per round, a creature on one rune can spend 5 ft of movement to teleport to the other. |
| 7 | Gate-glass shards | Difficult terrain; moving through at full speed deals 1d4 piercing damage per 5 ft. |
| 8 | Collapsed archway | A 10 ft choke point. |
| 9 | Shrine to Thils | Offerings and candles; locals would be furious if it were damaged. |
| 10 | Strider remains | A lost traveler's gear, worth a search for loot. |
| 11 | Hanging cables | Climbable lines from the old gate; they swing a creature 15 ft as part of its move. |
| 12 | Polished floor | Creatures that Dash make a DC 12 Dexterity save or fall prone. |
| 13 | Rotating column ring | At initiative 20, a ring of columns turns 30 degrees. |
| 14 | Narrow catwalk | A 5 ft walkway over a 20 ft drop. |
| 15 | Echoing chamber | Sound carries: no one can take the Hide action. |
| 16 | False wall | A hidden passage found with a DC 15 Investigation check. |
| 17 | Dead-end alcoves | Small nooks that offer full cover but trap whoever hides there. |
| 18 | Pool of raw stride energy | Floor 3 and deeper: difficult terrain dealing PB force damage to creatures starting a turn in it. Below floor 3, reroll. |
| 19 | Inverted overgrowth | Floor 4 only: grass and vines grow from the ceiling down, lightly obscuring the area. Elsewhere, reroll. |
| 20 | Roll twice | Combine both features. |

## Room flavor *(proposed)*

Each room gets two details from its floor's table, so repeat layouts still feel different. Details are flavor only, with no mechanical effect unless the DM wants one.

| d6 | Floor 1: the pilgrims' floor | Floor 2: the expedition floor | Floor 3: the gate floor | Floor 4: the inverted floor |
| --- | --- | --- | --- | --- |
| 1 | Wax drippings and pressed flowers fill the cracks between columns, offerings to Thils. | A dented Archive survey beacon blinks a dead expedition's code. | Gold-veined transit runes pulse along the floor slowly, like breathing. | Golden light falls from below, casting shadows upward. |
| 2 | Faint hymns hum through the stone, though no one is singing. | A Pale Lodge contract tag is nailed to a column, its ink faded past reading. | The air hums at a pitch that makes teeth ache. | Flowers bloom from the cracks, their petals folding shut in the light. |
| 3 | Chalk arrows from past tourists point in contradictory directions. | A flickering strider replays a single step, over and over, then vanishes. | Shards of gate-glass hang in midair, turning slowly. | Birdsong plays backward and ends in silence. |
| 4 | The basalt is warm to the touch, like stone left in the sun. | Abandoned gear lies scattered: a cracked lantern, a bedroll, one boot. | Thin veins of Quantum Basalt glint in the columns, too deep to pry loose. | The air smells of rain and honey, then for one breath, of ash. |
| 5 | A brass tourist placard reads “Floor One: Mind the Shift,” half swallowed by fresh stone. | Voices argue around corners that aren't there about which way to go. | Some columns are riveted struts engraved with stridegate schematics. | Grass grows on the ceiling, and dew falls upward. |
| 6 | Hex tiles click softly underfoot, settling after every step. | Scratched tallies on a wall count days, then stop. | Static lifts hair and makes metal gear tick and spark. | A painted meadow peels off a column from the inside out. |

### Oddities (1 room in 6)

| d6 | Oddity |
| --- | --- |
| 1 | An item one of the players lost long ago, outside the dungeon, sits on a column top. Thils collects lost things. |
| 2 | An echo of a party member from a previous run walks past, mid-fight with something unseen. |
| 3 | A locked door with no keyhole stands alone in the middle of the room. |
| 4 | A column hums the name of a pilgrim who visited long ago. |
| 5 | The room is an exact copy of one from a previous run, down to the scuff marks. |
| 6 | A local's prayer to Thils is carved fresh into the floor, still dusty. |

## Lore moments *(proposed)*

Lore reaches the table as short cards the app surfaces at set moments, so the DM reads lore instead of memorizing it. Each card fires at a natural pause, and its image fills the players' screens while the DM reads.

### When lore fires

| Trigger | What it covers | How often |
| --- | --- | --- |
| First entry ever | The locals, Thils and the Shift | Once per campaign |
| First arrival on floors 2 to 5 | What changes as the party goes deeper | Once per floor |
| A named boon drafted for the first time | The strider whose echo it is | Once per boon |
| Thils's Favor, a hidden gift or a shrine, first time | Thils himself | Once each |
| A boss is defeated for the first time | Who or what the boss was | Once per boss, after the fight |
| Post-boss room | Caretaker-9 dispatches (below) | Every post-boss room |
| Loot reveals, oddities, the first Quantum Basalt | Lost things and who lost them | Once per card |
| First character death | Expulsion and lockout | Once per campaign |
| Party first picks 2 or more Pressures | Thils waking | Once per campaign |
| Anyone first levels, combines or evolves a boon | What a boon milestone does to the echo | Once each |
| The party first meets a creature from an enemy family | What that family is | Once per family, as the room opens |
| Every card in the deck seen | The whole story (below) | Once per campaign |

- **One card per room at most:** the app holds any others for the next pause.
- **Never mid-combat:** cards wait for the room clear, the draft or the post-boss room. Enemy-family cards are the exception and fire as the room opens. Boss cards fire after the fight; as the boss room opens, the DM alone sees the boss's opening scene (a first-sight description) to set the scene.
- **Skip freely:** a skipped card stays unseen and comes back the next time its trigger fires.
- **Already covered:** relic lore, room flavor and oddity text already ship as written and don't need cards. A card only adds to them.

### Depth tiers

Every card carries a tier, so a run can never leak the fractured-gate truth early.

| Tier | What it holds | When it can come out |
| --- | --- | --- |
| Open | What the locals, the Archive and Lodge broadcasts say openly: Thils, Devotions, the pilgrims, the Shift | Any time |
| Guarded | Named striders, the lost expedition, Lodge contracts and feuds | When its card fires, or when the party asks Caretaker-9; the DM can hold it for Archive clearance |
| Deep | The fractured stride gate and the paradise beyond it | As hints that are never explained, at most one Deep card per run |
| Unseen | Sonder | Never on a card and never in the app. DM only, DC 35, as Campaign context says |

- **Deck limit:** the DM sets the deepest tier the deck may draw from (Open, Guarded or Deep). That one setting is all the app tracks; Archive clearance itself stays at the table, like Lodge ranks.

### Caretaker-9 dispatches

The party's Stride Anchor delivers most Guarded lore, and the anchor's built-in delay gives the DM time to look the answer up.

- **Ask:** in each post-boss room, the party sends one question back to the Archive. The DM logs it in the app with a line of text.
- **Answer:** it arrives in the next post-boss room, or with the run summary if the party extracts. The DM answers with a dispatch card from the deck or writes one between floors.
- **Clearance:** a question above the team's Archive clearance comes back refused, in his voice. Clearance gets felt without any new rules.
- **Voice:** Caretaker-9 leads with the statement type and emotion, then the line ("dry, faintly smug - ..."). The anchor's name and voice are a setting, so another group can bring its own anchor.

### Lore cards and the player reveal

A card holds everything the DM needs at that moment, and players only ever receive the parts the DM reveals.

| Field | What it holds | Who sees it |
| --- | --- | --- |
| Title | A short name | DM; players once revealed |
| Trigger | What fires it and how often | DM |
| Tier | Open, Guarded or Deep | DM |
| Read aloud | Two or three sentences, with optional fill-ins like {item} | DM during the reveal; the DM reads it out, and it never appears on live reveals. Players can read it in their Library once the card is revealed |
| If they push | One follow-up line or dispatch | DM; players only if the DM reveals it (the party pushed successfully), and then it stays in their Library |
| DM truth | One line that is never read aloud | DM only, never sent |
| Image | The scene shown on players' screens | Players once revealed |
| Source | Archive In Between canon, or an entry from Loremaster Mega Gigantus | DM |
| Seen | Marked once revealed or dismissed, so it won't fire again unless repeatable | DM |

**The reveal, step by step:**

1. **Card ready:** when a trigger fires, a lore prompt slides into the DM view with the whole card. Nothing reaches players yet.
2. **Reveal:** the DM taps Reveal. Every player's screen dims and the card's image fills it, with a slow zoom and the title. No text yet, so the table looks up and listens.
3. **Read:** the DM reads aloud while players look at the image. Show more adds the If they push line to their screens.
4. **Close:** the DM taps Done. The card files itself in each player's Archive Notes, a list of every revealed card they can reopen any time, with its full read-aloud text, plus the If they push line if the party pushed successfully.

- **Targeted reveals:** the DM can reveal to chosen players only, like the one who drafted the boon or passed a check. Only they see it, and it's theirs to share.
- **Images:** generated locally in ComfyUI as wide 16:9 scenes, unlike map art, which stays top-down, and boss art, which stays front-facing. Until a card has its own art, it shows its group's default image. Boss and enemy-family cards use the boss's or family's card art instead; that art is square, so it shows whole, centered on a blurred copy of itself, never cropped, with glowing Thils-colored maze paths tracing out from its edges across the blur. *(proposed)* The maze scales by floor: deeper floors glow brighter and draw more, denser mazework than the first floors. Boss cards use the boss's floor; family cards use the floor where the family is most common (ties go deeper). The color stays Thils violet on every floor.
- **Content safety:** an exception to Content safety under Build clarifications. The deck ships embedded in the app as a data file and is delivered only through the DM view; the DM accepts that a curious player could read it in the app's files or the repo. At the moment of reveal, players are shown only the title, image and any revealed If they push line. Once a card is revealed, its read-aloud text is readable in that player's Library, and so is its If they push line if the DM showed it. DM truths are never shown to players, and no card names Thilsavrass or Sonder.

### App decisions *(proposed)*

- **Card images:** ship with the app like the rest of its art, one file per card and a default per group. A player who digs through the app's files can find them, and the DM accepts that.
- **Who receives a reveal:** the player, through the character they brought to the run. Revealed cards are collected per account, like Basalt Echoes.
- **The Library:** the hub's library becomes each account's lore collection, with unrevealed cards shown as "???" and every revealed card reopenable there (Archive Notes) with its full read-aloud text, the If they push line only if the party pushed successfully, and never the DM truth. The Library is titled "Knowledge provided to The Archive" and calls cards **Archival Indexes**. Its sections use spoiler-free names: First Echoes (arrivals), Basalt Depths (strider echoes), Archival Dispatches, Lost Things, The Local God (Thils), Party Echoes (death), The Strongest Echoes (bosses), Honed Echoes (boon milestones) and Kin of Stone (enemy families). Boon tracking moves to its own hub location, the **Field of Echoes**.
- **Full lore collection:** a player who has been shown every card in the deck (DM-written dispatch answers aside) wears a glowing blue laurel on their portrait. Cards added later count, so the laurel can lapse until they catch up.
- **Table display:** shows lore reveals in the same stages as players' screens, never the read-aloud or the DM truth.
- **Deck limit:** starts at Deep. The DM confirms every reveal, and the one-Deep-card-per-run limit still applies.
- **Banned terms:** the check covers every field, Read aloud included. It runs as a repo test on the deck file and on dispatch answers the DM writes during play.
- **Editing the deck:** cards are edited in the deck's data file, not in the app. The app's Lore Deck screen browses cards, reveals them and keeps the deck settings. Dispatch answers the DM writes during play are saved in the app.

### Starter deck

52 cards in nine groups, written from the Lorebook, the Pale Lodge broadcasts and this Bible. Canon means Archive In Between source lore; Loremaster means an entry from Loremaster Mega Gigantus. Lines marked (proposed) are new connections to confirm. The tables below are summaries; the full card text lives in the deck's data file.

**Arrivals and firsts.** Fire the first time a party reaches a place or milestone.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Welcome, pilgrim | First entry ever | Locals in undyed robes line the stair down, pressing dried flowers into your hands. "Every visitor teaches him something," one says. "Go on. He is eager to learn you." | The locals revere Thils, true god of mazes, traps and lost things, and welcome tourists because every visitor adds to his knowledge and skills. | True, and literal: Thils learns every visitor. It's why named boons are echoes of past striders. | Open | Loremaster |
| Mind the Shift | First entry ever, after Welcome | A brass placard, half swallowed by fresh stone, reads "Floor One: Mind the Shift." Behind you, the stair you came down is already a different shape. | The Basalts rebuild every time someone leaves, so no two runs share a floor. | It rebuilds only while no one is perceiving it. Never explain why. | Open | Loremaster |
| The expedition floor | First arrival on floor 2 | The offerings stop here. In their place, a dented Archive survey beacon blinks a code no one has answered in a very long time. | Caretaker-9 can match the beacon to an early Archive expedition into the Basalts, logged as lost with all hands. | Kaelen and Vyr's expedition. Their last log predates the gate inverting. | Guarded | Loremaster |
| The gate floor | First arrival on floor 3 | Some of these columns aren't stone. They're riveted struts, and under the dust one is engraved with a schematic every strider knows on sight: a stride gate. | Caretaker-9, uncertain, faintly uneasy - "The Archive has no record of a gate there. That is not the same as there not being one." | The Basalts is a fractured stride gate, built two-way to a paradise universe, then exploded and inverted. | Deep | Loremaster |
| The inverted floor | First arrival on floor 4 | Golden light falls upward from below. The air smells of rain and honey, and somewhere far off, birdsong plays backward until it ends in silence. | Nothing the Archive can name. Anyone who has been somewhere truly peaceful feels homesick for a place they've never seen. | The paradise universe beyond the gate is bleeding through, inside out. | Deep | Loremaster |
| Quarantine | First arrival on floor 5 | An automated Archive alert cuts across your comms, no delay for once: "Hazard class revised. Quarantine." Then silence, and Caretaker-9's voice, late as ever: "Alarmed, uncharacteristically sincere - I have never seen that rating on a place people go on purpose." | The Archive rates the floors Yellow, Red, Red, Black, and this one Quarantine. | Floor 5 sits on the gate's ruptured core. | Deep | Loremaster |

**Strider echoes.** Fire the first time anyone drafts a named boon. Each named boon is the absorbed technique of a past visitor.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Ulma's Thread | First draft of Ulma's Thread | As you take it, a red thread pulls taut from your wrist, running back the way you came. A hoarse, furious voice mutters, "Three times, you smug stone. Three times." Then it's gone. | Ulma Unar, "Ball of Yarn," is the only Pale Lodge member ever to escape the god's maze with her target relic, and she did it three times. She now recruits anyone willing to help kill its god. | Thils absorbed her technique anyway. A hook for turning the party against Thils later. | Guarded | Both |
| Travert's Echoes | First draft of Travert's Echoes | Your strike lands, and half a second later a note rings out of the stone and strikes again. Somewhere, a man laughs like he just won a bet. | Travert struck every blow twice, once with the fist and once with the note that rang after it. Last logged going into the Basalts. | Thils kept his technique. His tuning gauntlet waits in Thils's Vault. | Guarded | Loremaster |
| Elemain's shots | First draft of any Elemain boon | Your shot misses, and keeps going. It turns a corner on its own and finds something. A woman's voice, bored: "Told you. Never twice." | Elemain claimed she never missed twice because her shots never stopped looking for a target. | Her ricochet ring is in Thils's Vault, still warm. | Guarded | Loremaster |
| Lenn's Descent | First draft of Lenn's Descent | A plumb line unspools from nowhere and drops past your feet into a crack in the floor. It keeps falling far longer than the floor is thick. | Lenn dropped a plumb line into every pit and shaft of the place to learn how far down things go. | One day the cord came back up without her. The Basalts go deeper than five floors. | Guarded | Loremaster |
| Corrow's Lure | First draft of Corrow's Lure | Something tugs at the edge of your mind, gentle as a hook through cloth. Someone did this here before, patiently, many times, to pull lost people out of dead ends. | Corrow spent years fishing lost striders out of the maze's dead ends. | Thils collects lost things. Eventually he reeled in the fisher. | Guarded | Loremaster |
| Ostra's Coin | First draft of Ostra's Coin | A coin spins on the floor in front of you, though no one dropped it. A face on one side, a skull on the other, and it never quite lands. | It echoes the Token of Whim, a two-sided coin that can raise the dead or slay the living. The Pale Lodge once paid it out to whoever freed Whim from their suffering. | (proposed) Ostra was the hunter who claimed that contract and carried the Token into the Basalts. | Guarded | Both |
| Pog's Path | First time Pog's Path is earned | For a moment the room is lines on paper, drawn fast and still wet. Then the ink runs and the room is just a room again. | Pog, Wanderer of the Underways, is a senior Pale Lodge Tracker who recovers lost items across hostile terrain. He swore this place could be mapped if you drew fast enough. | His unfinished map is in Thils's Vault. Awoken, it can find the way out of a god's own labyrinth. | Guarded | Both |
| Zolic's Nine Eyes | First draft of Zolic's Nine Eyes | Something behind your eyes grinds into focus, like a lens being turned. You count without meaning to: one eye open. Eight to go. | Zolic is a senior Pale Lodge Hunter who takes god-killing and titan-killing contracts. Each of his lenses was ground from the eye of something larger than a world. | The ninth eye was meant for one more hunt. (proposed) That hunt was Thils, which ties Zolic to Ulma. | Guarded | Both |
| Thalisane's Weave | First draft of Thalisane's Weave or Weaver's Mending | A thread of shimmering light ties you to an ally, and for a moment you feel their heartbeat beside your own. Someone wove lifelines here so no one would fall alone. | Thalisane, wielder of the Shimmer Staff, leads the Pale Lodge's Weavers: search and rescue, life weaving, hex removal and emergency extraction. | She got out alive; her shuttle didn't. She could turn up in the campaign wanting it back. | Guarded | Both |

**Caretaker-9 dispatches.** Ready answers for common questions. Each one waits for the next post-boss room.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Re: Thils | Answer to a question about Thils | Patient, lecturing - "Thils. True god, multiplanar. Portfolio: mazes, traps, games and lost items. The Pale Lodge calls him a collector. I call him a hoarder with better marketing." | Archive files on Thils run long; ask a narrower question. | Canon from the Pale Lodge's broadcasts. | Open | Canon |
| Re: Getting out | Answer to a question about escape or exits | Grim, unusually brief - "Lodge field notes on Thils's mazes agree on one thing. The only reliable way out is the exact passage you came in by. Don't lose your way back. I'd have to file paperwork." | Most who can't find their way back don't die. They settle in, and their grandchildren never leave. | Canon: the god's labyrinth holds generational cities of the never-escaped. (proposed) The locals descend from them. | Guarded | Canon |
| Re: Lethality | Answer to a question about danger or the Lodge | Dry, faintly smug - "The Pale Lodge rates every contract by lethality. I'm told their raters occasionally sandbag. I'm told this by the families of junior hunters." | The Lodge's contract board lists hunts in Thils's domain, priced for a god who is asleep. | Canon: a junior hunter was sent into the god's maze at 6.2 when it should have been 12. | Guarded | Canon |
| Re: Devotions | Answer to a question about Devotions or the locals | Curious, earnest - "The locals call your progress Devotions. Archive researchers agree something is being given. They disagree, loudly, about who is giving it to whom." | Devotions are named for the locals' reverence for the Basalts and their god. | Both are true. The party grows, and Thils learns them as they do. | Open | Loremaster |
| Thils is awake | Party chooses two or more Pressures for the first time | Concerned, clipped - "Lodge chatter says Thils sleeps in cycles, and when he wakes, every trap gets meaner. The hymns are louder today. Draw your own conclusions. I already have." | Lodge contracts in the god's domain are rated assuming he's dormant. | Canon: awake, his traps are twice as deadly and his beasts thrice as mean. Pressures are the in-world sign of a waking god. | Guarded | Both |

**Lost things.** Loot, oddity and Quantum Basalt moments. Relic lore already ships with each relic, so these cover the rest.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| The contract slip | Any loot reveal on floor 2 or deeper | A torn Pale Lodge contract for the sword of Apo, legendary hero of the Aranphere. Its lethality rating of 6.2 is scratched out, and "12" is scrawled beside it in shaky handwriting. | The Lodge still lists the sword, and its clients want it for a war. The hunter who carried this slip never came back. | The Sword of Apotheos is real and waits in Thils's Vault. | Guarded | Canon |
| Something of yours | Oddity 1: an item a player lost long ago | On top of a column sits {item}, exactly as you left it, years ago and somewhere else entirely. | Thils collects lost things. All of them. | Ask the player what they once lost before the run, and fill {item} in. | Open | Loremaster |
| The first Basalt | First Quantum Basalt ever awarded | The shard is warm. Under the light it isn't black at all: every color is folded up inside it, small. | A Quantum Basalt sells for 1,000 credits anywhere in the Archive's economy. | Crystallized stride energy from the gate's core, the same energy the Stride Core sheds. | Open | Loremaster |

**Thils.** Shrines, hidden gifts and the god's own gift.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| A shrine to Thils | First shrine to Thils in a room | A knee-high cairn of hex stones heaped with wax, flowers and small lost things: a key, a child's shoe, one earring. A prayer is carved fresh into the floor in front of it. | The locals leave lost things as offerings, giving Thils the thing he loves most. | Hidden condition 12 rewards an offering made mid-fight, if the shrine survives. | Open | Loremaster |
| Thils approves | First hidden gift earned | Somewhere in the stone, something chuckles. Not cruelly. The way a game master laughs when the players finally try the thing. | A room's hidden condition is revealed when met, so the party learns what Thils rewards. | Thils is playing with them. He wants to be beaten in interesting ways. | Open | Loremaster |
| Thils's Favor | First Vault opening, Thils shrine, room condition met, room trick sprung, or hidden boon with no card of its own | The hymns humming through the stone stop. For one breath the floor holds still, the way a crowd goes quiet when someone important walks in. Then they start again, louder. | The locals say Thils almost never gives anything of his own. | The only boon that's the god's own gift rather than an echo. | Open | Loremaster |

**Death and echoes of the party.** The fall, the lockout, and the dungeon learning the party.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Expelled | First character death ever | You don't fall. You're set down outside on the pilgrims' stair, like a misplaced item returned to the front desk. Your pockets are lighter, and the stair won't let you go back down. | The dungeon's magic locks the fallen out for a time it decides. | (proposed tie-in) The lockout could double as Archive quarantine for striders who die inside. | Open | Loremaster |
| Your echo | Oddity 2: an echo of a party member walks past | You see yourself, or someone wearing your stance, mid-fight with something you can't see. They're using a trick you haven't learned yet. | The Basalts remember everyone who comes in. | Thils is learning the party. One day their technique may be someone else's boon. | Guarded | Loremaster |

**Bosses.** Fire as a boss room opens for the first time, before initiative.

| Card | When | Read aloud | If they push | DM truth | Tier | Source |
| --- | --- | --- | --- | --- | --- | --- |
| The Tessellated Warden | Boss defeated, first time | A hive of hexagonal columns heaves upright, bound in gold-veined runes. In its chest, a cracked lens holds a still image of a sunlit golden meadow, perfectly calm. | The runes match Archive transit script. | Built from the original stride gate's outer frame. The meadow is the paradise universe. | Deep | Loremaster |
| Kaelen and Vyr | Boss defeated, first time | Two voices, one flickering silhouette, talking over each other: "Log entry four-one-one, gate stable, crossing at..." "...crossing at dawn, gate stable, log entry four-one-one..." | Caretaker-9 can match the log format to the lost early expedition from floor 2. | Absorbed by Thils. Their final log predates the inversion. | Guarded | Loremaster |
| Halvard Quill | Boss defeated, first time | A tall figure in a Pale Lodge tracker's coat flickers into place and ticks something off a contract slip. He looks at your weakest member and smiles like he's found his mark. | Lodge records list Senior Tracker Halvard Quill as dead on a high-lethality contract here. | An absorbed echo. (proposed) Bringing his tags back to the Lodge could earn a commendation. | Guarded | Loremaster |
| The Blind Architect | Boss defeated, first time | A shape made of nothing, edged in floating shards of basalt, kneels at a seam in the wall and smooths it closed, like someone mending a tear. | Caretaker-9 has no record of it. None at all. | The dungeon's closest brush with the campaign's big bad. | Deep | Loremaster |
| The Gatewright | Boss defeated, first time | It turns, and its face is a thousand faces, with an engineer's tools welded to its hands. "It was meant to go both ways," it says, in all their voices. "It was meant to go both ways." | None. The Archive goes quiet. | The engineer who built the gate, fused with its core and the first thousand minds Thils absorbed. | Deep | Loremaster |

Every boss has a card, in floor order: the five above plus Choir of the Hollow Column, Gilded Excavation Herd, The Lattice Spinner, The Stride Core, General Vane of the Tenth Stride, The Glass Hydra, The Chorus of Unseen Angles, The Inverted Reliquary, Ophaniel of the Inverted Bloom and The Sun-Eater's Husk. Each boss card holds two texts: its opening scene (the first-sight description, shown to the DM alone as the boss room opens) and its read-aloud, spoken after the fight. The read-alouds in this table are the opening scenes.

**Boon milestones.** Fire the first time anyone in the campaign levels, combines or evolves a boon: A boon deepens, Two echoes meet and A technique finished. All Open.

**Enemy families.** Fire the first time the party meets a creature from each family, and fire as the room opens: Wardstones and Mazework (Open), The Lost and Absorbed Echoes (Guarded), Gate-Born and Inverted Paradise (Deep).

### The whole story

The reward for seeing every card in the deck (DM-written dispatch answers aside): Thils tells the party the whole history of the Basalts in an opening and seven parts. The DM delivers it at the start of the next run, reading each part aloud.

- **Unlock:** the DM's Lore Deck shows progress ("N of 52 seen") and unlocks the story when every card has been seen. The DM can read the parts at any time.
- **Replays:** each part names a card whose image the DM can show on every player's screen and the table display, with the part's title only. The opening and the optional coda show the story's own image.
- **DM only:** the read-aloud is never sent to players, and showing a part doesn't file notes, mark cards seen or count toward any collection.
- **Coda:** optional, for when the campaign is ready for its first real hint.

## App requirements

The app replaces the character sheet: characters are saved in it, and the DM loads whichever players are present at the start of a run.

### Screen layout

- **Main stage:** the current room fills most of the screen. It's generated from this Bible and the Campaign Lorebook: room type, layout and terrain, encounter, room tricks and hidden condition, plus the boss and its Shift Action on boss rooms.
- **Run tracker:** a smaller panel for floor and room progress, active Pressures, and the descend-or-extract choice at post-boss rooms.
- **Descend or extract vote:** after each boss on floors 1 to 4, every living player votes Descend or Extract on their device, by tapping the Descend or Extract card, and can change their vote. The DM's screen shows the tally and who hasn't voted; the DM still makes the final call.
- **Player sidebar:** one card per player that opens into their boon slots, levels, evolutions, combinations, hidden boon and suppressed boons; stat track ranks and Devotions; and their upgrade path, where they can buy upgrades with Quantum Basalts.
- **Group rewards:** run loot, Quantum Basalts earned and passed Basalts, tracked for the whole party.

### DM view and player view

The DM hosts the run; players join on their own devices with a lighter view.

- **DM view:** everything above, plus the generator controls. Roll floors and rooms, see full enemy and boss stats built from the benchmarks, roll loot and pull up any table, trigger room tricks and Shift Actions, see the room's hidden condition, and see every player's boons, tracks, upgrades and profile.
- **Player view:** the room as the party sees it, with no enemy stats, hidden condition or unsprung tricks; their own boons, drafts, stat tracks and upgrades, including buying upgrades; the loot assigned to them; their Quantum Basalts; and where the party is in the dungeon.

### Balance telemetry *(proposed)*

DM-only numbers logged per run, so real play can confirm or retune the Boon scaling dials.

- **Rounds per boss fight:** the DM taps a round counter during boss fights, or enters the count when the boss falls. Target: 3 to 4 rounds.
- **Party HP lost per room:** the party's HP % entering the room minus its HP % leaving it, from player HP. Target late in the dungeon: about 5% to 15% per room on floors 3 and 4.
- **What's stored:** per room, the floor, room type, average boon level at the time, rounds (bosses) and party HP % in and out. The DM view shows a simple per-run table; no charts yet.

### Characters

- **Lean profile, not a full sheet:** characters level up through story between runs, so a saved full sheet would go stale. The app keeps only what it needs to run the dungeon, and each player confirms it at run setup: name, class and subclass (plus a second class and subclass for a multiclass), level (total level sets PB), caster type (none, half, full or Pact Magic), whether they have a summon or companion, their main attack style (melee, ranged or spells), and their weapon and armor training and Weapon Mastery picks (see Character setup).
- **Why those fields:** they set boon offer eligibility, class hidden boon triggers, and every PB-based boon number.
- **Modifiers, not totals:** the app shows what the dungeon adds, like +10 max HP or +20 ft speed, and players apply it to their own sheets. It never tries to track their full stats, with one exception: HP.
- **Player HP *(proposed)*:** each character saves a base max HP, which its player updates when they level up. The card's max HP is that base plus the max HP the dungeon adds: the Max HP stat track and Hardy (a suppressed Hardy adds nothing until it returns). Current HP starts full each run, and the player updates damage and healing on their own device; the DM can edit any card. The player and the DM see the numbers; other players see only Bloodied or Down.
- **The dungeon layer:** boon slots, boon levels, evolutions and combinations; the hidden boon and any suppressed boons; stat track ranks and banked Devotions; upgrades and ranks; Quantum Basalts (banked, earned this run and passed); loot assigned to them; lockout timer; deepest floor reached; and run history.
- **Several characters per player:** a player can create and own several characters, but brings only one into a run. Each character keeps its own dungeon layer (Devotions, upgrades, Quantum Basalts, loot, lockout). Basalt Echoes are the exception: they belong to the player and count across all their characters (see Full collection). A locked-out character stays sealed, but its player can bring a different character. Players create their own characters with an empty dungeon layer; only the DM deletes characters.

### Character setup *(proposed)*

How players fill in the profile's class, subclass, training and mastery fields. Players set them on their own device, and the DM confirms at run setup.

- **Classes:** a primary class and its level, plus an optional second class and its level for a multiclass. Total level sets PB and counts toward party level.
- **Subclasses:** each class unlocks a subclass pick at level 3 in that class, from the 2024 list below or a custom entry for other books, homebrew or off-world characters.
- **Class choices:** level 1 picks that change training are chosen with the class: Cleric Divine Order (Protector adds martial weapons and heavy armor) and Druid Primal Order (Warden adds martial weapons and medium armor).
- **Training:** prefilled. The primary class gives its full training (see Who gear drops for), and a second class adds only its multiclass training (below). Subclass and class-choice grants tick themselves, such as College of Valor adding martial weapons, medium armor and shields. Players tick anything else a feat, species or off-world origin grants: martial weapons, specific weapons, light, medium or heavy armor, and shields.
- **Weapon Mastery:** a class with Weapon Mastery shows its number of picks, filled from weapons the character is trained in. With two mastery classes, use the higher count. Picks lock at run setup and can change between runs.
- **Custom classes:** off-world characters can use a custom class with training and mastery set by hand.
- **Homebrew class:** picking Homebrew as the class lets the player set training and mastery by hand and choose their own boon tags: up to 3 primary (×3) and up to 3 secondary (×2), instead of a class map. A homebrew class has no class hidden boon.
- **Review at run setup:** the lobby shows each character's build for the DM to read. Nothing needs a tick to enter.

**Subclasses and Weapon Mastery (2024)**

| Class | Subclasses (level 3) | Weapon Mastery picks |
| --- | --- | --- |
| Barbarian | Berserker, Wild Heart, World Tree, Zealot | 2; 3 at level 4, 4 at level 10 |
| Bard | Dance, Glamour, Lore, Valor | None |
| Cleric | Life, Light, Trickery, War | None |
| Druid | Land, Moon, Sea, Stars | None |
| Fighter | Battle Master, Champion, Eldritch Knight, Psi Warrior | 3; 4 at level 4, 5 at level 10, 6 at level 16 |
| Monk | Mercy, Shadow, Elements, Open Hand | None |
| Paladin | Devotion, Glory, Ancients, Vengeance | 2 |
| Ranger | Beast Master, Fey Wanderer, Gloom Stalker, Hunter | 2 |
| Rogue | Arcane Trickster, Assassin, Soulknife, Thief | 2 |
| Sorcerer | Aberrant, Clockwork, Draconic, Wild Magic | None |
| Warlock | Archfey, Celestial, Fiend, Great Old One | None |
| Wizard | Abjurer, Diviner, Evoker, Illusionist | None |

**Multiclass training (2024)**

What a second class adds. Simple weapons always come from the primary class.

| Class added | Weapon training | Armor training |
| --- | --- | --- |
| Barbarian | Martial | Shields |
| Bard | None | Light |
| Cleric | None | Light, medium, shields |
| Druid | None | Light, shields |
| Fighter | Martial | Light, medium, shields |
| Monk | None | None |
| Paladin | Martial | Light, medium, shields |
| Ranger | Martial | Light, medium, shields |
| Rogue | None | Light |
| Sorcerer | None | None |
| Warlock | None | Light |
| Wizard | None | None |

### Runs

- Load the party, enter its level and size, and choose Pressures. Party level, party size and floor set encounter levels, boss stats, room trick DCs and the loot tier.
- **Pressure votes:** before a run, each player marks the Pressures they'd like on their device, from the ones the party can pick. The DM's lobby shows how many players want each one; the DM still chooses.
- Track floor, room, loot collected, and loot kept if the party extracted now.
- Track each player's boon slots (3 base, up to 5 with upgrades, plus a hidden boon slot), boon levels, and Evolutions or Combinations.
- Track boon counters such as banked echoes and Reaper chain jumps, plus each player's recovery points for each recovery track (Spell slot recovery and Martial resource recovery). The app tracks only the points, never spell slots or class resources; players keep those on their own sheets.
- Award each player a Devotion on every room clear, record deaths and start lockout timers automatically. Track each player's passed Basalts separately, since they survive death. Also track boons temporarily suppressed by bosses and room tricks, like the Inverted Reliquary and Memory Drain.

### Draft screen

- Show each player their own offer of 4, plus the hidden boon when its condition was met.
- Let each player pick, replace or pass, and level boons at the Forge.
- Flag players eligible to evolve or combine at a Forge.
- Apply rerolls and Banish from each player's upgrades.

### Data

- The boon catalogue, Combinations, Pressures and upgrades from this doc become the app's editable data, so new boons can be added without code changes *(proposed)*.

## Build clarifications

Rules the app follows where the rest of the Bible implies an answer without spelling it out.

1. **Leveling:** drafting a boon you already hold raises it 1 level, up to Level 3, and so does the Forge. The held-boon offer draws from boons below Level 3 and, while the player has empty slots, from those empty slots too (see Offer weighting); once every slot is full and every boon is maxed, that slot becomes the wildcard.
2. **Upgrade scope:** party-wide, with each extra owner adding more: Forge (+1 use per owner), Healing Font (+temp HP per extra owner), Extra Pressures (+5% rewards per owner) and Reprieve (every owner rolls). Party-wide at the highest rank only: Deep Pockets. Personal: Extra Boon Slot, Reroll, Banish, Starting Boon, Attunement, Hidden Sight, Quick Return and Extra Loot (its owner's Basalts only).
3. **Party level:** the average of the party's levels, rounded down. It sets boss CR, room trick DCs, the entry multiplier (one per party) and loot rarity. Encounter XP budgets add up from each player's own level, and PB-based boon numbers use each player's own PB.
4. **Payoff and Core boons:** they level through drafts and the Forge like other boons, but never evolve or combine.
5. **Tags:** an Evolution keeps its source boon's tag, and a Combination carries both source tags, for Resonance and offer weighting.
6. **Reprieve:** it replaces one of a floor's 4 rooms, so that floor has 3 combat rooms, the Reprieve and the boss. It grants no Devotion and no draft. Every living player chooses Rest or Reflect before the party moves on. Rest is applied at the table; the app only records it. Reflect levels up one plain boon below Level 3. **Catch-up Basalts:** a player with no boon that can level up (none held, or all at Level 3, Evolutions or Combinations) instead takes 1 Quantum Basalt times the entry-level multiplier, the same as a Pass, counted as passed so it extracts even on death.
7. **The boon pool:** 70 boons across the main table and Batches 1 to 4. Kept separately: 49 Evolutions, 21 Combinations, 12 class hidden boons and 8 of Thils's hidden gifts.
8. **Death:** if even one player survives to extract, the party's loot pool stays whole and is shared as usual. Only a wipe loses it. A fallen character still forfeits the Quantum Basalts they earned that run, except passed ones.

### Offer weighting

Every draft is built in three steps.

1. **Filter out ineligible boons.** Spell boons require spells, so non-casters never see them, nor Quick Cantrip, The Archivist's Index or Leyline Surge. Bond boons require a summon or companion. Payoffs require at least 1 rank in their track. Held boons (they have their own slot) and banished boons never appear.
2. **Build the 4 offers.**
   - **Slot 1, held boon:** one draw among your boons below Level 3 and your empty boon slots. A held boon offers that boon (to level it); an empty slot offers a new weighted roll. Example: 1 boon at Level 1 with 2 empty slots levels it 1 time in 3 and offers a new boon 2 times in 3. With every slot full, it always offers a held boon below Level 3. If you hold no plain boons, it's a weighted roll; if every slot is full and every boon is maxed, it becomes a wildcard.
   - **Slots 2 and 3, weighted rolls:** drawn using the weights below.
   - **Slot 4, wildcard:** an Evolution or Combination you qualify for, or else one eligible boon at even odds. Evolutions and Combinations only appear once every boon slot is filled.
   - **Variety cap:** no more than 2 boons from the same tag in one draft.
   - **Narrow Seam:** drops a weighted slot first; Narrow Seam II drops the wildcard next.
3. **Weight the rolls.** Every eligible boon starts at 1, and these multiply: a primary tag for the character's class ×3, a secondary tag ×2, and a tag the player already holds ×2. Core boons stay at 1.

| Class | Primary tags | Secondary tags |
| --- | --- | --- |
| Barbarian | Blood, Stance, Reaper | Crit, Hunt, Guard |
| Bard | Rally, Spell | Guard, Shadow |
| Cleric | Guard, Spell | Rally |
| Druid | Spell, Bond | Guard |
| Fighter | Crit, Stance, Echo | Volley, Hunt, Flurry |
| Monk | Flurry, Shadow | Echo, Stance |
| Paladin | Guard, Crit, Rally | Blood, Hunt |
| Ranger | Volley, Hunt | Bond, Shadow |
| Rogue | Shadow, Crit | Reaper, Flurry, Volley |
| Sorcerer | Spell | Rally, Crit |
| Warlock | Spell, Flurry | Shadow |
| Wizard | Spell | Shadow, Rally |

- **Subclasses:** the DM can shift a character's map, such as giving a Beast Master Ranger Bond as a primary tag.
- **Multiclass:** the main class (more levels; the primary class on a tie) uses its normal map, primary ×3 and secondary ×2. Once the second class has 3 or more levels, its primary tags weigh ×2 and its secondary tags add nothing; a one- or two-level dip changes nothing. On an exact tie, both classes use their full maps. A tag in both maps uses its highest multiplier (no stacking), and "a tag the player already holds ×2" still multiplies on top. Eligibility is unchanged: the filter reads the profile, so any caster sees Spell boons. Relic weighting in Thils's Vault uses the same rule.
  - Example: Fighter 6 / Wizard 3 gets Crit, Stance and Echo at ×3, and Volley, Hunt, Flurry and Spell at ×2. Fighter 5 / Wizard 5 gets Crit, Stance, Echo and Spell at ×3, and Volley, Hunt, Flurry, Shadow and Rally at ×2.
- **Class hidden boon:** a multiclass character's class trigger and hidden boon come from their main class.
- **Expected feel:** for a Wizard, about 45% of weighted rolls are Spell boons, tailored but still open to surprises.

### Offering Thils's hidden gifts

- **When a room's condition is met:** each player gets a separate hidden offer of 2 random gifts they don't already hold, and picks one or passes for the normal Pass bonus.
- **It's extra:** the hidden offer doesn't replace the room's normal draft pick.
- **One hidden slot:** taking a new hidden boon replaces the one the player holds.
- **Class triggers:** offer their specific hidden boon directly, with no roll. If a class trigger and a room condition land in the same room, the player picks one of the three.
- **Reveal the condition** once it's met, as a sign of Thils's approval, so players learn what he rewards.

### Banish

- **Permanent list:** each owner keeps a standing list of up to 1, 2 or 3 boons (by rank) that never appear in their offers, run after run.
- **Banish from the draft:** a boon gets on the list only by banishing it from a draft offer. Any new boon card can be banished (not a held boon's level-up card, an Evolution or a Combination). The banished card is replaced by a fresh roll for the same offer slot, with the list applied. If the list is full, the player picks a listed boon to drop, which can appear again right away.
- **Banish history:** every boon a character has ever banished from a draft is remembered. Between runs, players can swap their list among boons in that history, never mid-run, and never to a boon they haven't banished from a draft.
- **Everywhere a boon is rolled:** the list applies to weighted rolls, the wildcard's random pick and the Starting Boon roll.

### Reward math

- **Pressure bonuses and passing:** Pressure bonuses multiply boss Quantum Basalt payouts and loot, never Basalts earned by passing. A pass is always 1 Quantum Basalt times the entry multiplier.
- **Stacking bonuses:** a player's boss Quantum Basalt bonus is the sum of the party's Pressures, +5% per Extra Pressures owner in the party (the first included), and their own Extra Loot (+10% per rank). Apply the total once and round up. Extra Loot never applies to passed Basalts. Example: 40 Basalts with Pressures +25% and Extra Loot rank 2 (+20%) pays 40 × 1.45 = 58.
- **Loot share:** the kept value is the pool's credit value times the loot-kept percentage, rounded down. The party picks items whose combined value doesn't exceed it, and any unused kept value is paid out in credits.
- **Assigning loot:** the party decides at the table, and the DM assigns items to players in the app. Players can request items from their view.

### Draft defaults *(proposed)*

- **Wildcard:** always the player's own Evolution or Combination, picked at random if several qualify.
- **Elite rooms:** never drop the wildcard, even under Narrow Seam II.
- **Pacing:** the next room can't be cleared until every living player has made their draft choice, and the DM can choose for any player.

### Encounter budgets

Non-boss rooms use the 2024 Dungeon Master's Guide XP budget per character, looked up at each player's own level plus the floor's offset, then added together and multiplied by the boon factor (see Boon scaling). There's no multiplier for groups of monsters in 2024.

| Level | Low | Moderate | High |
| --- | --- | --- | --- |
| 1 | 50 | 75 | 100 |
| 2 | 100 | 150 | 200 |
| 3 | 150 | 225 | 400 |
| 4 | 250 | 375 | 500 |
| 5 | 500 | 750 | 1,100 |
| 6 | 600 | 1,000 | 1,400 |
| 7 | 750 | 1,300 | 1,700 |
| 8 | 1,000 | 1,700 | 2,100 |
| 9 | 1,300 | 2,000 | 2,600 |
| 10 | 1,600 | 2,300 | 3,100 |
| 11 | 1,900 | 2,900 | 4,100 |
| 12 | 2,200 | 3,700 | 4,700 |
| 13 | 2,600 | 4,200 | 5,400 |
| 14 | 2,900 | 4,900 | 6,200 |
| 15 | 3,300 | 5,400 | 7,800 |
| 16 | 3,800 | 6,100 | 9,800 |
| 17 | 4,500 | 7,200 | 11,700 |
| 18 | 5,000 | 8,700 | 14,200 |
| 19 | 5,500 | 10,700 | 17,200 |
| 20 | 6,400 | 13,200 | 22,000 |
| 21 *(proposed)* | 7,360 | 15,180 | 25,300 |
| 22 *(proposed)* | 8,464 | 17,457 | 29,095 |

- **Above level 20:** floor 4 can push a level 19 or 20 party's encounter level to 21 or 22. Those rows extend level 20 by 15% per level, and the DM view marks those budgets as estimated.
- **Creature XP by CR:** 1/2 = 100, 1 = 200, 2 = 450, 3 = 700, 4 = 1,100, 5 = 1,800, 6 = 2,300, 7 = 2,900, 8 = 3,900, 9 = 5,000, 10 = 5,900, 11 = 7,200, 12 = 8,400, 13 = 10,000, 14 = 11,500, 15 = 13,000, 16 = 15,000, 17 = 18,000, 18 = 20,000, 19 = 22,000, 20 = 25,000.
- **Bosses:** use Boss stat scaling, never these budgets.

### Player view visibility *(proposed)*

Everything rolled for a room is DM-only until revealed, and the DM gets a reveal control for each item.

- **Shown by default:** shape, size, elevation, lighting, visible terrain features, the number of exits, flavor details, active Pressures, and the boss's name once its room starts.
- **Hidden until revealed:** enemy names and stats, false walls, the true exit, unsprung room tricks, oddities and Shift Action details.
- **Hidden until met:** the room's secret condition. The Hidden Sight hint shows only to its owner.

### Content safety *(proposed)*

- **Lore never ships to players:** content tables in the app bundle can be read with browser dev tools, so they carry names and mechanics only. Boss lore, the Campaign context truths and anything about Sonder stay in this Bible and the Campaign Lorebook, outside the app.
- **No Lorebook in the repo:** every table the generator needs is in this Bible, so the Lorebook isn't needed, and keeping it out protects spoilers.
- **Monster stat blocks:** store each creature's name, CR, reskin source and twist, plus its 2024 Monster Manual AC, HP, ability scores and saves for HP tracking; the DM pulls up the Monster Manual stat block for everything else. Boss stats are original, built from the benchmarks.

### Room generator defaults *(proposed)*

- **Elite rooms:** when a floor starts, each non-boss room rolls a 1 in 4 chance to be elite, at most 2 per floor, never room 1 of floor 1. The floor plan is DM-only.
- **Reprieve:** each Reprieve owner rolls their chance when a floor starts. Any success makes room 2 or 3 the floor's single Reprieve; more successes don't add more. The party can decline it and fight that room instead.
- **Hidden Sight:** once per floor, the owner chooses a room and sees its hint on their own screen only.
- **Flavor and oddities ship in the app:** an exception to Content safety. They're player-facing by design, so the DM accepts that a curious player could read them in the app's files. Boss lore, Campaign context truths and Sonder still stay out.
- **The lore deck ships in the app:** a second exception. Lore cards, DM truths included, live in the app's data so the DM view can deliver them (see Lore moments). Sonder still never appears on a card.

### Encounter and boss defaults *(proposed)*

- **Family odds:** every family allowed on a floor starts at 1; the families a floor "leans" toward count ×3. Floor 1: Wardstones and Mazework evenly. Floor 2: Wardstones, Mazework, the Lost and Absorbed Echoes evenly. Floor 3: Gate-Born and Echoes ×3. Floor 4: Inverted Paradise and Gate-Born ×3.
- **Filling the budget:** start with one brute or elite, add up to 2 support roles, then fill the rest, never going over the budget. Each remaining slot aims at an even share of what's left: minions while they're at least half that share, otherwise the family's closest fit, so high tiers get elites in multiples. At most 2 creatures per living player, no creature's CR above the encounter level, and none above CR 20.
- **Pushing CR:** if budget is left over, push creatures' CR up with the benchmarks, lowest CR first, so the push spreads evenly.
- **Splash:** 1 room in 4 swaps one creature for one from a second family allowed on that floor, inside the budget.
- **Elite rooms:** a coin flip between adding one creature from the next floor's families and pushing one creature 2 CR higher, on top of the budget. Floor 4 always pushes.
- **Who counts:** XP budgets, boss HP and the average boon level use the living players still in the run when the room is generated. Expelled players don't count. Encounter levels and boss CRs never go below 1.
- **Absorbed Echoes:** each echo carries a random Level 1 or 2 boon from the boon pool, never a Payoff.
- **Picking the boss:** one of the floor's three is chosen when the floor starts. The DM sees it and can reroll it; players see its name once its room starts.
- **Damage dice:** see Damage dice under Bosses. A secondary hit the table doesn't list, Kaelen's Cleave splash, uses d6.
- **Heavy Crown on floors 1 and 2:** a boss without listed Legendary Actions can use the extra one to make one of its attacks or move half its speed without provoking.
- **Restless Stone:** each non-boss room rolls one of the three Shift Actions belonging to its floor's bosses, using the floor's boss save DC.

### Loot defaults *(proposed)*

- **Party reward bonus:** the party's Pressures plus 5% per Extra Pressures owner. It multiplies credits and loot Basalts the same way it multiplies boss Basalts, applied once and rounded up. Extra Loot stays personal: it raises only its owner's Basalts.
- **Extra cache rolls:** every full 50% of the party reward bonus adds 1 floor roll to each boss cache.
- **Credits:** the party's credits go into the pool at their bonus value, times the entry multiplier.
- **Loot Basalts:** each player's roll amount times the entry multiplier is banked like boss Basalts, so the same bonuses apply at payout and they're forfeit on death.
- **Item values:** magic items by rarity (Value ladder), gear by rarity plus its base item's cost, trinkets 10, and consumables half their rarity's value. A consumable takes the floor's rarity, like the healing potion's grade. Relics have no value: they can't be sold.
- **Boss cache bonus item:** rolled on the wondrous table one rarity above the floor's, up to legendary.
- **Floor 5:** its boss cache uses floor 4's loot tables, and its bonus item is one rarity above floor 4's.
- **Collector's Eye:** if any surviving player holds it at extraction, the party keeps 10 percentage points more, like Deep Pockets' +5 per rank. Several holders still add only 10, and the total never goes above 100%.
- **Choosing the share:** at extraction the party picks items whose combined value fits the kept value. The rest of the kept value is paid out in credits, which the app shows and records in run history; the DM hands them out at the table.
- **Loot call:** when the DM opens the extraction share (Extract or Finish the full clear), each surviving player gets a pop-up of the party's loot to request items, then taps Done. The DM's share screen shows who is done; the DM can still finish without waiting.
- **Assigning items:** if anyone extracts, the DM can assign kept items to any character in the run, fallen ones included. A wipe loses the pool.
- **Thils's Vault:** survivors only. The fallen were expelled before the party reached it.
- **Relic weighting:** each relic carries the boon tags that fit its Build, and offers are weighted like boon offers: a class primary tag ×3, a secondary ×2, a tag the player holds ×2.
- **Text that ships:** item names and effects ship as written, except the relics' Lost by column, which stays out. Relic lore ships as written and may name who lost the relic. Pog's unfinished map's Awoken effect reads "even the way out of a god's own labyrinth." Paradise Bleed reads "half the arena becomes a golden meadow," the Gravity Inversion Tile triggers on "a gravity rune tile," and Meadow in a jar is "a living patch of a sunlit meadow."
- **Lore check:** Thilsavrass and Sonder never appear in app data. Gatewright, paradise and inverted or inversion appear only inside an approved list of names players meet in play: the bosses, the Inverted Paradise family and its creatures, the Gravity Inversion Tile, Inverted overgrowth, Paradise Spores, Paradise Bleed, Inverted Gravity Beam, Paradise honey, Paradise seed, Inverted bloom and Gatewright's three keys.

### Phase 7 defaults *(proposed)*

- **Recovery points:** each recovery track (Spell slot recovery, Martial resource recovery) has its own point pool. Anyone with ranks in a track gains points equal to their rank at each room clear that pays a Devotion (combat, elite and boss rooms; a Reprieve gives none); the app doesn't check class. Leftover points fade at the next clear, when the new points replace them. The DM can edit any player's balance at any time, refresh points by hand, or skip a clear's refresh.
- **Recovering:** a Recover control lists the cost presets for the track (Slot recovery costs, Martial recovery costs) and only deducts points. Players update their own sheets; the app doesn't check whether the character has the slot or resource, or its maximum. Players spend their own points from their device; the DM can spend for them.
- **Payoff spends:** Leyline Surge and Momentum each have a Spend 1 button that deducts 1 point from their own track's pool. Once per turn is a table rule; the app doesn't track turns. A Level 3 holder also gets a +1 refund button for each creature the boosted attack kills, usable by the player or the DM.
- **Boon counters:** the DM keeps named counters per player, such as banked echoes or Reaper chain jumps, and players see their own. The numbers stay at the table until the bible fixes them.
- **Healing Font:** owners are counted at run start, like the Forge. Each living player heals to full Hit Points. The post-boss room shows the Font's effect and the temp HP each player gains: +5 per owner beyond the first. Clicking the Font's card flips it to show how much to heal.
- **Forge card:** clicking the Forge's card in the post-boss room flips it to show the Forge options: a player sees their own characters', the DM sees every living player's and can use the Forge for them.
- **Run history:** players see the runs their own characters were in; the DM sees every run.

### Hidden Sight hints

| d20 | Condition | Hint |
| --- | --- | --- |
| 1 | No one drops below half HP. | Thils favors those who stay whole. |
| 2 | An enemy is killed by terrain or a room trick. | Let the labyrinth do the work. |
| 3 | Cleared in 3 rounds or fewer. | Thils is impatient today. |
| 4 | Every player triggers a different boon tag. | Every road, not one. |
| 5 | No spell slots are spent. | Keep your magic in your pockets. |
| 6 | No one takes damage from a room trick. | Step lightly; the traps are watching. |
| 7 | Every player drops at least one enemy. | Everyone pays their toll. |
| 8 | The last enemy falls to a critical hit. | End it with a flourish. |
| 9 | No healing is used. | Wounds are offerings. |
| 10 | Every player uses a terrain feature. | Touch the maze. |
| 11 | An enemy is defeated by a trick it armed itself. | Let the hunter step in its own snare. |
| 12 | An offering at a shrine mid-fight, and the shrine survives. | Remember whose house this is. |
| 13 | The true exit is found before the fight ends. | Know the way out before you need it. |
| 14 | A player brings an ally back up from 0 HP. | No one is lost here. |
| 15 | No one misses an attack in the final round. | Make the last blows count. |
| 16 | No player ends a turn more than 30 ft from an ally. | Stay close in the dark. |
| 17 | An Absorbed Echo is defeated by the same boon it carried. | Answer an echo in its own voice. |
| 18 | No one takes the Dash or Disengage action. | Stand your ground. |
| 19 | A player finishes the room Bloodied without being healed. | Bleed and carry on. |
| 20 | DM's choice. | Surprise him. |

## Open questions

- [x] What Quantum Basalts are worth in the wider universe, so spending versus selling has a clear trade-off.
- [x] Does the DM run the app alone, or does each player use it on their own device?

* [x] Which proposed caster, ranged, stealth and support boons to keep.

### Before the app: content still needed

The room generator and tracker need these before they can be built.

- [x] **Enemy roster by floor:** lore-themed creatures (constructs, echoes of past striders, paradise-inverted beings, the Lost) with CR ranges, so the generator can fill each floor's budget.
- [x] **Room layouts:** shapes, sizes and terrain features (pillars, chasms, ledges, cover) the generator can combine.
- [x] **Room flavor:** sensory details by floor, so rooms read differently even with the same layout.
- [x] **Room trick frequency:** how many tricks a room gets on each floor.
- [x] **Hidden conditions:** a full pool of room conditions beyond the five examples.
- [x] **Elite and Reprieve rooms:** what makes a room elite and what it pays, and what a Reprieve offers beyond Hit Point Dice.
- [x] **Boss stat blocks:** the 15 bosses have concepts but no numbers yet.
- [x] **Loot tables:** magic items, weapons, armor and resources by floor and tier.
- [x] **Character data:** which fields the app saves for each character.
