// Captures R1..R5 review shots (High and Low quality) from the dev review page.
// Run with: npm run review-shots [-- --only r1,r3] [--out <dir>] [--gpu]
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'

interface CliOpts {
  outDir: string
  only: string[] | null
  gpu: boolean
}

interface ReviewWindow {
  __map3d?: {
    ready: boolean
    shots: string[]
    shot(id: string, quality?: string): Promise<void>
  }
}

const EVALUATE_TIMEOUT_MS = 180_000
const READY_TIMEOUT_MS = 120_000

function parseArgs(argv: string[], defaultOutDir: string): CliOpts {
  let outDir = defaultOutDir
  let only: string[] | null = null
  let gpu = false

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--gpu') {
      gpu = true
    } else if (arg === '--out') {
      const val = argv[++i]
      if (!val) throw new Error('--out requires a directory path')
      outDir = resolve(process.cwd(), val)
    } else if (arg.startsWith('--out=')) {
      const val = arg.slice('--out='.length)
      if (!val) throw new Error('--out requires a directory path')
      outDir = resolve(process.cwd(), val)
    } else if (arg === '--only') {
      const val = argv[++i]
      if (!val) throw new Error('--only requires a comma-separated list of shot ids')
      only = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    } else if (arg.startsWith('--only=')) {
      const val = arg.slice('--only='.length)
      if (!val) throw new Error('--only requires a comma-separated list of shot ids')
      only = val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    }
  }

  return { outDir, only, gpu }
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

async function main(): Promise<void> {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
  const opts = parseArgs(process.argv.slice(2), resolve(repoRoot, 'review-shots'))

  let server: ViteDevServer | null = null
  let browser: Browser | null = null
  let failed = false
  const pageErrors: string[] = []

  try {
    server = await createServer({
      optimizeDeps: { entries: ['index.html', 'map3d-review.html'] },
      server: {
        port: 5190,
        strictPort: false,
      },
    })
    await server.listen()
    const reviewUrl = `${serverBaseUrl(server)}/map3d-review.html`

    browser = await chromium.launch({
      headless: true,
      args: opts.gpu
        ? []
        : [
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
          ],
    })

    const context = await browser.newContext({
      viewport: { width: 1600, height: 900 },
      deviceScaleFactor: 1,
    })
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

    await page.goto(reviewUrl, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => Boolean((window as ReviewWindow).__map3d?.ready), undefined, {
      timeout: READY_TIMEOUT_MS,
    })

    const availableShots = await withTimeout(
      page.evaluate(() => (window as ReviewWindow).__map3d?.shots ?? []),
      EVALUATE_TIMEOUT_MS,
      'Read __map3d.shots',
    )
    const shotIds = opts.only ?? availableShots
    if (shotIds.length === 0) {
      throw new Error('No review shots to render')
    }

    mkdirSync(opts.outDir, { recursive: true })

    for (const id of shotIds) {
      try {
        await withTimeout(
          page.evaluate(
            ({ shotId, quality }) => {
              const api = (window as ReviewWindow).__map3d
              if (!api) throw new Error('window.__map3d is unavailable')
              return api.shot(shotId, quality)
            },
            { shotId: id, quality: 'high' },
          ),
          EVALUATE_TIMEOUT_MS,
          `shot(${id}, high)`,
        )
        const highPath = join(opts.outDir, `${id}.png`)
        await page.screenshot({ path: highPath })
        console.log(`Wrote ${highPath}`)

        await withTimeout(
          page.evaluate(
            ({ shotId, quality }) => {
              const api = (window as ReviewWindow).__map3d
              if (!api) throw new Error('window.__map3d is unavailable')
              return api.shot(shotId, quality)
            },
            { shotId: id, quality: 'low' },
          ),
          EVALUATE_TIMEOUT_MS,
          `shot(${id}, low)`,
        )
        const lowPath = join(opts.outDir, `${id}-low.png`)
        await page.screenshot({ path: lowPath })
        console.log(`Wrote ${lowPath}`)
      } catch (err) {
        failed = true
        console.error(`Shot "${id}" failed:`, err)
      }
    }
  } catch (err) {
    failed = true
    console.error('Review shot runner failed:', err)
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
