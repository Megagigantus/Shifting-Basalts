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

P1f status (Dec 7, 2026): six review rounds, tests, lint, data check and build all pass. R2 passes with minor notes. Five problems came back in every round, and value tuning could not fix them because they are shapes, not colors. They move to P1g.

#### P1g. Stone geometry (`feature/3d-map-p1g-geometry`)

**Why this phase.** Every reviewer in P1f rounds 1 to 6 flagged the same five things:

1. Wall faces and stair tier faces look like wooden plank fencing.
2. In dim seam-light the floor shows almost no gold, so the veins are not the main light.
3. The R2 chasm is a flat black cut-out from above.
4. The R4 20 ft pit looks shallow, its rim looks like a neat brick curb, and its back edge merges into the columns behind it.
5. Obstacle cluster tops look like loose, tilted rubble plates.

**Root causes found in the code:**

- **Planks.** Each column is one prism from its top to the ground (`buildGeometry` in `src/map3d/scene/field.ts`). Tier faces are the clipped sides of 0.5-wide floor pavers, 2 squares tall, all cut on one straight seam, so they come out as tall, equal, flat boards. The cross joints (`faces.sideJoints`) are only painted lines, so the outline never breaks.
- **Floor gold.** Top veins are drawn `gold.width` 0.006 squares wide, under one pixel at review-shot scale. Side veins have their own wider path, so gold only shows on column sides. The grout is the dark chamfer band (`groutF`), and no gold ever goes into it.
- **Chasm and pit.** Their walls are vertical, so a top-down camera cannot see them. The stepped ledges (`void.chasmRim`, `void.dropRim`) used two or three flat levels with gaps, which read as loose blocks or a stairwell.
- **Cluster tops.** Block columns use the same random `topTilt`, `brokenTopChance` and `lean` as wall columns. Their heights take one of three `clusterSteps` at random per column, so neighbours do not form steps.

**Fixed rules for every task** (from earlier decisions):

- The game grid is 5 ft squares. Pits, chasms, bridges and tiers follow whole squares, and the faint 5 ft grid stays on walkable floor.
- Walkable squares stay flat. The test "keeps plain walkable floor cells readable within 0.1 of s.h" in `src/map3d/plan/heights.test.ts` must keep passing unchanged.
- Nothing may block a route. The route tests must pass.
- Runes must not be readable.
- `Math.sin`, `Math.cos` and `Math.atan2` are banned in `faces.ts`, `field.ts` and `heights.ts` (the existing test checks this).
- All look values go in `src/data/map-3d.json`, marked *(proposed)* in the `_note`, and are validated in `scripts/check-data.ts`.
- Joint and drum positions are measured **down from the column top**, so they move with the column during shifts (P3).
- Low quality must still read clearly. Any new geometry has a cap in `quality.tiers`.
- Bump the field shader cache key whenever the shader changes.
- Files have mixed CRLF and LF line endings, so the orchestrator edits with the Edit tool. Worker specs are passed from a scratchpad file.

**Tasks, in order.** Each task is one worker call with its own checkpoint and review. The worker labels are fixed. Claude asks Brian before switching any of them.

1. **Column drums, the plan side (Hydrogen).**
   - Files: `src/map3d/plan/faces.ts`, `src/map3d/plan/faces.test.ts`, `src/data/map-3d.json`, `scripts/check-data.ts`.
   - Each column gets a list of drums: real breaks in its side at depths below the top. Each break has its own small inset (the drum below is slightly narrower or offset) and a notch height.
   - Counts differ by column kind: wall columns get the most, tier-face (walkable) columns some, block columns a few, outside columns none.
   - Walkable columns keep their **top drum at the full footprint**, so the walkable top and its outline do not change.
   - New data key `faces.drums`: `count` per kind, `depth` range, `minLength`, `inset` range, `shift`, `notch`.
   - Tests: deterministic per seed; no drum shorter than `minLength`; walkable top drum inset is 0; outside columns get none; no banned trig.
2. **Column drums, the geometry (neon: shader-heavy rewrite of the side build in a 1,150-line file).**
   - Files: `src/map3d/scene/field.ts`, its tests, `src/data/map-3d.json` (the `quality.tiers` drum cap).
   - Build each drum as its own side band, with a small chamfered notch at each break, so the column outline steps in and out. The existing side attributes (`aSide`, `aFace`, tone, wear) carry through, so the stone shading still works.
   - Painted `sideJoints` lines are dropped where a real break exists.
   - Low quality caps drums per column (`quality.tiers.*.maxDrums`).
   - Tests: the vertex count grows as expected and stays under a per-room budget; walkable top vertices sit exactly where they did before; breaks follow the top when heights change.
   - **Checkpoint for Brian:** after this task Claude renders R3 and R5 and shows them before going on, since this is the biggest change.
3. **Wall face variety (Hydrogen).**
   - Files: `src/map3d/plan/lattice.ts`, `src/map3d/plan/heights.ts` (`wallHeight`), their tests, data, `check-data.ts`.
   - Mixed column widths in wall squares: occasional wide columns among narrow ones (`lattice.wallBundles`: `chance`, `across` range).
   - Stepped crowns: groups of 2 to 4 neighbouring wall columns share a broken top level, so wall tops form steps instead of a picket line (`walls.crownGroup`, `walls.crownSteps`).
   - Tests: wall column widths spread at least the data range; no more than N neighbours in a row within a small height of each other; route tests unchanged.
   - **Done when (tasks 1 to 3):** no reviewer calls the R1 back wall, the R3 tier faces or the R5 hall walls planks, boards or fencing, in the normal or Low shots.
4. **Cluster tops as column ends (Hydrogen).**
   - Files: `src/map3d/plan/faces.ts`, `src/map3d/plan/heights.ts` (block case), their tests, data, `check-data.ts`.
   - Block columns get their own face values in `faces.block`: near-zero `topTilt` and `lean`, a wider, clearly visible `chamfer` and `chamferDrop`, and a low `brokenTopChance` with one clean break plane.
   - Heights step up toward the middle of each obstacle cluster in whole `clusterSteps` levels, with neighbours sharing a level in small groups (`heights.clusterGroup`), replacing the per-column random pick.
   - Tests: block top tilt and lean at or under the data maximum; every block height is one of the step levels; neighbouring blocks differ by at most one step; the "no seams between plain blocks" test still passes.
   - **Done when:** R1 and R4 reviewers describe the obstacle clusters as level, chamfered hex column ends at stepped heights, not rubble or plates.
5. **Floor gold, the plan side (Hydrogen).**
   - Files: `src/map3d/plan/veins.ts`, `src/map3d/plan/veins.test.ts`, data, `check-data.ts`.
   - A floor network: connected runs of shared paver edges on walkable squares become **grout gold**. Each run is a chain of edges that branches now and then, crossing several squares, as in `twisted-vault`. The network outputs a list of (cell, edge) pairs.
   - Hairline cracks across tops stay, but more of the total gold length is on the floor.
   - New data key `gold.floor`: `runsPer100`, `runLength`, `branchChance`, `minFloorShare` (the share of all gold length that lies on walkable floor).
   - Tests: deterministic; every grout-gold edge is a real shared edge between two walkable cells; the floor share meets `minFloorShare` in R1, R3 and R4 rooms; no run crosses into a void, pit or wall square.
6. **Floor gold, the shader (neon: shader work in `field.ts`).**
   - Files: `src/map3d/scene/field.ts`, its tests, data.
   - The marked edges get a per-vertex attribute on the chamfer ring. The grout band along those edges turns gold and glows: metallic and dull at rest, and the main light in dim seam-light (`gold.groutGlow`, `gold.groutWidth`).
   - Top hairlines get a minimum on-screen width (`gold.minPixelWidth`) so they never drop below a pixel.
   - Gold still never sparkles, and the flare uniform still lifts it when the dungeon acts. Low quality keeps grout gold, since it costs no extra geometry.
   - Tests: the shader compiles at every quality tier; the attribute exists only on chamfer vertices; the new data keys validate.
   - **Done when:** in R1, R3 and R4 (normal and Low) the floor shows branching gold in the grout that the reviewer names as the main light in dim seam-light.
7. **Chasm walls you can see from above (Hydrogen).**
   - Files: `src/map3d/plan/heights.ts` (void case), `src/map3d/plan/lattice.ts` (finer cells in the band), `heights.test.ts`, data, `check-data.ts`.
   - Inside each chasm edge, a narrow band of void columns whose tops fall away smoothly and steeply with distance from the edge, with no gaps and no flat ledges. From above this reads as the upper wall face of column ends sinking into the dark, then the existing haze takes over at `void.fadeDepth`.
   - Smaller cells in the band so the descent looks continuous.
   - Data: `void.chasmWall` (`width`, `topDrop`, `bottomDrop`, `curve`, `jitter`, `across`). `void.chasmRim` and `void.rim.voidLedges` are removed once this passes.
   - Tests: band heights fall steadily with distance, within jitter; every band column is below the walkable floor by at least `topDrop`; walkable squares and the bridge are unchanged; route tests pass.
   - **Done when:** the R2 top view shows each long chasm edge as a visible wall face fading into black, not a flat cut-out, and R2 still passes overall.
8. **Pit depth and rim (Hydrogen; reuses task 7's band).**
   - Files: `src/map3d/plan/heights.ts` (drop case, `dropLedge`, `dropLip`), `heights.test.ts`, `src/map3d/scene/field.ts` (pit haze values only), data, `check-data.ts`.
   - Replace the stepped `dropRim` ledges with the same steep falling band (`void.dropWall`), so the pit reads 20 ft deep, not like a stairwell. The pit floor inside `clearRadius` stays flat and dim but readable (Brian's call: navy haze walls, dim floor).
   - **Broken hex rim:** the pit-side halves of the hex pavers clipped at the pit edge stay up at rim height in a ragged run, so the edge outline is a broken hex line, not a straight curb. This sits inside the pit square, not on walkable floor (decision 1 below).
   - Lighten the haze slightly at the top of the far pit wall, with a dark contact line under the rim (`void.pitWallTopTone`), so the back edge separates from the cluster behind it.
   - Tests: the pit floor centre is flat at pit depth; rim pieces never sit on a walkable square; walkable rim squares still pass the flat test; route tests pass.
   - **Done when:** the R4 reviewer reads a deep pit with a broken hex rim, and the back edge separates from the columns behind it.
9. **Edge pavers without slivers (Hydrogen).**
   - Files: `src/map3d/plan/lattice.ts`, `lattice.test.ts`, data, `check-data.ts`.
   - Along each straight height seam on walkable floor, seed a row of paver centres half a paver from the seam, so edge pavers are near-whole hexes with one straight side, not rows of thin rectangles.
   - Clipped pieces below `pavers.minEdgeShare` of a full paver merge into their neighbour on the same side.
   - Tests: no walkable piece narrower than the data minimum; the grid and seams are unchanged.
10. **Stair treads readable at the low camera (Hydrogen).**
    - Files: `src/map3d/plan/faces.ts`, `src/map3d/scene/stage.ts`, their tests, data, `check-data.ts`.
    - Tread columns get a wider, lighter front nosing chamfer that catches light (`faces.treadNosing`), plus a weak stair fill light per lighting roll (`lighting.*.stairFill`).
    - Tests: tread nosing only on stair cells; tread tops still flat; lighting values come from data.
    - **Done when:** R3 and R3 Low treads read as separate steps.
11. **Review loop** on R1 to R5 and their Low versions, from `npm run review-shots -- --gpu`.
    - Each round, **two** separate reviewer agents. Neither has seen the code. Each gets only `docs/3d-art-bible.md`, the `src/art/` references and the renders, with the standard prompt (last section of this plan).
    - Fix only what both reviewers raise. Problems raised by one reviewer only are logged and fixed only if they come back the next round. This damps the round-to-round flips seen in P1f (darkness, R1, R2).
    - Fixes go through the normal workflow (spec, worker, review). Stop after 5 rounds or when a round finds nothing major.
12. **Final Gate**, then the PR. Brian approves the merge.

**P1g decisions (Brian, Dec 8, 2026):** plan approved as written.

1. **Pit edge band:** yes. The outer quarter-square of each pit square becomes broken rim and steep wall; tokens that fall in land on the flat centre.
2. **Tier faces:** drums only. Tier edges never zigzag into the higher square.
3. **Branches:** the P1f PR opens now, and P1g builds on top of it with its own PR.
4. **Review loop:** two independent reviewers per round; fix only what both raise.

**P1g status (Dec 8, 2026):** tasks 1 to 10 done, three review rounds run, Final Gate passed (1190 tests, lint, data check and build all clean).

- Done: column drums and tier faces, pit edge band, paver seams with no slivers at height edges, stair tread nosing and a stair fill light, floor grout gold as short single runs (no loops, no gold in pits or chasms), clean chasm trench edge, softer wall and crack gold, aged paper props.
- No review round produced a shot both reviewers called showable. R2 came closest.
- The R2 review camera is rotated; the split chamber itself runs north to south with the entry east, as the bible says.

**Next phase (stone look, carried over from P1g reviews).** Both reviewers raised these in round 3:

1. Walls and obstacle clusters read as boxes: no side detail, no breakup along their faces.
2. R4 cluster gold looks neon.
3. Light is murky: no raking shadows or light shafts.
4. Floor tone is too even across a room.
5. R3: cube-like stair, small plaque, cream ledges (lit tier tops).
6. R5 shrine and its walls look plain.
7. R2 outer walls splay outward; rune labels look like stickers.
8. The pit still reads square. This follows Brian's pit design, so change it only if Brian asks.

### P2. Tokens, moves and the player view

- Portrait tokens with family effects, Bloodied and Down markers, footprint sizes, summons, honor glows.
- Drag to move on desktop and touch, saving on drop through the existing `onMove`.
- Player view on phones, fed only player-visible data.
- **Done when:** a player and the DM see the same moves live; a test proves the player scene contains no hidden ids; the phone layout works held upright.

#### P2 decisions (Brian, Dec 8, 2026)

| Question | Decision |
| --- | --- |
| Starting P2 before P1 passes | Yes. P1's stone-look items (listed under P1g) wait for a later pass |
| Dev flag | Stays on for everyone, phones included. Players' phones show the 2D/3D switch only when opened with `?map3d=1` |
| DM extras | On the DM's 3D map only: hidden (unrevealed) tokens drawn as faded, see-through ghosts, and a thin HP ring on enemy bases like the 2D rim. Never in any player or Table scene |
| Spell area templates | Drawn and draggable in 3D in P2 (circle, cone, line, cube), saving through the existing `onTemplateMove` |
| Camera | Play and Top buttons, turn the view in 90° steps, wheel and pinch zoom. Never below about 30°. Limits live in `map-3d.json` |

**Defaults (not asked):** moving works like the 2D board: drag, tap to select then tap a square, and arrow keys, with the same `movable` rules and the same `onMove` saves. Both views draw from the same `BoardPiece` list, so they always agree. Tunables (base sizes, family colors and effects, marker looks, camera limits) live in `map-3d.json` and are checked by `check-data`.

#### P2 tasks (`feature/3d-map-p2-tokens`)

1. **Portrait tokens (Hydrogen):** each player, summon, enemy and boss piece stands as its portrait card on a round base sized to its footprint (Tiny 0.5, Medium 1, Large 2, Huge 3, Gargantuan 4 squares), riding the top of the column it stands on and turning to face the camera. The viewer's own token gets the gold outline, honor glows match the 2D classes, and Bloodied and Down show as markers, never numbers. Pieces with no art show their fallback initials.
2. **Family colors and effects (Hydrogen):** the base glows in the creature's family color, and each family carries its effect from the art bible (The Lost faded and slipping, Absorbed Echoes pale with gold rune light, Gate-Born blue-violet light on nearby stone, Mazework shimmer with the Wrong-Turn Stalker as an outline only, Inverted Paradise warm light and petals). Reduced motion stops the motion. Family comes from public enemy data, never from stats.
3. **DM extras and the leak test (Hydrogen):** DM-only ghosts for hidden pieces and the HP ring. A test builds the token scene inputs from the player and Table paths and proves no hidden id, hidden piece or HP value is present.
4. **Picking and moving (Hydrogen):** raycast from pointer to square, drag on desktop and touch, tap then tap, arrow keys, the same rules and saves as 2D. Camera gestures never start a token drag by accident.
5. **Camera controls (Hydrogen):** 90° turns, wheel and pinch zoom with clamps from data, and a phone held upright pulls back to fit the whole room.
6. **Spell area templates (Hydrogen):** the four shapes drawn as glowing outlines on the column tops, draggable, saving through `onTemplateMove`.
7. **Players' phones (Hydrogen):** `PlayerBattleMap` offers the switch on players' own interactive maps too (behind the flag), and the layout works held upright.
8. **Live check:** the DM and a player in two browsers on the `local` emulator see the same moves; then a review round with tokens in shot, the **Final Gate** and the PR.

### P3. Shifts and tricks

- All 15 shift effect kinds (`chasms`, `conveyor`, `eclipse`, `gravity`, `halves`, `highlight`, `march`, `mirror`, `orbit`, `place`, `push`, `rotate`, `sections`, `tilt`, `tracks`) and the room shift wave.
- All 12 room tricks (`snap-pillar`, `static-vent`, `shatter-step`, `crushing-columns`, `ricochet-monolith`, `magnetic-floor`, `gate-shear`, `stride-vent`, `gravity-inversion-tile`, `unseen-aperture`, `looping-corridor`, `memory-drain`) plus the pit, each with its own motion from the bible's trick table.
- Motion parameters live in a data file (for example `src/data/map-3d.json`), checked by `npm run check-data`.
- **Carried over from P2 (polish):**
  - Spell template fill looks jagged where it drapes over column sides; smooth it.
  - Spell template fill draws over tokens; tokens should stay on top and readable.
  - Phone framing: frame the room a little tighter in Play view on phones held upright, without cutting off any square.
  - Zone outlines (task 6a): where two chasm areas cross, each outline runs across the other trench; break outlines over hole squares.
  - Gate Shear trench (task 9a): its 1x1 chasm areas each draw their own outline, so the trench shows a row of boxes; merge touching areas of the same kind into one outline.
  - Flat pieces on the stone (trick tiles, rune rings, floor decals, zones) are briefly covered while unchanged columns heave during a shift; make them ride their columns like tokens.
- **Done when:** every kind and trick plays from a real state change on every connected device, routes stay open after every shift, and the R1 shift frame and R4 trap frame pass review.

#### What exists today (Dec 8, 2026)

- Shift effects are boss-only: `ShiftEffect` in `src/rules/battleMap.ts`, data in `src/data/arenas.json`, applied by `planShift` (`src/rules/shiftEffects.ts`) through `useShiftMap`. Applying one only replaces the map; nothing tells other devices which kind ran, and a repeat of the same shift leaves no trace.
- Tricks are `{id, revealed}` in `room.tricks` with a 1x1 `trick:<id>` piece. The DM's single "Spring / reveal" button only toggles `revealed`. There is no `sprung` flag and nowhere to keep a trap result. The pit is not a trick: it is an arena area (the Warden's sections outcome).
- The 3D map rebuilds the whole room on any look change (`stage.setRoom`), draws no tricks, and `ColumnField` can only `snap` heights. Concept 2's `field.ts` has the wave, drop and shake to port.
- The 3D planner (`src/map3d/plan/layout.ts`) raises stone only from terrain and objects in `look.structure`; it ignores `look.areas`. Arena areas such as the Warden's raised sections and pits, Reliquary chasms and the Gate Shear line change no column today. Tasks 4 to 6 and 9 must turn the area kinds that change height (`raised`, `pit`, `chasm`) into plan heights before their motions can show.

#### P3 decisions (Brian, Dec 8, 2026)

| Question | Decision |
| --- | --- |
| How devices know a shift happened | The DM's device writes a small public **shift stamp** with each applied shift (a counter, the boss and the shift kind) into the room view. Every device plays that kind's motion, repeats included. No Firestore rules change |
| Spring and Show | **Spring** adds to a per-trick counter every device watches, so the motion replays each time the trick fires. **Show** reveals with no motion. Both reveal the trick to players |
| Gate Shear's chasm | A straight 5 ft line through the trick's square, wall to wall, in a direction the app rolls (N-S, E-W or a diagonal); the DM can change it before confirming. It stays on the synced map until the room ends or a shift closes it |
| Restless Stone in ordinary rooms | Unchanged: no map moves. P3 animates only shifts that change the map (boss arenas) |

**Defaults (not asked):** unsprung tricks stay DM-only exactly as now; the player and Table scenes get a trick only once it is revealed, and the leak test grows to cover the stamp and spring counters. Motion recipes (wave speed, overshoot, dust, flare, per-kind and per-trick styles) live in `map-3d.json` under `shifts` and `tricks` and are checked by `check-data`. Reduced motion plays each change as a short settle with no shake. The existing `shift` and `trap` cues fire from the stamp and the spring counter; the designed per-trick cues stay in P5.

#### P3 tasks (`feature/3d-map-p3-shifts`)

1. **State: shift stamp, Spring and Show (Hydrogen):** add the stamp to the room view when `useShiftMap` applies a shift; split the DM's trick button into Spring (counter) and Show; Gate Shear's rolled line with a DM picker, kept as synced squares. Rules tests prove players still never see an unrevealed trick. Sound cues fire from the stamp and counter.
2. **Column motion API (Hydrogen):** port Concept 2's per-column animation into `ColumnField`: `wave` from an origin with delay by distance, rising overshoot and sinking ease, `drop` for pits, `shake`, an on-land hook, and a snap path for reduced motion. Unit tests on the timing math.
3. **Animate instead of rebuild (neon):** when only heights, areas or objects change, the Stage animates from the old room to the new one with the column API instead of `setRoom`; tokens ride their columns; dust from the seams, gold veins flare, a small shake. This is the generic shift wave every kind builds on.
4. **Shift kinds, part 1 (Hydrogen):** data-keyed motions for `conveyor`, `march`, `mirror`, `push`, `tilt`.
5. **Shift kinds, part 2 (Hydrogen):** `rotate`, `gravity`, `sections` (the Warden's Piston Floor, including the pit drop), `tracks`, `orbit`.
6. **Rule zones, then shift kinds part 3 (Hydrogen, two tasks):** 6a draws the public map areas (meadow, stone, zenith, umbra, mirror, tracks, portals and the rest) on the column tops with the 2D colours and pictures, fading in after a shift (Brian, Dec 8: zones first, since halves, eclipse and highlight change only zones). 6b adds the motions for `chasms`, `halves`, `eclipse`, `highlight`, `place`.
7. **Trick pieces in 3D (Hydrogen):** each trick lies on its square as its octagon icon tile (`src/art/tricks/`) with a thin gold rim; the DM sees unrevealed ones as faint ghosts; a sprung trick dims with a violet rim. Each trick's lasting result (column shot up, glowing fissure and so on) comes with its spring motion in tasks 8 and 9. Also done here (Brian, Dec 8): pit areas get the chasm's broken rim and column walls.
8. **Trick springs, part 1 (Hydrogen, two tasks):** 8a builds the spring framework (each new spring count plays once on every device; the trick's lasting result stays standing while sprung) with Snap-Pillar, Shatter-Step and Crushing Columns; 8b adds Static Vent, Ricochet Monolith and Magnetic Floor.
9. **Trick springs, part 2 (Hydrogen, two tasks):** 9a: Gate Shear (the chasm line shudders and drops outward from the trick, a trench of violet-blue stride energy), Stride Vent, Gravity Inversion Tile. 9b: Unseen Aperture, Looping Corridor, Memory Drain.
10. **P2 polish (Hydrogen, split into five):** 10a smooth template fill on column tops with tokens drawn above it; 10b tighter phone framing in Play view (fit by projection, centred vertically); 10c zone outlines merge touching areas of the same kind and break across chasm holes; 10d-1 props, trick tiles and trick results ride their columns during shifts; 10d-2 zone and template overlays ride columns in the shader, and outlines stay off walls, blocks and door jambs.
11. **Review and ship:** reviewer round 1 fixes (Dec 8): dust now spills from seams as columns start moving (rising and sinking), the gold flare stays on column rims instead of washing whole tops, softer violet rims on sprung tricks, a bigger violet Static Vent, and Crushing Columns built from stacked drums. Rounds 2 to 4: stone-grey soft dust with ordinary alpha blending, flush four-column crushing rows with foot dust and per-column tint and height, and the R1 frame taken at 1.6 s (the pit shudders for 0.5 s before it drops, so 0.75 s showed nothing falling). Round 4 had no shared major finding. Carried to P7 polish: crushing columns could use the floor columns' own material and chamfer highlight; Static Vent could light the nearby stone and draw its rim on the square's edges; the pit's broken-rim cells read as loose cubes mid-drop from the top camera; the risen 2x2 could use ragged edges. Then review-tool shots of the R1 shift frame and the R4 trap frame with the virtual clock, reviewer rounds, a live check with the DM and a player in two browsers on the `local` emulator (every kind and trick plays on both), the **Final Gate** and the PR.

### P4. Boss arenas

- The Tessellated Warden first: arena, Piston Floor, Columnar Slam, Bloodied phase change with the one-time reveal, rune hum and lens.
- Then the other 3D-suited bosses and Wardstones in the bible's order. Bosses that stay portraits get their arena objects in 3D.
- **Done when:** R6 and R7 pass review, and the Warden beside its portrait reads as the same creature with more depth.

#### P4 decisions (Brian, Dec 8, 2026)

| Question | Decision |
| --- | --- |
| Scope | The Tessellated Warden built in 3D, plus all 15 boss arenas playing well in 3D: portrait bosses, arena objects, phase 2 swaps and Kaelen and Vyr's form swaps. The other built creatures (Wardstones, Golem, Hydra, Choir, Spinner, Stride Core, the Gatewright's portals) stay in P7 |
| Columnar Slam | A DM **Raise pillar** action on a square: a 5 ft pillar column surges up there on every device, with dust. The DM moves the pushed token by hand, as now. The pillar is ordinary synced map state, so 2D shows it too |
| The cracked lens | Shows a crop of the meadow from the Warden's own portrait art behind cracked glass, so it reads as the same creature |

**Defaults (not asked):** Piston Floor reuses P3's `sections` motion. The Bloodied lens flare and phase changes fire from the existing boss Bloodied state (automatic, plus the DM's button) and the existing one-time phase reveal, so every device plays them once. The Warden's look and motion values (column counts, rune band glow, lens crop, idle sway, slam rise) live in `map-3d.json` and are checked by `check-data`. The rune hum sound stays in P5; P4 does the rune pulse you can see. Players never learn the Warden's HP; Bloodied shows as on every token.

#### P4 tasks (`feature/3d-map-p4-arenas`)

1. **Raise pillar (Hydrogen):** a synced DM action that adds a 5 ft pillar on a chosen square in the Warden's arena (shown on 2D and 3D), and a 3D rise with overshoot, dust and a vein flare, using P3's column motion. Rules and leak tests updated.
2. **The Warden, body (neon):** an assembly of hex columns from the stone's own material in the Warden's silhouette, matching its portrait, standing on its 2 × 2 footprint in place of the portrait card, with an idle sway. Falls back to the portrait card on Low quality if it can't hold the frame rate.
3. **The Warden, runes and lens (Hydrogen):** gold-veined transit rune bands in the Archive script from P1 that pulse slowly, and the cracked chest lens showing the portrait's meadow crop.
4. **The Warden, moves and Bloodied (Hydrogen):** Columnar Slam and Magnetic Pull read as short body motions when the DM uses the matching cue, Piston Floor plays with the body bracing, and at Bloodied the lens flares once on every device and its cracks widen.
5. **Arena pass, part 1 (Hydrogen):** go through the first half of the 15 arenas in 3D: portrait boss tokens at the right size and spot (including hovering and wall-fused bosses), arena objects as standees or existing props, and their areas, shifts and Bloodied effects playing.
6. **Arena pass, part 2 (Hydrogen):** the second half, plus phase 2 swaps (for example the Sun-Eater's Husk crater arena) and Kaelen and Vyr's form swaps on the DM's command.
7. **Review and ship:** review shots R6 (boss arena) and R7 (the Warden top-down with Piston Floor sections up and down) judged against the reference art and the Warden's portrait, reviewer rounds, a live check with the DM and a player in two browsers on the `local` emulator, the **Final Gate** and the PR.

#### P4 progress (Dec 9, 2026)

- Tasks 1 to 6 built and committed, then five review rounds (two reviewers each, fixing only what both raised). The rounds added the Husk's painted stone ring, boulders, antler roots and braziers, a soft gold boss light shaft, seam-following gold veins, a lit base under wall-fused bosses, raised-section edge glow and shadow, and the Warden's charcoal body with wide gold rune bands and a larger lens.
- **Top view:** Brian chose to show the Warden's portrait card in the top camera; the built body shows in the play camera.
- **Live check passed** (DM on `localhost`, player on `[::1]`, `local` emulator): Raise Pillar, Columnar Slam, Magnetic Pull and Piston Floor reached the player through the shift stamp; Bloodied showed on the player's token with no HP numbers; the player could not read the DM-only room; the Sun-Eater's Husk swapped to its crater arena and phase 2 portrait at Bloodied.
- **R6 and R7 did not pass after the five rounds.** Brian chose to carry the leftovers to P7 (below) and finish P4.

### P5. Production sound

- The cue list below, layered, varied, placed and normalized, added to `src/moments/synth.ts` and keyed in `src/data/sound-cues.json` and `moment-theme.json` like every other cue (so a recorded MP3 can replace any of them, and "No TV tonight" routing still works).
- **Done when:** Brian has listened on the laptop, the Table display speakers and a phone, and signed off. Synth code cannot be judged by screenshots; this phase needs his ears.

#### P5 decisions (Brian, Dec 9, 2026)

| Question | Decision |
| --- | --- |
| Sound bank | After the app opens, render the layered cues and their variants into a bank in the background (OfflineAudioContext). Until a cue is ready, its live recipe plays. The first screen is never delayed |
| Token step | Plays only on the device that moved the token. The Table stays quiet |
| 2D and 3D | The new cues fire from game events (shift stamp, trick spring counter, Raise pillar, Pull, Bloodied, reveals), so they play the same in 2D and 3D |

**Defaults (not asked):** new keys go in `sound-cues.json` with the routing from the "Sound design" table (shifts, traps, tricks and Warden actions use `table`; the token step uses `own`), and a recorded MP3 with the same key in `moment-theme.json` always wins. At least three variants for frequent cues (shift, column moves, token step, trick springs). The shared hall echo is sized to the room (small, medium, large, arena), and on the Table display cues pan toward where the event happened on the map. Phones get lighter low end. Loudness is evened out by measuring each rendered cue offline, and a test keeps every cue within a set range with no clipping. The upgraded `shift` and `trap` replace the old recipes everywhere. No music or ambience.

#### P5 tasks (`feature/3d-map-p5-sound`)

1. **Bank and variants (Hydrogen):** background rendering of the cue bank on Howler's context after the first screen, with variant selection, a live fallback, and tests for bank sizing and the fallback path.
2. **Placement and echo (Hydrogen):** room-sized hall echo, pan from a map square on the Table display, lighter low end on phones. Tunables in data.
3. **Loudness pass (Hydrogen):** an offline loudness and peak measure for every cue, with a test that holds them in range; the existing cues pass too.
4. **Shift and column cues (Hydrogen):** the layered `shift` (lead, travelling grind, lock clacks, gold chime), column rise and sink, and the pit (`trap`).
5. **Trick cues, part 1 (Hydrogen):** Snap-Pillar, Static Vent, Shatter-Step, Crushing Columns, Ricochet Monolith, Magnetic Floor, each firing from its spring.
6. **Trick cues, part 2 (Hydrogen):** Gate Shear, Stride Vent, Gravity Inversion Tile, Unseen Aperture, Looping Corridor, Memory Drain.
7. **Warden, reveals and steps (Hydrogen):** Piston Floor, Columnar Slam, Warden Bloodied (lens crack, rune hum, meadow chime), door and true-exit reveal, enemy reveal with family shimmer, and the token step on the mover's device.
8. **Sound board (Hydrogen):** a dev-only page listing every cue with its variants, a pan slider, a room-size picker and a phone-mode switch, so Brian can listen on each device. Stripped from production builds like the 3D review page.
9. **Listening and ship:** Brian listens on the laptop, the Table speakers and a phone through the sound board and in a live check; fixes from his notes; then the **Final Gate** and the PR.

### P6. Performance and devices

- Measure on Brian's laptop (RTX 5090), the Table display, and at least one real phone. Targets from the bible: 60 fps High on the laptop and Table, 30 fps or better on phones at Low or Medium, otherwise 2D.
- Room ready to play within a few seconds of opening. The sound bank renders without blocking the first frame.
- **Done when:** the numbers are recorded in this doc and the adaptive fallback has been seen working on a weak device.

#### P6 decisions (Brian, Dec 9, 2026)

| Question | Decision |
| --- | --- |
| Dev flag | Stays on until P7. P6 builds the speed check, auto-downgrade and 2D fallback, but 3D stays opt-in (`?map3d=1`) until the art is finished |
| Test builds | A Firebase Hosting preview channel (temporary private URL, expires on its own). The live site is untouched |
| 2D fallback | Under 30 fps on Low, the device switches to 2D on its own with a small note ("Switched to 2D to keep things smooth" plus "Try 3D again"). Remembered per device |
| Test devices | Brian's laptop (RTX 5090), an iPhone (Safari), and the Table display, which runs on its own PC or TV |

**Defaults (not asked, easy to change):**
- Every threshold (target fps, how long frames must stay slow before a downgrade, the probe length) lives in `map-3d.json`, not in code.
- Downgrades only go down during a session. A device starts the next visit at its remembered tier; the first-visit probe can pick any tier.
- The quality override (Auto, High, Medium, Low) lives only in the dev performance overlay, not in the normal UI.
- If the iPhone holds 30 fps on Low, the fallback is shown working with a dev "stress" switch in the overlay that adds artificial frame cost, and that is recorded as such.
- Preview channel sign-in: Google sign-in only works on domains listed in Firebase Auth's authorized domains. Brian adds the preview domain himself in the Firebase console (an account setting); Claude names the exact domain.

#### P6 tasks (`feature/3d-map-p6-perf`)

1. **Frame monitor and dev overlay (Hydrogen):** a frame-time sampler (rolling average fps and 1% lows) and a `?perf=1` overlay on the 3D map showing fps, quality tier, draw calls, triangles, pixel ratio, GPU name, and room-ready time, with a "Copy report" button and the quality override. Hidden unless the flag is on. Tests for the sampler math.
2. **First-visit probe (Hydrogen):** on a device's first 3D visit, pick the starting tier from a short warm-up measurement plus hints (screen size, device memory where the browser reports it). Remember it per device in localStorage. Tests for tier selection.
3. **Adaptive downgrade and 2D fallback (Hydrogen):** sustained frames under target drop one tier (with hysteresis so it doesn't flicker); under 30 fps on Low switches to 2D with the note and "Try 3D again", remembered per device. Tests for the downgrade state machine.
4. **Room ready time (neon):** measure time from opening a room to the first full frame; precompile shaders (`compileAsync`), defer work that isn't needed for the first frame, and confirm the sound bank never blocks it. Target: ready within a few seconds on the iPhone.
5. **Preview build (Claude):** `firebase hosting:channel:deploy` to a P6 preview channel with a 7-day expiry; Brian adds the preview domain to Auth's authorized domains.
6. **Measurement pass (Brian with Claude):** laptop, Table display and iPhone, each on a fixed review room (R1 medium, R5 large) and a Warden arena, idle and during a shift. Record fps, 1% lows, tier chosen and room-ready time in the table below. See the 2D fallback trigger on a weak device (or the stress switch).
7. **Final Gate and PR.**

#### P6 measurements

| Device | Room | Tier (auto) | Avg fps idle | 1% low during shift | Room ready | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Laptop (RTX 5090 Laptop, Chrome, 120 Hz) | R1 medium | High (probe) | 128 (median 120) | | 5.3 s cold, 355 ms warm | Cold time is Chrome compiling shaders once per GPU |
| Laptop | R5 large | High | 113 (median 120) | | 5.4 s cold | 1% low idle 79 |
| Laptop | Warden arena | High | 132 (median 120) | 10.9 | 5.9 s cold | Each shift freezes for about 250 to 350 ms (stone field rebuild) |
| Laptop, after the geometry speedup | Warden arena | High | 119 avg during shifts (median 120) | 17.4 | 463 ms | Shift pause cut from about 290 to 360 ms to about 115 to 135 ms; the rest (stone layout, gold veins) left for P7 |
| Laptop, after the P7a shift worker | Warden arena | High (remembered) | 124 avg during shifts (median 120) | 35.5 | 455 ms | Stone layout, gold veins and geometry built in a Web Worker, bounding sphere sent with it; one hitch of about 28 ms per shift left (Dec 10) |
| Laptop on Intel Arc iGPU (first pass by mistake) | R1 / Warden | Medium (probe) | | | 6.2 s cold, 2.0 s second load | Stand-in for a weaker PC. Showed a false downgrade, fixed by judging the median frame |
| Table TV (4K at 300%, run from the laptop) | R1 medium | High (probe) | 71 (median 79) | | 409 ms warm, 434 ms on reload | Pixel ratio capped at 2, 1408x1408 |
| Table TV | R5 large | High | 77 (median 80) | | 544 ms | 1% low idle 60 |
| Table TV | Warden arena | High | 71 (median 79) | 5.1 | 587 ms | Median 60 during shifts |
| Table desktop PC (RTX 5090, 9950X3D) | | | | | | Not measured: stronger than the laptop on every count |
| iPhone (iOS 18.7, Safari) | R1 medium | Medium (probe) | 34 | | 1.4 s cold | |
| iPhone | R5 large | Medium, then Low (downgrade) | 25 on Medium, 60 on Low | | 1.5 s cold, 437 ms | Auto downgrade worked on its own; Low draws 378x378, looks soft |
| iPhone | Warden arena | Medium, then Low (remembered) | 32 on Medium | 7.5 (on Low) | 373 ms | Median 59 during shifts on Low |
| iPhone, after the P7a shift worker | Warden arena | Medium (remembered) | 30 avg during shifts (median 30) | 13.0 (on Medium) | 808 ms | Up from 7.5 on Low in P6, now on the heavier Medium tier (Dec 10) |
| iPhone 2D fallback | Any | Low | | | | Seen via the dev stress switch (50 ms): the 2D note appeared after about 20 s; Try 3D again restored 3D |

### P7. Polish and the remaining creatures

- Wardstones, Gate-Glass Golem, Glass Hydra, Choir pipes, Lattice Spinner, Stride Core and the Gatewright's portals, each only if it beats its portrait.
- **Carried from P4 review:** the Husk's portrait card still reads as a sticker over its base; the Warden's body is small at play distance (2 × 2 footprint) and its meadow lens does not read from there; raised sections look tan from above; boulders read as clay; the base floor and walls lack the paintings' teal and paver variety, and the square grid competes with the hex grout; dust motes sparkle in the top view. Also remove the unused Warden `topViewAids` code.
- **Carried from P6:** the rest of the shift pause (about 115 to 135 ms on the laptop), now spent on the stone layout and gold veins.

#### P7 decisions (Brian, Dec 10, 2026)

| Question | Decision |
| --- | --- |
| Split | P7a polishes first: the art leftovers and the shift pause, then the flag comes off. P7b builds the creatures afterward, one at a time |
| After the flag | Devices that pass the speed check open in 3D; the rest get 2D; everyone, players included, sees the 2D/3D switch |
| Art sign-off | Up to 5 reviewer rounds (two reviewers each), then Brian sees the review shots beside the reference art. His call ends it |
| Creatures (P7b) | All four groups: the Wardstones, the gate-glass pair (Gate-Glass Golem, Glass Hydra), the Choir and the Lattice Spinner, and the Stride Core and the Gatewright's portals. Each must beat its portrait, or the portrait stays |

**Defaults (not asked, easy to change):**
- Removing the flag changes nothing live until Brian asks for a deploy.
- P7b follows the bible's build order and reuses the Warden's parts for the Wardstones. Each creature is shown to Brian beside its portrait before it replaces the card. P7b gets its own short plan when P7a is merged.
- The `?map3d=0` URL flag stays as an escape hatch that forces 2D on a device.

#### P7a tasks (`feature/3d-map-p7-polish`)

1. **Floor and walls (neon):** the paintings' teal and paver variety on the base floor and walls; raised sections no longer tan from above; a quieter square grid that doesn't fight the hex grout. Caps for any new detail in `quality.tiers`.
2. **Boulders and dust (Hydrogen):** boulders read as basalt, not clay; dust motes don't sparkle in the top view.
3. **Husk and Warden (Hydrogen):** the Husk's portrait card no longer reads as a sticker over its base; the Warden's body and meadow lens read at play distance; remove the unused `topViewAids` code.
4. **Shift pause (neon):** move the stone layout and gold vein work off the critical path (precompute, spread over frames, or a worker), so a shift no longer visibly pauses. Re-measure on the laptop and the iPhone and add the numbers to the P6 measurements table.
5. **Review loop:** up to 5 rounds on R1 to R7 plus the shift and trap frames, then Brian's sign-off.
6. **Flag off (Hydrogen):** the 2D/3D switch shows for everyone; the default is 3D when the speed check passes, otherwise 2D; `?map3d=0` forces 2D; the per-device choice and the 2D fallback note still win.
7. **Final Gate and PR.** No deploy unless Brian asks.

**P7a status (Dec 10, 2026):** tasks 1 to 6 done on `feature/3d-map-p7-polish`. Task 4 moved a shift's stone, vein and geometry build into a Web Worker (see the P6 measurements table). The review loop ran two rounds. Round 1 led to quick fixes: the cream band on tier edges, the Husk's stubs, the raised-section glass, grey shift dust, and a real Warden mid-shift frame. Brian signed off after round 2 and deferred the larger reviewer items to a later phase: regular hex pavers, column sides with chips and veins, raking light, octagon sections, a broken pit rim, and off-model props and tokens. The flag is off: everyone sees the switch, a new device opens in 3D, a slow one falls back to 2D on its own, and `?map3d=0` forces 2D. Merged as PR 57 and deployed to the live site on Dec 10, 2026.

#### P7b decisions (Brian, Dec 10, 2026)

| Question | Decision |
| --- | --- |
| Wardstone stone step | A DM button: pick the Wardstone and a target column within 30 ft. It sinks into its own column and rises out of the other with a stone sound, and everyone sees it. It uses the existing column motion. In 2D the token just moves, with the same sound |
| Boss Phase 2 | The same 3D body, visibly transformed (cracks, brighter energy, parts broken off or added), played with the existing Phase 2 reveal |
| Glass Hydra heads | The body matches a head count the DM sets. A severed head cracks off and shatters, and a regrown head grows out of the glass. The count is public, since everyone can see the heads |
| Basalt Hound | Built with the Wardstones from the same hex parts (added to the art bible's 3D list) |

**Defaults (not asked, easy to change):**
- One PR per group, built in the bible's order: Wardstones, then the gate-glass pair, then the Choir and the Lattice Spinner, then the Stride Core and the Gatewright's portals. Each PR is deployed only when Brian asks.
- Each creature has an on/off switch in `map-3d.json`. Brian sees each one beside its portrait at play distance and from the top; any he rejects stays a portrait card with its switch off.
- Every body keeps the token rules: it stands on its footprint, has a family-colored base, and shows Bloodied and Down as markers, never numbers. The viewer's own outline and honor glows still apply. There's a per-tier part cap in `quality.tiers`, and on Low the body falls back to the card if the frame budget needs it.
- The Choir's 4 pipe clusters and the Spinner's transit cables stay the separate arena pieces they already are in `arenas.json`. The Gatewright himself stays a portrait; only his portals are built.
- Bodies build only from public token data, so nothing hidden (HP numbers, unsprung tricks) shapes them.

#### P7b tasks (`feature/3d-map-p7b-creatures`, then a branch per group)

1. **Wardstones (PR 1):**
   1. A shared hex-part kit pulled out of `warden.ts` (neon).
   2. Hexling, Column Sentinel and Basalt Hound (Hydrogen, one creature per task).
   3. Maze Warden, Monolith Keeper and Labyrinth Colossus (Hydrogen, one per task).
   4. The stone step: the DM button, the public move, the sink-and-rise motion and a new `stoneStep` sound cue (Hydrogen).
   5. Side-by-side shots against each portrait, then Brian's keep-or-card call, then the Final Gate and PR.
2. **Gate-glass pair (PR 2):** the Gate-Glass Golem; the Glass Hydra with the DM head count, sever and regrow effects; Phase 2 for the Hydra; side-by-side, Final Gate, PR.
3. **Choir and Spinner (PR 3):** the Choir's pipe-cluster bodies; the Lattice Spinner's cable-and-lens body and the transit cables strung between real columns; Phase 2 for both; side-by-side, Final Gate, PR.
4. **Stride Core and portals (PR 4):** the hovering Stride Core with its vents and Quantum Basalt crystals on its shell; the Gatewright's three portals; Phase 2 for both; side-by-side, Final Gate, PR.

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
