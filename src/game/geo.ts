/**
 * The district's projection: a published lat/lon becomes the scene's metres.
 *
 * Every coordinate in this build went through this transform - the buildings, the business rows, the
 * venue records - so it lives in one place with a test rather than being copied into each reader. The
 * numbers are the district's own: origin 17.7135 N, 83.3235 E, +x east, +z south.
 */
export const ORIGIN = { lat: 17.7135, lon: 83.3235 }
export const M_PER_DEG_LON = 106100
export const M_PER_DEG_LAT = 111320

export const projectLatLon = (lat: number, lon: number): { x: number; z: number } => ({
  x: (lon - ORIGIN.lon) * M_PER_DEG_LON,
  z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT,
})
