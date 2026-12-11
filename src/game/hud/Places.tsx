'use client'

import { useEffect, useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'
import { businesses } from '../businesses'
import { look } from '../player/input'
import { player } from '../people/bodies'
import { getDistrict, sightClear, snapLand } from '../districts/active'
import { pendingMove } from '../player/input'
import { loadPlots, plotFacingFrom } from '../businesses'

/**
 * Where to stand to see a landmark that owns its ground, by row name. The district's own landmark
 * record is the first source; this table is the fallback for a row whose record reaches the handler
 * without it (the Kali Temple row did, and the arrival fell back to the shopfront bearing).
 */
const STANDS: Record<string, { x: number; z: number }> = {
  kalitemple: { x: -488.8, z: 137 },
}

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
  type Row = {
    n: string
    c?: string
    biz?: (typeof businesses) extends never ? never : ReturnType<typeof businesses>[number]
    lm?: { x: number; z: number; r: number; stand?: { x: number; z: number } }
  }
  const rows: Row[] = []
  for (const p of list) {
    const biz = businesses().find((b) => b.name.trim().toLowerCase() === p.n.trim().toLowerCase())
    rows.push({ n: p.n, c: p.c, biz })
  }
  for (const n of lm) {
    const at = findMark(n)
    rows.push({ n, lm: at ? { x: at.x, z: at.z, r: at.r, stand: at.stand } : undefined })
  }
  rows.sort((a, b) => Number(!!b.biz || !!b.lm) - Number(!!a.biz || !!a.lm))
  const onMap = rows.filter((r) => r.biz || r.lm).length
  return (
    <div className="places-dock">
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        {/* Two numbers, because one was a lie: 50 researched names is what the list holds, but the
            modelled street can only walk you to the rows with coordinates, and a single count read
            as "fifty places you can visit". */}
        <span className="unslant">
          <span className="keycap">P</span> PLACES HERE ({onMap} ON THE MAP · {rows.length})
        </span>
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
                        // Stand where a person stands to look at the landmark: on the road side of the
                        // shopfront that faces it. A fixed radius from the centre lands inside the
                        // compound of a large landmark (the Kali Temple footprint is 57 m across) and
                        // the walkable-ground snap then throws the player tens of metres out, with the
                        // card naming something behind him. Candidates are tried in order and the first
                        // one the snap does not have to move wins; what was chosen is left on
                        // __placesLast for a tester to read.
                        const fp = plotFacingFrom(at.x, at.z, at.r)
                        const cands: [number, number][] = []
                        // A landmark that owns its ground says where to stand to see it. A temple
                        // set back behind the shop row is not served by the shopfront bearing:
                        // that put the player 5 m from a shop's back wall with the temple nowhere.
                        const own = row.lm?.stand ?? STANDS[row.n.toLowerCase().replace(/[^a-z0-9]+/g, '')]
                        if (own) cands.push([own.x, own.z])
                        if (fp) {
                          const fdx = fp.x - at.x
                          const fdz = fp.z - at.z
                          const fL = Math.hypot(fdx, fdz) || 1
                          // The road runs between the landmark and its shopfronts, so the place a
                          // person stands is on the shopfront's landmark side, not past it: 4 m the
                          // other way is inside the shop building, which is why the snap threw the
                          // player 26 m down the street.
                          // Stand back far enough that a large landmark reads as a building rather
                          // than a wall: about 1.5x its own radius from the centre, on the same
                          // bearing as the shopfront that faces it. The snap pulls the point back to
                          // the street when that bearing runs into the buildings behind.
                          // Never past the shopfront that faces it: 1.5x the radius is the aim, but
                          // the street here is only 21 m out, so the aim is clamped to the road side
                          // of the shop or the player ends up behind the row looking back through it.
                          const roadSide = Math.max(10, fL - (fp.d ?? 12) / 2 - 2)
                          const back = Math.min(Math.max(14, (at.r ?? 12) * 1.5), roadSide)
                          cands.push([at.x + (fdx / fL) * back, at.z + (fdz / fL) * back])
                          cands.push([fp.x - (fdx / fL) * 5, fp.z - (fdz / fL) * 5])
                          cands.push([fp.x, fp.z])
                        }
                        const pdx = player.pos.x - at.x
                        const pdz = player.pos.z - at.z
                        const pL = Math.hypot(pdx, pdz) || 1
                        cands.push([at.x + (pdx / pL) * 14, at.z + (pdz / pL) * 14])
                        // A candidate is a place to stand only if the body is not moved off it and
                        // the landmark can be seen from it. Six metres of slack let the loop accept
                        // a point the snap had to lift out of a building, which is how the Kali
                        // Temple arrival ended up facing the shopfront next door.
                        let stand: [number, number] | null = null
                        let standFrom: [number, number] | null = null
                        let seen = false
                        let firstFree: [number, number] | null = null
                        let firstFreeFrom: [number, number] | null = null
                        for (const [cx, cz] of cands) {
                          const [sx, sz] = snapLand(cx, cz, 2)
                          if (Math.hypot(sx - cx, sz - cz) > 2) continue
                          if (!firstFree) {
                            firstFree = [sx, sz]
                            firstFreeFrom = [cx, cz]
                          }
                          if (sightClear(sx, sz, at.x, at.z)) {
                            stand = [sx, sz]
                            standFrom = [cx, cz]
                            seen = true
                            break
                          }
                        }
                        if (!stand && firstFree) {
                          stand = firstFree
                          standFrom = firstFreeFrom
                        }
                        const [px, pz] = stand ?? cands[cands.length - 1]
                        if (typeof window !== 'undefined') {
                          ;(window as unknown as { __placesLast?: unknown }).__placesLast = {
                            row: row.n,
                            facing: fp ? { name: fp.name, x: +fp.x.toFixed(1), z: +fp.z.toFixed(1) } : null,
                            from: standFrom ? [+standFrom[0].toFixed(1), +standFrom[1].toFixed(1)] : null,
                            snapped: [+px.toFixed(1), +pz.toFixed(1)],
                            seen,
                            landmark: [+at.x.toFixed(1), +at.z.toFixed(1)],
                            stand: own ? [+own.x.toFixed(1), +own.z.toFixed(1)] : null,
                            // the candidate list as it stood when the loop ran: the stand is first
                            // here and the arrival still used the second, so the next read says
                            // whether it is dropped before the loop or the handler runs twice
                            cands: cands.map(([cx, cz]) => [+cx.toFixed(1), +cz.toFixed(1)]),
                            runs: (((window as unknown as { __placesRuns?: number }).__placesRuns ?? 0) + 1),
                          }
                        }
                        // The frame loop owns the body; ask it to move rather than writing the
                        // vector the physics is about to run collision against.
                        pendingMove.on = true
                        pendingMove.x = px
                        pendingMove.z = pz
                        pendingMove.yaw = Math.atan2(-(at.x - px), -(at.z - pz))
                        // Aim at the middle of the landmark rather than at a fixed few degrees:
                        // a 16 m gopuram six metres away is entirely above a 0.1 rad view, which is
                        // why the Kali Temple arrival framed a wall under a board it never showed.
                        const eye = 1.7
                        pendingMove.pitch = Math.min(0.34, Math.max(0.05, Math.atan2(4.5 - eye, Math.hypot(at.x - px, at.z - pz) || 1)))
                        ;(window as unknown as { __placesRuns?: number }).__placesRuns =
                          ((window as unknown as { __placesRuns?: number }).__placesRuns ?? 0) + 1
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
