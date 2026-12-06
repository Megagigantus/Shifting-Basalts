// Builds Concept 2 into concepts/3d-concept-2/dist so it can be opened in a browser.
// Run from the repo root:
//   node concepts/3d-concept-2/build.mjs           build dist/ (then serve it, see README)
//   node concepts/3d-concept-2/build.mjs --routes  run the 400-room route check
// Uses a one-off esbuild through npx, so nothing is added to package.json.
// three and d3-delaunay load from a CDN at runtime (see the importmap in index.html).
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const dist = join(here, 'dist')
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
const esbuild = (args) => execFileSync(npx, ['--yes', 'esbuild@0.24.0', ...args], { stdio: 'inherit', shell: process.platform === 'win32' })
const external = ['--external:three', '--external:three/addons/*', '--external:d3-delaunay']

if (process.argv.includes('--routes')) {
  const out = join(here, 'dist', 'test-plan.mjs')
  esbuild([join(here, 'tools', 'test-plan.ts'), '--bundle', '--platform=node', '--format=esm', '--log-level=warning', `--outfile=${out}`, '--external:three', '--external:d3-delaunay'])
  execFileSync(process.execPath, [out], { stdio: 'inherit' })
} else {
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(dist, { recursive: true })
  esbuild([join(here, 'src', 'main.ts'), '--bundle', '--format=esm', '--minify', '--target=es2022', '--log-level=warning', ...external, `--outfile=${join(dist, 'main.js')}`])
  cpSync(join(here, 'index.html'), join(dist, 'index.html'))
  cpSync(join(root, 'src', 'art', 'creatures'), join(dist, 'art', 'creatures'), { recursive: true })
  cpSync(join(root, 'src', 'art', 'portraits'), join(dist, 'art', 'portraits'), { recursive: true })
  console.log('Built', dist)
}
