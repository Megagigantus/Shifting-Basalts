# Shifting Basalts 3D: Art Bible

Dec 6, 2026 · Brian Mahy

> Copied from the Claude Doc "Shifting Basalts 3D: Art Bible" (rev 17): https://claude.ai/artifact/81yntnE2vZ1wxZCV5t7EzR
> If the two disagree, ask Brian which one wins.

## Vision

The 3D Basalts is a living battle map: a dungeon of dark hexagonal basalt columns, seamed with thin gold veins and lit from above through dust, that rises, sinks and rearranges itself under the players' tokens. This bible defines how it must look and sound. It holds no implementation guidance, and it is the only authority on the look when the code and the art disagree.

**Design principles**

1. **The hex column is the only building block.** Floors, walls, daises, bridges, stairs, ledges and pillars are all basalt columns at different heights, as in the room art. Anything that is not basalt (a shrine, cables, gate-glass, Archive gear) reads as something brought in or grown in.
2. **The battle map comes first.** Every 5 ft square, every height difference and every token's square must be readable at a glance from the play camera. Beauty never hides a square.
3. **Motion is the signature.** A painting can't shift and this can. Every shift, trap and blink is a physical event: stone grinds, dust falls, veins flare and settle.
4. **Light is purposeful.** The veins glow faintly and brighten only when the dungeon acts (a shift, a trap, Thils's attention). There is no ambient magic glow and no lava.
5. **Old, quiet and sacred.** The Basalts is a pilgrim site of Thils, not a hellscape: wax, pressed flowers, chalk arrows, brass placards. Menace comes from scale, darkness and the drop into the void.
6. **Each floor drifts in tone.** Floor 1 is the pilgrims' floor, floor 2 the expedition floor, floor 3 the gate floor (stride energy, gate-glass), floor 4 the inverted floor (golden light from below, grass on the ceiling), and floor 5 is Quarantine. The stone stays the same; the dressing and light change.

## Rendering target

Every frame should look like the app's own art come to life: a modern dark-fantasy game seen from a tactical camera, with painted richness but real light. A screenshot should sit next to the room art and feel like the same place.

**Production fidelity.** The concepts are a floor, not the target: production follows the painted art in much finer detail.

- **Columns:** chipped, weathered edges, hairline fractures, banding and grit on every face, as the art paints them. No two neighbors identical.
- **Seams and veins:** gold in the grout between pavers and in thin branching fractures, placed the way the room and creature art place them.
- **Walls and doorways:** the art's pilasters, stepped bases and broken tops; arched doorways with lintels carved in readable script.
- **Terrain and tricks:** each one modeled after its icon art, not a stand-in: the shrine with wax, flowers and brass, cables, shards, runes.
- **3D creatures:** match their portraits silhouette for silhouette. The Warden has many thin columns, script-carved rune bands and a painted meadow in a cracked lens.
- **Light:** the art's raking shafts, warm candle pools and gold glow, with dust drifting in every shaft.

**Real-world anchors.** Each material behaves like a real one.

| Element | Should look like |
| --- | --- |
| Basalt columns | Columnar basalt at the Giant's Causeway or Fingal's Cave: dark blue-grey, matte, weathered edges, faint vertical banding |
| Floor tops | The same columns cut level, like worn hex pavers in an old cathedral: slightly lighter, a little polished where feet go |
| Gold veins | Kintsugi gold seams, or pyrite veins in slate: thin, branching, metallic, following cracks and seams |
| The void | A true bottomless drop: pure black with no floor, deepening haze on the way down |
| Gate-glass | Faceted iridescent glass or labradorite: clear at the center, rainbow at the edges |
| Stride energy | Pale violet-blue force light, crackling, never fire |
| Thils's offerings | Real candle wax, pressed flowers, brass and chalk: warm, small and human |

**What makes it read as real**

- **Rounded edges.** Every column top has a small chamfer that catches a thin highlight. No razor-sharp CG edges.
- **Contact darkness.** Wherever stone meets stone (a column's foot, the floor beside a tall pillar, the inside of a recess), it goes dark. Deep shadow is navy or charcoal, never pure black; only the void is black.
- **One light, consistent.** Every surface answers the same key light and the same cool fill. Highlights follow roughness: matte sides, softer sheen on worn tops, sharp glints on gold.
- **Quiet surface detail.** Banding, chips, hairline seams and grit are low in contrast and calm, never noisy or speckled.
- **Depth.** Haze builds with distance and with depth below the floor, so pits and chasms feel bottomless.
- **Camera response.** Film-style tone mapping, natural saturation and restrained bloom only on things that truly emit light.

**It must never look like**

- Lava, magma or molten red-orange glow, anywhere
- Low-poly, toy, clay or plastic
- Neon, sci-fi glow lines or a uniform "magic" haze over everything
- Even, flat lighting with no shadow, or crushed black where detail should be
- Busy, glittering or speckled surfaces (the gold must never sparkle like dust)
- A grid that floats over the room instead of lying on the column tops
- Cartoon outlines or cel shading

## Reference images

The app's own art in `src/art/` is the target look; the images below are the ones to judge against. Match their palette, light and materials, and exceed them in depth and motion. Room shapes and arenas are top-down maps; creatures and bosses are front-facing portraits.

| Image | What to take from it |
| --- | --- |
| `column-forest` | Room plan seen from above: dense column clusters around an open hex floor, raking light, deep gaps between columns |
| `split-chamber` | Top-down plan: two halves of hex pavers, a dark chasm, a narrow bridge, walls built from stacked column ends |
| `twisted-vault` | Floor tiles as flat hex pavers with darker grout and gold hairline cracks; round pillars casting long shadows to one side |
| `honeycomb` | Hex cells walled by raised column ridges; the blue-teal cast on the stone |
| `ring` | A ring path around a central pit and dais; the light falling in from one side |
| `pit` | The pit edge: broken hex rim, a clean drop into pure black |
| `arr-shift` | The low-angle mood: a stair of column tops, a carved rune plaque, a light shaft from above, gold veins in the walls |
| `basalts-int` | A hall interior: tall column walls, glossy wet-looking floor pavers, darkness gathering in the corners |
| `thils-shrine` | Offerings piled on column stumps, wax and flowers, carved prayer lettering on the floor |
| `sun-eaters-husk` | Boss mood: cracked basalt, gold veins splitting the ground, a hard shaft of light |
| `lattice-spinner` | Archive tech in the Basalts: transit cables strung between columns, cyan lens light |
| `gate-glass-golem` | Gate-glass: pale iridescent facets against dark basalt |
| `hexling`, `monolith-keeper` | Wardstones: creatures made of the dungeon's own columns, gold in their seams |
| `wrong-turn-stalker`, `echo-arcanist`, `absorbed-echoes` | Spectral creatures: shimmer outlines, pale translucent figures, gold flecks and rune light |
| `blinkstalker` | Gate-Born light: pale blue-violet spectral glow |

**Palette drawn from the art**

- Stone: blue-grey slate from deep charcoal in the gaps to mid grey on lit tops, with a faint teal cast on floor pavers
- Gold: warm metallic gold in thin lines, the only warm color in most rooms
- Spirit and gate light: pale blue-white and blue-violet
- Archive tech: cyan lens light, dark iron and brass
- Floor 4 only: golden light from below and gold grass

## Materials

Basalt does almost all the work, so it must be the best-made surface in the scene; everything else is an accent against it.

| Material | Look | Rules |
| --- | --- | --- |
| Basalt column sides | Dark blue-grey, matte, faint vertical banding, small chips at the edges | Each column varies a little in tone (about ±15%) and lean. Lower down the sides go darker. Never perfectly identical neighbors |
| Column tops and floor | Slightly lighter, worn smooth, a soft sheen where traffic goes | A thin chamfered rim catches light. Seams between tops read as dark grout lines, as in the top-down art |
| Gold veins | Thin metallic gold lines that branch like cracks | They follow seams and fractures and cross floor tops in long lines like the art. Sparse: most columns have none. A faint resting glow, brighter only when the dungeon acts |
| The void | Pure black, bottomless | Pit and chasm walls are visible for a few feet down, then fade into black. The void chasm area may show faint distant specks |
| Carved stone | Recessed runes, prayer lettering and plaques | Letters are cut into the stone and may be gold-filled. Drawn in code, never as image files |
| Gate-glass | Faceted, clear to milky, iridescent edges | Sharp and glassy against the matte basalt; shards turn slowly in midair on floor 3 |
| Stride energy | Pale violet-blue force light | Crackles and pulses; used for pools, vents and the Gate Shear |
| Archive tech | Dark iron, brass, cyan lens light | Cables, survey beacons and struts look manufactured and older than they should be |
| Thils's offerings | Wax, candles, pressed flowers, brass placards, chalk | Small, warm and human; the only soft things in a room |
| Inverted overgrowth (floor 4) | Gold grass and vines | Grows down from above; dew falls upward |

**Grid**

The 5 ft grid is drawn onto the column tops, so it follows every height change. Its lines are thin, pale gold-white and low in contrast, readable but never louder than the stone. It stays inside the room and never appears on the void.

## Light, atmosphere and camera

Rooms are lit from high above, as if through an opening far overhead, with a cool fill from the stone itself and dust hanging in the light.

**Light**

- **Key light:** one warm-neutral light from above and a little to one side, so columns cast clear shadows across the floor, as in `column-forest` and `twisted-vault`.
- **Fill:** a cool blue-grey fill so shadowed sides stay readable.
- **Shafts and dust:** visible light shafts and slow drifting motes where the key light falls, as in `arr-shift` and `sun-eaters-husk`.
- **Accents:** gold veins, runes, candles and creature glows add small local light that touches nearby stone.

**Lighting by room roll** (from the bible's Lighting d6)

| Roll | Lighting | How it looks |
| --- | --- | --- |
| 1 to 3 | Dim seam-light | Key light low; the gold veins and seams become the main light |
| 4 | Bright rune-light | Strong, even rune glow; the clearest rooms to read |
| 5 | Flickering | Light swells and drops each round, alternating dim and dark |
| 6 | Magical darkness | Patches where light simply stops; edges are sharp, not foggy |
| Floor 4, 5 or 6 | Golden light from below | The light source flips: warm gold rising from cracks, shadows cast upward |

**Atmosphere**

- Haze thickens with distance and with depth below the floor.
- The space beyond the room's walls fades into darkness; the room is an island of light.
- Bloom only on things that emit light. Film-style tone mapping, natural saturation.

**Camera**

- **Play view:** a tactical view tilted about 50–60° down, with a narrow field of view (about 35–40°), so squares stay square.
- **Top-down view:** straight down for counting squares and measuring.
- The camera never drops below about 30° during play; low angles are for reveals and lore moments only.
- Phones held upright pull the camera back to fit the whole room.
- Shifts and traps may shake the view slightly; reduced-motion settings turn the shake off.

## Rooms, traps and shifts

Every room is built from the bible's tables (shape, size, elevation, terrain, exits, lighting) and from a seed, so every device that gets the same seed builds the identical room.

**Rooms**

- Sizes match the battle map plan: small 6 × 6 squares (30 ft), medium 10 × 10 (50 ft), large 14 × 14 (70 ft). Boss rooms are always large.
- Column tops vary in size, from about 1.5 ft to about 5 ft across, packed tightly like the real Giant's Causeway: mostly six-sided, with some five- and seven-sided. Sizes mix across every room, so no stretch of floor looks machine-tiled.
- Heights follow the rules: a tier is 10 ft, a ledge 10 ft, the Split chamber's chasm 10 ft across, the elevation pit 20 ft deep.
- All eight shapes come from columns: walls are tall column clusters, a hex dais is a raised cluster, a catwalk is a single row of column tops over a drop, the twisted vault's features hang down from above.
- Terrain features are visible objects on their squares: rubble for the broken column field, a crack for the fissure, glowing paired runes, a shrine, cables, shards.
- Hidden things (unsprung tricks, the false wall, unrevealed enemies) are never drawn on a player's device until the DM reveals them.

**Exits and the path through**

Every room is a step on the way down, so it always has a way in, a way on, and a route between them that obstacles slow but never block.

- **Entrance and exits:** the party enters from the south edge (the east edge in a Split chamber), and each room has one to three exits, as the bible's Exits roll sets. Only one leads on; the others loop back.
- **Doorways:** each exit is a gap in the column wall, framed by taller columns with a lintel or broken arch, and lit so it reads from across the room. To players every doorway looks the same until the true exit is revealed; then it glows. The DM sees the true exit marked from the start.
- **A route always exists:** at least one route 5 ft wide leads from the entrance to every exit. It may wind around columns, cross the bridge or jump the chasm, or climb tiers, as the room's rules allow.
- **The app places the obstacles:** the room generator already places terrain features, tricks and exits. The 3D scene draws exactly that layout and never adds columns or clutter that block a route; extra columns stay in the walls or on squares the app already marks as blocked.
- **The route reads in the stone:** walkable floor is the lowest, most worn surface, walls and obstacles rise clearly above it, and exits catch the light.
- **Shifts reroute, never seal:** after a shift at least one route still reaches the true exit. A trap such as the pit may cut a route only where the room's rules leave a way around or across.

**Shifts**

A shift is a wave through the stone, never a fade or a cut.

- Columns rise or sink in a wave from one side of the room, each a moment after its neighbor, lasting 2–3 seconds in all.
- Rising columns overshoot slightly and settle; sinking ones ease down.
- Dust spills from the seams, the gold veins flare and fade, and the room shakes a little.
- Tokens ride the column they stand on. Open pits close when the room shifts.
- Shift Actions in the bible (walls sliding, floors tilting, exits rearranging, a ring of columns turning 30°) are each shown as that motion of columns.

**Room tricks**

Each trick gets a short, readable motion when it springs, then leaves a clear result on the map.

| Trick | When it springs |
| --- | --- |
| Pit (elevation, the Warden) | Floor tiles shudder for half a second, then drop away into the void in a ring, kicking up dust |
| Snap-Pillar | One column shoots up from a hairline seam |
| Static Vent | A glowing fissure opens and crackles with lightning |
| Shatter-Step | Floor tops burst into a field of sharp shards |
| Crushing Columns | Two rows of columns slam together across a lane |
| Ricochet Monolith | A crystal monolith fires a bolt that bounces off columns |
| Magnetic Floor | A central lodestone pulses; metal sparks and drags toward it |
| Gate Shear | The floor splits along a chasm of violet-blue stride energy |
| Stride Vent | A floor vent erupts in a blinding flash |
| Gravity Inversion Tile | A rune tile flares and whatever stands on it falls upward |
| Unseen Aperture | Jaws bite out of an empty corner |
| Looping Corridor | A wall ripples, and whoever touches it reappears on the opposite side |
| Memory Drain | A statue begins to weep |

## Creatures and bosses

Creatures stand on the map as their portrait art, and only those made of the dungeon's own materials are built in 3D. A code-built creature must look at least as good as its portrait, or the portrait stays.

**Portrait tokens (the default)**

- The portrait stands upright on a round base the size of its footprint (Medium 1 square, Large 2 × 2, Huge 3 × 3, Gargantuan 4 × 4) and turns to face the camera.
- The base glows in the creature's family color, so families read at a glance.
- Each family carries an effect that suits it:
  - **The Lost:** faded and translucent, slipping out of sight
  - **Absorbed Echoes:** pale and ghostly, with gold rune light
  - **Gate-Born:** a blue-violet glow that lights the stone nearby
  - **Mazework:** shimmer and distortion (the Wrong-Turn Stalker shows only an outline)
  - **Inverted Paradise:** warm light and petals, subtly wrong
- Bloodied and Down show on the token as markers, never as HP numbers.

**Built in 3D, in this order**

| Creature or boss | Why it suits 3D |
| --- | --- |
| The Tessellated Warden (built first) | An assembly of hex columns bound by gold-veined transit runes, with a cracked lens in its chest showing a still, sunlit meadow. Its Piston Floor raises and drops 10 ft hex sections, the same motion as a shift. Its parts also build the Maze Warden |
| Wardstones (Hexling, Column Sentinel, Basalt Hound, Maze Warden, Monolith Keeper, Labyrinth Colossus) | Made of hex columns with gold seams; they can literally step out of the floor |
| Gate-Glass Golem, Glass Hydra | Faceted gate-glass, a hard-edged material that code handles well |
| Choir of the Hollow Column | Fluted basalt pipes; its four pipe clusters are separate pieces on the map |
| The Lattice Spinner | Transit cables and lenses strung between real columns |
| The Stride Core, the Gatewright's portals | Light, rings and portals rather than flesh |

**Bosses**

- Each boss fights in its own large arena with its own objects, as in the battle map plan.
- Phase 2 changes the token, the arena and its objects at Bloodied, with a one-time reveal for players.
- Kaelen and Vyr swap between two forms on the DM's command.

## Sound

Every cue is made in code and sounds like the same world: dark stone, grinding columns, faint rune light and gold veins. Music and ambience stay out; they run through the table's sound system.

- **Same names as the sound list.** Code-made cues use the cue names in `docs/sound-list.md` (`room-open`, `boss-reveal`, `shift`, `trap` and the rest). A recorded file with that name always takes priority.
- **Built at load.** The whole set of sounds is rendered once when the app opens, before play, so cues fire instantly and can be richer than live tones.
- **One space.** Everything shares a cavern-like echo, so cues sound like they happen in the same room.
- **Placed on the map.** On the table display, a cue pans toward where it happens: a pit opening on the left sounds from the left.
- **Short and even.** Most cues last 0.5 to 2 seconds (boss reveal and lore up to about 3), with even loudness and no harsh peaks.
- **Feel by event**
  - **Shift:** a deep rumble, grinding stone, clacks as columns lock, and a low gold chime when the room settles
  - **Trap:** a sharp crack or click, then the mechanism's own sound (falling rubble, crackling lightning, glass)
  - **Blink and Gate-Born:** a rising or falling spectral sweep
  - **Gold and Thils:** bell-like tones with slightly uneven harmonics, never bright synth
- Where each cue plays (table, own phone or both) follows the sound list.

**Production sound.** Every cue is as detailed and exciting as the visuals.

- **Layered:** each event has a lead (crack, click, boom), a body (grind, rush, shimmer) and a tail (debris, dust, a ringing echo), never a single tone.
- **Unique:** every trick, shift effect and boss action has its own cue. The Warden has stone groans, a rune hum and a lens chime.
- **Varied:** at least three variants of each frequent cue, so repeats never sound the same.
- **Placed in the room:** the echo is sized to the room (small, medium, large, arena), and cues pan to where they happen on the table display.
- **Weight:** deep impacts for big stone motion, scaled down on phone speakers.
- Still no music or ambience.

## Review shots

Six fixed shots, each with a fixed seed, are rendered after every round of work and judged side by side against their reference images. The framing below is a starting point: tune each once to match its reference, then freeze it.

| Shot | Setup | Camera | Judged against |
| --- | --- | --- | --- |
| R1 Column forest | Medium room, Column forest, dim seam-light, no tokens | Play view, tilted about 55° | `column-forest`, `twisted-vault` |
| R2 Split chamber | Medium room, Split chamber with bridge, bright rune-light | Top-down | `split-chamber` |
| R3 Tiered stair | Tiered stair with a rune plaque, a light shaft, dust | Low angle at the foot of the stair (reveal camera) | `arr-shift` |
| R4 Pit trap | Large column forest, a 10 ft pit captured as it opens, placed where the play camera can see it | Play view | `pit`, `ring` |
| R5 Hall interior | Large Hex hall, magical darkness patches, a Shrine to Thils | Low angle across the floor toward a wall | `basalts-int`, `thils-shrine` |
| R6 Boss arena | Large arena with gold veins splitting the floor, a boss portrait token and the Blinkstalker | Play view | `sun-eaters-husk`, `blinkstalker` |

A seventh shot, the Tessellated Warden in its arena with Piston Floor sections raised and dropped, is taken top-down, like the arena art. It is judged against the Warden's portrait, `raised-section` and `hexling`.

**Each shot also records**

- A frame from the middle of a shift (R1) and a trap (R4), because motion is the signature
- The same shot on Low quality, which must still read clearly

## Targets and the reviewer loop

The 3D Basalts must run on every device at the table, so the players' phones set the floor and the DM's laptop sets the ceiling.

**Devices**

| Device | Role | Target |
| --- | --- | --- |
| DM's laptop (RTX 5090) | Hosts the run, sees everything | High quality, a steady 60 fps |
| Table display (the DM's second screen) | The shared map everyone watches | High or Medium, a steady 60 fps |
| Players' phones and tablets | Each player's own view | 3D at Low or Medium where the device holds at least 30 fps, readable on a phone held upright; otherwise the 2D map |

- Runs in a regular web browser on all of them, with no install. Desktop-only graphics features may add polish but are never required.
- Three quality levels: High, Medium and Low show the same room, built and drawn more or less finely. The app picks one on first visit and lowers it if frames slow down.
- A room is ready to play within a few seconds of the DM opening it.
- Every device that can run 3D shows it. The planned 2D battle map stays as a view anyone can switch to, and it is the fallback for devices that can't hold the frame rate. Both views show the same room, tokens and reveals.

**The reviewer loop**

1. Build or change the scene.
2. Render the six review shots (plus the shift and trap frames) at fixed seeds.
3. A separate reviewer agent sees only this bible, the reference images and the new renders. It lists what looks fake, off-palette or unreadable, worst first.
4. Fix the top problems and render again.
5. Stop after 5 rounds, or sooner when a round finds nothing major.

Speed is measured separately, on the DM's laptop and on a real phone, because the build machine renders in software.

**Decisions (Dec 6, 2026)**

- **2D stays as a switch:** the 3D map is the main view, and the 2D battle map is a switchable view for anyone without a capable device.
- **3D everywhere it can run:** the table display and players' phones and tablets all show 3D if they can.
- **Varied column sizes:** column tops mix larger and smaller, not one fixed size.
- **The Tessellated Warden is built first,** before any other creature or boss.
