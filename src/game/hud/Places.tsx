'use client'

import { useEffect, useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'

/** Names of places that research CONFIRMED for this area. Names only: no pins, because the research has no coordinates. */
export function Places() {
  const district = useGame((s) => s.district)
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('places') === 'open')
  const list = (places as Record<string, { n: string; w: boolean; c?: string }[]>)[district]
  const lm = (landmarks as Record<string, string[]>)[district] ?? []
  // Under pointer lock a click never reaches the HUD, so the panel needs a key of its own.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyP' || e.repeat) return
      const g = useGame.getState()
      if (g.paused || g.searchOpen || g.openId || g.profileOpen) return
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  if (!list?.length) return null
  return (
    <div style={{ position: 'absolute', left: 16, bottom: 96, pointerEvents: 'auto', maxWidth: 300, display: 'flex', flexDirection: 'column-reverse', alignItems: 'flex-start' }}>
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        <span className="unslant"><span className="keycap">P</span> PLACES HERE ({list.length})</span>
      </button>
      {open && (
        <div className="panel" style={{ marginBottom: 6, maxHeight: 260, overflowY: 'auto' }}>
          <div style={{ padding: 10, fontSize: 12, lineHeight: 1.5 }}>
            <div style={{ opacity: 0.7, marginBottom: 6 }}>Named in verified research for this area. Not placed on the map.</div>
            {list.map((p) => (
              <div key={p.n} style={p.w ? { opacity: 0.65 } : undefined}>
                {p.n}
                {p.c ? ` (${p.c})` : ''}
                {p.w ? ' (weaker source)' : ''}
              </div>
            ))}
            {lm.length > 0 && (
              <>
                <div style={{ opacity: 0.7, margin: '10px 0 6px' }}>Named on OpenStreetMap in this area. These are on the ground in the world.</div>
                {lm.map((n) => (
                  <div key={n} style={{ opacity: 0.9 }}>{n}</div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
