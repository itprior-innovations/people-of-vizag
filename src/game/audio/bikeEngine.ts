import { audioCtx, out, ready } from './engine'
import { ride } from '../ride'

// The player's ride: a little two-stroke-ish putter on the bike, a lower smoother
// hum in the car. Synthesized (sawtooth + lowpass), non-positional - always at the camera.

let osc: OscillatorNode | null = null
let gain: GainNode | null = null
let lp: BiquadFilterNode | null = null

/** Call every frame from RideBike (runs whatever the kind of the mounted ride). */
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
    const car = ride.kind === 'car'
    const v = Math.abs(ride.v)
    const g = v < 0.3 ? (car ? 0.016 : 0.012) : Math.min(car ? 0.07 : 0.055, (car ? 0.018 : 0.014) + v * 0.002)
    osc.frequency.setTargetAtTime((car ? 55 : 45) + v * (car ? 6 : 9), c.currentTime, 0.08)
    gain!.gain.setTargetAtTime(g, c.currentTime, 0.1)
    lp!.frequency.setTargetAtTime((car ? 240 : 350) + v * (car ? 42 : 60), c.currentTime, 0.1)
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
