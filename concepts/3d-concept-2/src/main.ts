import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { buildRoom, names, seeded, type Built, type RoomKindPick } from './rooms'
import { makePlan, type Plan } from './layout'
import { makeCells, Field, type Cell } from './field'
import { cellTop, type HeightCtx } from './heights'
import { Props, runeStrip, stone } from './props'
import { Tokens } from './tokens'
import { Particles, lightShaft, darkness, Lightning } from './fx'
import { Warden } from './warden'
import { Sound } from './audio'
import { planShift, type TokenPos } from '../../../src/rules/shiftEffects'
import { shiftEffectOf } from '../../../src/rules/battleMap'

const $ = (id: string) => document.getElementById(id)!
// Virtual clock: review captures can slow time down to catch motion mid-frame.
let vt = performance.now() / 1000, lastReal = vt, timeScale = 1
const now = () => { const r = performance.now() / 1000; vt += (r - lastReal) * timeScale; lastReal = r; return vt }
const status = (t: string) => { $('status').textContent = t }

/* ---------------- Renderer and the parts of the scene that never change ---------------- */
let renderer: THREE.WebGLRenderer
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
} catch (e) {
  $('load').textContent = 'This device could not start WebGL, so the 3D map cannot draw here. The 2D map would be used instead.'
  throw e
}
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.AgXToneMapping
renderer.toneMappingExposure = 0.88
renderer.shadowMap.type = THREE.PCFSoftShadowMap
$('stage').appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x090c11)
scene.fog = new THREE.FogExp2(0x090c11, 0.03)
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 1.38; controls.minDistance = 3; controls.maxDistance = 60

const hemi = new THREE.HemisphereLight(0x96a2b4, 0x16171b, 0.7)
scene.add(hemi)
const key = new THREE.DirectionalLight(0xffe3c0, 2.4)
key.position.set(-5, 18, -3.5)
key.shadow.bias = -0.001; key.shadow.normalBias = 0.08
scene.add(key, key.target)
const rim = new THREE.DirectionalLight(0x7f93b8, 0.35)
rim.position.set(8, 5, 10)
scene.add(rim)
const abyss = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }))
abyss.rotation.x = -Math.PI / 2; abyss.position.y = -7
scene.add(abyss)
const parts = new Particles()
scene.add(parts.points)
const bolt = new Lightning()
scene.add(bolt.line)

const composer = new EffectComposer(renderer)
composer.addPass(new RenderPass(scene, camera))
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.38, 0.55, 0.82)
composer.addPass(bloom)
composer.addPass(new OutputPass())

const uniforms: Record<string, THREE.IUniform> = { uCam: { value: new THREE.Vector2(0, 1) }, uCut: { value: 1 }, uHalfN: { value: 5 }, uTime: { value: 0 }, uDark: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, uPulse: { value: 0 }, uGrid: { value: 1 }, uHalf: { value: 0 }, uVein: { value: 1 }, uSeam: { value: 1 } }
const sound = new Sound()
sound.prepare()

/* ---------------- State ---------------- */
type Quality = 'high' | 'medium' | 'low'
const S = {
  seed: 7, floor: 1, kind: 'combat' as RoomKindPick, dm: true, cam: 'play' as 'play' | 'top' | 'low',
  grid: true, route: true, quality: (matchMedia('(pointer:coarse)').matches ? 'low' : 'high') as Quality,
  trueExitShown: false, review: location.hash.startsWith('#r'),
}
let built: Built, plan: Plan, field: Field, props: Props, tokens: Tokens, warden: Warden | undefined
let roomGroup = new THREE.Group()
scene.add(roomGroup)
let ctx: HeightCtx
let variant = 0
let busyUntil = 0
let flicker = false
const shafts: THREE.Mesh[] = []
const sectionMarks: THREE.Mesh[] = []
const timeline: { t0: number; dur: number; fn: (k: number) => void; done?: () => void }[] = []
const tween = (dur: number, fn: (k: number) => void, done?: () => void) => timeline.push({ t0: now(), dur, fn, done })

/* ---------------- Building a room ---------------- */
function build(overrides: Record<string, unknown> = {}, opts: { instant?: boolean } = {}) {
  built = buildRoom(S.seed, S.floor, S.kind, overrides as never)
  variant = 0
  plan = makePlan(built.room, built.map, variant)
  scene.remove(roomGroup)
  roomGroup.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose() })
  roomGroup = new THREE.Group()
  scene.add(roomGroup)
  const n = plan.n
  uniforms.uHalf.value = (n / 2) % 1
  uniforms.uHalfN.value = n / 2
  const cells = makeCells(n, S.seed * 31 + n)
  field = new Field(cells, uniforms)
  roomGroup.add(field.mesh)
  ctx = { plan, raise: new Map(), holes: new Set(), falseWallOpen: false }
  for (const c of cells) {
    const s = c.sx >= 0 ? plan.sq[c.sy * n + c.sx] : null
    const playable = s && s.kind !== 'wall' && s.kind !== 'void' && !(s.kind === 'block' && s.top - s.h > 1.2) && c.sx > 0 && c.sy > 0 && c.sx < n - 1 && c.sy < n - 1
    const wallish = !s || s.kind === 'wall' || (s.kind === 'block' && s.wallish)
    const grid = wallish ? 2 : s && (playable || s.kind === 'door' || s.kind === 'entry') ? 1 : 0
    field.setLook(c.i, s && s.kind !== 'wall' ? 0.7 : 0.15, s?.feature === 'polished-floor' ? 1 : 0, grid)
  }
  field.onLand = (c, drop) => {
    if (drop > 1.2 && Math.random() < 0.05) { sound.play('columnLand', panOf(new THREE.Vector3(c.x, 0, c.z)), 0.5); parts.dust(c.x, field.top[c.i], c.z, 3) }
  }
  props = new Props(plan, built.room, built.map, field)
  roomGroup.add(props.group)
  tokens = new Tokens(n, field)
  roomGroup.add(tokens.group)
  built.party.forEach((p, i) => tokens.addPC(p.key, p.name, p.x, p.y, i, `art/portraits/portrait-${['03', '08', '12', '18'][i]}.webp`))
  warden = undefined
  for (const p of built.map.pieces) {
    if (p.kind === 'enemy') {
      const data = names.creatureData(p.id)
      tokens.addCreature(p.key, data?.name ?? p.id, p.id, data?.family ?? '', p.x, p.y, p.size, `art/creatures/${p.id}.webp`)
    }
    if (p.kind === 'boss' && p.id === 'bosses:tessellated-warden') {
      warden = new Warden(1.2)
      const half = n / 2
      warden.root.position.set(p.x + p.size / 2 - half, 0, p.y + p.size / 2 - half)
      roomGroup.add(warden.root)
    }
  }
  sectionMarks.length = 0
  if (S.kind === 'boss') arenaDressing()
  if (built.room.shape === 'tiered-stair' && !built.map.arena) plaque()
  setLighting()
  tokens.setView(S.dm)
  S.trueExitShown = false
  applyView()
  const route = plan.routes[built.room.trueExit] ?? Object.values(plan.routes)[0]
  if (route) props.setRoute(route)
  props.dmOnly.visible = S.dm
  const lim = n / 2 + 2
  parts.bounds = n / 2
  Object.assign(key.shadow.camera, { left: -lim - 3, right: lim + 3, top: lim + 3, bottom: -lim - 3, near: 1, far: 60 })
  key.shadow.camera.updateProjectionMatrix()
  ;(scene.fog as THREE.FogExp2).density = 0.42 / (n + 4)
  // The room rises out of the dark from the entrance.
  const entry = plan.entry[0] ?? { x: n / 2, y: n - 1 }
  const t = now()
  if (opts.instant) field.snap((c) => cellTop(c, ctx))
  else {
    field.snap(() => -12)
    const T = field.wave((c) => cellTop(c, ctx), t, { x: entry.x - n / 2, z: entry.y - n / 2 }, { speed: 0.07, jitter: 0.35, dur: 0.9 })
    busyUntil = t + T
    pulse(T + 1.2)
    sound.play(S.kind === 'boss' ? 'bossReveal' : 'roomOpen', 0, 0.9)
  }
  setCamera(S.cam, true)
  describe()
  renderTrickButtons()
  $('bossActs').hidden = S.kind !== 'boss'
  if (S.kind === 'boss') status('The Warden waits at the far end. Try Piston Floor, Columnar Slam or Bloodied.')
  else status(plan.unreachable.length ? `Warning: exits ${plan.unreachable.join(', ')} could not be reached.` : `Every exit is reachable from the entrance${plan.carved ? ` (${plan.carved} squares opened up to keep the route)` : ''}.`)
}

function arenaDressing() {
  // Gold octagon inlays around the four tall columns, as in the arena art.
  const n = plan.n, half = n / 2
  for (const p of built.map.pieces) {
    if (p.kind !== 'object' || p.id !== 'tall-column') continue
    const cx = p.x + 0.5 - half, cz = p.y + 0.5 - half
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.75, 1.82, 8), new THREE.MeshBasicMaterial({ color: 0xe0b060, transparent: true, opacity: 0.7, depthWrite: false }))
    ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.PI / 8; ring.position.set(cx, 0.08, cz)
    roomGroup.add(ring)
  }
}

function plaque() {
  // A carved rune plaque on the wall above the top tier.
  const n = plan.n, half = n / 2
  const top = Math.max(...plan.sq.filter((s) => s.kind === 'floor').map((s) => s.h))
  const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.18), [stone(), stone(), stone(), stone(),
    new THREE.MeshStandardMaterial({ map: runeStrip('#e9c27a', 8, 4, 1024, 320), roughness: 0.6, metalness: 0.2, emissive: 0xffffff, emissiveMap: runeStrip('#e9c27a', 8, 4, 1024, 320), emissiveIntensity: 0.12 }), stone()])
  const side = plan.entrySide
  const z = side === 'south' ? -half + 1.02 : side === 'north' ? half - 1.02 : 0
  const x = side === 'east' ? -half + 1.02 : side === 'west' ? half - 1.02 : 0
  m.position.set(x || 0, top + 1.3, z || 0)
  if (side === 'north') m.rotation.y = Math.PI
  if (side === 'east') m.rotation.y = Math.PI / 2
  if (side === 'west') m.rotation.y = -Math.PI / 2
  m.castShadow = true
  roomGroup.add(m)
}

function setLighting() {
  for (const s of shafts) roomGroup.remove(s)
  shafts.length = 0
  parts.shafts = []
  const L = built.room.lighting
  const rnd = seeded(S.seed + 5)
  const n = plan.n
  const lean = key.position.clone().normalize()
  flicker = L === 'flickering'
  key.intensity = L === 'dim-seam-light' ? 1.5 : L === 'bright-rune-light' ? 3.2 : L === 'golden-light' ? 0.8 : L === 'magical-darkness' ? 1.8 : 2.2
  hemi.intensity = L === 'bright-rune-light' ? 1.3 : L === 'dim-seam-light' ? 0.7 : 0.9
  hemi.groundColor.set(L === 'golden-light' ? 0x8a5a18 : 0x14161b)
  uniforms.uSeam.value = L === 'dim-seam-light' ? 2.2 : L === 'golden-light' ? 2.4 : 1
  const count = S.quality === 'low' ? 0 : L === 'bright-rune-light' ? 1 : 2
  for (let i = 0; i < count; i++) {
    const x = (rnd() - 0.5) * (n - 4), z = (rnd() - 0.5) * (n - 4) - 0.5, r = 0.9 + rnd() * 0.8
    const m = lightShaft(x, z, r, lean, L === 'dim-seam-light' ? 0.16 : 0.24)
    shafts.push(m); roomGroup.add(m)
    parts.shafts.push({ x, z, r })
  }
  for (const v of uniforms.uDark.value as THREE.Vector4[]) v.set(0, 0, 0, 0)
  if (L === 'magical-darkness') {
    const spots = [] as { x: number; y: number }[]
    for (let y = 2; y < n - 3; y++) for (let x = 2; x < n - 2; x++) if (plan.sq[y * n + x].kind === 'floor' && !built.party.some((p) => Math.abs(p.x - x) < 2 && Math.abs(p.y - y) < 2)) spots.push({ x, y })
    for (let i = 0; i < Math.min(3, spots.length); i++) {
      const s = spots.splice(Math.floor(rnd() * spots.length), 1)[0]
      const r = 0.8 + rnd() * 0.45, x = s.x - n / 2 + 0.5, z = s.y - n / 2 + 0.5
      ;(uniforms.uDark.value as THREE.Vector4[])[i].set(x, z, r, 1)
      roomGroup.add(darkness(x, z, r))
    }
  }
  if (L === 'golden-light') {
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight(0xffb84a, 4, 6, 1.4)
      l.position.set((rnd() - 0.5) * n * 0.7, -0.4, (rnd() - 0.5) * n * 0.7)
      roomGroup.add(l)
    }
  }
}

function describe() {
  const r = built.room
  const boss = S.kind === 'boss'
  $('room').textContent = boss ? 'The Tessellated Warden' : names.shape(r.shape)
  const bits = boss
    ? [`Floor ${r.floor} boss arena`, 'Large (70 ft)', names.lighting(r.lighting)]
    : [`Floor ${r.floor}`, `${names.size(r.size)} (${r.size === 'small' ? 30 : r.size === 'medium' ? 50 : 70} ft)`, names.elevation(r.elevation), names.lighting(r.lighting)]
  $('rolls').textContent = bits.join(' · ')
  const feats = boss ? ['Four tall columns', 'Piston Floor'] : r.terrain.map(names.terrain)
  const exits = boss ? '' : `${r.exits} exit${r.exits > 1 ? 's' : ''}`
  const tricks = S.dm && r.tricks.length ? ` · Tricks: ${r.tricks.map((t) => names.trick(t.id)).join(', ')}` : ''
  $('feats').textContent = [feats.join(', '), exits].filter(Boolean).join(' · ') + tricks
  $('seed').setAttribute('value', String(S.seed)); ($('seed') as HTMLInputElement).value = String(S.seed)
}

/* ---------------- View, camera, quality ---------------- */
function applyView() {
  props.dmOnly.visible = S.dm
  if (props.routeDots) props.routeDots.visible = S.dm && S.route
  tokens.setView(S.dm)
  props.setExitLights(S.dm || S.trueExitShown)
  $('viewDm').setAttribute('aria-pressed', String(S.dm)); $('viewPl').setAttribute('aria-pressed', String(!S.dm))
  document.body.classList.toggle('player', !S.dm)
  describe()
}

function camPose(mode: typeof S.cam) {
  const n = plan.n
  const portrait = camera.aspect < 0.85 ? 1.5 : 1
  const side = plan.entrySide
  const dir = side === 'south' ? new THREE.Vector3(0, 0, 1) : side === 'north' ? new THREE.Vector3(0, 0, -1) : side === 'east' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-1, 0, 0)
  if (mode === 'top') return { pos: dir.clone().multiplyScalar(0.02).setY((n * 2.05 + 4) * portrait), target: new THREE.Vector3(0, 0, 0) }
  if (mode === 'low') {
    const topH = Math.max(0, ...plan.sq.filter((q) => q.kind === 'floor').map((q) => q.h))
    return { pos: dir.clone().multiplyScalar(n / 2 + 1.6).setY(1.6 + topH * 0.35), target: dir.clone().multiplyScalar(-n / 4).setY(1.2 + topH * 0.55) }
  }
  const d = (S.kind === 'boss' ? n * 0.98 + 4 : n * 1.25 + 5) * portrait
  const a = THREE.MathUtils.degToRad(55)
  const tgt = S.kind === 'boss' ? dir.clone().multiplyScalar(-n * 0.1).setY(0.8) : dir.clone().multiplyScalar(0.6).setY(0.4)
  return { pos: dir.clone().multiplyScalar(Math.cos(a) * d).setY(Math.sin(a) * d).add(tgt).setY(Math.sin(a) * d), target: tgt }
}

function setCamera(mode: typeof S.cam, instant = false) {
  S.cam = mode
  const p = camPose(mode)
  for (const id of ['camPlay', 'camTop', 'camLow']) $(id).setAttribute('aria-pressed', String(id === { play: 'camPlay', top: 'camTop', low: 'camLow' }[mode]))
  const fov = mode === 'top' ? 24 : 38
  if (instant) { camera.position.copy(p.pos); controls.target.copy(p.target); camera.fov = fov; camera.updateProjectionMatrix(); controls.update(); return }
  const fp = camera.position.clone(), ft = controls.target.clone(), ff = camera.fov
  tween(1.0, (k) => { const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; camera.position.lerpVectors(fp, p.pos, e); controls.target.lerpVectors(ft, p.target, e); camera.fov = ff + (fov - ff) * e; camera.updateProjectionMatrix() })
}

function setQuality(q: Quality) {
  S.quality = q
  const hi = q === 'high', lo = q === 'low'
  renderer.shadowMap.enabled = !lo
  key.castShadow = !lo
  key.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024)
  key.shadow.map?.dispose(); (key.shadow as unknown as { map: null }).map = null
  field && (field.material.needsUpdate = true)
  parts.moteRate = lo ? 8 : 22
  $('qual').textContent = `Quality: ${q}`
  resize()
  if (plan) setLighting()
}

function resize() {
  const el = $('stage')
  const w = el.clientWidth, h = el.clientHeight
  const pr = S.quality === 'high' ? Math.min(devicePixelRatio, 2) : S.quality === 'medium' ? Math.min(devicePixelRatio, 1.5) : 1
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false)
  composer.setPixelRatio(pr); composer.setSize(w, h)
  camera.aspect = w / h
  // Keep the room centered in the space the control panel leaves free.
  const panel = w > 760 && !document.body.classList.contains('clean') ? 310 : 0
  if (panel) camera.setViewOffset(w, h, panel / 2, 0, w, h); else camera.clearViewOffset()
  camera.updateProjectionMatrix()
  parts.resize(h, camera.fov, pr)
  // Refit the camera when the screen flips between portrait and landscape.
  const portraitNow = camera.aspect < 0.85
  if (plan && portraitNow !== lastPortrait) setCamera(S.cam, true)
  lastPortrait = portraitNow
}
let lastPortrait = false
new ResizeObserver(resize).observe($('stage'))

/* ---------------- Helpers ---------------- */
const W = (sq: number) => sq - plan.n / 2 + 0.5
function panOf(p: THREE.Vector3) { const v = p.clone().project(camera); return Math.max(-1, Math.min(1, v.x)) }
function pulse(T: number) { tween(T, (k) => { uniforms.uPulse.value = k < 0.25 ? k / 0.25 : Math.pow(1 - (k - 0.25) / 0.75, 2) }) }
function shake(T: number, amp = 0.05) { tween(T, (k) => { roomGroup.position.set((Math.random() - 0.5) * amp * Math.sin(Math.PI * k), 0, (Math.random() - 0.5) * amp * Math.sin(Math.PI * k)) }, () => roomGroup.position.set(0, 0, 0)) }
const sqCells = (x: number, y: number) => field.cellsIn((c) => c.sx === x && c.sy === y)
const tokenSquares = () => new Set(tokens.list.map((t) => `${t.x},${t.y}`))

/* ---------------- Room actions ---------------- */
function shiftRoom() {
  if (now() < busyUntil) return
  sound.unlock()
  variant++
  const old = plan
  plan = makePlan(built.room, built.map, variant)
  ctx.plan = plan
  ctx.holes.clear()
  ctx.raise.clear()
  const a = Math.random() * Math.PI * 2, n = plan.n
  const t = now()
  const T = field.wave((c) => cellTop(c, ctx), t, { x: Math.cos(a) * n * 0.7, z: Math.sin(a) * n * 0.7 }, { ripple: 2.2, speed: 0.12, dur: 0.9 })
  busyUntil = t + T
  // Dust spills from the seams as the wave passes.
  for (let k = 0; k < 40; k++) {
    const c = field.cells[Math.floor(Math.random() * field.cells.length)]
    if (c.sx <= 0 || c.sy <= 0 || c.sx >= n - 1 || c.sy >= n - 1) continue
    setTimeout(() => parts.dust(c.x, field.top[c.i], c.z, 3, [0.55, 0.5, 0.43], 1.2, 0.4), Math.max(0, (field.t0[c.i] - t + field.dur[c.i] * 0.4) * 1000))
  }
  sound.play('shift', 0, 1); sound.play('shift', 0.4, 0.6, 0.9)
  pulse(T + 1.4); shake(T, 0.045)
  const route = plan.routes[built.room.trueExit] ?? Object.values(plan.routes)[0]
  if (route) props.setRoute(route)
  props.dmOnly.visible = S.dm; if (props.routeDots) props.routeDots.visible = S.dm && S.route
  status(`The room shifts. ${plan.unreachable.length ? 'Warning: an exit is cut off.' : 'Every exit is still reachable.'}`)
  void old
}

function dropPit(nearMiddle = false) {
  if (now() < busyUntil) return
  sound.unlock()
  const n = plan.n
  const route = new Set((plan.routes[built.room.trueExit] ?? []).map((q) => `${q.x},${q.y}`))
  const taken = tokenSquares()
  const spots: { x: number; y: number }[] = []
  for (let y = 2; y < n - 3; y++) for (let x = 2; x < n - 3; x++) {
    let ok = true
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const s = plan.sq[(y + dy) * n + x + dx], k = `${x + dx},${y + dy}`
      if (s.kind !== 'floor' || route.has(k) || taken.has(k) || ctx.holes.has(k)) ok = false
    }
    if (ok) spots.push({ x, y })
  }
  if (!spots.length) { status('No open floor off the route for a pit.'); return }
  const farFromTokens = (q: { x: number; y: number }) => tokens.list.every((t) => Math.max(Math.abs(t.x - q.x - 0.5), Math.abs(t.y - q.y - 0.5)) > 2.6)
  // For the review shot: a spot the play camera can see (open floor in front of it) and away from tokens.
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && ['floor', 'entry', 'door'].includes(plan.sq[y * n + x].kind)
  const seen = (q: { x: number; y: number }) => { let k = 0; for (let dy = 2; dy <= 4; dy++) for (let dx = -1; dx <= 2; dx++) if (open(q.x + dx, q.y + dy)) k++; return k }
  if (nearMiddle) spots.sort((a, b) => (farFromTokens(b) ? 1 : 0) - (farFromTokens(a) ? 1 : 0) || seen(b) - seen(a))
  const p = nearMiddle ? spots[0] : spots[Math.floor(Math.random() * spots.length)]
  const keys = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => `${p.x + dx},${p.y + dy}`)
  const ids = field.cellsIn((c) => keys.includes(`${c.sx},${c.sy}`) || (Math.hypot(c.x - (p.x + 1 - n / 2), c.z - (p.y + 1 - n / 2)) < 1.0 && c.sx >= 0 && plan.sq[c.sy * n + c.sx]?.kind === 'floor'))
  const center = new THREE.Vector3(p.x + 1 - n / 2, 0, p.y + 1 - n / 2)
  const t = now()
  field.drop(ids, t, { x: center.x, z: center.z })
  keys.forEach((k) => ctx.holes.add(k))
  sound.play('trap', panOf(center)); sound.play('pistonDrop', panOf(center), 0.9, 0.5)
  setTimeout(() => { for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; parts.dust(center.x + Math.cos(a) * 1.05, 0.1, center.z + Math.sin(a) * 1.05, 2, [0.42, 0.38, 0.33]) } shake(0.7, 0.03) }, 600)
  busyUntil = t + 1.6
  status(`A pit opens at ${sqName(p.x, p.y)} to ${sqName(p.x + 1, p.y + 1)}. The route to the true exit is untouched.`)
}
const sqName = (x: number, y: number) => 'ABCDEFGHIJKLMN'[x] + (y + 1)

function springTrick(id: string) {
  sound.unlock()
  const piece = built.map.pieces.find((p) => p.kind === 'trick' && p.id === id)
  if (!piece) return
  const tr = built.room.tricks.find((t) => t.id === id)
  if (tr) tr.revealed = true
  const mark = props.trickMarks.get(id)
  if (mark) { props.dmOnly.remove(mark); props.group.add(mark); (mark.material as THREE.MeshBasicMaterial).opacity = 0.9 }
  const n = plan.n, x = piece.x, y = piece.y
  const c = new THREE.Vector3(W(x), plan.sq[y * n + x].h, W(y))
  const pan = panOf(c)
  const t = now()
  const ids = sqCells(x, y)
  const alongX = plan.entrySide === 'south' || plan.entrySide === 'north'
  switch (id) {
    case 'snap-pillar': {
      const core = ids.filter((i) => Math.hypot(field.cells[i].x - c.x, field.cells[i].z - c.z) < 0.32)
      const base = new Map(core.map((i) => [i, field.top[i]]))
      ctxRaiseCells(core, (i) => base.get(i)! + 3, t, 0.12)
      setTimeout(() => ctxRaiseCells(core, (i) => base.get(i)!, now(), 0.9), 900)
      sound.play('snap', pan); parts.dust(c.x, c.y, c.z, 10)
      launchTokensAt(x, y)
      break
    }
    case 'static-vent': {
      field.shake(ids, t + 1.4)
      for (let k = 0; k < 4; k++) setTimeout(() => bolt.strike(c.clone().add(new THREE.Vector3(0, 0.05, 0)), c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.8, 0.6 + Math.random(), (Math.random() - 0.5) * 1.8)), now() + 0.25), k * 280)
      parts.sparks(c.x, c.y + 0.1, c.z, 60, [0.7, 0.85, 1.0], 2.2)
      sound.play('zap', pan)
      break
    }
    case 'shatter-step': {
      const run = field.cellsIn((cc) => cc.sx >= 0 && (alongX ? cc.sy === y && Math.abs(cc.sx - x) <= 1 : cc.sx === x && Math.abs(cc.sy - y) <= 1))
      field.shake(run, t + 0.5)
      for (const i of run) if (Math.random() < 0.5) parts.sparks(field.cells[i].x, field.top[i] + 0.05, field.cells[i].z, 3, [0.85, 0.85, 0.9], 1.6)
      ctxRaiseCells(run, (i) => field.top[i] - 0.08 - Math.random() * 0.1, t + 0.3, 0.3)
      sound.play('shatter', pan)
      break
    }
    case 'crushing-columns': {
      const sides = field.cellsIn((cc) => cc.sx >= 0 && (alongX ? Math.abs(cc.sx - x) === 1 && Math.abs(cc.sy - y) <= 1 : Math.abs(cc.sy - y) === 1 && Math.abs(cc.sx - x) <= 1) && plan.sq[cc.sy * n + cc.sx].kind === 'floor')
      const base = new Map(sides.map((i) => [i, field.top[i]]))
      ctxRaiseCells(sides, (i) => base.get(i)! + 2.4, t, 0.35)
      setTimeout(() => { sound.play('slam', pan); parts.dust(c.x, c.y + 0.4, c.z, 24, [0.5, 0.46, 0.4], 1.2, 1.5); shake(0.5, 0.06) }, 380)
      setTimeout(() => ctxRaiseCells(sides, (i) => base.get(i)!, now(), 1.0), 1300)
      break
    }
    case 'gate-shear': {
      const line = field.cellsIn((cc) => cc.sx > 0 && cc.sy > 0 && cc.sx < n - 1 && cc.sy < n - 1 && Math.abs((alongX ? cc.z - c.z : cc.x - c.x) - Math.sin((alongX ? cc.x : cc.z) * 2.3) * 0.12) < 0.2)
      field.drop(line, t - 0.4, { x: c.x, z: c.z })
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(alongX ? n - 2 : 0.5, alongX ? 0.5 : n - 2), new THREE.MeshBasicMaterial({ color: 0x8a6cff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }))
      glow.rotation.x = -Math.PI / 2; glow.position.set(alongX ? 0 : c.x, -1.2, alongX ? c.z : 0)
      roomGroup.add(glow)
      tween(1.2, (k) => { (glow.material as THREE.MeshBasicMaterial).opacity = k * 0.8 })
      const l = new THREE.PointLight(0x8a6cff, 6, 6, 1.5); l.position.set(c.x, -0.5, c.z); roomGroup.add(l)
      sound.play('shear', pan)
      break
    }
    case 'stride-vent': {
      const l = new THREE.PointLight(0xd8e6ff, 40, 10, 1.5); l.position.set(c.x, c.y + 0.6, c.z); roomGroup.add(l)
      tween(0.9, (k) => { l.intensity = 40 * (1 - k) }, () => roomGroup.remove(l))
      parts.sparks(c.x, c.y + 0.2, c.z, 90, [0.85, 0.9, 1.0], 4)
      sound.play('zap', pan); sound.play('blink', pan, 0.7)
      break
    }
    case 'gravity-inversion-tile': {
      const t2 = tokens.list.filter((tk) => tk.x === x && tk.y === y)
      for (const tk of t2) tween(2.4, (k) => { tk.group.position.y += Math.sin(k * Math.PI) * 0.05 })
      parts.sparks(c.x, c.y, c.z, 40, [0.75, 0.65, 1.0], 1)
      sound.play('blink', pan); sound.play('shear', pan, 0.5)
      break
    }
    default: {
      parts.sparks(c.x, c.y + 0.1, c.z, 50, [1, 0.75, 0.4], 1.6)
      sound.play('trap', pan)
    }
  }
  status(`${names.trick(id)} springs at ${sqName(x, y)}.${S.dm ? '' : ' Its marker now shows for players.'}`)
  renderTrickButtons()
}

/** Animate specific columns to new heights. */
function ctxRaiseCells(ids: number[], to: (i: number) => number, t: number, dur: number) {
  for (const i of ids) {
    field.from[i] = field.top[i]; field.to[i] = to(i); field.t0[i] = t; field.dur[i] = dur
  }
  field.busy = true
}

function launchTokensAt(x: number, y: number) {
  for (const tk of tokens.list) if (tk.x === x && tk.y === y) { tk.hop = { from: tk.group.position.clone().setY(tk.group.position.y + 3), t0: now() + 0.15 } }
}

function revealExit() {
  sound.unlock()
  S.trueExitShown = true
  built.room.revealed.trueExit = true
  props.setExitLights(true)
  const d = plan.doors.find((q) => q.exit === built.room.trueExit)
  if (d) sound.play('lens', panOf(new THREE.Vector3(W(d.x), 0, W(d.y))), 0.6)
  status(`The true exit is revealed: doorway ${built.room.trueExit}${d ? ` on the ${d.side} wall` : ''}.`)
}

function revealEnemies() {
  sound.unlock()
  tokens.revealAll()
  sound.play('trap', 0, 0.5)
  status('Enemies revealed to players.')
}

/* ---------------- Boss actions ---------------- */
function pistonFloor() {
  if (!warden || now() < busyUntil) return
  sound.unlock()
  const effect = shiftEffectOf('tessellated-warden')!
  const pcs: TokenPos[] = tokens.list.filter((t) => t.kind === 'pc').map((t) => ({ key: t.key, x: t.x, y: t.y }))
  let res = planShift({ ...built.map, areas: [] }, effect, pcs, { phase: warden.bloodied ? 2 : 1, random: Math.random })
  // Keep at least one of each outcome so the shift reads (the app's rule picks each at random).
  for (let k = 1; k < 30 && new Set((res.map.areas ?? []).map((a) => a.kind)).size < 2; k++) res = planShift({ ...built.map, areas: [] }, effect, pcs, { phase: warden.bloodied ? 2 : 1, random: seeded(S.seed * 13 + k) })
  ctx.raise.clear()
  for (const o of sectionMarks) roomGroup.remove(o)
  sectionMarks.length = 0
  const t = now()
  for (const a of res.map.areas ?? []) {
    if (!a.key.startsWith('section:')) continue
    const up = a.kind === 'raised'
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.32, 1.4, 6), new THREE.MeshBasicMaterial({ color: up ? 0xf0c46a : 0x9c7bff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.PI / 6
    ring.position.set(a.x + a.w / 2 - plan.n / 2, (up ? 3 : -2) + 0.06, a.y + a.h / 2 - plan.n / 2)
    roomGroup.add(ring); sectionMarks.push(ring)
    tween(1.6, (k) => { (ring.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 1.5) * 0.85 })
    for (let dy = 0; dy < a.h; dy++) for (let dx = 0; dx < a.w; dx++) ctx.raise.set(`${a.x + dx},${a.y + dy}`, a.kind === 'raised' ? 3 : -2)
    const c = new THREE.Vector3(a.x + a.w / 2 - plan.n / 2, 0, a.y + a.h / 2 - plan.n / 2)
    sound.play(a.kind === 'raised' ? 'pistonRise' : 'pistonDrop', panOf(c), 0.9, Math.random() * 0.2)
    setTimeout(() => parts.dust(c.x, a.kind === 'raised' ? 3 : -1.8, c.z, 16, [0.5, 0.46, 0.4], 1, 1.6), 900)
  }
  const T = field.wave((c) => cellTop(c, ctx), t, { x: warden.root.position.x, z: warden.root.position.z }, { speed: 0.03, jitter: 0.12, dur: 0.85 })
  busyUntil = t + T
  sound.play('shift', 0, 0.8)
  pulse(T + 1); shake(T, 0.05)
  const nameOf = (k: string) => tokens.list.find((tk) => tk.key === k)?.name ?? k
  const notes = res.notes.map((s) => s.replace(/pc:\d+/g, (m) => nameOf(m)))
  status(`Piston Floor: three sections rise 15 ft or drop 10 ft.${notes.length ? ' ' + notes.join('. ') + '.' : ''}`)
}

function columnarSlam() {
  if (!warden) return
  sound.unlock()
  const pcs = tokens.list.filter((t) => t.kind === 'pc')
  const wp = warden.root.position
  const target = pcs.sort((a, b) => tokens.center(a).distanceTo(wp) - tokens.center(b).distanceTo(wp))[0]
  if (!target) return
  const old = { x: target.x, y: target.y }
  const tc = tokens.center(target)
  warden.slam(tc, () => {
    // Push 10 ft away, and a 5 ft pillar rises in the old space.
    const dir = tc.clone().sub(wp).setY(0).normalize()
    const nx = Math.max(1, Math.min(plan.n - 2, old.x + Math.round(dir.x * 2))), ny = Math.max(1, Math.min(plan.n - 2, old.y + Math.round(dir.z * 2)))
    tokens.moveTo(target, nx, ny, now())
    ctx.raise.set(`${old.x},${old.y}`, 1)
    const ids = sqCells(old.x, old.y)
    ctxRaiseCells(ids, (i) => cellTop(field.cells[i], ctx), now(), 0.25)
    sound.play('slam', panOf(tc)); parts.dust(tc.x, 0.3, tc.z, 26, [0.5, 0.46, 0.4], 1.1, 1.2); shake(0.5, 0.07)
    status(`Columnar Slam hits ${target.name}: pushed 10 ft to ${sqName(nx, ny)}, and a 5 ft pillar rises at ${sqName(old.x, old.y)}.`)
  }, now())
}

function bloodied() {
  if (!warden) return
  sound.unlock()
  warden.setBloodied(!warden.bloodied)
  $('bloodied').setAttribute('aria-pressed', String(warden.bloodied))
  if (warden.bloodied) { pulse(2.5); shake(0.6, 0.05); sound.play('lens', 0, 1); sound.play('bossPhase2', 0, 0.6); status('Bloodied: the lens flares. One creature looking at it makes a Wisdom save or is drawn toward the meadow.') }
  else status('The Warden is no longer Bloodied.')
}

/* ---------------- Picking squares and tokens ---------------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
let downAt: { x: number; y: number; t: number } | null = null
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY, t: e.timeStamp }; sound.unlock() })
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8 || e.timeStamp - downAt.t > 450) { downAt = null; return }
  downAt = null
  const r = renderer.domElement.getBoundingClientRect()
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ndc, camera)
  const hitTok = tokens.hit(ray)
  if (hitTok && (S.dm || hitTok.kind === 'pc')) { tokens.select(hitTok); status(`${hitTok.name} selected. Click a square to move.`); return }
  if (!tokens.selected) return
  const h = ray.intersectObject(field.mesh)[0]
  if (!h) return
  const n = plan.n
  const x = Math.floor(h.point.x + n / 2), y = Math.floor(h.point.z + n / 2)
  if (x < 0 || y < 0 || x >= n || y >= n) return
  const s = plan.sq[y * n + x]
  if (s.kind === 'wall' || s.kind === 'void') { status('That square is a wall or the void.'); return }
  const sel = tokens.selected
  const feet = 5 * Math.max(Math.abs(x - sel.x), Math.abs(y - sel.y))
  tokens.moveTo(sel, x, y, now())
  status(`${sel.name} moves ${feet} ft to ${sqName(x, y)}.`)
})

/* ---------------- UI ---------------- */
function renderTrickButtons() {
  const box = $('tricks')
  box.innerHTML = ''
  for (const t of built.room.tricks) {
    const b = document.createElement('button')
    b.textContent = `${t.revealed ? 'Spring again: ' : 'Spring '}${names.trick(t.id)}`
    b.onclick = () => springTrick(t.id)
    box.appendChild(b)
  }
  $('trickRow').hidden = !built.room.tricks.length || S.kind === 'boss'
}

const on = (id: string, fn: () => void) => $(id).addEventListener('click', () => { sound.unlock(); fn() })
on('panelToggle', () => { const c = document.body.classList.toggle('collapsed'); $('panelToggle').setAttribute('aria-expanded', String(!c)) })
on('newRoom', () => { S.seed = 1 + Math.floor(Math.random() * 99999); build() })
on('shift', shiftRoom)
on('pit', () => dropPit())
on('reveal', revealExit)
on('enemies', revealEnemies)
on('piston', pistonFloor)
on('slam', columnarSlam)
on('bloodied', bloodied)
on('viewDm', () => { S.dm = true; applyView() })
on('viewPl', () => { S.dm = false; applyView() })
on('camPlay', () => setCamera('play'))
on('camTop', () => setCamera('top'))
on('camLow', () => setCamera('low'))
on('grid', () => { S.grid = !S.grid; uniforms.uGrid.value = S.grid ? 1 : 0; $('grid').setAttribute('aria-pressed', String(S.grid)) })
on('route', () => { S.route = !S.route; if (props.routeDots) props.routeDots.visible = S.dm && S.route; $('route').setAttribute('aria-pressed', String(S.route)) })
on('sound', () => { const v = sound.toggle(); $('sound').setAttribute('aria-pressed', String(v)); $('sound').textContent = v ? 'Sound on' : 'Sound off' })
on('qual', () => setQuality(S.quality === 'high' ? 'medium' : S.quality === 'medium' ? 'low' : 'high'))
$('floor').addEventListener('change', (e) => { S.floor = Number((e.target as HTMLSelectElement).value); build() })
$('kind').addEventListener('change', (e) => { S.kind = (e.target as HTMLSelectElement).value as RoomKindPick; build() })
$('seedForm').addEventListener('submit', (e) => { e.preventDefault(); S.seed = Number(($('seed') as HTMLInputElement).value) || 1; build() })
$('shots').addEventListener('change', (e) => { const v = (e.target as HTMLSelectElement).value; if (v) shot(v) })
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || e.metaKey || e.ctrlKey) return
  const k = e.key.toLowerCase()
  const map: Record<string, () => void> = { s: shiftRoom, p: () => dropPit(), n: () => $('newRoom').click(), g: () => $('grid').click(), v: () => setCamera(S.cam === 'play' ? 'top' : S.cam === 'top' ? 'low' : 'play') }
  if (map[k]) { sound.unlock(); map[k]() }
})

/* ---------------- Review shots (fixed seeds) ---------------- */
const SHOTS: Record<string, { seed: number; floor: number; kind: RoomKindPick; o: Record<string, unknown>; cam: typeof S.cam; then?: () => void; wait?: number }> = {
  r1: { seed: 101, floor: 1, kind: 'combat', o: { shape: 'column-forest', size: 'medium', elevation: 1, lighting: 'dim-seam-light' }, cam: 'play' },
  r2: { seed: 202, floor: 1, kind: 'combat', o: { shape: 'split-chamber', size: 'medium', elevation: 1, lighting: 'bright-rune-light' }, cam: 'top' },
  r3: { seed: 303, floor: 2, kind: 'combat', o: { shape: 'tiered-stair', size: 'medium', elevation: 1, lighting: 'dim-seam-light' }, cam: 'low' },
  r4: { seed: 404, floor: 1, kind: 'combat', o: { shape: 'column-forest', size: 'large', elevation: 1, lighting: 'dim-seam-light' }, cam: 'play', then: () => dropPit(true), wait: 0.8 },
  r5: { seed: 505, floor: 1, kind: 'combat', o: { shape: 'hex-hall', size: 'large', elevation: 1, lighting: 'magical-darkness', terrain: ['shrine-to-thils', 'low-columns'] }, cam: 'low' },
  r6: { seed: 606, floor: 1, kind: 'boss', o: { lighting: 'dim-seam-light' }, cam: 'play' },
  r7: { seed: 606, floor: 1, kind: 'boss', o: { lighting: 'dim-seam-light' }, cam: 'top', then: () => pistonFloor(), wait: 1.4 },
}
function shot(name: string) {
  const s = SHOTS[name]
  if (!s) return
  S.seed = s.seed; S.floor = s.floor; S.kind = s.kind; S.cam = s.cam
  ;($('floor') as HTMLSelectElement).value = String(s.floor); ($('kind') as HTMLSelectElement).value = s.kind
  build(s.o, { instant: true })
  if (s.then) s.then()
}

/* ---------------- Loop ---------------- */
let last = now(), frames = 0, fpsT = now(), first = true
renderer.setAnimationLoop(() => {
  const t = now(), dt = Math.min(0.05, t - last)
  last = t
  uniforms.uTime.value = t % 1000
  for (let i = timeline.length - 1; i >= 0; i--) {
    const tw = timeline[i], k = Math.min(1, (t - tw.t0) / tw.dur)
    tw.fn(k)
    if (k >= 1) { timeline.splice(i, 1); tw.done?.() }
  }
  if (flicker) key.intensity = 1.2 + 1.0 * Math.max(0, Math.sin(t * 0.8)) * (0.85 + 0.15 * Math.sin(t * 13))
  field.update(t)
  props.update(t)
  tokens.update(t)
  warden?.update(t, camera)
  for (const s of shafts) (s.material as THREE.ShaderMaterial).uniforms.uTime.value = t
  parts.update(dt)
  bolt.update(t)
  controls.update()
  const cd = new THREE.Vector2(camera.position.x - controls.target.x, camera.position.z - controls.target.z)
  const pitch = Math.atan2(camera.position.y - controls.target.y, cd.length())
  if (cd.lengthSq() > 1e-4) (uniforms.uCam.value as THREE.Vector2).copy(cd.normalize())
  uniforms.uCut.value = pitch > 1.25 ? 0 : 1
  if (S.quality === 'low') renderer.render(scene, camera); else composer.render()
  if (first) { first = false; const l = $('load'); l.style.opacity = '0'; setTimeout(() => l.remove(), 600) }
  // Lower the quality once if this device can't keep up (not in review shots).
  frames++
  if (!S.review && t - fpsT > 4) {
    const fps = frames / (t - fpsT)
    if (fps < 28 && S.quality !== 'low') setQuality(S.quality === 'high' ? 'medium' : 'low')
    frames = 0; fpsT = t; S.review = true
  }
})

/* ---------------- Start ---------------- */
resize()
setQuality(S.quality)
if (location.hash.includes('clean')) document.body.classList.add('clean')
const startShot = location.hash.slice(1).replace('-clean', '')
if (SHOTS[startShot]) shot(startShot)
else build()
;(window as unknown as Record<string, unknown>).__c2 = { pick: (cx: number, cy: number) => { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); const t = tokens.hit(ray); const f = ray.intersectObject(field.mesh)[0]; return { tok: t?.name ?? null, field: f ? [f.point.x, f.point.z] : null, rect: [r.left, r.top, r.width, r.height] } }, screenOf: (key: string) => { const t = tokens.list.find((k) => k.key === key)!; const v = t.group.position.clone().setY(t.group.position.y + 0.3).project(camera); const r = renderer.domElement.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height } }, timeScale: (v: number) => { now(); timeScale = v }, shot, shiftRoom, dropPit, springTrick, pistonFloor, columnarSlam, bloodied, revealExit, revealEnemies, setCamera, S, get plan() { return plan }, get built() { return built }, get field() { return field } }
export type { Cell }
