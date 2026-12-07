// Sound for the 3D map: the app's own synthesized cues (moments/synth.ts),
// rendered once at load and played back panned toward where things happen.
import { renderBank } from './synth3d'

const KEYS = ['roomOpen', 'shift', 'trap', 'bossReveal', 'bossPhase2', 'pistonRise', 'pistonDrop', 'slam', 'snap', 'shatter', 'zap', 'shear', 'blink', 'lens', 'columnLand']

export class Sound {
  ctx?: AudioContext
  out?: GainNode
  bank = new Map<string, AudioBuffer>()
  ready = false
  on = true
  private loading?: Promise<void>

  /** Render the bank (no user gesture needed for offline rendering). */
  prepare() {
    if (typeof OfflineAudioContext !== 'function') return Promise.resolve()
    this.loading ??= renderBank(KEYS).then((b) => { this.bank = b; this.ready = true }).catch(() => {})
    return this.loading
  }

  /** Call from a click or key press. */
  unlock() {
    if (!this.ctx) {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!C) return
      this.ctx = new C()
      this.out = this.ctx.createGain()
      this.out.gain.value = this.on ? 1 : 0
      this.out.connect(this.ctx.destination)
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {})
  }

  /** pan: -1 (left of screen) to 1 (right). */
  play(key: string, pan = 0, vol = 1, delay = 0) {
    if (!this.ctx || !this.out || !this.on) return
    const buf = this.bank.get(key)
    if (!buf) return
    const src = this.ctx.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = 0.96 + Math.random() * 0.08
    const g = this.ctx.createGain(); g.gain.value = vol
    const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)) * 0.8
    src.connect(g).connect(p).connect(this.out)
    src.start(this.ctx.currentTime + delay)
  }

  toggle() { this.on = !this.on; if (this.out) this.out.gain.value = this.on ? 1 : 0; return this.on }
}
