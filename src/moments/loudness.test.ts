import { describe, expect, it } from 'vitest'
import { kWeightingCoefficients, measureLevels } from './loudness'

function sineWave(
  sampleRate: number,
  durationSec: number,
  freqHz: number,
  amplitude = 1,
): Float32Array {
  const len = Math.round(sampleRate * durationSec)
  const out = new Float32Array(len)
  const omega = (2 * Math.PI * freqHz) / sampleRate
  for (let i = 0; i < len; i++) {
    out[i] = amplitude * Math.sin(omega * i)
  }
  return out
}

describe('kWeightingCoefficients', () => {
  it('matches published ITU-R BS.1770-4 coefficients at 48000 Hz to 1e-6', () => {
    const [pre, rlb] = kWeightingCoefficients(48000)

    const expectedPreB = [1.53512485958697, -2.69169618940638, 1.19839281085285]
    const expectedPreA = [1, -1.69065929318241, 0.73248077421585]
    const expectedRlbB = [1, -2, 1]
    const expectedRlbA = [1, -1.99004745483398, 0.99007225036621]

    for (let i = 0; i < 3; i++) {
      expect(Math.abs(pre.b[i] - expectedPreB[i])).toBeLessThan(1e-6)
      expect(Math.abs(pre.a[i] - expectedPreA[i])).toBeLessThan(1e-6)
      expect(Math.abs(rlb.b[i] - expectedRlbB[i])).toBeLessThan(1e-6)
      expect(Math.abs(rlb.a[i] - expectedRlbA[i])).toBeLessThan(1e-6)
    }
  })

  it('recomputes distinct coefficients for other sample rates and rejects invalid rates', () => {
    const [pre48] = kWeightingCoefficients(48000)
    const [pre44, rlb44] = kWeightingCoefficients(44100)

    expect(pre44.a[0]).toBe(1)
    expect(rlb44.a[0]).toBe(1)
    expect(rlb44.b).toEqual([1, -2, 1])
    expect(pre44.b[0]).not.toBeCloseTo(pre48.b[0], 4)
    expect(() => kWeightingCoefficients(0)).toThrow(RangeError)
    expect(() => kWeightingCoefficients(-48000)).toThrow(RangeError)
  })
})

describe('measureLevels', () => {
  const sr = 48000

  it('measures a full-scale 997 Hz sine on one channel at -3.01 LUFS within 0.1', () => {
    const left = sineWave(sr, 2, 997, 1)
    const right = new Float32Array(left.length)
    const res = measureLevels([left, right], sr)

    expect(Math.abs(res.maxMomentaryLufs - -3.01)).toBeLessThan(0.1)
    expect(Math.abs(res.peakDb - 0)).toBeLessThan(0.01)
  })

  it('measures the same 997 Hz sine on both channels near 0.0 LUFS within 0.1', () => {
    const sine = sineWave(sr, 2, 997, 1)
    const res = measureLevels([sine, sine], sr)

    expect(Math.abs(res.maxMomentaryLufs - 0)).toBeLessThan(0.1)
    expect(Math.abs(res.peakDb - 0)).toBeLessThan(0.01)
  })

  it('lowers loudness by 6.02 dB and peak to -6.02 dB when amplitude is halved', () => {
    const full = sineWave(sr, 2, 997, 1)
    const half = sineWave(sr, 2, 997, 0.5)

    const fullRes = measureLevels([full, full], sr)
    const halfRes = measureLevels([half, half], sr)

    expect(Math.abs(fullRes.maxMomentaryLufs - halfRes.maxMomentaryLufs - 6.02)).toBeLessThan(0.05)
    expect(Math.abs(halfRes.peakDb - -6.02)).toBeLessThan(0.01)
  })

  it('returns -Infinity for both loudness and peak on silence or empty buffers', () => {
    const silent = new Float32Array(sr * 2)
    expect(measureLevels([silent, silent], sr)).toEqual({
      maxMomentaryLufs: -Infinity,
      peakDb: -Infinity,
    })
    expect(measureLevels([], sr)).toEqual({
      maxMomentaryLufs: -Infinity,
      peakDb: -Infinity,
    })
  })

  it('measures a 100 ms burst inside 2 s of silence using the 400 ms sliding window', () => {
    const total = sr * 2
    const left = new Float32Array(total)
    const right = new Float32Array(total)
    const burstStart = Math.round(0.5 * sr)
    const burst = sineWave(sr, 0.1, 997, 1)
    left.set(burst, burstStart)

    const res = measureLevels([left, right], sr)
    // 100 ms in a 400 ms window has 1/4 the mean square (-6.02 dB) of a steady -3.01 LUFS sine.
    expect(Math.abs(res.maxMomentaryLufs - -9.03)).toBeLessThan(0.3)
    expect(res.maxMomentaryLufs).toBeGreaterThan(-12)
    expect(Math.abs(res.peakDb - 0)).toBeLessThan(0.01)
  })

  it('uses the whole signal when shorter than one 400 ms window', () => {
    const short = sineWave(sr, 0.1, 997, 1)
    const silent = new Float32Array(short.length)
    const res = measureLevels([short, silent], sr)

    expect(Math.abs(res.maxMomentaryLufs - -3.01)).toBeLessThan(0.2)
  })
})
