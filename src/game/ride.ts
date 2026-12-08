// Shared rideable-bike state. Player.tsx integrates the arcade physics while
// mounted; CityWorld's RideBike renders the bike and handles F mount/dismount.
export const ride = {
  mounted: false,
  h: 0, // heading (forward = sin h, cos h)
  v: 0, // signed speed m/s
  // parked spot (set by RideBike when it places the bike)
  px: 0,
  pz: 0,
  placed: false,
}
