# Shifting Basalts — Improvement Plan

A phased plan to upgrade visuals, live-table ergonomics, sound, polish, and DM stage/gameplay control for **in-person tabletop play** (DM laptop + shared TV/monitor in Table Display mode + players on phones/tablets).

## Guardrails & Design Constraints

- **Spoiler boundary is sacred:** Player views and Table Display continue to read only `run.roomView`, shared party data, and explicitly pushed reveals—never `state.dm`, hidden conditions, unsprung tricks, or enemy stats.
- **No Sonder tracking:** Sonder glimpses are never tracked, stored, or surfaced anywhere in the app.
- **Keep the rogue-lite pure & light:** Preserve random room/boss/encounter generation (no manual boss/encounter pickers or full VTT bloat) and keep systems lightweight per `docs/design-bible.md`.
- **Data-driven config:** New sound cues, floor themes, AoE presets, and condition/puddle tags live in `src/data/` rather than hard-coded component logic.
- **Small, reviewable PRs:** Each phase splits into small, independent feature branches that can be tested between sessions.

---

## 1. Looks & Graphics

### 1.1 Curated Typography & Visual Hierarchy `[P0 · S]`
- **Files:** `index.html`, `src/index.css`, `src/moments/fx.ts`
- **Problem:** Everything currently uses `system-ui`, and `fx.ts` references `"Cinzel"` / `"Trajan Pro"` which are not loaded, falling back to Georgia during boss reveals.
- **Plan:**
  - Load a restrained fantasy/archival display serif (e.g., **Cinzel** or **Cormorant Garamond**) for dungeon headers, boss titles, scene banners, and `LoreRevealOverlay`, paired with **Inter** for UI and **JetBrains Mono** (or tabular mono) for HP, DCs, coordinates, and loot values.
  - Apply display typography consistently to `AppHeader`, `SceneBanner`, `RoomCard`, `PhaseReveal`, `TableSpotlight`, and `fx.ts` canvas labels.

### 1.2 Floor-by-Floor Descent Atmosphere `[P1 · S]`
- **Files:** `src/screens/Backdrop.tsx`, `src/App.tsx`, `src/screens/TableDisplay.tsx`, `src/index.css`
- **Problem:** `Backdrop` uses only two static images (`basalt-entrance` / `basalts-int`), so Floor 1 and Floor 5 feel visually identical.
- **Plan:**
  - Pass current `floor` and scene state (`boss`, `reprieve`, `post-boss`, `vault`) into `Backdrop`.
  - Layer subtle CSS color-grade washes and vignette shifts per floor (cool stone on Floor 1 → warm gold veins on Floor 3 → deep crimson/violet pressure on Floors 4–5; serene emerald tint on Reprieve; radiant amber in Thils's Vault).

### 1.3 Boss Phase 2 Reveal Overhaul `[P0 · M]`
- **Files:** `src/screens/PhaseReveal.tsx`, `src/moments/fx.ts`, `src/index.css`
- **Problem:** `PhaseReveal` still relies on legacy CSS (`.phase-reveal`) and renders as a bare dark figure with no motion drama, sound, or particle FX.
- **Plan:**
  - Rebuild `PhaseReveal` with Tailwind + cinematic vignette, slow portrait push-in, boss name + Phase 2 title typography, dramatic crack/flash canvas FX, and a dedicated Phase 2 synth cue (see Section 3).
  - Ensure it renders cleanly on both **Table Display** and player phones (respecting `prefers-reduced-motion`).

### 1.4 Battle Map Visual Upgrades `[P0 · M]`
- **Files:** `src/screens/BattleBoard.tsx`, `src/screens/DmBattleMap.tsx`, `src/screens/PlayerBattleMap.tsx`, `src/index.css`
- **Plan:**
  - **Grid coordinates:** Subtle `A–N` / `1–14` axis labels around the board perimeter for fast tabletop callouts (toggleable on Table Display).
  - **Lighting atmosphere on the board:** Mirror the room's lighting tint (`dim-seam-light`, `golden-light`, `flickering`, `magical-darkness`) directly on `BattleBoard` (respecting reduced motion).
  - **Token readability:** Add subtle circular HP arc / crisp Bloodied pulse on DM tokens (and clean Bloodied rim pulse on Table/Player tokens) so status reads at a glance across a room—not only on mouse hover.
  - **Drag distance ruler:** While dragging a token (DM or player), draw a dashed vector line from origin to current square with a floating distance pill (`25 ft`, counting 5 ft/square).
  - **Lightweight AoE templates:** Add a DM-only (synced to Table/Players) transient template tool on the map: quick Circle/Sphere, Cone, Line, and Cube overlays in common 5e sizes (10/15/20/30 ft) that can be placed, rotated/dragged, and cleared in one click.

### 1.5 Media Compression & Legacy CSS Cleanup `[P2 · S]`
- **Files:** `src/art/lore/`, `src/media/basalts-entering.mp4`, `scripts/compress-art.ts`, `src/index.css`
- **Plan:**
  - Extend `compress-art` (or re-encode lore `.webp` files currently totaling 7.71 MB) to reduce mobile load stalls.
  - Compress `src/media/basalts-entering.mp4` (currently 6.91 MB) to a lightweight 720p web-optimized MP4 so phones start playback immediately.
  - Migrate remaining legacy classes (`BattleBoard`, `PhaseReveal`) into Tailwind / `@layer components` and prune unused rules from the ~1,660-line `@layer legacy` block in `src/index.css`.

---

## 2. Layout & UX/UI

### 2.1 Widescreen Table Display Overhaul (TV / Second Monitor) `[P0 · M]`
- **Files:** `src/screens/TableDisplay.tsx`, `src/screens/PlayerRoom.tsx`, `src/screens/PlayerBattleMap.tsx`, `src/index.css`
- **Problem:** `TableDisplay` caps the layout at `max-w-7xl` and `.battle-map` at `max-width: 44rem` (~704 px), leaving huge unused margins on a 16:9 TV and forcing vertical scrolling.
- **Plan:**
  - Replace the stacked `PlayerRoom` layout in Table Display with a **viewport-fitted widescreen split** (`h-screen overflow-hidden` on desktop/TV):
    - **Left/Main stage (~65–70%):** Battle Map sized dynamically to fit viewport height (`min(82vh, 100%)`), OR Post-Boss / Reprieve / Vault scene banner when not in combat.
    - **Right rail (~30–35%):** Compact Room Header + Lighting/Exits pills, Revealed Enemies list (with portraits & Bloodied tags), Active Shift Actions / Closing Ring alert, and a clean **Party Strip** with portraits, honor rings, alive/fallen/vanished badges, and active Boon Resonance tags.
  - Remove the redundant `RoomCard` art banner when the Battle Map is already showing the arena/room shape on Table Display.
  - Support remote layout modes from the DM laptop (Map Focus / Balanced / Curtain — see Section 5).

### 2.2 DM Header Cleanup `[P1 · S]`
- **Files:** `src/screens/AppHeader.tsx`
- **Problem:** The sticky header packs tabs, view switchers, Invites, Player link, Backup, email, Sound, and Sign out into one row, causing wrapping on 1280–1440px DM laptops.
- **Plan:**
  - Keep primary live controls always visible: Logo, 5 Tabs (`Run`, `Characters`, `History`, `Tables`, `Lore`), View Switcher (`DM` / `Player` / `Table`), and `Sound`.
  - Consolidate `Invites`, `Player link`, `Backup`, account email, and `Sign out` into a single **Tools / Menu** popover button.

### 2.3 DM Combat Focus Layout (Eliminate Scroll Fatigue) `[P0 · M]`
- **Files:** `src/screens/RunTracker.tsx`, `src/screens/DmRoom.tsx`, `src/screens/DmFight.tsx`, `src/screens/DmBattleMap.tsx`
- **Problem:** During fights, the DM scrolls constantly between the Battle Map at the top, Room Details/Tricks in the middle, and Enemy HP / Boss Stat Block at the bottom.
- **Plan:**
  - Collapse the redundant `RoomCard` banner inside `DmRoom` by default when the Battle Map is active (keep a compact "Show room art & icons" toggle).
  - Add a **Combat Focus** toggle (or two-column sub-layout inside the DM workspace) that places **Battle Map** on the left and a tabbed/compact **Fight & Room Control** column on the right (`Fight & HP` | `Room & Secrets` | `Loot & Log`), keeping the Party sidebar accessible without vertical marathons.

### 2.4 Fix DM Floating Overlay Collisions `[P0 · S]`
- **Files:** `src/screens/LoreDrawer.tsx`, `src/moments/MomentIndicator.tsx`, `src/App.tsx`
- **Problem:** Both `LoreDrawer` (`z-40`) and `MomentIndicator` (`z-[65]`) anchor to `fixed bottom-4 right-4`, causing active moment banners to cover Lore reveal buttons.
- **Plan:**
  - Move `MomentIndicator` to `top-16 right-4` (or `bottom-4 left-4`), OR place both inside a unified bottom-right flex stack so they never overlap.

### 2.5 Player Phone Ergonomics `[P1 · M]`
- **Files:** `src/screens/PlayerHome.tsx`, `src/screens/PlayerRun.tsx`, `src/screens/BattleBoard.tsx`
- **Problem:** During an active run, `CharacterHub`, `PressureWishes`, and `RunHistory` stack below `PlayerRun`, making phone pages very tall; dragging small map tokens on touchscreens is fiddly.
- **Plan:**
  - When a player is in an active run on mobile (`< lg`), show a sticky segmented bar: **`Active Run` | `My Character` | `History`** so players stay locked into the run without endless scrolling.
  - Add **tap-to-select, tap-square-to-move** as an alternative to pointer dragging on `BattleBoard` for phone/tablet users (plus a clear highlight ring on the selected token).

---

## 3. Sound (Hybrid Synth + Optional MP3s)

### 3.1 Eliminate 404 Audio Preloads & Support Hybrid Routing `[P0 · S]`
- **Files:** `src/moments/audio.ts`, `src/data/moment-theme.json`, `src/moments/useSoundCues.ts`
- **Problem:** `public/sounds/cues/` and `public/sounds/moments/` have no MP3s yet, causing dozens of failed HTTP 404 preload requests and up to 1.5s preload timeouts before falling back to `synth.ts`.
- **Plan:**
  - Change `sounds` entries in `src/data/moment-theme.json` to allow `null` (or `"synth"`) for cues intentionally using Web Audio synth, and only instantiate `Howl` / preload network files when a real MP3 path is configured.
  - Keep the exact MP3-override contract: dropping an MP3 into `public/sounds/` and setting its path in `moment-theme.json` automatically upgrades that single cue while everything else stays zero-latency synth.

### 3.2 Fix Cue Mismatches & Expand Synth Repertoire `[P0 · M]`
- **Files:** `src/moments/synth.ts`, `src/moments/soundCues.ts`, `src/data/sound-cues.json`, `src/data/moment-theme.json`
- **Plan:**
  - **Fix bug:** Route met secret room conditions in `soundCues.ts` to `'conditionMet'` instead of `'trap'`.
  - **Add new synth recipes (in the existing D major / D minor stone-hall palette) & wire them:**
    - `bossPhase2`: Deep sub-drop + shattering glass/stone crack + ominous chord swell (paired with the new `PhaseReveal`).
    - `bossDefeated`: Resonant triumph chord + echoing stone settle.
    - `playerDown` / `playerVanished`: Low hollow bell toll (death) vs. eerie winding-maze shimmer (Lost & Found vanish).
    - `partyWipe`: Heavy descending basalt rumble fading to silence.
    - `extractSuccess` / `fullClear`: Warm rising brass + golden chimes for extraction / full clear.
    - `reprieve`: Calm, airy major-9th chime when entering a Reprieve room.
    - `ringAdvance`: Tightening stone scrape when Closing Ring narrows.
    - `fortuneDie`: Crisp wooden/crystal dice rattle when a Fortune Die is spent.

### 3.3 Audio Bus Separation & Smooth Ducking `[P1 · M]`
- **Files:** `src/moments/audio.ts`, `src/moments/synth.ts`, `src/moments/MomentLayer.tsx`
- **Problem:** `MomentLayer` calls `stopAllSounds()` on cleanup, abruptly cutting off overlapping dungeon/loot/lore cues.
- **Plan:**
  - Separate gain buses (`cinematic`, `dungeon`, `ui`) in `synth.ts` / `audio.ts`.
  - Scope `MomentLayer` cleanup to stop only its own `cinematic` voices rather than killing ringing loot or lore tails.
  - Gently duck non-cinematic cues (-6 dB) while a major reveal (`bossReveal`, `bossPhase2`, `vaultOpen`, `flipEvolved`) plays.

### 3.4 Sound Controls & Entry Video Audio Polish `[P1 · S]`
- **Files:** `src/moments/SoundControls.tsx`, `src/screens/RunEntryVideo.tsx`
- **Plan:**
  - Add a **"Test sound"** button inside `SoundSettingsButton` (great for verifying TV speakers before a session starts).
  - Show a subtle **"Audio locked — tap to enable"** state inside the sound popover if the browser hasn't unlocked audio yet (even if `SoundPrompt` was dismissed).
  - Add simple category switches in the popover (**Dungeon & Reveals** vs. **UI Chimes**).
  - Sync `RunEntryVideo` volume/mute to `getDeviceSettings()`, and call `unlockAudio()` when the player taps `Sound on` or `Skip` so Web Audio unlocks automatically in one gesture.

---

## 4. Polish

### 4.1 Faster Combat HP Controls `[P0 · S]`
- **Files:** `src/screens/HpTracker.tsx`
- **Plan:**
  - Add compact quick-action chips next to the numeric input: `-5`, `-10`, `½` (half current HP), and `Down` (set to 0), plus `Shift+Enter` to heal (with subtle tooltip).
  - Animate HP bar widths smoothly (`transition-[width] duration-300`).
  - Add a lightweight **Undo last HP edit** button right in the encounter/boss HP header.

### 4.2 Tactical Undo & Reversible Mistakes `[P1 · M]`
- **Files:** `src/screens/RunTracker.tsx`, `src/rules/roomFlow.ts`, `src/runStore.ts`
- **Plan:**
  - Keep a short in-memory snapshot stack (last 5 DM run actions in `RunTracker`) with a compact **"Undo"** button in the run banner (for misclicking *Room cleared*, *Died*, *Decline Reprieve*, etc., before advancing further).
  - Make all room reveals reversible (see Section 5.1).

### 4.3 Consistent Confirmations, Toasts & Connection Status `[P1 · S]`
- **Files:** `src/screens/RunTracker.tsx`, `src/screens/PlayerRoom.tsx`, `src/screens/PlayerBattleMap.tsx`, `src/ui/`
- **Plan:**
  - Replace the native `window.confirm()` call in `RunTracker.tsx` (`Refresh points now`) with `ConfirmButton`.
  - Add a lightweight shared **Toast** banner for transient errors (failed token drag, failed player choice, network hiccup) instead of silent `console.error` logs.
  - Show a subtle **Sync / Offline badge** in `AppHeader` (and on player phones if a submitted choice hasn't been picked up by the DM's browser after ~5 seconds, with a "Retry" button).

### 4.4 Modal & Lightbox Accessibility & Motion `[P2 · S]`
- **Files:** `src/ui/Modal.tsx`, `src/ui/Lightbox.tsx`
- **Plan:**
  - Lock background body scroll while open, trap `Tab` focus inside dialogs, and restore focus to the previously focused button on close.
  - Add subtle fade/scale entrance transitions (honoring `prefers-reduced-motion`).

---

## 5. DM Control for Gameplay & Storytelling

### 5.1 Light Tactical QoL (Keeping Systems Light) `[P0 · M]`
- **Files:** `src/rules/roomFlow.ts`, `src/screens/DmRoom.tsx`, `src/screens/DmFight.tsx`, `src/screens/RevealControl.tsx`, `src/data/`
- **Plan:**
  - **Reversible reveals (`Hide` toggle):** Extend `reveal()` / `RevealControl` so any revealed enemy group, trick, false wall, oddity, or true exit can be hidden again if tapped by mistake.
  - **General Room Round Counter:** Add a compact `Round 1` `[+ Next round]` `[-]` strip to every combat/elite/boss room (syncing automatically with Closing Ring when active), with a subtle **Initiative 20 — Shift Action** reminder badge in boss / Restless Stone rooms.
  - **Boss Legendary Action & Resistance Pips:** Turn static Legendary Action / Legendary Resistance text in `BossBlock` into clickable tracker pips with a 1-click **"Refresh LAs"** button (and automatic LA refresh option on *Next round*).
  - **Lightweight Room Puddle & Condition Chips:** Per the Design Bible (*"The app should track puddles per room"* for Elemental Residue), add a tiny optional tag bar on the room/fight panel to drop/clear elemental puddle markers (`Fire`, `Cold`, `Lightning`, `Necrotic`, `Poison`, `Radiant`) and quick DM reminders on enemies (e.g., `Marked`, `Stunned`, `Concentrating`) without adding any rules math.

### 5.2 Table Display Remote Control (`Stage Controls`) `[P0 · M]`
- **Files:** `src/model/run.ts`, `src/runStore.ts`, `src/screens/TableDisplay.tsx`, `src/screens/DmRoom.tsx`, `src/ui/Lightbox.tsx`
- **Plan:**
  - Add a lightweight `tableStage` state on the active run (DM-controlled, read by `TableDisplay`):
    - **Table Curtain / Hold Screen:** One-click **"Curtain TV"** toggle that fades Table Display to an atmospheric Shifting Basalts emblem/smoke screen while you reroll a room, prepare a reveal, or set up a surprise—so players never see spoilers flash on the TV.
    - **Table Layout Mode:** Switch TV between **Balanced** (Map + Side Rail) and **Map Focus** (near-fullscreen map for big tactical fights).
    - **"Show on Table" Art Push:** Add a **"Show on TV"** button inside the DM's `Lightbox` and on Creature, Boss, Item, and Room cards to present that illustration full-screen on `TableDisplay` with title/subtitle while narrating, plus a **"Clear from TV"** button.

### 5.3 Live DM Sound & FX Cue Bar `[P1 · M]`
- **Files:** `src/moments/TestMomentsPanel.tsx`, `src/moments/CueTestPanel.tsx`, `src/moments/momentStore.ts`, new `src/screens/DmStageBar.tsx`
- **Problem:** All 30 sound cues and 11 canvas FX exist, but live behind a collapsed developer panel on the Tables tab and only play locally instead of targeting the Table Display.
- **Plan:**
  - Add a compact, collapsible **Stage / Cue Drawer** accessible right from the DM Run screen (or header).
  - Let the DM broadcast key atmospheric cues directly to the **Table Display** on command: *Stone Shift*, *Trap Snap*, *Boss Roar / Reveal*, *Boss Phase 2*, *Vault Hum*, *Mystery Chime*, *Stop All Audio*, and *Skip Active Moment*.

### 5.4 Spontaneous Lore & Storytelling Controls `[P1 · M]`
- **Files:** `src/screens/LoreDrawer.tsx`, `src/screens/LoreDeck.tsx`, `src/lore/revealStore.ts`, `src/lore/loreStore.ts`
- **Plan:**
  - **Ad-hoc Whisper / Vision on Demand:** Add a **"Send custom card"** action accessible during any active run (not only via Caretaker-9 Dispatches). The DM enters a title, optional read-aloud / player-visible text, optional existing lore art, and picks **Table / All Players / Specific Player(s)**—allowing instant private whispers or shared visions on the TV. *(Still enforces `bannedTerms` checks so spoilers never leak.)*
  - **Lore Deck search & per-card Seen toggle:** Add a keyword search box in `LoreDeck.tsx` (matching title, read-aloud, trigger, and DM truth) and allow toggling individual cards between Seen / Unseen instead of only global "Reset seen".
  - **Lore Queue visibility:** Show a compact expandable list of the waiting cards inside `LoreDrawer.tsx` so the DM can see what's queued next and jump to, reorder, or dismiss specific upcoming cards.
  - **DM-only Run Scratchpad:** A collapsible private notes field in `state.dm` (never copied to player views, optionally archived in DM run history) for tracking improv moments and session reminders.

---

## Recommended Implementation Phases

Ordered for maximum tabletop impact per small PR:

| Phase | Branch Focus | Key Deliverables | Impact |
|---|---|---|---|
| **Phase 1: Quick Wins & Fixes** | `feat/polish-quick-wins` | Fix `conditionMet` sound bug; eliminate 404 audio preloads (hybrid synth config); fix `LoreDrawer`/`MomentIndicator` overlap; load display/UI/mono fonts; replace `window.confirm` with `ConfirmButton` | Immediate polish & zero console noise |
| **Phase 2: Table Display TV Overhaul** | `feat/table-display-tv` | Widescreen TV layout for `TableDisplay` (large Battle Map + Party/Room side rail); DM **Table Curtain** toggle; **"Show on TV"** art push from Lightbox/cards; Table layout toggle | Huge upgrade for in-person table TV |
| **Phase 3: Combat Speed & DM QoL** | `feat/dm-combat-qol` | DM Combat Focus layout; decluttered `AppHeader`; HP quick-delta buttons + Undo; reversible `RevealControl`; Room Round Counter; Boss LA/LR clickable pips; Elemental Residue puddle/condition chips | Cuts DM friction & scrolling in half |
| **Phase 4: Battle Map & Boss Drama** | `feat/battle-map-and-phase2` | Grid coordinates (`A–N`/`1–14`); drag distance ruler; AoE templates; lighting wash & token HP/Bloodied arcs on `BattleBoard`; upgraded `PhaseReveal` + `bossPhase2` synth & FX; phone tap-to-move | Makes combat maps & boss phases pop |
| **Phase 5: Sound Expansion & Stage Bar** | `feat/stage-audio-cues` | New synth cues (`bossPhase2`, `bossDefeated`, `playerDown`, `playerVanished`, `reprieve`, `ringAdvance`, `extractSuccess`, `fortuneDie`); audio bus separation & ducking; `SoundControls` test chime & categories; `RunEntryVideo` audio sync; live **DM Stage Cue Bar** | Cinema-grade tabletop audio/FX control |
| **Phase 6: Live Storytelling & Mobile Polish** | `feat/storytelling-and-mobile` | Ad-hoc Whisper/Vision lore push; `LoreDeck` search + per-card Seen toggle + queue preview; DM-only run scratchpad; Floor 1–5 `Backdrop` atmosphere; Player mobile tab switcher (`Run / Character / History`); Modal focus traps & transitions; media compression & legacy CSS pruning | Complete DM storytelling suite & crisp mobile UX |

---

## Playtest Verification Checklist (Per Phase)

- [ ] **Spoiler audit:** Verify in `Player view` and `Table display` that no enemy stats, unrevealed tricks, hidden conditions, DM truth, or DM scratchpad notes appear in network payloads or DOM.
- [ ] **In-person 3-screen check:** Test simultaneously with DM laptop (1280–1440px), Table Display (1920×1080 fullscreen), and Player phone (390×844 mobile viewport).
- [ ] **Audio check:** Confirm zero 404 requests in DevTools Network tab, crisp loudness across synth cues, clean behavior when audio is muted/locked, and no cut-off tails when multiple cues fire together.
- [ ] **Accessibility & motion:** Verify `prefers-reduced-motion`, keyboard navigation (`Escape`, arrow keys on BattleBoard), and `npm run lint && npm run check-data && npm test && npm run build`.
