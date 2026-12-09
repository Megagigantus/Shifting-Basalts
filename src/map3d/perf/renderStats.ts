// Pure helpers for whole-frame render stats: GPU name lookup and the dev-only CPU stress burn.
// three.js auto-resets renderer.info on every renderer.render() call, so with a composer the
// counters only cover the last pass; Stage disables autoReset and resets info once per frame.

/** The subset of WebGLRenderingContext needed to read the GPU name. */
export type GlRendererInfo = Pick<WebGLRenderingContext, 'getExtension' | 'getParameter' | 'RENDERER'>

/** Whole-frame render cost readouts for the dev perf overlay. */
export interface RenderStats {
  drawCalls: number
  triangles: number
  pixelRatio: number
  /** Drawing buffer size in device pixels. */
  width: number
  height: number
  gpu: string | null
}

/** Return the GPU renderer name (unmasked when available), or null when empty or unreadable. */
export function readGpuName(gl: GlRendererInfo): string | null {
  try {
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info') as
      | { UNMASKED_RENDERER_WEBGL: number }
      | null
    const renderer =
      debugInfo !== null ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    return typeof renderer === 'string' && renderer.length > 0 ? renderer : null
  } catch {
    return null
  }
}

/** Busy-wait until ms have passed on the monotonic clock (dev stress cost); a no-op for ms <= 0 or non-finite. */
export function burnCpu(ms: number, now: () => number = () => performance.now()): void {
  if (!Number.isFinite(ms) || ms <= 0) return
  const start = now()
  let end = start
  do {
    end = now()
  } while (end - start < ms)
}
