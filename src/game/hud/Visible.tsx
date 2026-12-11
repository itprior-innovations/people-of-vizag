'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useDirectory } from '../people/directory'
import { useGame } from '../store'
import { useAccess } from '../access'

/** One visible entry to the real account flow, or an honest guest preview notice. */
export function Visible() {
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
      <div className="ghost-marker" aria-hidden="true"><span className="ghost-marker-ring" /></div>
      <div className="vz-bar"><button className="vz-pill" onClick={click}><span className="keycap">V</span> {supabase ? 'SIGN IN' : 'BECOME VISIBLE'}</button></div>
      {open && <div role="dialog" aria-label="Account availability" className="vz-notice">
        <div className="vz-head"><h2>GUEST PREVIEW</h2><button className="vz-x" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
        <div className="vz-scroll"><p>Email sign-in and public profiles are not available in this preview. You can explore the city without an account.</p></div>
      </div>}
    </>
  )
}
