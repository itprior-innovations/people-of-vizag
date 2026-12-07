'use client'

import { useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'

/** Names of places that research CONFIRMED for this area. Names only: no pins, because the research has no coordinates. */
export function Places() {
  const district = useGame((s) => s.district)
  const [open, setOpen] = useState(false)
  const list = (places as Record<string, { n: string; w: boolean }[]>)[district]
  if (!list?.length) return null
  return (
    <div style={{ position: 'absolute', left: 16, bottom: 96, pointerEvents: 'auto', maxWidth: 300 }}>
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        <span className="unslant">PLACES HERE ({list.length})</span>
      </button>
      {open && (
        <div className="slant panel" style={{ marginTop: 6, maxHeight: 260, overflowY: 'auto' }}>
          <div className="unslant" style={{ padding: 10, fontSize: 12, lineHeight: 1.5 }}>
            <div style={{ opacity: 0.7, marginBottom: 6 }}>Named in verified research for this area. Not placed on the map.</div>
            {list.map((p) => (
              <div key={p.n} style={p.w ? { opacity: 0.65 } : undefined}>
                {p.n}
                {p.w ? ' (weaker source)' : ''}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
