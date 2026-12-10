// Raking overhead light shafts, soft floor light pools, and drifting dust motes
// confined strictly inside each shaft volume. All tunable values live in map-3d.json.
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import { arenaOf } from '../../rules/battleMap'
import type { RoomLook } from '../../rules/map3dLook'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'

export interface ShaftsDustTopViewConfig {
  fadeDeg: [number, number]
  keep: number
}

export interface ShaftsDustConfig {
  perShaft: number
  size: number
  brightness: number
  drift: number
  sway: number
  topView?: ShaftsDustTopViewConfig
}

/** The hard shaft boss arenas get on the open floor in front of the boss; fields here replace the matching ones in ShaftsConfig for it. */
export interface ShaftsBossConfig {
  /** Whether boss arenas get the shaft at all. */
  enabled: boolean
  /** Squares in front of the boss (toward the room's middle) where the shaft lands, measured from the boss token's edge. */
  frontDistance: number
  radius: [number, number]
  length: number
  tiltDeg: number
  color: [number, number, number]
  opacity: number
  edgeSoftness: number
  floorPool: number
  /** Squares over which the shaft fades out as it nears the room's wall faces, so it never paints a flat patch on the wall. */
  wallFade: number
  /** The beam is this much brighter at its foot than at its top (0 = even); the foot fade is boss.footFade. */
  floorBoost: number
  footFade: number
  /** World height in squares over which the beam fades in from the floor, so it has no hard cut where it meets the floor (0 = off). */
  floorFade: number
  /** The floor pool is stretched along the beam's lean by this factor (1 = round), into a soft ellipse. */
  poolStretch: number
  /** Exponent of the floor pool's falloff to zero at its edge (higher = softer, tighter pool). */
  poolFalloff: number
  dust: ShaftsDustConfig
}

export interface ShaftsConfig {
  maxShafts: number
  radius: [number, number]
  length: number
  tiltDeg: number
  color: [number, number, number]
  opacity: number
  edgeSoftness: number
  footFade: number
  topFade: number
  floorPool: number
  /** Ordinary shafts: no wall fade and an even beam (0); a boss's hard shaft sets both in shafts.boss. */
  wallFade: number
  floorBoost: number
  /** Ordinary shafts keep their look: no world-height floor fade, a round pool, the original falloff. */
  floorFade?: number
  poolStretch?: number
  poolFalloff?: number
  minSpacing: number
  wallClearance: number
  stairBias: boolean
  dust: ShaftsDustConfig
  boss: ShaftsBossConfig
}

export const SHAFTS = map3dData.shafts as unknown as ShaftsConfig

export interface ShaftPlacement {
  x: number
  z: number
  floor: number
  radius: number
  /** A boss arena's hard shaft: drawn with the shafts.boss settings (sharper edge, brighter, more dust). */
  hard?: boolean
  /** Hard shaft only: world distance from the room's centre to the inner face of the wall ring, the edge its wallFade works from. */
  roomHalf?: number
}

const SHAFT_LAYOUT_SALT = 0x51a7f3c9
const SHAFT_AXIS_SALT = 0x3f8c2a51
const SHAFT_DUST_SALT = 0x2d4e8b17
const BOSS_SHAFT_SALT = 0x7b3e19d5
const SHAFT_RADIAL_SEGMENTS = 24
const SHAFT_TOP_FLARE = 1.3
const FLOOR_POOL_RADIUS_SCALE = 1.3
const FLOOR_POOL_LIFT = 0.02
const DUST_MAX_START_FRAC = 0.85
const SHAFT_RENDER_ORDER = 2

const UP = new THREE.Vector3(0, 1, 0)

function isWalkableKind(kind: Plan['sq'][number]['kind']): boolean {
  return kind === 'floor' || kind === 'entry' || kind === 'door'
}

/** True when every square within Chebyshev distance < clearance is walkable (any height). */
function hasWallClearance(plan: Plan, gx: number, gy: number, clearance: number): boolean {
  if (clearance <= 0) return true
  const reach = Math.ceil(clearance) - 1
  const { n, sq } = plan
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const x = gx + dx
      const y = gy + dy
      if (x < 0 || y < 0 || x >= n || y >= n) return false
      const s = sq[y * n + x]
      if (!s || !isWalkableKind(s.kind)) return false
    }
  }
  return true
}

function shuffleInPlace<T>(items: T[], rand: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const tmp = items[i]
    items[i] = items[j]
    items[j] = tmp
  }
}

function pickSpaced<T extends { gx: number; gy: number }>(
  source: readonly T[],
  picked: T[],
  target: number,
  minSpacing: number,
): void {
  for (const c of source) {
    if (picked.length >= target) break
    let spaced = true
    for (const p of picked) {
      if (Math.max(Math.abs(c.gx - p.gx), Math.abs(c.gy - p.gy)) < minSpacing) {
        spaced = false
        break
      }
    }
    if (!spaced) continue
    picked.push(c)
  }
}

/** Deterministically pick up to min(count, maxShafts) spaced walkable squares for overhead shafts. */
export function shaftLayout(plan: Plan, seed: number, count: number, data: ShaftsConfig = SHAFTS): ShaftPlacement[] {
  const target = Math.min(Math.max(0, Math.floor(count)), data.maxShafts)
  if (target <= 0) return []

  const { n, sq } = plan
  const half = n / 2
  const candidates: { gx: number; gy: number; h: number; clear: boolean; stairRise: number | null }[] = []
  let maxStairRise = -Infinity
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const s = sq[gy * n + gx]
      if (s && isWalkableKind(s.kind)) {
        const rise =
          data.stairBias && plan.stairRise && s.stair
            ? plan.stairRise(gx - half + 0.5, gy - half + 0.5)
            : null
        if (rise !== null && rise > maxStairRise) maxStairRise = rise
        candidates.push({
          gx,
          gy,
          h: s.h,
          clear: hasWallClearance(plan, gx, gy, data.wallClearance),
          stairRise: rise,
        })
      }
    }
  }
  if (candidates.length === 0) return []

  const rand = seeded((seed ^ SHAFT_LAYOUT_SALT) >>> 0)
  const cleared = candidates.filter((c) => c.clear)
  const picked: { gx: number; gy: number; h: number }[] = []

  // In tiered-stair rooms, bias the first shaft onto the upper half of the climb.
  if (data.stairBias && plan.stairRise && Number.isFinite(maxStairRise)) {
    const minRise = maxStairRise * 0.5
    const upperStair = candidates.filter((c) => c.stairRise !== null && c.stairRise >= minRise)
    const upperClear = upperStair.filter((c) => c.clear)
    const stairPool = upperClear.length > 0 ? upperClear : upperStair
    if (stairPool.length > 0) {
      picked.push(stairPool[Math.floor(rand() * stairPool.length)])
    }
  }

  // Prefer squares well clear of walls/obstacles; fall back only when too few qualify.
  if (picked.length < target) {
    if (cleared.length >= target) {
      shuffleInPlace(cleared, rand)
      pickSpaced(cleared, picked, target, data.minSpacing)
    } else {
      const fallback = candidates.filter((c) => !c.clear)
      shuffleInPlace(cleared, rand)
      pickSpaced(cleared, picked, target, data.minSpacing)
      shuffleInPlace(fallback, rand)
      pickSpaced(fallback, picked, target, data.minSpacing)
    }
  }

  const [rMin, rMax] = data.radius
  return picked.map((p) => ({
    x: p.gx - half + 0.5,
    z: p.gy - half + 0.5,
    floor: p.h,
    radius: rMin + rand() * (rMax - rMin),
  }))
}

/** The settings of a boss arena's hard shaft: the ordinary ones with the shafts.boss fields laid over them. */
export function hardShaftData(data: ShaftsConfig = SHAFTS): ShaftsConfig {
  const { boss } = data
  return {
    ...data,
    radius: boss.radius,
    length: boss.length,
    tiltDeg: boss.tiltDeg,
    color: boss.color,
    opacity: boss.opacity,
    edgeSoftness: boss.edgeSoftness,
    floorPool: boss.floorPool,
    wallFade: boss.wallFade,
    floorBoost: boss.floorBoost,
    footFade: boss.footFade,
    floorFade: boss.floorFade,
    poolStretch: boss.poolStretch,
    poolFalloff: boss.poolFalloff,
    dust: boss.dust,
  }
}

/**
 * The hard shaft of a boss arena: it lands on the open floor in front of the boss token (toward the room's middle),
 * on the walkable square nearest that point that is clear of walls, tokens and objects. Null outside a boss arena.
 */
export function bossShaftPlacement(
  plan: Plan,
  look: Pick<RoomLook, 'arena' | 'structure'>,
  seed: number,
  data: ShaftsConfig = SHAFTS,
): ShaftPlacement | null {
  if (!data.boss.enabled || !look.arena) return null
  const arena = arenaOf(look.arena)
  const boss = arena?.tokens[0]
  if (!boss) return null

  const { n, sq } = plan
  const half = n / 2
  const size = Math.max(1, Math.ceil(boss.size))
  const bx = boss.x + size / 2
  const by = boss.y + size / 2
  const dx = half - bx
  const dy = half - by
  const alongY = Math.abs(dy) >= Math.abs(dx)
  const reach = size / 2 + data.boss.frontDistance
  const tx = alongY ? bx : bx + Math.sign(dx || 1) * reach
  const ty = alongY ? by + Math.sign(dy || 1) * reach : by

  const keepOff: { x: number; y: number; w: number; h: number }[] = [{ x: boss.x, y: boss.y, w: size, h: size }]
  for (const t of arena?.tokens ?? []) {
    const s = Math.max(1, Math.ceil(t.size))
    keepOff.push({ x: t.x, y: t.y, w: s, h: s })
  }
  for (const s of look.structure) {
    if (s.kind === 'object') keepOff.push({ x: s.x, y: s.y, w: s.w, h: s.h })
  }

  let best: { gx: number; gy: number; h: number; dist: number } | null = null
  for (let gy = 0; gy < n; gy++) {
    for (let gx = 0; gx < n; gx++) {
      const s = sq[gy * n + gx]
      if (!s || !isWalkableKind(s.kind)) continue
      if (!hasWallClearance(plan, gx, gy, data.wallClearance)) continue
      if (keepOff.some((r) => gx >= r.x && gx < r.x + r.w && gy >= r.y && gy < r.y + r.h)) continue
      const dist = Math.hypot(gx + 0.5 - tx, gy + 0.5 - ty)
      if (!best || dist < best.dist - 1e-9) best = { gx, gy, h: s.h, dist }
    }
  }
  if (!best) return null

  const rand = seeded((seed ^ BOSS_SHAFT_SALT) >>> 0)
  const [rMin, rMax] = data.boss.radius
  return {
    x: best.gx - half + 0.5,
    z: best.gy - half + 0.5,
    floor: best.h,
    radius: rMin + rand() * (rMax - rMin),
    hard: true,
    roomHalf: half - 1,
  }
}

/**
 * Every shaft of a room: the ordinary ones (up to `count`), plus, in a boss arena, the hard shaft in front of the boss,
 * which comes first. An ordinary shaft too close to the hard one is left out.
 */
export function shaftLayoutFor(
  plan: Plan,
  look: Pick<RoomLook, 'arena' | 'structure'>,
  seed: number,
  count: number,
  data: ShaftsConfig = SHAFTS,
): ShaftPlacement[] {
  const ambient = shaftLayout(plan, seed, count, data)
  const hard = bossShaftPlacement(plan, look, seed, data)
  if (!hard) return ambient
  const spaced = ambient.filter((s) => Math.max(Math.abs(s.x - hard.x), Math.abs(s.z - hard.z)) >= data.minSpacing)
  return [hard, ...spaced]
}

function srgbToLinearVec3(c: [number, number, number]): THREE.Vector3 {
  const col = new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace)
  return new THREE.Vector3(col.r, col.g, col.b)
}

function makeBeamMaterial(
  color: THREE.Vector3,
  data: ShaftsConfig,
  uStrength: THREE.IUniform<number>,
  roomHalf: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      uColor: { value: color.clone() },
      uOpacity: { value: data.opacity },
      uStrength,
      uEdgeSoftness: { value: data.edgeSoftness },
      uFootFade: { value: data.footFade },
      uTopFade: { value: data.topFade },
      uLength: { value: data.length },
      uWallFade: { value: data.wallFade ?? 0 },
      uRoomHalf: { value: roomHalf },
      uFloorBoost: { value: data.floorBoost ?? 0 },
      uFloorFade: { value: data.floorFade ?? 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uLength;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vHeightFrac;
      varying float vHeightAbove;
      varying vec2 vWorldXz;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        vHeightFrac = position.y / max(uLength, 1e-4);
        vHeightAbove = worldPos.y - modelMatrix[3].y;
        vWorldXz = worldPos.xz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uStrength;
      uniform float uEdgeSoftness;
      uniform float uFootFade;
      uniform float uTopFade;
      uniform float uWallFade;
      uniform float uRoomHalf;
      uniform float uFloorBoost;
      uniform float uFloorFade;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying float vHeightFrac;
      varying float vHeightAbove;
      varying vec2 vWorldXz;

      void main() {
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float k = 1.0 + uEdgeSoftness * 2.5;
        float edge = pow(ndotv, k);
        float core = pow(ndotv, k * 2.2);
        float profile = mix(edge, core, 0.55);
        float footFade = smoothstep(0.0, clamp(uFootFade, 0.001, 1.0), vHeightFrac);
        float topStart = 1.0 - clamp(uTopFade, 0.001, 1.0);
        float topFade = 1.0 - smoothstep(topStart, 1.0, vHeightFrac);
        float fade = footFade * topFade;
        // Fade in by height above the floor, so the beam melts into the floor with no hard cut or disc where it meets it.
        fade *= uFloorFade > 0.0 ? smoothstep(0.0, uFloorFade, vHeightAbove) : 1.0;
        // Brighter at the floor, easing off up the beam.
        fade *= 1.0 + uFloorBoost * pow(1.0 - clamp(vHeightFrac, 0.0, 1.0), 1.5);
        // Fade out before reaching the wall faces: it stays a shaft on the floor, not a patch on the wall.
        float toWall = uRoomHalf - max(abs(vWorldXz.x), abs(vWorldXz.y));
        fade *= uWallFade > 0.0 ? smoothstep(0.0, uWallFade, toWall) : 1.0;
        vec3 col = uColor * (uOpacity * uStrength * profile * fade);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

function makeFloorPoolMaterial(
  color: THREE.Vector3,
  data: ShaftsConfig,
  uStrength: THREE.IUniform<number>,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    uniforms: {
      uColor: { value: color.clone() },
      uFloorPool: { value: data.floorPool },
      uFalloff: { value: data.poolFalloff ?? 2 },
      uStrength,
    },
    vertexShader: /* glsl */ `
      varying float vRadial;

      void main() {
        vRadial = length(position.xy);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uFloorPool;
      uniform float uFalloff;
      uniform float uStrength;
      varying float vRadial;

      void main() {
        // Fades smoothly to exactly zero at the pool's edge: no hard rim.
        float falloff = pow(1.0 - smoothstep(0.0, 1.0, vRadial), uFalloff);
        vec3 col = uColor * (uFloorPool * uStrength * falloff);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

function makeDustMaterial(
  color: THREE.Vector3,
  data: ShaftsConfig,
  radiusBottom: number,
  radiusTop: number,
  uStrength: THREE.IUniform<number>,
  uTime: THREE.IUniform<number>,
  uPixelScale: THREE.IUniform<number>,
  roomHalf: number,
): THREE.ShaderMaterial {
  const topView = data.dust.topView
  return new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    uniforms: {
      uColor: { value: color.clone() },
      uBrightness: { value: data.dust.brightness },
      uStrength,
      uTime,
      uLength: { value: data.length },
      uTopFade: { value: data.topFade },
      uRadiusBottom: { value: radiusBottom },
      uRadiusTop: { value: radiusTop },
      uDrift: { value: data.dust.drift },
      uSway: { value: data.dust.sway },
      uSize: { value: data.dust.size },
      uPixelScale,
      uWallFade: { value: data.wallFade ?? 0 },
      uRoomHalf: { value: roomHalf },
      uTopFadeDeg: { value: new THREE.Vector2(topView?.fadeDeg[0] ?? 0, topView?.fadeDeg[1] ?? 1) },
      uTopKeep: { value: topView?.keep ?? 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uLength;
      uniform float uTopFade;
      uniform float uRadiusBottom;
      uniform float uRadiusTop;
      uniform float uDrift;
      uniform float uSway;
      uniform float uSize;
      uniform float uPixelScale;
      uniform float uWallFade;
      uniform float uRoomHalf;
      uniform vec2 uTopFadeDeg;
      uniform float uTopKeep;
      attribute vec3 aStart;
      attribute vec2 aPhase;
      varying float vFade;

      void main() {
        float y = mod(aStart.x * uLength - uDrift * uTime, uLength);
        float t = y / max(uLength, 1e-4);
        float localR = mix(uRadiusBottom, uRadiusTop, t);
        float baseR = aStart.y * localR;
        vec2 baseXz = vec2(cos(aStart.z), sin(aStart.z)) * baseR;
        vec2 swayOff = vec2(sin(uTime * 0.45 + aPhase.x), cos(uTime * 0.37 + aPhase.y)) * uSway;
        vec2 xz = baseXz + swayOff;
        float maxR = localR * 0.92;
        float rLen = length(xz);
        if (rLen > maxR && rLen > 1e-5) {
          xz *= maxR / rLen;
        }

        vec3 localPos = vec3(xz.x, y, xz.y);
        float bottomFade = smoothstep(0.0, 0.3, y);
        float topStart = 1.0 - clamp(uTopFade, 0.001, 1.0);
        float topFade = 1.0 - smoothstep(topStart, 1.0, t);
        vFade = bottomFade * topFade;
        vec2 worldXz = (modelMatrix * vec4(localPos, 1.0)).xz;
        float toWall = uRoomHalf - max(abs(worldXz.x), abs(worldXz.y));
        vFade *= uWallFade > 0.0 ? smoothstep(0.0, uWallFade, toWall) : 1.0;

        vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        float pitch = degrees(asin(clamp(-fwd.y, -1.0, 1.0)));
        float topFactor = mix(1.0, uTopKeep, smoothstep(uTopFadeDeg.x, max(uTopFadeDeg.y, uTopFadeDeg.x + 1e-4), pitch));
        vFade *= topFactor;

        vec4 mvPosition = modelViewMatrix * vec4(localPos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float dist = max(-mvPosition.z, 0.1);
        gl_PointSize = clamp(uSize * projectionMatrix[1][1] * uPixelScale / dist * sqrt(max(topFactor, 0.0)), 1.0, 24.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uBrightness;
      uniform float uStrength;
      varying float vFade;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float alpha = 1.0 - smoothstep(0.15, 0.5, d);
        vec3 col = uColor * (uBrightness * uStrength * vFade * alpha);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
}

function buildDustGeometry(
  count: number,
  radiusBottom: number,
  radiusTop: number,
  length: number,
  seed: number,
): THREE.BufferGeometry {
  const rand = seeded(seed)
  const positions = new Float32Array(count * 3)
  const starts = new Float32Array(count * 3)
  const phases = new Float32Array(count * 2)

  for (let i = 0; i < count; i++) {
    const hFrac = rand()
    const rFrac = Math.sqrt(rand()) * DUST_MAX_START_FRAC
    const angle = rand() * Math.PI * 2
    const phaseX = rand() * Math.PI * 2
    const phaseY = rand() * Math.PI * 2

    const y = hFrac * length
    const r = (radiusBottom + (radiusTop - radiusBottom) * hFrac) * rFrac
    positions[i * 3] = Math.cos(angle) * r
    positions[i * 3 + 1] = y
    positions[i * 3 + 2] = Math.sin(angle) * r

    starts[i * 3] = hFrac
    starts[i * 3 + 1] = rFrac
    starts[i * 3 + 2] = angle

    phases[i * 2] = phaseX
    phases[i * 2 + 1] = phaseY
  }

  const geom = new THREE.BufferGeometry()
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geom.setAttribute('aStart', new THREE.BufferAttribute(starts, 3))
  geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 2))
  return geom
}

function shaftAxis(keyDir: THREE.Vector3, tiltDeg: number, seed: number): THREE.Vector3 {
  const horiz = new THREE.Vector3(keyDir.x, 0, keyDir.z)
  if (horiz.lengthSq() > 1e-8) {
    horiz.normalize()
  } else {
    const rand = seeded((seed ^ SHAFT_AXIS_SALT) >>> 0)
    const angle = rand() * Math.PI * 2
    horiz.set(Math.cos(angle), 0, Math.sin(angle))
  }
  const tiltRad = THREE.MathUtils.degToRad(Math.max(0, Math.min(89, tiltDeg)))
  return new THREE.Vector3(
    horiz.x * Math.sin(tiltRad),
    Math.cos(tiltRad),
    horiz.z * Math.sin(tiltRad),
  ).normalize()
}

/** Raking overhead light shafts with soft floor pools and seeded dust motes. */
export class LightShafts {
  readonly group = new THREE.Group()
  private readonly uStrength: THREE.IUniform<number> = { value: 1 }
  private readonly uPixelScale: THREE.IUniform<number> = { value: 400 }
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.ShaderMaterial[] = []
  private disposed = false

  constructor(
    layout: readonly ShaftPlacement[],
    keyDir: THREE.Vector3,
    data: ShaftsConfig = SHAFTS,
    uTime: THREE.IUniform<number> = { value: 0 },
    seed = 0,
  ) {
    if (layout.length === 0) return

    const poolGeom = new THREE.CircleGeometry(1, 32)
    this.geometries.push(poolGeom)

    // Ordinary shafts share one look; a boss arena's hard shaft has its own (sharper, brighter, dustier).
    interface ShaftSet {
      data: ShaftsConfig
      quat: THREE.Quaternion
      /** Direction (radians, about world Y) the beam leans toward, for stretching the floor pool along it. */
      lean: number
      color: THREE.Vector3
      beamMat: THREE.ShaderMaterial
      poolMat: THREE.ShaderMaterial
    }
    const sets = new Map<boolean, ShaftSet>()
    const roomHalf = layout.find((s) => s.roomHalf !== undefined)?.roomHalf ?? 0
    const setFor = (hard: boolean): ShaftSet => {
      const existing = sets.get(hard)
      if (existing) return existing
      const d = hard ? hardShaftData(data) : data
      const color = srgbToLinearVec3(d.color)
      const axis = shaftAxis(keyDir, d.tiltDeg, seed)
      const set: ShaftSet = {
        data: d,
        quat: new THREE.Quaternion().setFromUnitVectors(UP, axis),
        lean: Math.atan2(-axis.z, axis.x),
        color,
        beamMat: makeBeamMaterial(color, d, this.uStrength, roomHalf),
        poolMat: makeFloorPoolMaterial(color, d, this.uStrength),
      }
      this.materials.push(set.beamMat, set.poolMat)
      sets.set(hard, set)
      return set
    }

    for (let i = 0; i < layout.length; i++) {
      const s = layout[i]
      const { data: d, quat, lean, color, beamMat, poolMat } = setFor(Boolean(s.hard))
      const rBottom = s.radius
      const rTop = s.radius * SHAFT_TOP_FLARE

      const beamGeom = new THREE.CylinderGeometry(rTop, rBottom, d.length, SHAFT_RADIAL_SEGMENTS, 1, true)
      beamGeom.translate(0, d.length * 0.5, 0)
      this.geometries.push(beamGeom)

      const beam = new THREE.Mesh(beamGeom, beamMat)
      beam.position.set(s.x, s.floor, s.z)
      beam.quaternion.copy(quat)
      beam.renderOrder = SHAFT_RENDER_ORDER
      beam.userData.noGBuffer = true
      this.group.add(beam)

      const pool = new THREE.Mesh(poolGeom, poolMat)
      pool.position.set(s.x, s.floor + FLOOR_POOL_LIFT, s.z)
      // A soft ellipse long in the direction the beam leans (local X, after the turn about world Y), round when poolStretch is 1.
      pool.rotation.order = 'YXZ'
      pool.rotation.set(-Math.PI / 2, lean, 0)
      const poolR = rBottom * FLOOR_POOL_RADIUS_SCALE
      pool.scale.set(poolR * Math.max(1, d.poolStretch ?? 1), poolR, 1)
      pool.renderOrder = SHAFT_RENDER_ORDER
      pool.userData.noGBuffer = true
      this.group.add(pool)

      const dustCount = Math.max(0, Math.floor(d.dust.perShaft))
      if (dustCount > 0) {
        const dustSeed = (seed ^ SHAFT_DUST_SALT ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0
        const dustGeom = buildDustGeometry(dustCount, rBottom, rTop, d.length, dustSeed)
        const dustMat = makeDustMaterial(color, d, rBottom, rTop, this.uStrength, uTime, this.uPixelScale, roomHalf)
        this.geometries.push(dustGeom)
        this.materials.push(dustMat)

        const points = new THREE.Points(dustGeom, dustMat)
        points.position.set(s.x, s.floor, s.z)
        points.quaternion.copy(quat)
        points.renderOrder = SHAFT_RENDER_ORDER
        points.userData.noGBuffer = true
        points.frustumCulled = false
        this.group.add(points)
      }
    }
  }

  /** Scale beam, floor pool, and dust brightness (shaftStrength * flicker multiplier). */
  setStrength(s: number): void {
    this.uStrength.value = Number.isFinite(s) ? Math.max(0, s) : 0
  }

  /** Update viewport half-height in drawing-buffer pixels for world-unit dust attenuation. */
  setPixelScale(halfHeightPx: number): void {
    if (Number.isFinite(halfHeightPx) && halfHeightPx > 0) {
      this.uPixelScale.value = halfHeightPx
    }
  }

  /** Free all GPU geometries and materials owned by these shafts. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.clear()
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.geometries.length = 0
    this.materials.length = 0
  }
}
