import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// PERF_PAGE=1 also builds map3d-perf.html (preview channel only); a normal build never includes it.
const perfPage = process.env.PERF_PAGE === '1'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  ...(perfPage
    ? {
        build: {
          rolldownOptions: {
            input: {
              main: fileURLToPath(new URL('./index.html', import.meta.url)),
              perf: fileURLToPath(new URL('./map3d-perf.html', import.meta.url)),
            },
          },
        },
      }
    : {}),
})
