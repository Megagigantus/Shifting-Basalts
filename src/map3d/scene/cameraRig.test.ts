import { describe, expect, it } from 'vitest'
import map3dData from '../../data/map-3d.json'
import type { Side } from '../../rules/battleMap'
import { cameraPose, panLimit, projectToNdc, type CameraMode, type Vec3 } from './cameraRig'

function oldEntryDir(side: Side): [number, number] {
  switch (side) {
    case 'north':
      return [0, -1]
    case 'east':
      return [1, 0]
    case 'west':
      return [-1, 0]
    default:
      return [0, 1]
  }
}

function oldComputePose(mode: CameraMode, n: number, aspect: number, entrySide: Side, isBoss: boolean) {
  const PLAY_FOV = 38
  const TOP_FOV = 24
  const LOW_FOV = 40
  const PLAY_TILT_RAD = (55 * Math.PI) / 180
  const LOW_HEIGHT = 1.6
  const LOW_INSET = 1.5
  const LOW_PITCH_RAD = (14 * Math.PI) / 180

  const [dx, dz] = oldEntryDir(entrySide)
  const halfSpan = n / 2 + 0.65

  if (mode === 'top') {
    const tanHalf = Math.tan(((TOP_FOV * Math.PI) / 180) / 2)
    const dist = halfSpan / (tanHalf * Math.min(1, aspect))
    return {
      pos: [dx * 0.02, dist, dz * 0.02] as [number, number, number],
      target: [0, 0, 0] as [number, number, number],
      fov: TOP_FOV,
    }
  }

  if (mode === 'low') {
    const pos: [number, number, number] = [dx * (n / 2 - LOW_INSET), LOW_HEIGHT, dz * (n / 2 - LOW_INSET)]
    const horizDist = LOW_HEIGHT / Math.tan(LOW_PITCH_RAD)
    const target: [number, number, number] = [pos[0] - dx * horizDist, 0, pos[2] - dz * horizDist]
    return { pos, target, fov: LOW_FOV }
  }

  const tanHalf = Math.tan(((PLAY_FOV * Math.PI) / 180) / 2)
  const fitDist = halfSpan / (tanHalf * Math.min(1, aspect)) + (n / 2) * Math.cos(PLAY_TILT_RAD)
  const d = Math.max(n * 1.25 + 5, fitDist)
  const targetOffset = isBoss ? -n * 0.1 : 0.6
  const targetY = isBoss ? 0.8 : 0.4
  const target: [number, number, number] = [dx * targetOffset, targetY, dz * targetOffset]
  const pos: [number, number, number] = [
    target[0] + dx * Math.cos(PLAY_TILT_RAD) * d,
    Math.sin(PLAY_TILT_RAD) * d,
    target[2] + dz * Math.cos(PLAY_TILT_RAD) * d,
  ]
  return { pos, target, fov: PLAY_FOV }
}

function dist3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

describe('cameraPose', () => {
  it('reproduces the original computePose values for turn 0, zoom 1, pan [0, 0]', () => {
    const cases: { mode: CameraMode; n: number; aspect: number; entrySide: Side; isBoss: boolean }[] = [
      { mode: 'play', n: 6, aspect: 1, entrySide: 'south', isBoss: false },
      { mode: 'play', n: 10, aspect: 1, entrySide: 'east', isBoss: false },
      { mode: 'play', n: 10, aspect: 1.75, entrySide: 'west', isBoss: false },
      { mode: 'top', n: 10, aspect: 1, entrySide: 'south', isBoss: false },
      { mode: 'top', n: 14, aspect: 0.5, entrySide: 'east', isBoss: true },
      { mode: 'low', n: 10, aspect: 1, entrySide: 'south', isBoss: false },
    ]

    for (const c of cases) {
      const expected = oldComputePose(c.mode, c.n, c.aspect, c.entrySide, c.isBoss)
      const actual = cameraPose({ ...c, turn: 0, zoom: 1, pan: [0, 0] })
      expect(actual.fov).toBe(expected.fov)
      expect(actual.pos).toEqual(expected.pos)
      expect(actual.target).toEqual(expected.target)
    }
  })

  it('keeps play pitch at or above minPitchDeg for all turns, zooms, aspects, and room sizes', () => {
    const sides: Side[] = ['north', 'south', 'east', 'west']
    for (const n of [6, 10, 14]) {
      for (const entrySide of sides) {
        for (const isBoss of [false, true]) {
          for (const aspect of [0.5, 1, 1.8]) {
            for (const turn of [-2, -1, 0, 1, 2, 3, 4]) {
              for (const zoom of [0.5, 1, 1.5, 2, 3, 5]) {
                const pose = cameraPose({
                  mode: 'play',
                  n,
                  aspect,
                  entrySide,
                  isBoss,
                  turn,
                  zoom,
                  pan: [1, -1],
                })
                const horiz = Math.hypot(pose.pos[0] - pose.target[0], pose.pos[2] - pose.target[2])
                const pitchDeg = (Math.atan2(pose.pos[1] - pose.target[1], horiz) * 180) / Math.PI
                expect(pitchDeg).toBeGreaterThanOrEqual(map3dData.camera.minPitchDeg)
              }
            }
          }
        }
      }
    }
  })

  it('rotates the horizontal viewing direction by 90 degrees clockwise per turn step and wraps mod 4', () => {
    const viewDirXZ = (turn: number): [number, number] => {
      const pose = cameraPose({
        mode: 'play',
        n: 10,
        aspect: 1,
        entrySide: 'south',
        isBoss: false,
        turn,
        zoom: 1,
        pan: [0, 0],
      })
      const vx = pose.target[0] - pose.pos[0]
      const vz = pose.target[2] - pose.pos[2]
      const len = Math.hypot(vx, vz)
      return [Math.round(vx / len), Math.round(vz / len)]
    }

    // Entry south -> viewing north (0, -1), then clockwise: east (1, 0), south (0, 1), west (-1, 0).
    expect(viewDirXZ(0)).toEqual([0, -1])
    expect(viewDirXZ(1)).toEqual([1, 0])
    expect(viewDirXZ(2)).toEqual([0, 1])
    expect(viewDirXZ(3)).toEqual([-1, 0])
    expect(viewDirXZ(4)).toEqual([0, -1])

    const pose0 = cameraPose({ mode: 'play', n: 10, aspect: 1, entrySide: 'east', isBoss: false, turn: 0, zoom: 1, pan: [0, 0] })
    const pose4 = cameraPose({ mode: 'play', n: 10, aspect: 1, entrySide: 'east', isBoss: false, turn: 4, zoom: 1, pan: [0, 0] })
    expect(pose4).toEqual(pose0)

    const poseNeg1 = cameraPose({ mode: 'play', n: 10, aspect: 1, entrySide: 'east', isBoss: false, turn: -1, zoom: 1, pan: [0, 0] })
    const pose3 = cameraPose({ mode: 'play', n: 10, aspect: 1, entrySide: 'east', isBoss: false, turn: 3, zoom: 1, pan: [0, 0] })
    expect(poseNeg1).toEqual(pose3)

    // Top view also rotates the tiny horizontal offset that sets screen-up.
    const top0 = cameraPose({ mode: 'top', n: 10, aspect: 1, entrySide: 'south', isBoss: false, turn: 0, zoom: 1, pan: [0, 0] })
    const top1 = cameraPose({ mode: 'top', n: 10, aspect: 1, entrySide: 'south', isBoss: false, turn: 1, zoom: 1, pan: [0, 0] })
    const top4 = cameraPose({ mode: 'top', n: 10, aspect: 1, entrySide: 'south', isBoss: false, turn: 4, zoom: 1, pan: [0, 0] })
    expect(top0.pos[0]).toBeCloseTo(0)
    expect(top0.pos[2]).toBeCloseTo(0.02)
    expect(top1.pos[0]).toBeCloseTo(-0.02)
    expect(top1.pos[2]).toBeCloseTo(0)
    expect(top4).toEqual(top0)
  })

  it('divides distance by zoom and clamps zoom to 1..maxZoom', () => {
    const base = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 1,
      pan: [0, 0],
    })
    const zoomed2 = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 2,
      pan: [0, 0],
    })
    expect(dist3(zoomed2.pos, zoomed2.target)).toBeCloseTo(dist3(base.pos, base.target) / 2, 8)

    const tooLow = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 0.25,
      pan: [0, 0],
    })
    expect(tooLow).toEqual(base)

    const atMax = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: map3dData.camera.maxZoom,
      pan: [0, 0],
    })
    const tooHigh = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: map3dData.camera.maxZoom + 5,
      pan: [0, 0],
    })
    expect(tooHigh).toEqual(atMax)
    expect(dist3(atMax.pos, atMax.target)).toBeCloseTo(dist3(base.pos, base.target) / map3dData.camera.maxZoom, 8)
  })

  it('clamps pan to room bounds minus panMarginSquares and resets pan to 0 at zoom 1', () => {
    const z1Unpanned = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 1,
      pan: [0, 0],
    })
    const z1Panned = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 1,
      pan: [3, -2],
    })
    expect(z1Panned).toEqual(z1Unpanned)

    const z2Base = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 2,
      pan: [0, 0],
    })
    const z2Pan = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 2,
      pan: [1.5, -2],
    })
    expect(z2Pan.target[0] - z2Base.target[0]).toBeCloseTo(1.5, 8)
    expect(z2Pan.target[2] - z2Base.target[2]).toBeCloseTo(-2, 8)
    expect(z2Pan.pos[0] - z2Base.pos[0]).toBeCloseTo(1.5, 8)
    expect(z2Pan.pos[2] - z2Base.pos[2]).toBeCloseTo(-2, 8)

    const limit = panLimit(10)
    expect(limit).toBe(5 - map3dData.camera.panMarginSquares)
    const z2Clamped = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 1,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 2,
      pan: [999, -999],
    })
    expect(z2Clamped.target[0] - z2Base.target[0]).toBeCloseTo(limit, 8)
    expect(z2Clamped.target[2] - z2Base.target[2]).toBeCloseTo(-limit, 8)
  })

  it('pulls the camera farther back on portrait aspects than square aspects', () => {
    for (const mode of ['play', 'top'] as const) {
      const square = cameraPose({
        mode,
        n: 10,
        aspect: 1,
        entrySide: 'south',
        isBoss: false,
        turn: 0,
        zoom: 1,
        pan: [0, 0],
      })
      const portrait = cameraPose({
        mode,
        n: 10,
        aspect: 0.5,
        entrySide: 'south',
        isBoss: false,
        turn: 0,
        zoom: 1,
        pan: [0, 0],
      })
      expect(dist3(portrait.pos, portrait.target)).toBeGreaterThan(dist3(square.pos, square.target))
    }
  })

  it('ignores turn, zoom, and pan in low reveal mode', () => {
    const base = cameraPose({
      mode: 'low',
      n: 10,
      aspect: 1,
      entrySide: 'east',
      isBoss: false,
      turn: 0,
      zoom: 1,
      pan: [0, 0],
    })
    const modified = cameraPose({
      mode: 'low',
      n: 10,
      aspect: 1,
      entrySide: 'east',
      isBoss: false,
      turn: 2,
      zoom: 2.5,
      pan: [3, -3],
    })
    expect(modified).toEqual(base)
  })

  it('frames portrait play tightly around the margin-expanded room corners', () => {
    const m = map3dData.camera.portraitMarginSquares
    for (const n of [6, 10, 14]) {
      const span = n / 2 + m
      const corners: readonly Vec3[] = [
        [-span, 0, -span],
        [span, 0, -span],
        [-span, 0, span],
        [span, 0, span],
      ]
      for (const aspect of [0.46, 0.56, 0.75]) {
        for (const entrySide of ['south', 'east'] as const) {
          for (const turn of [0, 1, 2, 3]) {
            for (const isBoss of [false, true]) {
              const pose = cameraPose({
                mode: 'play',
                n,
                aspect,
                entrySide,
                isBoss,
                turn,
                zoom: 1,
                pan: [0, 0],
              })
              let maxEdge = 0
              for (const corner of corners) {
                const ndc = projectToNdc(pose, aspect, corner)
                expect(ndc).not.toBeNull()
                expect(Math.abs(ndc![0])).toBeLessThanOrEqual(1 + 1e-6)
                expect(Math.abs(ndc![1])).toBeLessThanOrEqual(1 + 1e-6)
                maxEdge = Math.max(maxEdge, Math.abs(ndc![0]), Math.abs(ndc![1]))
              }
              expect(maxEdge).toBeGreaterThanOrEqual(0.95)

              const old = oldComputePose('play', n, aspect, entrySide, isBoss)
              expect(dist3(pose.pos, pose.target)).toBeLessThanOrEqual(dist3(old.pos, old.target))
            }
          }
        }
      }
    }
  })

  it('places portrait play closer to the target than before for n = 10 at aspect 0.56', () => {
    for (const isBoss of [false, true]) {
      const old = oldComputePose('play', 10, 0.56, 'south', isBoss)
      const actual = cameraPose({
        mode: 'play',
        n: 10,
        aspect: 0.56,
        entrySide: 'south',
        isBoss,
        turn: 0,
        zoom: 1,
        pan: [0, 0],
      })
      expect(dist3(actual.pos, actual.target)).toBeLessThan(dist3(old.pos, old.target))
    }
  })

  it('centres portrait play vertically around NDC y = 0 while keeping the corners framed', () => {
    const m = map3dData.camera.portraitMarginSquares
    for (const n of [6, 10, 14]) {
      const span = n / 2 + m
      const corners: readonly Vec3[] = [
        [-span, 0, -span],
        [span, 0, -span],
        [-span, 0, span],
        [span, 0, span],
      ]
      for (const aspect of [0.46, 0.56, 0.75]) {
        for (const entrySide of ['south', 'east'] as const) {
          for (const turn of [0, 1, 2, 3]) {
            for (const isBoss of [false, true]) {
              const pose = cameraPose({
                mode: 'play',
                n,
                aspect,
                entrySide,
                isBoss,
                turn,
                zoom: 1,
                pan: [0, 0],
              })
              let minNdcY = Infinity
              let maxNdcY = -Infinity
              let maxEdge = 0
              for (const corner of corners) {
                const ndc = projectToNdc(pose, aspect, corner)
                expect(ndc).not.toBeNull()
                expect(Math.abs(ndc![0])).toBeLessThanOrEqual(1 + 1e-6)
                expect(Math.abs(ndc![1])).toBeLessThanOrEqual(1 + 1e-6)
                minNdcY = Math.min(minNdcY, ndc![1])
                maxNdcY = Math.max(maxNdcY, ndc![1])
                maxEdge = Math.max(maxEdge, Math.abs(ndc![0]), Math.abs(ndc![1]))
              }
              expect(Math.abs(maxNdcY + minNdcY) / 2).toBeLessThanOrEqual(0.02)
              expect(maxEdge).toBeGreaterThanOrEqual(0.95)
            }
          }
        }
      }
    }
  })
})

describe('projectToNdc', () => {
  it('projects the camera target to (0, 0) and returns null behind the camera', () => {
    const pose = cameraPose({
      mode: 'play',
      n: 10,
      aspect: 0.56,
      entrySide: 'south',
      isBoss: false,
      turn: 0,
      zoom: 1,
      pan: [0, 0],
    })
    const targetNdc = projectToNdc(pose, 0.56, pose.target)
    expect(targetNdc).not.toBeNull()
    expect(targetNdc![0]).toBeCloseTo(0, 10)
    expect(targetNdc![1]).toBeCloseTo(0, 10)

    const behind: Vec3 = [
      2 * pose.pos[0] - pose.target[0],
      2 * pose.pos[1] - pose.target[1],
      2 * pose.pos[2] - pose.target[2],
    ]
    expect(projectToNdc(pose, 0.56, behind)).toBeNull()
    expect(projectToNdc(pose, 0.56, pose.pos)).toBeNull()
  })
})
