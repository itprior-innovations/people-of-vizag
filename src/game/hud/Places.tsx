'use client'

import { useEffect, useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'
import { businesses } from '../businesses'
import { look } from '../player/input'
import { player } from '../people/bodies'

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
    <div className="places-dock">
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        <span className="unslant"><span className="keycap">P</span> PLACES HERE ({list.length + lm.length})</span>
      </button>
      {open && (
        <div className="panel" style={{ marginBottom: 6, maxHeight: 'min(260px, calc(100vh - 300px))', overflowY: 'auto' }}>
          <div style={{ padding: 10, fontSize: 12, lineHeight: 1.5 }}>

            {list.map((p) => {
              // A row is only a button when it can actually take you somewhere. The researched
              // names have no coordinates, so most of them cannot: a list that looks selectable
              // and does nothing is worse than a list that says which rows are places you can
              // walk to.
              const row = businesses().find((b) => b.name.trim().toLowerCase() === p.n.trim().toLowerCase())
              if (!row) {
                // Every row answers. A researched name with no coordinates opens its own card, which
                // says it is not on the map yet and offers no walk. The list carries a quiet marker
                // so nobody expects to walk to one of these before they tap it.
                return (
                  <button
                    key={p.n}
                    className="places-row places-row--unplaced"
                    onClick={() => {
                      useGame.getState().openBusiness({ sign: p.n, category: p.c ?? 'Place', unplaced: true })
                      setOpen(false)
                    }}
                  >
                    {p.n}
                    <span className="places-tag">not on the map</span>
                  </button>
                )
              }
              return (
                <button
                  key={p.n}
                  className="places-row"
                  onClick={() => {
                    // Stand eight metres off the shop facing it, the same stand-off the QA goto uses,
                    // then open the card the prompt would open. The camera follows the body, so the
                    // player arrives looking at the shop rather than at wherever they were.
                    if (player.pos) {
                      const px = row.x + 8
                      const pz = row.z
                      player.pos.set(px, 0, pz)
                      look.yaw = Math.atan2(-(row.x - px), -(row.z - pz))
                      look.pitch = 0.04
                    }
                    useGame.getState().openBusiness({ id: row.id })
                    setOpen(false)
                  }}
                >
                  {p.n}
                </button>
              )
            })}
            {lm.length > 0 && (
              <>
                <div style={{ opacity: 0.7, margin: '10px 0 6px' }}>On the ground here</div>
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
