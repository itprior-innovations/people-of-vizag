'use client'

import { useEffect, useState } from 'react'
import { player } from '../people/bodies'
import { useGame } from '../store'
import { nearestBusiness } from '../businesses'
import { isTyping } from '../player/input'
import { withBasePath } from '../districts/city/basePath'

/** Landmark info panels: walk up to a landmark board, E reads about it.
    Facts are Wikipedia summaries (CC BY-SA), always marked UNVERIFIED; positions and names are OSM (ODbL). */
type Lm = { n: string; c: string; x: number; z: number; sum?: string | null; url?: string | null; wt?: string | null }
let cache: Promise<Lm[]> | null = null
const load = () => (cache ??= fetch(withBasePath('/landmarks.json')).then((r) => (r.ok ? r.json() : [])).catch(() => []))

export function LandmarkInfo() {
  const phase = useGame((s) => s.phase)
  const [all, setAll] = useState<Lm[]>([])
  const [near, setNear] = useState<Lm | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    load().then(setAll)
  }, [])

  useEffect(() => {
    const t = setInterval(() => {
      // A places row asked for this landmark by name. Handled here, in the loop that already owns
      // `near`, so it cannot race the landmark list arriving: the request stays pending until the
      // list is loaded, and it is the same state the card renders from.
      const want = useGame.getState().landmarkOpen
      if (want && all.length) {
        const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
        const hit = all.find((l) => key(l.n) === key(want)) ?? all.find((l) => key(l.n).length > 4 && key(l.n).startsWith(key(want)))
        if (hit) {
          setNear(hit)
          setOpen(true)
          useGame.getState().setLandmarkOpen(null)
          return
        }
      }
      if (!player.pos || !all.length || useGame.getState().phase !== 'play') {
        setNear(null)
        return
      }
      let best: Lm | null = null
      let bd = 10
      for (const l of all) {
        const d = Math.hypot(l.x - player.pos.x, l.z - player.pos.z)
        if (d < bd) {
          bd = d
          best = l
        }
      }
      setNear((prev) => (prev?.n === best?.n ? prev : best))
    }, 400)
    return () => clearInterval(t)
  }, [all])

  useEffect(() => {
    if (!near) setOpen(false)
  }, [near])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = useGame.getState()
      if (g.phase !== 'play' || isTyping(e) || g.paused) return
      if (e.code === 'KeyE' && !e.repeat && near && !g.openId && !g.focusId && !g.nearPortal && !g.searchOpen && !g.statusOpen && !g.connectOpen && !g.invitesOpen && !g.profileOpen && !g.portalOpen && !g.travel && !g.business) setOpen((o) => !o)
      if (e.code === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [near])

  const nearPortal = useGame((s) => s.nearPortal)
  const focusId = useGame((s) => s.focusId)
  const openId = useGame((s) => s.openId)
  const searchOpen = useGame((s) => s.searchOpen)
  const statusOpen = useGame((s) => s.statusOpen)
  const paused = useGame((s) => s.paused)

  useEffect(() => {
    ;(window as unknown as { __lm?: unknown }).__lm = { near: near?.n ?? null, count: all.length, pos: player.pos ? [player.pos.x, player.pos.z] : null, gates: { focusId, openId, nearPortal, searchOpen, statusOpen, paused } }
  }, [near, all, focusId, openId, nearPortal, searchOpen, statusOpen, paused])

  if (phase !== 'play') return null
  const shopHere = near ? nearestBusiness(near.x ?? 0, near.z ?? 0, 22) : null
  const showPrompt = near && !open && !focusId && !openId && !nearPortal && !searchOpen && !statusOpen && !paused

  return (
    <>
      {showPrompt && (
        <button className="prompt prompt--person prompt--lm slant" onClick={() => setOpen(true)} aria-label={`Read about ${near.n}`}>
          <span className="unslant prompt-body">
            <span className="prompt-action">
              <span className="keycap">E</span> ABOUT {near.n.toUpperCase().slice(0, 26)}
            </span>
          </span>
        </button>
      )}
      {open && near && (
        <aside className="pp">
          <div className="pp-inner">
            <div className="pp-top">
              <span className="pp-tag">LANDMARK</span>
              <button className="pp-close" onClick={() => setOpen(false)} aria-label="Close">
                <span className="keycap">ESC</span>
              </button>
            </div>
            <h2 className="pp-name">{near.n}</h2>
            <div className="pp-role">{near.c} · Visakhapatnam</div>
            <section className="pp-section">
              <h3>ABOUT</h3>
              <p>{near.sum ?? 'No write-up found for this one yet. The name and position come from OpenStreetMap.'}</p>
            </section>
            <div className="pp-links">
              {near.url && (
                <a className="pp-btn slant" href={near.url} target="_blank" rel="noopener noreferrer">
                  <span className="unslant">WIKIPEDIA</span>
                </a>
              )}
              {shopHere && (
                // The shopfront is a second action, never a replacement: you walked to the
                // landmark, so the landmark names itself first and the shop is what you do next.
                <button
                  className="pp-btn slant"
                  onClick={() => {
                    setOpen(false)
                    useGame.getState().openBusiness({ id: shopHere.id })
                  }}
                >
                  <span className="unslant">THE SHOP HERE: {shopHere.name.toUpperCase().slice(0, 24)}</span>
                </button>
              )}
            </div>
            <a className="pp-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              Map data © OpenStreetMap contributors · text Wikipedia CC BY-SA · textures Poly Haven CC0
            </a>
          </div>
        </aside>
      )}
    </>
  )
}
