# 3D Concept 2 (reference only)

A working sketch of the 3D battle map, built from the app's real room generator. It is **reference for `docs/3d-map-plan.md`, not production code**: production follows `docs/3d-art-bible.md` in much finer detail and lives in `src/map3d/`.

Nothing here is imported by the app, and it adds no dependencies. `three` and `d3-delaunay` load from a CDN in the browser, and the build uses a one-off `esbuild` through `npx`.

## Run it

From the repo root:

```
node concepts/3d-concept-2/build.mjs
npx --yes serve concepts/3d-concept-2/dist
```

Then open the address `serve` prints. The panel on the right builds new rooms (floor, combat, elite or boss, seed), switches DM and player view and cameras, and fires shifts, the pit, tricks, reveals and the Warden's actions. Sound starts after the first click.

Route check (400 seeded rooms, every exit reachable):

```
node concepts/3d-concept-2/build.mjs --routes
```

Last run: `{ total: 400, bad: 0, carved: 190 }`.

## What's in it

| File | What it does |
| --- | --- |
| `src/rooms.ts` | Builds a room with the app's own `generateRoom`, `generateEncounter`, `placeMap` / `placeArena` and `startSquares`, from a seed |
| `src/layout.ts` | Turns a room into a per-square plan (floor, wall, block, void, drop, door, entry), places exits, and finds a route to each exit with Dijkstra, carving through soft obstacles when needed |
| `src/heights.ts` | Column heights for each shape, stair, bridge, ledge, pit and feature |
| `src/field.ts` | The column field: jittered hex lattice relaxed with Voronoi, one merged geometry, per-column state in data textures, the shift wave, drops and shakes, and the stone shader |
| `src/props.ts` | Lintels, door glows, runes, the shrine, cables, shards, rubble, route dots |
| `src/tokens.ts` | Portrait tokens on colored bases, hidden ones handled per view |
| `src/warden.ts` | The Tessellated Warden built from hex prisms, with the meadow lens |
| `src/fx.ts` | Dust, sparks, motes, light shafts, darkness, lightning |
| `src/synth3d.ts`, `src/audio.ts` | A copy of `src/moments/synth.ts` plus the map cues, rendered offline into a bank at load and panned by screen position |
| `src/main.ts` | Scene, cameras, quality tiers, the panel, the actions and the `window.__c2` debug hook |
| `tools/review.py` | Renders the review shots with Playwright |
| `tools/test-plan.ts` | The route check |

## Notes

- Imports point at `../../../src/rules/...`, so it always runs against the current rules.
- `dist/` is git-ignored. `npm run lint` reports two harmless warnings here and no errors; `tsc -b` only checks `src/`, so the concept never blocks the app build.
- The concept's local demo actions (Shift the room, Drop a pit) are not synced. Production drives the same motions from run state (see the plan's "Sync" section).
