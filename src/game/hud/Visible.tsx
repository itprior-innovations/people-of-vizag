'use client'

import { useEffect, useRef, useState } from 'react'
import { isTouch } from '../device'
import { supabase } from '@/lib/supabase'
import { useDirectory } from '../people/directory'
import { useGame } from '../store'
import { useAccess } from '../access'

/** One visible entry to the real account flow, or an honest guest preview notice. */
export function Visible() {
  const view = useGame((s) => s.view)
  const me = useDirectory((s) => s.me)
  const [open, setOpen] = useState(false)
  // ESC closes the notice, like every other panel: a dialog with no keyboard exit traps the player
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open])
  // V does the same thing as the button: under pointer lock a click never reaches the HUD.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyV' || e.repeat) return
      const g = useGame.getState()
      if (g.paused || g.searchOpen || g.openId || g.profileOpen) return
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      e.preventDefault()
      if (supabase) {
        useAccess.setState({ signinNext: true })
        useGame.getState().startCreate()
      } else setOpen(true)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  /**
   * The prompts above this pill are placed from the pill's own top edge, measured, not from a
   * number someone guessed: a label that wraps to two lines on a narrow phone is taller than the
   * assumed height, and the regression pass caught the ABOUT prompt touching the pill by 4 px at
   * both widths. One measured clearance is published as --vz-clear and the prompts floor on it.
   */
  const pillRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const root = document.documentElement
    const sync = () => {
      const el = pillRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (!r.height) return
      root.style.setProperty('--vz-clear', `${Math.round(window.innerHeight - r.top + 12)}px`)
    }
    sync()
    const ro = typeof ResizeObserver !== 'undefined' && pillRef.current ? new ResizeObserver(sync) : null
    if (pillRef.current) ro?.observe(pillRef.current)
    window.addEventListener('resize', sync)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [me])
  if (me) return null
  const click = () => {
    if (supabase) {
      useAccess.setState({ signinNext: true })
      useGame.getState().startCreate()
    } else setOpen(true)
  }
  return (
    <>
      {/* An invisible player has no body, and in first person his feet are below the frame, so
          the ground ring the world draws cannot be seen. This is where he is standing, on
          screen, always: the only thing telling a ghost his own position. */}
      {/* The ring is the only thing telling a ghost where he is standing, and on its own it read as a
          stray amber ellipse floating over the pavement with nothing attached. Ring and label are one
          unit: the ring says where, the word says what. */}
      <div className="ghost-marker" aria-hidden="true">
        <span className="ghost-marker-label">YOU</span>
        <span className="ghost-marker-ring" />
      </div>
      <div className="vz-bar">
        {/* The camera lives here because on a phone this corner is the thumb, and the only other way
            to switch it is the T key. First person hides the body, so without this a phone visitor
            has no way to see their own avatar at all. The label says the mode they are in, so it is
            readable at a glance and the press is not a guess. */}
        <button
          className="vz-pill vz-pill--view"
          onClick={() => useGame.getState().toggleView()}
          aria-label={view === 'first' ? 'Switch to third person' : 'Switch to first person'}
        >
          {view === 'first' ? 'FIRST PERSON' : 'THIRD PERSON'}
        </button>
        {/* The keycap stays on this one: the pause menu shows V in a keycap for the same action, so a
            chip without it is the odd one out. The view chip carries no keycap because it is a state,
            not a key. */}
        <button ref={pillRef} className="vz-pill" onClick={click}>{!isTouch && <span className="keycap">V</span>} SIGN IN TO BE SEEN</button>
      </div>
      {open && <div role="dialog" aria-label="Account availability" className="vz-notice">
        <div className="vz-head"><h2>GUEST PREVIEW</h2><button className="vz-x" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
        <div className="vz-scroll">
          {/* What the button does, in the words that were approved: the people, what they get, and
              what stays private. "Visible" on a public map means nothing until it names who. */}
          <p>Other people using this map will see your name over your head, can find you in FIND SOMEONE, and can walk up and talk to you. Your card shows only what you put on it.</p>
          <p>Email sign-in and public profiles are not available in this preview. You can explore the city without an account.</p>
        </div>
      </div>}
    </>
  )
}
