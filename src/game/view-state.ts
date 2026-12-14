/**
 * A slot the store can capture and restore the visitor's view through, without importing the input
 * or player modules (which import the store, so importing them back would be a cycle).
 *
 * The store opens a card, so the store is where the capture has to happen: a card mounts a frame or
 * two after the tap, and by then the camera has already begun to turn toward the person. Measured
 * with the capture on the card's mount: 0.13 m of movement and about 2 degrees of tilt left behind.
 *
 * `ViewHold` fills these in while it is mounted; if nothing has filled them in, the store's capture is
 * a no-op rather than a crash.
 */
export type HeldView = {
  yaw: number
  pitch: number
  /** The body's own facing. While a card is open the body turns toward the person, and in third
   *  person the camera orbits the body, so a turning body drags the view with it. */
  facing: number
  at: { x: number; y: number; z: number } | null
  camAt: { x: number; y: number; z: number } | null
}

export const viewState: {
  capture: null | (() => HeldView)
  restore: null | ((v: HeldView) => void)
} = { capture: null, restore: null }
