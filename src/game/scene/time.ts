import { create } from 'zustand'
import { bengaluruHour, litShareAt, lookAt, nightnessAt, parseTime, type Look } from './daylight'

// The city's clock (design.md §7.3): Bengaluru's real time, so it's night in the game when it's night
// in the city. "?time=19:30" freezes the clock at that hour (for trying the looks and screenshots).

// The city runs at one hour: 15:30, when the sun has crossed to the inland side and the light
// falls on the promenade flank a player stands beside. A district that followed the real clock
// would put the hero object's dark side toward the player every morning, and a per-district hour
// would make the sun jump when a player crossed a road. "?time=HH:MM" still overrides it.
export const DAY_HOUR = 15.5
export const NIGHT_HOUR = 20.5
// The city opens after dark: that is the look the first frame is judged on. ?look=day gives the old
// daylight back, and ?time=HH:MM still wins over both.
// The look is pinned, not the visitor's clock. A demo has to look good whenever somebody opens it:
// at 21:00 a client saw a dark grey street and called the walkthrough the worst thing we have built,
// and no material work fixes a night frame. 17:00 is the low late-afternoon sun that throws shadows
// with an edge across the promenade and separates sand from water. ?look=night and ?time=HH:MM still
// exist for QA.
// 15:30, not 17:00. At Visakhapatnam in December the sun sets around 17:20, so the 17:00 pin was
// dusk: a client opening the demo at midnight saw a street the colour of the sky at closing time
// and called it the worst thing in the build. 15:30 keeps the sun high enough to read sand
// against water and the shadows long enough that the promenade does not go flat.
export const PINNED_HOUR = 15.5
export const SCENE_LOOK: 'night' | 'day' =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('look') === 'night' ? 'night' : 'day'
export const SCENE_HOUR = SCENE_LOOK === 'day' ? DAY_HOUR : NIGHT_HOUR
// The hour the city is actually in. ?time=HH:MM still freezes it for a screenshot, and ?look=day
// still gives the daylight look back, but with neither of those the street follows the real clock in
// India: at half past midnight it is midnight on the promenade, not half past three in the afternoon.
const fixed = parseTime(typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('time'))

const hourNow = () => fixed ?? (SCENE_LOOK === 'day' ? PINNED_HOUR : NIGHT_HOUR)

/**
 * The current look, read every frame by the lights, sky, fog and the night lights. Recomputed at most
 * once a second (the light moves with the hour; nothing needs it faster). `v` bumps when it changes,
 * so readers only touch their materials then.
 */
// the hour keys give the colours; the sun's own elevation gives how dark it is, so the lamps and
// the lit windows switch on at the real dusk and not at a clock time that was picked in December
const lookNow = (h: number): Look => ({ ...lookAt(h), night: nightnessAt(h) })
export const daylight: { hour: number; look: Look; litShare: number; v: number } = {
  hour: hourNow(),
  look: lookNow(hourNow()),
  litShare: litShareAt(hourNow()),
  v: 0,
}
let last = 0

export function tickDaylight(now = performance.now()) {
  if (now - last < 1000) return daylight
  last = now
  const hour = hourNow()
  if (Math.abs(hour - daylight.hour) > 1e-4 || daylight.v === 0) {
    daylight.hour = hour
    daylight.look = lookNow(hour)
    daylight.litShare = litShareAt(hour)
    daylight.v++
  }
  return daylight
}

/** The clock for the HUD, to the minute. */
export const useClock = create<{ hour: number }>(() => ({ hour: hourNow() }))

if (typeof window !== 'undefined') {
  setInterval(() => {
    const hour = hourNow()
    if (Math.floor(hour * 60) !== Math.floor(useClock.getState().hour * 60)) useClock.setState({ hour })
  }, 5000)
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __daylight?: typeof daylight }).__daylight = daylight
}
