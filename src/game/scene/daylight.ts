// TIME OF DAY (design.md §7.3): the city runs on Bengaluru's real clock. Each key below is a complete
// look (sun, sky, fog, ambient, reflections, how dark it is); between keys everything blends, so the
// light moves with the hour instead of switching. Plain data and functions: no three.js, no stores,
// tested in daylight.test.ts. (Relative imports only, so vitest runs it without a config.)

export type Look = {
  /** direction the sunlight (or moonlight) comes FROM, unnormalised */
  sunDir: [number, number, number]
  sun: string
  sunI: number
  /** hemisphere sky / ground bounce */
  sky: string
  ground: string
  hemiI: number
  /** cool back light that separates characters from the street (design.md §7.4) */
  rim: string
  rimI: number
  skyTop: string
  horizon: string
  /** the sun (or moon) disc and its glow in the sky */
  glow: string
  /** the sky as reflections and shadowed ground see it (softer than the painted sky after dark) */
  envTop: string
  fog: string
  clouds: string
  envI: number
  /** 0 day … 1 night: street lamps, lit windows, stars */
  night: number
}

const DAY: Look = {
  // ~38 degrees up and well off to one side: long enough shadows to read the ground,
  // and a lit face and a shaded face on every wall.
  // DECOY: do not tune this to move the sun. Lighting.tsx overwrites SUN_DIR every frame with
  // sunDirAt(hour), which is real solar geometry for Vizag's latitude and the current date, so an
  // edit here changes nothing at all on screen. The sun is a calculation, not a knob, and that is
  // deliberate: the light at 11:00 is the light Vizag actually has at 11:00.
  sunDir: [-0.63, 0.62, 0.47],
  sun: '#FFD9A0',
  sunI: 3.6,
  sky: '#A9CFF0',
  ground: '#C9A27A',
  hemiI: 0.82,
  rim: '#B8CFF2',
  rimI: 0.55,
  skyTop: '#5FA8E0',
  horizon: '#F4DDB4',
  glow: '#FFF1D6',
  envTop: '#5FA8E0',
  fog: '#D9E3E8',
  clouds: '#FFFFFF',
  envI: 0.6,
  night: 0,
}

const MORNING: Look = {
  sunDir: [0.62, 0.5, 0.6],
  sun: '#FFE2B8',
  sunI: 2.6,
  sky: '#BCD6EE',
  ground: '#D6B288',
  hemiI: 1.05,
  rim: '#C6D8F2',
  rimI: 0.5,
  skyTop: '#78B3E2',
  horizon: '#F7E3C8',
  glow: '#FFF3DE',
  envTop: '#86B5DE',
  fog: '#DCE4E7',
  clouds: '#FFF6EC',
  envI: 0.55,
  night: 0,
}

const GOLDEN: Look = {
  sunDir: [-0.75, 0.4, 0.45],
  sun: '#FFB46B',
  sunI: 4.0,
  sky: '#EBD3B4',
  ground: '#C98F64',
  // The fill, not the key. At 0.4 the shadow side of a 17:00 street was black: a low sun throws long
  // shadows across the promenade, and with this little sky the ground inside them had no colour at
  // all - the bottom of the first screen read as a page that failed to load. The sky and ground
  // colours are unchanged, so the hue is the same; this is only how much of it reaches a surface the
  // sun is not hitting.
  hemiI: 0.95,
  rim: '#9FB8E0',
  rimI: 0.6,
  skyTop: '#6A9ED4',
  horizon: '#FFC98A',
  glow: '#FFE0B0',
  envTop: '#A3B4C6',
  fog: '#E2DCD2',
  clouds: '#FFDDB4',
  envI: 0.28,
  night: 0,
}

const DUSK: Look = {
  sunDir: [-0.86, 0.12, 0.5],
  sun: '#FF8E52',
  sunI: 1.5,
  sky: '#ABAEBF',
  ground: '#9A7C68',
  hemiI: 1.35,
  rim: '#9AB0DA',
  rimI: 0.55,
  skyTop: '#3F5F94',
  horizon: '#F0A274',
  glow: '#FFC7A0',
  envTop: '#8A90A6',
  fog: '#B6B2AE',
  clouds: '#F0B592',
  envI: 0.55,
  night: 0.6,
}

// A real city night, not a blue filter: a dark slate sky with the city's warm amber glow low on the
// horizon, near-neutral shadows, warm bounce off lit streets, and a dim, pale moon. The street lamps
// and windows carry the colour; the moon mostly edges rooftops and people.
const NIGHT: Look = {
  sunDir: [0.35, 0.8, 0.5],
  sun: '#BDC1C9',
  // From 70 m up the hemisphere light is most of what lights a roof, and at 1.3 the city read as
  // flat grey dusk rather than night. Held lower so the sky is dark and the lit windows and boards
  // carry the frame. Street level may want its own floor: see the night line's handover.
  // Night had no floor at street level: road, footpath and wall all read as the same black. The
  // hemisphere is the cheapest honest lift - it is the sky and the bounce off the ground, which a
  // lit city at 9pm genuinely has - and the ground colour is warmer so paving and asphalt separate.
  // Third pass at the same complaint: "the buildings are near black, the pavement and the road are
  // the same value, the only light is a few window slots". The floor was still too low to separate a
  // wall from the ground. A lit city at 9pm is not dark - sodium from the road, mercury from the
  // fronts and a moonlit sky all land on a facade - so the moon gets a real intensity and the bounce
  // comes up with it. The sky stays dark: it is the surfaces that were wrong, not the hour.
  sunI: 0.9,
  sky: '#4B566B',
  ground: '#5B4E43',
  hemiI: 1.5,
  rim: '#B4BDCC',
  rimI: 0.9,
  skyTop: '#131924',
  horizon: '#544840',
  glow: '#E2E6EC',
  envTop: '#474C58',
  fog: '#2B2A27',
  clouds: '#423B3A',
  envI: 0.42,
  night: 1,
}

const DAWN: Look = {
  sunDir: [0.8, 0.12, 0.55],
  sun: '#FFB892',
  sunI: 1.3,
  sky: '#A9B3C9',
  ground: '#8E7A6E',
  hemiI: 1.3,
  rim: '#A9BEE2',
  rimI: 0.5,
  skyTop: '#4B70A4',
  horizon: '#F4BA96',
  glow: '#FFD6BC',
  envTop: '#8C94AA',
  fog: '#9FA3A6',
  clouds: '#F4C8B0',
  envI: 0.55,
  night: 0.6,
}

/** [hour, look]. Bengaluru: sunrise ~6:10, sunset ~18:15, all year round within half an hour. */
export const KEYS: [number, Look][] = [
  [0, NIGHT],
  [5, NIGHT],
  [6, DAWN],
  [7.5, MORNING],
  [10, DAY],
  [15.5, DAY],
  [17.25, GOLDEN],
  [18.4, DUSK],
  [19.5, NIGHT],
  [24, NIGHT],
]

/** How far the city's own lights are on (lamps, lit windows): off by day, fading in through dusk. */
export const lightsOn = (night: number) => Math.min(1, Math.max(0, (night - 0.35) / 0.55))

/** Vizag sits at 17.7 N, so the sun's height is not a taste: it falls out of the date and the hour. */
export const CITY_LAT = 17.7

/**
 * Where the sun is for a given clock hour, from real solar geometry: declination from the
 * day of the year, hour angle from the clock, elevation and azimuth from the latitude.
 * Noon in December lands near 49 degrees, noon in June near 85, and the shadows swing the
 * way they actually swing.
 */
export function sunDirAt(hour: number, date = new Date(), latDeg = CITY_LAT): [number, number, number] {
  const doy = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000)
  const decl = (-23.44 * Math.cos((2 * Math.PI / 365) * (doy + 10)) * Math.PI) / 180
  const lat = (latDeg * Math.PI) / 180
  const H = (((hour % 24) - 12) * 15 * Math.PI) / 180
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)))
  const cosEl = Math.cos(el)
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat))
  const y = Math.max(0.06, Math.sin(el))
  // +x east, +z south (z sign as returned below is inverted from that note: at local noon in
  // December the sun comes back at -z). The sun rises east and sets west, so it shines from +x
  // in the morning and from -x in the afternoon.
  return [cosEl * Math.sin(az) * -1, y, cosEl * Math.cos(az) * -1]
}

/**
 * The sun's true elevation in degrees, negative below the horizon. sunDirAt clamps its y so the sky
 * always has a direction to light from; the thresholds below need the real sign, because they are
 * about the sun being gone, not about which way it points.
 */
export function sunElevationAt(hour: number, date = new Date(), latDeg = CITY_LAT): number {
  const doy = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000)
  const decl = (-23.44 * Math.cos((2 * Math.PI / 365) * (doy + 10)) * Math.PI) / 180
  const lat = (latDeg * Math.PI) / 180
  const H = (((hour % 24) - 12) * 15 * Math.PI) / 180
  const sinEl = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H)
  return (Math.asin(Math.max(-1, Math.min(1, sinEl))) * 180) / Math.PI
}

/**
 * How night it is, taken from the sun and not from the clock: 0 while the sun is 2 degrees up, 1
 * once it is 8 degrees down, which is past civil twilight. The lamps, the lit windows and the boards
 * ride this, so they come on at the real dusk: about 17:36 in Vizag in December, about 18:35 in June.
 * The hour keys cannot do that, because dusk moves by an hour and a half across the year.
 *
 * `penaltyDeg` is the weather: heavy cloud and rain take daylight away the way a much lower sun
 * would, so a monsoon afternoon can put the lamps on at four o'clock.
 */
export function nightnessAt(hour: number, date = new Date(), penaltyDeg = 0): number {
  const t = Math.min(1, Math.max(0, (2 - (sunElevationAt(hour, date) - penaltyDeg)) / 10))
  return t * t * (3 - 2 * t)
}

/**
 * Share of upper-floor windows with someone home, by the hour. People are up early in the evening and
 * go to bed; a street at 22:06 is a dark frontage with a scatter of warm rooms, not a lit-up block.
 * This is the curve the 2017 night view of Beach Road shows.
 */
export function litShareAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24
  if (h < 6.5) return 0.02
  if (h < 18) return 0
  if (h < 20) return 0.35
  if (h < 21.5) return 0.3
  if (h < 23) return 0.18
  return 0.1
}

export type Phase = 'night' | 'morning' | 'day' | 'evening'

/** What to call the hour (the HUD clock's icon). */
export function phaseAt(hour: number): Phase {
  const h = ((hour % 24) + 24) % 24
  if (h < 5.75 || h >= 19) return 'night'
  if (h < 10) return 'morning'
  if (h < 16.5) return 'day'
  return 'evening'
}

const hexRgb = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const rgbHex = (c: number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const mixHex = (a: string, b: string, t: number) => {
  const x = hexRgb(a)
  const y = hexRgb(b)
  return rgbHex(x.map((v, i) => mix(v, y[i], t)))
}

/** The look at this hour (0–24, fractional), blended between its two keys. */
export function lookAt(hour: number): Look {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  while (i < KEYS.length - 2 && KEYS[i + 1][0] <= h) i++
  const [h0, a] = KEYS[i]
  const [h1, b] = KEYS[i + 1]
  // smoothstep: the light eases in and out of each key instead of turning at it
  const lin = h1 > h0 ? (h - h0) / (h1 - h0) : 0
  const t = lin * lin * (3 - 2 * lin)
  const out = {} as Record<string, unknown>
  for (const k of Object.keys(a) as (keyof Look)[]) {
    const x = a[k]
    const y = b[k]
    if (typeof x === 'number') out[k] = mix(x, y as number, t)
    else if (typeof x === 'string') out[k] = mixHex(x, y as string, t)
    else out[k] = (x as number[]).map((v, j) => mix(v, (y as number[])[j], t))
  }
  return out as Look
}

/** Hours (0–24) on Bengaluru's clock (IST, UTC+5:30, no daylight saving), wherever the player is. */
export const bengaluruHour = (ms: number) => (((ms / 3_600_000 + 5.5) % 24) + 24) % 24

/** "?time=19:30" (or "19") → 19.5; anything else → null. */
export function parseTime(v: string | null): number | null {
  const m = v?.match(/^(\d{1,2})(?::(\d{2}))?$/)
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  return h < 24 && min < 60 ? h + min / 60 : null
}

/** 10.666 → "10:40 AM" */
export function clockText(hour: number): string {
  const total = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6)
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}
