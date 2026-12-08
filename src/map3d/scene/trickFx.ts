// Transient 3D light effects for energy room tricks (lightning arcs, bouncing bolt, pulse rings, sparks, bursts).
import * as THREE from 'three'
import map3dData from '../../data/map-3d.json'
import type { Plan } from '../plan/layout'
import { seeded } from '../plan/seeded'
import { inOut } from './motion'
import { surfaceHeightAt } from './templates'
import {
  gateShearTrench,
  loopingCorridorBands,
  loopingCorridorRingLife,
  memoryDrainLayout,
  staticVentAxis,
  TRICK_SPRINGS,
  trickSpringTimeline,
  unseenApertureAnchor,
} from './trickSprings'
import { TRICK_TILES, type RgbColor, type TrickTileSpec } from './trickTiles'

export type TrickFxKind =
  | 'static-vent'
  | 'ricochet-monolith'
  | 'magnetic-floor'
  | 'gate-shear'
  | 'stride-vent'
  | 'gravity-inversion-tile'
  | 'unseen-aperture'
  | 'looping-corridor'
  | 'memory-drain'

export interface TrickFxBounce {
  atSec: number
  point: [number, number, number]
}

const OVERLAY_RENDER_ORDER = 6
const FADE_TAIL_SEC = 0.3
const SPARK_FADE_TAIL_SEC = 0.15
const TRAIL_SAMPLES = 24
const BOLT_HEAD_RADIUS = 0.075
const BOUNCE_SPARK_RADIUS = 0.11
const MAGNETIC_SPARK_RADIUS = 0.045
const PULSE_RING_INNER = 0.86
const PULSE_RING_SEGMENTS = 36
const GATE_SHEAR_ARC_SEGMENTS = 7
const GATE_SHEAR_FLICKER_SEC = 0.06
const GRAVITY_MOTE_RADIUS = 0.028
const STONE_COLOR = map3dData.propMaterials.stone as RgbColor

function srgbColor(rgb: RgbColor): THREE.Color {
  return new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
}

function markOverlay(obj: THREE.Object3D): void {
  obj.userData.noGBuffer = true
  obj.renderOrder = OVERLAY_RENDER_ORDER
  obj.frustumCulled = false
}

/** Generate a jagged polyline of `segments` points whose endpoints are exactly `from` and `to`. */
export function lightningArc(
  rnd: () => number,
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  segments: number,
  jitter: number,
): [number, number, number][] {
  const count = Math.max(2, Math.floor(segments))
  const out: [number, number, number][] = [[from[0], from[1], from[2]]]
  for (let i = 1; i < count - 1; i++) {
    const u = i / (count - 1)
    const env = Math.sin(Math.PI * u)
    out.push([
      from[0] + (to[0] - from[0]) * u + (rnd() * 2 - 1) * jitter * env,
      from[1] + (to[1] - from[1]) * u + (rnd() * 2 - 1) * jitter * 0.5 * env,
      from[2] + (to[2] - from[2]) * u + (rnd() * 2 - 1) * jitter * env,
    ])
  }
  out.push([to[0], to[1], to[2]])
  return out
}

interface ObstacleSquare {
  x: number
  y: number
  wx: number
  wz: number
}

/**
 * Compute a ricochet bolt path starting at `start` and bouncing `bounces` times off the near faces
 * of `wall`/`block` squares within `reach` (falling back to room edges if none), never repeating a square consecutively.
 */
export function bouncePath(
  plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
  start: readonly [number, number, number],
  rnd: () => number,
  bounces: number,
  reach: number,
): [number, number, number][] {
  const pts: [number, number, number][] = [[start[0], start[1], start[2]]]
  const n = plan.n
  if (bounces <= 0 || n <= 0) return pts

  const half = n * 0.5
  const obstacles: ObstacleSquare[] = []
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const sq = plan.sq[y * n + x]
      if (!sq || (sq.kind !== 'wall' && sq.kind !== 'block')) continue
      obstacles.push({
        x,
        y,
        wx: x - half + 0.5,
        wz: y - half + 0.5,
      })
    }
  }

  let prevSqX = -1
  let prevSqY = -1
  let prevEdge = -1

  for (let b = 0; b < bounces; b++) {
    const cur = pts[pts.length - 1]
    const notPrev = (o: ObstacleSquare) => o.x !== prevSqX || o.y !== prevSqY
    const nearCur = (o: ObstacleSquare) => Math.hypot(o.wx - cur[0], o.wz - cur[2]) <= reach
    const nearStart = (o: ObstacleSquare) => Math.hypot(o.wx - start[0], o.wz - start[2]) <= reach

    let pool = obstacles.filter((o) => notPrev(o) && nearCur(o) && nearStart(o))
    if (pool.length === 0) pool = obstacles.filter((o) => notPrev(o) && nearCur(o))
    if (pool.length === 0) pool = obstacles.filter((o) => notPrev(o) && nearStart(o))

    if (pool.length > 0) {
      const chosen = pool[Math.floor(rnd() * pool.length)]
      prevSqX = chosen.x
      prevSqY = chosen.y
      prevEdge = -1
      const dx = cur[0] - chosen.wx
      const dz = cur[2] - chosen.wz
      const m = Math.max(Math.abs(dx), Math.abs(dz))
      const fx = m > 1e-6 ? chosen.wx + (dx / m) * 0.5 : chosen.wx
      const fz = m > 1e-6 ? chosen.wz + (dz / m) * 0.5 : chosen.wz - 0.5
      const fy = surfaceHeightAt(plan, chosen.x + 0.5, chosen.y + 0.5) + 0.6
      pts.push([fx, fy, fz])
      continue
    }

    prevSqX = -1
    prevSqY = -1
    const edgePool = [0, 1, 2, 3].filter((e) => e !== prevEdge)
    const edge = edgePool[Math.floor(rnd() * edgePool.length)]
    prevEdge = edge
    const along = (0.1 + rnd() * 0.8) * n - half
    const fx = edge === 2 ? -half : edge === 3 ? half : along
    const fz = edge === 0 ? -half : edge === 1 ? half : along
    const sx = Math.min(n - 0.001, Math.max(0, fx + half))
    const sy = Math.min(n - 0.001, Math.max(0, fz + half))
    const fy = surfaceHeightAt(plan, sx, sy) + 0.6
    pts.push([fx, fy, fz])
  }

  return pts
}

/**
 * Compute world `[x, y, z]` positions for `count` sparks spiraling inward from `radius` at `t = 0`
 * to `centre` at `t >= time`, turning `spiral` radians on the way.
 */
export function sparkPositions(
  t: number,
  count: number,
  radius: number,
  time: number,
  spiral: number,
  centre: readonly [number, number, number],
  seedOrRnd: number | (() => number) = 0,
): [number, number, number][] {
  const n = Math.max(0, Math.floor(count))
  if (n === 0) return []
  const rnd = typeof seedOrRnd === 'function' ? seedOrRnd : seeded(seedOrRnd)
  const u = time > 0 ? Math.min(1, Math.max(0, t / time)) : 1
  const jitterSpan = ((Math.PI * 2) / n) * 0.6
  const out: [number, number, number][] = []

  for (let i = 0; i < n; i++) {
    const baseAngle = (i / n) * Math.PI * 2 + (rnd() - 0.5) * jitterSpan
    const power = 0.85 + rnd() * 0.3
    const ui = u <= 0 ? 0 : u >= 1 ? 1 : Math.pow(u, power)
    const r = radius * (1 - ui)
    const angle = baseAngle + spiral * ui
    const y = centre[1] + Math.sin(Math.PI * ui) * 0.04
    out.push([centre[0] + Math.cos(angle) * r, y, centre[2] + Math.sin(angle) * r])
  }

  return out
}

function pointAlongPath(
  points: readonly [number, number, number][],
  cumDist: readonly number[],
  dist: number,
): [number, number, number] {
  if (points.length === 0) return [0, 0, 0]
  if (points.length === 1 || dist <= 0) return [points[0][0], points[0][1], points[0][2]]
  const last = points.length - 1
  const total = cumDist[last]
  if (dist >= total) return [points[last][0], points[last][1], points[last][2]]

  for (let i = 1; i <= last; i++) {
    if (dist <= cumDist[i]) {
      const segLen = cumDist[i] - cumDist[i - 1]
      const k = segLen > 1e-6 ? (dist - cumDist[i - 1]) / segLen : 0
      const a = points[i - 1]
      const b = points[i]
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
    }
  }
  return [points[last][0], points[last][1], points[last][2]]
}

interface ActiveEffect {
  startSec: number
  endSec: number
  root: THREE.Group
  geometries: THREE.BufferGeometry[]
  materials: THREE.Material[]
  lights?: THREE.PointLight[]
  update: (nowSec: number) => boolean
}

/** Transient additive overlay effects for room trick springs. */
export class TrickFx {
  readonly group = new THREE.Group()
  private effects: ActiveEffect[] = []
  private disposed = false

  constructor() {
    this.group.name = 'trick-fx'
  }

  /** Start a transient light effect at `startSec`. Returns bounce events for `ricochet-monolith`. */
  play(
    kind: TrickFxKind,
    tile: TrickTileSpec,
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    startSec: number,
    seed: number,
    holes?: ReadonlySet<string>,
  ): TrickFxBounce[] {
    if (this.disposed) return []

    switch (kind) {
      case 'static-vent':
        this.spawnStaticVent(tile, startSec, seed)
        return []
      case 'ricochet-monolith':
        return this.spawnRicochetMonolith(tile, plan, startSec, seed)
      case 'magnetic-floor':
        this.spawnMagneticFloor(tile, startSec, seed)
        return []
      case 'gate-shear':
        this.spawnGateShear(tile, plan, startSec, seed, holes)
        return []
      case 'stride-vent':
        this.spawnStrideVent(tile, startSec)
        return []
      case 'gravity-inversion-tile':
        this.spawnGravityInversionTile(tile, startSec, seed)
        return []
      case 'unseen-aperture':
        this.spawnUnseenAperture(tile, plan, startSec)
        return []
      case 'looping-corridor':
        this.spawnLoopingCorridor(tile, plan, startSec)
        return []
      case 'memory-drain':
        this.spawnMemoryDrain(tile, startSec, seed)
        return []
    }
  }

  /** Advance all active effects to `nowSec`, freeing finished ones; returns true while any effect remains alive. */
  update(nowSec: number): boolean {
    if (this.disposed || this.effects.length === 0) return false
    const alive: ActiveEffect[] = []
    for (const eff of this.effects) {
      if (eff.update(nowSec)) {
        alive.push(eff)
      } else {
        this.disposeEffect(eff)
      }
    }
    this.effects = alive
    return this.effects.length > 0
  }

  /** Immediately remove and dispose all active effects. */
  clear(): void {
    for (const eff of this.effects) {
      this.disposeEffect(eff)
    }
    this.effects = []
    this.group.clear()
  }

  /** Release all GPU resources and mark this controller disposed. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.clear()
  }

  private disposeEffect(eff: ActiveEffect): void {
    this.group.remove(eff.root)
    eff.root.clear()
    for (const g of eff.geometries) g.dispose()
    for (const m of eff.materials) m.dispose()
    if (eff.lights) {
      for (const l of eff.lights) l.dispose()
    }
  }

  private spawnStaticVent(tile: TrickTileSpec, startSec: number, seed: number): void {
    const cfg = TRICK_SPRINGS['static-vent']
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const floorY = tile.centre[1] - TRICK_TILES.lift
    const { dirX, dirZ, perpX, perpZ } = staticVentAxis(tile.key, seed)
    const baseY = floorY + 0.03
    const arcCount = Math.max(0, Math.floor(cfg.arcs))
    const segCount = Math.max(2, Math.floor(cfg.arcSegments))
    const forkCount = Math.max(2, Math.ceil(segCount * 0.6))

    const mat = new THREE.LineBasicMaterial({
      color: srgbColor(cfg.color).multiplyScalar(1.4),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    materials.push(mat)

    interface ArcPair {
      mainLine: THREE.Line
      mainPos: Float32Array
      mainAttr: THREE.BufferAttribute
      forkLine: THREE.Line
      forkPos: Float32Array
      forkAttr: THREE.BufferAttribute
    }

    const pairs: ArcPair[] = []
    for (let i = 0; i < arcCount; i++) {
      const mainPos = new Float32Array(segCount * 3)
      const mainAttr = new THREE.BufferAttribute(mainPos, 3)
      mainAttr.setUsage(THREE.DynamicDrawUsage)
      const mainGeom = new THREE.BufferGeometry()
      mainGeom.setAttribute('position', mainAttr)
      const mainLine = new THREE.Line(mainGeom, mat)
      markOverlay(mainLine)
      root.add(mainLine)
      geometries.push(mainGeom)

      const forkPos = new Float32Array(forkCount * 3)
      const forkAttr = new THREE.BufferAttribute(forkPos, 3)
      forkAttr.setUsage(THREE.DynamicDrawUsage)
      const forkGeom = new THREE.BufferGeometry()
      forkGeom.setAttribute('position', forkAttr)
      const forkLine = new THREE.Line(forkGeom, mat)
      markOverlay(forkLine)
      root.add(forkLine)
      geometries.push(forkGeom)

      pairs.push({ mainLine, mainPos, mainAttr, forkLine, forkPos, forkAttr })
    }

    let lastSlot = -1
    const duration = Math.max(0, cfg.crackle)
    const fadeWindow = Math.min(FADE_TAIL_SEC, duration)
    const slotDuration = Math.max(0.01, cfg.flicker)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration || arcCount === 0) {
        return false
      }
      root.visible = true

      const fade = fadeWindow > 0 ? Math.min(1, Math.max(0, (duration - age) / fadeWindow)) : 1
      mat.opacity = fade

      const slot = Math.floor(age / slotDuration)
      if (slot !== lastSlot) {
        lastSlot = slot
        const slotRnd = seeded((seed ^ Math.imul(slot + 1, 0x9e3779b1)) >>> 0)
        for (let i = 0; i < pairs.length; i++) {
          const along = (slotRnd() - 0.5) * cfg.length * 0.85
          const side = (slotRnd() - 0.5) * cfg.width * 0.6
          const from: [number, number, number] = [
            tile.centre[0] + dirX * along + perpX * side,
            baseY,
            tile.centre[2] + dirZ * along + perpZ * side,
          ]
          const reachAngle = slotRnd() * Math.PI * 2
          const reachHoriz = 0.08 + slotRnd() * Math.max(0.12, cfg.length * 0.45)
          const h = cfg.arcHeight * (0.45 + slotRnd() * 0.55)
          const to: [number, number, number] = [
            from[0] + Math.cos(reachAngle) * reachHoriz,
            baseY + h,
            from[2] + Math.sin(reachAngle) * reachHoriz,
          ]
          const mainPts = lightningArc(slotRnd, from, to, segCount, 0.09)
          const p = pairs[i]
          for (let k = 0; k < segCount; k++) {
            p.mainPos[k * 3] = mainPts[k][0]
            p.mainPos[k * 3 + 1] = mainPts[k][1]
            p.mainPos[k * 3 + 2] = mainPts[k][2]
          }
          p.mainAttr.needsUpdate = true

          const branchIdx = Math.max(1, Math.min(segCount - 2, Math.floor(segCount * 0.5)))
          const branchOrigin = mainPts[branchIdx]
          const forkAngle = reachAngle + (slotRnd() < 0.5 ? 1 : -1) * (0.6 + slotRnd() * 0.8)
          const forkDist = 0.08 + slotRnd() * 0.16
          const forkTo: [number, number, number] = [
            branchOrigin[0] + Math.cos(forkAngle) * forkDist,
            Math.max(baseY + 0.04, branchOrigin[1] + (slotRnd() - 0.2) * cfg.arcHeight * 0.35),
            branchOrigin[2] + Math.sin(forkAngle) * forkDist,
          ]
          const forkPts = lightningArc(slotRnd, branchOrigin, forkTo, forkCount, 0.06)
          for (let k = 0; k < forkCount; k++) {
            p.forkPos[k * 3] = forkPts[k][0]
            p.forkPos[k * 3 + 1] = forkPts[k][1]
            p.forkPos[k * 3 + 2] = forkPts[k][2]
          }
          p.forkAttr.needsUpdate = true
        }
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnRicochetMonolith(
    tile: TrickTileSpec,
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    startSec: number,
    seed: number,
  ): TrickFxBounce[] {
    const cfg = TRICK_SPRINGS['ricochet-monolith']
    const rnd = seeded((seed ^ 0x51f23a9d) >>> 0)
    const floorY = tile.centre[1] - TRICK_TILES.lift
    const start: [number, number, number] = [tile.centre[0], floorY + cfg.height, tile.centre[2]]
    const path = bouncePath(plan, start, rnd, Math.max(0, Math.floor(cfg.bounces)), cfg.reach)

    const cumDist: number[] = [0]
    for (let i = 1; i < path.length; i++) {
      const dx = path[i][0] - path[i - 1][0]
      const dy = path[i][1] - path[i - 1][1]
      const dz = path[i][2] - path[i - 1][2]
      cumDist.push(cumDist[i - 1] + Math.hypot(dx, dy, dz))
    }
    const totalDist = cumDist[cumDist.length - 1]
    const speed = cfg.speed
    const travelSec = speed > 0 ? totalDist / speed : 0
    const bounces: TrickFxBounce[] = []
    for (let i = 1; i < path.length; i++) {
      bounces.push({
        atSec: startSec + (speed > 0 ? cumDist[i] / speed : 0),
        point: [path[i][0], path[i][1], path[i][2]],
      })
    }

    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const boltColor = srgbColor(cfg.color).multiplyScalar(1.5)
    const trailPos = new Float32Array(TRAIL_SAMPLES * 3)
    const trailCol = new Float32Array(TRAIL_SAMPLES * 3)
    const posAttr = new THREE.BufferAttribute(trailPos, 3)
    const colAttr = new THREE.BufferAttribute(trailCol, 3)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    colAttr.setUsage(THREE.DynamicDrawUsage)

    const lineGeom = new THREE.BufferGeometry()
    lineGeom.setAttribute('position', posAttr)
    lineGeom.setAttribute('color', colAttr)
    geometries.push(lineGeom)

    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    materials.push(lineMat)

    const trailLine = new THREE.Line(lineGeom, lineMat)
    markOverlay(trailLine)
    root.add(trailLine)

    const headGeom = new THREE.SphereGeometry(BOLT_HEAD_RADIUS, 8, 6)
    const headMat = new THREE.MeshBasicMaterial({
      color: boltColor.clone(),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    geometries.push(headGeom)
    materials.push(headMat)

    const headMesh = new THREE.Mesh(headGeom, headMat)
    markOverlay(headMesh)
    root.add(headMesh)

    const sparkGeom = new THREE.OctahedronGeometry(BOUNCE_SPARK_RADIUS, 0)
    geometries.push(sparkGeom)
    const sparkMeshes: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; atSec: number }[] = []
    for (const b of bounces) {
      const sparkMat = new THREE.MeshBasicMaterial({
        color: boltColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      })
      materials.push(sparkMat)
      const sparkMesh = new THREE.Mesh(sparkGeom, sparkMat)
      sparkMesh.position.set(b.point[0], b.point[1], b.point[2])
      sparkMesh.visible = false
      markOverlay(sparkMesh)
      root.add(sparkMesh)
      sparkMeshes.push({ mesh: sparkMesh, mat: sparkMat, atSec: b.atSec })
    }

    const endAge = Math.max(travelSec + cfg.trail, travelSec + cfg.spark)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= endAge || path.length < 2) {
        return false
      }
      root.visible = true

      const headDist = Math.min(totalDist, Math.max(0, age * speed))
      const tailDist = Math.max(0, Math.min(totalDist, (age - cfg.trail) * speed))
      const span = Math.max(0, headDist - tailDist)

      if (span > 1e-6) {
        trailLine.visible = true
        for (let i = 0; i < TRAIL_SAMPLES; i++) {
          const u = i / (TRAIL_SAMPLES - 1)
          const pt = pointAlongPath(path, cumDist, tailDist + span * u)
          trailPos[i * 3] = pt[0]
          trailPos[i * 3 + 1] = pt[1]
          trailPos[i * 3 + 2] = pt[2]
          const intensity = u * u
          trailCol[i * 3] = boltColor.r * intensity
          trailCol[i * 3 + 1] = boltColor.g * intensity
          trailCol[i * 3 + 2] = boltColor.b * intensity
        }
        posAttr.needsUpdate = true
        colAttr.needsUpdate = true
      } else {
        trailLine.visible = false
      }

      if (age <= travelSec) {
        const hp = pointAlongPath(path, cumDist, headDist)
        headMesh.position.set(hp[0], hp[1], hp[2])
        headMesh.visible = true
        headMat.opacity = 1
      } else {
        headMesh.visible = false
      }

      for (const sm of sparkMeshes) {
        const sAge = nowSec - sm.atSec
        if (cfg.spark > 0 && sAge >= 0 && sAge < cfg.spark) {
          const sk = sAge / cfg.spark
          const sScale = 0.6 + 0.8 * Math.sin(Math.PI * sk)
          sm.mesh.visible = true
          sm.mesh.scale.set(sScale, sScale, sScale)
          sm.mat.opacity = 1 - sk
        } else {
          sm.mesh.visible = false
        }
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + endAge,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
    return bounces
  }

  private spawnMagneticFloor(tile: TrickTileSpec, startSec: number, seed: number): void {
    const cfg = TRICK_SPRINGS['magnetic-floor']
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const floorY = tile.centre[1] - TRICK_TILES.lift
    const ringY = floorY + 0.032
    const sparkCentre: [number, number, number] = [tile.centre[0], floorY + 0.05, tile.centre[2]]
    const fxColor = srgbColor(cfg.color).multiplyScalar(1.3)

    const pulseCount = Math.max(0, Math.floor(cfg.pulses))
    const ringGeom = new THREE.RingGeometry(PULSE_RING_INNER, 1, PULSE_RING_SEGMENTS)
    ringGeom.rotateX(-Math.PI * 0.5)
    geometries.push(ringGeom)

    const rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; delay: number }[] = []
    for (let i = 0; i < pulseCount; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: fxColor.clone(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
      materials.push(mat)
      const mesh = new THREE.Mesh(ringGeom, mat)
      mesh.position.set(tile.centre[0], ringY, tile.centre[2])
      mesh.visible = false
      markOverlay(mesh)
      root.add(mesh)
      rings.push({ mesh, mat, delay: i * cfg.pulseEvery })
    }

    const sparkCount = Math.max(0, Math.floor(cfg.sparks))
    const sparkGeom = new THREE.OctahedronGeometry(MAGNETIC_SPARK_RADIUS, 0)
    const sparkMat = new THREE.MeshBasicMaterial({
      color: fxColor.clone(),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    geometries.push(sparkGeom)
    materials.push(sparkMat)

    const sparkMeshes: THREE.Mesh[] = []
    for (let i = 0; i < sparkCount; i++) {
      const mesh = new THREE.Mesh(sparkGeom, sparkMat)
      mesh.visible = false
      markOverlay(mesh)
      root.add(mesh)
      sparkMeshes.push(mesh)
    }

    const pulseEnd = pulseCount > 0 ? (pulseCount - 1) * cfg.pulseEvery + cfg.pulseLife : 0
    const duration = Math.max(pulseEnd, cfg.sparkTime)
    const startRadius = Math.min(cfg.pulseRadius, cfg.size * 0.45)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration) {
        return false
      }
      root.visible = true

      for (const r of rings) {
        const pAge = age - r.delay
        if (cfg.pulseLife > 0 && pAge >= 0 && pAge < cfg.pulseLife) {
          const k = pAge / cfg.pulseLife
          const rad = startRadius + (cfg.pulseRadius - startRadius) * k
          const fadeIn = Math.min(1, k * 6)
          r.mesh.visible = true
          r.mesh.scale.set(rad, 1, rad)
          r.mat.opacity = fadeIn * (1 - k) * (1 - k)
        } else {
          r.mesh.visible = false
        }
      }

      if (sparkCount > 0 && cfg.sparkTime > 0 && age < cfg.sparkTime) {
        const pts = sparkPositions(age, sparkCount, cfg.sparkRadius, cfg.sparkTime, cfg.spiral, sparkCentre, seed)
        const fadeOut = Math.min(1, Math.max(0, (cfg.sparkTime - age) / Math.min(SPARK_FADE_TAIL_SEC, cfg.sparkTime)))
        sparkMat.opacity = fadeOut
        for (let i = 0; i < sparkCount; i++) {
          const m = sparkMeshes[i]
          m.visible = true
          m.position.set(pts[i][0], pts[i][1], pts[i][2])
        }
      } else {
        for (const m of sparkMeshes) {
          m.visible = false
        }
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnGateShear(
    tile: TrickTileSpec,
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    startSec: number,
    seed: number,
    holes?: ReadonlySet<string>,
  ): void {
    const cfg = TRICK_SPRINGS['gate-shear']
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const n = plan.n
    const half = n * 0.5
    const tileSquare = {
      x: Math.floor(tile.centre[0] + half),
      y: Math.floor(tile.centre[2] + half),
    }
    const trench = holes ? gateShearTrench(tileSquare, holes, n) : []
    const squares = trench.length > 0 ? trench : [tileSquare]
    const floorY = tile.centre[1] - TRICK_TILES.lift
    const arcCount = Math.max(0, Math.floor(cfg.arcs))
    const segCount = GATE_SHEAR_ARC_SEGMENTS

    const mat = new THREE.LineBasicMaterial({
      color: srgbColor(cfg.color).multiplyScalar(1.45),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    materials.push(mat)

    const arcs: { pos: Float32Array; attr: THREE.BufferAttribute }[] = []
    for (let i = 0; i < arcCount; i++) {
      const pos = new Float32Array(segCount * 3)
      const attr = new THREE.BufferAttribute(pos, 3)
      attr.setUsage(THREE.DynamicDrawUsage)
      const geom = new THREE.BufferGeometry()
      geom.setAttribute('position', attr)
      const line = new THREE.Line(geom, mat)
      markOverlay(line)
      root.add(line)
      geometries.push(geom)
      arcs.push({ pos, attr })
    }

    let lastSlot = -1
    const duration = Math.max(0, cfg.crackle)
    const fadeWindow = Math.min(FADE_TAIL_SEC, duration)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration || arcCount === 0 || squares.length === 0) {
        return false
      }
      root.visible = true

      const fade = fadeWindow > 0 ? Math.min(1, Math.max(0, (duration - age) / fadeWindow)) : 1
      mat.opacity = fade

      const slot = Math.floor(age / GATE_SHEAR_FLICKER_SEC)
      if (slot !== lastSlot) {
        lastSlot = slot
        const slotRnd = seeded((seed ^ Math.imul(slot + 1, 0x9e3779b1)) >>> 0)
        for (const arc of arcs) {
          const idxA = Math.floor(slotRnd() * squares.length)
          const stepOffset = squares.length > 1 ? Math.floor(slotRnd() * 5) - 2 : 0
          const idxB = Math.min(squares.length - 1, Math.max(0, idxA + stepOffset))
          const sqA = squares[idxA]
          const sqB = squares[idxB]
          const from: [number, number, number] = [
            sqA.x - half + 0.5 + (slotRnd() - 0.5) * 0.7,
            floorY - cfg.energyDepth * (0.2 + slotRnd() * 0.7),
            sqA.y - half + 0.5 + (slotRnd() - 0.5) * 0.7,
          ]
          const to: [number, number, number] = [
            sqB.x - half + 0.5 + (slotRnd() - 0.5) * 0.7,
            floorY - cfg.energyDepth * (0.1 + slotRnd() * 0.8),
            sqB.y - half + 0.5 + (slotRnd() - 0.5) * 0.7,
          ]
          const pts = lightningArc(slotRnd, from, to, segCount, 0.12)
          for (let k = 0; k < segCount; k++) {
            arc.pos[k * 3] = pts[k][0]
            arc.pos[k * 3 + 1] = pts[k][1]
            arc.pos[k * 3 + 2] = pts[k][2]
          }
          arc.attr.needsUpdate = true
        }
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnStrideVent(tile: TrickTileSpec, startSec: number): void {
    const cfg = TRICK_SPRINGS['stride-vent']
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []
    const lights: THREE.PointLight[] = []

    const floorY = tile.centre[1] - TRICK_TILES.lift
    const cx = tile.centre[0]
    const cz = tile.centre[2]

    const colGeom = new THREE.CylinderGeometry(cfg.ventSize * 0.36, cfg.ventSize * 0.48, 1, 16, 1, true)
    colGeom.translate(0, 0.5, 0)
    const colMat = new THREE.MeshBasicMaterial({
      color: srgbColor(cfg.color).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    geometries.push(colGeom)
    materials.push(colMat)

    const colMesh = new THREE.Mesh(colGeom, colMat)
    colMesh.position.set(cx, floorY + 0.03, cz)
    colMesh.visible = false
    markOverlay(colMesh)
    root.add(colMesh)

    const flashGeom = new THREE.SphereGeometry(cfg.ventSize * 0.7, 12, 8)
    const flashMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.5, 2.5, 2.5),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    geometries.push(flashGeom)
    materials.push(flashMat)

    const flashMesh = new THREE.Mesh(flashGeom, flashMat)
    flashMesh.position.set(cx, floorY + 0.2, cz)
    flashMesh.visible = false
    markOverlay(flashMesh)
    root.add(flashMesh)

    const flashLight = new THREE.PointLight(0xffffff, cfg.flashIntensity, 6, 1.5)
    flashLight.castShadow = false
    flashLight.position.set(cx, floorY + 0.35, cz)
    lights.push(flashLight)
    root.add(flashLight)

    const duration = Math.max(0, cfg.burst, cfg.flash)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        flashLight.intensity = 0
        return true
      }
      if (age >= duration) {
        return false
      }
      root.visible = true

      if (cfg.burst > 0 && age < cfg.burst) {
        const k = age / cfg.burst
        const h = cfg.burstHeight * Math.min(1, k * 3.5)
        const w = 1 + 0.35 * k
        colMesh.visible = true
        colMesh.scale.set(w, Math.max(0.05, h), w)
        colMat.opacity = 0.9 * (1 - k) * (1 - k)
      } else {
        colMesh.visible = false
      }

      if (cfg.flash > 0 && age < cfg.flash) {
        const fk = age / cfg.flash
        const fade = (1 - fk) * (1 - fk)
        const fScale = 0.7 + 1.6 * Math.sin(Math.min(1, fk * 2) * Math.PI * 0.5)
        flashLight.intensity = cfg.flashIntensity * fade
        flashMesh.visible = true
        flashMesh.scale.set(fScale, fScale, fScale)
        flashMat.opacity = fade
      } else {
        flashMesh.visible = false
        flashLight.intensity = 0
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      lights,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnGravityInversionTile(tile: TrickTileSpec, startSec: number, seed: number): void {
    const cfg = TRICK_SPRINGS['gravity-inversion-tile']
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const rnd = seeded((seed ^ 0x6c8e9cf5) >>> 0)
    const floorY = tile.centre[1] - TRICK_TILES.lift
    const cx = tile.centre[0]
    const cz = tile.centre[2]
    const spreadR = cfg.runeSize * 0.45

    const moteCount = Math.max(0, Math.floor(cfg.motes))
    const moteGeom = new THREE.OctahedronGeometry(GRAVITY_MOTE_RADIUS, 0)
    const moteMat = new THREE.MeshBasicMaterial({
      color: srgbColor(cfg.color).multiplyScalar(1.6),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    geometries.push(moteGeom)
    materials.push(moteMat)

    interface RisingItem {
      mesh: THREE.Mesh
      ox: number
      oz: number
      speedScale: number
      phase: number
      spinX: number
      spinY: number
    }

    const motes: RisingItem[] = []
    for (let i = 0; i < moteCount; i++) {
      const a = rnd() * Math.PI * 2
      const r = Math.sqrt(rnd()) * spreadR
      const mesh = new THREE.Mesh(moteGeom, moteMat)
      mesh.visible = false
      markOverlay(mesh)
      root.add(mesh)
      motes.push({
        mesh,
        ox: Math.cos(a) * r,
        oz: Math.sin(a) * r,
        speedScale: 0.8 + rnd() * 0.4,
        phase: rnd() * 0.14,
        spinX: 0,
        spinY: 0,
      })
    }

    const pebbleCount = Math.max(0, Math.floor(cfg.pebbles))
    const pebbleGeom = new THREE.CylinderGeometry(0.5, 0.5, 1, 6)
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: srgbColor(STONE_COLOR),
      roughness: 0.85,
      metalness: 0.05,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    })
    geometries.push(pebbleGeom)
    materials.push(pebbleMat)

    const pebbles: RisingItem[] = []
    for (let i = 0; i < pebbleCount; i++) {
      const a = (i / Math.max(1, pebbleCount)) * Math.PI * 2 + (rnd() - 0.5) * 0.6
      const r = (0.25 + rnd() * 0.65) * cfg.runeSize * 0.38
      const d = 0.05 + rnd() * 0.035
      const h = d * (0.65 + rnd() * 0.35)
      const mesh = new THREE.Mesh(pebbleGeom, pebbleMat)
      mesh.scale.set(d, h, d)
      mesh.rotation.set((rnd() - 0.5) * 0.8, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.8)
      mesh.visible = false
      markOverlay(mesh)
      root.add(mesh)
      pebbles.push({
        mesh,
        ox: Math.cos(a) * r,
        oz: Math.sin(a) * r,
        speedScale: 0.82 + rnd() * 0.32,
        phase: rnd() * 0.1,
        spinX: (rnd() - 0.5) * 2.4,
        spinY: (rnd() - 0.5) * 3.0,
      })
    }

    const duration = Math.max(0, cfg.riseTime)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration || (moteCount === 0 && pebbleCount === 0)) {
        return false
      }
      root.visible = true

      const u = duration > 0 ? Math.min(1, age / duration) : 1
      const fade = u < 0.1 ? u / 0.1 : u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1
      moteMat.opacity = fade
      pebbleMat.opacity = fade

      for (const m of motes) {
        const um = Math.max(0, (u - m.phase) / Math.max(1e-4, 1 - m.phase))
        m.mesh.visible = um > 0
        m.mesh.position.set(cx + m.ox, floorY + 0.04 + cfg.rise * m.speedScale * (um * um), cz + m.oz)
      }

      for (const p of pebbles) {
        const up = Math.max(0, (u - p.phase) / Math.max(1e-4, 1 - p.phase))
        p.mesh.visible = up > 0
        p.mesh.position.set(cx + p.ox, floorY + 0.04 + cfg.rise * p.speedScale * (up * up), cz + p.oz)
        p.mesh.rotation.x += p.spinX * 0.016
        p.mesh.rotation.y += p.spinY * 0.016
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnUnseenAperture(
    tile: TrickTileSpec,
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    startSec: number,
  ): void {
    const cfg = TRICK_SPRINGS['unseen-aperture']
    const anchor = unseenApertureAnchor(tile, plan)
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const mouthRoot = new THREE.Group()
    mouthRoot.position.set(anchor.x - anchor.dirX * 0.03, anchor.y, anchor.z - anchor.dirZ * 0.03)
    mouthRoot.rotation.y = anchor.faceYaw
    root.add(mouthRoot)

    const mouthGeom = new THREE.CircleGeometry(0.5, 20)
    const mouthMat = new THREE.MeshBasicMaterial({
      color: srgbColor([0.01, 0.012, 0.02]),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    })
    geometries.push(mouthGeom)
    materials.push(mouthMat)

    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat)
    markOverlay(mouthMesh)
    mouthRoot.add(mouthMesh)

    const toothCount = Math.max(0, Math.floor(cfg.teeth))
    const mouthOpenW = cfg.riftWidth * 1.5
    const toothDiam = Math.min(0.1, (mouthOpenW * 0.75) / Math.max(1, toothCount))
    const toothGeom = new THREE.ConeGeometry(0.5, 1, 6)
    const toothMat = new THREE.MeshBasicMaterial({
      color: srgbColor([0.92, 0.9, 0.82]),
      transparent: true,
      opacity: 1,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.NormalBlending,
    })
    geometries.push(toothGeom)
    materials.push(toothMat)

    const spanW = mouthOpenW * 0.72
    const teeth: { mesh: THREE.Mesh; x: number; z: number; row: number }[] = []
    for (const row of [1, -1] as const) {
      for (let i = 0; i < toothCount; i++) {
        const u = toothCount > 1 ? i / (toothCount - 1) - 0.5 : 0
        const stagger = toothCount > 1 ? (row > 0 ? 0.2 : -0.2) * (spanW / toothCount) : 0
        const x = u * spanW + stagger
        const z = row > 0 ? 0.04 : 0.02
        const mesh = new THREE.Mesh(toothGeom, toothMat)
        if (row > 0) mesh.rotation.x = Math.PI
        markOverlay(mesh)
        mouthRoot.add(mesh)
        teeth.push({ mesh, x, z, row })
      }
    }

    const pulseColor = srgbColor(cfg.color).multiplyScalar(1.7)
    const pulseGeom = new THREE.RingGeometry(0.68, 1, 28)
    const pulseMat = new THREE.MeshBasicMaterial({
      color: pulseColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const pulseMesh = new THREE.Mesh(pulseGeom, pulseMat)
    pulseMesh.position.set(0, 0, 0.06)
    pulseMesh.visible = false
    markOverlay(pulseMesh)
    mouthRoot.add(pulseMesh)
    geometries.push(pulseGeom)
    materials.push(pulseMat)

    const flashGeom = new THREE.SphereGeometry(0.16, 10, 8)
    const flashMat = new THREE.MeshBasicMaterial({
      color: pulseColor.clone(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    const flashMesh = new THREE.Mesh(flashGeom, flashMat)
    flashMesh.position.set(0, 0, 0.06)
    flashMesh.visible = false
    markOverlay(flashMesh)
    mouthRoot.add(flashMesh)
    geometries.push(flashGeom)
    materials.push(flashMat)

    const openEnd = Math.max(0, cfg.open)
    const biteEnd = openEnd + Math.max(0, cfg.bite)
    const holdEnd = biteEnd + Math.max(0, cfg.hold)
    const duration = holdEnd + Math.max(0, cfg.close)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration) {
        return false
      }
      root.visible = true

      let openFrac: number
      let jawFrac: number
      let opacity: number
      if (age < openEnd) {
        const k = openEnd > 0 ? age / openEnd : 1
        const e = inOut(k)
        openFrac = e
        jawFrac = e
        opacity = Math.min(1, k * 3)
      } else if (age < biteEnd) {
        const k = cfg.bite > 0 ? (age - openEnd) / cfg.bite : 1
        openFrac = 1
        jawFrac = 1 - k * k
        opacity = 1
      } else if (age < holdEnd) {
        openFrac = 1
        jawFrac = 0
        opacity = 1
      } else {
        const k = cfg.close > 0 ? (age - holdEnd) / cfg.close : 1
        const e = inOut(k)
        openFrac = 1 - e
        jawFrac = 0
        opacity = 1 - e
      }

      const mw = cfg.riftWidth * (0.6 + 0.9 * openFrac)
      const mh = cfg.riftHeight * (0.35 + 0.75 * openFrac)
      mouthMesh.scale.set(mw, mh, 1)
      mouthMat.opacity = opacity

      const toothScale = Math.min(1, openFrac * 1.4)
      toothMat.opacity = opacity
      const jawGap = cfg.riftHeight * 0.65 * jawFrac
      for (const th of teeth) {
        if (toothScale <= 0.01) {
          th.mesh.visible = false
        } else {
          th.mesh.visible = true
          th.mesh.scale.set(toothDiam * toothScale, cfg.toothLength * toothScale, toothDiam * toothScale)
          th.mesh.position.set(th.x, th.row * (jawGap * 0.5 + cfg.toothLength * 0.32 * toothScale), th.z)
        }
      }

      if (age >= biteEnd) {
        const pk = (age - biteEnd) / Math.max(0.05, duration - biteEnd)
        const pr = 0.15 + 0.7 * pk
        pulseMesh.visible = true
        pulseMesh.scale.set(pr, pr, 1)
        pulseMat.opacity = (1 - pk) * (1 - pk)
        flashMesh.visible = pk < 0.5
        flashMesh.scale.setScalar(1 + 1.2 * pk)
        flashMat.opacity = Math.max(0, 1 - pk * 2)
      } else {
        pulseMesh.visible = false
        flashMesh.visible = false
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnLoopingCorridor(
    tile: TrickTileSpec,
    plan: Pick<Plan, 'n' | 'sq' | 'stairRise'>,
    startSec: number,
  ): void {
    const cfg = TRICK_SPRINGS['looping-corridor']
    const bands = loopingCorridorBands(tile, plan)
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const ringCount = Math.max(0, Math.floor(cfg.rings))
    const ringLife = loopingCorridorRingLife()
    const duration = trickSpringTimeline('looping-corridor')
    const fxColor = srgbColor(cfg.color).multiplyScalar(1.45)

    const ringGeom = new THREE.RingGeometry(PULSE_RING_INNER, 1, PULSE_RING_SEGMENTS)
    geometries.push(ringGeom)

    const rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; delay: number }[] = []
    for (const band of bands) {
      for (let i = 0; i < ringCount; i++) {
        const mat = new THREE.MeshBasicMaterial({
          color: fxColor.clone(),
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        })
        materials.push(mat)
        const mesh = new THREE.Mesh(ringGeom, mat)
        mesh.position.set(band.x + band.normX * 0.03, band.y, band.z + band.normZ * 0.03)
        mesh.rotation.y = band.faceYaw
        mesh.visible = false
        markOverlay(mesh)
        root.add(mesh)
        rings.push({ mesh, mat, delay: i * cfg.ringEvery })
      }
    }

    const startRadius = Math.min(cfg.ringRadius * 0.4, Math.max(cfg.bandWidth, 0.15) * 0.6)

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration || ringCount === 0) {
        return false
      }
      root.visible = true

      for (const r of rings) {
        const rAge = age - r.delay
        if (ringLife > 0 && rAge >= 0 && rAge < ringLife) {
          const k = rAge / ringLife
          const rad = startRadius + (cfg.ringRadius - startRadius) * k
          const fadeIn = Math.min(1, k * 6)
          r.mesh.visible = true
          r.mesh.scale.set(rad, rad, 1)
          r.mat.opacity = fadeIn * (1 - k) * (1 - k)
        } else {
          r.mesh.visible = false
        }
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }

  private spawnMemoryDrain(tile: TrickTileSpec, startSec: number, seed: number): void {
    const cfg = TRICK_SPRINGS['memory-drain']
    const layout = memoryDrainLayout(tile)
    const root = new THREE.Group()
    const geometries: THREE.BufferGeometry[] = []
    const materials: THREE.Material[] = []

    const fxColor = srgbColor(cfg.color)
    const duration = trickSpringTimeline('memory-drain')

    const tearMat = new THREE.MeshBasicMaterial({
      color: fxColor.clone().multiplyScalar(1.35),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
    })
    materials.push(tearMat)

    for (const path of layout.tearPaths) {
      const curve = new THREE.CatmullRomCurve3(path.map(([x, y, z]) => new THREE.Vector3(x, y, z)))
      const geom = new THREE.TubeGeometry(curve, 20, 0.015, 8, false)
      geometries.push(geom)
      const mesh = new THREE.Mesh(geom, tearMat)
      markOverlay(mesh)
      root.add(mesh)
    }

    const dropCount = Math.max(0, Math.floor(cfg.drops))
    const dropGeom = new THREE.SphereGeometry(0.022, 8, 6)
    geometries.push(dropGeom)
    const rnd = seeded((seed ^ 0x4b1d9c37) >>> 0)
    const staggerSpan = Math.max(0, cfg.weep - cfg.dropFall)
    const drops: {
      mesh: THREE.Mesh
      mat: THREE.MeshBasicMaterial
      delay: number
      startX: number
      startY: number
      startZ: number
      jitterX: number
      landZOff: number
    }[] = []

    for (let i = 0; i < dropCount; i++) {
      const eye = layout.eyes[i % layout.eyes.length]
      const delay = dropCount > 1 ? (i / (dropCount - 1)) * staggerSpan : 0
      const mat = new THREE.MeshBasicMaterial({
        color: fxColor.clone().multiplyScalar(1.5),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
      })
      materials.push(mat)
      const mesh = new THREE.Mesh(dropGeom, mat)
      mesh.scale.set(1, 1.45, 1)
      mesh.visible = false
      markOverlay(mesh)
      root.add(mesh)
      drops.push({
        mesh,
        mat,
        delay,
        startX: eye[0],
        startY: eye[1],
        startZ: eye[2],
        jitterX: (rnd() - 0.5) * 0.025,
        landZOff: 0.04 + rnd() * 0.05,
      })
    }

    const ringGeom = new THREE.RingGeometry(0.9, 1, 48)
    ringGeom.rotateX(-Math.PI * 0.5)
    const ringMat = new THREE.MeshBasicMaterial({
      color: fxColor.clone().multiplyScalar(1.25),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    geometries.push(ringGeom)
    materials.push(ringMat)

    const ringMesh = new THREE.Mesh(ringGeom, ringMat)
    ringMesh.position.set(tile.centre[0], layout.floorY + 0.035, tile.centre[2])
    ringMesh.visible = false
    markOverlay(ringMesh)
    root.add(ringMesh)

    const startR = cfg.pedestal * 0.5
    const pedLandY = layout.pedestalTopY + 0.02

    const update = (nowSec: number): boolean => {
      const age = nowSec - startSec
      if (age < 0) {
        root.visible = false
        return true
      }
      if (age >= duration) {
        return false
      }
      root.visible = true

      const u = duration > 0 ? age / duration : 1
      tearMat.opacity = Math.sin(Math.PI * Math.min(1, Math.max(0, u)))

      for (const d of drops) {
        const dAge = age - d.delay
        if (cfg.dropFall > 0 && dAge >= 0 && dAge < cfg.dropFall) {
          const k = dAge / cfg.dropFall
          const y = d.startY - (d.startY - pedLandY) * (k * k)
          const z = d.startZ + d.landZOff * k
          d.mesh.visible = true
          d.mesh.position.set(d.startX + d.jitterX, y, z)
          d.mat.opacity = Math.min(1, k * 5) * (1 - k * k)
        } else {
          d.mesh.visible = false
        }
      }

      if (cfg.pulse > 0 && age < cfg.pulse) {
        const pk = age / cfg.pulse
        const rad = startR + (3 - startR) * pk
        ringMesh.visible = true
        ringMesh.scale.set(rad, 1, rad)
        ringMat.opacity = Math.min(1, pk * 6) * (1 - pk) * (1 - pk)
      } else {
        ringMesh.visible = false
      }

      return true
    }

    this.group.add(root)
    const eff: ActiveEffect = {
      startSec,
      endSec: startSec + duration,
      root,
      geometries,
      materials,
      update,
    }
    this.effects.push(eff)
    update(startSec)
  }
}
