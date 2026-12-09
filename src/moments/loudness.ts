// Pure ITU-R BS.1770-4 K-weighting and momentary loudness / sample-peak meter.
// No Web Audio dependencies so it runs in both browser and Node/Vitest.

/** Biquad filter coefficients: H(z) = (b0 + b1*z^-1 + b2*z^-2) / (1 + a1*z^-1 + a2*z^-2). */
export interface BiquadCoefficients {
  b: [number, number, number]
  a: [number, number, number]
}

export interface LoudnessOptions {
  /** Sliding momentary window length in milliseconds (default 400). */
  windowMs?: number
  /** Sliding window hop in milliseconds (default 100). */
  hopMs?: number
}

export interface LoudnessLevels {
  /** Loudest momentary 400 ms K-weighted loudness in LUFS, or -Infinity for silence. */
  maxMomentaryLufs: number
  /** Highest sample peak across all channels in dBFS, or -Infinity for silence. */
  peakDb: number
}

// ITU-R BS.1770-4 continuous-time K-weighting prototype constants.
const PRE_F0_HZ = 1681.974450955533
const PRE_GAIN_DB = 3.999843853973347
const PRE_Q = 0.7071752369554196
const PRE_VB_EXP = 0.4996667741545416

const RLB_F0_HZ = 38.13547087602444
const RLB_Q = 0.5003270373238773

/**
 * Compute the two ITU-R BS.1770-4 K-weighting biquad stages
 * (high-shelf pre-filter, then RLB high-pass) for `sampleRate`.
 */
export function kWeightingCoefficients(
  sampleRate: number,
): [BiquadCoefficients, BiquadCoefficients] {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`sampleRate must be a positive finite number, got ${sampleRate}`)
  }

  // Stage 1: high-shelf pre-filter (head acoustics model).
  const k1 = Math.tan((Math.PI * PRE_F0_HZ) / sampleRate)
  const vh = Math.pow(10, PRE_GAIN_DB / 20)
  const vb = Math.pow(vh, PRE_VB_EXP)
  const a0Pre = 1 + k1 / PRE_Q + k1 * k1
  const preFilter: BiquadCoefficients = {
    b: [
      (vh + (vb * k1) / PRE_Q + k1 * k1) / a0Pre,
      (2 * (k1 * k1 - vh)) / a0Pre,
      (vh - (vb * k1) / PRE_Q + k1 * k1) / a0Pre,
    ],
    a: [
      1,
      (2 * (k1 * k1 - 1)) / a0Pre,
      (1 - k1 / PRE_Q + k1 * k1) / a0Pre,
    ],
  }

  // Stage 2: Revised Low-frequency B-weighting (RLB) high-pass.
  const k2 = Math.tan((Math.PI * RLB_F0_HZ) / sampleRate)
  const a0Rlb = 1 + k2 / RLB_Q + k2 * k2
  const rlb: BiquadCoefficients = {
    b: [1, -2, 1],
    a: [
      1,
      (2 * (k2 * k2 - 1)) / a0Rlb,
      (1 - k2 / RLB_Q + k2 * k2) / a0Rlb,
    ],
  }

  return [preFilter, rlb]
}

/**
 * Measure the loudest momentary K-weighted loudness (LUFS) and sample peak (dBFS)
 * over `channels` at `sampleRate`. Silence returns `-Infinity` for both.
 */
export function measureLevels(
  channels: Float32Array[],
  sampleRate: number,
  opts?: LoudnessOptions,
): LoudnessLevels {
  const [pre, rlb] = kWeightingCoefficients(sampleRate)

  const windowMs = opts?.windowMs ?? 400
  const hopMs = opts?.hopMs ?? 100
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new RangeError(`windowMs must be a positive finite number, got ${windowMs}`)
  }
  if (!Number.isFinite(hopMs) || hopMs <= 0) {
    throw new RangeError(`hopMs must be a positive finite number, got ${hopMs}`)
  }

  let numSamples = 0
  let peak = 0
  for (const ch of channels) {
    if (ch.length > numSamples) numSamples = ch.length
    for (let i = 0; i < ch.length; i++) {
      const abs = Math.abs(ch[i])
      if (abs > peak) peak = abs
    }
  }

  if (numSamples === 0 || peak === 0) {
    return { maxMomentaryLufs: -Infinity, peakDb: -Infinity }
  }

  const peakDb = 20 * Math.log10(peak)
  const [pb0, pb1, pb2] = pre.b
  const [, pa1, pa2] = pre.a
  const [rb0, rb1, rb2] = rlb.b
  const [, ra1, ra2] = rlb.a

  const energy = new Float64Array(numSamples)
  for (const ch of channels) {
    let pz1 = 0
    let pz2 = 0
    let rz1 = 0
    let rz2 = 0
    const len = ch.length
    for (let i = 0; i < numSamples; i++) {
      const x = i < len ? ch[i] : 0
      const p = pb0 * x + pz1
      pz1 = pb1 * x - pa1 * p + pz2
      pz2 = pb2 * x - pa2 * p

      const y = rb0 * p + rz1
      rz1 = rb1 * p - ra1 * y + rz2
      rz2 = rb2 * p - ra2 * y

      energy[i] += y * y
    }
  }

  const prefix = new Float64Array(numSamples + 1)
  for (let i = 0; i < numSamples; i++) {
    prefix[i + 1] = prefix[i] + energy[i]
  }

  const windowSamples = Math.max(1, Math.round((windowMs / 1000) * sampleRate))
  const hopSamples = Math.max(1, Math.round((hopMs / 1000) * sampleRate))

  let maxMeanSquareSum = 0
  if (numSamples <= windowSamples) {
    maxMeanSquareSum = prefix[numSamples] / numSamples
  } else {
    let lastStart = 0
    for (let start = 0; start + windowSamples <= numSamples; start += hopSamples) {
      const windowEnergy = Math.max(0, prefix[start + windowSamples] - prefix[start])
      const meanSq = windowEnergy / windowSamples
      if (meanSq > maxMeanSquareSum) maxMeanSquareSum = meanSq
      lastStart = start
    }
    if (lastStart + windowSamples < numSamples) {
      const tailStart = numSamples - windowSamples
      const windowEnergy = Math.max(0, prefix[numSamples] - prefix[tailStart])
      const meanSq = windowEnergy / windowSamples
      if (meanSq > maxMeanSquareSum) maxMeanSquareSum = meanSq
    }
  }

  const maxMomentaryLufs =
    maxMeanSquareSum > 0 ? -0.691 + 10 * Math.log10(maxMeanSquareSum) : -Infinity

  return { maxMomentaryLufs, peakDb }
}
