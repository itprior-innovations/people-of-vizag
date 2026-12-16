'use client'

import { useEffect, useMemo, useState } from 'react'
import { isTouch } from '../device'
import { useGame } from '../store'
import places from '../districts/osmkit/places.json'
import landmarks from '../districts/osmkit/landmarks.json'
import { businesses, nearestBusiness, nearestPlot, businessNearPlot, plotDistance, plotAt, SHOP_IN_FRONT_MAX } from '../businesses'
import { allRecords, recordFor, recordLine, type VenueRecord } from './records'
import { projectLatLon } from '../geo'
import { dockLabel } from './dockLabel'
import { player } from '../people/bodies'
import { active, getDistrict, planArrival, walkable as walkableAt, sightClear, setQaRoadGate } from '../districts/active'
import standsRaw from '../districts/osmkit/stands.json'
import { ensureTile } from '../districts/tiles'
import { pendingMove } from '../player/input'
import { businessesFailure, businessesReady, loadBusinesses, loadPlots, onBusinessesSettled, plotsLoaded } from '../businesses'

/**
 * Where to stand to see a landmark that owns its ground, by row name. The district's own landmark
 * record is the first source; this table is the fallback for a row whose record reaches the handler
 * without it (the Kali Temple row did, and the arrival fell back to the shopfront bearing).
 */
type Stand = {
  x: number
  z: number
  px?: number
  pz?: number
  /** Provenance for a generated stand: the rule it was found by and the number it was judged on. */
  gen?: { rule: string; d: number; gap: number | null; build: string }
}
type StandsFile = Record<string, Record<string, Stand>> & { _unreachable?: Record<string, Record<string, string>> }
const STANDS = standsRaw as unknown as StandsFile
/** Why a row has no stand point, where that has been decided. Shown instead of a bare refusal. */
function whyUnreachable(district: string, name: string): string | null {
  return STANDS._unreachable?.[district]?.[name] ?? null
}
const standKey = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')
/** The authored stand point for a row, or null when the row has none. */
function standFor(district: string, name: string): Stand | null {
  const s = STANDS[district]?.[standKey(name)]
  return s && Number.isFinite(s.x) && Number.isFinite(s.z) ? s : null
}

/**
 * A row's stand: its own record's, when that record actually carries coordinates, else the authored
 * table. `??` was the bug - a landmark whose own stand record is present but empty shadowed the
 * table entry and the row refused with a hand-written reason while a perfectly good stand sat in the
 * file. An empty record that wins by being present is the same class of mistake as a copied rule: a
 * second source of truth quietly outranking the first.
 */
function standOf(own: Stand | null | undefined, district: string, name: string): Stand | null {
  if (own && Number.isFinite(own.x) && Number.isFinite(own.z)) return own
  return standFor(district, name)
}

/**
 * The one way a Places row moves the visitor. Every row goes through here: a shop, a landmark, a
 * research name with coordinates. The row lands on its own authored stand point or it does not
 * move at all, and either way the visitor is told which.
 *
 * The bug this exists for: the shop branch wrote `player.pos.set(biz.x + 10, 0, biz.z + 10)` and
 * called it an arrival. Ten metres diagonally from the plot, in absolute axes, unchecked, silent.
 * That put The Square at Novotel in the Bay of Bengal with no refusal notice, and HDFC Bank on a
 * plaza a hundred metres from its own door, and both looked like working rows.
 */
/**
 * Whether two business names are the same shop. The rows carry the dataset's name and the frontage
 * carries the plot's, so an exact match misses: "Ibaco" against "Ibaco, RK Beach".
 */
const sameShop = (a: string, b: string) => {
  const x = a.toLowerCase().replace(/[^a-z0-9]+/g, '')
  const y = b.toLowerCase().replace(/[^a-z0-9]+/g, '')
  return !!x && !!y && (x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))))
}

/**
 * The nearest point out from a shopfront at which a body may stand and still see the board. The
 * search starts at the fascia and walks out along the plot's road-facing normal, because the board is
 * inside the plot collider and asking planArrival from there refuses before it nudges. Six metres or
 * more: the closest accepted point is against the glass and gives a frame of windows with the board
 * above the top edge, and a shopfront is read from across the footpath.
 */
function boardStand(bd: { x: number; z: number; nx: number; nz: number }, name?: string): { x: number; z: number } | null {
  // The sight test asks the scene, not the collider list: a canopy, a stair or a sign bracket has no
  // collider and still blocks the board. Where the hook is not mounted yet the collider rules alone
  // decide, exactly as before.
  const sight = (window as unknown as { __sightClear?: (a: number, b: number, c: number, d: number, e: number, f: number) => boolean })
    .__sightClear
  let fallback: { x: number; z: number } | null = null
  let far: { x: number; z: number } | null = null
  for (let back = 2; back <= 30; back += 1) {
    const sx = bd.x + bd.nx * back
    const sz = bd.z + bd.nz * back
    const a = planArrival(sx, sz, bd.x, bd.z, 0)
    if (!a.ok) continue
    far = { x: sx, z: sz }
    // Six metres or more, and the board must actually be visible from there: that second half is the
    // test the collider rules cannot make.
    if (back >= 6 && (!sight || sight(sx, 1.65, sz, bd.x, 4.22, bd.z))) return { x: sx, z: sz }
    fallback ??= { x: sx, z: sz }
  }
  // No stand with a clear view: take the furthest the rules accept, so the camera is at least out
  // from under a canopy, and record it so the fallback is visible rather than silent.
  // Recorded by name, once per row. The walkable count runs this on every render, so a bare push
  // counted renders rather than rows and would have read as a far bigger problem than it is.
  if (typeof window !== 'undefined' && sight && name) {
    const w = window as unknown as { __sightFail?: string[] }
    const list = (w.__sightFail ??= [])
    if (!list.includes(name)) list.push(name)
  }
  return far ?? fallback
}

function refuse(row: string, reason: string) {
  console.info('[arrive] refused', row, reason)
  if (typeof window !== 'undefined') {
    ;(window as unknown as { __placesRefused?: unknown }).__placesRefused = { row, reason, at: Date.now() }
  }
}


type ArriveResult = { ok: true } | { ok: false; reason: string }
type ArriveCheck = { ok: true; x: number; z: number } | { ok: false; reason: string }

/**
 * Whether an arrival would be accepted, without moving anybody.
 *
 * The click, the dock's count and the row probe all read this one function. They did not: the count
 * ran its own lighter copy of the rules (a stand point that is clear ground) and so promised 48 walks
 * where the click delivered 47, and a client clicking the rows found ten refusals in a row.
 */
function checkArrival(row: string, stand: Stand | null, look: Stand, own?: string, lookY?: number): ArriveCheck {
  // A row with no stand point never gets the ground message. The two are different facts about
  // different problems: no stand is missing data, bad ground is a bad stand. A stand carrying no
  // finite coordinates is missing data too, and it used to fall through to planArrival and come back
  // as "the stand point for that place is not clear ground", which sends whoever reads it to look at
  // the ground instead of at the table.
  if (!stand || !Number.isFinite(stand.x) || !Number.isFinite(stand.z)) {
    // Where somebody has already worked out why, say that instead of the bare refusal: "no stand
    // point" is true but useless, "its only known coordinate is 83 m from Beach Road" is an answer.
    const why = whyUnreachable(useGame.getState().district, row) ?? 'no stand point authored for this place'
    return { ok: false, reason: why }
  }
  // Zero nudge: the stand point is exact, or the row refuses. "Nearest clear point within six
  // metres" is satisfied by any pavement near the aim, which is how a bank landed on a plaza.
  const a = planArrival(stand.x, stand.z, look.x, look.z, 0)
  if (!a.ok) return { ok: false, reason: a.reason }
  // The shop in front of the stand has to be the row's own shop. Ibaco's only reachable vantage on the
  // side street faces Shubham Cafe's frontage, and a landing at the wrong shop is a wall landing with a
  // name on it: the frame shows SHUBHAM CAFE while the row says Ibaco.
  if (own) {
    // The rule, stated once: a stand is valid when the place is visible from it and no other
    // business's frontage is nearer to it than the place is.
    //
    // This replaces a test that resolved the shop in front through the nearest plot and refused when
    // that shop was not the row's own. That test skipped itself wherever nothing resolved in front, so
    // 17 of 33 generated candidates passed it vacuously, and it demanded a frontage that open ground
    // on a beach road does not have. A rule that refuses correct answers to protect against a case
    // that cannot happen there is a rule against a premise.
    //
    // What it actually protects against is the confusing case: standing where another shop is nearer
    // than the one you asked for. On an empty stretch nothing is nearer than the place, so it passes,
    // which is correct.
    // Nearest means nearest frontage, not nearest centre. A shop's centre is a fact about the
    // building's size, so comparing centroids refused 14 correct stands in front of their own shop:
    // on a wide building a neighbour's centre is nearer to the stand than the building's own centre.
    // Both sides are measured the same way here - to the plot's footprint, or to the point when the
    // shop occupies no plot.
    const ownPlot = plotAt(look.x, look.z, 12)
    const dPlace = ownPlot ? plotDistance(ownPlot, stand.x, stand.z) : Math.hypot(stand.x - look.x, stand.z - look.z)
    for (const b of businesses()) {
      if (sameShop(b.name, own)) continue
      const bp = plotAt(b.x, b.z, 12)
      // A tenant inside the place's own building shares its frontage: the building is the place's, and
      // a shop on the ground floor of it is not "another business's frontage nearer than the place".
      // Madras Filter Coffee is the case - the plot in front carries its own name, and the shop that
      // resolves inside that plot is Ramyun, which refused a correct stand.
      if (bp && ownPlot && bp.x === ownPlot.x && bp.z === ownPlot.z) continue
      const d = bp ? plotDistance(bp, stand.x, stand.z) : Math.hypot(b.x - stand.x, b.z - stand.z)
      if (d < dPlace - 0.01) {
        return {
          ok: false,
          reason: `${b.name} is ${d.toFixed(1)} m from that stand point and ${own} is ${dPlace.toFixed(1)} m`,
        }
      }
    }
  }
  let px = a.x
  let pz = a.z
  // A stand inside the awning line puts a flat soffit across the top half of the frame and squeezes
  // the shop into the bottom, which is what the Sonar Bangla landing did at 175 m. A shop is read
  // from across the footpath, so a stand closer than this is pushed straight back along its own
  // bearing until the arrival rules accept the further point. Never sideways, and never invented:
  // if nothing further out is accepted, the original stand is kept.
  const SHOP_MIN_VIEW = 11
  const seen = Math.hypot(look.x - px, look.z - pz)
  if ((lookY !== undefined || own) && seen > 0.5 && seen < SHOP_MIN_VIEW) {
    const ux = (px - look.x) / seen
    const uz = (pz - look.z) / seen
    for (let d = SHOP_MIN_VIEW; d <= SHOP_MIN_VIEW + 12; d += 0.5) {
      const b = planArrival(look.x + ux * d, look.z + uz * d, look.x, look.z, 0)
      if (b.ok) {
        px = b.x
        pz = b.z
        break
      }
    }
  }
  return { ok: true, x: px, z: pz }
}

function arrive(o: { row: string; stand: Stand | null; look: Stand; onMoved?: () => void; own?: string; lookY?: number }): ArriveResult {
  const toast = (msg: string) => useGame.getState().showToast(msg, 'bad')
  if (!player.pos) return { ok: false, reason: 'the visitor is not on the ground yet' }
  const c = checkArrival(o.row, o.stand, o.look, o.own, o.lookY)
  if (!c.ok) {
    refuse(o.row, c.reason)
    toast(`Cannot stand at ${o.row}: ${c.reason}`)
    return { ok: false, reason: c.reason }
  }
  const px = c.x
  const pz = c.z
  if (typeof window !== 'undefined') {
    ;(window as unknown as { __placesLast?: unknown }).__placesLast = {
      row: o.row,
      stand: o.stand ? [+o.stand.x.toFixed(1), +o.stand.z.toFixed(1)] : null,
      landmark: [+o.look.x.toFixed(1), +o.look.z.toFixed(1)],
      snapped: [+px.toFixed(1), +pz.toFixed(1)],
      ok: true,
      runs: (((window as unknown as { __placesRuns?: number }).__placesRuns ?? 0) + 1),
    }
    ;(window as unknown as { __placesRuns?: number }).__placesRuns =
      ((window as unknown as { __placesRuns?: number }).__placesRuns ?? 0) + 1
  }
  // The frame loop owns the body; ask it to move rather than writing the vector the physics is
  // about to run collision against. And do not ask until the ground under the destination is in
  // hand: a streamed tile that arrives after the move leaves the visitor standing on nothing.
  void ensureTile(px, pz).then(() => {
    pendingMove.on = true
    pendingMove.x = px
    pendingMove.z = pz
    // Facing a target: measured against the frame, not derived. `?pose` adds half a turn to the
    // look yaw before the camera uses it, so the arrival needs the same half turn; the negated
    // form here aimed the visitor at the sea with the temple behind him.
    pendingMove.yaw = Math.atan2(o.look.x - px, o.look.z - pz)
    // A board is 4.22 m up: a flat 0.1 rad pitch puts it above the top of the frame, so look at the
    // thing being arrived at, from eye height 1.65 m over the ground distance.
    const ground = Math.hypot(o.look.x - px, o.look.z - pz)
    pendingMove.pitch =
      o.lookY !== undefined && ground > 0.5 ? Math.max(-0.4, Math.min(0.5, Math.atan2(o.lookY - 1.65, ground))) : 0.1
  })
  o.onMoved?.()
  return { ok: true }
}

/** Names of places that research CONFIRMED for this area. Names only: no pins, because the research has no coordinates. */
// QA: ?qa=1 turns build metrics back on in the HUD (the walkable fraction among them).
const QA = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('qa')

export function Places() {
  // QA: counts React renders, so a claim about what re-renders can be measured rather than argued.
  if (typeof window !== 'undefined') (window as unknown as { __renders?: number }).__renders = ((window as unknown as { __renders?: number }).__renders ?? 0) + 1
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
      // Wait for the frontage as well as the scene: a click before loadPlots() lands on the
      // "not on the map" row for a shop that is on the map, which is not the path a visitor takes.
      if (!plotsLoaded()) {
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
  const listRaw = (places as Record<string, { n: string; w: boolean; c?: string }[]>)[district]
  const list = listRaw ?? []
  const lm = (landmarks as Record<string, string[]>)[district] ?? []
  // Under pointer lock a click never reaches the HUD, so the panel needs a key of its own.
  // The shop rows resolve through businesses(), which is empty until loadPlots() has imported the
  // frontage. Without a re-render after that lands, the dock counted whatever was loaded at the first
  // paint, so the same build showed "1 on the map" and "15 on the map" depending on timing.
  const [, bump] = useState(0)
  const [loaded, setLoaded] = useState(() => plotsLoaded() && businessesReady())
  const [bizFailed, setBizFailed] = useState(() => businessesFailure() === 'network')
  // A failed load used to be a dead end: the dock said PLACES DATA FAILED and the only way forward was
  // to reload the whole page blind. This retries the same fetch, with the label saying it is trying.
  const [retrying, setRetrying] = useState(false)
  const retryPlaces = () => {
    if (retrying) return
    setRetrying(true)
    void loadBusinesses().then(() => {
      setRetrying(false)
      setBizFailed(businessesFailure() === 'network')
      bump((v) => v + 1)
    })
  }
  // A refusal has to stay on screen where the row is. The toast is three seconds and the visitor is
  // looking at the panel; a refusal nobody reads is worse than the wrong arrival it replaced.
  const [refusal, setRefusal] = useState<{ row: string; why: string } | null>(null)
  // 105 names is a list you scroll, not one you read: a search field is the difference between
  // finding the shop you are standing outside and giving up.
  const [q, setQ] = useState('')
  // The mission card floats over the same corner the list occupies, and it was covering the one label
  // that explains a listed place: "LISTED ONLY" sat behind the walk card, so a place with no marker
  // read as a place that failed to load. The card yields while the list is open - a visitor reading
  // the list is not reading the mission prompt.
  useEffect(() => {
    const root = document.documentElement
    if (open) root.dataset.placesOpen = '1'
    else delete root.dataset.placesOpen
    return () => {
      delete root.dataset.placesOpen
    }
  }, [open])
  useEffect(() => {
    loadPlots().then(() => {
      // the rows are only final once the business list has settled too: plots alone gave "1 on the map"
      setLoaded(plotsLoaded() && businessesReady())
      bump((v) => v + 1)
    })
    // The rows resolve their stand through businesses(), which is a separate load from the plots and
    // lands later on a cold profile. Without this the panel built its rows while the business list was
    // still empty, every shop match failed, and only the landmark-matched row kept a stand: the same
    // build read "50 named, 1 on the map" or "15" depending on which fetch won.
    loadBusinesses().then(() => bump((v) => v + 1))
    // ...and listen as well, because the rows can land from a load this panel did not start, and a
    // failed load never used to announce itself at all: the dock sat at "1 on the map" for the whole
    // visit with no way to tell that from a street that only has one place on it.
    const off = onBusinessesSettled(() => {
      setLoaded(plotsLoaded() && businessesReady())
      setBizFailed(businessesFailure() === 'network')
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
      off()
      window.removeEventListener('keydown', onKey, true)
    }
  }, [])
  // The dock must always speak. It used to return null when the district had no rows, so on a slow
  // box the panel simply was not there: no count, no failure, nothing, which reads as a broken build
  // rather than as a known state. Now it renders with words in every case.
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
    lm?: { x: number; z: number; r: number; stand?: { x: number; z: number }; sig?: boolean }
    /** A board on a shopfront: the point on the shop's own face that an arrival aims at. */
    bd?: { x: number; z: number; nx: number; nz: number }
    /** The sourced venue record for this name, when one exists. */
    rec?: VenueRecord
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
  // A record that publishes a coordinate for the named place is a position, and a row with no position
  // was the only thing keeping 13 of these places off the map. This is not a derivation: the numbers are
  // the source's own point, converted by the district's own projection (x east, z south, origin
  // 17.7135 N 83.3235 E) - the same transform every other coordinate in this build went through.
  const recordPos = (rec: VenueRecord | null | undefined) => {
    if (!rec) return null
    const lat = Number(rec.lat)
    const lon = Number(rec.lon)
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
    return projectLatLon(lat, lon)
  }
  const rows: Row[] = []
  for (const p of list) {
    // A board-only name is a place: its signage record carries the position the sign was recorded at,
    // so the row can be walked to and probed. `sig` keeps the provenance with it, because a position
    // read off a sign is not a verified business record and the card must be able to say so.
    const biz = bizByKey(p.n)
    const mark = findMark(p.n)
    const sx = (p as { x?: number }).x
    const sz = (p as { z?: number }).z
    const sig = (p as { src?: string }).src === 'signage'
    // A signage record outranks the name match. The row is then the place the sign records, at the
    // point the sign was read, and its card is the landmark card, which is the one that says where the
    // position came from. Letting the business row win sent the click down the shop branch: it aimed at
    // a different point, applied the right-shop rule against a stand 36 m from the sign, and would have
    // opened a business card with no verified business record behind it.
    const at = sig && Number.isFinite(sx) && Number.isFinite(sz) ? { x: sx as number, z: sz as number, r: 6, sig: true } : biz ? undefined : mark ? { x: mark.x, z: mark.z, r: mark.r, stand: mark.stand, sig: false } : undefined
    // The row is the signage place, but the right-shop rule still applies to it: a stand that lands in
    // front of a different shop shows that shop's name while the card says this one. Keeping the rule
    // is what makes a refusal mean "no stand faces this sign yet" instead of hiding it.
    // A record can refuse a marker even when a footprint exists: the footprint of a hotel is not the
    // position of a cafe inside it, and a place named on a way is not a place named inside it. The
    // record says which, and the row follows it - no position means no marker and no stand.
    const recP = recordFor(p.n)
    const demoted = recP?.marker === 'listed only'
    const rpP = at ? null : recordPos(recP)
    rows.push({
      n: p.n,
      c: p.c,
      biz: demoted || at ? undefined : biz,
      lm: demoted ? undefined : at ?? (rpP ? { x: rpP.x, z: rpP.z, r: 6 } : undefined),
      rec: recP ?? undefined,
    })
  }
  for (const n of lm) {
    const at = findMark(n)
    const recN = recordFor(n)
    const rp = at ? null : recordPos(recN)
    rows.push({
      n,
      lm: at ? { x: at.x, z: at.z, r: at.r, stand: at.stand } : rp ? { x: rp.x, z: rp.z, r: 6 } : undefined,
      rec: recN ?? undefined,
    })
  }
  // Boards are places too. A shop whose name a visitor can read is a shop they expect to walk to, and
  // until now no board was an arrival target: the row was decoration. A board already represented by a
  // named row is skipped, so a shop cannot appear twice under two spellings.
  for (const b of getDistrict(district).boards ?? []) {
    const k = key(b.label)
    if (!k) continue
    const dup = rows.some((r) => {
      const rk = key(r.n)
      return rk === k || (rk.length > 4 && k.length > 4 && (rk.startsWith(k) || k.startsWith(rk)))
    })
    if (dup) continue
    rows.push({ n: b.label, bd: { x: b.x, z: b.z, nx: b.nx, nz: b.nz }, rec: recordFor(b.label) ?? undefined })
  }
  // One row per place. A name that research confirmed and the landmark registry also carries used to
  // arrive twice: once from the list, once from the landmark loop, so the dock counted the same place
  // twice and refused it twice. Seven names were doing that (Payila Classic Avenue, Rukmini Sameta
  // Pushparanga Kalyana Mandapam, Swagruha Coral, Vishwapriya Function Hall, Sagar Vihar, Siri
  // Vinayagar, Aqua Sports Complex).
  //
  // Which one survives is a data question, not an order question: a board on the shop's own face beats
  // a dataset record with a position, which beats a position read off a sign, which beats a landmark
  // centroid. The survivor is the row with the best evidence of where the door is, because that is what
  // an arrival needs and what the card has to be able to defend.
  const rowRank = (r: Row) => (r.bd ? 4 : r.biz ? 3 : r.lm?.sig ? 2 : r.lm ? 1 : 0)
  // Equality was the wrong test: a place arrives as "BEING FITNESS" on a board and "BEING FITNESS
  // UNISEX GYM" in the dataset, and both survived because the strings differ. Fold on containment
  // instead - the name with a generic tail a business carries stripped off. The tails are the words
  // that say what a place IS rather than which place it is, and the list is deliberately short: a word
  // that could distinguish two real places must never appear here.
  const GENERIC_TAIL = ['unisexgym', 'unisex', 'gym', 'beachroad', 'branch', 'the']
  const foldKey = (v: string) => {
    let k = key(v)
    if (k.startsWith('the')) k = k.slice(3)
    let changed = true
    while (changed) {
      changed = false
      for (const t of GENERIC_TAIL) {
        if (k.length > t.length + 3 && k.endsWith(t)) {
          k = k.slice(0, -t.length)
          changed = true
        }
      }
    }
    return k
  }
  const best = new Map<string, Row>()
  for (const r of rows) {
    const k = foldKey(r.n)
    const have = best.get(k)
    if (!have) best.set(k, r)
    else if (rowRank(r) > rowRank(have)) best.set(k, r)
  }
  if (best.size !== rows.length) {
    const folded: Row[] = []
    const kept = new Set<string>()
    for (const r of rows) {
      const k = foldKey(r.n)
      if (kept.has(k)) continue
      kept.add(k)
      folded.push(best.get(k) as Row)
    }
    rows.length = 0
    rows.push(...folded)
  }
  // Every sourced record is a row. The thirty records for names that had none are attached here, so a
  // record cannot exist in the data and be invisible in the list: a name the panel never showed was a
  // name a visitor could not find, whatever the file said. A record with no published coordinate lands
  // in the unplaced branch, which has no marker, no stand, and says why.
  {
    const known = new Set(rows.map((r) => key(r.n)))
    for (const rec of allRecords()) {
      if (known.has(key(rec.name))) continue
      // The record itself decides this: one of the thirty has no verified coordinate AND no place in
      // the panel, and adding it back would undo a sourced decision with a rule about coverage.
      if (/panel out/i.test(rec.verdict)) continue
      const rp = recordPos(rec)
      rows.push({ n: rec.name, c: rec.kind, rec, lm: rp && !/panel out/i.test(rec.verdict) ? { x: rp.x, z: rp.z, r: 6 } : undefined })
    }
  }
  // One lookup, one answer. The row probe and the arrival hook read the same rows, so they resolve a
  // name the same way: exact name, then letters-and-digits, then the folded key. Two copies of this is
  // how the probe reported a board row with a position while the hook reported the same name as having
  // no position at all.
  const findRow = (name: string) =>
    rows.find((q) => q.n === name) ??
    rows.find((q) => key(q.n) === key(name)) ??
    rows.find((q) => foldKey(q.n) === foldKey(name))
  // Where a row's arrival aims. A board carries the point on the shop's own face; a dataset row its
  // position; a landmark its centre. Every reader uses this, so a row that has a position has one
  // wherever it is asked about.
  // The row's own position. A researched name with no frontage still has one when the stands table
  // carries its OSM point, and the count has always used that - so the tap path uses it too. Two
  // lookups that answered differently for the same row is what made the dock say 43 while seven of
  // those rows refused the arrival ("the row has no position").
  const rowLook = (r: Row) => {
    if (r.bd) return { x: r.bd.x, z: r.bd.z }
    if (r.biz) return { x: r.biz.x, z: r.biz.z }
    if (r.lm) return { x: r.lm.x, z: r.lm.z }
    const st = standFor(district, r.n)
    if (st && Number.isFinite(st.px) && Number.isFinite(st.pz)) return { x: st.px as number, z: st.pz as number }
    return null
  }
  const arrivalByName = (rowName: string, x: number, z: number) => {
    const r = findRow(rowName)
    if (!r) return { ok: false, reason: 'no such row' }
    const look = rowLook(r)
    if (!look) return { ok: false, reason: 'the row has no position', row: r.n }
    return { ...checkArrival(r.n, { x, z }, look, r.n), row: r.n }
  }

  // Landmarks first, then every other resolvable row, then the names that research confirmed but
  // the model cannot place. The landmark flag is data on the place, so this ordering generalises to
  // any city that marks its own.
  const isLandmark = (n: string) => !!findMark(n) && !!marks.find((m) => key(m.label) === key(n) || (key(m.label).length > 4 && (key(n).startsWith(key(m.label)) || key(m.label).startsWith(key(n)))))?.landmark
  rows.sort(
    (a, b) =>
      Number(isLandmark(b.n)) - Number(isLandmark(a.n)) ||
      Number(!!b.biz || !!b.lm) - Number(!!a.biz || !!a.lm),
  )
  // One test, four branches, exactly the branches the row list clicks: a board row asks for a stand
  // with a clear line to its board, a shop row asks the arrival from its stand point, a landmark row
  // from the landmark's own stand or the authored table, and a researched name with no frontage walks
  // only if the stands table carries its OSM position and the arrival accepts it. The dock's number,
  // the row probe and the row's own "unplaced" tag all read this. Three copies of these rules is how
  // the label came to promise a walk that the click refused.
  // One answer, carrying its reason: the dock counts it, the probe prints it, and the refusal a
  // visitor sees comes from the same call. The probe used to print the hand-written whyUnreachable
  // note instead, so a row refused by the live rule showed a note about something else.
  const rowWalks = (r: (typeof rows)[number]): { ok: boolean; reason: string | null } => {
    // A board row is counted by the arrival at its board stand, not by the existence of one: the
    // existence test is what counted four rows that a tap refused.
    if (r.bd) {
      const bs = boardStand(r.bd, r.n)
      const c = bs ? checkArrival(r.n, bs, { x: r.bd.x, z: r.bd.z }, r.n) : { ok: false as const, reason: 'no board stand' }
      return c.ok ? { ok: true, reason: null } : { ok: false, reason: c.reason }
    }
    const c = r.biz
      ? checkArrival(r.n, standFor(district, r.n), { x: r.biz.x, z: r.biz.z }, r.n)
      : r.lm
        ? checkArrival(r.n, standOf(r.lm.stand, district, r.n), { x: r.lm.x, z: r.lm.z }, r.lm.sig ? r.n : undefined)
        : (() => {
            const st = standFor(district, r.n)
            if (!st || !Number.isFinite(st.px) || !Number.isFinite(st.pz)) return { ok: false as const, reason: 'no stand point with a place position in the table' }
            return checkArrival(r.n, st, { x: st.px as number, z: st.pz as number })
          })()
    return c.ok ? { ok: true, reason: null } : { ok: false, reason: c.reason }
  }
  // Once per render pass, not three times: the count, the row tag and the probe all ask the same
  // question, and the board rows in it raycast the scene. Three passes was what made the page stop
  // reaching ready after the rules were unified.
  // Recomputed once when the shipped verdicts land, which is before the rows do in practice: the
  // file is 8 KB from the same origin and the rows are a network fetch.
  const walkMap = useMemo(() => {
    const m = new Map<string, boolean>()
    // No shipped verdict table. `public/row-verdicts.json` answered for rows it had never seen, so
    // every number after 14 Dec was a number about the 14th of December: 28 stands written moved the
    // dock from 22 to 26 because the table overrode the rule. A cache that cannot be older than the
    // data it describes has to be regenerated by the build; until it is, the live rule is the only
    // source, and it costs one pass per render pass.
    for (const r of rows) m.set(r.n, rowWalks(r).ok)
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, district])
  const walkable = [...walkMap.values()].filter(Boolean).length

  // QA: &rowprobe=1 dumps every row with what it has to place it (a coordinate, a distance to the
  // built street) and what the arrival rules say about it. This is how "how many of the names we
  // cannot walk to are near the street" is answered from the list the dock counts, not from a
  // second copy of the row-building logic.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('rowprobe')) {
    const def = getDistrict(district)
    const out = rows.map((r) => {
      const place = r.bd ?? r.biz ?? r.lm ?? null
      // The verdict comes from the map, not from whether this row carries a coordinate: a researched
      // name with no frontage still walks when the stands table has its OSM position, and gating on
      // `place` here is what made the probe report 47 while the dock, reading the same map, said 48.
      const walks = walkMap.get(r.n) ?? false
      const res = { ok: walks, reason: walks ? null : rowWalks(r).reason }
      const st = standFor(district, r.n)
      return {
        n: r.n,
        stand: st ? [+st.x.toFixed(1), +st.z.toFixed(1)] : null,
        place: place ? [+place.x.toFixed(1), +place.z.toFixed(1)] : null,
        kind: r.bd ? 'board' : r.biz ? 'dataset' : r.lm ? 'landmark' : 'none',
        hasCoord: !!place,
        roadDist: place && def.roadDist ? +def.roadDist(place.x, place.z).toFixed(1) : null,
        onStreet: place && def.street ? !!def.street(place.x, place.z) : null,
        built: place && def.built ? !!def.built(place.x, place.z) : null,
        walkable: res.ok === true,
        why: res.ok === false ? res.reason : null,
      }
    })
    ;(window as unknown as { __rowprobe?: unknown }).__rowprobe = out
  }
  // QA: &standprobe=1 tests every candidate in a row's stand record and reports which one a body can
  // actually stand on with the place in sight. This is how a stand point is chosen: by the same test
  // the arrival runs, not by eye.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('standprobe')) {
    const out: Record<string, unknown> = {}
    for (const r of rows) {
      const st = STANDS[district]?.[key(r.n)] as (Stand & { cands?: [number, number][] }) | undefined
      const place = r.biz ?? r.lm ?? (st && Number.isFinite(st.px) ? { x: st.px as number, z: st.pz as number } : null)
      if (!st || !place) continue
      const list = st.cands ?? [[st.x, st.z]]
      const tried = list.map(([cx, cz], i) => {
        const a = planArrival(cx, cz, place.x, place.z, 0)
        // The two halves of the arrival's own test, separately: "not clear ground" covers both a body
        // that cannot stand there and a sight line that is blocked, and they are different bugs.
        // ...and which box is responsible, because "something is in the way" is not an answer anyone
        // can act on: the bounds name the collider, and a box where a street should be is the bug.
        const cols = active.def?.colliders ?? []
        const inBox = cols.find((b) => b.min[1] < 1.6 && cx > b.min[0] - 0.6 && cx < b.max[0] + 0.6 && cz > b.min[2] - 0.6 && cz < b.max[2] + 0.6)
        return {
          i,
          x: cx,
          z: cz,
          ok: a.ok,
          why: a.ok ? null : a.reason,
          walk: walkableAt(cx, cz),
          sight: sightClear(cx, cz, place.x, place.z),
          box: inBox ? { min: inBox.min.map((v) => +v.toFixed(1)), max: inBox.max.map((v) => +v.toFixed(1)), tag: (inBox as { tag?: string }).tag ?? null } : null,
          // How much room the stand has: distance from the point to the nearest collider box. A stand
          // against a shopfront passes every other test and puts the camera nose-to-facade, which is a
          // wall landing. This is the number the clearance rule is set from.
          // Which box the sight line actually hits. "Not clear ground" splits into walkable and sight,
          // and the sight half has no answer without the box: the shop's own wall and a neighbour's
          // look identical from the reason string.
          sightBox: (() => {
            const tx = place.x
            const tz = place.z
            for (const b of cols) {
              // same 3 m margin the sight test itself uses, or this reports the shop's own wall as
              // the blocker when the sight test has already forgiven it
              if (tx > b.min[0] - 3 && tx < b.max[0] + 3 && tz > b.min[2] - 3 && tz < b.max[2] + 3) continue
              let t0 = 0
              let t1 = 1
              const dx = tx - cx
              const dz = tz - cz
              const pp = [-dx, dx, -dz, dz]
              const qq = [cx - (b.min[0] - 0.6), b.max[0] + 0.6 - cx, cz - (b.min[2] - 0.6), b.max[2] + 0.6 - cz]
              let hit = true
              for (let i = 0; i < 4; i++) {
                if (Math.abs(pp[i]) < 1e-9) {
                  if (qq[i] < 0) hit = false
                } else {
                  const t = qq[i] / pp[i]
                  if (pp[i] < 0) {
                    if (t > t1) hit = false
                    if (t > t0) t0 = t
                  } else {
                    if (t < t0) hit = false
                    if (t < t1) t1 = t
                  }
                }
                if (!hit) break
              }
              if (hit) return { min: b.min.map((v) => +v.toFixed(1)), max: b.max.map((v) => +v.toFixed(1)) }
            }
            return null
          })(),
          clear: +Math.min(
            ...cols.map((b) => {
              const dx = Math.max(b.min[0] - cx, 0, cx - b.max[0])
              const dz = Math.max(b.min[2] - cz, 0, cz - b.max[2])
              return Math.hypot(dx, dz)
            }),
          ).toFixed(2),
        }
      })
      out[r.n] = { place: [+place.x.toFixed(1), +place.z.toFixed(1)], first: tried.find((t) => t.ok) ?? null, tried }
    }
    ;(window as unknown as { __standprobe?: unknown }).__standprobe = out
    // The arrival the panel actually runs, exposed for the stand harness: planArrival alone says a
    // point is clear ground, but the panel also refuses a point that faces a different shop, and a
    // harness that skips that rule will bless a stand the visitor is then refused at.
    // The row's own arrival, by name. The harness asks the panel's question, so a stand it blesses is
    // one the visitor can walk to; the look point and the right-shop rule belong to the row, because
    // they are what the click runs.
    // The frontage question, for a generated stand: which plot is the stand in front of, and is the
    // row's own place inside that plot? A stand 30 m from its own place is not a stand; the number
    // that separates "two names on one frontage" from "the wrong door" is whether the place sits in
    // the footprint the stand faces. Same plot frame as rayHitsPlot, so the test is the building's
    // own box and not a circle around a dot.
    ;(window as unknown as { __frontage?: unknown }).__frontage = (n: string, x: number, z: number) => {
      const r = rows.find((q) => q.n === n)
      const look = r ? rowLook(r) : null
      const plot = nearestPlot(x, z, 26)
      if (!look) return { why: 'no position for the row' }
      if (!plot) return { why: 'no frontage plot within 26 m of the stand' }
      const c = Math.cos(plot.rot)
      const sn = Math.sin(plot.rot)
      const px = look.x - plot.x
      const pz = look.z - plot.z
      const lx = px * c - pz * sn
      const lz = px * sn + pz * c
      // how far outside the footprint the place sits: negative is inside, positive is metres out
      const out = Math.max(Math.abs(lx) - plot.w / 2, Math.abs(lz) - plot.d / 2)
      const shop = businessNearPlot(plot) ?? nearestBusiness(x, z, SHOP_IN_FRONT_MAX)
      return {
        plot: plot.name,
        plotAt: [+plot.x.toFixed(1), +plot.z.toFixed(1)],
        size: [plot.w, plot.d],
        shop: shop?.name ?? null,
        dCentre: +Math.hypot(px, pz).toFixed(1),
        out: +out.toFixed(1),
      }
    }
    ;(window as unknown as { __checkArrival?: unknown }).__checkArrival = arrivalByName
    // QA: turn the lane gate off and ask again, so its cost is a number.
    ;(window as unknown as { __roadGate?: unknown }).__roadGate = setQaRoadGate
    // The same question split into its two halves, because "not clear ground" covers a body that
    // cannot stand there and a sight line that is blocked, and they are different bugs with
    // different fixes: one is the stand point, the other is the place's own recorded position.
    // QA: stand a body at a chosen point and face it at a chosen place, for a frame of a specific
    // frontage. It runs the same arrival as a row, so a frame can only be taken from a point the
    // visitor could stand on.
    ;(window as unknown as { __walkTo?: unknown }).__walkTo = (x: number, z: number, lx: number, lz: number) =>
      arrive({ row: 'QA stand', stand: { x, z }, look: { x: lx, z: lz } })
    ;(window as unknown as { __standSplit?: unknown }).__standSplit = (rowName: string, x: number, z: number) => {
      const r = rows.find((q) => q.n === rowName) ?? rows.find((q) => key(q.n) === key(rowName))
      const look = r?.biz ? { x: r.biz.x, z: r.biz.z } : r?.lm ? { x: r.lm.x, z: r.lm.z } : null
      if (!r || !look) return { walk: null, sight: null, reason: 'no row' }
      const c = checkArrival(r.n, { x, z }, look, r.n)
      return { walk: walkableAt(x, z), sight: sightClear(x, z, look.x, look.z), ok: c.ok, reason: c.ok ? null : c.reason }
    }
  }
  // QA: &stands=1 exposes every row's resolution, so the stands table is generated from what the app
  // actually resolves instead of a second copy of the matching rules that can drift from this one.
  const onMap = rows.filter((r) => r.biz || r.lm).length
  // Walkable, by the same test the arrival itself runs: a stand point that exists, and a clear
  // landing at it with the place in sight. The old label counted rows that merely had coordinates,
  // and the regression run found that 14 of those 15 refuse when clicked - a label that promises a
  // walk and delivers a refusal is worse than a small number.
  // One word for the state of the places data, for the rig and for the reader: the dock shows it and
  // window.__placesState carries the same word, so "no text" can never be confused with "no places".
  const state = !list.length ? 'no-rows' : bizFailed ? 'failed' : loaded ? 'ok' : 'waiting'
  if (typeof window !== 'undefined') {
    ;(window as unknown as { __placesState?: string }).__placesState = state
    // QA: turn the lane gate off and ask again, so what it costs is a number instead of an argument.
    ;(window as unknown as { __roadGate?: unknown }).__roadGate = setQaRoadGate
    // QA: generate a stand for every row that has none, by the four tests the arrival already runs:
    // walkable ground, a clear sight line to the place, the row's own shop in front, and a built place.
    // The candidate is the nearest point that passes all four, and the rule and the distance from the
    // place travel with it, so a generated stand is reviewable in a way a hand-written one is not.
    ;(window as unknown as { __genStands?: unknown }).__genStands = (maxR = 30) => {
      const out: {
        n: string
        x: number
        z: number
        d: number
        rule: string
        at: [number, number]
        dFinal: number
        bucket: string
        gap: number | null
        frontage: { plot: string; shop: string | null; prompt: string | null } | null
      }[] = []
      const fails: { n: string; why: string }[] = []
      for (const r of rows) {
        if (standFor(district, r.n) || r.lm?.stand) continue
        const look = rowLook(r)
        if (!look) { fails.push({ n: r.n, why: 'no position to aim at' }); continue }
        if (active.def?.built && !active.def.built(look.x, look.z)) { fails.push({ n: r.n, why: 'the place itself is outside the built stretch' }); continue }
        const own = r.n
        let found: { x: number; z: number; d: number } | null = null
        // Ask the arrival itself, not a re-implementation of it. The first version tested walkable
        // ground and a sight line by hand and missed the street test and the clearance-from-wall floor,
        // so 31 of its 36 candidates were refused by the very arrival it was meant to satisfy.
        let lastWhy = ''
        for (let d = 2; d <= maxR && !found; d += 0.5) {
          for (let a = 0; a < 24 && !found; a++) {
            const px = look.x + Math.cos((a / 24) * Math.PI * 2) * d
            const pz = look.z + Math.sin((a / 24) * Math.PI * 2) * d
            // Ask the arrival itself, including the shop-in-front rule. The generator used to run
            // planArrival and then its own copy of the shop test, so seven of its candidates were
            // refused by the arrival it was meant to satisfy. Third time today: a copy of a rule is a
            // second source of truth.
            const trial = checkArrival(r.n, { x: px, z: pz }, look, r.n)
            if (!trial.ok) { lastWhy = trial.reason; continue }
            found = { x: px, z: pz, d }
          }
        }
        if (found) {
          // Every number below is measured at the arrival's final position, not at the candidate:
          // the visitor never stands on the candidate, because the arrival pushes it back along its
          // own bearing to at least SHOP_MIN_VIEW metres. A number measured anywhere else is a number
          // about a point nobody visits.
          const fin = checkArrival(r.n, { x: found.x, z: found.z }, look, r.n)
          const at = fin.ok ? { x: fin.x, z: fin.z } : { x: found.x, z: found.z }
          const plot = nearestPlot(at.x, at.z, 26)
          let gap: number | null = null
          if (plot) {
            const c = Math.cos(plot.rot)
            const sn = Math.sin(plot.rot)
            const px = look.x - plot.x
            const pz = look.z - plot.z
            const lx = px * c - pz * sn
            const lz = px * sn + pz * c
            // negative means the place sits inside the plot's own footprint, positive is metres outside it
            gap = +Math.max(Math.abs(lx) - plot.w / 2, Math.abs(lz) - plot.d / 2).toFixed(1)
          }
          out.push({
            n: r.n,
            x: +found.x.toFixed(1),
            z: +found.z.toFixed(1),
            d: +found.d.toFixed(1),
            rule: 'nearest walkable ground with a clear sight line to the place, and no other shop nearer to it than the place',
            at: [+at.x.toFixed(1), +at.z.toFixed(1)],
            dFinal: +Math.hypot(at.x - look.x, at.z - look.z).toFixed(1),
            bucket: !plot ? 'nothing-in-front' : gap! <= 0.5 ? 'own-plot' : 'outside-frontage',
            gap,
            frontage: plot
              ? {
                  plot: plot.name,
                  shop: (businessNearPlot(plot) ?? nearestBusiness(at.x, at.z, SHOP_IN_FRONT_MAX))?.name ?? null,
                  prompt: nearestBusiness(at.x, at.z, SHOP_IN_FRONT_MAX)?.name ?? null,
                }
              : null,
          })
        } else {
          fails.push({ n: r.n, why: lastWhy || 'no candidate within the radius' })
        }
      }
      return { generated: out.length, failed: fails.length, out, fails }
    }
    // The arrival question by row name, defined with the rows rather than with the panel, so a harness
    // can ask it on any page load. It answers exactly what the row's own click answers: same stand, same
    // look point, same right-shop rule.
    ;(window as unknown as { __checkArrival?: unknown }).__checkArrival = arrivalByName
    ;(window as unknown as { __stands?: unknown }).__stands = rows.map((r) => ({
      n: r.n,
      biz: r.biz ? { x: +r.biz.x.toFixed(1), z: +r.biz.z.toFixed(1) } : null,
      lm: r.lm ? { x: r.lm.x, z: r.lm.z, r: r.lm.r, stand: r.lm.stand ?? null } : null,
    }))
  }
  if (!list.length) {
    return (
      <div className="places-dock">
        <button className="slant hud-find" onClick={() => setOpen(!open)}>
          <span className="unslant">
            {!isTouch && <span className="keycap">P</span>} PLACES (NO ROWS FOR THIS DISTRICT)
          </span>
        </button>
      </div>
    )
  }
  // The search filters the same list the dock counts, so a search can never show a row the count
  // does not know about.
  const needle = q.trim().toLowerCase()
  const shown = needle ? rows.filter((r) => r.n.toLowerCase().includes(needle)) : rows
  return (
    <div className="places-dock">
      <button className="slant hud-find" onClick={() => setOpen(!open)}>
        {/* Two numbers, because one was a lie: 50 researched names is what the list holds, but the
            modelled street can only walk you to the rows with coordinates, and a single count read
            as "fifty places you can visit". */}
        <span className="unslant">
          {/* A visitor is told what they can walk to, not what fraction of a build exists. The
              fraction invites "what are the other 57", which is a question about the build rather
              than about Vizag, so it lives behind ?qa=1 and in the reports. */}
          {!isTouch && <span className="keycap">P</span>} PLACES
          {state === 'ok' ? ` (${dockLabel(walkable, rows.length, QA)})` : state === 'failed' ? '' : ''}
          {state === 'ok'
            ? ''
            : state === 'failed'
              ? ' · PLACES DATA FAILED'
              : state === 'waiting'
                ? ' · LOADING PLACES…'
                : ''}
        </span>
      </button>
      {state === 'failed' && (
        <button className="slant hud-find places-retry" onClick={retryPlaces} disabled={retrying} aria-live="polite">
          <span className="unslant">{retrying ? 'RETRYING…' : 'RETRY'}</span>
        </button>
      )}
      {/* The panel's size belongs to the layout, not to a number in the component: the phone sheet
          and the desktop popover need different bounds, and an inline max-height cannot be beaten by
          a media query, which is how the list came to run under the dock label. */}
      {open && (
        <div className="panel places-panel">
          {refusal && (
            <div className="places-refusal" role="status">
              <strong>{refusal.row}</strong>
              <span>{refusal.why}</span>
              <button className="places-refusal-x" onClick={() => setRefusal(null)} aria-label="Dismiss">
                ×
              </button>
            </div>
          )}
          <div className="places-head">
            <strong>PLACES IN VIZAG</strong>
            <input
              className="places-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search a name"
              aria-label="Search places"
              inputMode="search"
            />
          </div>
          <div className="places-body">
            {q && shown.length === 0 && <div className="places-none">NO NAME MATCHES “{q}”</div>}
            {shown.map((row) => {
              // Every row answers. A shop on the built street walks you to it and opens its card; a
              // landmark the district already places walks you to it; a researched name with no
              // coordinates opens a card that says so. Rows you can reach come first, and the dock's
              // count is this list, so the number on the button always matches the rows on screen.
              if (row.bd) {
                const bd = row.bd
                // No right-shop test here: the target is this shop's own fascia, so there is no other
                // shop to mistake it for.
                return (
                  <button
                    key={row.n}
                    className="places-row"
                    onClick={() => {
                      const res = arrive({
                        row: row.n,
                        stand: boardStand(bd, row.n),
                        look: bd,
                        lookY: 4.22,
                      })
                      if (res.ok) {
                        setRefusal(null)
                        setOpen(false)
                      } else setRefusal({ row: row.n, why: res.reason })
                    }}
                  >
                    {row.n}
                  </button>
                )
              }
              if (row.biz) {
                const biz = row.biz
                return (
                  <button
                    key={row.n}
                    className="places-row"
                    onClick={() => {
                      const res = arrive({
                        row: row.n,
                        stand: standFor(district, row.n),
                        own: row.n,
                        look: { x: biz.x, z: biz.z },
                        onMoved: () => useGame.getState().openBusiness({ id: biz.id }),
                      })
                      if (res.ok) {
                        setRefusal(null)
                        setOpen(false)
                      } else setRefusal({ row: row.n, why: res.reason })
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
                      const res = arrive({
                        row: row.n,
                        // The landmark's own record first, then the authored table.
                        stand: standOf(at.stand, district, row.n),
                        own: at.sig ? row.n : undefined,
                        look: { x: at.x, z: at.z },
                        onMoved: () => {
                          useGame.getState().setLandmark(row.n)
                          useGame.getState().setLandmarkOpen(row.n)
                        },
                      })
                      if (res.ok) {
                        setRefusal(null)
                        setOpen(false)
                      } else setRefusal({ row: row.n, why: res.reason })
                    }}
                  >
                    {row.n}
                  </button>
                )
              }
              // A row is "not on the map" when it cannot be walked to, not when it has no mark in the
              // world. The dock counts what can be walked to, so the tag has to use the same test or
              // the panel and the dock disagree about the same place.
              const stRow = standFor(district, row.n)
              const walkHere = walkMap.get(row.n) ?? false
              return (
                <button
                  key={row.n}
                  className={walkHere ? 'places-row' : 'places-row places-row--unplaced'}
                  // The record travels with the row: what the place is, what happens there, and where
                  // that came from. A record with no published pin says so instead of looking broken.
                  title={row.rec ? `${recordLine(row.rec)}\n${row.rec.sources}` : undefined}
                  onClick={() => {
                    // Silence read as a broken button: a row with no position did nothing at all when
                    // tapped. It now says why, in the same words the refusal uses, and still opens
                    // the card for whatever the listing knows.
                    // A row with no modelled frontage can still be walked to where the place really
                    // is: the stands table carries the OSM position, so the stand and its target come
                    // from one record. Without one, say why rather than doing nothing.
                    const st = stRow
                    if (st && Number.isFinite(st.px) && Number.isFinite(st.pz)) {
                      const res = arrive({ row: row.n, stand: st, look: { x: st.px!, z: st.pz! } })
                      if (res.ok) {
                        setRefusal(null)
                        setOpen(false)
                      } else setRefusal({ row: row.n, why: res.reason })
                      return
                    }
                    const why =
                      whyUnreachable(district, row.n) ??
                      (row.rec && !row.rec.has_coords
                        ? 'listed only: no published coordinate for this place, so there is nowhere to stand'
                        : 'no coordinate for this place yet')
                    refuse(row.n, why)
                    useGame.getState().showToast(`${row.n}: ${why}`, 'info')
                    setRefusal({ row: row.n, why })
                    useGame.getState().openBusiness({ sign: row.n, category: row.c ?? 'Place', unplaced: true })
                  }}
                >
                  {row.n}
                  {!walkHere && (
                    <span className="places-tag">{row.rec && !row.rec.has_coords ? 'listed only' : 'not on the map'}</span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
