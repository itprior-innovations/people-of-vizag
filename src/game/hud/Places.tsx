'use client'

import { useEffect, useState } from 'react'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'
import { businesses } from '../businesses'
import { look } from '../player/input'
import { player } from '../people/bodies'
import { getDistrict, planArrival, snapLand } from '../districts/active'
import { ensureTile } from '../districts/tiles'
import { pendingMove } from '../player/input'
import { loadPlots, plotsLoaded, plotFacingFrom } from '../businesses'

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
  // QA: &arrive=Kali clicks that row once the list is up, so an arrival can be photographed on a
  // renderer that cannot drive a pointer. Same handler as a person clicking, not a second path.
  useEffect(() => {
    const q = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('arrive') : null
    if (!q) return
    // Wait for the scene to be ready before clicking: a move requested during boot is overwritten
    // when the spawn is applied, which is the same race the arrival check is meant to stop.
    let stop = false
    const tryClick = () => {
      if (stop) return
      const ready = (window as unknown as { __sceneReady?: boolean }).__sceneReady
      if (!ready) {
        window.setTimeout(tryClick, 400)
        return
      }
      const rows = Array.from(document.querySelectorAll<HTMLElement>('.places-row'))
      rows.find((e) => (e.textContent || '').toLowerCase().includes(q.toLowerCase()))?.click()
    }
    window.setTimeout(tryClick, 800)
    return () => {
      stop = true
    }
  }, [])
  const list = (places as Record<string, { n: string; w: boolean; c?: string }[]>)[district]
  const lm = (landmarks as Record<string, string[]>)[district] ?? []
  // Under pointer lock a click never reaches the HUD, so the panel needs a key of its own.
  // The shop rows resolve through businesses(), which is empty until loadPlots() has imported the
  // frontage. Without a re-render after that lands, the dock counted whatever was loaded at the first
  // paint, so the same build showed "1 on the map" and "15 on the map" depending on timing.
  const [, bump] = useState(0)
  const [loaded, setLoaded] = useState(() => plotsLoaded())
  useEffect(() => {
    loadPlots().then(() => {
      setLoaded(plotsLoaded())
      bump((v) => v + 1)
    })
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
    return () => {
      window.removeEventListener('keydown', onKey, true)
    }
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
  // Same matcher as the landmarks below, for the same reason: an exact name comparison missed
  // nearly every shop, because the research name carries a branch tail ("More Supermarket - Beach
  // Road") that the modelled sign does not. Letters and digits only, then a prefix match either way.
  const bizByKey = (n: string) => {
    const k = key(n)
    if (!k) return undefined
    const all = businesses()
    return (
      all.find((b) => key(b.name) === k) ??
      all.find((b) => key(b.name).length > 4 && (k.startsWith(key(b.name)) || key(b.name).startsWith(k)))
    )
  }
  const rows: Row[] = []
  for (const p of list) {
    rows.push({ n: p.n, c: p.c, biz: bizByKey(p.n) })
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
          <span className="keycap">P</span> PLACES HERE ({rows.length} NAMED
          {loaded ? ` · ${onMap} ON THE MAP` : ''})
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
                        // Every candidate is CHECKED, not snapped to the nearest thing and used: the
                        // body has to be out of the geometry and the landmark has to be visible from
                        // it. If no candidate passes within six metres the move is refused and says
                        // why, instead of putting the visitor inside a wall and calling it arrival.
                        let stand: [number, number] | null = null
                        let standFrom: [number, number] | null = null
                        let refusal: string | null = null
                        let fallback: [number, number] | null = null
                        for (const [cx, cz] of cands) {
                          const a = planArrival(cx, cz, at.x, at.z)
                          if (a.ok) {
                            stand = [a.x, a.z]
                            standFrom = [cx, cz]
                            break
                          }
                          refusal = a.reason
                          // A candidate that fails only the sightline is still ground a body can
                          // stand on. Keep the nearest one as a last resort, so a landmark hidden
                          // behind its own frontage does not make the row refuse to work at all.
                          if (!fallback) {
                            const [sx, sz] = snapLand(cx, cz, 2)
                            if (Math.hypot(sx - cx, sz - cz) <= 6) fallback = [sx, sz]
                          }
                        }
                        if (!stand && fallback) {
                          stand = fallback
                          standFrom = null
                          console.info('[arrive] sightline only', row.n, JSON.stringify(fallback))
                        }
                        if (!stand) {
                          console.info('[arrive] refused', row.n, refusal, JSON.stringify(cands))
                          useGame.getState().showToast(`Cannot stand at ${row.n}: ${refusal ?? 'no clear ground'}`, 'bad')
                          return
                        }
                        console.info('[arrive] ok', row.n, JSON.stringify(stand), 'from', JSON.stringify(standFrom))
                        const [px, pz] = stand
                        if (typeof window !== 'undefined') {
                          ;(window as unknown as { __placesLast?: unknown }).__placesLast = {
                            row: row.n,
                            facing: fp ? { name: fp.name, x: +fp.x.toFixed(1), z: +fp.z.toFixed(1) } : null,
                            from: standFrom ? [+standFrom[0].toFixed(1), +standFrom[1].toFixed(1)] : null,
                            snapped: [+px.toFixed(1), +pz.toFixed(1)],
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
                        // vector the physics is about to run collision against. And do not ask
                        // until the ground under the destination is in hand: a streamed tile that
                        // arrives after the move leaves the visitor standing on nothing.
                        void ensureTile(px, pz).then(() => {
                          pendingMove.on = true
                          pendingMove.x = px
                          pendingMove.z = pz
                          pendingMove.yaw = Math.atan2(-(at.x - px), -(at.z - pz))
                          pendingMove.pitch = 0.1
                        })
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
