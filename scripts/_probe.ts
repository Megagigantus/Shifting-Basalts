import { createServer } from 'vite'
import { chromium } from 'playwright'
const [, , outDir, ...jobs] = process.argv
const server = await createServer({ optimizeDeps: { entries: ['map3d-review.html'] }, server: { port: 5192, strictPort: false }, logLevel: 'error' })
await server.listen()
const url = server.resolvedUrls!.local[0]
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const pg = await b.newPage({ viewport: { width: 1600, height: 900 } })
  pg.on('pageerror', (e) => console.log('ERR', e.message))
  await pg.goto(url + 'map3d-review.html')
  await pg.waitForFunction(() => (window as any).__map3d?.ready, null, { timeout: 120000 })
  for (let i = 0; i < jobs.length; i++) {
    const r = await pg.evaluate(`(async () => { const m = window.__map3d; ${jobs[i]}; await m.frame(); return JSON.stringify(m.getCameraPose()) })()`)
    console.log(i, r)
    await pg.screenshot({ path: `${outDir}/probe-${i}.png` })
  }
} finally { await b.close(); await server.close() }
