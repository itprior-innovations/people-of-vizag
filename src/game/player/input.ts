import { useGame } from '../store'
import { isTouch } from '../device'

// Keyboard + mouse-look state, read every frame by the player controller.

export const keys: Record<string, boolean> = {}

/** True when a key event belongs to a text field, so game keys must ignore it. */
export const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}
export const look = { yaw: 0, pitch: 0.22, dragging: false }

/**
 * A move asked for by the HUD, applied by the frame loop that owns the body.
 *
 * Places rows and cards used to write `player.pos` directly. That vector is the body's, but the
 * frame that follows still runs the collision, water and bbox stages against it, so a jump to a
 * point the physics dislikes is undone in the same frame and the player never moves: a places row
 * for the Kali Temple left the player exactly where he was, 54 m from the place its card named.
 * The loop consumes this at the top of a frame and skips that frame's physics instead.
 */
export const pendingMove = { on: false, x: 0, z: 0, yaw: null as number | null, pitch: null as number | null }

/**
 * How far the camera may tilt, shared by the mouse and the touch thumb.
 *
 * Pitch is the camera's elevation above the player's head, so a large positive pitch looks down at
 * the ground and a negative one looks up. The old range was -0.2 to 0.8, which is 12 degrees of
 * sky above and 33 degrees of pavement below: a short drag on a phone used most of the downward
 * range in one swipe, and getting a tall landmark back in frame meant dragging the other way past
 * almost nothing. The window is now 15 degrees up and 24 degrees down, which holds the skyline in
 * frame at the far end and leaves room to look up at a fascia at the near end.
 */
export const PITCH_MIN = -0.26
export const PITCH_MAX = 0.42

// QA: ?zonedebug exposes the look state, so a screenshot pass can aim the camera at a block.
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('zonedebug')) {
  ;(window as unknown as { __look?: typeof look }).__look = look
}

/** Virtual joystick (touch): x = strafe, y = forward, both -1..1; run when pushed far. */
export const stick = { x: 0, y: 0, run: false }

/** The game camera (for touch hit-tests from the DOM layer). */
export const camRef = { current: null as import('three').Camera | null }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

let installed = false

export function installInput() {
  if (installed) return () => {}
  installed = true

  const down = (e: KeyboardEvent) => {
    if (isTyping(e) || useGame.getState().paused) return
    keys[e.code] = true
  }
  const up = (e: KeyboardEvent) => {
    keys[e.code] = false
  }
  const blur = () => {
    for (const k in keys) keys[k] = false
    look.dragging = false
  }
  const move = (e: MouseEvent) => {
    const g = useGame.getState()
    if (g.phase !== 'play' || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.openId || g.paused) return
    if (!document.pointerLockElement && !look.dragging) return
    look.yaw -= e.movementX * 0.0024
    look.pitch = clamp(look.pitch + e.movementY * 0.0016, PITCH_MIN, PITCH_MAX)
  }
  const release = () => {
    look.dragging = false
  }
  const lockChange = () => useGame.getState().setPointerLocked(!!document.pointerLockElement)

  window.addEventListener('keydown', down)
  window.addEventListener('keyup', up)
  window.addEventListener('blur', blur)
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', release)
  document.addEventListener('pointerlockchange', lockChange)
  return () => {
    installed = false
    window.removeEventListener('keydown', down)
    window.removeEventListener('keyup', up)
    window.removeEventListener('blur', blur)
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', release)
    document.removeEventListener('pointerlockchange', lockChange)
  }
}

/** Start (or stop) drag-to-look. `drag` = this came from pressing on the world. No pointer lock: see below. */
export function requestLook(drag = false) {
  // No pointer lock on desktop any more.
  //
  // With the pointer locked, every mouse event goes to the locked element, which is the canvas: a
  // click on a HUD button never reaches the button. Measured on a real desktop at 1440x900, pressing
  // FIND SOMEONE produced pointerdown, mousedown and click all on the canvas and no panel, while the
  // F key opened the same panel fine. Locking again on every canvas mousedown also meant that
  // unlocking did not help: the next click anywhere in the world took the pointer back.
  //
  // Looking around is a drag on the world (`look.dragging`), which needs no lock, and the HUD stays
  // live. The cost is the infinite mouse look of a locked pointer, which is the right trade for a map
  // where every panel is a button.
  if (isTouch) return
  if (drag) look.dragging = true
}
