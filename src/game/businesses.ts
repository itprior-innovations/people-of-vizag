'use client'

import * as THREE from 'three'
import { withBasePath } from './districts/city/basePath'
import { camRef } from './player/input'

/**
 * The corridor dataset and the RK Beach district measure from different origins, so the same
 * shop has two positions in the file and in the street: Araku coffee is at x 13116.6, z -1647.4
 * in the dataset and at 19.4, -144.6 on the frontage. The dataset measures metres from the
 * whole-city frame (83.2 E, 17.7 N) that the city district already uses; this district measures
 * from its own origin, 17.7135 N 83.3235 E, inside that frame. Project the row once with the
 * same arithmetic and it lands on its own shopfront.
 *
 * These are constants, not a fitted sample: a fitted offset drifts the day the data moves and
 * says nothing while it does. The test beside this file holds them to the shipped data.
 */
const KX = 111320 * Math.cos((17.7 * Math.PI) / 180)
// The corridor data was projected at one scale on both axes, so z uses the same 111320 here. The
// city district's own gz uses 110574, which would put every shop 10 m north of its frontage, and on
// this row 10 m is a shopfront. This file follows the data because the data is what the panel has to
// match (see businesses.frame.test.ts). If the two ever have to agree, find out which is wrong first:
// nobody has checked which projection the corridor generator actually used.
const KZ = 111320
const DISTRICT = { lat: 17.7135, lon: 83.3235 }
const FRAME_DX = (DISTRICT.lon - 83.2) * KX
const FRAME_DZ = -(DISTRICT.lat - 17.7) * KZ

/** How far the dataset frame sits from this district's frame, in metres. */
export const frameOffset = () => ({ dx: FRAME_DX, dz: FRAME_DZ })

/**
 * The business layer: what a shop on the street actually is.
 *
 * One row per business, one file (public/businesses.json). The panel shows only what a row
 * carries, so a row with no phone has no CALL button and a row with no menu has no MENU
 * button. Nothing here invents a name, a number, a price or an opening time: a field that
 * the source did not publish stays null, and the panel says so in words.
 *
 * Contract and field-by-field provenance: docs/business-panel-contract.md.
 * The reader accepts a bare array or {rows:[...]}, and the short key aliases the corridor
 * dataset uses (n/k/tel/url), so the business-layer pass can land without a rewrite here.
 */

export type Business = {
  id: string
  /**
   * As it is signwritten: verbatim, never re-cased, never completed, never translated.
   *
   * Do not run this through displayText(), even though 18 of the 1,092 rows are entirely
   * lowercase and it will look like an oversight. An address is a location and a consistent shape
   * helps someone walk there. A name is an identity, and the way a shop writes itself is the one
   * thing on that panel the shop owns rather than us. "Bamboo chicken" stays "Bamboo chicken"
   * because that is what the sign says, and correcting it would be telling a shop how to spell
   * itself. See docs/business-panel-contract.md.
   */
  name: string
  /**
   * The source's own string, untouched. Overture publishes SEO names ("... - Vizag | Best Dental
   * Clinic in Visakhapatnam | Implants, Root Canal, Invisalign & Clear Aligners"), so `name` is cut
   * from this for every print, sort and measurement. Nothing is lost: what the source said is here.
   */
  rawName: string | null
  nameSource: string | null
  category: string
  categoryKey: string
  /** what it sells, only when a source says so (own menu/site) or from its category */
  sells: string | null
  sellsSource: string | null
  /** display form: first letter raised, comma spaced. Never the value a map lookup uses */
  address: string | null
  /** the dataset's own string, exactly as Overture carries it, for any lookup that needs it */
  addressSource: string | null
  phone: string | null
  phoneSource: string | null
  hours: string | null
  hoursSource: string | null
  website: string | null
  menuUrl: string | null
  orderUrl: string | null
  x: number
  z: number
  /** metres along the road the corridor dataset measures from, when it carries one */
  s: number | null
  source: string | null
  checked: string | null
}

type Raw = Record<string, unknown>

const txt = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}
const pick = (r: Raw, keys: string[]): unknown => {
  for (const k of keys) if (r[k] !== undefined && r[k] !== null && r[k] !== '') return r[k]
  return undefined
}

/** What a shop of this kind sells, at the level of its category. Used only when the row has
    no published menu, and always labelled as the category, not as a menu. */
const BY_CATEGORY: Record<string, string> = {
  cafe: 'Coffee, tea and snacks',
  coffee: 'Coffee, tea and snacks',
  fast_food: 'Fast food and quick meals',
  restaurant: 'Meals and à la carte dishes',
  ice_cream: 'Ice cream, sundaes and desserts',
  dessert: 'Desserts and shakes',
  bakery: 'Bakery items and cakes',
  supermarket: 'Groceries and household goods',
  hospital: 'Hospital care',
  clinic: 'Clinic consultations',
  doctors: 'Clinic consultations',
  dentist: 'Dental care',
  pharmacy: 'Medicines',
  museum: 'Exhibits and entry tickets',
  place_of_worship: 'A place of worship, open to visitors',
  craft: 'Handicrafts and local goods',
  market: 'Local goods and produce',
  information: 'Tourist information',
  bank: 'Banking services',
  atm: 'Cash machine',
  clothes: 'Clothing and textiles',
  beauty: 'Salon services',
  hotel: 'Rooms and food',
  guest_house: 'Rooms',
  apartment: 'Holiday rooms',
  travel_agency: 'Travel bookings',
  car: 'Vehicle sales and service',
  electronics: 'Electronics and appliances',
  jewellery: 'Jewellery',
  gym: 'Gym and fitness',
  school: 'Schooling',
  college: 'Higher education',
  government: 'Government office',
  police: 'Police station',
  post_office: 'Postal services',
  fuel: 'Fuel',
  parking: 'Parking',
  toilets: 'Public toilets',
}

export function categorySells(categoryKey: string): string | null {
  return BY_CATEGORY[categoryKey] ?? null
}

/**
 * The words the panel uses for a category. OSM kinds are shop=craft and amenity=cafe; the panel needs
 * the word a person would use. These are the same groups the signage file assigns boards by, so a card
 * and the board above the door agree: a cafe reads FOOD, a hospital HEALTH, an apartment STAY.
 */
const GROUP_OF: Record<string, string> = {
  cafe: 'Food', coffee: 'Food', restaurant: 'Food', fast_food: 'Food', food_court: 'Food', ice_cream: 'Food',
  bakery: 'Food', bar: 'Food', pub: 'Food', meals: 'Food',
  supermarket: 'Shopping', convenience: 'Shopping', clothes: 'Shopping', craft: 'Shopping', gift: 'Shopping',
  jewellery: 'Shopping', footwear: 'Shopping', mall: 'Shopping', department_store: 'Shopping', books: 'Shopping',
  electronics: 'Shopping', mobile_phone: 'Shopping', variety_store: 'Shopping', florist: 'Shopping',
  hospital: 'Health', doctors: 'Health', dentist: 'Health', clinic: 'Health', pharmacy: 'Health', chemist: 'Health',
  bank: 'Finance', atm: 'Finance', bureau_de_change: 'Finance', insurance: 'Finance',
  apartment: 'Stay', hotel: 'Stay', guest_house: 'Stay', hostel: 'Stay', resort: 'Stay',
  artwork: 'Leisure', attraction: 'Leisure', museum: 'Leisure', cinema: 'Leisure', park: 'Leisure',
  gym: 'Leisure', spa: 'Leisure', fitness_centre: 'Leisure', sports_centre: 'Leisure',
  place_of_worship: 'Worship',
  beauty: 'Services', hairdresser: 'Services', tailor: 'Services', laundry: 'Services', car_repair: 'Services',
  travel_agency: 'Services',
}

export function prettyCategory(key: string): string {
  const g = GROUP_OF[key]
  if (g) return g
  const words = key.replace(/[_-]+/g, ' ').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Business'
}

function normalize(r: Raw, i: number): Business | null {
  // Taken verbatim and never passed through displayText(), on purpose. See Business.name.
  const name = txt(pick(r, ['name', 'n', 'title']))
  const x = num(pick(r, ['x', 'lon_x']))
  const z = num(pick(r, ['z', 'lon_z']))
  if (!name || x === null || z === null) return null
  const categoryKeyRaw = txt(pick(r, ['categoryKey', 'k', 'kind', 'category', 'type'])) ?? ''
  const categoryKey = categoryKeyRaw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  const category = txt(pick(r, ['category', 'c'])) ?? prettyCategory(categoryKey)
  const ownSells = txt(pick(r, ['sells', 'goods', 'products']))
  const sellsSource = txt(pick(r, ['sellsSource']))
  return {
    id: txt(pick(r, ['id'])) ?? `biz-${i + 1}`,
    name,
    rawName: name,
    nameSource: txt(pick(r, ['nameSource'])),
    category,
    categoryKey,
    sells: ownSells ?? categorySells(categoryKey),
    sellsSource: ownSells ? (sellsSource ?? 'own menu') : categorySells(categoryKey) ? 'category' : null,
    address: null,
    addressSource: txt(pick(r, ['address', 'addr'])),
    phone: txt(pick(r, ['phone', 'tel', 'telephone', 'mobile'])),
    phoneSource: txt(pick(r, ['phoneSource', 'phone_source'])),
    hours: txt(pick(r, ['hours', 'opening_hours'])),
    hoursSource: txt(pick(r, ['hoursSource'])),
    website: txt(pick(r, ['website', 'url', 'site'])),
    menuUrl: txt(pick(r, ['menuUrl', 'menu', 'menu_url'])),
    orderUrl: txt(pick(r, ['orderUrl', 'order', 'order_url'])),
    x: x - FRAME_DX,
    z: z - FRAME_DZ,
    s: num(pick(r, ['s'])),
    source: txt(pick(r, ['source'])),
    checked: txt(pick(r, ['checked', 'lastChecked'])),
  }
}

/**
 * Display form for a string the dataset publishes in whatever case the contributor typed.
 *
 * The rule, so nobody has to remember it: raise the first letter of a word that is entirely
 * lowercase, and never lowercase anything. "thotagaruvu junction,arilova" becomes
 * "Thotagaruvu Junction, Arilova"; an acronym like "MVP" is already mixed and is left alone; a
 * building name the source had in mixed case stays as the source had it. Commas get a space
 * after them and runs of spaces collapse.
 *
 * This is for display only. The dataset's own string stays in addressSource, because a map
 * lookup has to hand Overture exactly what Overture published.
 */
/** Ordinary words that also get shouted in all caps somewhere in the corpus, so a caps spelling
 *  teaches us nothing about them. Without this, "THE WATERFRONT" would make every "the" a
 *  known abbreviation and every "beach" would come out as "BEACH". */
const NOT_AN_ABBREVIATION = new Set(['the', 'and', 'for', 'not', 'new', 'old', 'all', 'one', 'two', 'top', 'opp', 'no', 'beside', 'near'])

export function displayText(s: string, known: ReadonlySet<string> = new Set()): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .trim()
    .split(' ')
    .map((w) => {
      const m = /^([a-z][a-z'\u2019.-]*)(,?)$/.exec(w)
      if (!m) return w
      // The corpus already knows this token in caps somewhere (rk/RK, mvp/MVP, kgh/KGH), so it is
      // an abbreviation rather than a word: "rk beach" must not become "Rk Beach", it becomes
      // "RK Beach", because the dataset itself spells it that way somewhere else.
      if (known.has(m[1])) return w
      return m[1][0].toUpperCase() + m[1].slice(1) + m[2]
    })
    .join(' ')
}

/**
 * The display form of an address: the dataset's string tidied, then the city.
 *
 * displayText already raises the case and puts one space after a comma. What it cannot fix is the
 * shape of the string itself, and the dataset's addresses are typed by whoever entered them: 87 of
 * the 778 carry a comma with no space after it, a doubled separator, or the city written twice
 * ("Vizag Vishakapatnam"). A place someone has to find cannot read like that, so the separators are
 * collapsed to one, empty segments dropped, and a repeated city kept once.
 */
export function tidyAddress(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/(,\s*)+/g, ', ')
    .replace(/\bvizag\s+visakhapatnam\b/gi, 'Visakhapatnam')
    .replace(/\bvisakhapatnam\s+vizag\b/gi, 'Visakhapatnam')
    .replace(/^[,\s]+/, '')
    .replace(/[,\s]+$/, '')
}

/**
 * The same rule, with the corpus in hand.
 *
 * 236 of the 778 addresses carry a token with a capital after the first letter, so lowercasing
 * and re-casing would corrupt plot numbers and building names in about a third of them. 48
 * tokens appear both lowercase and in caps across the set. This reads the whole set once and
 * returns the formatter, which then leaves every known abbreviation alone.
 */
export function displayTextWith(corpus: Iterable<string>): (s: string) => string {
  const caps = new Set<string>()
  const lower = new Set<string>()
  for (const v of corpus) {
    for (const t of v.split(/[^A-Za-z0-9'\u2019.-]+/)) {
      if (!/^[A-Za-z]+$/.test(t)) continue
      if (t === t.toUpperCase()) caps.add(t.toLowerCase())
      else if (t === t.toLowerCase()) lower.add(t)
    }
  }
  // An abbreviation is a short token the corpus spells both ways: rk and RK, mvp and MVP, kgh and
  // KGH. Length matters and the line is 3: at 4 the corpus's own "ROAD" would qualify, and every
  // lowercase "road" in the set would then be left unraised, so the street would read "Beach road".
  const known = new Set<string>()
  for (const t of caps) {
    if (lower.has(t) && t.length <= 3 && !NOT_AN_ABBREVIATION.has(t)) known.add(t)
  }
  return (s: string) => displayText(s, known)
}

/**
 * The walkable verdicts, computed once and shipped as data.
 *
 * The verdict for a row is fixed for a given build: the geometry does not move between visits. It was
 * being computed in the browser on every visit, and for the 55 board rows that means a sight test that
 * raycasts the whole scene up to 29 times each, on the main thread, before the dock can draw. The
 * mobile gate measured a 10.7 s single task and 57 s of busy main thread before ready; that work is
 * what this file replaces. The runtime test stays as the fallback for a row the file does not carry,
 * so a new row is still judged rather than assumed.
 */
let shipped: Record<string, { walks: boolean; why: string | null }> | null = null
let shippedLoading: Promise<void> | null = null
export function loadVerdicts(): Promise<void> {
  if (shippedLoading) return shippedLoading
  shippedLoading = fetch(withBasePath('/row-verdicts.json'))
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && typeof d === 'object') shipped = d as Record<string, { walks: boolean; why: string | null }>
    })
    .catch(() => {})
  return shippedLoading
}
export const verdictsLoaded = () => shipped

let rows: Business[] = []
let loading: Promise<Business[]> | null = null
/** True once a fetch has produced rows. A failed load leaves this false, so the panel can say so. */
let ready = false
/** Why the last load produced nothing, or null. */
let failure: 'network' | null = null
const listeners = new Set<() => void>()

/** Called when a load settles, whichever call started it: the panel renders from these rows, so it
 *  must not depend on being the component that happened to kick the fetch off. */
export function onBusinessesSettled(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export const businessesReady = () => ready
export const businessesFailure = () => failure
const notify = () => {
  for (const fn of listeners) fn()
}

/** One attempt, with a timeout: a hanging fetch left the panel reading "1 on the map" for as long
 *  as the request lived, because nothing bounded it. */
const ATTEMPT_TIMEOUT_MS = 8000
const ATTEMPTS = 3
function fetchRows(): Promise<unknown> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ATTEMPT_TIMEOUT_MS)
  return fetch(withBasePath('/businesses.json'), { signal: ctl.signal })
    .then((r) => (r.ok ? r.json() : null))
    .finally(() => clearTimeout(t))
}

/**
 * Load once, in the background. The scene never waits for this.
 *
 * The failure this exists for: the old version cached the promise and swallowed every error into
 * `rows = []`, so one bad fetch emptied the panel for the whole visit and there was no second
 * attempt. The panel had already re-rendered off that promise, so it settled at "1 on the map" -
 * the single landmark row - and stayed there. A failed load now retries with a bounded attempt,
 * clears the cache so a later call tries again, and tells its listeners either way.
 */
/**
 * Where a name the source stuffed gets cut.
 *
 * A separator only counts when it separates: a spaced dash, a pipe, a middot, a double colon. A
 * hyphen inside a word ("Bamboo-Bay") is part of the name and is left alone.
 */
const NAME_CUT = [/\s\|\s/, /\|/, /\s[–—]\s/, /\s-\s/, /\s·\s/, /\s::\s/]

/** The display form of a name: cut at the first separator, trimmed of the punctuation left behind. */
export function displayNameOf(raw: string): string {
  let out = raw
  for (const sep of NAME_CUT) out = out.split(sep)[0]
  // A trailing parenthetical is the same stuffing in another shape ("Hotel V- Comforts (Premium
  // Accommodations Near to Gitam and Beach)"). Same rule as a separator: cut it, but only when what
  // is left still names something, so a name that is entirely a parenthetical survives whole.
  const withoutParen = out.replace(/\s*\([^)]*\)\s*$/, '')
  if (withoutParen.trim().length >= 3) out = withoutParen
  return out.replace(/\s+/g, ' ').replace(/^[\s,;:.\-–—|]+/, '').replace(/[\s,;:.\-–—|]+$/, '')
}

/**
 * Cut every name, then hand the raw name back where the cut would lose the name: under three
 * characters ("DC - Designer Concepts" is not "DC"), or colliding with another row only because we
 * cut it. A name that was unique before we touched it stays unique. Branches that already shared a
 * name in the source are left sharing it, because they are one brand and merging them is wrong.
 */
function cutNames(list: Business[]): Business[] {
  const cut = list.map((b) => displayNameOf(b.rawName ?? b.name))
  const cutCount = new Map<string, number>()
  for (const n of cut) cutCount.set(n.toLowerCase(), (cutCount.get(n.toLowerCase()) ?? 0) + 1)
  const rawCount = new Map<string, number>()
  for (const b of list) {
    const raw = (b.rawName ?? b.name).toLowerCase()
    rawCount.set(raw, (rawCount.get(raw) ?? 0) + 1)
  }
  return list.map((b, i) => {
    const raw = b.rawName ?? b.name
    const name = cut[i]
    const collidesOnlyByCut = (cutCount.get(name.toLowerCase()) ?? 0) > 1 && (rawCount.get(raw.toLowerCase()) ?? 0) === 1
    return { ...b, name: name.length < 3 || collidesOnlyByCut ? raw : name }
  })
}

export function loadBusinesses(): Promise<Business[]> {
  if (loading) return loading
  loading = (async () => {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      try {
        // The verdicts come with the rows, not after them: the dock's count is computed from both,
        // and computing it before the file lands is the very raycast pass this file replaces.
        await loadVerdicts()
        const data = await fetchRows()
        const list = Array.isArray(data) ? data : (data as { rows?: unknown })?.rows
        const built = Array.isArray(list) ? (list as Raw[]).map(normalize).filter((b): b is Business => !!b) : []
        if (built.length) {
          // One pass over the whole set, then one formatter: the rule needs the corpus to tell an
          // abbreviation from a word, and no single row knows that.
          const fmt = displayTextWith(built.flatMap((b) => [b.addressSource ?? '', b.rawName ?? b.name]))
          const named = cutNames(built)
          // An address is a place someone has to find, so it carries the city: the rows are all in
          // Visakhapatnam and the dataset's strings stop at the colony ("thotagaruvu junction,arilova").
          const withCity = (a: string) => {
            const tidy = tidyAddress(a)
            return /visakhapatnam|vizag/i.test(tidy) ? tidy : `${tidy}, Visakhapatnam`
          }
          rows = named.map((b) => ({ ...b, address: b.addressSource ? withCity(fmt(b.addressSource)) : null }))
          ready = true
          failure = null
          notify()
          return rows
        }
      } catch {
        /* try again below */
      }
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
    }
    ready = false
    failure = 'network'
    loading = null // a later call may try again rather than inheriting this result forever
    notify()
    return rows
  })()
  return loading
}

/**
 * Which district these rows belong to.
 *
 * The rows are the Beach Road corridor, projected into the RK Beach frame. Any other district that
 * happens to have a coordinate in the same place will match one of them: at the Jagadamba QA spawn,
 * x -213 z 0, the nearest row is the RK Beach "Dinosaur" artwork 17.6 m away, so the panel offered
 * "OPEN SHOP" on a junction corner with no shop. The rows are not wrong; asking them about another
 * district's coordinates is.
 */
const CORRIDOR_DISTRICTS = new Set(['rkbeach', 'cityvizag'])
let activeDistrict: string | null = null

/** Called on every district change, before anything asks for a nearest row. */
export function setBusinessDistrict(id: string) {
  activeDistrict = id
}

/** True when the active district is one these rows can speak for. Unknown district: allow. */
const inCorridor = () => activeDistrict === null || CORRIDOR_DISTRICTS.has(activeDistrict)

export const businesses = () => rows
export const businessById = (id: string) => rows.find((b) => b.id === id) ?? null

/** Nearest row to a point on the ground, in metres. */
/** How near a shop has to be to count as "the shop in front". One number, because the arrival rule and
 *  the panel that opens a card were using 25 and 30 respectively: a stand that passed the arrival's
 *  test at 25 m could still open a different shop's card at 30, which is exactly what three of the
 *  eight sampled generated stands did. */
export const SHOP_IN_FRONT_MAX = 30

export function nearestBusiness(x: number, z: number, maxD: number): Business | null {
  if (!inCorridor()) return null
  let best: Business | null = null
  let bd = maxD
  for (const b of rows) {
    const d = Math.hypot(b.x - x, b.z - z)
    if (d < bd) {
      bd = d
      best = b
    }
  }
  return best
}

/** Shopfronts the scene builds from OSM that have no row in the dataset yet. Loaded on
    idle: a shop with a board but no listing must still answer, and say what it does not
    know, instead of the panel inventing a phone number for it. */
export type Plot = {
  x: number
  z: number
  /** footprint, so a tap can be tested against the building rather than against a dot */
  w: number
  d: number
  rot: number
  h: number
  name: string
  category: string
}
let plots: Plot[] = []
// The frontage is a dynamic chunk, so "no plots yet" and "no shop on that street" look identical
// until the import lands. Callers that print a count need to know which one they are looking at,
// so the load hands back its own promise instead of a timer being used to guess when it is done.
let plotsReady: Promise<void> | null = null

export function loadPlots(): Promise<void> {
  if (plotsReady) return plotsReady
  plotsReady = import('./districts/rkbeach/frontage')
    .then((m) => {
      const list: Plot[] = []
      for (const p of m.FRONTAGE) {
        if (!p.shop) continue
        const title = p.shop.sign.title?.trim()
        list.push({
          x: p.x,
          z: p.z,
          w: p.w,
          d: p.d,
          rot: p.rot,
          h: Math.max(3.2, p.floors * 3.2),
          name: title || 'Shop',
          category: p.shop.sign.sub ?? 'Shop',
        })
      }
      plots = list
    })
    .catch(() => {
      plots = []
    })
  return plotsReady
}

export const plotCount = () => plots.length
/** True once the frontage chunk has landed, so a caller can tell an empty street from a loading one. */
export const plotsLoaded = () => plots.length > 0

/**
 * Distance from a point on the ground to a plot's footprint: 0 when the point is on the building,
 * otherwise metres to the nearest edge, in the plot's own frame. A shop's centre is a fact about the
 * building's size, not about where its door is, so "no other shop is nearer than mine" has to be
 * measured to the frontage and not to the centroid: on a wide building a neighbour's centre can be
 * nearer to a correct stand than the building's own centre is, and the comparison then refuses it.
 */
export function plotDistance(plot: Plot, x: number, z: number): number {
  const c = Math.cos(plot.rot)
  const sn = Math.sin(plot.rot)
  const px = x - plot.x
  const pz = z - plot.z
  const lx = px * c - pz * sn
  const lz = px * sn + pz * c
  const dx = Math.max(Math.abs(lx) - plot.w / 2, 0)
  const dz = Math.max(Math.abs(lz) - plot.d / 2, 0)
  return Math.hypot(dx, dz)
}

/** The plot a position stands in or against, if one is that close: the building a shop occupies. */
export function plotAt(x: number, z: number, maxD = 12): Plot | null {
  const p = nearestPlot(x, z, maxD)
  return p && plotDistance(p, x, z) <= maxD ? p : null
}

export function nearestPlot(x: number, z: number, maxD: number): Plot | null {
  // Same rule as the rows: the frontage plots are RK Beach's, and another district standing on the
  // same coordinates must not inherit them. The Jagadamba QA spawn is 26 m from a beach plot.
  if (!inCorridor()) return null
  let best: Plot | null = null
  let bd = maxD
  for (const p of plots) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bd) {
      bd = d
      best = p
    }
  }
  return best
}

/**
 * The plot in front of a point, measured along the frontage row.
 *
 * Straight-line distance answers a different question than the one a player asks. At the Kali Temple
 * the nearest plot centre was a MOBILES 9.8 m from the temple's edge and the shop actually facing it
 * was a TIFFIN 5.8 m along the row from its centroid, so the card offered the shop next door. The row
 * runs along the road, so the shop in front of a landmark is the plot whose own frontage span covers
 * the landmark's projection onto that row; failing that, the nearest one along the row.
 *
 * `maxPerp` keeps a landmark far back from the road from reaching across the district for a shop.
 */
export function pickFacing(list: Plot[], x: number, z: number, maxPerp = 45): Plot | null {
  if (!list.length) return null
  const rot = list[0].rot
  const dir = { x: Math.sin(rot), z: -Math.cos(rot) }
  const perp = { x: Math.cos(rot), z: Math.sin(rot) }
  const ref = list[0]
  const u = (px: number, pz: number) => (px - ref.x) * dir.x + (pz - ref.z) * dir.z
  const v = (px: number, pz: number) => (px - ref.x) * perp.x + (pz - ref.z) * perp.z
  const u0 = u(x, z)
  const v0 = v(x, z)
  let best: Plot | null = null
  let bd = Infinity
  for (const p of list) {
    if (Math.abs(v(p.x, p.z) - v0) > maxPerp) continue
    const du = Math.abs(u(p.x, p.z) - u0)
    // a span that covers the point beats any distance: that is the shopfront facing it
    const score = du <= p.w / 2 ? du / 100 : du
    if (score < bd) {
      bd = score
      best = p
    }
  }
  return best
}

/** The shop in front of a point, from the loaded frontage. */
export const plotFacing = (x: number, z: number, maxPerp = 45) => pickFacing(plots, x, z, maxPerp)

/**
 * The shop in front of a landmark, anchored to the landmark's frontage edge.
 *
 * A landmark's position is the middle of its mapped footprint, and the middle of a 57 m temple is 24 m
 * back from the road: the shop facing it is the one at its road edge, not the one nearest its centre.
 * Pull the point toward the frontage row by the landmark's own radius, which is the edge as far as a
 * centre and a radius can describe one, then let the row decide.
 */
export function plotFacingFrom(x: number, z: number, r = 0, maxPerp = 45): Plot | null {
  if (!plots.length) return null
  const rot = plots[0].rot
  const perp = { x: Math.cos(rot), z: Math.sin(rot) }
  const ref = plots[0]
  const v = (px: number, pz: number) => (px - ref.x) * perp.x + (pz - ref.z) * perp.z
  const rowV = plots.reduce((t, p) => t + v(p.x, p.z), 0) / plots.length
  const sign = Math.sign(rowV - v(x, z)) || 1
  const step = Math.min(Math.max(r, 0), 30)
  return pickFacing(plots, x + perp.x * step * sign, z + perp.z * step * sign, maxPerp)
}

/** A row that stands for a plot: same place, within one building's width. */
export function businessNearPlot(p: Plot, maxD = 16): Business | null {
  return nearestBusiness(p.x, p.z, maxD)
}

export type TapHit = { kind: 'business'; business: Business } | { kind: 'sign'; name: string; category: string }

const v = new THREE.Vector3()

/**
 * What was tapped, if anything: project each known business (and each named shopfront) to
 * the screen and take the one under the finger. Cheap and frame-free — it runs on a tap,
 * never per frame, so the scene pays nothing for it.
 */
/**
 * Does a ray hit this plot's footprint, and how far along?
 *
 * The tap used to accept anything within a 173 px circle around a projected point, which at 14 m
 * covered the whole frontage and the sky above it, so the nearest business in the world won every
 * tap and the name never changed. This tests the building itself: the ray is taken into the plot's
 * own frame and slab-tested against its box, so a tap in the sky hits nothing.
 */
export function rayHitsPlot(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  plot: { x: number; z: number; w: number; d: number; rot: number; h: number },
): number | null {
  const c = Math.cos(plot.rot)
  const sn = Math.sin(plot.rot)
  // world -> plot frame: translate, then rotate by -rot about Y
  const px = ox - plot.x
  const pz = oz - plot.z
  const lx = px * c - pz * sn
  const lz = px * sn + pz * c
  const ldx = dx * c - dz * sn
  const ldz = dx * sn + dz * c
  const hw = plot.w / 2
  const hd = plot.d / 2
  let tmin = 0
  let tmax = Infinity
  const slab = (o: number, dir: number, lo: number, hi: number): boolean => {
    if (Math.abs(dir) < 1e-9) return o >= lo && o <= hi
    let t1 = (lo - o) / dir
    let t2 = (hi - o) / dir
    if (t1 > t2) { const t = t1; t1 = t2; t2 = t }
    if (t1 > tmin) tmin = t1
    if (t2 < tmax) tmax = t2
    return tmin <= tmax
  }
  if (!slab(lx, ldx, -hw, hw)) return null
  if (!slab(lz, ldz, -hd, hd)) return null
  if (!slab(oy, dy, 0, plot.h)) return null
  return tmax > 0 ? Math.max(tmin, 0) : null
}

export function tapAt(cx: number, cy: number): TapHit | null {
  const cam = camRef.current
  if (!cam) return null
  const w = window.innerWidth
  const h = window.innerHeight
  const ndc = new THREE.Vector2((cx / w) * 2 - 1, -(cy / h) * 2 + 1)
  const origin = cam.position
  const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(cam).sub(origin).normalize()

  // The building under the finger wins, nearest hit first. This is what "tap the shop you can see"
  // has to mean: a tap on the sky, the footpath or the road hits no footprint and opens nothing.
  let hitPlot: Plot | null = null
  let hitT = Infinity
  for (const p of plots) {
    const t = rayHitsPlot(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, p)
    // A hit at zero distance means the camera is standing inside that footprint, and then every
    // ray in every direction "hits" it. You cannot tap a building you are inside, and letting one
    // swallowed the whole view: four taps hundreds of pixels apart all resolved to one row.
    if (t !== null && t > 0.5 && t < hitT) {
      hitT = t
      hitPlot = p
    }
  }

  if (!hitPlot) {
    if (typeof window !== 'undefined') {
      ;(window as unknown as { __tapLast?: unknown }).__tapLast = { plots: plots.length, rows: rows.length, hitPlot: null, cam: [Math.round(origin.x), Math.round(origin.z)] }
    }
    // Shopfronts load on idle. Until they do, answer only for a business the finger is almost
    // exactly on, and never for one above the tap: a panel over empty sky is worse than no panel.
    if (plots.length) return null
    const tight = 40
    let bestRow: Business | null = null
    let bestScore = Infinity
    for (const b of rows) {
      const d = Math.hypot(b.x - origin.x, b.z - origin.z)
      if (d > 90) continue
      v.set(b.x, 2.6, b.z).project(cam)
      if (v.z > 1) continue
      const sx = ((v.x + 1) / 2) * w
      const sy = ((1 - v.y) / 2) * h
      if (cy > sy) continue
      const sd = Math.hypot(sx - cx, sy - cy)
      if (sd > tight) continue
      if (sd < bestScore) {
        bestScore = sd
        bestRow = b
      }
    }
    return bestRow ? { kind: 'business', business: bestRow } : null
  }

  // Which tenant on this building? A plot can carry several OSM rows, so the nearest to the
  // footprint centre is not the one under the finger. Prefer the row whose name is the board the
  // building actually hangs, then the one nearest the point the ray met, so a tap on the Cafe
  // Coffee Day glazing opens Cafe Coffee Day and not the mobile repair shop next to it.
  const hitX = origin.x + dir.x * hitT
  const hitZ = origin.z + dir.z * hitT
  // QA: what the last tap actually resolved, so a wrong card can be read off a console line
  // instead of argued about from a screenshot. Same spirit as __biz.tap.
  if (typeof window !== 'undefined') {
    ;(window as unknown as { __tapLast?: unknown }).__tapLast = {
      plots: plots.length,
      rows: rows.length,
      hitPlot: hitPlot.name,
      hitPlotAt: [Math.round(hitPlot.x), Math.round(hitPlot.z)],
      hitPoint: [Math.round(hitX), Math.round(hitZ)],
      t: Math.round(hitT * 10) / 10,
      cam: [Math.round(origin.x), Math.round(origin.y), Math.round(origin.z)],
      dir: [Math.round(dir.x * 100) / 100, Math.round(dir.y * 100) / 100, Math.round(dir.z * 100) / 100],
    }
  }
  const board = hitPlot.name.trim().toLowerCase()
  let best: Business | null = null
  let bestScore = Infinity
  for (const b of rows) {
    const toCentre = Math.hypot(b.x - hitPlot.x, b.z - hitPlot.z)
    if (toCentre > 16) continue
    const toHit = Math.hypot(b.x - hitX, b.z - hitZ)
    if (toHit > 20) continue
    const named = board.length > 2 && b.name.trim().toLowerCase() === board ? 0 : 1
    const score = named * 1000 + toHit + toCentre * 0.5
    if (score < bestScore) {
      bestScore = score
      best = b
    }
  }
  if (best) return { kind: 'business', business: best }
  return { kind: 'sign', name: hitPlot.name, category: hitPlot.category }
}

/** "9912878166" → "+91 99128 78166" for the tel: link and the printed number. */
export function telHref(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) return digits
  if (digits.length === 10) return `+91${digits}`
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`
  return digits
}

export function prettyPhone(phone: string): string {
  const href = telHref(phone)
  const local = href.startsWith('+91') ? href.slice(3) : href.replace(/^\+/, '')
  if (local.length === 10) return `${local.slice(0, 5)} ${local.slice(5)}`
  if (local.length === 11 && local.startsWith('0')) return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`
  return local
}
