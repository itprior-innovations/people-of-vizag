'use client'

// Where the player actually is.
//
// On open the game asks the browser for a location fix, once, through the real permission prompt.
// A fix inside the RK Beach map stands the player on the nearest walkable point to where they are
// standing, which is the whole point: the street should start outside the door they opened the app
// in. Everything else is a normal path, not an error: refused, timed out, outside the city, or a fix
// with no walkable ground within 45 m all leave the player at the district's own spawn and say
// nothing further.

/** RK Beach origin in the district's own metres: +X east, +Z south. */
const ORIGIN = { lat: 17.7135, lon: 83.3235 }
const M_PER_DEG_LAT = 111320
const M_PER_DEG_LON = 106000

/** The district's drawn ground. Beyond this there is a street name but no geometry under it. */
const MAP = { x: 600, z: 430 }

export function fixToWorld(lat: number, lon: number) {
  return { x: (lon - ORIGIN.lon) * M_PER_DEG_LON, z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT }
}

/** Inside Visakhapatnam at all. */
export function inVizag(lat: number, lon: number) {
  return lat > 17.45 && lat < 17.95 && lon > 82.95 && lon < 83.55
}

/** Inside the part of the city this build has ground for. */
export function onMap(lat: number, lon: number) {
  const p = fixToWorld(lat, lon)
  return Math.abs(p.x) < MAP.x && Math.abs(p.z) < MAP.z
}

/**
 * Ask once. The callback only runs for a fix worth moving to; a refusal, a timeout or an
 * unsupported browser simply never calls it, and the player stays where the district put them.
 */
export function requestFix(then: (lat: number, lon: number) => void) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return
  navigator.geolocation.getCurrentPosition(
    (p) => then(p.coords.latitude, p.coords.longitude),
    () => {},
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
  )
}
