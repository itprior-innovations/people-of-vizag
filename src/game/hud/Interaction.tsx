'use client'

import { useEffect, useRef, useState } from 'react'
import { getCharacter } from '../characters/roster'
import type { Profile } from '../people/profiles'
import { getPeople } from '../people/directory'
import { plates } from '../people/plates'
import { useGame } from '../store'
import { activeStatus } from '../status'
import { isTyping } from '../player/input'
import { ConnectBlock, ConnectFlow } from './Connections'
import { useNet } from '../net/useNet'
import { districtInfo, placeLabel, type DistrictId } from '../districts/registry'
import { FURNITURE, furnitureRects } from './furniture'

const byId = (id: string | null) => (id ? getPeople().find((p) => p.id === id) : undefined)

/**
 * Approach prompt: just the action. Who they are (name, role, open to work, status) is
 * already on their nameplate right above them, and the ring on the ground marks who it's for.
 */
function Prompt({ p, onOpen }: { p: Profile; onOpen: () => void }) {
  const box = useRef<HTMLButtonElement>(null)
  // The prompt belongs to a person, so it sits under that person's nameplate rather than in the
  // middle of the screen. Centred at 390 it landed square on the player's chest, which reads as an
  // overlay bug: a control that covers the character it is telling you about. It follows the plate
  // every frame and stays inside the frame at both edges.
  useEffect(() => {
    let raf = 0
    let obstacles: DOMRect[] = []
    let tick = 0
    const loop = () => {
      const el = box.current
      // The R3F wrapper has no box of its own; the plate inside it is what has a size.
      const plate = (plates.get(p.id)?.el as HTMLElement | undefined) ?? null
      // Furniture is measured every tenth frame, not every frame: getComputedStyle forces a style
      // recalculation and seven of them at 60 fps is a cost the phone pays for a rectangle that
      // changes only when a panel opens.
      if (el && tick++ % 10 === 0) {
        // Plates are content, not furniture, but the chip has to dodge them too: the declutter was
        // reserving the chip's rectangle from the previous frame while the chip moved to its own
        // plate in the same frame, so the two chased each other and a plate ended up cut in half by
        // the button. One direction only: plates settle first, then the chip avoids them.
        const own = plates.get(p.id)?.el as HTMLElement | undefined
        const plateRects: DOMRect[] = []
        for (const q of document.querySelectorAll('.np')) {
          if (q === own || q.contains(own ?? null)) continue
          const cs = getComputedStyle(q)
          if (cs.display === 'none' || cs.visibility === 'hidden') continue
          const r = q.getBoundingClientRect()
          if (r.width > 1 && r.height > 1) plateRects.push(r)
        }
        obstacles = [...furnitureRects(FURNITURE, el), ...plateRects]
      }
      const pr = plate ? plate.getBoundingClientRect() : null
      if (el && (!pr || pr.height)) {
        // With no plate on screen the chip still has to dodge the same furniture, so it hangs from
        // a virtual point under the top strip rather than being dropped at the middle of the frame.
        const r = pr ?? new DOMRect(window.innerWidth / 2 - 40, 40, 80, 20)
        const pw = el.offsetWidth || 160
        const ph = el.offsetHeight || 57
        const clampX = (x: number) => Math.min(Math.max(x, pw / 2 + 8), window.innerWidth - pw / 2 - 8)
        const clampY = (y: number) => Math.min(Math.max(y, 8), window.innerHeight - ph - 8)
        // The character stands in the middle of the frame, so that column is not free space: the
        // prompt landed on the avatar's chest whenever the selected person had no plate on screen,
        // which is the same defect as before in the one case the plate-anchored path cannot cover.
        const playerZone = { left: window.innerWidth * 0.34, right: window.innerWidth * 0.76, top: window.innerHeight * 0.30, bottom: window.innerHeight }
        const clear = (x: number, y: number) =>
          !obstacles.some((q) => x - pw / 2 < q.right + 4 && x + pw / 2 > q.left - 4 && y < q.bottom + 4 && y + ph > q.top - 4) &&
          !(x - pw / 2 < playerZone.right && x + pw / 2 > playerZone.left && y < playerZone.bottom && y + ph > playerZone.top)
        const cx = r.left + r.width / 2
        // Under the plate is where it belongs, but not at the cost of the mission line: the card in
        // that corner was being cut in half by a chip that had no idea it was there. Try under the
        // plate first, sliding sideways past whatever is in the way, then above it, then under each
        // piece of furniture it would land on. Nothing is allowed into the lower half of the frame,
        // because that is the character the player is looking at.
        const ys = [r.bottom + 6, r.top - ph - 6]
        const xs: number[] = [cx]
        for (const q of obstacles) {
          xs.push(q.left - pw / 2 - 6, q.right + pw / 2 + 6)
        }
        const tries: [number, number][] = []
        for (const y of ys) for (const x of xs) tries.push([x, y])
        for (const q of obstacles) tries.push([cx, q.bottom + 6])
        tries.push([window.innerWidth / 2, 96])
        const ceiling = window.innerHeight * 0.62
        const pick = tries
          .map(([x, y]): [number, number] => [clampX(x), clampY(y)])
          .find(([x, y]) => y + ph <= ceiling && clear(x, y))
        // Nothing free: the band under the top strip, never the middle of the screen.
        const [x, y] = pick ?? [clampX(window.innerWidth / 2), clampY(96)]
        el.style.left = `${x.toFixed(1)}px`
        el.style.top = `${y.toFixed(1)}px`
        el.style.bottom = 'auto'
        el.style.translate = '-50% 0'
        ;(window as unknown as { __prompt?: unknown }).__prompt = { id: p.id, has: !!pr, x: Math.round(x), y: Math.round(y), free: !!pick, obstacles: obstacles.length }
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [p.id])
  return (
    <button ref={box} className="prompt prompt--person slant" key={p.id} onClick={onOpen} aria-label={`View ${p.name}'s profile`}>
      <span className="unslant prompt-body">
        <span className="prompt-action">
          <span className="keycap">E</span> VIEW PROFILE
        </span>
      </span>
    </button>
  )
}

/** Standing at the portal: choose when to travel (never pops up on its own). */
function PortalPrompt({ onOpen }: { onOpen: () => void }) {
  return (
    <button className="prompt prompt--portal slant" onClick={onOpen}>
      <span className="unslant prompt-body">
        <span className="prompt-open">
          <span className="warp-ring" /> PORTAL · పోర్టల్
        </span>
        <span className="prompt-name">TRAVEL</span>
        <span className="prompt-role">Step through to another district</span>
        <span className="prompt-action">
          <span className="keycap">E</span> CHOOSE DESTINATION
        </span>
      </span>
    </button>
  )
}

/** A link they added; links they haven't added are simply not shown. */
function LinkButton({ label, href, primary }: { label: string; href?: string; primary?: boolean }) {
  if (!href) return null
  return (
    <a className={`pp-btn slant${primary ? ' pp-btn--primary' : ''}`} href={href} target="_blank" rel="noopener noreferrer">
      <span className="unslant">{label} ↗</span>
    </a>
  )
}

/**
 * Online / offline for a real member (Phase 8A). Only shown once we know who's online (members on the
 * live map; guests never connect, so to them nobody would ever look online). Elsewhere = another district.
 */
function Presence({ p }: { p: Profile }) {
  const known = useNet((s) => s.cityCounts !== null)
  const here = useNet((s) => s.live.has(p.id))
  const where = useNet((s) => s.online[p.id] as DistrictId | undefined)
  const district = useGame((s) => s.district)
  if (p.sample || !known) return null
  if (!here && !where)
    return (
      <span className="pp-presence pp-presence--off">
        <span className="pp-presence-dot" /> OFFLINE
      </span>
    )
  const away = !here && where && where !== district ? districtInfo(where)?.title : null
  return (
    <span className="pp-presence">
      <span className="pp-presence-dot" /> ONLINE{away ? ` · IN ${away}` : ''}
    </span>
  )
}

/** Profile panel (CLAUDE.md §13) — slides in from the right; the world stays visible. */
// Sample people are bots: say so in the panel only, never on the nameplate.
// Hover or focus shows why they're here; a tap toggles it on touch.
function BotTag() {
  const [open, setOpen] = useState(false)
  return (
    <span className={`pp-bot${open ? ' is-open' : ''}`} onMouseLeave={() => setOpen(false)}>
      <button type="button" className="pp-sample" aria-describedby="pp-bot-tip" onClick={() => setOpen((o) => !o)}>
        BOT <span className="pp-bot-i">?</span>
      </button>
      <span id="pp-bot-tip" role="tooltip" className="pp-bot-tip">
        These bots roam the city until it fills up with real people.
      </span>
    </span>
  )
}

function Panel({ p, onClose }: { p: Profile; onClose: () => void }) {
  const style = getCharacter(p.character)
  // CONNECT takes over the whole panel as a stepper; the profile comes back after
  const [connecting, setConnecting] = useState(false)
  if (connecting)
    return (
      <aside className="pp" style={{ ['--accent' as string]: style.accent }}>
        <ConnectFlow p={p} onExit={() => setConnecting(false)} />
      </aside>
    )
  return (
    <aside className="pp" style={{ ['--accent' as string]: style.accent }}>
      <div className="pp-inner">
        <div className="pp-top">
          <span className="pp-tag">PROFILE</span>
          {p.sample && <BotTag />}
          <Presence p={p} />
          <button className="pp-close" onClick={onClose} aria-label="Close profile">
            <span className="keycap">ESC</span>
          </button>
        </div>

        <h2 className="pp-name">{p.name}</h2>
        <div className="pp-role">
          {p.role}
          {p.company && (
            <>
              {' '}
              <span>·</span> {p.company}
            </>
          )}
        </div>
        <div className="pp-loc">
          <span className="pp-pin" /> {placeLabel(p.location)}
        </div>

        {activeStatus(p.status) && (
          <div className="pp-note">
            {p.status!.emoji && <span className="pp-note-e">{p.status!.emoji}</span>}
            <span className="pp-note-body">
              <span className="pp-note-k">STATUS</span>
              <span className="pp-note-t">{p.status!.text}</span>
            </span>
          </div>
        )}

        {p.openToWork && (
          <div className="pp-status slant pp-status--open">
            <span className="unslant">
              <span className="np-dot" /> OPEN TO WORK
            </span>
          </div>
        )}

        {p.building && (
          <section className="pp-section">
            <h3>CURRENTLY BUILDING</h3>
            <p>{p.building}</p>
          </section>
        )}
        {p.previously && (
          <section className="pp-section">
            <h3>PREVIOUSLY</h3>
            <p>{p.previously}</p>
          </section>
        )}
        <section className="pp-section">
          <h3>PLAYS AS</h3>
          <p>
            <span className="pp-swatch" /> {style.name}
          </p>
        </section>

        <div className="pp-links">
          <ConnectBlock p={p} onConnect={() => setConnecting(true)} />
          <LinkButton label="PORTFOLIO" href={p.links.portfolio} />
          {(p.links.linkedin || p.links.x) && (
            <div className="pp-links-row">
              <LinkButton label="LINKEDIN" href={p.links.linkedin} />
              <LinkButton label="X" href={p.links.x} />
            </div>
          )}
        </div>

        {/* The fixed map credit sits behind this panel, so the panel repeats it. */}
        <a className="pp-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          Map data © OpenStreetMap contributors · textures Poly Haven CC0 · landmarks Wikipedia CC BY-SA · weather Open-Meteo CC-BY-4.0 · building heights estimated
        </a>
      </div>
    </aside>
  )
}

export function Interaction() {
  const phase = useGame((s) => s.phase)
  const focusId = useGame((s) => s.focusId)
  const openId = useGame((s) => s.openId)
  const openProfile = useGame((s) => s.openProfile)
  const closeProfile = useGame((s) => s.closeProfile)
  const portalPrompt = useGame(
    (s) => s.nearPortal && !s.focusId && !s.openId && !s.searchOpen && !s.statusOpen && !s.connectOpen && !s.invitesOpen && !s.profileOpen && !s.paused && !s.portalOpen && !s.travel && s.trackStage !== 'fly' && s.trackStage !== 'hold',
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = useGame.getState()
      if (g.phase !== 'play' || isTyping(e) || g.searchOpen || g.statusOpen || g.connectOpen || g.invitesOpen || g.profileOpen || g.paused || g.portalOpen || g.travel) return
      if (e.code === 'KeyE' && !e.repeat) {
        if (g.openId) g.closeProfile()
        else if (g.focusId) g.openProfile(g.focusId)
        else if (g.nearPortal && g.trackStage !== 'fly' && g.trackStage !== 'hold') g.setPortalOpen(true)
      }
      if (e.code === 'Escape' && g.openId) g.closeProfile()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (phase !== 'play') return null
  const open = byId(openId)
  const focus = byId(focusId)
  return (
    <>
      {focus && !open && <Prompt p={focus} onOpen={() => openProfile(focus.id)} />}
      {portalPrompt && <PortalPrompt onOpen={() => useGame.getState().setPortalOpen(true)} />}
      {open && <Panel key={open.id} p={open} onClose={closeProfile} />}
    </>
  )
}
