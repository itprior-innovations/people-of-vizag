import { audioCtx, out, ready } from './engine'
import { ride } from '../ride'

// The player's ride, synthesized per vehicle type (no samples, no licences):
//  bike  - commuter single: saw + sub square, throttle-chop putter at low rpm
//          that smooths out with speed, brighter exhaust top.
//  car   - small 4-cyl hatch: lower fundamental, no chop, a soft third partial
//          for the smooth hum, deeper muffling.
// Non-positional - always at the camera.

let osc: OscillatorNode | null = null
let sub: OscillatorNode | null = null
let lfo: OscillatorNode | null = null
let gain: GainNode | null = null
let chop: GainNode | null = null
let lp: BiquadFilterNode | null = null

function stopAll(c: AudioContext | null) {
  const o = osc
  const s = sub
  const l = lfo
  const gn = gain!
  const ch = chop!
  if (c) gn.gain.setTargetAtTime(0, c.currentTime, 0.08)
  setTimeout(() => {
    try {
      o?.stop()
      s?.stop()
      l?.stop()
      o?.disconnect()
      s?.disconnect()
      l?.disconnect()
      gn.disconnect()
      ch.disconnect()
    } catch {
      /* already gone */
    }
  }, 400)
  osc = null
  sub = null
  lfo = null
  gain = null
  chop = null
  lp = null
}

/** Call every frame from RideBike (runs whatever the kind of the mounted ride). */
export function tickBikeEngine() {
  const c = audioCtx()
  if (ride.mounted && c && ready()) {
    const car = ride.kind === 'car'
    const v = Math.abs(ride.v)
    if (!osc) {
      osc = c.createOscillator()
      osc.type = 'sawtooth'
      sub = c.createOscillator()
      sub.type = 'square'
      lp = c.createBiquadFilter()
      lp.type = 'lowpass'
      gain = c.createGain()
      gain.gain.value = 0
      chop = c.createGain()
      chop.gain.value = 1
      // bike putter: an LFO chops the amplitude; the car leaves it at unity
      lfo = c.createOscillator()
      lfo.type = 'sine'
      const lfoG = c.createGain()
      lfoG.gain.value = 0
      lfo.connect(lfoG).connect(chop.gain)
      lfo.start()
      osc.connect(lp)
      sub.connect(lp)
      lp.connect(chop).connect(gain).connect(out('sfx'))
      osc.start()
      sub.start()
      ;(chop as unknown as { _lfoG: GainNode })._lfoG = lfoG
    }
    const lfoG = (chop as unknown as { _lfoG?: GainNode })._lfoG
    if (car) {
      const base = 42 + v * 5.2
      osc.frequency.setTargetAtTime(base * 2, c.currentTime, 0.08)
      sub?.frequency.setTargetAtTime(base, c.currentTime, 0.08)
      const g = v < 0.3 ? 0.017 : Math.min(0.075, 0.02 + v * 0.0021)
      gain!.gain.setTargetAtTime(g, c.currentTime, 0.1)
      lp!.frequency.setTargetAtTime(230 + v * 40, c.currentTime, 0.1)
      if (lfoG) lfoG.gain.setTargetAtTime(0, c.currentTime, 0.1)
    } else {
      const base = 46 + v * 8.5
      osc.frequency.setTargetAtTime(base, c.currentTime, 0.06)
      sub?.frequency.setTargetAtTime(base / 2, c.currentTime, 0.06)
      const g = v < 0.3 ? 0.013 : Math.min(0.06, 0.015 + v * 0.002)
      gain!.gain.setTargetAtTime(g, c.currentTime, 0.1)
      lp!.frequency.setTargetAtTime(340 + v * 58, c.currentTime, 0.1)
      // throttle chop: strong putter at idle, fades to a smooth note by ~14 m/s
      if (lfo && lfoG) {
        lfo.frequency.setTargetAtTime(9 + v * 1.1, c.currentTime, 0.1)
        lfoG.gain.setTargetAtTime(Math.max(0.04, 0.4 - v * 0.026) * (gain!.gain.value > 0 ? 1 : 0), c.currentTime, 0.1)
      }
    }
  } else if (osc) {
    stopAll(c)
  }
}
