'use client'

import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { isTouch } from '../device'
import { camRef, isTyping, look } from '../player/input'
import { player } from '../people/bodies'
import {
  businessById,
  businessNearPlot,
  businesses,
  loadBusinesses,
  loadPlots,
  nearestBusiness,
  SHOP_IN_FRONT_MAX,
  frameOffset,
  nearestPlot,
  plotCount,
  prettyPhone,
  tapAt,
  telHref,
  type Business,
} from '../businesses'
import './business-panel.css'
import { ViewHold } from './ViewHold'

/* Real icons, drawn here as paths: a phone handset, a menu card, a globe, a clock, a pin.
   No emoji anywhere in this panel. */
const Icon = {
  phone: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.6 3.2 9 3a1.4 1.4 0 0 1 1.5 1.1l.6 3a1.4 1.4 0 0 1-.7 1.5l-1.5.9a11 11 0 0 0 5.4 5.4l.9-1.5a1.4 1.4 0 0 1 1.5-.7l3 .6A1.4 1.4 0 0 1 21 14.4l-.2 2.4a2.6 2.6 0 0 1-2.8 2.3C10.6 18.6 5.4 13.4 4.3 6A2.6 2.6 0 0 1 6.6 3.2Z" />
    </svg>
  ),
  menu: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 10h6M9 14h6M9 18h4" className="biz-ico-line" />
    </svg>
  ),
  bag: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 8h14l-1.2 12H6.2z" />
      <path d="M9 8V6a3 3 0 0 1 6 0v2" className="biz-ico-line" />
    </svg>
  ),
  globe: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="biz-ico-stroke">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="biz-ico-stroke">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5.4l3.4 2" />
    </svg>
  ),
  pin: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.6" className="biz-ico-line" />
    </svg>
  ),
}

/** One action link on a card. Exported so the landmark card renders the same MENU, ORDER and WEBSITE
 * links with the same markup rather than keeping a second copy that drifts. The card type decides the
 * header; it must not decide whether a link the data carries is shown. */
export function Action({
  icon,
  label,
  sub,
  note,
  href,
  primary,
}: {
  icon: keyof typeof Icon
  label: string
  sub?: string
  note?: string
  href: string
  primary?: boolean
}) {
  return (
    <a className={`biz-act${primary ? ' biz-act--primary' : ''}`} href={href} target={href.startsWith('tel:') ? undefined : '_blank'} rel="noopener noreferrer">
      <span className="biz-act-ico">{Icon[icon]}</span>
      <span className="biz-act-text">
        <span className="biz-act-label">{label}</span>
        {sub && <span className="biz-act-sub">{sub}</span>}
        {note && <span className="biz-act-src">{note}</span>}
      </span>
    </a>
  )
}

/** An action the data cannot support: present, dead, and saying why. A missing button reads as an
    oversight; a dead one carrying its reason reads as "we do not have this". */
function Off({ icon, label, sub }: { icon: keyof typeof Icon; label: string; sub: string }) {
  return (
    <span className="biz-act biz-act--off" aria-disabled="true" tabIndex={-1}>
      <span className="biz-act-ico">{Icon[icon]}</span>
      <span className="biz-act-text">
        <span className="biz-act-label">{label}</span>
        <span className="biz-act-sub">{sub}</span>
      </span>
    </span>
  )
}

function Field({ icon, title, children }: { icon: keyof typeof Icon; title: string; children: React.ReactNode }) {
  return (
    <section className="biz-field">
      <span className="biz-field-ico">{Icon[icon]}</span>
      <div className="biz-field-body">
        <h3>{title}</h3>
        {children}
      </div>
    </section>
  )
}

/** A listed business: name as signwritten, what it sells, and only the actions its data supports. */
function Listed({ b, onClose }: { b: Business; onClose: () => void }) {
  const callable = !!b.phone
  const menu = b.menuUrl
  const order = b.orderUrl
  const site = b.website
  // a frontage on the modelled stretch, or none: the shopfronts load on idle, so stay quiet
  // until they are in rather than tell a shop it is off the street before the street is drawn
  const onStreet = plotCount() === 0 || !!nearestPlot(b.x, b.z, 40)
  const minH = useGame((s) => s.businessMinH)
  // On a phone the card is a sheet capped at 58vh, so its content can run past the fold. The fade
  // says there is more without growing the sheet over the shopfront it exists to leave visible.
  const innerRef = useRef<HTMLDivElement | null>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    const el = innerRef.current
    if (!el) return
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 6)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    ro?.observe(el)
    return () => {
      el.removeEventListener('scroll', check)
      ro?.disconnect()
    }
  }, [b.id])
  // a name carried by a dataset rather than by a photograph or the street record: the building is
  // right, the bay on it is not measured
  // Overture carries a point for the business, not a measured bay on a mapped building; OSM at least
  // names a building that is on the map. So the note is for the dataset rows, not for every row.
  const approx = (b.nameSource ?? '').toLowerCase() === 'overture'
  return (
    <aside className="pp biz" style={{ ['--accent' as string]: 'var(--saffron)', minHeight: minH || undefined }}>
      <div className="pp-inner" ref={innerRef}>
        <div className="pp-top">
          <span className="pp-tag">BUSINESS</span>
          <button className="pp-close" onClick={onClose} aria-label="Close business">
            <span className="keycap">ESC</span>
          </button>
        </div>
        <h2 className="pp-name biz-name">{b.name}</h2>
        <div className="pp-role biz-role">{b.category}</div>
        {/* What a visitor needs to know, in their words. The precise reason - which dataset, no
            photograph of this frontage - stays in the data (nameSource, and the signage audit), not
            on the card: "frontage not photographed" reads like our note, "location approximate" is
            what a person walking there can use. */}
        {approx && <p className="biz-src biz-approx">Location approximate</p>}

        <div className="biz-actions">
          {callable ? (
            <Action
              icon="phone"
              label="CALL"
              sub={prettyPhone(b.phone as string)}
              note={b.phoneSource ? `from ${b.phoneSource}` : undefined}
              href={`tel:${telHref(b.phone as string)}`}
              primary
            />
          ) : (
            <Off icon="phone" label="CALL" sub="No number published" />
          )}
          {(menu || order || site) && (
            <div className="biz-actions-row">
              {order && <Action icon="bag" label="ORDER" href={order} />}
              {menu && <Action icon="menu" label="MENU" href={menu} />}
              {site && <Action icon="globe" label="WEBSITE" href={site} />}
            </div>
          )}
        </div>

        {b.sells && (
          <Field icon="menu" title="WHAT IT SELLS">
            <p className="biz-value">{b.sells}</p>
            <span className="biz-src">{b.sellsSource === 'category' ? 'from its category, not from a menu' : `from ${b.sellsSource ?? 'its own listing'}`}</span>
          </Field>
        )}

        {!callable && (
          <Field icon="phone" title="PHONE">
            <p className="biz-missing">Not published in the sources we have. It may still take calls, but there is no number here to dial.</p>
          </Field>
        )}

        <Field icon="clock" title="OPENING HOURS">
          {b.hours ? (
            <>
              <p className="biz-value">{b.hours}</p>
              {b.hoursSource && <span className="biz-src">from {b.hoursSource}</span>}
            </>
          ) : (
            <p className="biz-missing">Not published in the sources we have. It may keep hours it does not list.</p>
          )}
        </Field>

        <Field icon="pin" title="ADDRESS">
          {b.address ? (
            <p className="biz-value">{b.address}</p>
          ) : (
            <p className="biz-value biz-value--none">Not published in the sources we have.</p>
          )}
          {!onStreet && (
            <span className="biz-src">Off the stretch of Beach Road modelled here, so there is no frontage to walk up to.</span>
          )}
        </Field>

        {!menu && !order && !site && (
          <p className="biz-missing biz-missing--inline">No menu or ordering page is published for this shop.</p>
        )}

        <a className="pp-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          {b.source ? `${b.source} · ` : ''}
          {b.checked ? `checked ${b.checked} · ` : ''}
          fields the source did not publish stay empty · map data © OpenStreetMap contributors
        </a>
        {more && <span className="biz-more" aria-hidden="true" />}
      </div>
    </aside>
  )
}

/** A shopfront the dataset has no row for: the board's own words, and an honest "not listed". */
function Signboard({ name, category, unplaced, onClose }: { name: string; category: string; unplaced?: boolean; onClose: () => void }) {
  const minH = useGame((s) => s.businessMinH)
  return (
    <aside className="pp biz" style={{ ['--accent' as string]: 'var(--saffron)', minHeight: minH || undefined }}>
      <div className="pp-inner">
        <div className="pp-top">
          <span className="pp-tag">ON THE SIGNBOARD</span>
          <button className="pp-close" onClick={onClose} aria-label="Close business">
            <span className="keycap">ESC</span>
          </button>
        </div>
        <h2 className="pp-name biz-name">{name}</h2>
        <div className="pp-role biz-role">{category}</div>
        <section className="pp-section">
          <h3>{unplaced ? 'NOT ON THE MAP YET' : 'NO LISTING YET'}</h3>
          <p>
            {unplaced
              ? 'This place was confirmed for the area by research, but it has no coordinates, so there is no frontage to walk to and no pin to put on the map. It is listed so the directory is complete, not so you can visit it from here.'
              : 'The name is the one on this shop’s board in OpenStreetMap. No phone, menu or opening hours have been checked for it, so there is nothing to call from here and nothing is guessed to fill the gap.'}
          </p>
        </section>
        <a className="pp-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          shopfront and name from OpenStreetMap, ODbL · no other field checked
        </a>
      </div>
    </aside>
  )
}

/**
 * In-scene business panel (task: tap a building, see what it is).
 *
 *  · walking past a shop raises a one-line prompt naming it
 *  · tapping the shopfront (or E, or a click under the crosshair) opens the panel
 *  · the panel offers CALL only when a number is published, MENU/ORDER only when a menu or
 *    order page is published, and says so in words when a field is missing
 *
 * Cost to the scene: one interval reading a few hundred coordinates, and a fetch that runs
 * after the scene is ready. No per-frame work, no per-mesh event handlers.
 */
export function BusinessPanel() {
  const phase = useGame((s) => s.phase)
  const business = useGame((s) => s.business)
  // A landmark card in the same corner owns it: the shop prompt under a card names a second place.
  const landmarkCardOpen = useGame((s) => s.landmarkCardOpen)
  const paused = useGame((s) => s.paused)
  const focusId = useGame((s) => s.focusId)
  const openId = useGame((s) => s.openId)
  const searchOpen = useGame((s) => s.searchOpen)
  const statusOpen = useGame((s) => s.statusOpen)
  const nearPortal = useGame((s) => s.nearPortal)
  const portalOpen = useGame((s) => s.portalOpen)
  const travel = useGame((s) => s.travel)
  const district = useGame((s) => s.district)
  const [near, setNear] = useState<{ name: string; category: string; id?: string; sign?: string } | null>(null)
  const [, setLoaded] = useState(0)
  // A shop card is an approach prompt, not an entry banner. It waits until the visitor has
  // actually moved: on the first frame it sat over the movement control and the BECOME VISIBLE
  // pill, so the first thing anyone saw was a card in the way of the controls.
  const entryRef = useRef<{ x: number; z: number } | null>(null)
  const movedRef = useRef(false)

  // load after the scene is up, never in front of it
  useEffect(() => {
    const start = () => {
      loadBusinesses().then(() => setLoaded((n) => n + 1))
      loadPlots()
    }
    // requestIdleCallback must be called on window, not on a copy of the function
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
    const id = ric ? ric.call(window, start) : window.setTimeout(start, 1200)
    return () => {
      if (!ric) window.clearTimeout(id as number)
    }
  }, [])

  // what shop is in front of you, if any
  useEffect(() => {
    if (phase !== 'play') return
    const t = setInterval(() => {
      const g = useGame.getState()
      if (g.phase !== 'play' || g.paused || g.openId || g.searchOpen || g.statusOpen || g.portalOpen || g.travel) {
        setNear(null)
        return
      }
      // where you are: the player body when there is one, else the camera itself, so a shop
      // still names itself in a session where the body has not been spawned (guest entry)
      const at = player.pos ?? camRef.current?.position
      if (!at) return
      const x = at.x
      const z = at.z
      if (!entryRef.current) entryRef.current = { x, z }
      if (!movedRef.current) {
        const e = entryRef.current
        if (Math.hypot(x - e.x, z - e.z) > 1.2) movedRef.current = true
      }
      // QA: the approach gate and where it thinks the body is, readable even while the gate is
      // still closed, so "the card is missing" is one line instead of a guess from a screenshot.
      if (typeof window !== 'undefined') {
        ;(window as unknown as { __nearState?: unknown }).__nearState = {
          moved: movedRef.current,
          at: [Math.round(x * 10) / 10, Math.round(z * 10) / 10],
          entry: entryRef.current,
        }
      }
      if (!movedRef.current) {
        setNear(null)
        return
      }
      // The building first, then its row. The other way round, the prompt read whichever row sat
      // nearest the player and named a shop across the road while the card and the tap both
      // resolved the building in front of them: two answers to "which shop is this".
      const p = nearestPlot(x, z, 26)
      const row = p ? businessNearPlot(p) : null
      if (p) {
        setNear(row ? { name: row.name, category: row.category, id: row.id } : { name: p.name, category: p.category, sign: p.name })
      } else {
        const b = nearestBusiness(x, z, SHOP_IN_FRONT_MAX)
        if (b) setNear({ name: b.name, category: b.category, id: b.id })
        else setNear(null)
      }
    }, 500)
    return () => clearInterval(t)
  }, [phase])

  // tap / click in the world opens the shop under the finger
  useEffect(() => {
    if (phase !== 'play') return
    let downAt = 0
    let downX = 0
    let downY = 0
    const open = (hit: ReturnType<typeof tapAt>) => {
      if (!hit) return
      const g = useGame.getState()
      if (g.openId) return // a person was tapped: their panel wins
      if (hit.kind === 'business') g.openBusiness({ id: hit.business.id })
      else g.openBusiness({ sign: hit.name, category: hit.category })
    }
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      downAt = performance.now()
      downX = e.clientX
      downY = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return
      if (!downAt || performance.now() - downAt > 320) return
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 12) return
      const g = useGame.getState()
      const el = e.target as HTMLElement | null
      if (el && el.closest('.pp, .hud, .biz-prompt, .np')) return
      // A tap on the world closes an open card instead of being swallowed by it.
      if (g.business) {
        g.closeBusiness()
        return
      }
      if (g.phase !== 'play' || g.paused || g.searchOpen || g.statusOpen || g.portalOpen || g.travel) return
      open(tapAt(e.clientX, e.clientY))
    }
    const click = (e: MouseEvent) => {
      if (isTouch) return
      const g = useGame.getState()
      const el = e.target as HTMLElement | null
      // A click on the world while a card is open closes it, the way every panel of this kind does.
      if (g.business && el && el.tagName === 'CANVAS') {
        g.closeBusiness()
        return
      }
      if (g.phase !== 'play' || g.paused || g.business || g.searchOpen || g.statusOpen || g.portalOpen || g.travel) return
      if (!el || el.tagName !== 'CANVAS') return
      // with the mouse locked the crosshair is the pointer, so a click asks about the centre
      const cx = document.pointerLockElement ? window.innerWidth / 2 : e.clientX
      const cy = document.pointerLockElement ? window.innerHeight / 2 : e.clientY
      open(tapAt(cx, cy))
    }
    window.addEventListener('pointerdown', down)
    window.addEventListener('pointerup', up)
    window.addEventListener('click', click)
    return () => {
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('click', click)
    }
  }, [phase])

  // E, the same key the landmark panels use, but never over a landmark's own prompt
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = useGame.getState()
      if (g.phase !== 'play' || isTyping(e) || e.repeat) return
      // Escape closes the card before anything else looks at it, and it does so even if the game
      // is paused: a shop card that cannot be dismissed is worse than one that opened wrongly.
      if (e.code === 'Escape') {
        if (g.business) g.closeBusiness()
        return
      }
      if (g.paused) return
      if (e.code !== 'KeyE' || !near) return
      if (g.business || g.openId || g.focusId || g.nearPortal || g.searchOpen || g.statusOpen || g.portalOpen || g.travel) return
      const lm = (window as unknown as { __lm?: { near?: string | null } }).__lm
      if (lm?.near) return // a landmark is closer: it owns E here
      g.openBusiness(near.id ? { id: near.id } : { sign: near.sign, category: near.category })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [near])

  const row = business?.id ? businessById(business.id) : null
  // The chip names whatever card is open; cleared when the shop card closes.
  useEffect(() => {
    useGame.getState().setCardPlace(business ? (row?.name ?? business.sign ?? 'Shop') : null)
  }, [business, row])

  // QA hooks, the same shape the landmark pass exposes: ?biz=1 is not needed, they are read-only
  useEffect(() => {
    ;(window as unknown as { __biz?: unknown }).__biz = {
      near: near?.name ?? null,
      district,
      frame: frameOffset,
      rows: () => businesses().map((b) => ({ id: b.id, name: b.name, phone: !!b.phone, menu: !!b.menuUrl })),
      open: (id: string) => {
        const b = businessById(id)
        if (b) useGame.getState().openBusiness({ id: b.id })
      },
      close: () => useGame.getState().closeBusiness(),
      /** stand 9 m off a row, facing it: for scripted screenshots only */
      goto: (id: string) => {
        const b = businessById(id)
        if (!b || !player.pos) return false
        const px = b.x + 9
        const pz = b.z + 9
        player.pos.set(px, 0, pz)
        // the camera looks along -(sin yaw, cos yaw): facing the row is the negated offset
        look.yaw = Math.atan2(-(b.x - px), -(b.z - pz))
        look.pitch = 0.04
        return true
      },
      /** QA: is the hit test's camera wired, and what does a tap at this point find? */
      cam: () => !!camRef.current,
      /** QA: where the camera is and which way it faces, so "the card moved me" is a measurement
          rather than an impression. Read before opening a card and again after closing it. */
      view: () => {
        const c = camRef.current
        if (!c) return null
        // The direction is the camera's own -Z axis in world space, taken from the world matrix. The
        // local Euler angles are not the look angles: this camera sits under a parent that carries
        // the yaw, so rotation.x reads about -3.127 even when the pitch is 0.04.
        const e = c.matrixWorld.elements
        return {
          x: +c.position.x.toFixed(3),
          y: +c.position.y.toFixed(3),
          z: +c.position.z.toFixed(3),
          yaw: +c.rotation.y.toFixed(4),
          pitch: +c.rotation.x.toFixed(4),
          dir: [-e[8], -e[9], -e[10]].map((v) => +v.toFixed(4)),
        }
      },
      tap: (x: number, y: number) => {
        const hit = tapAt(x, y)
        if (!hit) return null
        return hit.kind === 'business' ? { kind: 'business', id: hit.business.id, name: hit.business.name } : { kind: 'sign', name: hit.name, category: hit.category }
      },
    }
  }, [near, district])

  if (phase !== 'play') return null

  const busy = !!openId || searchOpen || statusOpen || nearPortal || portalOpen || !!travel || paused
  const showPrompt = near && !business && !busy && !landmarkCardOpen

  return (
    <>
      {showPrompt && (
        <button
          className="prompt prompt--biz slant biz-prompt"
          onClick={() => {
            // QA: what the prompt itself resolved, so a card that disagrees with its own label can
            // be read off one line instead of argued about.
            if (typeof window !== 'undefined') {
              ;(window as unknown as { __promptLast?: unknown }).__promptLast = { name: near.name, id: near.id ?? null, sign: near.sign ?? null }
            }
            useGame.getState().openBusiness(near.id ? { id: near.id } : { sign: near.sign, category: near.category })
          }}
          aria-label={`Open ${near.name}`}
        >
          <span className="unslant prompt-body">
            <span className="prompt-name biz-prompt-name">{near.name}</span>
            <span className="prompt-role">{near.category}</span>
            <span className="prompt-action">
              <span className="keycap">{isTouch ? 'TAP' : 'E'}</span> {near.id ? 'OPEN SHOP' : 'HAVE A LOOK'}
            </span>
          </span>
        </button>
      )}
      <ViewHold />
      {business && row && <Listed b={row} onClose={() => useGame.getState().closeBusiness()} />}
      {business && !row && (
        <Signboard
          name={business.sign ?? 'Shop'}
          category={business.category ?? 'Shopfront'}
          unplaced={business.unplaced}
          onClose={() => useGame.getState().closeBusiness()}
        />
      )}
    </>
  )
}
