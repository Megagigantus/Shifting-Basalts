// Canvas effects for dungeon moments, paired with the sounds in synth.ts.
//
// One transparent canvas laid over the page draws short effects. Every frame
// is computed from time alone with seeded randomness, so nothing is stored per
// particle. Effects never block taps, honour reduced motion (no shake, softer
// flashes, fewer particles) and switch themselves off if they ever throw.
//
// Effect names match sound keys, so the wiring can play both together:
//   initFx({ quality: 'full', shakeTarget: rootEl })   // Table display
//   initFx({ quality: 'lite' })                        // player phones
//   playFx('loot', { at: cardEl, text: '+120 gp', rarity: 'rare' })
//
// The GSAP reveal covers the Fusion / Evolution card flip (and lore keeps its
// GSAP visual); fusionDone and evolutionDone here mark the boon landing in its
// slot, alongside the other dungeon moments.

export const FX_NAMES = [
  'roomOpen', 'shift', 'bossReveal', 'bossPhase2', 'bossDefeated', 'trap',
  'condition', 'conditionMet', 'loot', 'spendBasalts', 'spendDevotions',
  'vaultOpen', 'relicClaimed', 'relicWake', 'reprieve', 'ringAdvance',
  'playerDown', 'playerVanished', 'fortuneDie', 'fusionDone', 'evolutionDone',
  'extractSuccess', 'fullClear', 'partyWipe',
] as const

export type FxName = (typeof FX_NAMES)[number]
export type FxRarity = 'common' | 'uncommon' | 'rare' | 'very-rare' | 'legendary'

export interface FxOptions {
  /** An element (its centre) or a point in CSS pixels. Default: screen centre. */
  at?: Element | { x: number; y: number } | null
  /** Title text: boss name, loot label, condition text, relic name. */
  text?: string
  /** Boss reveal subtitle line. */
  subtitle?: string
  /** Boss reveal art card URL. */
  image?: string | null
  /** Loot: the best rarity in the drop (scales the fanfare). */
  rarity?: FxRarity | null
  /** Seconds from now. */
  delay?: number
}

export interface FxInit {
  quality?: 'full' | 'lite'
  reducedMotion?: boolean
  /** Element that shakes on heavy moments (full quality only). Give it no transform of its own. */
  shakeTarget?: HTMLElement | null
  container?: HTMLElement
  zIndex?: number
}

type RGB = [number, number, number]
type Shake = [delay: number, amp: number, decay: number]
type Canvas = HTMLCanvasElement
type C2D = CanvasRenderingContext2D

interface Rect { x: number; y: number; w: number; h: number }

interface FxEvent {
  name: FxName
  t0: number
  dur: number
  seed: number
  ox: number
  oy: number
  rect: Rect | null
  el: Element | null
  text: string
  sub: string
  img: HTMLImageElement | null
  level: number
  rgb: RGB
}

interface FxDef {
  dur: number | ((e: FxEvent) => number)
  shake?: Shake[] | ((e: FxEvent) => Shake[])
  start?: (e: FxEvent) => void
  draw: (c: C2D, a: number, e: FxEvent) => void
}

/* ------------------------------------------------------------------ */
/* Maths                                                               */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2
const HALF_PI = Math.PI / 2
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const sstep = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const win = (x: number, a: number, b: number, c: number, d: number) => sstep(a, b, x) * (1 - sstep(c, d, x))
const eOut = (t: number) => 1 - Math.pow(1 - sat(t), 3)
const eIn = (t: number) => Math.pow(sat(t), 3)
const eBack = (t: number) => { t = sat(t); const s = 1.7, u = t - 1; return 1 + (s + 1) * u * u * u + s * u * u }
const pulse = (a: number, t0: number, decay: number) => (a >= t0 ? Math.exp(-(a - t0) * decay) : 0)

function hash(n: number): number {
  n |= 0
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  n ^= n >>> 16
  return (n >>> 0) / 4294967296
}
/** Seeded random in [0, 1): the same (seed, i, k) always gives the same number. */
const R = (seed: number, i: number, k: number) => hash(seed + Math.imul(i + 1, 374761393) + Math.imul(k + 1, 668265263))
function noise1(x: number, k: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f)
  return lerp(hash(i * 7919 + k), hash((i + 1) * 7919 + k), u) * 2 - 1
}
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
const css = (rgb: RGB, a = 1) => `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${sat(a).toFixed(3)})`
const WHITE: RGB = [255, 255, 255]

function hue(h: number): RGB {
  // HSL with s=0.9, l=0.68: bright pastel rainbow for relics.
  const f = (n: number) => {
    const k = (n + h * 12) % 12
    return 0.68 - 0.9 * 0.32 * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/* ------------------------------------------------------------------ */
/* Palette (matches the app: gold loot, tier colours, rarity colours)  */
/* ------------------------------------------------------------------ */

const P = {
  gold: [255, 204, 130] as RGB,
  ember: [255, 150, 80] as RGB,
  crystal: [150, 215, 255] as RGB, // Quantum Basalts
  indigo: [165, 180, 252] as RGB, // hidden things, conditions
  thils: [196, 181, 253] as RGB, // Thils accent
  stone: [168, 162, 158] as RGB,
  hot: [255, 244, 226] as RGB,
  storm: [175, 165, 255] as RGB,
  teal: [94, 234, 212] as RGB,
  crimson: [185, 28, 28] as RGB,
  blue: [96, 165, 250] as RGB,
  purple: [168, 85, 247] as RGB,
  glitchA: 'rgba(255,40,120,0.85)',
  glitchB: 'rgba(40,255,170,0.85)',
  titleFont: '"Cinzel", "Trajan Pro", Georgia, "Times New Roman", serif',
  labelFont: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
}

// Canvas text doesn't trigger web font downloads, so warm the title and label fonts up front.
if (typeof document !== 'undefined' && document.fonts) {
  void Promise.all([document.fonts.load(`600 48px ${P.titleFont}`), document.fonts.load(`700 16px ${P.labelFont}`)]).catch(() => {})
}

const RARITIES: FxRarity[] = ['common', 'uncommon', 'rare', 'very-rare', 'legendary']
const RARITY_RGB: Record<FxRarity, RGB> = {
  common: [245, 245, 244],
  uncommon: [52, 211, 153],
  rare: [96, 165, 250],
  'very-rare': [192, 132, 252],
  legendary: [251, 146, 60],
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

let cv: Canvas | null = null
let ctx: C2D | null = null
let W = 1, H = 1, DPR = 1
let reduced = false, lite = false, density = 1, pixBudget = 2.6e6
let shakeEl: HTMLElement | null = null, shaking = false, savedOverflow = ''
let running = false, rafId = 0, lastNow = 0, slow = 0
let active: FxEvent[] = []
let shakes: { t0: number; amp: number; decay: number }[] = []
const failed = new Set<string>()

interface Sprites {
  gold: Canvas; ember: Canvas; crystal: Canvas; indigo: Canvas; thils: Canvas; stone: Canvas; hot: Canvas
  teal: Canvas; crimson: Canvas; blue: Canvas; purple: Canvas
  flare: Canvas; ice: Canvas; thilsFlare: Canvas; blueFlare: Canvas; purpleFlare: Canvas
  rarity: Record<FxRarity, Canvas>; rarityFlare: Record<FxRarity, Canvas>
  hues: Canvas[]; hueFlares: Canvas[]
}
let SPR: Sprites | null = null
let RUNE_GOLD: Canvas | null = null, RUNE_INDIGO: Canvas | null = null, RUNE_THILS: Canvas | null = null
let VIG: Canvas | null = null

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/** Mount the effects canvas. Returns the quality it settled on. */
export function initFx(o: FxInit = {}): { lite: boolean; reduced: boolean } {
  if (cv) destroyFx()
  const mm = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches
  reduced = o.reducedMotion ?? mm('(prefers-reduced-motion: reduce)')
  lite = o.quality === 'lite' ||
    (o.quality !== 'full' && mm('(pointer: coarse)') && Math.min(innerWidth, innerHeight) < 700)
  density = (lite ? 0.45 : 1) * (reduced ? 0.5 : 1)
  pixBudget = lite ? 1.2e6 : 2.6e6
  shakeEl = lite || reduced ? null : o.shakeTarget ?? null

  cv = document.createElement('canvas')
  cv.setAttribute('aria-hidden', 'true')
  Object.assign(cv.style, {
    position: 'fixed', left: '0', top: '0', width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: String(o.zIndex ?? 9000),
  })
  ;(o.container ?? document.body).appendChild(cv)
  ctx = cv.getContext('2d')
  if (!ctx) { destroyFx(); return { lite, reduced } }
  buildSprites()
  resize()
  addEventListener('resize', resize)
  return { lite, reduced }
}

/** Remove the canvas and stop everything. */
export function destroyFx(): void {
  if (rafId) cancelAnimationFrame(rafId)
  running = false
  removeEventListener('resize', resize)
  stopShake()
  if (cv?.parentNode) cv.parentNode.removeChild(cv)
  cv = null; ctx = null
  active = []; shakes = []
}

function stopShake(): void {
  if (shaking) document.documentElement.style.overflowX = savedOverflow
  if (shakeEl) shakeEl.style.transform = ''
  shaking = false
}

/** Play an effect. Returns false when the canvas is not mounted or the effect is off. */
export function playFx(name: FxName, o: FxOptions = {}): boolean {
  if (!cv) return false
  const def = EFFECTS[name]
  if (!def || failed.has(name)) return false
  const delay = Math.max(0, o.delay ?? 0)
  const t0 = performance.now() / 1000 + delay
  const el = typeof Element !== 'undefined' && o.at instanceof Element ? o.at : null
  let ox = W / 2, oy = H / 2, rect: Rect | null = null
  if (el) {
    const r = el.getBoundingClientRect()
    rect = { x: r.left, y: r.top, w: r.width, h: r.height }
    ox = r.left + r.width / 2; oy = r.top + r.height / 2
  } else if (o.at && !(o.at instanceof Element) && typeof o.at.x === 'number') {
    ox = o.at.x; oy = o.at.y
  }
  const rarity = o.rarity && RARITIES.includes(o.rarity) ? o.rarity : 'common'
  const e: FxEvent = {
    name, t0, dur: 0, seed: (Math.random() * 1e9) | 0,
    ox, oy, rect, el, text: o.text ?? '', sub: o.subtitle ?? '', img: null,
    level: RARITIES.indexOf(rarity), rgb: RARITY_RGB[rarity],
  }
  if (o.image) {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => { e.img = img }
    img.src = o.image
  }
  e.dur = typeof def.dur === 'function' ? def.dur(e) : def.dur
  const sh = typeof def.shake === 'function' ? def.shake(e) : def.shake
  if (sh) for (const [d, amp, decay] of sh) shakes.push({ t0: t0 + d, amp, decay })
  const start = def.start
  if (start) setTimeout(() => safe(name, () => start(e)), delay * 1000)
  active.push(e)
  kick()
  return true
}

/** Staggered settle for DOM elements (room tiles, cards) after a Shift. */
export function settle(elements: Iterable<Element> | ArrayLike<Element>, { stagger = 0.06, distance = 16, duration = 0.45 } = {}): void {
  Array.from(elements).forEach((el, i) => {
    if (!el.animate) return
    const frames = reduced
      ? [{ opacity: 0.4 }, { opacity: 1 }]
      : [{ transform: `translateY(${-distance}px)`, opacity: 0.35 }, { transform: 'translateY(0)', opacity: 1 }]
    el.animate(frames, {
      duration: duration * 1000, delay: i * stagger * 1000,
      easing: 'cubic-bezier(.2,1.5,.45,1)', fill: 'backwards',
    })
  })
}

/** Short colour-split glitch on a DOM element. The trap effect uses it on its `at` element. */
export function glitch(el: Element, ms = 460): void {
  if (!el.animate) return
  const split = (dx: number, dy: number): Keyframe => ({
    transform: reduced ? 'none' : `translate(${dx}px, ${dy}px)`,
    filter: `drop-shadow(${-dx - 2}px 0 0 ${P.glitchA}) drop-shadow(${dx + 2}px 0 0 ${P.glitchB})`,
    easing: 'steps(1, end)',
  })
  el.animate([
    { transform: 'none', filter: 'none', easing: 'steps(1, end)' },
    split(-3, 1), split(4, -1), split(-2, 0), split(2, 1),
    { transform: 'none', filter: 'none' },
  ], { duration: ms })
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

function safe(name: string, fn: () => void): void {
  try { fn() } catch (err) {
    failed.add(name)
    console.warn(`[fx] "${name}" failed and is now off`, err)
  }
}

function mk(w: number, h: number): Canvas {
  const c = document.createElement('canvas')
  c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0)
  return c
}

function glowSprite(rgb: RGB, size = 128, fall = 2.2): Canvas {
  const c = mk(size, size), x = c.getContext('2d')!, h = size / 2
  const g = x.createRadialGradient(h, h, 0, h, h, h)
  for (let i = 0; i <= 10; i++) { const u = i / 10; g.addColorStop(u, css(rgb, Math.pow(1 - u, fall))) }
  x.fillStyle = g; x.fillRect(0, 0, size, size)
  return c
}

/** A four-point star: two long thin beams, two short ones, a hot centre. */
function flareSprite(rgb: RGB): Canvas {
  const s = 128, c = mk(s, s), x = c.getContext('2d')!
  x.globalCompositeOperation = 'lighter'
  for (const [rot, long] of [[0, 1], [HALF_PI, 1], [Math.PI / 4, 0], [-Math.PI / 4, 0]]) {
    x.save(); x.translate(s / 2, s / 2); x.rotate(rot)
    const g = x.createLinearGradient(-s / 2, 0, s / 2, 0)
    g.addColorStop(0, css(rgb, 0)); g.addColorStop(0.5, css(mix(rgb, WHITE, 0.7), long ? 1 : 0.45)); g.addColorStop(1, css(rgb, 0))
    x.fillStyle = g
    x.beginPath(); x.ellipse(0, 0, long ? s / 2 : s * 0.3, long ? s * 0.025 : s * 0.016, 0, 0, TAU); x.fill()
    x.restore()
  }
  x.drawImage(glowSprite([255, 250, 240], 64, 1.4), s * 0.36, s * 0.36, s * 0.28, s * 0.28)
  return c
}

const RUNE_COUNT = 24, RC = 48
/** Procedural runes: a stem plus one to three branch strokes on a 3x4 grid. No font needed. */
function runeAtlas(rgb: RGB): Canvas {
  const cols = 8, c = mk(cols * RC, Math.ceil(RUNE_COUNT / cols) * RC), x = c.getContext('2d')!
  x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = 3
  x.strokeStyle = css(mix(rgb, WHITE, 0.55))
  x.shadowColor = css(rgb); x.shadowBlur = 8
  for (let g = 0; g < RUNE_COUNT; g++) {
    const ox = (g % cols) * RC + RC / 2, oy = Math.floor(g / cols) * RC + RC / 2
    const pt = (col: number, row: number) => [ox + (col - 1) * 9, oy + (row - 1.5) * 10]
    const stem = Math.floor(hash(g * 31 + 1) * 3)
    x.beginPath()
    const a0 = pt(stem, 0), a1 = pt(stem, 3)
    x.moveTo(a0[0], a0[1]); x.lineTo(a1[0], a1[1])
    const strokes = 1 + Math.floor(hash(g * 31 + 2) * 3)
    for (let s = 0; s < strokes; s++) {
      const r0 = Math.floor(hash(g * 31 + 10 + s) * 4)
      let c1 = Math.floor(hash(g * 31 + 20 + s) * 3)
      if (c1 === stem) c1 = (c1 + 1) % 3
      const r1 = Math.floor(hash(g * 31 + 30 + s) * 4)
      const p = pt(stem, r0), q = pt(c1, r1)
      x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1])
    }
    x.stroke(); x.stroke()
  }
  return c
}

function buildSprites(): void {
  const rarity = {} as Record<FxRarity, Canvas>, rarityFlare = {} as Record<FxRarity, Canvas>
  for (const r of RARITIES) { rarity[r] = glowSprite(RARITY_RGB[r]); rarityFlare[r] = flareSprite(RARITY_RGB[r]) }
  const hues: Canvas[] = [], hueFlares: Canvas[] = []
  for (let i = 0; i < 6; i++) { hues.push(glowSprite(hue(i / 6), 64)); hueFlares.push(flareSprite(hue(i / 6))) }
  SPR = {
    gold: glowSprite(P.gold), ember: glowSprite(P.ember), crystal: glowSprite(P.crystal),
    indigo: glowSprite(P.indigo), thils: glowSprite(P.thils), stone: glowSprite(P.stone, 64, 1.6),
    hot: glowSprite(P.hot, 128, 1.3), teal: glowSprite(P.teal),
    crimson: glowSprite(P.crimson), blue: glowSprite(P.blue), purple: glowSprite(P.purple),
    flare: flareSprite(P.gold), ice: flareSprite(P.crystal), thilsFlare: flareSprite(P.thils),
    blueFlare: flareSprite(P.blue), purpleFlare: flareSprite(P.purple),
    rarity, rarityFlare, hues, hueFlares,
  }
  RUNE_GOLD = runeAtlas(P.gold)
  RUNE_INDIGO = runeAtlas(P.indigo)
  RUNE_THILS = runeAtlas(P.thils)
}

function resize(): void {
  if (!cv) return
  W = Math.max(1, innerWidth); H = Math.max(1, innerHeight)
  let d = Math.min(devicePixelRatio || 1, 2)
  if (W * H * d * d > pixBudget) d = Math.sqrt(pixBudget / (W * H))
  DPR = d
  cv.width = Math.round(W * d); cv.height = Math.round(H * d)
  const vw = Math.max(2, Math.round(W / 4)), vh = Math.max(2, Math.round(H / 4))
  VIG = mk(vw, vh)
  const x = VIG.getContext('2d')!
  const g = x.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.2, vw / 2, vh / 2, Math.hypot(vw, vh) * 0.55)
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.6, 'rgba(0,0,0,0.3)'); g.addColorStop(1, 'rgba(0,0,0,0.8)')
  x.fillStyle = g; x.fillRect(0, 0, vw, vh)
}

function kick(): void {
  if (!running && cv) {
    running = true
    lastNow = performance.now()
    rafId = requestAnimationFrame(frame)
  }
}

function frame(now: number): void {
  if (!cv || !ctx) { running = false; return }
  const c = ctx
  const dt = now - lastNow; lastNow = now
  if (dt < 250) {
    // Running slow? Quietly lower the resolution.
    if (dt > 30) slow++; else if (slow > 0) slow--
    if (slow > 40 && pixBudget > 0.6e6) { pixBudget *= 0.75; slow = 0; resize() }
  }
  const t = now / 1000
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'
  c.clearRect(0, 0, cv.width, cv.height)
  c.setTransform(DPR, 0, 0, DPR, 0, 0)

  const keep: FxEvent[] = []
  for (const e of active) {
    const a = t - e.t0
    if (a > e.dur) continue
    keep.push(e)
    if (a < 0 || failed.has(e.name)) continue
    c.save()
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.shadowBlur = 0
    safe(e.name, () => EFFECTS[e.name].draw(c, a, e))
    c.restore()
  }
  active = keep

  let amp = 0
  shakes = shakes.filter((s) => {
    if (t < s.t0) return true
    const v = s.amp * Math.exp(-(t - s.t0) * s.decay)
    amp += v
    return v > 0.05
  })
  if (shakeEl) {
    if (amp > 0.2) {
      // Clip the page while shaking so the offset never flashes a scrollbar.
      if (!shaking) { savedOverflow = document.documentElement.style.overflowX; document.documentElement.style.overflowX = 'clip' }
      shakeEl.style.transform =
        `translate3d(${(noise1(t * 24, 1) * amp).toFixed(2)}px, ${(noise1(t * 26, 2) * amp).toFixed(2)}px, 0)`
      shaking = true
    } else if (shaking) {
      stopShake()
    }
  }

  if (!active.length && !shakes.length && !shaking) {
    running = false
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, cv.width, cv.height)
    return
  }
  rafId = requestAnimationFrame(frame)
}

/* ------------------------------------------------------------------ */
/* Drawing helpers (CSS pixels)                                        */
/* ------------------------------------------------------------------ */

const U = () => Math.min(W, H) / 800 // size unit: effects scale with the screen
const add = (c: C2D) => { c.globalCompositeOperation = 'lighter' }
const over = (c: C2D) => { c.globalCompositeOperation = 'source-over' }

function spr(c: C2D, img: Canvas, x: number, y: number, size: number, a: number): void {
  if (!(a > 0.004) || !(size > 0.5)) return
  c.globalAlpha = a > 1 ? 1 : a
  c.drawImage(img, x - size / 2, y - size / 2, size, size)
}

function rune(c: C2D, atlas: Canvas, idx: number, x: number, y: number, size: number, a: number, rot = 0): void {
  if (!(a > 0.004) || !(size > 0.5)) return
  const i = ((idx % RUNE_COUNT) + RUNE_COUNT) % RUNE_COUNT
  c.globalAlpha = a > 1 ? 1 : a
  const sx = (i % 8) * RC, sy = Math.floor(i / 8) * RC
  if (rot) {
    c.save(); c.translate(x, y); c.rotate(rot)
    c.drawImage(atlas, sx, sy, RC, RC, -size / 2, -size / 2, size, size)
    c.restore()
  } else {
    c.drawImage(atlas, sx, sy, RC, RC, x - size / 2, y - size / 2, size, size)
  }
}

function flash(c: C2D, a: number, rgb: RGB): void {
  a = reduced ? a * 0.3 : a
  if (a < 0.004) return
  over(c); c.globalAlpha = sat(a); c.fillStyle = css(rgb); c.fillRect(0, 0, W, H)
}

function dim(c: C2D, a: number): void {
  if (a < 0.004) return
  over(c)
  c.globalAlpha = sat(a); c.fillStyle = '#000'; c.fillRect(0, 0, W, H)
  if (VIG) { c.globalAlpha = sat(a * 1.4); c.drawImage(VIG, 0, 0, W, H) }
}

/** Radial screen-edge vignette or glow from a transparent centre. */
function edgeGlow(c: C2D, a: number, rgb: RGB, midStop = 0.55, midFactor = 0.35, additive = false): void {
  if (a < 0.004) return
  if (additive) add(c); else over(c)
  const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.16, W / 2, H / 2, Math.hypot(W, H) * 0.55)
  g.addColorStop(0, css(rgb, 0))
  g.addColorStop(midStop, css(rgb, a * midFactor))
  g.addColorStop(1, css(rgb, a))
  c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, 0, W, H)
}

function glowRing(c: C2D, x: number, y: number, r: number, w: number, a: number, rgb: RGB, a0 = 0, a1 = TAU, ccw = false): void {
  if (!(a > 0.004) || !(r > 0.5) || a0 === a1) return
  add(c); c.beginPath(); c.arc(x, y, r, a0, a1, ccw)
  c.strokeStyle = css(rgb); c.globalAlpha = sat(a * 0.3); c.lineWidth = w * 4; c.stroke()
  c.strokeStyle = css(mix(rgb, WHITE, 0.6)); c.globalAlpha = sat(a); c.lineWidth = w; c.stroke()
}

function glowLine(c: C2D, x0: number, y0: number, x1: number, y1: number, w: number, a: number, rgb: RGB): void {
  if (!(a > 0.004)) return
  add(c); c.lineCap = 'round'
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1)
  c.strokeStyle = css(rgb); c.globalAlpha = sat(a * 0.3); c.lineWidth = w * 4; c.stroke()
  c.strokeStyle = css(mix(rgb, WHITE, 0.6)); c.globalAlpha = sat(a); c.lineWidth = w; c.stroke()
}

function label(c: C2D, text: string, x: number, y: number, px: number, a: number, fill: string, font: string, glowRgb?: RGB): void {
  if (!text || a < 0.01) return
  over(c)
  c.font = `700 ${px.toFixed(1)}px ${font}`
  c.textAlign = 'center'; c.textBaseline = 'middle'
  c.globalAlpha = sat(a)
  c.lineJoin = 'round'; c.lineWidth = Math.max(2, px * 0.14)
  c.strokeStyle = 'rgba(12,8,6,0.9)'; c.strokeText(text, x, y)
  if (glowRgb && !lite) { c.shadowColor = css(glowRgb); c.shadowBlur = px * 0.5 }
  c.fillStyle = fill; c.fillText(text, x, y)
  c.shadowBlur = 0
}

/** Shrinks a font size until the text fits within maxW. */
function fitPx(c: C2D, text: string, px: number, font: string, maxW: number): number {
  c.font = `700 ${px.toFixed(1)}px ${font}`
  const w = c.measureText(text).width
  return w > maxW ? Math.max(12, px * maxW / w) : px
}

interface BurstOpts {
  n: number; life: [number, number]; speed: [number, number]; size: [number, number]
  sprites: Canvas[]; drag?: number; grav?: number; alpha?: number
}

/** Particles flying out from the origin with drag and optional gravity. */
function burst(c: C2D, e: FxEvent, a: number, o: BurstOpts): void {
  const n = Math.round(o.n * density), u = U()
  add(c)
  for (let i = 0; i < n; i++) {
    const life = lerp(o.life[0], o.life[1], R(e.seed, i, 1))
    if (a < 0 || a > life) continue
    const ang = R(e.seed, i, 2) * TAU
    const sp = lerp(o.speed[0], o.speed[1], R(e.seed, i, 3)) * u
    const d = o.drag ? (1 - Math.exp(-a * o.drag)) / o.drag : a
    const k = 1 - a / life
    const x = e.ox + Math.cos(ang) * sp * d
    const y = e.oy + Math.sin(ang) * sp * d + 0.5 * (o.grav ?? 0) * u * a * a
    const size = lerp(o.size[0], o.size[1], R(e.seed, i, 4)) * u * (0.5 + 0.5 * k)
    spr(c, o.sprites[i % o.sprites.length], x, y, size, k * (o.alpha ?? 1))
  }
}

interface StreamOpts {
  n: number; s0: number; s1: number; life: number; from: 'bottom' | 'origin'
  rise: [number, number]; size: [number, number]; sprites: Canvas[]
  radius?: number; swirl?: number; alpha?: number
}

/** Particles spawned over [s0, s1] seconds that rise and fade: from the bottom edge or around the origin. */
function stream(c: C2D, e: FxEvent, a: number, o: StreamOpts): void {
  const n = Math.round(o.n * density), u = U()
  add(c)
  for (let i = 0; i < n; i++) {
    const s = lerp(o.s0, o.s1, R(e.seed, i, 31)), age = a - s
    if (age < 0 || age > o.life) continue
    const rise = lerp(o.rise[0], o.rise[1], R(e.seed, i, 32)) * u
    let x: number, y: number
    if (o.from === 'bottom') {
      x = R(e.seed, i, 33) * W; y = H + 8 - age * rise
    } else {
      const ang = R(e.seed, i, 33) * TAU + (o.swirl ?? 0) * age
      const rad = (o.radius ?? 40) * (0.4 + 0.6 * R(e.seed, i, 34))
      x = e.ox + Math.cos(ang) * rad; y = e.oy + Math.sin(ang) * rad * 0.6 - age * rise
    }
    x += Math.sin(age * 1.7 + i) * 5 * u
    const size = lerp(o.size[0], o.size[1], R(e.seed, i, 35)) * u
    spr(c, o.sprites[i % o.sprites.length], x, y, size, Math.sin(age / o.life * Math.PI) * (o.alpha ?? 1))
  }
}

/** Runes lifting out of a DOM element's rectangle, as if it crumbles. */
function crumble(c: C2D, e: FxEvent, a: number, t0: number, span: number): void {
  if (!e.rect || !RUNE_GOLD || !SPR) return
  const n = Math.round(40 * density), u = U(), r = e.rect
  add(c)
  for (let i = 0; i < n; i++) {
    const s = t0 + R(e.seed, i, 61) * span * 0.6, age = a - s
    if (age < 0 || age > 1.1) continue
    const x = r.x + R(e.seed, i, 62) * r.w + Math.sin(age * 2 + i) * 8 * u
    const y = r.y + R(e.seed, i, 63) * r.h - age * lerp(40, 110, R(e.seed, i, 64)) * u
    const al = Math.min(1, age * 6) * (1 - age / 1.1)
    rune(c, RUNE_GOLD, i * 3 + (e.seed & 15), x, y, lerp(14, 24, R(e.seed, i, 65)) * u + 4, al, (R(e.seed, i, 66) - 0.5) * age)
    if (age < 0.25) spr(c, SPR.ember, x, y, 40 * u, (1 - age / 0.25) * 0.6)
  }
}

function bolt(c: C2D, seed: number, x0: number, y0: number, x1: number, y1: number, a: number, rgb: RGB): void {
  if (a <= 0.004) return
  add(c)
  c.beginPath()
  const steps = 14
  for (let k = 0; k <= steps; k++) {
    const u = k / steps, j = k === 0 || k === steps ? 0 : 1
    const x = lerp(x0, x1, u) + j * (R(seed, k, 41) - 0.5) * W * 0.08
    const y = lerp(y0, y1, u) + j * (R(seed, k, 42) - 0.5) * H * 0.03
    if (k) c.lineTo(x, y); else c.moveTo(x, y)
  }
  c.lineCap = 'round'; c.lineJoin = 'round'
  c.strokeStyle = css(rgb); c.globalAlpha = sat(a * 0.35); c.lineWidth = 10; c.stroke()
  c.strokeStyle = css(P.hot); c.globalAlpha = sat(a); c.lineWidth = 2.2; c.stroke()
}

/** Runes placed around a circle; `shown` (0..1) reveals them in order. */
function runeRing(c: C2D, atlas: Canvas, seed: number, x: number, y: number, r: number, rot: number, shown: number, a: number, size: number): void {
  if (a < 0.01 || shown <= 0) return
  add(c)
  const n = Math.max(8, Math.min(40, Math.round(TAU * r / (size * 1.5))))
  const m = Math.floor(n * sat(shown))
  for (let i = 0; i < m; i++) {
    const ang = rot + i * TAU / n
    rune(c, atlas, Math.floor(R(seed, i, 71) * RUNE_COUNT), x + Math.cos(ang) * r, y + Math.sin(ang) * r, size, a, ang + HALF_PI)
  }
}

/** Text written around a circle one character at a time. `colorAt(i)` colours each character. */
function inscribe(c: C2D, text: string, x: number, y: number, r: number, rot: number, shown: number, a: number, colorAt: (i: number) => RGB): void {
  if (a < 0.01 || shown <= 0) return
  const unit = text + '   •   '
  let px = Math.max(11, Math.min(22, 16 * U() + 6))
  c.font = `600 ${px}px ${P.titleFont}`
  let one = c.measureText(unit).width
  const room = TAU * r
  if (one > room) { px = Math.max(9, px * room / one); c.font = `600 ${px}px ${P.titleFont}`; one = c.measureText(unit).width }
  const reps = Math.max(1, Math.floor(room / one))
  const full = unit.repeat(reps)
  const gap = (room - c.measureText(full).width) / full.length // spread to close the ring
  const count = Math.floor(full.length * sat(shown))
  add(c)
  c.textAlign = 'center'; c.textBaseline = 'middle'
  let ang = rot
  for (let i = 0; i < count; i++) {
    const ch = full[i], w = c.measureText(ch).width + gap
    const mid = ang + w / 2 / r
    if (ch !== ' ') {
      const rgb = colorAt(i)
      c.save()
      c.globalAlpha = sat(a)
      c.fillStyle = css(mix(rgb, WHITE, 0.55))
      if (!lite) { c.shadowColor = css(rgb); c.shadowBlur = 6 }
      c.translate(x + Math.cos(mid) * r, y + Math.sin(mid) * r)
      c.rotate(mid + HALF_PI)
      c.fillText(ch, 0, 0)
      c.restore()
    }
    ang += w / r
  }
  c.shadowBlur = 0
}

/** Tapered rays from a common centre. */
function starburst(c: C2D, x: number, y: number, len: number, n: number, rot: number, a: number, seed: number, rgb: RGB): void {
  if (a < 0.01 || len < 1) return
  add(c)
  for (let pass = 0; pass < 2; pass++) {
    c.fillStyle = pass ? css(mix(rgb, WHITE, 0.6)) : css(rgb)
    c.globalAlpha = sat(pass ? a : a * 0.35)
    c.beginPath()
    for (let i = 0; i < n; i++) {
      const ang = rot + i * TAU / n + (R(seed, i, 81) - 0.5) * 0.12
      const L = len * lerp(0.7, 1, R(seed, i, 82)) * (i % 2 ? 0.8 : 1)
      const wb = (pass ? 3 : 9) * U() + 1
      const ca = Math.cos(ang), sa = Math.sin(ang)
      c.moveTo(x + sa * wb, y - ca * wb)
      c.lineTo(x + ca * L, y + sa * L)
      c.lineTo(x - sa * wb, y + ca * wb)
      c.closePath()
    }
    c.fill()
  }
}

/** A boss's art card: framed, gold-edged, drawn cover-fit into a rounded rectangle. */
function artCard(c: C2D, img: HTMLImageElement, cx: number, cy: number, maxW: number, maxH: number, scale: number, a: number): { w: number; h: number } {
  const ar = img.naturalWidth / Math.max(1, img.naturalHeight)
  let h = maxH, w = h * ar
  if (w > maxW) { w = maxW; h = w / ar }
  if (a < 0.01) return { w, h }
  const sw = w * scale, sh = h * scale, x = cx - sw / 2, y = cy - sh / 2, r = Math.min(sw, sh) * 0.04
  over(c)
  c.globalAlpha = sat(a)
  if (!lite) { c.shadowColor = css(P.ember, 0.8); c.shadowBlur = 40 * U() + 10 }
  c.fillStyle = '#0c0a09'
  c.beginPath(); c.roundRect(x, y, sw, sh, r); c.fill()
  c.shadowBlur = 0
  c.save()
  c.beginPath(); c.roundRect(x, y, sw, sh, r); c.clip()
  c.drawImage(img, x, y, sw, sh)
  // A gentle bottom shade so the frame reads as a card.
  const g = c.createLinearGradient(0, y + sh * 0.6, 0, y + sh)
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)')
  c.fillStyle = g; c.fillRect(x, y, sw, sh)
  c.restore()
  c.lineWidth = Math.max(2, 3 * U())
  c.strokeStyle = css(P.gold, a)
  c.beginPath(); c.roundRect(x, y, sw, sh, r); c.stroke()
  return { w, h }
}

interface TitleOpts {
  t0: number; t1: number; t2: number; t3: number
  maxPx: number; fill: string; glow?: RGB; spread?: number; subGlow?: RGB; subFill?: string
}

/** Centered title and optional subtitle for full-screen dungeon moments. */
function centerTitle(c: C2D, a: number, e: FxEvent, o: TitleOpts): void {
  const cx = W / 2, cy = H / 2
  if (e.text) {
    const ta = win(a, o.t0, o.t1, o.t2, o.t3)
    const px = fitPx(c, e.text, Math.max(26, Math.min(W * 0.06, o.maxPx)), P.titleFont, W * 0.86)
    const sp = reduced || !o.spread ? 1 : 1 + o.spread * (1 - eOut((a - o.t0) / 1.3))
    c.save(); c.translate(cx, cy - (e.sub ? px * 0.25 : 0)); c.scale(sp, 1)
    label(c, e.text, 0, 0, px, ta, o.fill, P.titleFont, o.glow)
    c.restore()
    if (e.sub) {
      const subA = win(a, o.t0 + 0.2, o.t1 + 0.2, o.t2, o.t3) * 0.95
      label(c, e.sub, cx, cy + px * 0.72, px * 0.42, subA, o.subFill ?? 'rgba(231,226,214,1)', P.titleFont, o.subGlow)
    }
  } else if (e.sub) {
    const px = fitPx(c, e.sub, Math.max(20, Math.min(W * 0.04, 40)), P.titleFont, W * 0.86)
    label(c, e.sub, cx, cy, px, win(a, o.t0 + 0.05, o.t1 + 0.05, o.t2, o.t3), o.subFill ?? 'rgba(231,226,214,1)', P.titleFont, o.glow)
  }
}

/** Label floating cleanly above a slot/origin. */
function slotLabel(c: C2D, e: FxEvent, fade: number, riseT: number, rgb: RGB): void {
  if (!e.text) return
  const u = U()
  const ty = Math.max(24, (e.rect ? e.rect.y : e.oy - 36 * u) - 24 * u - (reduced ? 0 : 18 * u * eOut(Math.max(0, riseT) / 1.2)))
  const px = fitPx(c, e.text, Math.max(18, Math.min(W * 0.036, 34)), P.titleFont, W * 0.84)
  label(c, e.text, e.ox, ty, px, fade, css(mix(rgb, WHITE, 0.45)), P.titleFont, rgb)
}

/* ------------------------------------------------------------------ */
/* The effects (a = seconds since start, e = origin, text, seed)      */
/* ------------------------------------------------------------------ */

const LOOT_DUR = [1.4, 1.6, 1.9, 2.3, 2.9]

const EFFECTS: Record<FxName, FxDef> = {
  // Stone columns grinding apart, a doorway opening
  roomOpen: {
    dur: 1.9,
    shake: [[0, 4, 4], [1.2, 3, 6]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      add(c)
      const cols = 7
      for (let k = 0; k < cols; k++) {
        const x = (k + 0.5) / cols * W + (R(e.seed, k, 1) - 0.5) * W / cols * 0.4
        const rise = eOut((a - 0.05 - k * 0.06) / 0.7)
        if (rise <= 0) continue
        const h = H * (0.45 + 0.3 * R(e.seed, k, 2)) * rise
        const w = (10 + 12 * R(e.seed, k, 3)) * u + 3
        const al = win(a, 0, 0.15, 1.1, 1.9) * (0.55 + 0.25 * Math.sin(a * 13 + k * 2))
        const g = c.createLinearGradient(0, H, 0, H - h)
        g.addColorStop(0, css(P.gold, 0.9)); g.addColorStop(0.35, css(P.ember, 0.35)); g.addColorStop(1, css(P.ember, 0))
        c.globalAlpha = sat(al); c.fillStyle = g
        c.beginPath()
        c.moveTo(x - w, H); c.lineTo(x - w * 0.3, H - h); c.lineTo(x + w * 0.3, H - h); c.lineTo(x + w, H)
        c.closePath(); c.fill()
      }
      glowLine(c, 0, H - 2, W, H - 2, 2 * u + 1, pulse(a, 1.2, 4) * 0.9, P.gold)
      stream(c, e, a, { n: 46, s0: 0, s1: 0.9, life: 1.1, from: 'bottom', rise: [60, 160], size: [10, 22], sprites: [S.gold, S.ember], alpha: 0.6 })
      crumble(c, e, a, 0, 1.2)
    },
  },

  // The floor lurching, columns sliding and locking
  shift: {
    dur: 2.2,
    shake: [[0, 9, 2.2], [1.12, 6, 5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const seams = 6
      for (let k = 0; k < seams; k++) {
        const rest = (k + 1) / (seams + 1) * W
        const dir = k % 2 ? 1 : -1
        const slide = 1 - eOut((a - 0.12 - k * 0.05) / 0.95)
        const x = rest + dir * slide * W * 0.09
        const al = win(a, 0.05, 0.3, 1.4, 2.1) * 0.5 + pulse(a, 1.12, 5) * 0.8
        glowLine(c, x, 0, x, H, 1.5 * u + 0.5, al, P.gold)
      }
      const ca = a - 1.12
      if (ca >= 0) {
        flash(c, 0.18 * pulse(ca, 0, 10), P.hot)
        const L = W * 0.5 * eOut(ca / 0.3)
        glowLine(c, e.ox - L, e.oy, e.ox + L, e.oy, 2.5 * u + 0.5, 1 - sstep(0.3, 1.0, ca), P.gold)
        burst(c, e, ca, { n: 36, life: [0.5, 1.0], speed: [80, 260], drag: 3, grav: 200, size: [10, 20], sprites: [S.ember, S.gold] })
      }
      stream(c, e, a, { n: 30, s0: 0.1, s1: 1.3, life: 1.0, from: 'bottom', rise: [40, 120], size: [8, 16], sprites: [S.gold], alpha: 0.45 })
    },
  },

  // Boom, lightning, a shockwave; then the boss's art card and name rise out of the dark
  bossReveal: {
    dur: 4.2,
    shake: [[0.02, 12, 2.5], [0.75, 5, 5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      dim(c, 0.86 * win(a, 0, 0.25, 3.6, 4.2))
      flash(c, 0.6 * pulse(a, 0.02, 6), P.hot)
      flash(c, 0.3 * pulse(a, 0.45, 9), P.storm)
      const ba = a - 0.45
      if (ba >= 0 && ba < 0.3) {
        bolt(c, e.seed, W * (0.3 + 0.4 * R(e.seed, 0, 5)), -10, W * (0.2 + 0.6 * R(e.seed, 0, 6)), H * 0.62, 1 - ba / 0.3, P.storm)
      }
      const sa = a - 0.05
      if (sa >= 0) {
        const r = Math.hypot(W, H) * 0.55 * (1 - Math.exp(-sa * 2.4))
        glowRing(c, W / 2, H / 2, r, 3 * u + 1, 1 - sa / 1.8, P.ember)
        glowRing(c, W / 2, H / 2, r * 0.8, 1.5 * u + 0.5, (1 - sa / 1.6) * 0.6, P.gold)
      }
      stream(c, e, a, { n: 70, s0: 0.3, s1: 3.2, life: 1.6, from: 'bottom', rise: [90, 240], size: [10, 22], sprites: [S.ember, S.gold], alpha: 0.8 })

      // Letterbox
      over(c)
      const bh = H * 0.09 * eOut(a / 0.35) * (1 - sstep(3.7, 4.2, a))
      c.globalAlpha = 1; c.fillStyle = '#000'
      c.fillRect(0, 0, W, bh); c.fillRect(0, H - bh, W, bh)

      // Art card, then the name under it
      const fade = win(a, 0.6, 1.0, 3.5, 4.0)
      let textY = H * 0.5
      if (e.img) {
        const cardMaxH = H * 0.46, cardMaxW = W * 0.42
        const cy = H * 0.4
        const scale = 0.85 + 0.15 * eBack((a - 0.6) / 0.5)
        add(c)
        spr(c, S.ember, W / 2, cy, Math.max(cardMaxW, cardMaxH) * 1.9, 0.5 * fade)
        const size = artCard(c, e.img, W / 2, cy, cardMaxW, cardMaxH, scale, fade)
        textY = cy + size.h / 2 + Math.max(30, H * 0.06)
      }
      if (e.text) {
        const ta = win(a, 0.75, 1.25, 3.4, 3.95)
        const px = fitPx(c, e.text, Math.max(26, Math.min(W * 0.06, 64)), P.titleFont, W * 0.86)
        const spread = 1 + 0.06 * (1 - eOut((a - 0.75) / 1.6))
        c.save(); c.translate(W / 2, textY); c.scale(spread, 1)
        label(c, e.text, 0, 0, px, ta, css(mix(P.gold, WHITE, 0.35)), P.titleFont, P.ember)
        c.restore()
        if (e.sub) label(c, e.sub, W / 2, textY + px * 0.95, px * 0.4, win(a, 1.0, 1.5, 3.4, 3.95) * 0.9, 'rgba(231,226,214,1)', P.titleFont)
      }
    },
  },

  // Boss turns Bloodied: dark dim, jagged crimson crack from centre, shard burst, crimson swell and title
  bossPhase2: {
    dur: 3.4,
    shake: [[0.15, 11, 2.6]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const cx = W / 2, cy = H / 2
      dim(c, 0.54 * win(a, 0, 0.14, 2.35, 3.35))
      const ca = a - 0.15
      if (ca >= 0) {
        flash(c, 0.46 * pulse(ca, 0, 6.5), P.crimson)
        add(c)
        spr(c, S.hot, cx, cy, 180 * u + 36, pulse(ca, 0, 4.5) * 0.9)
        spr(c, S.crimson, cx, cy, 340 * u + 60, pulse(ca, 0, 2.0) * 0.85)
        spr(c, S.ember, cx, cy, 220 * u + 40, pulse(ca, 0, 3.2) * 0.6)

        const grow = eOut(ca / 0.28)
        const crackA = win(ca, 0, 0.04, 0.85, 2.0)
        if (crackA > 0.004) {
          const branches = 6 + Math.floor(R(e.seed, 0, 10) * 4)
          const baseRot = R(e.seed, 0, 11) * TAU
          const segs = 5
          for (let b = 0; b < branches; b++) {
            const maxR = Math.min(W, H) * lerp(0.32, 0.48, R(e.seed, b, 12))
            let ang = baseRot + (b / branches) * TAU + (R(e.seed, b, 13) - 0.5) * (TAU / branches * 0.6)
            let px = cx, py = cy
            for (let s = 0; s < segs; s++) {
              const f0 = s / segs, f1 = (s + 1) / segs
              if (grow <= f0) break
              const tSeg = sat((grow - f0) / (f1 - f0))
              ang += (R(e.seed, b * 17 + s, 14) - 0.5) * 0.95
              const stepLen = (maxR / segs) * lerp(0.8, 1.25, R(e.seed, b * 17 + s, 15))
              const nx = px + Math.cos(ang) * stepLen
              const ny = py + Math.sin(ang) * stepLen
              const ex = lerp(px, nx, tSeg), ey = lerp(py, ny, tSeg)
              const col = mix(P.crimson, P.hot, Math.pow(1 - s / segs, 1.4) * 0.8)
              glowLine(c, px, py, ex, ey, (2.6 - s * 0.38) * u + 0.6, crackA * (1 - s * 0.08), col)
              if (s === 1 && tSeg >= 1 && R(e.seed, b, 16) > 0.42) {
                let fang = ang + (R(e.seed, b, 17) > 0.5 ? 0.58 : -0.58)
                let fx = nx, fy = ny
                for (let fs = 0; fs < 2; fs++) {
                  fang += (R(e.seed, b * 19 + fs, 18) - 0.5) * 0.6
                  const flen = (maxR / segs) * lerp(0.55, 0.9, R(e.seed, b * 19 + fs, 19))
                  const fnx = fx + Math.cos(fang) * flen, fny = fy + Math.sin(fang) * flen
                  glowLine(c, fx, fy, fnx, fny, (1.4 - fs * 0.3) * u + 0.4, crackA * 0.72, P.crimson)
                  fx = fnx; fy = fny
                }
              }
              px = nx; py = ny
            }
          }
        }

        burst(c, e, ca, { n: 46, life: [0.6, 1.45], speed: [170, 520], drag: 2.6, grav: 90, size: [10, 22], sprites: [S.crimson, S.ember, S.hot], alpha: 0.9 })
        const shards = Math.round(18 * density)
        add(c)
        for (let i = 0; i < shards; i++) {
          const life = lerp(0.55, 1.15, R(e.seed, i, 21))
          if (ca > life) continue
          const ang = R(e.seed, i, 22) * TAU
          const sp = lerp(220, 620, R(e.seed, i, 23)) * u
          const d = (1 - Math.exp(-ca * 2.8)) / 2.8
          const x = cx + Math.cos(ang) * sp * d
          const y = cy + Math.sin(ang) * sp * d + 0.5 * 180 * u * ca * ca
          const sz = lerp(6, 15, R(e.seed, i, 24)) * u + 2
          const rot = ang + (reduced ? 0 : ca * (R(e.seed, i, 25) - 0.5) * 8)
          const k = 1 - ca / life
          c.save()
          c.translate(x, y); c.rotate(rot)
          c.globalAlpha = sat(k * 0.9)
          c.fillStyle = css(mix(P.crimson, P.hot, k * 0.45))
          c.beginPath()
          c.moveTo(sz, 0); c.lineTo(-sz * 0.6, sz * 0.42); c.lineTo(-sz * 0.35, -sz * 0.48)
          c.closePath(); c.fill()
          c.restore()
        }
      }
      const swell = win(a, 0.2, 1.35, 2.0, 3.35)
      edgeGlow(c, swell * (reduced ? 0.3 : 0.52), P.crimson, 0.52, 0.32, false)
      centerTitle(c, a, e, {
        t0: 0.3, t1: 0.7, t2: 2.55, t3: 3.3,
        maxPx: 64, fill: css(mix(P.crimson, WHITE, 0.55)), glow: P.crimson, spread: 0.05, subGlow: P.crimson,
      })
    },
  },

  // A boss beaten: gold burst at centre, rising motes, then boss name and subtitle
  bossDefeated: {
    dur: 3.6,
    shake: [[0, 9, 3.2]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const cx = W / 2, cy = H / 2
      dim(c, 0.38 * win(a, 0, 0.15, 2.8, 3.6))
      flash(c, 0.42 * pulse(a, 0, 7), P.hot)
      add(c)
      spr(c, S.hot, cx, cy, 300 * u + 50, pulse(a, 0, 2.2))
      spr(c, S.gold, cx, cy, 420 * u + 80, pulse(a, 0, 1.4) * 0.75)
      spr(c, S.flare, cx, cy, (260 * u + 50) * eBack(a / 0.22), pulse(a, 0, 1.6))
      const len = Math.min(W, H) * (reduced ? 0.32 : 0.44) * eOut(a / 0.45)
      const rot = (reduced ? 0 : a * 0.16) + R(e.seed, 0, 9) * TAU
      starburst(c, cx, cy, len, 16, rot, 0.9 * (1 - sstep(0.9, 2.2, a)), e.seed, P.gold)
      glowRing(c, cx, cy, 24 + Math.min(W, H) * 0.42 * eOut(a / 0.9), 2.6 * u + 0.8, 1 - a / 1.3, P.gold)
      if (a > 0.14) {
        glowRing(c, cx, cy, 18 + Math.min(W, H) * 0.3 * eOut((a - 0.14) / 0.95), 1.5 * u + 0.5, (1 - (a - 0.14) / 1.2) * 0.75, P.ember)
      }
      burst(c, e, a, { n: 44, life: [0.7, 1.5], speed: [160, 480], drag: 2.6, grav: 40, size: [10, 20], sprites: [S.gold, S.hot, S.ember] })
      stream(c, e, a, { n: 56, s0: 0.1, s1: 2.4, life: 1.4, from: 'bottom', rise: [80, 200], size: [10, 20], sprites: [S.gold, S.hot], alpha: 0.75 })
      if (e.text) {
        const ta = win(a, 0.35, 0.75, 2.7, 3.45)
        const px = fitPx(c, e.text, Math.max(28, Math.min(W * 0.06, 64)), P.titleFont, W * 0.86)
        const spread = reduced ? 1 : 1 + 0.05 * (1 - eOut((a - 0.35) / 1.2))
        c.save(); c.translate(cx, cy - (e.sub ? px * 0.25 : 0)); c.scale(spread, 1)
        label(c, e.text, 0, 0, px, ta, css(mix(P.gold, WHITE, 0.35)), P.titleFont, P.gold)
        c.restore()
        if (e.sub) {
          label(c, e.sub, cx, cy + px * 0.72, px * 0.42, win(a, 0.55, 0.95, 2.7, 3.45) * 0.95, 'rgba(231,226,214,1)', P.titleFont, P.ember)
        }
      } else if (e.sub) {
        const px = fitPx(c, e.sub, Math.max(20, Math.min(W * 0.04, 40)), P.titleFont, W * 0.86)
        label(c, e.sub, cx, cy, px, win(a, 0.4, 0.8, 2.7, 3.45), 'rgba(231,226,214,1)', P.titleFont, P.gold)
      }
    },
  },

  // Sharp click and snap, a mechanism releasing
  trap: {
    dur: 0.9,
    shake: [[0.09, 7, 9]],
    start(e) { if (e.el) glitch(e.el) },
    draw(c, a, e) {
      const u = U(), S = SPR!
      flash(c, 0.45 * pulse(a, 0.09, 14), P.hot)
      const sa = a - 0.09
      if (sa >= 0) {
        add(c)
        spr(c, S.hot, e.ox, e.oy, 90 * u * (1 + sa * 2) + 20, pulse(sa, 0, 7))
        burst(c, e, sa, { n: 28, life: [0.25, 0.5], speed: [300, 700], drag: 6, size: [10, 18], sprites: [S.hot, S.ember] })
      }
      if (a > 0.06 && a < 0.42 && !reduced) {
        add(c)
        const step = Math.floor(a * 20)
        for (let i = 0; i < 3; i++) {
          const k = step * 7 + i
          if (R(e.seed, k, 51) < 0.35) continue
          const y = e.rect ? e.rect.y + R(e.seed, k, 52) * e.rect.h : e.oy + (R(e.seed, k, 52) - 0.5) * 160 * u
          const x0 = e.rect ? e.rect.x - 8 * u : e.ox - 120 * u - 30
          const w = e.rect ? e.rect.w + 16 * u : 240 * u + 60
          const h = (2 + 4 * R(e.seed, k, 53)) * u + 1, off = (R(e.seed, k, 54) - 0.5) * 18 * u
          c.globalAlpha = 0.5
          c.fillStyle = P.glitchA; c.fillRect(x0 + off, y, w, h)
          c.fillStyle = P.glitchB; c.fillRect(x0 - off, y + h, w, h * 0.6)
        }
      }
    },
  },

  // A hidden room condition revealed: an indigo rune circle writes it out
  condition: {
    dur: 3.0,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const fade = win(a, 0, 0.1, 2.4, 3.0)
      const base = e.rect ? Math.max(e.rect.w, e.rect.h) * 0.62 : Math.min(W, H) * 0.24
      const r = Math.max(70, Math.min(base, Math.min(W, H) * 0.45))
      const rot = a * 0.18 - HALF_PI
      add(c)
      spr(c, S.indigo, e.ox, e.oy, r * 2.6, 0.25 * fade)
      glowRing(c, e.ox, e.oy, r, 1.6 * u + 0.6, fade * 0.9, P.indigo, -HALF_PI, -HALF_PI + TAU * eOut(a / 0.55))
      glowRing(c, e.ox, e.oy, r * 0.84, u + 0.4, fade * 0.7, P.indigo, -HALF_PI, -HALF_PI - TAU * eOut((a - 0.1) / 0.55), true)
      const ticks = 24, shownTicks = Math.floor(ticks * eOut((a - 0.3) / 0.4))
      for (let k = 0; k < shownTicks; k++) {
        const ang = rot + k * TAU / ticks, ca = Math.cos(ang), sa = Math.sin(ang)
        glowLine(c, e.ox + ca * r * 0.86, e.oy + sa * r * 0.86, e.ox + ca * r * 0.9, e.oy + sa * r * 0.9, 0.8 * u + 0.4, fade * 0.6, P.indigo)
      }
      const text = e.text.trim()
      if (text) inscribe(c, text, e.ox, e.oy, r * 0.94, rot, sstep(0.45, 1.5, a), fade, () => P.indigo)
      else runeRing(c, RUNE_INDIGO!, e.seed, e.ox, e.oy, r * 0.94, rot, sstep(0.45, 1.5, a), fade, 14 * u + 6)
      spr(c, S.hot, e.ox, e.oy, r * 0.5, pulse(a, 1.5, 3) * 0.8)
      spr(c, S.indigo, e.ox, e.oy, r * 1.2, pulse(a, 1.5, 2) * 0.6)
    },
  },

  // Mystery chime: calm indigo rune at origin, soft chime ring pulse and rising indigo motes
  conditionMet: {
    dur: 1.7,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const fade = win(a, 0, 0.25, 1.1, 1.7)
      add(c)
      spr(c, S.indigo, e.ox, e.oy, 140 * u + 28, 0.36 * fade)
      if (RUNE_INDIGO) {
        rune(c, RUNE_INDIGO, e.seed, e.ox, e.oy, 46 * u + 16, fade * 0.78)
      }
      const ca = a - 0.35
      if (ca >= 0) {
        spr(c, S.hot, e.ox, e.oy, 70 * u + 14, pulse(ca, 0, 4.5) * 0.45)
        spr(c, S.indigo, e.ox, e.oy, 160 * u + 28, pulse(ca, 0, 2.8) * 0.45)
        glowRing(c, e.ox, e.oy, (18 + (reduced ? 55 : 95) * eOut(ca / 0.95)) * u + 6, 1.5 * u + 0.5, (1 - ca / 1.1) * 0.85, P.indigo)
      }
      stream(c, e, a, { n: 14, s0: 0.05, s1: 0.85, life: 0.95, from: 'origin', radius: 36 * u + 8, rise: [32, 72], size: [8, 14], sprites: [S.indigo, S.thils], alpha: 0.7 })
      if (e.text) {
        const px = fitPx(c, e.text, Math.max(20, Math.min(W * 0.04, 42)), P.titleFont, W * 0.84)
        label(c, e.text, e.ox, e.oy, px, win(a, 0.2, 0.45, 1.15, 1.65), css(mix(P.indigo, WHITE, 0.45)), P.titleFont, P.indigo)
      }
    },
  },

  // Loot: coins and a glow in the rarity's colour, growing into a full fanfare at legendary
  loot: {
    dur: (e) => LOOT_DUR[e.level],
    shake: (e) => (e.level >= 4 ? [[0.66, 7, 4], [1.08, 5, 5]] : e.level === 3 ? [[0.1, 3, 6]] : []),
    draw(c, a, e) {
      const u = U(), S = SPR!, L = e.level
      const rar = RARITIES[L]
      const hitT = L >= 4 ? 0.66 : 0 // legendary waits for the timpani roll
      if (L >= 4) {
        // Build-up: light gathers while the drum rolls
        add(c)
        spr(c, S.rarity[rar], e.ox, e.oy, (40 + 120 * eIn(a / hitT)) * u + 10, 0.3 + 0.6 * eIn(a / hitT))
        dim(c, 0.35 * win(a, 0, 0.4, 2.2, 2.9))
      }
      const h = a - hitT
      if (h < 0) return
      add(c)
      spr(c, S.gold, e.ox, e.oy, (160 + 60 * L) * u + 30, pulse(h, 0, 3) * 0.9)
      spr(c, S.rarity[rar], e.ox, e.oy, (120 + 90 * L) * u + 30, pulse(h, 0, 2.2) * (0.3 + 0.15 * L))
      if (L >= 2) spr(c, S.rarityFlare[rar], e.ox, e.oy, (140 + 60 * L) * u * eBack(h / 0.2), pulse(h, 0, 2.5))
      if (L >= 3) glowRing(c, e.ox, e.oy, (30 + (140 + 60 * (L - 3)) * eOut(h / 0.7)) * u + 8, 2 * u + 0.5, (1 - h / 0.9) * 0.9, e.rgb)
      if (L >= 4) {
        const len = Math.min(W, H) * 0.42 * eOut(h / 0.4)
        starburst(c, e.ox, e.oy, len, 16, h * 0.2 + R(e.seed, 0, 9) * TAU, 1 - sstep(1.0, 2.1, h), e.seed, P.gold)
        flash(c, 0.25 * pulse(h, 0, 8), P.hot)
      }
      // Coins arcing up and falling
      const n = Math.round([16, 24, 34, 44, 64][L] * density)
      for (let i = 0; i < n; i++) {
        const life = lerp(0.9, 1.4, R(e.seed, i, 1)) + L * 0.08
        if (h > life) continue
        const vx = (R(e.seed, i, 2) - 0.5) * (440 + 90 * L) * u, vy = -lerp(260, 560 + 60 * L, R(e.seed, i, 3)) * u
        const x = e.ox + vx * h, y = e.oy + vy * h + 0.5 * 1100 * u * h * h
        const k = 1 - h / life, glint = 0.6 + 0.4 * Math.sin(h * 30 + i)
        const img = i % 5 === 0 && L >= 1 ? S.rarity[rar] : i % 4 ? S.gold : S.hot
        spr(c, img, x, y, lerp(15, 27, R(e.seed, i, 4)) * u + 4, k * glint)
        if (i % 7 === 0 && L >= 1) spr(c, i % 2 ? S.flare : S.rarityFlare[rar], x, y, 40 * u + 8, k * glint * 0.8)
      }
      if (L >= 3) stream(c, e, h, { n: L >= 4 ? 50 : 26, s0: 0.1, s1: 1.2, life: 1.1, from: 'origin', radius: 90 * u + 20, swirl: 1.2, rise: [60, 140], size: [10, 18], sprites: [S.rarity[rar], S.gold], alpha: 0.8 })
      if (e.text) {
        const s = eBack(h / 0.28), px = Math.max(18, Math.min(W * 0.04, 40)) * (1 + 0.08 * L)
        const y = (e.rect ? e.rect.y : e.oy) - 18 * u - 50 * u * eOut(h / 1.5)
        c.save(); c.translate(e.ox, y); c.scale(s, s)
        label(c, e.text, 0, 0, px, win(h, 0, 0.06, LOOT_DUR[L] - hitT - 0.55, LOOT_DUR[L] - hitT - 0.05), css(mix(L ? e.rgb : P.gold, WHITE, 0.3)), P.labelFont, L ? e.rgb : P.gold)
        c.restore()
      }
    },
  },

  // Quantum Basalts: a crystal flare and a cool ring pulse
  spendBasalts: {
    dur: 1.2,
    draw(c, a, e) {
      const u = U(), S = SPR!
      glowRing(c, e.ox, e.oy, (18 + 90 * eOut(a / 0.6)) * u + 6, 1.6 * u + 0.5, 1 - a / 0.8, P.crystal)
      add(c)
      spr(c, S.ice, e.ox, e.oy, (110 * u + 20) * eBack(a / 0.18), pulse(a, 0, 3))
      spr(c, S.crystal, e.ox, e.oy, 120 * u + 20, pulse(a, 0, 4) * 0.7)
      burst(c, e, a, { n: 16, life: [0.4, 0.8], speed: [120, 260], drag: 4, size: [8, 14], sprites: [S.crystal, S.hot] })
    },
  },

  // Devotions: warm slow rings and rising motes
  spendDevotions: {
    dur: 1.9,
    draw(c, a, e) {
      const u = U(), S = SPR!
      for (const d of [0, 0.35]) {
        const ra = a - d
        if (ra >= 0) glowRing(c, e.ox, e.oy, (20 + 110 * eOut(ra / 1.2)) * u + 6, 2 * u + 0.5, (1 - ra / 1.4) * 0.8, P.gold)
      }
      add(c)
      spr(c, S.gold, e.ox, e.oy, 160 * u + 24, 0.6 * win(a, 0, 0.15, 0.6, 1.6))
      stream(c, e, a, { n: 18, s0: 0, s1: 0.8, life: 1.1, from: 'origin', radius: 40 * u + 8, rise: [40, 80], size: [10, 16], sprites: [S.gold], alpha: 0.8 })
    },
  },

  // Thils's Vault: the doors part on a blade of light, then it floods out with rays and a rune ring
  vaultOpen: {
    dur: 5.4,
    shake: [[0, 2.5, 0.8], [2.0, 11, 2.6]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const cx = W / 2, cy = H / 2
      dim(c, 0.7 * win(a, 0, 0.4, 4.6, 5.4))
      // The doors part: a widening wedge of light with bright edges
      const open = eIn(sat(a / 2.0)) * 0.5 + eOut(sat((a - 2.0) / 1.2)) * 0.5
      const gap = W * 0.04 + W * 0.6 * open
      const doorA = win(a, 0.05, 0.4, 3.4, 4.6)
      if (doorA > 0.01) {
        add(c)
        const g = c.createLinearGradient(cx - gap / 2, 0, cx + gap / 2, 0)
        g.addColorStop(0, css(P.gold, 0)); g.addColorStop(0.5, css(mix(P.gold, WHITE, 0.4), 0.55)); g.addColorStop(1, css(P.gold, 0))
        c.globalAlpha = doorA; c.fillStyle = g; c.fillRect(cx - gap / 2, 0, gap, H)
        const flick = 0.75 + 0.25 * noise1(a * 14, 3)
        glowLine(c, cx - gap / 2, 0, cx - gap / 2, H, 2 * u + 1, doorA * flick, P.gold)
        glowLine(c, cx + gap / 2, 0, cx + gap / 2, H, 2 * u + 1, doorA * flick, P.gold)
      }
      // Dust shaken loose from the doorframe
      stream(c, e, a, { n: 40, s0: 0, s1: 2.0, life: 1.2, from: 'bottom', rise: [40, 110], size: [8, 16], sprites: [S.stone, S.gold], alpha: 0.4 })
      const h = a - 2.0
      if (h < 0) return
      flash(c, 0.5 * pulse(h, 0, 6), P.hot)
      add(c)
      spr(c, S.gold, cx, cy, Math.max(W, H) * 1.1, 0.55 * win(h, 0, 0.1, 2.4, 3.4))
      spr(c, S.hot, cx, cy, 320 * u + 60, pulse(h, 0, 1.8))
      const len = Math.hypot(W, H) * 0.6 * eOut(h / 0.6)
      starburst(c, cx, cy, len, 22, h * 0.12 + R(e.seed, 0, 9) * TAU, 0.85 * (1 - sstep(2.2, 3.4, h)), e.seed, P.gold)
      glowRing(c, cx, cy, Math.hypot(W, H) * 0.55 * (1 - Math.exp(-h * 2.4)), 3 * u + 1, 1 - h / 1.6, P.gold)
      const rr = Math.min(W, H) * 0.3
      const ringA = win(h, 0.1, 0.5, 2.6, 3.4)
      glowRing(c, cx, cy, rr, 1.6 * u + 0.6, ringA * 0.9, P.gold, -HALF_PI, -HALF_PI + TAU * eOut((h - 0.1) / 0.8))
      runeRing(c, RUNE_GOLD!, e.seed, cx, cy, rr * 0.9, h * 0.25 - HALF_PI, eOut((h - 0.2) / 0.9), ringA, 16 * u + 6)
      runeRing(c, RUNE_THILS!, e.seed + 7, cx, cy, rr * 1.12, -h * 0.18, eOut((h - 0.4) / 0.9), ringA * 0.7, 12 * u + 5)
      burst(c, e, h, { n: 60, life: [0.8, 1.6], speed: [200, 560], drag: 2.5, grav: 60, size: [10, 22], sprites: [S.gold, S.hot, S.thils] })
      stream(c, e, h, { n: 70, s0: 0.1, s1: 2.6, life: 1.4, from: 'bottom', rise: [80, 220], size: [10, 20], sprites: [S.gold, S.thils], alpha: 0.75 })
      if (e.text) {
        const px = fitPx(c, e.text, Math.max(24, Math.min(W * 0.05, 56)), P.titleFont, W * 0.86)
        label(c, e.text, cx, H * 0.86, px, win(h, 0.4, 0.9, 2.6, 3.3), css(mix(P.gold, WHITE, 0.35)), P.titleFont, P.gold)
      }
    },
  },

  // A relic claimed: a prismatic flare and a rainbow ring that writes the relic's name
  relicClaimed: {
    dur: 3.2,
    shake: [[0, 4, 5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const fade = win(a, 0, 0.1, 2.5, 3.2)
      const r = Math.max(80, Math.min(Math.min(W, H) * 0.28, (e.rect ? Math.max(e.rect.w, e.rect.h) * 0.7 : Math.min(W, H) * 0.28)))
      const rot = a * 0.2 - HALF_PI
      add(c)
      spr(c, S.thils, e.ox, e.oy, r * 3, 0.35 * fade)
      spr(c, S.hot, e.ox, e.oy, 200 * u + 40, pulse(a, 0, 2.5))
      for (let i = 0; i < 6; i++) {
        const ang = i * TAU / 6 + a * 0.6
        const d = r * 0.35 * eOut(a / 0.5)
        spr(c, S.hueFlares[i], e.ox + Math.cos(ang) * d, e.oy + Math.sin(ang) * d, (90 * u + 20) * eBack((a - i * 0.04) / 0.25), pulse(a, 0.05 + i * 0.04, 1.6))
      }
      glowRing(c, e.ox, e.oy, r, 1.6 * u + 0.6, fade * 0.8, P.thils, -HALF_PI, -HALF_PI + TAU * eOut(a / 0.6))
      glowRing(c, e.ox, e.oy, r * 0.82, u + 0.4, fade * 0.6, P.gold, -HALF_PI, -HALF_PI - TAU * eOut((a - 0.1) / 0.6), true)
      const text = e.text.trim()
      const shift = a * 0.15
      if (text) inscribe(c, text, e.ox, e.oy, r * 0.91, rot, sstep(0.3, 1.4, a), fade, (i) => hue((i / 24 + shift) % 1))
      else runeRing(c, RUNE_THILS!, e.seed, e.ox, e.oy, r * 0.91, rot, sstep(0.3, 1.4, a), fade, 14 * u + 6)
      burst(c, e, a, { n: 42, life: [0.8, 1.5], speed: [120, 380], drag: 2.5, grav: -30, size: [8, 16], sprites: S.hues })
      stream(c, e, a, { n: 30, s0: 0.3, s1: 2.0, life: 1.1, from: 'origin', radius: r, swirl: 1.4, rise: [40, 90], size: [8, 14], sprites: S.hues, alpha: 0.8 * fade })
    },
  },

  // A Dormant relic woken at the Shrine: grey motes gather, it flickers, then ignites gold
  relicWake: {
    dur: 3.0,
    shake: [[1.2, 5, 5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      add(c)
      if (a < 1.25) {
        const n = Math.round(40 * density)
        for (let i = 0; i < n; i++) {
          const s = R(e.seed, i, 1) * 0.7, k = (a - s) / 0.5
          if (k < 0 || k > 1) continue
          const ang = R(e.seed, i, 2) * TAU, rad = lerp(110, 260, R(e.seed, i, 3)) * u * (1 - eIn(k))
          spr(c, S.stone, e.ox + Math.cos(ang) * rad, e.oy + Math.sin(ang) * rad, 12 * u + 4, 0.25 + 0.6 * k)
        }
        const build = eIn(a / 1.2), flick = 0.55 + 0.45 * Math.max(0, noise1(a * 18, 5))
        spr(c, S.gold, e.ox, e.oy, (50 + 150 * build) * u + 16, (0.15 + 0.6 * build) * flick)
      }
      const h = a - 1.2
      if (h < 0) return
      spr(c, S.hot, e.ox, e.oy, 260 * u + 40, pulse(h, 0, 2.6))
      spr(c, S.flare, e.ox, e.oy, (220 * u + 40) * eBack(h / 0.22), pulse(h, 0, 1.8))
      starburst(c, e.ox, e.oy, Math.min(W, H) * 0.3 * eOut(h / 0.45), 12, h * 0.3 + R(e.seed, 0, 9) * TAU, 1 - sstep(0.8, 1.7, h), e.seed, P.gold)
      glowRing(c, e.ox, e.oy, (30 + 200 * eOut(h / 0.8)) * u + 8, 2.2 * u + 0.6, 1 - h / 1.1, P.gold)
      glowRing(c, e.ox, e.oy, (20 + 130 * eOut((h - 0.15) / 0.8)) * u + 6, 1.2 * u + 0.4, (1 - (h - 0.15) / 1.0) * 0.7, P.gold)
      stream(c, e, h, { n: 34, s0: 0, s1: 1.0, life: 1.1, from: 'origin', radius: 60 * u + 14, swirl: 1.6, rise: [50, 120], size: [10, 18], sprites: [S.gold, S.hot], alpha: 0.85 })
      if (e.text) label(c, e.text, e.ox, (e.rect ? e.rect.y : e.oy - 80 * u) - 30 * u - 30 * u * eOut(h / 1.2), Math.max(18, Math.min(W * 0.035, 34)), win(h, 0.1, 0.3, 1.3, 1.8), css(mix(P.gold, WHITE, 0.35)), P.titleFont, P.gold)
    },
  },

  // Safe room entered: soft teal light breathing from the edges, calm centre ring and rising motes
  reprieve: {
    dur: 2.6,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const breathEnv = win(a, 0, 0.7, 1.35, 2.6)
      edgeGlow(c, breathEnv * (reduced ? 0.25 : 0.38), P.teal, 0.55, 0.3, true)
      add(c)
      spr(c, S.teal, e.ox, e.oy, 220 * u + 40, breathEnv * 0.42)
      const r = (reduced ? 50 + 40 * eOut(a / 2.2) : 28 + 115 * eOut(a / 2.2)) * u + 8
      glowRing(c, e.ox, e.oy, r, 1.6 * u + 0.5, win(a, 0.08, 0.45, 1.5, 2.5) * 0.7, P.teal)
      if (a > 0.25) {
        const r2 = (reduced ? 36 + 30 * eOut((a - 0.25) / 2.0) : 20 + 85 * eOut((a - 0.25) / 2.0)) * u + 6
        glowRing(c, e.ox, e.oy, r2, 1.1 * u + 0.4, win(a, 0.25, 0.55, 1.5, 2.4) * 0.45, mix(P.teal, WHITE, 0.25))
      }
      stream(c, e, a, { n: 28, s0: 0.05, s1: 1.5, life: 1.3, from: 'bottom', rise: [35, 85], size: [8, 16], sprites: [S.teal, S.hot], alpha: 0.55 })
      if (e.text) {
        const px = fitPx(c, e.text, Math.max(22, Math.min(W * 0.045, 48)), P.titleFont, W * 0.84)
        label(c, e.text, e.ox, e.oy, px, win(a, 0.25, 0.7, 1.7, 2.45), css(mix(P.teal, WHITE, 0.45)), P.titleFont, P.teal)
      }
    },
  },

  // Closing Ring tightens: dark stone borders close inward, lock with a thud and falling grit
  ringAdvance: {
    dur: 1.7,
    shake: [[1.05, 6, 5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const reach = reduced ? 1 : sstep(0, 1.02, a)
      const bx = Math.max(24, W * 0.1) * (0.2 + 0.8 * reach)
      const by = Math.max(24, H * 0.1) * (0.2 + 0.8 * reach)
      const fade = win(a, 0, 0.15, 1.15, 1.7)
      over(c)
      c.globalAlpha = 1
      const band = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number) => {
        const g = c.createLinearGradient(x0, y0, x1, y1)
        g.addColorStop(0, `rgba(14,12,11,${(fade * 0.78).toFixed(3)})`)
        g.addColorStop(0.55, `rgba(28,25,23,${(fade * 0.36).toFixed(3)})`)
        g.addColorStop(1, 'rgba(14,12,11,0)')
        c.fillStyle = g; c.fillRect(rx, ry, rw, rh)
      }
      band(0, 0, 0, by * 1.7, 0, 0, W, by * 1.7)
      band(0, H, 0, H - by * 1.7, 0, H - by * 1.7, W, by * 1.7)
      band(0, 0, bx * 1.7, 0, 0, 0, bx * 1.7, H)
      band(W, 0, W - bx * 1.7, 0, W - bx * 1.7, 0, bx * 1.7, H)

      const lock = pulse(a, 1.05, 7)
      const rimA = win(a, 0.05, 0.2, 1.2, 1.68) * 0.45 + lock * 0.7
      const rimRgb = mix(P.stone, P.ember, lock * 0.35)
      const lw = 1.6 * u + 0.5
      glowLine(c, bx, by, W - bx, by, lw, rimA, rimRgb)
      glowLine(c, bx, H - by, W - bx, H - by, lw, rimA, rimRgb)
      glowLine(c, bx, by, bx, H - by, lw, rimA, rimRgb)
      glowLine(c, W - bx, by, W - bx, H - by, lw, rimA, rimRgb)

      const ca = a - 1.05
      if (ca >= 0) {
        if (VIG) { over(c); c.globalAlpha = sat(pulse(ca, 0, 4) * 0.5); c.drawImage(VIG, 0, 0, W, H) }
        add(c)
        const n = Math.round(42 * density)
        const grav = (reduced ? 140 : 420) * u
        for (let i = 0; i < n; i++) {
          const age = ca - R(e.seed, i, 1) * 0.14
          const life = lerp(0.35, 0.62, R(e.seed, i, 2))
          if (age < 0 || age > life) continue
          const edge = i % 4, pos = R(e.seed, i, 3)
          let x0: number, y0: number, vx: number, vy: number
          if (edge === 0) {
            x0 = lerp(bx, W - bx, pos); y0 = by
            vx = (R(e.seed, i, 4) - 0.5) * 40 * u; vy = lerp(20, 90, R(e.seed, i, 5)) * u
          } else if (edge === 1) {
            x0 = bx; y0 = lerp(by, H - by, pos)
            vx = lerp(15, 70, R(e.seed, i, 4)) * u; vy = lerp(10, 60, R(e.seed, i, 5)) * u
          } else if (edge === 2) {
            x0 = W - bx; y0 = lerp(by, H - by, pos)
            vx = -lerp(15, 70, R(e.seed, i, 4)) * u; vy = lerp(10, 60, R(e.seed, i, 5)) * u
          } else {
            x0 = lerp(bx, W - bx, pos); y0 = H - by
            vx = (R(e.seed, i, 4) - 0.5) * 40 * u; vy = -lerp(30, 80, R(e.seed, i, 5)) * u
          }
          const px = x0 + vx * age
          const py = y0 + vy * age + 0.5 * grav * age * age
          spr(c, S.stone, px, py, lerp(8, 16, R(e.seed, i, 6)) * u + 2, (1 - age / life) * 0.75)
        }
      }
    },
  },

  // Character drops: dark red vignette pulsing twice like a heavy bell toll, with falling ash
  playerDown: {
    dur: 3.0,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const p1 = sstep(0, 0.22, a) * Math.exp(-Math.max(0, a - 0.22) * 1.4) * (1 - sstep(1.3, 1.65, a))
      const p2 = a > 1.05 ? sstep(1.05, 1.28, a) * Math.exp(-Math.max(0, a - 1.28) * 1.3) * (1 - sstep(2.5, 2.98, a)) : 0
      const vigA = Math.max(p1 * 0.65, p2 * 0.6)
      if (VIG && vigA > 0.004) {
        over(c); c.globalAlpha = sat(vigA * 0.55); c.drawImage(VIG, 0, 0, W, H)
      }
      edgeGlow(c, vigA * (reduced ? 0.45 : 0.72), P.crimson, 0.5, 0.28, false)
      over(c)
      const n = Math.round(28 * density)
      for (let i = 0; i < n; i++) {
        const age = a - R(e.seed, i, 1) * 1.4, life = 1.5
        if (age < 0 || age > life) continue
        const x = R(e.seed, i, 2) * W + Math.sin(age * 1.3 + i) * 10 * u
        const y = R(e.seed, i, 3) * H * 0.75 + age * lerp(22, 55, R(e.seed, i, 4)) * u
        spr(c, S.stone, x, y, lerp(8, 16, R(e.seed, i, 5)) * u + 3, Math.sin(age / life * Math.PI) * 0.38)
      }
      if (e.text) {
        const px = fitPx(c, e.text, Math.max(22, Math.min(W * 0.045, 48)), P.titleFont, W * 0.84)
        label(c, e.text, e.ox, e.oy, px, win(a, 0.15, 0.45, 2.2, 2.9), 'rgba(235,220,218,1)', P.titleFont, P.crimson)
      }
    },
  },

  // Character vanishes: an indigo spiral winding outward then inward with a faint maze rune glow
  playerVanished: {
    dur: 2.5,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const fade = win(a, 0, 0.25, 1.6, 2.45)
      const baseR = Math.min(W, H) * 0.18
      add(c)
      spr(c, S.indigo, e.ox, e.oy, baseR * 2.4, 0.28 * fade)
      spr(c, S.thils, e.ox, e.oy, baseR * 1.3, 0.22 * fade * (0.7 + 0.3 * Math.sin(a * 4)))
      if (RUNE_INDIGO) {
        rune(c, RUNE_INDIGO, e.seed, e.ox, e.oy, 44 * u + 14, fade * 0.55, reduced ? 0 : a * 0.25)
      }
      const rMaze = 52 * u + 16
      const rot0 = (reduced ? 0 : a * 0.5) - HALF_PI
      glowRing(c, e.ox, e.oy, rMaze, 1.2 * u + 0.4, fade * 0.45, P.indigo, rot0, rot0 + Math.PI * 1.35)
      glowRing(c, e.ox, e.oy, rMaze * 0.68, u + 0.3, fade * 0.35, P.thils, -rot0, -rot0 - Math.PI * 1.2, true)

      const n = Math.round(42 * density)
      for (let i = 0; i < n; i++) {
        const phase = R(e.seed, i, 1)
        const lt = sat((a - phase * 0.45) / 1.95)
        if (lt <= 0 || lt >= 1) continue
        const rad = (lerp(90, 210, R(e.seed, i, 2)) * u + 20) * Math.sin(Math.pow(lt, 0.8) * Math.PI)
        const ang = (i % 3) * (TAU / 3) + phase * TAU * 0.8 + (reduced ? 0.6 : 3.2) * lt + (R(e.seed, i, 3) - 0.5) * 0.4
        const x = e.ox + Math.cos(ang) * rad
        const y = e.oy + Math.sin(ang) * rad
        const al = Math.sin(lt * Math.PI) * (1 - lt * 0.35) * 0.8
        spr(c, i % 3 === 0 ? S.thils : S.indigo, x, y, lerp(8, 16, R(e.seed, i, 4)) * u + 3, al)
      }
      if (e.text) {
        const px = fitPx(c, e.text, Math.max(20, Math.min(W * 0.04, 42)), P.titleFont, W * 0.84)
        label(c, e.text, e.ox, e.oy, px, win(a, 0.15, 0.45, 1.7, 2.4), css(mix(P.indigo, WHITE, 0.4)), P.titleFont, P.thils)
      }
    },
  },

  // Fortune Die spent: a small die bounces to rest, then sparks crystal bright
  fortuneDie: {
    dur: 1.3,
    draw(c, a, e) {
      const u = U(), S = SPR!
      if (a < 1.12) {
        const dieFade = win(a, 0, 0.06, 0.82, 1.12)
        const sz = 14 * u + 8
        const settleT = sat(a / 0.8)
        const dx = lerp(e.ox + (R(e.seed, 0, 1) - 0.5) * 26 * u, e.ox, settleT)
        let hopY = 0
        if (!reduced && a < 0.8) {
          let t0 = 0, t1 = 0.28, h = 34 * u + 10
          if (a >= 0.67) { t0 = 0.67; t1 = 0.8; h = 5 * u + 2 }
          else if (a >= 0.5) { t0 = 0.5; t1 = 0.67; h = 11 * u + 3 }
          else if (a >= 0.28) { t0 = 0.28; t1 = 0.5; h = 20 * u + 6 }
          const k = (a - t0) / (t1 - t0)
          hopY = 4 * k * (1 - k) * h
        }
        const dy = e.oy - hopY
        const rot = reduced ? 0 : (1 - settleT) * (R(e.seed, 0, 2) > 0.5 ? 1 : -1) * 3.8
        add(c)
        spr(c, S.crystal, dx, dy, sz * 3.2, dieFade * 0.45)
        for (const bt of [0.28, 0.5, 0.67]) {
          spr(c, S.crystal, dx, e.oy, 28 * u + 8, pulse(a, bt, 16) * 0.35)
        }
        c.save()
        c.translate(dx, dy)
        c.rotate(rot)
        c.globalAlpha = 1
        c.beginPath(); c.roundRect(-sz / 2, -sz / 2, sz, sz, sz * 0.22)
        c.fillStyle = css(P.crystal, dieFade * 0.25); c.fill()
        c.strokeStyle = css(P.crystal, dieFade * 0.35); c.lineWidth = 4 * u + 1.5; c.stroke()
        c.strokeStyle = css(mix(P.crystal, WHITE, 0.65), dieFade * 0.95); c.lineWidth = 1.4 * u + 0.6; c.stroke()
        spr(c, S.hot, 0, 0, sz * 0.55, dieFade * 0.8)
        c.restore()
      }
      const sa = a - 0.8
      if (sa >= 0) {
        add(c)
        spr(c, S.ice, e.ox, e.oy, (72 * u + 18) * eBack(sa / 0.14), pulse(sa, 0, 4.5))
        spr(c, S.crystal, e.ox, e.oy, 76 * u + 16, pulse(sa, 0, 4) * 0.75)
        glowRing(c, e.ox, e.oy, (10 + 42 * eOut(sa / 0.4)) * u + 4, 1.2 * u + 0.4, (1 - sa / 0.45) * 0.8, P.crystal)
        burst(c, e, sa, { n: 10, life: [0.25, 0.45], speed: [60, 150], drag: 5, size: [6, 11], sprites: [S.crystal, S.hot], alpha: 0.85 })
      }
    },
  },

  // Fusion boon lands in its slot: twin blue orbs converge, bloom, and pulse in harmony
  fusionDone: {
    dur: 2.4,
    draw(c, a, e) {
      const u = U(), S = SPR!
      add(c)
      if (a < 0.96) {
        const spread = e.rect ? Math.max(e.rect.w * 0.6, 85 * u + 20) : 130 * u + 30
        const travel = reduced ? 0.25 * (1 - sstep(0, 0.9, a)) : 1 - eIn(a / 0.9)
        const dx = spread * travel
        const orbA = win(a, 0, 0.14, 0.86, 0.96)
        const orbSz = (64 + 28 * eIn(a / 0.9)) * u + 16
        for (const sx of [e.ox - dx, e.ox + dx]) {
          spr(c, S.blue, sx, e.oy, orbSz, orbA * 0.85)
          spr(c, S.hot, sx, e.oy, orbSz * 0.42, orbA * 0.9)
        }
        if (a > 0.4 && dx > 4) {
          glowLine(c, e.ox - dx, e.oy, e.ox + dx, e.oy, 1.4 * u + 0.4, win(a, 0.4, 0.7, 0.86, 0.95) * 0.65, P.blue)
        }
      }
      const h = a - 0.9
      if (h >= 0) {
        add(c)
        spr(c, S.blueFlare, e.ox, e.oy, (190 * u + 36) * eBack(h / 0.2), pulse(h, 0, 2.2))
        spr(c, S.hot, e.ox, e.oy, 160 * u + 30, pulse(h, 0, 2.8))
        spr(c, S.blue, e.ox, e.oy, 240 * u + 40, pulse(h, 0, 1.8) * 0.85)
        glowRing(c, e.ox, e.oy, (18 + 130 * eOut(h / 0.75)) * u + 6, 2 * u + 0.5, (1 - h / 1.0) * 0.9, P.blue)
        if (h > 0.12) {
          glowRing(c, e.ox, e.oy, (14 + 85 * eOut((h - 0.12) / 0.8)) * u + 4, 1.3 * u + 0.4, (1 - (h - 0.12) / 1.0) * 0.65, P.crystal)
        }
        burst(c, e, h, { n: 24, life: [0.45, 0.95], speed: [90, 240], drag: 3.4, size: [8, 16], sprites: [S.blue, S.hot], alpha: 0.9 })
        const beat = reduced ? 0.6 : 0.55 + 0.45 * Math.sin(h * 18)
        const beatEnv = win(h, 0.04, 0.18, 0.85, 1.45)
        spr(c, S.blue, e.ox, e.oy, (140 + (reduced ? 0 : 28 * Math.sin(h * 18))) * u + 24, beat * beatEnv * 0.55)
      }
      slotLabel(c, e, win(a, 0.85, 1.05, 1.85, 2.35), h, P.blue)
    },
  },

  // Evolution boon lands in its slot: purple motes gather with crackles, then bloom with starburst and arcs
  evolutionDone: {
    dur: 2.8,
    shake: [[1.1, 4.5, 5.5]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      add(c)
      if (a < 1.15) {
        const n = Math.round(38 * density)
        for (let i = 0; i < n; i++) {
          const s = R(e.seed, i, 1) * 0.65, k = (a - s) / 0.48
          if (k < 0 || k > 1) continue
          const ang = R(e.seed, i, 2) * TAU
          const rad = lerp(95, 230, R(e.seed, i, 3)) * u * (reduced ? 0.35 * (1 - k) : 1 - eIn(k))
          spr(c, i % 4 === 0 ? S.hot : S.purple, e.ox + Math.cos(ang) * rad, e.oy + Math.sin(ang) * rad, 10 * u + 4, 0.25 + 0.65 * k)
        }
        const build = eIn(a / 1.1), flick = reduced ? 0.8 : 0.55 + 0.45 * Math.max(0, noise1(a * 20, 7))
        spr(c, S.purple, e.ox, e.oy, (40 + 135 * build) * u + 16, (0.15 + 0.65 * build) * flick)
        if (a > 0.25) {
          const gStep = reduced ? 0 : Math.floor(a * 14)
          for (let i = 0; i < 3; i++) {
            if (R(e.seed, gStep * 5 + i, 85) < 0.35) continue
            const ang = R(e.seed, gStep * 5 + i, 86) * TAU
            const r0 = (16 + R(e.seed, i, 87) * 28) * u, r1 = r0 + (16 + R(e.seed, i, 88) * 18) * u
            const a1 = ang + (R(e.seed, gStep + i, 89) - 0.5) * 0.7
            glowLine(c, e.ox + Math.cos(ang) * r0, e.oy + Math.sin(ang) * r0, e.ox + Math.cos(a1) * r1, e.oy + Math.sin(a1) * r1, u + 0.3, build * 0.65, P.purple)
          }
        }
      }
      const h = a - 1.1
      if (h >= 0) {
        add(c)
        spr(c, S.hot, e.ox, e.oy, 230 * u + 36, pulse(h, 0, 2.6))
        spr(c, S.purple, e.ox, e.oy, 290 * u + 48, pulse(h, 0, 1.8) * 0.8)
        spr(c, S.purpleFlare, e.ox, e.oy, (200 * u + 36) * eBack(h / 0.2), pulse(h, 0, 1.9))
        starburst(c, e.ox, e.oy, Math.min(W, H) * (reduced ? 0.22 : 0.3) * eOut(h / 0.42), 12, (reduced ? 0 : h * 0.28) + R(e.seed, 0, 9) * TAU, 1 - sstep(0.75, 1.6, h), e.seed, P.purple)
        glowRing(c, e.ox, e.oy, (24 + 175 * eOut(h / 0.78)) * u + 8, 2.1 * u + 0.6, 1 - h / 1.1, P.purple)
        if (h > 0.12) {
          glowRing(c, e.ox, e.oy, (16 + 115 * eOut((h - 0.12) / 0.8)) * u + 5, 1.1 * u + 0.4, (1 - (h - 0.12) / 1.0) * 0.6, mix(P.purple, WHITE, 0.3))
        }
        const crackleA = (1 - h / 0.78) * (reduced ? 0.65 : 0.9)
        if (crackleA > 0.01) {
          const step = reduced ? 0 : Math.floor(h * 16)
          const bolts = reduced ? 4 : 6
          for (let b = 0; b < bolts; b++) {
            let ang = b * TAU / bolts + R(e.seed, b + step * 7, 91) * 0.7
            let px = e.ox + Math.cos(ang) * (16 * u + 4)
            let py = e.oy + Math.sin(ang) * (16 * u + 4)
            for (let seg = 0; seg < 3; seg++) {
              ang += (R(e.seed, b * 11 + seg + step * 13, 92) - 0.5) * 1.1
              const stepLen = lerp(18, 34, R(e.seed, b * 11 + seg, 93)) * u + 4
              const nx = px + Math.cos(ang) * stepLen
              const ny = py + Math.sin(ang) * stepLen
              glowLine(c, px, py, nx, ny, (1.4 - seg * 0.25) * u + 0.4, crackleA * (1 - seg * 0.18), P.purple)
              px = nx; py = ny
            }
          }
        }
        burst(c, e, h, { n: 26, life: [0.5, 1.1], speed: [100, 290], drag: 3, size: [8, 16], sprites: [S.purple, S.hot], alpha: 0.85 })
      }
      slotLabel(c, e, win(h, 0.05, 0.25, 1.15, 1.65), h, P.purple)
    },
  },

  // Party escapes with loot: warm golden light rising from the bottom, coin glints, and centre title
  extractSuccess: {
    dur: 3.2,
    draw(c, a, e) {
      const u = U(), S = SPR!
      const cx = W / 2, cy = H / 2
      const glowEnv = win(a, 0, 0.45, 2.0, 3.2)
      edgeGlow(c, glowEnv * (reduced ? 0.14 : 0.22), P.gold, 0.65, 0.25, true)
      if (glowEnv > 0.004) {
        add(c)
        const g = c.createLinearGradient(0, H, 0, H * 0.35)
        g.addColorStop(0, css(P.gold, glowEnv * (reduced ? 0.24 : 0.38)))
        g.addColorStop(0.45, css(P.ember, glowEnv * 0.14))
        g.addColorStop(1, css(P.gold, 0))
        c.globalAlpha = 1; c.fillStyle = g; c.fillRect(0, H * 0.35, W, H * 0.65)
      }
      add(c)
      spr(c, S.gold, cx, cy, 340 * u + 60, win(a, 0.25, 0.7, 2.1, 3.0) * 0.32)
      stream(c, e, a, { n: 56, s0: 0.05, s1: 2.1, life: 1.4, from: 'bottom', rise: [85, 200], size: [10, 22], sprites: [S.gold, S.hot, S.ember], alpha: 0.78 })
      const glints = Math.round(12 * density)
      add(c)
      for (let i = 0; i < glints; i++) {
        const s = 0.25 + R(e.seed, i, 11) * 1.4, age = a - s, life = 1.25
        if (age < 0 || age > life) continue
        const x = lerp(W * 0.12, W * 0.88, R(e.seed, i, 12)) + Math.sin(age * 2 + i) * 8 * u
        const y = lerp(H * 0.92, H * 0.48, R(e.seed, i, 13)) - age * lerp(45, 95, R(e.seed, i, 14)) * u
        const k = Math.sin(age / life * Math.PI)
        const shimmer = reduced ? 0.7 : 0.45 + 0.55 * Math.abs(Math.sin(age * 11 + i * 1.7))
        spr(c, S.gold, x, y, (14 + 8 * R(e.seed, i, 15)) * u + 4, k * shimmer * 0.85)
        spr(c, S.flare, x, y, (34 + 14 * R(e.seed, i, 15)) * u + 8, k * shimmer * 0.75)
      }
      centerTitle(c, a, e, {
        t0: 0.3, t1: 0.75, t2: 2.3, t3: 3.1,
        maxPx: 64, fill: css(mix(P.gold, WHITE, 0.35)), glow: P.gold, spread: 0.05, subGlow: P.ember,
      })
    },
  },

  // Final boss cleared and extracted: grand gold celebration with starburst, rings, two bursts, and title
  fullClear: {
    dur: 5.0,
    shake: [[0, 8, 2.8]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      const cx = W / 2, cy = H / 2
      dim(c, 0.42 * win(a, 0, 0.2, 4.1, 5.0))
      flash(c, 0.48 * pulse(a, 0, 5.5), P.gold)
      flash(c, 0.28 * pulse(a, 0, 9), P.hot)
      add(c)
      spr(c, S.hot, cx, cy, 360 * u + 60, pulse(a, 0, 1.8))
      spr(c, S.gold, cx, cy, Math.max(W, H) * 0.85, 0.45 * win(a, 0, 0.15, 3.2, 4.8))
      spr(c, S.flare, cx, cy, (320 * u + 60) * eBack(a / 0.25), pulse(a, 0, 1.2))
      const len = Math.hypot(W, H) * (reduced ? 0.35 : 0.52) * eOut(a / 0.5)
      starburst(c, cx, cy, len, 20, (reduced ? 0 : a * 0.14) + R(e.seed, 0, 9) * TAU, 0.9 * (1 - sstep(2.4, 4.4, a)), e.seed, P.gold)
      for (const [d, scale, w, rgb] of [[0, 0.5, 3, P.gold], [0.22, 0.42, 2.2, P.hot], [0.48, 0.34, 1.6, P.ember]] as const) {
        const ra = a - d
        if (ra >= 0) {
          glowRing(c, cx, cy, 24 + Math.min(W, H) * scale * eOut(ra / 1.15), w * u + 0.6, (1 - ra / 1.6) * 0.9, rgb)
        }
      }
      burst(c, e, a, { n: 54, life: [0.9, 1.8], speed: [180, 560], drag: 2.3, grav: 45, size: [10, 22], sprites: [S.gold, S.hot, S.ember] })
      stream(c, e, a, { n: 85, s0: 0.08, s1: 3.6, life: 1.5, from: 'bottom', rise: [90, 240], size: [10, 22], sprites: [S.gold, S.hot], alpha: 0.85 })
      const b2 = a - 1.6
      if (b2 >= 0) {
        flash(c, 0.22 * pulse(b2, 0, 7), P.gold)
        add(c)
        spr(c, S.hot, cx, cy, 260 * u + 40, pulse(b2, 0, 2.4) * 0.85)
        spr(c, S.flare, cx, cy, (240 * u + 40) * eBack(b2 / 0.22), pulse(b2, 0, 1.8) * 0.85)
        glowRing(c, cx, cy, 20 + Math.min(W, H) * 0.44 * eOut(b2 / 0.95), 2.4 * u + 0.6, (1 - b2 / 1.4) * 0.85, P.gold)
        burst(c, e, b2, { n: 48, life: [0.8, 1.6], speed: [160, 480], drag: 2.5, grav: 40, size: [10, 20], sprites: [S.gold, S.hot, S.ember] })
      }
      centerTitle(c, a, e, {
        t0: 0.35, t1: 0.85, t2: 3.9, t3: 4.85,
        maxPx: 68, fill: css(mix(P.gold, WHITE, 0.38)), glow: P.gold, spread: 0.06, subGlow: P.ember,
      })
    },
  },

  // Everyone is down: slow dark fade, falling stone dust, faint crimson edge glow, and late stone title
  partyWipe: {
    dur: 4.6,
    shake: [[0, 4.5, 0.9]],
    draw(c, a, e) {
      const u = U(), S = SPR!
      dim(c, 0.75 * win(a, 0, 1.5, 3.4, 4.6))
      edgeGlow(c, win(a, 0.1, 1.1, 3.2, 4.5) * (reduced ? 0.22 : 0.34), P.crimson, 0.5, 0.28, false)
      over(c)
      const n = Math.round(48 * density)
      const grav = (reduced ? 60 : 180) * u
      const fadeOut = 1 - sstep(3.5, 4.6, a)
      for (let i = 0; i < n; i++) {
        const s = R(e.seed, i, 1) * 2.4, age = a - s
        const life = lerp(1.6, 2.6, R(e.seed, i, 2))
        if (age < 0 || age > life) continue
        const x = R(e.seed, i, 3) * W + Math.sin(age * 1.1 + i) * 7 * u
        const vy0 = lerp(20, 75, R(e.seed, i, 4)) * u
        const y = -12 + vy0 * age + 0.5 * grav * age * age
        if (y > H + 20) continue
        const al = Math.sin(age / life * Math.PI) * 0.45 * fadeOut
        spr(c, S.stone, x, y, lerp(8, 18, R(e.seed, i, 5)) * u + 3, al)
      }
      centerTitle(c, a, e, {
        t0: 1.2, t1: 2.1, t2: 3.5, t3: 4.55,
        maxPx: 58, fill: css(mix(P.stone, WHITE, 0.22)), subFill: css(P.stone),
      })
    },
  },
}
