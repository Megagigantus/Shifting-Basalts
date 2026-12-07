# 3D battle map plan

The 3D Basalts: the battle map drawn as a living field of basalt columns in three.js, built entirely in code, with code-made sound. It sits beside the 2D `BattleBoard` as a switchable view.

Status: **P0 built** on `feature/3d-map-p0-toggle` (switch behind the dev flag; stone at sketch quality). Two concepts exist (Concept 2 is in `concepts/3d-concept-2/`). Each phase below is its own branch and PR.

- **Look and sound authority:** `docs/3d-art-bible.md`. When code and the bible disagree, the bible wins. When the bible and the painted art disagree, ask Brian.
- **Rules authority:** `docs/design-bible.md`, as always. The 3D map draws what the rules and the room generator decide; it never invents layout, tricks or rules.
- **Delegation:** follow `.claude/gemini-delegation.md` (Claude orchestrates and reviews; Gemini workers implement).

## Decisions (Dec 6, 2026)

| Question | Decision |
| --- | --- |
| Replace the 2D map? | No. 3D is the main view; the 2D `BattleBoard` stays as a switch and as the fallback for weak devices |
| Which devices show 3D | All that can hold the frame rate: DM laptop, Table display, players' phones and tablets |
| Column size | Varied: some larger, some smaller, mixed in every room |
| First creature in 3D | The Tessellated Warden (floor 1 boss) |
| Paths | Every room has an entrance, 1 to 3 exits and a route between them. Obstacles come only from the app's own generator |
| Detail | The concepts are basic. Production follows the painted art in much finer detail, and the audio is just as detailed and exciting |
| Planning | P0 is planned task by task now; each later phase is planned in detail when it starts |
| Switch before P1 | Until P1 passes review, the 2D/3D switch shows only in local dev or with a `?map3d=1` URL flag. Default stays 2D |
| Room seed | Derived from run id + floor + room number. No new synced field |
| Sprung tricks (P3) | A separate DM-written `sprung` flag: "Spring" plays the animation and sound and leaves the result; "Show" just makes the trick appear |
| Stone inputs (P0 build) | The stone is raised only from the public room look (`src/rules/map3dLook.ts`): exits, visible terrain, objects, areas. Tricks, the false wall and enemies never move a column, so every device builds the same room and the stone hints at nothing hidden. They are drawn as overlays (later phases) |
| Height seams (P0 build) | Wherever two squares differ in height (walls, ledges, pits, chasm), columns are cut along the square edge, so no column ever spans two heights. Open floor stays irregular. Revisit in P1 if it reads too tidy against the art |

## The quality bar

Concept 2 proves the pipeline (real rooms, routes, shifts, tricks, the Warden, sound) at a sketch level. **Production is judged against the art, not against the concept.** A phase is not done because it matches Concept 2.

### Visual fidelity (what "follows the artwork in better detail" means)

Put a production screenshot next to the matching room art in `src/art/shapes/` or `src/art/arenas/`. It should read as the same place painted with more depth, not as a simplified diagram of it. Concretely:

- **Column faces:** per-column chamfer width, slight lean and top tilt; chipped corners (displace the chamfer ring, not a texture); vertical banding, grit and hairline fractures in the shader (triplanar procedural noise, low contrast). No two neighbors identical. The concept's flat faces are not acceptable.
- **Grout and gold:** dark grout between every paver (as in `twisted-vault`), gold that lives in grout lines and in long branching fractures that cross several tops, as the art paints them. Gold is sparse, metallic, thin, and never sparkles. The concept's chamfer-only veins are a placeholder.
- **Walls:** stacked column ends, pilasters, stepped bases and broken tops, like `split-chamber` and `basalts-int`. Not uniform tall prisms.
- **Doorways:** arched or broken-arch openings with lintels carved in readable script, lit so they read from across the room.
- **Terrain and tricks:** each one modeled after its own icon art in `src/art/objects/` and `src/art/areas/`: the shrine (wax drips, candles, pressed flowers, brass placard, chalk), cables with sag and brackets, gate-glass shards with iridescence, rubble that is broken columns, not boxes.
- **Light:** raking shafts with dust only inside the shaft, warm candle pools with flicker, gold glow that touches nearby stone, cool fill. Contact shadows everywhere stone meets stone (GTAO or SSAO on High; baked neighbor AO on Low).
- **The void:** a true drop. Pit and chasm walls visible a few feet down, then black.
- **Creatures:** portrait tokens stay the default. A creature built in 3D must match its portrait silhouette for silhouette and look at least as good, or the portrait stays.
- **The Warden:** many thin columns (not a few fat blocks), script-carved rune bands, a painted meadow behind a cracked lens with a real crack pattern and refraction, gold-veined transit runes. Judged against its portrait at the play camera, not only close up.

### Audio fidelity (what "just as detailed and exciting" means)

The concept's cues are single-layer sketches. Production cues are designed sounds:

- **Three layers per event:** a lead (crack, click, boom, clack), a body (grind, rush, shimmer, crackle) and a tail (debris trickle, dust hiss, ringing stone, echo). Never a single tone.
- **Every event its own cue:** each of the 15 shift effect kinds, the 12 room tricks plus the pit, each Warden action, door reveal, enemy reveal, Bloodied, the true exit lighting.
- **Variation:** at least 3 seeded variants of every frequent cue (shift, column land, token step, trap lead), plus small random pitch and timing jitter at play time.
- **Space:** a generated cavern reverb sized to the room (small, medium, large, arena), shared by every cue so they sound like one place.
- **Where they play:** shift and trap cues play on the Table display when it is active, and on each player's device when "No TV tonight" is on (the existing `table` routing).
- **Placement:** on the Table display, cues pan to where they happen on screen and fall off a little with distance from the camera.
- **Weight:** sub-bass impacts for big stone motion, with a phone profile that trades sub for low-mid punch so phones still feel it.
- **Loudness:** every rendered cue normalized (peak about −1 dBFS, even perceived loudness), no harsh peaks, most cues 0.5 to 2 s, boss reveal and lore up to about 3 s.
- **Still no music or ambience** (the table's own sound system does that).

See "Sound design" below for the cue list.

## Ground rules that apply to every phase

From `CLAUDE.md`, restated for this feature:

- One branch and PR per phase (`feature/3d-map-p0-toggle`, and so on). Never commit to main. Ask before merging.
- **Dependencies:** Brian approved `three`, `@types/three` (dev) and `d3-delaunay` on Dec 6, 2026, and `playwright` (dev only, for review shots) for P1. Ask before adding anything else.
- Game content stays in data: trick motion styles, shift-effect visuals, cue recipes per trick, boss arena 3D dressing. The renderer reads them; it does not hard-code a trick by name except through a data-keyed lookup.
- **Player view safety:** a player's 3D scene is built only from what that player may see (the same filtered pieces the 2D board gets, plus a room "look" with no hidden fields). Unsprung tricks, the false wall, hidden enemies, enemy stats and hidden room conditions are never sent to, built in, or drawn on a player's device. Sonder glimpses are never tracked or shown.
- The app tracks only what the dungeon adds. The 3D map shows Bloodied and Down markers, never HP numbers, on players' devices.
- Explain each change in plain language before making it, and keep PRs small enough for Brian to review.

## Architecture

### Where it plugs in

- New folder `src/map3d/`, loaded with a dynamic `import()` so the 3D code and `three` only download when a device actually shows 3D.
- A `Map3D` React component that takes **the same props as `BattleBoard`** (`squares`, `entrance`, `door`, `areas`, `pieces`, `lighting`, `templates`, `ringWidth`, `onMove`, and so on) plus:
  - `look`: the non-secret room description used to raise the stone (seed, floor, shape, size, elevation, terrain ids that are visible, exits). Built by a pure function in `src/rules/` with a test proving it carries nothing hidden.
  - `dmExtras` (DM only): the true exit, unsprung trick squares, the false wall.
  - `events`: a list of dungeon events derived from run state (see "Sync" below).
- A 2D/3D toggle on every map screen, remembered per device (localStorage). Default to 3D when the device passes the quality probe, otherwise 2D.
- Both views render from the same pieces, so tokens, reveals and moves always agree.

### Determinism

Every device that gets the same seed and state builds the identical room: same columns, same heights, same route. Concept 2 already does this with the app's `seeded()` RNG. Keep it: no `Math.random()` in anything that shapes the room. Visual-only noise (dust, sparks, sound jitter) may use local randomness.

### Sync

The 3D map does not add its own network messages. It watches run state the app already syncs through Firestore and turns changes into animations:

- A room shift or boss shift effect already written by the DM's controls (`useShiftMap`, `planShift`) becomes the shift wave.
- A trick marked sprung becomes that trick's spring animation and cue.
- A reveal (enemy, true exit) becomes the reveal motion.
- Token moves animate between the old and new square.

- A sprung pit or other trap result is written to synced run state, so every device shows the same squares (Brian's decision). Unsprung, it stays DM-only. If this needs a Firestore rules change, add rules tests, and remember a rules deploy is part of shipping.

Anything else the 3D map needs that is not in state today is a **question for Brian**, not something to invent. Add it to state only with his OK, and only in DM-readable data unless players are meant to see it.

### Rendering (keep from the concept)

| Piece | Keep | Change for production |
| --- | --- | --- |
| Column field (`field.ts`) | One merged geometry for all columns; per-column state in `DataTexture`s read with `texelFetch`; `onBeforeCompile` on `MeshStandardMaterial`; custom depth material for shadows; `flat` per-column seed | Add the face detail, grout and vein network above; per-quality column density; keep the draw call count tiny |
| Room plan (`layout.ts`, `heights.ts`) | Square kinds, carvable blocks, Dijkstra route with `STEP_OK`, climbable tall columns | Move shape and feature parameters into data; add unit tests in `src/` |
| Shifts | The wave (`Field.wave`) with overshoot and settle; tokens ride their column | One distinct motion per shift effect kind, read from data |
| Tricks | Bespoke spring animations for 7 tricks | All 12 plus the pit, each matching its icon art |
| Tokens (`tokens.ts`) | Portrait sprites on family-colored bases, hop on move | Facing, footprint-sized bases, Bloodied and Down markers, family effects from the bible |
| Warden (`warden.ts`) | Built from hex prisms; Piston Floor uses the same field motion | Portrait-level detail (see quality bar) |
| Sound (`synth3d.ts`, `audio.ts`) | Offline-rendered bank at load; pan by screen x | Layers, variants, room reverb, loudness; recipes added to `src/moments/synth.ts`, not a copy |
| Cameras | Play (about 55°), top, low reveal; camera-side wall cutaway | Touch orbit and pinch on phones; reduced-motion turns shake off |
| Quality | High, Medium, Low with adaptive downgrade | Probe on first visit; fall back to 2D under 30 fps on Low |

## Phases

Each phase lists what must be true before it is merged. "Review shots" means the loop in the last section.

### P0. Bring-in and the 2D/3D switch

- Add `three`, `@types/three` and `d3-delaunay` (approved).
- Port `rooms.ts`, `layout.ts`, `heights.ts` and the route search into `src/map3d/` (pure TypeScript, no three.js), with vitest tests: 400 seeded rooms, every exit reachable (the concept's `tools/test-plan.ts` is the starting point).
- `Map3D` shell, lazy loaded, with the toggle on the DM board and the Table display.
- **Done when:** the toggle works on the DM screen and Table display, 2D is unchanged, `npm run build`, `npm run lint` and `npm test` pass, and the route test passes.

### P1. Stone and room fidelity

- The column field at production detail (faces, grout, veins, walls, doorways, the void), all 8 shapes, 3 sizes, elevation, terrain features, lighting rolls (including magical darkness and golden light from below), per-floor tone and the rolled flavor details.
- **Done when:** review shots R1 to R5 pass the reviewer with nothing major, each screenshot sits convincingly beside its reference art, and the Low quality version of each still reads clearly.

#### P1 decisions (Dec 6, 2026)

| Question | Decision |
| --- | --- |
| How P1 ships | Five PRs, in order: P1a, P1b, P1c, P1d, P1e (below). Each has its own branch, review loop and Final Gate, and Brian approves each merge |
| Review shots | Add `playwright` as a **dev dependency** (approved) with an `npm run review-shots` script that writes PNGs to a git-ignored folder. It must work unattended, without the app's browser pane |
| Lintel inscriptions | Short Thils prayer lines in a data file Brian edits (seeded with placeholders marked *(proposed)*), carved in a rune alphabet drawn in code, so every device shows the same letters. No font files, no image files |
| Magical darkness patches | Drawn only where the DM drops the palette's "Magical darkness" object, as on the 2D map. The lighting roll sets the room's mood; the 3D map never places patches itself |
| Palette and arena objects | Shown as their existing icon art on small bases (standees), like portrait tokens, until P4 and P7 build real models |
| Floor tone | Each floor's light and dressing from data, **plus** each room's rolled flavor details (P1e) |
| Workers | Follow the delegation protocol: tasks touching 5+ files or restructuring modules start on neon, the rest on Hydrogen. The labels below are fixed; ask Brian before switching any |

Defaults Claude chose that Brian can override:

- **Flavor details that aren't visual draw nothing.** These are sounds, smells and warmth (hymns, warm stone, voices, the tooth-aching hum, backward birdsong, rain and honey). Music and ambience stay with the table's sound system.
- **Rolled flavor props are decoration only.** They sit at seeded spots, never on a route square or a square with a piece, never block a route, stay smaller than terrain features, and keep to wall bases and column sides where they can. "Abandoned gear" must not look like Strider Remains, which is searchable terrain.
- **Echoing Chamber and Polished Floor are surface treatments, not objects.** Echoing Chamber gets fine concentric ripple lines in the stone; Polished Floor gets glossy worn pavers.
- **The Rotating Column Ring is static in P1.** Its 30° turn is motion and belongs to P3.
- **Lighting ids move into data.** `src/map3d/scene/stage.ts` currently switches on lighting ids in code. P1c moves those values into `map-3d.json`.

#### P1a. Stone surface and review tooling (`feature/3d-map-p1a-stone`)

1. **Review harness (Hydrogen).**
   - A dev-only review page plus a `window.__map3d` hook. It sets a room by seed, shape, size, elevation, lighting and floor; picks a camera preset and a quality level; and has a virtual clock (`timeScale`) for catching motion mid-frame.
   - The hook must not exist in production builds.
   - `npm run review-shots` (Playwright) renders R1 to R5 and their Low versions at fixed seeds into the git-ignored folder.
   - Freeze each shot's framing once it matches its reference art.
2. **Quality tiers (Hydrogen).**
   - High, Medium and Low settings in `map-3d.json`: pixel ratio, shadows, ambient occlusion (GTAO on High, baked neighbor AO on Low), bloom, and detail toggles.
   - Use only `three`'s own `examples/jsm` post-processing; no new packages.
3. **Column faces (neon).**
   - Per-column chamfer width, slight lean and top tilt.
   - Chipped corners, made by displacing the chamfer ring in geometry rather than with a texture.
   - Triplanar procedural banding, grit and hairline fractures, all low in contrast.
   - About ±15% tone per column, darker lower down, no two neighbors identical.
   - Remove the concept shader's sparkling gold flecks. The bible says gold "never sparkles".
4. **Grout and the gold network (neon).**
   - Dark grout between every paver.
   - Gold that lives in grout lines and in long branching fractures crossing several tops, as in `twisted-vault`. Sparse, thin and metallic.
   - A faint resting glow, plus a uniform that later phases use to flare it when the dungeon acts.
   - Gold density in data.
5. **Review loop** on R1 to R5 for the stone, then the **Final Gate**, then the PR.

#### P1b. Walls, doorways and the void (`feature/3d-map-p1b-architecture`)

1. **Walls (neon).** Stacked column ends, pilasters, stepped bases and broken tops, like `split-chamber` and `basalts-int`. Not uniform tall prisms. The camera-side cutaway stays.
2. **Doorways and lintels (Hydrogen).**
   - Arched or broken-arch openings, lintels carved with the inscription lines from data in the code-drawn rune alphabet, lit so they read from across the room.
   - To players every doorway looks the same until the true exit is revealed, then that one glows.
   - The DM sees the true exit marked from the start.
   - Pass the exit state into `Map3D` separately from the look: on the DM screen from the room, on players' screens from `roomView.trueExit`. Never add it to `RoomLook`, which must not change when things are revealed.
3. **The void (Hydrogen).** Pit and chasm walls visible a few feet down, then black, with haze deepening on the way down. The void chasm area may show faint distant specks. Contact darkness wherever stone meets stone.
4. **Review loop**, **Final Gate**, PR.

#### P1c. Light (`feature/3d-map-p1c-light`)

1. **Lighting rolls from data (Hydrogen).**
   - Dim seam-light (the veins become the main light), bright rune-light, flickering (swells and drops each round, driven by `roomView.round`), and golden light from below (floor 4 rolls of 5 or 6; light rises from cracks and shadows fall upward).
   - All values live in `map-3d.json`, replacing the id switches in `stage.ts`.
2. **Magical darkness (Hydrogen).** Sharp-edged volumes where light simply stops, at each "Magical darkness" object the DM placed. No black discs, no fog.
3. **Shafts, dust and haze (neon).**
   - Raking light shafts from above with dust drifting only inside the shafts.
   - Haze that builds with distance and with depth below the floor; the room reads as an island of light.
   - Bloom only on things that emit light.
4. **Per-floor tone (Hydrogen).** Each floor's light and scattered dressing from data, as the bible's design principle 6 describes (pilgrims' floor, expedition floor, gate floor, inverted floor, Quarantine).
5. **Review loop**, **Final Gate**, PR.

#### P1d. Terrain features and objects (`feature/3d-map-p1d-terrain`)

Every public terrain feature is modeled after its icon in `src/art/terrain/` (and `src/art/areas/` where one fits), never a stand-in. Each feature's model parameters live in data.

1. **Stone features (Hydrogen):** low columns, tall columns, broken column field (rubble that is broken columns, not boxes), fissure, hex dais, collapsed archway, dead-end alcoves, narrow catwalk, rotating column ring (static), polished floor, echoing chamber.
2. **Thils's offerings and expedition remains (Hydrogen):**
   - The shrine to Thils: wax drips, candles with flickering warm pools, pressed flowers, a brass placard and chalk.
   - Strider remains.
   - Hanging cables with sag and brackets.
3. **Energy and glass (Hydrogen):** transit rune pair (paired glowing runes), gate-glass shards (iridescent, clear at the center), pool of raw stride energy (violet-blue, crackling, never fire), inverted overgrowth (grass and vines hanging from above).
4. **Object standees (Hydrogen):** palette and arena objects as their icon art on bases sized to their footprint, on every device. The "Magical darkness" object draws as its darkness volume (from P1c), not a standee.
5. **Review loop**, **Final Gate**, PR.

#### P1e. Rolled flavor details (`feature/3d-map-p1e-flavor`)

1. **Visual flavor details from data (Hydrogen).**
   - Each visual detail in `src/data/room-flavor.json` (floors 1 to 4; floor 5 uses floor 4's) is drawn when the room rolled it (`roomView.flavor`), keyed by floor and index in `map-3d.json`.
   - Examples: wax and pressed flowers in the cracks, chalk arrows, the half-swallowed brass placard, the survey beacon, the Pale Lodge tag, abandoned gear, scratched tallies, pulsing transit runes, hanging gate-glass, Quantum Basalt veins, riveted schematic struts, static sparks, upward-folding flowers, ceiling grass with upward dew, the peeling painted meadow.
2. **Animated details (Hydrogen):** gentle loops for the flickering strider, turning shards, breathing runes and the peeling meadow. Reduced motion stops them.
3. **Final review loop** on R1 to R5 plus their Low versions against the P1 "Done when" above, then the **Final Gate**, then the PR.

P1e shipped (Dec 7, 2026) with the flavor details plus base-look fixes: bluer column sides, navy fill light, slanted pale light shafts kept off the walls, a carved rune plaque at the top of a tiered stair, re-aimed R3 and R5 framing, and pit walls that sink into navy haze while the pit floor stays dim but readable (Brian's call). The final reviewer still failed R1 to R5 on the base stone, so P1's "Done when" moves to P1f.

#### P1f. Stone fidelity rework (`feature/3d-map-p1f-stone`)

Findings from the P1e final review, worst first. Each item is one or more worker tasks with its own review.

1. **Column sides:** visible chipped and chamfered edges, low-contrast banding, ±15% tone per column, darker lower down, broken tops. Flat plank-like wall faces are the biggest "fake" signal in every shot (R3 and R5 worst).
2. **Floor pavers:** an even field of mostly six-sided pavers with dark grout, like `column-forest` and `split-chamber`, replacing today's random-polygon cells of mixed sizes.
3. **Gold network:** sparse branching gold on walls and floors in every room; in dim seam-light the seams must read as the main light (R1).
4. **Rune alphabet:** the code-drawn runes read as English capitals on lintels and the R3 plaque. Redraw the glyphs so no letter is readable. Make the plaque larger and brass-gold so it stands out from the doorway signs.
5. **Magical darkness:** sharp-edged, cool navy-black patches where light stops, not a brown tint with the tiles still showing (R5).
6. **R2 chasm and bridge:** one clean straight trench without floating islands, a walled bridge with column-end posts, and visible rune glow in bright rune-light.
7. **R4 pit:** a broken hex rim instead of a square edge, and a stronger haze on the far wall.
8. **R5 shrine and floor:** a richer shrine (stacked offering stones, flowers, wax, floor prayer strokes), a darker, glossier floor, and thinner, quieter grid lines.
9. **Framing:** crop the dark rubble outside the room in R1, R2 and R4.
10. **Review loop** until R1 to R5 pass with nothing major (5 rounds at most), then the **Final Gate**, then the PR.

### P2. Tokens, moves and the player view

- Portrait tokens with family effects, Bloodied and Down markers, footprint sizes, summons, honor glows.
- Drag to move on desktop and touch, saving on drop through the existing `onMove`.
- Player view on phones, fed only player-visible data.
- **Done when:** a player and the DM see the same moves live; a test proves the player scene contains no hidden ids; the phone layout works held upright.

### P3. Shifts and tricks

- All 15 shift effect kinds (`chasms`, `conveyor`, `eclipse`, `gravity`, `halves`, `highlight`, `march`, `mirror`, `orbit`, `place`, `push`, `rotate`, `sections`, `tilt`, `tracks`) and the room shift wave.
- All 12 room tricks (`snap-pillar`, `static-vent`, `shatter-step`, `crushing-columns`, `ricochet-monolith`, `magnetic-floor`, `gate-shear`, `stride-vent`, `gravity-inversion-tile`, `unseen-aperture`, `looping-corridor`, `memory-drain`) plus the pit, each with its own motion from the bible's trick table.
- Motion parameters live in a data file (for example `src/data/map-3d.json`), checked by `npm run check-data`.
- **Done when:** every kind and trick plays from a real state change on every connected device, routes stay open after every shift, and the R1 shift frame and R4 trap frame pass review.

### P4. Boss arenas

- The Tessellated Warden first: arena, Piston Floor, Columnar Slam, Bloodied phase change with the one-time reveal, rune hum and lens.
- Then the other 3D-suited bosses and Wardstones in the bible's order. Bosses that stay portraits get their arena objects in 3D.
- **Done when:** R6 and R7 pass review, and the Warden beside its portrait reads as the same creature with more depth.

### P5. Production sound

- The cue list below, layered, varied, placed and normalized, added to `src/moments/synth.ts` and keyed in `src/data/sound-cues.json` and `moment-theme.json` like every other cue (so a recorded MP3 can replace any of them, and "No TV tonight" routing still works).
- **Done when:** Brian has listened on the laptop, the Table display speakers and a phone, and signed off. Synth code cannot be judged by screenshots; this phase needs his ears.

### P6. Performance and devices

- Measure on Brian's laptop (RTX 5090), the Table display, and at least one real phone. Targets from the bible: 60 fps High on the laptop and Table, 30 fps or better on phones at Low or Medium, otherwise 2D.
- Room ready to play within a few seconds of opening. The sound bank renders without blocking the first frame.
- **Done when:** the numbers are recorded in this doc and the adaptive fallback has been seen working on a weak device.

### P7. Polish and the remaining creatures

- Wardstones, Gate-Glass Golem, Glass Hydra, Choir pipes, Lattice Spinner, Stride Core and the Gatewright's portals, each only if it beats its portrait.

## Sound design

Cue keys follow `src/data/sound-cues.json` (camelCase). Existing keys keep their names (`shift`, `trap`, `roomOpen`, `bossReveal`, `bossPhase2`); new keys are added to the data with a routing (`table`, `tableAndOwn`, `own`) and a group. Every cue has lead, body and tail.

| Event | Lead | Body | Tail |
| --- | --- | --- | --- |
| Room shift (`shift`) | Deep thud as the first column breaks free | Rolling grind that travels with the wave across the stereo field | Staggered clacks as columns lock, dust hiss, a low gold chime when the room settles |
| Column rise / sink | Stone scrape onset | Pitch-rising (or falling) grind sized to the column | A seat clack; rising ones get a small overshoot knock |
| Pit (`trap`) | Sharp crack | Tiles shudder, then a falling rush into the void | Debris trickling far below, fading to nothing |
| Snap-Pillar | Hairline crack ping | Fast upward grind | Heavy clack and a ringing stone tone |
| Static Vent | Electric snap | Crackling arc bed with random discharges | Ozone fizz and fading hum |
| Shatter-Step | Glassy crack | Burst of stone fragments | Shards settling and tinkling |
| Crushing Columns | Twin scrapes from both sides | Converging grind | Massive slam with sub weight, dust fall |
| Ricochet Monolith | Crystal charge whine | Bolt zap with a ping on each bounce, panned to each hit | Crystal ring |
| Magnetic Floor | Lodestone thrum | Pulsing low hum with metal scrapes dragging inward | Click of metal snapping to stone |
| Gate Shear | Tearing shear | Violet stride-energy roar | Shimmering hiss along the chasm |
| Stride Vent | Pressure build | Blinding burst | Ringing, muffled ears effect |
| Gravity Inversion Tile | Rune chime | Reversed whoosh | Soft thud from above |
| Unseen Aperture | Wet click from nowhere | Jaw snap | Stone grinding shut |
| Looping Corridor | Wall ripple shimmer | Phase sweep | Reappearance pop on the far side, panned |
| Memory Drain | Faint stone creak | Weeping trickle | Sighing, fading choir-like tone (synth, not music) |
| Warden Piston Floor | Hydraulic stone groan | Sections rising and falling, each its own grind | Gold chimes as sections lock |
| Warden Columnar Slam | Wind-up groan | Impact with sub boom | Rubble rain and floor rumble |
| Warden Bloodied | Lens crack | Rune hum swelling | Meadow-light chime, uneven bell harmonics |
| Door reveal / true exit | Soft rune click | Warm rising glow tone | Gold bell tail |
| Enemy reveal | Spectral breath | Family-specific shimmer (Gate-Born sweep, Lost fade-in) | Short echo |
| Token move | Light stone step (3+ variants) | None | Tiny dust tick |

## Known issues from the concept reviews

Fix these when the matching phase touches the code:

- The Warden reads blocky from the play camera (needs many thin columns and finer rune bands).
- Tokens clip into stair treads from the low camera (seat tokens on the tread top, not the column center).
- A single mid-shift frame is subtle; the wave needs more height contrast, dust and vein flare at its front.
- Column faces are flat and identical in tone; gold lives only on chamfers instead of in grout and fractures.
- Walls are uniform prisms; doorways are plain gaps with a glow plane.
- Magical darkness is a black disc plus shader darkening; it needs sharp-edged volumes where light simply stops.
- Sound is untested by ear, and real performance is unmeasured (the build machine renders in software).

## Review shots and the reviewer loop

The bible's "Review shots" and "Targets and the reviewer loop" sections define the shots (R1 to R7, the R1 shift frame, the R4 trap frame and the Low quality versions). Concept 2 has a `window.__c2` debug hook and `tools/review.py` that render them with Playwright; production should expose the same kind of dev-only hook (stripped from production builds) so the loop can run.

Each round:

1. Render the shots at their fixed seeds.
2. Give a **separate** reviewer agent, which has not seen the code, only `docs/3d-art-bible.md`, the reference images from `src/art/`, and the new renders. Prompt:

   > You are reviewing renders of a 3D battle map against an art bible and reference paintings. You have not seen the code. For each shot, compare it with its reference images and list what looks fake, off-palette, unreadable or simplified compared with the art, worst first. Be specific about where in the frame. Say which shots are close to showable. Do not suggest code.

3. Fix the top problems, render again. Stop after 5 rounds, or when a round finds nothing major.

Software rendering is slow, so the hook needs a virtual clock (`timeScale`) to catch motion mid-frame. Speed is measured only on real devices (P6).

## Answered questions (Dec 6, 2026)

1. **Dependencies:** OK to add `three`, `@types/three` and `d3-delaunay`. No other new packages without asking.
2. **Pit and other trap results:** every device shows the same thing. Once a pit opens (or any trick leaves a result on the map), its squares go into synced run state that every device reads, and every device builds the identical result from it. Before it springs, it stays DM-only like any unsprung trick.
3. **Where shift and trap sounds play:** on the Table display when it is active; when the DM selects "No TV tonight", on each player's device instead. This is the existing `table` routing in `src/data/sound-cues.json`, so new map cues for shifts and traps use `table`.
