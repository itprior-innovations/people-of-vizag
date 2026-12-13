import { create } from 'zustand'
import { supabase, type ProfileRow } from '@/lib/supabase'
import { PEOPLE as SAMPLES, type Profile } from './profiles'
import type { Status } from '../status'
import { getDistrict } from '../districts/active'
import { homeDistrict } from '../districts/registry'
import { snapLand, active } from '../districts/active'
import { CITY_PEOPLE } from '../districts/city/people'
import { withGender } from '../characters/roster'

// Who lives in the district: real approved profiles from Supabase + the
// sample cast (retired automatically once the real community is big enough).

const RETIRE_SAMPLES_AT = 8

type Directory = {
  real: Profile[]
  /** The signed-in player's own row (any status). */
  me: ProfileRow | null
  userId: string | null
  email: string | null
  /** 'setup' = the profiles table doesn't exist yet. */
  error: 'setup' | 'network' | null
  loaded: boolean
}

export const useDirectory = create<Directory>(() => ({ real: [], me: null, userId: null, email: null, error: null, loaded: false }))

export function rowToProfile(r: ProfileRow, slot: [number, number, number]): Profile {
  return {
    id: r.id,
    name: r.name.toUpperCase(),
    role: r.role,
    company: r.company ?? '',
    location: r.location,
    building: r.building ?? undefined,
    previously: r.previously ?? undefined,
    openToWork: r.open_to_work,
    skills: r.skills ?? [],
    links: { portfolio: r.portfolio ?? undefined, linkedin: r.linkedin ?? undefined, x: r.x ?? undefined },
    character: r.character,
    spot: { x: slot[0], z: slot[1], face: slot[2] },
    status: rowStatus(r),
  }
}

/** A profile row's status (note_* columns), or nothing. Expiry is checked where it's shown. */
export function rowStatus(r: ProfileRow): Status | undefined {
  if (!r.note_text && !r.note_emoji) return undefined
  return { text: r.note_text ?? '', emoji: r.note_emoji ?? '', expiresAt: r.note_expires_at ? Date.parse(r.note_expires_at) : null }
}

/** Deterministic placement: everyone at a spot gets the next free slot, oldest first; overflow fans out around it. */
function place(rows: ProfileRow[]) {
  const bySpot = new Map<string, ProfileRow[]>()
  for (const r of [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    // spots belong to the district the person appears in; unknown → that district's first spot
    const spots = getDistrict(homeDistrict(r.location)).spots
    const id = r.spot in spots ? r.spot : Object.keys(spots)[0]
    const key = `${homeDistrict(r.location)}|${id}`
    bySpot.set(key, [...(bySpot.get(key) ?? []), r])
  }
  const out = new Map<string, [number, number, number]>()
  for (const [key, list] of bySpot) {
    const [district, id] = key.split('|')
    const slots = getDistrict(district as Parameters<typeof getDistrict>[0]).spots[id].slots.map((sl) => {
      if (!active.def || active.def.id !== district) return sl
      const [lx, lz] = snapLand(sl[0], sl[1])
      return [lx, lz, sl[2]] as [number, number, number]
    })
    list.forEach((r, i) => {
      if (i < slots.length) return out.set(r.id, slots[i])
      const [x, z, f] = slots[i % slots.length]
      const a = (i - slots.length) * 2.4
      out.set(r.id, [x + Math.cos(a) * 1.3, z + Math.sin(a) * 1.3, f])
    })
  }
  return out
}

/** Sample residents were authored for another street plan: stand them on dry land around the spawn instead. */
const landed = new Map<string, Profile>()
function sampleOnLand(p: Profile, i: number): Profile {
  if (!p.spot || !active.def || active.def.id !== 'rkbeach') return p
  const hit = landed.get(p.id)
  if (hit) return hit
  // The sample cast stands on the SEA side of Beach Road, along the promenade. `a.z - 18` put every
  // one of them on the inland footpath, which is why the opening shot could only ever photograph a
  // shop row: the people were there and the place was not. The sea is +z on this road, and the
  // promenade footpath sits about 12 m off the centreline, so they are placed in that band and
  // snapped to land as before.
  const a = active.def.spawn
  const ang = i * 2.4 + 0.7
  const rad = 14 + (i % 5) * 7
  // Sea-side footpath band (about 12 m off the road centreline on this road) and snapped with the
  // district's own paving rule, so a resident stands on the promenade and not in the traffic lane.
  const home = active.def.peopleHome ?? snapLand
  // Stage existing fictional samples on the promenade. Live and approved profiles keep their homes.
  const welcome: Record<string, [number, number]> = { sireesha: [-504,168], divya: [-494,166], arjunvarma: [-485,172.7], meghana: [-483,164], kiran: [-486,167.4], zoya: [-493,172] }
  const slot = welcome[p.id]
  const [x, z] = slot ? home(slot[0], slot[1]) : home(a.x + Math.cos(ang) * rad * 1.5, a.z + 12.5 + Math.sin(ang) * rad * 0.12)
  const out = { ...p, spot: { x, z, face: p.spot.face } }
  landed.set(p.id, out)
  return out
}

let samplesVisible = true

/** Everyone you can meet in the district (never includes you). */
export function getPeople(): Profile[] {
  const { real } = useDirectory.getState()
  samplesVisible = real.length < RETIRE_SAMPLES_AT
  const base = samplesVisible ? [...SAMPLES.map((p, i) => ({ ...sampleOnLand(p, i), sample: true })), ...real] : real
  const here = active.def?.id
  if (here === 'cityvizag') return [...base, ...CITY_PEOPLE]
  const walkers = CITY_PEOPLE.filter((p) => homeDistrict(p.location) === here).map((p, i) => ({
    // sampleOnLand only repositions people who already have a spot, so give the
    // generated walker one before it lands: without this it was skipped entirely.
    ...sampleOnLand({ ...p, spot: { x: 0, z: 0, face: 0 } }, i + 40),
    sample: true as const,
  }))
  return [...base.filter((p) => homeDistrict(p.location) === here), ...walkers]
}

export function usePeople(): Profile[] {
  useDirectory((s) => s.real)
  return getPeople()
}

export const hasSamples = () => samplesVisible

const TEST_PROFILE = process.env.NEXT_PUBLIC_TEST_PROFILE === '1' && typeof window !== 'undefined' && !new URLSearchParams(window.location.search).has('gatepreview')
/** Test build: Sivendra's own pre-filled profile, local only (nobody else sees it). Real sign-in is untouched. */
const TEST_ME: ProfileRow = {
  id: 'test-sivendra',
  name: 'Test Member',
  role: 'Founder',
  company: null,
  location: 'RK Beach',
  building: null,
  previously: null,
  open_to_work: false,
  skills: ['3D web', 'AI video'],
  portfolio: null,
  linkedin: null,
  x: null,
  character: withGender('founder', 'm'),
  spot: 'rk-promenade',
  status: 'approved',
  created_at: '2026-12-07T00:00:00Z',
}

export async function refreshDirectory() {
  if (TEST_PROFILE && !supabase) return useDirectory.setState({ me: TEST_ME, userId: TEST_ME.id, email: 'test@local', loaded: true, error: null })
  if (!supabase) return useDirectory.setState({ loaded: true, error: 'setup' })
  const { data: auth } = await supabase.auth.getSession()
  const user = auth.session?.user ?? null
  const { data, error } = await supabase.from('profiles').select('*')
  if (error) {
    const setup = error.code === 'PGRST205' || error.code === '42P01'
    if (setup) console.info('[directory] profiles table not found — run supabase/migrations/20261003193000_profiles.sql')
    return useDirectory.setState({ loaded: true, error: setup ? 'setup' : 'network', userId: user?.id ?? null, email: user?.email ?? null })
  }
  const rows = (data ?? []) as ProfileRow[]
  const approved = rows.filter((r) => r.status === 'approved')
  const me = user ? (rows.find((r) => r.id === user.id) ?? null) : null
  const slots = place(me && !approved.some((r) => r.id === me.id) ? [...approved, me] : approved)
  useDirectory.setState({
    real: approved.filter((r) => r.id !== user?.id).map((r) => rowToProfile(r, slots.get(r.id)!)),
    me,
    userId: user?.id ?? null,
    email: user?.email ?? null,
    error: null,
    loaded: true,
  })
}


if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __dir?: typeof useDirectory }).__dir = useDirectory
}
