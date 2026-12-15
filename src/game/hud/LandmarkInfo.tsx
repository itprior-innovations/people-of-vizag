'use client'

import { useEffect, useRef, useState } from 'react'
import { player } from '../people/bodies'
import { useGame } from '../store'
import { businesses, loadPlots, plotFacingFrom } from '../businesses'
import { Action } from './BusinessPanel'
import { recordFor } from './records'
import { active } from '../districts/active'
import { isTyping } from '../player/input'
import { withBasePath } from '../districts/city/basePath'
import standsRaw from '../districts/osmkit/stands.json'

/** Landmark info panels: walk up to a landmark board, E reads about it.
    Facts are Wikipedia summaries (CC BY-SA), always marked UNVERIFIED; positions and names are OSM (ODbL). */
type Lm = { n: string; c: string; x: number; z: number; r?: number; sum?: string | null; url?: string | null; wt?: string | null; zone?: boolean; why?: string | null }
let cache: Promise<Lm[]> | null = null
// Keyed by build: the file changes with the build, and a cached copy is how a landmark kept saying
// it had no write-up after the write-up was added.
const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'
const load = () => (cache ??= fetch(withBasePath(`/landmarks.json?v=${BUILD}`)).then((r) => (r.ok ? r.json() : [])).catch(() => []))

const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
/**
 * Registry labels are the head of the mapped name, so an exact key match misses most of them:
 * the registry says KALI TEMPLE and the write-up says "Kali Temple, RK Beach". Missing the match
 * left the temple bound to the write-up file's whole-city position, 13 km from where it stands, and
 * its card then had no shop at all because nothing was near those coordinates.
 */
const loose = (a: string, b: string) => {
  const x = key(a), y = key(b)
  if (!x || !y) return false
  return x === y || (x.length >= 6 && y.length >= 6 && (x.startsWith(y) || y.startsWith(x)))
}

/**
 * Where the landmarks are, and what they are.
 *
 * Two files hold them and they measure from different origins: the district registry carries the
 * positions the world is actually drawn from (the zone's own places included, a bus bay among them),
 * while public/landmarks.json carries the write-ups in the whole-city frame. Reading positions from
 * the write-up file put every landmark 13 km from where it stands, so walking up to one never found
 * it, the shop lookup ran at coordinates nothing was near, and a place the zone built itself (the
 * bus bay, whose area tag the HUD already showed) had nothing to open at all.
 *
 * So: position and radius from the registry, words from the write-up file matched by name.
 */
function candidates(all: Lm[]): Lm[] {
  const out: Lm[] = []
  const find = (label: string) => all.find((l) => loose(l.n, label))
  const own = new Map((active.def?.places ?? []).map((l) => [key(l.label), l]))
  const put = (m: { x: number; z: number; r: number; label: string }) => {
    if (out.some((o) => loose(o.n, m.label))) return
    const w = find(m.label)
    // The write-up's own name is the one a reader should see ("Kali Temple, RK Beach"), while the
    // position and radius come from the district, which is the frame the world is drawn in.
    out.push({ n: w?.n ?? m.label, c: w?.c ?? 'Place', x: m.x, z: m.z, r: m.r, sum: w?.sum ?? null, url: w?.url ?? null, zone: !w, why: (m as { why?: string }).why ?? null })
  }
  // A landmark with a write-up can always be read; a place the zone authored can be read even
  // though nothing has been written about it yet. An OSM building with neither is scenery: it
  // still names itself in the area tag, but it does not take the E key from the shop in front of it.
  // A registry entry that carries its own `why` has already been decided to be readable, which is how
  // a place recorded from a signboard gets a card: it has no write-up and the zone did not author it,
  // so the two tests above both missed it and the card could not be opened by name at all.
  for (const m of active.def?.landmarks ?? []) if (find(m.label) || own.has(key(m.label)) || m.why) put(m)
  for (const m of own.values()) put(m)
  // A row the registry has no position for can still be asked for by name from a places row.
  for (const l of all) if (!out.some((o) => loose(o.n, l.n))) out.push(l)
  return out
}

/**
 * The shop in front of a landmark. A shopfront that only ever had a sign has no business row, and
 * that is most of them, so a business lookup alone leaves the landmark card with no second action.
 * Ask the frontage for the plot first (that is the shop you are standing in front of) and fall back
 * to a row, which covers a landmark with shops around it but no plot of its own.
 */
/**
 * Kinds of neighbour a visitor would actually walk into from a landmark: something to eat, drink or
 * buy, or a service you step inside. A temple card advertised "MATH TUITION CLASSES CUE (SCHOOL)"
 * because the pick was nearest by distance alone, which is odd at a temple and not what anybody
 * standing there is looking for. Anything not on this list is skipped rather than shown.
 */
const WANTED_NEIGHBOUR = new Set([
  'restaurant', 'cafe', 'coffee', 'fast_food', 'food_court', 'bakery', 'bar', 'ice_cream', 'juice',
  'supermarket', 'convenience', 'greengrocer', 'butcher', 'department_store', 'mall', 'shop',
  'clothes', 'pharmacy', 'bookshop', 'stationery', 'gift', 'electronics', 'mobile_phone', 'jewelry',
  'hardware', 'kiosk', 'toys', 'sports', 'pet', 'florist', 'tailor', 'laundry', 'beauty', 'spa',
  'salon', 'services', 'travel_agency', 'atm', 'guest_house', 'hostel', 'hotel', 'lodge',
])

function shopNear(x: number, z: number, r = 0): { id?: string; name: string; category: string } | null {
  // The frontage row answers "which shop faces this landmark", anchored at the landmark's road edge;
  // nearest-centre answered "which shop is closest", which was the one next door. See plotFacingFrom.
  // Nearest neighbour a visitor would want, not nearest anything: a school, an office or a tuition
  // class is not what the line is for, and when it is all there is the line is dropped.
  const wanted = (max: number, px: number, pz: number) => {
    let best: { id?: string; name: string; category: string } | null = null
    let bd = max
    for (const b of businesses()) {
      if (!WANTED_NEIGHBOUR.has((b.categoryKey ?? '').toLowerCase())) continue
      const d = Math.hypot(b.x - px, b.z - pz)
      if (d < bd) {
        bd = d
        best = { id: b.id, name: b.name, category: b.category }
      }
    }
    return best
  }
  const p = plotFacingFrom(x, z, r)
  if (p) {
    return wanted(12, p.x, p.z) ?? (WANTED_NEIGHBOUR.has(String(p.category ?? '').toLowerCase()) ? { name: p.name, category: p.category } : null)
  }
  return wanted(30, x, z)
}

/**
 * How far from a landmark its card is available.
 *
 * The prompt used a flat 10 m, and a landmark's authored stand point deliberately stands the visitor
 * back to see the thing: Kali Temple's stand is 30 m from the registry point that describes it, so at
 * the temple door nothing was "near", E did nothing, and the card opened by a places row closed on the
 * next tick. The reach is measured from the same stands table the arrival uses: how far back the stand
 * puts you, plus room to walk around it.
 */
const standKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
function reachOf(l: Lm, district: string): number {
  // Loose match, the same rule the write-ups use: the registry says KALI TEMPLE, the stand table is
  // keyed kalitemple, and the card's name is "Kali Temple, RK Beach". An exact key match found no stand
  // at all, so the reach fell back to 10 m and nothing was near at the temple's own stand.
  const table = (standsRaw as unknown as Record<string, Record<string, { x?: number; z?: number }>>)[district] ?? {}
  const k = standKey(l.n)
  const st = table[k] ?? Object.entries(table).find(([sk]) => sk.length >= 6 && (k.startsWith(sk) || sk.startsWith(k)))?.[1]
  const back = st && Number.isFinite(st.x) && Number.isFinite(st.z) ? Math.hypot((st.x as number) - l.x, (st.z as number) - l.z) : 0
  // capped: a stand that is far from its registry point should not make the card available half a
  // street away
  return Math.max(Math.min(l.r ?? 10, 10), 10, Math.min(back + 6, 40))
}

export function LandmarkInfo() {
  const phase = useGame((s) => s.phase)
  const [all, setAll] = useState<Lm[]>([])
  const [near, setNear] = useState<Lm | null>(null)
  const [open, setOpen] = useState(false)
  // One card at a time. Both cards render in the same corner, so a shop card left open behind a
  // landmark card showed a second place name half covered by the first - two places named at once,
  // and no way to tell which one the visitor had asked for. Whichever opened last owns the corner.
  const business = useGame((s) => s.business)
  const panelRef = useRef<HTMLElement | null>(null)
  // The tick below runs every 400 ms and must not take a card away from the player. A places row
  // teleports you a few metres off the landmark, which is outside the 10 m the prompt uses, so the
  // next tick found nothing near and the card closed itself about a second after it opened.
  const openRef = useRef(false)
  openRef.current = open
  // The card's own landmark: the one it describes, not whatever happens to be nearest this tick. The
  // interval is built once (deps [all]), so it cannot read `near` from its closure, and reading it from
  // a ref that updates on render made the walked-away test fire on the very tick a places row opened
  // the card - the card appeared at 300 ms and was gone by 1 s.
  const cardRef = useRef<Lm | null>(null)
  const openBase = useRef<number | null>(null)
  // An explicit close stays closed until the visitor leaves the landmark and comes back. Without this
  // the arrival's own onMoved re-set the store's landmarkOpen after the tick had consumed it, and the
  // card reopened about a second after Escape or the close button.
  const closedByUser = useRef(false)

  useEffect(() => {
    load().then(setAll)
    loadPlots()
  }, [])

  // A shop card opening takes the corner from the landmark card, immediately rather than on the next
  // tick: the tick would leave both on screen for up to 400 ms.
  useEffect(() => {
    if (!business) return
    setOpen(false)
    cardRef.current = null
    openBase.current = null
  }, [business])

  useEffect(() => {
    const t = setInterval(() => {
      // A places row asked for this landmark by name. Handled here, in the loop that already owns
      // `near`, so it cannot race the landmark list arriving: the request stays pending until the
      // list is loaded, and it is the same state the card renders from.
      const want = useGame.getState().landmarkOpen
      if (want && all.length && !closedByUser.current) {
        const cands0 = candidates(all)
        const hit = cands0.find((l) => key(l.n) === key(want)) ?? cands0.find((l) => key(l.n).length > 4 && key(l.n).startsWith(key(want)))
        // A place that has a sourced record but no landmark entry - a named building, a park, a
        // hospital - walks and then showed nothing, because this card only ever looked in the landmark
        // registry. The record is the write-up: what the place is and what happens there, with its
        // source, which is exactly what the card is for.
        const recHit = hit
          ? null
          : (() => {
              const r = recordFor(want)
              if (!r) return null
              // The card's link button is labelled WIKIPEDIA, so it only takes a source that is one: an
              // OpenStreetMap object URL behind a WIKIPEDIA label is a mislabel, not a shortcut.
              const first = (r.sources || '').split('|').map((x) => x.trim()).filter(Boolean)[0] ?? null
              const url = first && /wikipedia\.org/i.test(first) ? first : null
              // The card's own walked-away test measures from here to the player, so the point has to be
              // where the visitor actually is: a record card pinned at the world origin closed itself on
              // the next tick because the player was 500 m from 0,0.
              return {
                n: r.name,
                c: r.kind,
                x: player.pos ? player.pos.x : 0,
                z: player.pos ? player.pos.z : 0,
                r: 0,
                sum: [r.there, r.happens].filter(Boolean).join(' ') || null,
                url,
              } as Lm
            })()
        if (hit || recHit) {
          const chosen = (hit ?? recHit) as Lm
          cardRef.current = chosen
          setNear(chosen)
          setOpen(true)
          useGame.getState().setLandmarkOpen(null)
          useGame.getState().closeBusiness()
          return
        }
      }
      if (!player.pos || useGame.getState().phase !== 'play') {
        setNear(null)
        return
      }
      // An open card stays open while the visitor is still at that place, and closes when they walk
      // away. It used to stay open until the player closed it, so a card opened by a places row
      // followed them down the street: the panel went on naming Kali Temple a kilometre from the
      // temple. The radius is the prompt's own, plus a margin, so an arrival that lands a few metres
      // off its landmark does not shut the card it just opened.
      if (openRef.current) {
        const at = cardRef.current
        // Close only on a measurement, never on missing data: no card landmark or no player position
        // means "cannot tell yet", and closing on that is what killed the card a tick after it opened.
        if (at && player.pos) {
          // The baseline is the distance the arrival itself put the visitor at, so a card opened from a
          // stand point 30 m back stays open, and walking 12 m further off closes it.
          const here = Math.hypot(at.x - player.pos.x, at.z - player.pos.z)
          if (openBase.current === null) openBase.current = here
          if (here > openBase.current + 12) {
            setOpen(false)
            cardRef.current = null
            openBase.current = null
          }
        }
        return
      }
      if (!near) cardRef.current = null
      const cands = candidates(all)
      const districtNow = useGame.getState().district
      let best: Lm | null = null
      let bd = Infinity
      for (const l of cands) {
        const reach = reachOf(l, districtNow)
        const d = Math.hypot(l.x - player.pos.x, l.z - player.pos.z)
        if (d < bd && d <= reach) {
          bd = d
          best = l
        }
      }
      // leaving the landmark, or arriving at a different one, is what re-arms an explicit close
      const bestName: string | null = best ? best.n : null
      if (bestName !== (cardRef.current ? cardRef.current.n : null)) closedByUser.current = false
      setNear((prev) => (prev?.n === best?.n ? prev : best))
    }, 400)
    return () => clearInterval(t)
  }, [all])

  useEffect(() => {
    if (!near) setOpen(false)
  }, [near])

  // Escape has to close this card before it pauses the game, and the pause handler reads the store, so
  // the card's own open state has to live there too.
  useEffect(() => {
    useGame.getState().setLandmarkCardOpen(open)
    useGame.getState().setCardPlace(open ? (cardRef.current?.n ?? null) : null)
    return () => useGame.getState().setLandmarkCardOpen(false)
  }, [open])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const g = useGame.getState()
      if (g.phase !== 'play' || isTyping(e) || g.paused) return
      if (e.code === 'KeyE' && !e.repeat && near && !g.openId && !g.focusId && !g.nearPortal && !g.searchOpen && !g.statusOpen && !g.connectOpen && !g.invitesOpen && !g.profileOpen && !g.portalOpen && !g.travel && !g.business) {
        cardRef.current = near
        closedByUser.current = false
        setOpen((o) => !o)
      }
      if (e.code === 'Escape') {
        closedByUser.current = true
        g.setLandmarkOpen(null)
        setOpen(false)
      }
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

  // QA hook. `pos` is read here, not captured: a tester compared it before and after a places row
  // and saw no movement, because the value was frozen at the last time this effect ran.
  useEffect(() => {
    ;(window as unknown as { __lm?: unknown }).__lm = {
      near: near?.n ?? null,
      count: all.length,
      get pos() {
        return player.pos ? [player.pos.x, player.pos.z] : null
      },
      gates: { focusId, openId, nearPortal, searchOpen, statusOpen, paused },
    }
  }, [near, all, focusId, openId, nearPortal, searchOpen, statusOpen, paused])

  if (phase !== 'play') return null
  const shopHere = near ? shopNear(near.x ?? 0, near.z ?? 0, near.r ?? 0) : null
  // The business record for this name, whether or not a shopfront was resolved by position. Ramyun is
  // the case: its row is a signage place, so this card is what opens, and the only menu in the data
  // lives on its business record. A card that hides a link the data carries makes the link unreachable.
  const linkBiz = near ? (businesses().find((b) => key(b.name) === key(near.n)) ?? null) : null
  const showPrompt = near && !open && !business && !focusId && !openId && !nearPortal && !searchOpen && !statusOpen && !paused

  return (
    <>
      {showPrompt && (
        <button
          className="prompt prompt--person prompt--lm slant"
          onClick={() => {
            cardRef.current = near
            setOpen(true)
            useGame.getState().closeBusiness()
          }}
          aria-label={`Read about ${near.n}`}
        >
          <span className="unslant prompt-body">
            <span className="prompt-action">
              <span className="keycap">E</span> ABOUT {near.n.toUpperCase().slice(0, 26)}
            </span>
          </span>
        </button>
      )}
      {open && near && (
        <aside className="pp pp--landmark" ref={panelRef}>
          <div className="pp-inner">
            <div className="pp-top">
              <span className="pp-tag">LANDMARK</span>
              <button
                className="pp-close"
                onClick={() => {
                  closedByUser.current = true
                  useGame.getState().setLandmarkOpen(null)
                  setOpen(false)
                }}
                aria-label="Close"
              >
                <span className="keycap">ESC</span>
              </button>
            </div>
            <h2 className="pp-name">{near.n}</h2>
            <div className="pp-role">{near.c} · Visakhapatnam</div>
            <section className="pp-section">
              <h3>ABOUT</h3>
              <p>
                {near.sum ??
                  near.why ??
                  (near.zone
                    ? 'No write-up for this one yet. The district places it, and its name is the one the place goes by.'
                    : 'No write-up found for this one yet. The name and position come from OpenStreetMap.')}
              </p>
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
                    // The shop card replaces this one in the same corner. Remember how tall this was
                    // so the swap holds the panel's height instead of snapping ~100px shorter.
                    useGame.setState({ businessMinH: panelRef.current?.offsetHeight ?? 0 })
                    setOpen(false)
                    // A plot with no row opens its sign card; the panel already knows how to say
                    // that this one is a shopfront and not a listed business.
                    useGame.getState().openBusiness(shopHere.id ? { id: shopHere.id } : { sign: shopHere.name, category: shopHere.category })
                  }}
                >
                  <span className="unslant">
                    THE SHOP HERE: {shopHere.name.toUpperCase().slice(0, 24)}
                    {shopHere.category ? ` (${shopHere.category.toUpperCase()})` : ''}
                  </span>
                </button>
              )}
            </div>
            {/* Links the place's own business record carries, rendered the way the business card renders
                them: the card type decides the header, never whether a published menu, order page or
                site is reachable. */}
            {linkBiz && !linkBiz.menuUrl && !linkBiz.orderUrl && !linkBiz.website && (
              // Same sentence the business card uses, because the fact is the same: the record exists
              // and the sources published no menu, order page or site for it.
              <p className="biz-missing biz-missing--inline" style={{ marginTop: 10 }}>
                No menu or ordering page is published for this shop.
              </p>
            )}
            {(linkBiz?.menuUrl || linkBiz?.orderUrl || linkBiz?.website) && (
              <div className="biz-acts" style={{ marginTop: 10 }}>
                {linkBiz?.orderUrl && <Action icon="bag" label="ORDER" href={linkBiz.orderUrl} primary />}
                {linkBiz?.menuUrl && <Action icon="menu" label="MENU" href={linkBiz.menuUrl} primary={!linkBiz.orderUrl} />}
                {linkBiz?.website && <Action icon="globe" label="WEBSITE" href={linkBiz.website} />}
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
