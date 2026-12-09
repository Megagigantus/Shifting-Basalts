// Measures offline loudness (LUFS) and sample peak (dBFS) for every synth cue in a real browser.
// Run with:
//   npm run measure-sounds
//   npm run measure-sounds -- --report
//   npm run measure-sounds -- --calibrate
//   npm run measure-sounds -- --only shift,trap
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'

type Mode = 'default' | 'report' | 'calibrate'

interface CliOpts {
  mode: Mode
  only: string[] | null
}

interface FlavorMeasurement {
  lufs: number
  peakDb: number
}

interface CueMeasurement {
  lufs: number
  minLufs: number
  maxLufs: number
  peakDb: number
  flavors?: Record<string, FlavorMeasurement>
}

interface SoundLevelsData {
  tolerance: number
  peakMaxDb: number
  trims: Record<string, number>
  flavorTrims: Record<string, Record<string, number>>
  targets: Record<string, number>
  measured: Record<string, CueMeasurement>
  [docKey: string]: unknown
}

interface RenderStats {
  trim: number
  lufs: number | null
  minLufs: number | null
  maxLufs: number | null
  peakDb: number | null
}

interface ValidatedRenderStats {
  trim: number
  lufs: number
  minLufs: number
  maxLufs: number
  peakDb: number
}

interface ReportRow {
  key: string
  flavor: string
  trim: number
  lufs: number
  minLufs: number
  maxLufs: number
  peakDb: number
  target: number | null
}

interface BrowserMetadata {
  synthKeys: string[]
  flavorsByKey: Record<string, string[]>
}

interface MeasureWindow {
  __soundMeasure?: {
    renderGroup: (
      key: string,
      flavor: string | null,
      trimOverride: number | null,
    ) => Promise<RenderStats>
  }
}

type RenderGroupFn = (
  key: string,
  flavor: string | null,
  trimOverride: number | null,
) => Promise<ValidatedRenderStats>

const EVALUATE_TIMEOUT_MS = 180_000
const MAX_CALIBRATE_PASSES = 5
const CALIBRATE_STOP_DB = 0.2
const PEAK_CAP_MARGIN_DB = 0.3
const PEAK_CAP_STOP_DB = 0.1
const MIN_TRIM = 0.001

function parseOnlyList(raw: string): string[] {
  const keys = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (keys.length === 0) {
    throw new Error('--only requires a comma-separated list of synth keys')
  }
  return [...new Set(keys)]
}

function parseArgs(argv: string[]): CliOpts {
  let report = false
  let calibrate = false
  let only: string[] | null = null

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg === '--report') {
      report = true
    } else if (arg === '--calibrate') {
      calibrate = true
    } else if (arg === '--only') {
      const val = argv[++i]
      if (!val) throw new Error('--only requires a comma-separated list of synth keys')
      only = parseOnlyList(val)
    } else if (arg.startsWith('--only=')) {
      only = parseOnlyList(arg.slice('--only='.length))
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown flag "${arg}"`)
    } else {
      throw new Error(`Unexpected argument "${arg}"`)
    }
  }

  if (report && calibrate) {
    throw new Error('Cannot combine --report and --calibrate')
  }

  const mode: Mode = report ? 'report' : calibrate ? 'calibrate' : 'default'
  return { mode, only }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => rejectPromise(new Error(`${label} timed out after ${ms} ms`)), ms)
    promise.then(
      (val) => {
        clearTimeout(timer)
        resolvePromise(val)
      },
      (err) => {
        clearTimeout(timer)
        rejectPromise(err)
      },
    )
  })
}

function serverBaseUrl(server: ViteDevServer): string {
  const local = server.resolvedUrls?.local[0]
  if (local) return local.replace(/\/+$/, '')
  const addr = server.httpServer?.address()
  if (addr && typeof addr !== 'string') {
    return `http://localhost:${addr.port}`
  }
  throw new Error('Could not determine Vite dev server URL')
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return rounded === 0 ? 0 : rounded
}

function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000
  return rounded === 0 ? 0 : rounded
}

function formatDb(value: number): string {
  return round1(value).toFixed(1)
}

function formatSignedDb(value: number): string {
  const rounded = round1(value)
  if (rounded === 0) return '0.0'
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`
}

function formatTrim(value: number): string {
  return round3(value).toFixed(3)
}

function readSoundLevels(filePath: string): SoundLevelsData {
  const raw = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  const parsed = JSON.parse(raw) as Partial<SoundLevelsData>
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('src/data/sound-levels.json must be a JSON object')
  }
  if (!isFiniteNum(parsed.tolerance) || parsed.tolerance < 0) {
    throw new Error('src/data/sound-levels.json: tolerance must be a finite number >= 0')
  }
  if (!isFiniteNum(parsed.peakMaxDb)) {
    throw new Error('src/data/sound-levels.json: peakMaxDb must be a finite number')
  }
  if (!parsed.trims || typeof parsed.trims !== 'object' || Array.isArray(parsed.trims)) {
    throw new Error('src/data/sound-levels.json: missing trims object')
  }
  if (
    !parsed.flavorTrims ||
    typeof parsed.flavorTrims !== 'object' ||
    Array.isArray(parsed.flavorTrims)
  ) {
    throw new Error('src/data/sound-levels.json: missing flavorTrims object')
  }
  if (!parsed.targets || typeof parsed.targets !== 'object' || Array.isArray(parsed.targets)) {
    throw new Error('src/data/sound-levels.json: missing targets object')
  }
  if (!parsed.measured || typeof parsed.measured !== 'object' || Array.isArray(parsed.measured)) {
    throw new Error('src/data/sound-levels.json: missing measured object')
  }
  return parsed as SoundLevelsData
}

function assertFiniteRender(
  stats: RenderStats,
  key: string,
  flavor: string | null,
): ValidatedRenderStats {
  const label = flavor ? `"${key}" (${flavor})` : `"${key}"`
  if (
    !isFiniteNum(stats.lufs) ||
    !isFiniteNum(stats.minLufs) ||
    !isFiniteNum(stats.maxLufs) ||
    !isFiniteNum(stats.peakDb) ||
    !isFiniteNum(stats.trim) ||
    stats.trim <= 0
  ) {
    throw new Error(`Offline render for ${label} produced non-finite levels or invalid trim`)
  }
  return {
    trim: stats.trim,
    lufs: stats.lufs,
    minLufs: stats.minLufs,
    maxLufs: stats.maxLufs,
    peakDb: stats.peakDb,
  }
}

function computeNextTrim(
  currentTrim: number,
  lufs: number,
  peakDb: number,
  target: number,
  peakMaxDb: number,
): { nextTrim: number; converged: boolean } {
  const deltaToTarget = target - lufs
  if (peakDb + deltaToTarget > peakMaxDb) {
    const capDelta = peakMaxDb - PEAK_CAP_MARGIN_DB - peakDb
    const converged = Math.abs(capDelta) <= PEAK_CAP_STOP_DB && peakDb <= peakMaxDb
    const nextTrim = converged
      ? currentTrim
      : Math.max(MIN_TRIM, currentTrim * Math.pow(10, capDelta / 20))
    return { nextTrim, converged }
  }

  const converged = Math.abs(deltaToTarget) <= CALIBRATE_STOP_DB
  const nextTrim = converged
    ? currentTrim
    : Math.max(MIN_TRIM, currentTrim * Math.pow(10, deltaToTarget / 20))
  return { nextTrim, converged }
}

function isPeakLimitedFinal(
  lufs: number,
  peakDb: number,
  target: number,
  peakMaxDb: number,
): boolean {
  return lufs < target - CALIBRATE_STOP_DB && peakDb + (target - lufs) > peakMaxDb
}

async function calibrateKey(
  key: string,
  flavors: readonly string[],
  target: number,
  data: SoundLevelsData,
  renderGroup: RenderGroupFn,
): Promise<{
  baseStats: ValidatedRenderStats
  flavorStats: Map<string, ValidatedRenderStats>
  passesUsed: number
}> {
  let keyTrim =
    Object.hasOwn(data.trims, key) && isFiniteNum(data.trims[key]) && data.trims[key] > 0
      ? data.trims[key]
      : 1
  const existingFlavorMap = Object.hasOwn(data.flavorTrims, key)
    ? data.flavorTrims[key]
    : undefined
  const flavorTrims: Record<string, number> = {}
  for (const flavor of flavors) {
    const val =
      existingFlavorMap && Object.hasOwn(existingFlavorMap, flavor)
        ? existingFlavorMap[flavor]
        : undefined
    flavorTrims[flavor] = isFiniteNum(val) && val > 0 ? val : 1
  }

  let baseStats: ValidatedRenderStats | undefined
  const flavorStats = new Map<string, ValidatedRenderStats>()
  let lastMeasuredKeyTrim = keyTrim
  const lastMeasuredFlavorMults: Record<string, number> = { ...flavorTrims }
  let passesUsed = 1

  for (let pass = 1; pass <= MAX_CALIBRATE_PASSES; pass++) {
    passesUsed = pass
    baseStats = await renderGroup(key, null, keyTrim)
    lastMeasuredKeyTrim = keyTrim
    for (const flavor of flavors) {
      lastMeasuredFlavorMults[flavor] = flavorTrims[flavor]
      flavorStats.set(flavor, await renderGroup(key, flavor, keyTrim * flavorTrims[flavor]))
    }

    const keyStep = computeNextTrim(
      keyTrim,
      baseStats.lufs,
      baseStats.peakDb,
      target,
      data.peakMaxDb,
    )
    let allConverged = keyStep.converged
    const nextFlavorTrims: Record<string, number> = {}

    for (const flavor of flavors) {
      const fStats = flavorStats.get(flavor)
      if (!fStats) throw new Error(`Missing render stats for "${key}" (${flavor})`)
      const fStep = computeNextTrim(
        keyTrim * flavorTrims[flavor],
        fStats.lufs,
        fStats.peakDb,
        target,
        data.peakMaxDb,
      )
      if (!fStep.converged) allConverged = false
      nextFlavorTrims[flavor] = Math.max(MIN_TRIM, fStep.nextTrim / keyStep.nextTrim)
    }

    keyTrim = keyStep.nextTrim
    for (const flavor of flavors) {
      flavorTrims[flavor] = nextFlavorTrims[flavor]
    }
    if (allConverged) break
  }

  if (!baseStats) {
    throw new Error(`Calibration ran zero passes for "${key}"`)
  }

  const finalKeyTrim = Math.max(MIN_TRIM, round3(keyTrim))
  const finalFlavorTrims: Record<string, number> = {}
  for (const flavor of flavors) {
    finalFlavorTrims[flavor] = Math.max(MIN_TRIM, round3(flavorTrims[flavor]))
  }

  // Re-measure whenever the final pass updated trims or 3-decimal rounding changed them.
  if (finalKeyTrim !== lastMeasuredKeyTrim) {
    baseStats = await renderGroup(key, null, finalKeyTrim)
  }
  for (const flavor of flavors) {
    const roundedEffective = finalKeyTrim * finalFlavorTrims[flavor]
    const prevEffective = lastMeasuredKeyTrim * lastMeasuredFlavorMults[flavor]
    if (roundedEffective !== prevEffective) {
      flavorStats.set(flavor, await renderGroup(key, flavor, roundedEffective))
    }
  }

  data.trims[key] = finalKeyTrim
  if (flavors.length > 0) {
    const prevFlavorObj = Object.hasOwn(data.flavorTrims, key) ? data.flavorTrims[key] : {}
    const nextFlavorObj: Record<string, number> = {}
    for (const [k, v] of Object.entries(prevFlavorObj)) {
      if (k.startsWith('_')) nextFlavorObj[k] = v
    }
    for (const flavor of flavors) {
      nextFlavorObj[flavor] = finalFlavorTrims[flavor]
    }
    data.flavorTrims[key] = nextFlavorObj
  }

  return { baseStats, flavorStats, passesUsed }
}

function mergeOrderedRecord<T>(
  existing: Record<string, T>,
  updates: Record<string, T>,
  orderedKeys: readonly string[],
  preserveUnselected: boolean,
): Record<string, T> {
  const next: Record<string, T> = {}
  for (const [k, v] of Object.entries(existing)) {
    if (k.startsWith('_')) {
      next[k] = v
    }
  }
  for (const key of orderedKeys) {
    if (Object.hasOwn(updates, key)) {
      next[key] = updates[key]
    } else if (preserveUnselected && Object.hasOwn(existing, key)) {
      next[key] = existing[key]
    }
  }
  if (preserveUnselected) {
    for (const [k, v] of Object.entries(existing)) {
      if (!k.startsWith('_') && !Object.hasOwn(next, k)) {
        next[k] = v
      }
    }
  }
  return next
}

function printReportTable(rows: readonly ReportRow[]): void {
  const headers = ['key', 'flavor', 'trim', 'LUFS', 'min', 'max', 'peak dB', 'target', 'diff']
  const stringRows = rows.map((row) => [
    row.key,
    row.flavor,
    formatTrim(row.trim),
    formatDb(row.lufs),
    formatDb(row.minLufs),
    formatDb(row.maxLufs),
    formatDb(row.peakDb),
    row.target !== null ? formatDb(row.target) : '-',
    row.target !== null ? formatSignedDb(row.lufs - row.target) : '-',
  ])

  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...stringRows.map((r) => r[idx].length)),
  )
  const formatLine = (cols: readonly string[]): string =>
    cols
      .map((cell, idx) => (idx <= 1 ? cell.padEnd(widths[idx]) : cell.padStart(widths[idx])))
      .join('  ')

  console.log('')
  console.log(formatLine(headers))
  console.log('-'.repeat(widths.reduce((sum, w) => sum + w, 0) + (widths.length - 1) * 2))
  for (const r of stringRows) {
    console.log(formatLine(r))
  }
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2))
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const soundLevelsPath = resolve(repoRoot, 'src/data/sound-levels.json')
  const data = readSoundLevels(soundLevelsPath)

  let server: ViteDevServer | null = null
  let browser: Browser | null = null
  let failed = false
  const pageErrors: string[] = []

  try {
    server = await createServer({
      optimizeDeps: { entries: ['sound-board.html'] },
      server: {
        port: 5191,
        strictPort: false,
      },
    })
    await server.listen()
    const boardUrl = `${serverBaseUrl(server)}/sound-board.html`

    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(EVALUATE_TIMEOUT_MS)

    page.on('pageerror', (err) => {
      const msg = err instanceof Error ? (err.stack ?? err.message) : String(err)
      pageErrors.push(msg)
      console.error(`[pageerror] ${msg}`)
    })
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        console.error(`[console.error] ${msg.text()}`)
      }
    })

    await page.goto(boardUrl, { waitUntil: 'domcontentloaded' })

    const metadata = await withTimeout(
      page.evaluate(async (): Promise<BrowserMetadata> => {
        const [synthMod, loudnessMod, soundDesignMod, boardModelMod, soundDesignJsonMod] =
          await Promise.all([
            import('/src/moments/synth.ts'),
            import('/src/moments/loudness.ts'),
            import('/src/moments/soundDesign.ts'),
            import('/src/moments/soundBoard/boardModel.ts'),
            import('/src/data/sound-design.json'),
          ])

        const flavorsByKey = boardModelMod.flavorsFromData(
          soundDesignJsonMod.default as Record<string, unknown>,
        )

        const renderGroup = async (
          key: string,
          flavor: string | null,
          trimOverride: number | null,
        ): Promise<RenderStats> => {
          const sampleRate = 48000
          const count = soundDesignMod.variantCount(key)
          const lengthSamples = Math.ceil((synthMod.synthLength(key) + 1) * sampleRate)
          const trim =
            trimOverride !== null ? trimOverride : synthMod.trimFor(key, flavor ?? undefined)

          const variantLufs: number[] = []
          const variantPeaks: number[] = []

          for (let variant = 0; variant < count; variant++) {
            const ctx = new OfflineAudioContext(2, lengthSamples, sampleRate)
            const scheduled = synthMod.scheduleSynth(ctx, ctx.destination, key, {
              variant,
              ...(flavor !== null ? { flavor } : {}),
              room: 'medium',
              pan: 0,
              phone: false,
              vary: false,
              trim,
            })
            if (!scheduled) {
              throw new Error(
                `scheduleSynth returned false for "${key}"${flavor ? ` (${flavor})` : ''} variant ${variant}`,
              )
            }
            const rendered = await ctx.startRendering()
            const channels = [rendered.getChannelData(0), rendered.getChannelData(1)]
            const levels = loudnessMod.measureLevels(channels, sampleRate)
            variantLufs.push(levels.maxMomentaryLufs)
            variantPeaks.push(levels.peakDb)
          }

          let energySum = 0
          for (const val of variantLufs) {
            if (Number.isFinite(val)) {
              energySum += Math.pow(10, val / 10)
            }
          }
          const lufs = energySum > 0 ? 10 * Math.log10(energySum / variantLufs.length) : -Infinity
          const minLufs = Math.min(...variantLufs)
          const maxLufs = Math.max(...variantLufs)
          const peakDb = Math.max(...variantPeaks)

          return {
            trim,
            lufs: Number.isFinite(lufs) ? lufs : null,
            minLufs: Number.isFinite(minLufs) ? minLufs : null,
            maxLufs: Number.isFinite(maxLufs) ? maxLufs : null,
            peakDb: Number.isFinite(peakDb) ? peakDb : null,
          }
        }

        ;(window as MeasureWindow).__soundMeasure = { renderGroup }
        return {
          synthKeys: [...synthMod.SYNTH_KEYS],
          flavorsByKey,
        }
      }),
      EVALUATE_TIMEOUT_MS,
      'Initialize browser audio measurer',
    )

    const synthKeySet = new Set(metadata.synthKeys)
    const selectedKeys = opts.only ?? metadata.synthKeys
    if (opts.only) {
      for (const k of opts.only) {
        if (!synthKeySet.has(k)) {
          throw new Error(`Unknown synth key in --only: "${k}"`)
        }
      }
    }

    const renderGroupInBrowser: RenderGroupFn = async (key, flavor, trimOverride) => {
      const rawStats = await withTimeout(
        page.evaluate(
          ({ k, f, t }) => {
            const api = (window as MeasureWindow).__soundMeasure
            if (!api) throw new Error('window.__soundMeasure is unavailable')
            return api.renderGroup(k, f, t)
          },
          { k: key, f: flavor, t: trimOverride },
        ),
        EVALUATE_TIMEOUT_MS,
        `Render ${key}${flavor ? ` (${flavor})` : ''}`,
      )
      return assertFiniteRender(rawStats, key, flavor)
    }

    const measuredUpdates: Record<string, CueMeasurement> = {}
    const reportRows: ReportRow[] = []
    const outOfToleranceKeys = new Set<string>()
    const peakLimitedKeys = new Set<string>()
    const overPeakKeys = new Set<string>()
    let untargetedCount = 0

    for (let idx = 0; idx < selectedKeys.length; idx++) {
      const key = selectedKeys[idx]
      const flavors = metadata.flavorsByKey[key] ?? []
      const rawTarget = Object.hasOwn(data.targets, key) ? data.targets[key] : undefined
      const target = isFiniteNum(rawTarget) ? rawTarget : null
      if (target === null) untargetedCount++

      let baseStats: ValidatedRenderStats
      let flavorStats: Map<string, ValidatedRenderStats>
      let passesUsed = 1

      if (opts.mode === 'calibrate' && target !== null) {
        const res = await calibrateKey(key, flavors, target, data, renderGroupInBrowser)
        baseStats = res.baseStats
        flavorStats = res.flavorStats
        passesUsed = res.passesUsed
      } else {
        baseStats = await renderGroupInBrowser(key, null, null)
        flavorStats = new Map<string, ValidatedRenderStats>()
        for (const flavor of flavors) {
          flavorStats.set(flavor, await renderGroupInBrowser(key, flavor, null))
        }
      }

      const measuredEntry: CueMeasurement = {
        lufs: round1(baseStats.lufs),
        minLufs: round1(baseStats.minLufs),
        maxLufs: round1(baseStats.maxLufs),
        peakDb: round1(baseStats.peakDb),
      }
      if (flavors.length > 0) {
        const flavorMap: Record<string, FlavorMeasurement> = {}
        for (const flavor of flavors) {
          const fStats = flavorStats.get(flavor)
          if (!fStats) throw new Error(`Missing render stats for "${key}" (${flavor})`)
          flavorMap[flavor] = {
            lufs: round1(fStats.lufs),
            peakDb: round1(fStats.peakDb),
          }
        }
        measuredEntry.flavors = flavorMap
      }
      measuredUpdates[key] = measuredEntry

      reportRows.push({
        key,
        flavor: '-',
        trim: baseStats.trim,
        lufs: baseStats.lufs,
        minLufs: baseStats.minLufs,
        maxLufs: baseStats.maxLufs,
        peakDb: baseStats.peakDb,
        target,
      })
      for (const flavor of flavors) {
        const fStats = flavorStats.get(flavor)
        if (!fStats) throw new Error(`Missing render stats for "${key}" (${flavor})`)
        reportRows.push({
          key,
          flavor,
          trim: fStats.trim,
          lufs: fStats.lufs,
          minLufs: fStats.minLufs,
          maxLufs: fStats.maxLufs,
          peakDb: fStats.peakDb,
          target,
        })
      }

      let keyPeakLimited = false
      if (target !== null) {
        if (Math.abs(measuredEntry.lufs - target) > data.tolerance + 1e-9) {
          outOfToleranceKeys.add(key)
        }
        if (
          opts.mode === 'calibrate' &&
          isPeakLimitedFinal(baseStats.lufs, baseStats.peakDb, target, data.peakMaxDb)
        ) {
          keyPeakLimited = true
          peakLimitedKeys.add(key)
        }
        for (const flavor of flavors) {
          const fStats = flavorStats.get(flavor)
          if (!fStats) throw new Error(`Missing render stats for "${key}" (${flavor})`)
          if (Math.abs(round1(fStats.lufs) - target) > data.tolerance + 1e-9) {
            outOfToleranceKeys.add(key)
          }
          if (
            opts.mode === 'calibrate' &&
            isPeakLimitedFinal(fStats.lufs, fStats.peakDb, target, data.peakMaxDb)
          ) {
            keyPeakLimited = true
            peakLimitedKeys.add(key)
          }
        }
      }

      if (measuredEntry.peakDb > data.peakMaxDb) {
        overPeakKeys.add(key)
      }
      for (const flavor of flavors) {
        const fStats = flavorStats.get(flavor)
        if (fStats && round1(fStats.peakDb) > data.peakMaxDb) {
          overPeakKeys.add(key)
        }
      }

      const tags: string[] = []
      if (flavors.length > 0) tags.push(`${flavors.length} flavors`)
      if (opts.mode === 'calibrate' && target !== null) tags.push(`${passesUsed}p`)
      if (target !== null) {
        tags.push(`target ${formatDb(target)} (${formatSignedDb(baseStats.lufs - target)})`)
      } else {
        tags.push('no target')
      }
      if (keyPeakLimited) tags.push('PEAK-LIMITED')
      console.log(
        `[${idx + 1}/${selectedKeys.length}] ${key}: ${formatDb(baseStats.lufs)} LUFS (peak ${formatDb(baseStats.peakDb)} dB, trim ${formatTrim(baseStats.trim)}; ${tags.join(', ')})`,
      )
    }

    if (opts.mode === 'report') {
      printReportTable(reportRows)
    } else {
      data.measured = mergeOrderedRecord(
        data.measured,
        measuredUpdates,
        metadata.synthKeys,
        opts.only !== null,
      )
      writeFileSync(soundLevelsPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    }

    console.log('')
    console.log(`Summary (${opts.mode}):`)
    console.log(
      `  Keys measured: ${selectedKeys.length}${untargetedCount > 0 ? ` (${untargetedCount} without target)` : ''}`,
    )
    console.log(
      `  Keys out of tolerance (±${formatDb(data.tolerance)} dB): ${outOfToleranceKeys.size}${outOfToleranceKeys.size > 0 ? ` (${[...outOfToleranceKeys].join(', ')})` : ''}`,
    )
    console.log(
      `  Peak-limited keys: ${peakLimitedKeys.size}${peakLimitedKeys.size > 0 ? ` (${[...peakLimitedKeys].join(', ')})` : ''}`,
    )
    if (overPeakKeys.size > 0) {
      console.log(
        `  Keys above peakMaxDb (${formatDb(data.peakMaxDb)} dB): ${overPeakKeys.size} (${[...overPeakKeys].join(', ')})`,
      )
    }
    if (opts.mode === 'report') {
      console.log('  Report mode: nothing written.')
    } else {
      console.log(`  Wrote ${soundLevelsPath}`)
    }
  } catch (err) {
    failed = true
    console.error('measure-sounds failed:', err)
  } finally {
    if (browser) {
      await browser.close().catch((err) => console.error('Failed to close browser:', err))
    }
    if (server) {
      await server.close().catch((err) => console.error('Failed to close Vite server:', err))
    }
  }

  if (failed || pageErrors.length > 0) {
    process.exitCode = 1
  }
}

await main()
