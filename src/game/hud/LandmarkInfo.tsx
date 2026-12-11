'use client'

import { useEffect, useState } from 'react'
import { player } from '../people/bodies'
import { useGame } from '../store'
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
            {near.url && (
              <div className="pp-links">
                <a className="pp-btn slant" href={near.url} target="_blank" rel="noopener noreferrer">
                  <span className="unslant">WIKIPEDIA</span>
                </a>
              </div>
            )}
            <a className="pp-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              Map data © OpenStreetMap contributors · text Wikipedia CC BY-SA · textures Poly Haven CC0
            </a>
          </div>
        </aside>
      )}
    </>
  )
}
