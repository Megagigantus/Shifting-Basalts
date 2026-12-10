// Review shots R1 to R7 for the 3D battle map (docs/3d-art-bible.md "Review shots").
// Dev tooling only: read by the review page and `npm run review-shots`, never by the app.
// Each shot has a fixed seed so every render shows the same room. Once a shot's
// framing matches its reference art, freeze it by filling in `pose`.
import type { RoomLook } from '../../rules/map3dLook'
import { reviewArena, reviewLook, type ReviewArenaOpts, type ReviewRoomOpts } from './room'

export type ReviewCamera = 'play' | 'top' | 'low'

export interface CameraPose {
  pos: [number, number, number]
  target: [number, number, number]
  fov: number
}

export interface ReviewShot {
  id: string
  title: string
  /** Reference images in src/art/ this shot is judged against. */
  refs: string[]
  room?: ReviewRoomOpts
  arena?: ReviewArenaOpts
  camera: ReviewCamera
  /** Frozen framing; when set it overrides the camera preset. */
  pose?: CameraPose
  /** Virtual clock time in seconds when the frame is taken. */
  time?: number
}

export const REVIEW_SHOTS: ReviewShot[] = [
  {
    id: 'r1',
    title: 'R1 Column forest',
    refs: ['shapes/column-forest.webp', 'maps/column-forest.webp', 'shapes/twisted-vault.webp'],
    room: { seed: 101, floor: 1, shape: 'column-forest', size: 'medium', elevation: 1, lighting: 'dim-seam-light', terrain: [] },
    camera: 'play',
    // P1f: tighter than the play preset so the room fills the frame and the dark rubble outside is cropped.
    pose: { pos: [0, 13.2, 9.2], target: [0, 0.4, -0.4], fov: 34 },
  },
  {
    id: 'r2',
    title: 'R2 Split chamber',
    refs: ['shapes/split-chamber.webp', 'maps/split-chamber.webp'],
    room: { seed: 202, floor: 1, shape: 'split-chamber', size: 'medium', elevation: 1, lighting: 'bright-rune-light', terrain: [] },
    camera: 'top',
    // P1f: closer than the top preset so the room fills the frame; outer walls touch the frame edge.
    pose: { pos: [0.02, 23.5, 0], target: [0, 0, 0], fov: 24 },
  },
  {
    id: 'r3',
    title: 'R3 Tiered stair',
    refs: ['lore/arr-shift.webp', 'shapes/tiered-stair.webp'],
    room: { seed: 303, floor: 2, shape: 'tiered-stair', size: 'medium', elevation: 1, lighting: 'dim-seam-light', terrain: [] },
    camera: 'low',
    // Frozen Dec 6, 2026; re-aimed Dec 7 so the top of the climb and its plaque are in frame, like arr-shift.
    pose: { pos: [0, 2.2, 7.6], target: [0, 4.6, -3], fov: 52 },
  },
  {
    id: 'r4',
    title: 'R4 Pit trap',
    refs: ['objects/pit.webp', 'shapes/ring.webp', 'shapes/column-forest.webp'],
    room: { seed: 404, floor: 1, shape: 'column-forest', size: 'large', elevation: 4, lighting: 'dim-seam-light', terrain: [] },
    camera: 'play',
    // P1f: aimed at the 3x3 pit (west of centre) so the trap is the subject, with the column forest around it.
    pose: { pos: [-1.4, 13.2, 5.6], target: [-1.5, -0.4, -0.7], fov: 38 },
  },
  {
    id: 'r5',
    title: 'R5 Hall interior',
    refs: ['rooms/basalts-int.webp', 'lore/thils-shrine.webp', 'shapes/hex-hall.webp'],
    room: {
      seed: 505,
      floor: 1,
      shape: 'hex-hall',
      size: 'large',
      elevation: 1,
      lighting: 'magical-darkness',
      terrain: ['shrine-to-thils'],
      objects: [
        { art: 'darkness', x: 3, y: 4, w: 2, h: 2 },
        { art: 'darkness', x: 9, y: 6, w: 2, h: 2 },
      ],
    },
    camera: 'low',
    // Frozen Dec 7, 2026: low across the floor toward the shrine and the north doorway, like basalts-int and thils-shrine.
    pose: { pos: [1.6, 0.95, 1.4], target: [4.4, 0.35, -2.6], fov: 46 },
  },
  {
    id: 'r6',
    title: 'R6 Boss arena',
    refs: ['arenas/sun-eaters-husk.webp', 'bosses/sun-eaters-husk.webp', 'creatures/blinkstalker.webp'],
    arena: {
      bossId: 'sun-eaters-husk',
      seed: 606,
      enemies: [{ id: 'blinkstalker', x: 5, y: 9 }],
    },
    camera: 'play',
  },
  {
    id: 'r7',
    title: 'R7 Warden Piston Floor',
    refs: ['bosses/tessellated-warden.webp', 'areas/raised-section.webp', 'creatures/hexling.webp', 'arenas/tessellated-warden.webp'],
    arena: {
      bossId: 'tessellated-warden',
      seed: 707,
      shift: true,
    },
    camera: 'top',
  },
  {
    // The top camera shows the Warden's portrait (its body only reads from the side), so the body is judged here.
    id: 'r7p',
    title: 'R7 Warden body (play view)',
    refs: ['bosses/tessellated-warden.webp', 'arenas/tessellated-warden.webp'],
    arena: {
      bossId: 'tessellated-warden',
      seed: 707,
      shift: true,
    },
    camera: 'play',
  },
]

/** The Wardstones built as 3D bodies (P7b group 1): id and whether the creature is Large (2 × 2) or Medium. */
const WARDSTONE_SHOTS: { id: string; large: boolean }[] = [
  { id: 'hexling', large: false },
  { id: 'column-sentinel', large: false },
  { id: 'basalt-hound', large: false },
  { id: 'maze-warden', large: true },
  { id: 'monolith-keeper', large: true },
  { id: 'labyrinth-colossus', large: true },
]

// Each Wardstone stands on square (6, 8) of the Warden's 14 × 14 arena (the Warden stays at the back as a size reference).
// World x/z of a square's centre is square + size / 2 - 7. Bodies only show when their builtCreatures switch is on.
for (const w of WARDSTONE_SHOTS) {
  const half = w.large ? 1 : 0.5
  const cx = 6 + half - 7
  const cz = 8 + half - 7
  const arena: ReviewArenaOpts = { bossId: 'tessellated-warden', seed: 707, enemies: [{ id: w.id, x: 6, y: 8 }] }
  REVIEW_SHOTS.push(
    {
      id: `ws-${w.id}`,
      title: `Wardstone ${w.id} (play view, close)`,
      refs: [`creatures/${w.id}.webp`],
      arena,
      camera: 'play',
      pose: w.large
        ? { pos: [cx, 2.9, cz + 4.6], target: [cx, 1.1, cz], fov: 40 }
        : { pos: [cx, 2.0, cz + 3.2], target: [cx, 0.7, cz], fov: 40 },
    },
    {
      id: `ws-${w.id}-top`,
      title: `Wardstone ${w.id} (top view, close)`,
      refs: [`creatures/${w.id}.webp`],
      arena,
      camera: 'top',
      pose: { pos: [cx, w.large ? 7 : 5, cz + 0.01], target: [cx, 0, cz], fov: 36 },
    },
  )
}

// All six together at play distance, with the Warden behind them for scale.
REVIEW_SHOTS.push({
  id: 'ws-lineup',
  title: 'Wardstones lineup (play view)',
  refs: WARDSTONE_SHOTS.map((w) => `creatures/${w.id}.webp`),
  arena: {
    bossId: 'tessellated-warden',
    seed: 707,
    enemies: [
      { id: 'hexling', x: 4, y: 9 },
      { id: 'column-sentinel', x: 6, y: 9 },
      { id: 'basalt-hound', x: 8, y: 9 },
      { id: 'maze-warden', x: 3, y: 6 },
      { id: 'monolith-keeper', x: 6, y: 6 },
      { id: 'labyrinth-colossus', x: 9, y: 6 },
    ],
  },
  camera: 'play',
})

export const shotById =(id: string): ReviewShot | undefined => REVIEW_SHOTS.find((s) => s.id === id)

/** The public look a shot renders, whether it is an ordinary room or a boss arena. */
export function shotLook(s: ReviewShot): RoomLook {
  if (s.arena) return reviewArena(s.arena).look
  if (s.room) return reviewLook(s.room)
  throw new Error(`Review shot "${s.id}" needs a room or an arena`)
}
