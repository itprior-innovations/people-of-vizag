'use client'

import { useEffect, useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'
import { businesses } from '../businesses'
import { look } from '../player/input'
import { player } from '../people/bodies'
import { getDistrict } from '../districts/active'
import { pendingMove } from '../player/input'
import { loadPlots, plotFacingFrom } from '../businesses'

/** Names of places that research CONFIRMED for this area. Names only: no pins, because the research has no coordinates. */
export function Places() {
  const district = useGame((s) => s.district)
  const [open, setOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('places') === 'open')
  const list = (places as Record<string, { n: string; w: boolean; c?: string }[]>)[district]
  const lm = (landmarks as Record<string, string[]>)[district] ?? []
  // Under pointer lock a click never reaches the HUD, so the panel needs a key of its own.
  useEffect(() => {
    loadPlots()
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
  // One list, resolvable rows first. The dock's count is this list's length, so the number on the
  // button and the number of rows can never disagree.
  const marks = getDistrict(district).landmarks
  // The registry labels are OSM names upper-cased with the tail trimmed, so an exact comparison
  // misses almost every row: 49 of 50 came back "not on the map" while the landmark was standing
  // right there. Compare on letters and digits only, and accept a row whose name starts with the
  // label or the label with the row, which covers "Kali Temple" against "KALI TEMPLE" and
  // "More Supermarket - Beach Road" against "MORE SUPERMARKET".
  const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const findMark = (n: string) => {
    const k = key(n)
    if (!k) return undefined
    return (
      marks.find((m) => key(m.label) === k) ??
      marks.find((m) => key(m.label).length > 4 && (k.startsWith(key(m.label)) || key(m.label).startsWith(k)))
    )
  }
  type Row = { n: string; c?: string; biz?: (typeof businesses) extends never ? never : ReturnType<typeof businesses>[number]; lm?: { x: number; z: number; r: number } }
  const rows: Row[] = []
  for (const p of list) {
    const biz = businesses().find((b) => b.name.trim().toLowerCase() === p.n.trim().toLowerCase())
    rows.push({ n: p.n, c: p.c, biz })
  }
  for (const n of lm) {
    const at = findMark(n)
    rows.push({ n, lm: at ? { x: at.x, z: at.z, r: at.r } : undefined })
  }
  rows.sort((a, b) => Number(!!b.biz || !!b.lm) - Number(!!a.biz || !!a.lm))
  return (
    <div className="places-dock">
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        <span className="unslant"><span className="keycap">P</span> PLACES HERE ({rows.length})</span>
      </button>
      {open && (
        <div className="panel" style={{ marginBottom: 6, maxHeight: 'min(260px, calc(100vh - 300px))', overflowY: 'auto' }}>
          <div style={{ padding: 10, fontSize: 12, lineHeight: 1.5 }}>
            {rows.map((row) => {
              // Every row answers. A shop on the built street walks you to it and opens its card; a
              // landmark the district already places walks you to it; a researched name with no
              // coordinates opens a card that says so. Rows you can reach come first, and the dock's
              // count is this list, so the number on the button always matches the rows on screen.
              if (row.biz) {
                const biz = row.biz
                return (
                  <button
                    key={row.n}
                    className="places-row"
                    onClick={() => {
                      if (player.pos) {
                        const px = biz.x + 10
                        const pz = biz.z + 10
                        player.pos.set(px, 0, pz)
                        // The camera looks along -(sin yaw, cos yaw), so facing a target is
                        // atan2 of the negated offset. Both forms were tried today; this is the
                        // one that matches the camera code in Player.tsx.
                        look.yaw = Math.atan2(-(biz.x - px), -(biz.z - pz))
                        look.pitch = 0.04
                      }
                      useGame.getState().openBusiness({ id: biz.id })
                      setOpen(false)
                    }}
                  >
                    {row.n}
                  </button>
                )
              }
              if (row.lm) {
                const at = row.lm
                return (
                  <button
                    key={row.n}
                    className="places-row"
                    onClick={() => {
                      if (player.pos) {
                        // Stand on the frontage beside the shop that faces the landmark, which is
                        // walkable by construction and is where a person stands to look at it. A
                        // fixed radius from the centre landed inside the compound of a large one
                        // (the Kali Temple footprint is 57 m across) and the walkable-ground snap
                        // then pushed the player 54 m out, with the card naming something behind him.
                        const fp = plotFacingFrom(at.x, at.z, at.r)
                        const dx = fp ? fp.x - at.x : player.pos.x - at.x
                        const dz = fp ? fp.z - at.z : player.pos.z - at.z
                        const L = Math.hypot(dx, dz) || 1
                        // beside the facing shopfront when there is one, otherwise 14 m out from the
                        // centre on the side the player came from
                        const reach = fp ? L + 3 : 14
                        const px = at.x + (dx / L) * reach
                        const pz = at.z + (dz / L) * reach
                        // The frame loop owns the body; ask it to move rather than writing the
                        // vector the physics is about to run collision against.
                        pendingMove.on = true
                        pendingMove.x = px
                        pendingMove.z = pz
                        pendingMove.yaw = Math.atan2(-(at.x - px), -(at.z - pz))
                        pendingMove.pitch = 0.1
                      }
                      useGame.getState().setLandmark(row.n)
                      useGame.getState().setLandmarkOpen(row.n)
                      setOpen(false)
                    }}
                  >
                    {row.n}
                  </button>
                )
              }
              return (
                <button
                  key={row.n}
                  className="places-row places-row--unplaced"
                  onClick={() => {
                    useGame.getState().openBusiness({ sign: row.n, category: row.c ?? 'Place', unplaced: true })
                    setOpen(false)
                  }}
                >
                  {row.n}
                  <span className="places-tag">not on the map</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
