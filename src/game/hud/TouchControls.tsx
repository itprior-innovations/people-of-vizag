'use client'

/** Stored once the stick has been dragged: the drag hint is a first-time hint, not a permanent label. */
const STICK_USED_KEY = 'vizagStickUsed'

import * as THREE from 'three'
import { useEffect, useRef, useState } from 'react'
import { isTouch } from '../device'
import { PITCH_MAX, PITCH_MIN, camRef, look, stick } from '../player/input'
import { bodies } from '../people/bodies'
import { useGame } from '../store'

const R = 56 // joystick radius (px)
const LOOK_X = 0.0065
// Vertical drag is damped against the horizontal one: on a phone the thumb travels further
// vertically than it means to, and at the old 0.0045 a 60 px swipe tipped the camera from level to
// looking at the pavement. 0.0022 puts the whole downward range at about 90 px of travel.
const LOOK_Y = 0.0022

/**
 * Touch controls (CLAUDE.md Phase 6B):
 *  · left side: a joystick appears under your thumb (push to the rim = run)
 *  · right side: drag to look around, tap a person to talk to them
 *  · a pause button (there's no Esc on a phone)
 */
export function TouchControls() {
  // "DRAG TO WALK" is a first-time hint: it goes the moment the stick is first dragged and it does
  // not come back on reload. Before this it faded on a timer and returned on every visit, which made
  // the one control a new phone user has to find the one thing they had to re-learn each time.
  const [stickUsed, setStickUsed] = useState(() => {
    try {
      return localStorage.getItem(STICK_USED_KEY) === '1'
    } catch {
      return false
    }
  })
  const phase = useGame((s) => s.phase)
  const blocked = useGame((s) => !!s.openId || s.searchOpen || s.statusOpen || s.connectOpen || s.invitesOpen || s.profileOpen || s.paused || s.portalOpen || !!s.travel)
  const [joy, setJoy] = useState<{ x: number; y: number; kx: number; ky: number; run: boolean } | null>(null)
  const joyId = useRef<number | null>(null)
  const plateHit = useRef<{ id: string; x: number; y: number } | null>(null)
  const lookTouch = useRef<{ id: number; x: number; y: number; sx: number; sy: number; t: number } | null>(null)
  const layer = useRef<HTMLDivElement>(null)

  const active = isTouch && phase === 'play' && !blocked
  const [portrait, setPortrait] = useState(false)
  const firstPlay = useRef(0)
  if (phase === 'play' && !firstPlay.current) firstPlay.current = performance.now()
  // eslint-disable-next-line react-hooks/purity
  const showTips = firstPlay.current > 0 && performance.now() - firstPlay.current < 7000
  useEffect(() => {
    const check = () => setPortrait(window.innerHeight > window.innerWidth)
    check()
    window.addEventListener('resize', check)
    return () => window.removeEventListener('resize', check)
  }, [])

  // release everything when a menu opens
  useEffect(() => {
    if (active) return
    stick.x = stick.y = 0
    stick.run = false
    joyId.current = null
    lookTouch.current = null
    setJoy(null)
  }, [active])

  // QA: &hidestick=1 removes the joystick layer alone, to prove what draws at the bottom left.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('hidestick')) return null
  if (!isTouch || phase !== 'play') return null

  const tapPerson = (cx: number, cy: number) => {
    const cam = camRef.current
    if (!cam) return
    const v = new THREE.Vector3()
    let best: string | null = null
    let bestD = 80
    for (const [id, b] of bodies) {
      if (id === 'portal') continue
      if (cam.position.distanceTo(b) > 26) continue
      v.set(b.x, b.y + 1.2, b.z).project(cam)
      if (v.z > 1) continue
      const sx = ((v.x + 1) / 2) * window.innerWidth
      const sy = ((1 - v.y) / 2) * window.innerHeight
      const d = Math.hypot(sx - cx, sy - cy)
      if (d < bestD) {
        bestD = d
        best = id
      }
    }
    if (best) useGame.getState().openProfile(best)
  }

  const down = (e: React.PointerEvent) => {
    if (!active) return
    // A press on a nameplate is a press on that person, whichever half of the screen it is on. Without
    // this, a label on the left 45 per cent started the joystick and the tap never resolved, which is
    // why a label opened at one spot and not another.
    const plate = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((el) => (el instanceof Element ? el.closest('.np') : null))
      .find((el): el is HTMLElement => !!el)
    if (plate?.dataset.id) {
      plateHit.current = { id: plate.dataset.id, x: e.clientX, y: e.clientY }
      return
    }
    const left = e.clientX < window.innerWidth * 0.45
    if (left && joyId.current === null) {
      joyId.current = e.pointerId
      setJoy({ x: e.clientX, y: e.clientY, kx: 0, ky: 0, run: false })
    } else if (!left && !lookTouch.current) {
      lookTouch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() }
    }
    layer.current?.setPointerCapture(e.pointerId)
  }

  const move = (e: React.PointerEvent) => {
    if (!active) return
    if (e.pointerId === joyId.current && joy) {
      const dx = e.clientX - joy.x
      const dy = e.clientY - joy.y
      const d = Math.hypot(dx, dy)
      const k = Math.min(1, d / R)
      const kx = d > 0 ? (dx / d) * k : 0
      const ky = d > 0 ? (dy / d) * k : 0
      stick.x = kx
      stick.y = -ky
      stick.run = d > R * 1.15
      if (!stickUsed) {
        setStickUsed(true)
        try {
          localStorage.setItem(STICK_USED_KEY, '1')
        } catch {}
      }
      setJoy({ ...joy, kx, ky, run: stick.run })
    } else if (lookTouch.current && e.pointerId === lookTouch.current.id) {
      const lt = lookTouch.current
      look.yaw -= (e.clientX - lt.x) * LOOK_X
      look.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, look.pitch + (e.clientY - lt.y) * LOOK_Y))
      lt.x = e.clientX
      lt.y = e.clientY
    }
  }

  const up = (e: React.PointerEvent) => {
    // Nameplates now render above this surface (zIndexRange 28-26 against this layer's 25), so a tap
    // on one lands on the plate itself and its own click handler opens the card. This branch stays as
    // a fallback for a plate that is under something else at the press point: elementsFromPoint sees
    // through this surface, so a press that resolves to a plate still opens that person.
    if (plateHit.current) {
      const hit = plateHit.current
      plateHit.current = null
      if (Math.hypot(e.clientX - hit.x, e.clientY - hit.y) < 12) useGame.getState().openProfile(hit.id)
      return
    }
    if (e.pointerId === joyId.current) {
      joyId.current = null
      stick.x = stick.y = 0
      stick.run = false
      setJoy(null)
    } else if (lookTouch.current && e.pointerId === lookTouch.current.id) {
      const lt = lookTouch.current
      // a quick tap (not a drag) on someone = talk to them
      if (Math.hypot(e.clientX - lt.sx, e.clientY - lt.sy) < 12 && performance.now() - lt.t < 300) tapPerson(e.clientX, e.clientY)
      lookTouch.current = null
    }
  }

  return (
    <>
      <div ref={layer} className="touch-layer" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {!joy && active && (
        // The resting stick sits clear of the bottom band, not on top of it: the places label owns
        // the bottom strip at both widths, and a thumb at the bottom of the stick used to open the
        // list instead of walking. 252px off the bottom puts the base's lower edge above the label
        // at 390 (measured from the frame: base 588-700, label top 672).
        <div className="joy joy--idle" style={{ left: 96, top: 'calc(100% - var(--joy-center-bottom))' }}>
          <div className="joy-knob" />
          {!stickUsed && <span className="joy-hint">DRAG TO WALK</span>}
        </div>
      )}
      {joy && (
        <div className={`joy${joy.run ? ' joy--run' : ''}`} style={{ left: joy.x, top: joy.y }}>
          <div className="joy-knob" style={{ transform: `translate(${joy.kx * R}px, ${joy.ky * R}px)` }} />
          {joy.run && <span className="joy-run">RUN</span>}
        </div>
      )}
      {/* The hints retire the moment the visitor has walked once: "drag to look around" has done its
          job by then, and the slot under a person's name is worth more to them as the prompt that says
          they can talk to that person. */}
      {!blocked && showTips && !stickUsed && (
        <>
          {/* first-time hints; they fade on their own */}
          <span className="touch-tip touch-tip--l">LEFT THUMB · MOVE</span>
          <span className="touch-tip touch-tip--r">
            RIGHT THUMB · LOOK
            <br />
            TAP SOMEONE · TALK
          </span>
          {/* The rotate hint is gone until landscape is actually designed. Measured at 844x390 in
              play: the resting stick sits up over the district plate and the BEACH ROAD pill, the
              mission card collides with DRAG TO WALK and with the FIRST PERSON pill, and ARJUN's
              nameplate sits on the card. Sending a portrait visitor into that layout is worse than
              saying nothing. */}
          {false && portrait && <span className="rotate-hint">↻ TURN SIDEWAYS FOR THE BEST VIEW</span>}
        </>
      )}
      {!blocked && (
        <button className="touch-pause slant" onClick={() => useGame.getState().setPaused(true)} aria-label="Pause">
          <span className="unslant touch-pause-bars" />
        </button>
      )}
    </>
  )
}
