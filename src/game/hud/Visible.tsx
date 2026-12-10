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
  if (me) return null
  const click = () => {
    if (supabase) {
      useAccess.setState({ signinNext: true })
      useGame.getState().startCreate()
    } else setOpen(true)
  }
  return (
    <>
      <div className="vz-bar"><button className="vz-pill" onClick={click}>{supabase ? 'SIGN IN' : 'BECOME VISIBLE'}</button></div>
      {open && <div role="dialog" aria-label="Account availability" className="vz-notice">
        <div className="vz-head"><h2>GUEST PREVIEW</h2><button className="vz-x" onClick={() => setOpen(false)} aria-label="Close">×</button></div>
        <div className="vz-scroll"><p>Email sign-in and public profiles are not available in this preview. You can explore the city without an account.</p></div>
      </div>}
    </>
  )
}
