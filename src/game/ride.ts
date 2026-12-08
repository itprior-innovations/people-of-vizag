// Shared rideable state. Player.tsx integrates the arcade physics while
// mounted; CityWorld's RideBike/RideCar render the vehicles and handle R mount/dismount.
export const ride = {
  mounted: false,
  kind: 'bike' as 'bike' | 'car',
  h: 0, // heading (forward = sin h, cos h)
  v: 0, // signed speed m/s
  // parked spots (set by CityWorld when it places the vehicles)
  px: 0,
  pz: 0,
  placed: false,
  carPx: 0,
  carPz: 0,
  carH: 0,
  carPlaced: false,
}

/** Which parked rideable (if any) is in mount range of (x, z); nearest wins on ties. */
export function nearestRide(x: number, z: number): 'bike' | 'car' | null {
  const db = ride.placed ? Math.hypot(x - ride.px, z - ride.pz) : 1e9
  const dc = ride.carPlaced ? Math.hypot(x - ride.carPx, z - ride.carPz) : 1e9
  if (db > 3.5 && dc > 3.5) return null
  return db <= dc ? 'bike' : 'car'
}

if (typeof window !== 'undefined') {
  ;(window as unknown as { __ride?: typeof ride }).__ride = ride
}
