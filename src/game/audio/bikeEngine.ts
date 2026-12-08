import { audioCtx, out, ready } from './engine'
import { ride } from '../ride'

// The player's motorbike: a little two-stroke-ish putter that revs with speed.
// Synthesized (sawtooth + lowpass), non-positional - the bike is always at the camera.

let osc: OscillatorNode | null = null
let gain: GainNode | null = null
let lp: BiquadFilterNode | null = null

/** Call every frame from RideBike. */
export function tickBikeEngine() {
  const c = audioCtx()
  if (ride.mounted && c && ready()) {
    if (!osc) {
      osc = c.createOscillator()
      osc.type = 'sawtooth'
      lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 400
      gain = c.createGain()
      gain.gain.value = 0
      osc.connect(lp).connect(gain).connect(out('sfx'))
      osc.start()
    }
    const v = Math.abs(ride.v)
    const g = v < 0.3 ? 0.012 : Math.min(0.055, 0.014 + v * 0.002)
    osc.frequency.setTargetAtTime(45 + v * 9, c.currentTime, 0.08)
    gain!.gain.setTargetAtTime(g, c.currentTime, 0.1)
    lp!.frequency.setTargetAtTime(350 + v * 60, c.currentTime, 0.1)
  } else if (osc) {
    const o = osc
    const gn = gain!
    if (c) gn.gain.setTargetAtTime(0, c.currentTime, 0.08)
    setTimeout(() => {
      try {
        o.stop()
        o.disconnect()
        gn.disconnect()
      } catch {
        /* already gone */
      }
    }, 400)
    osc = null
    gain = null
    lp = null
  }
}
