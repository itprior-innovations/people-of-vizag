import { C } from '../../lib/palette'

// The districts of the city (CLAUDE.md Phase 6). Built one at a time —
// unbuilt districts show as "coming soon" at the portal.

export type DistrictId = 'koramangala' | 'hsr' | 'bellandur' | 'whitefield' | 'domlur' | 'rkbeach' | 'jagadamba' | 'rushikonda' | 'lawsonsbay' | 'araku' | 'mvpcolony' | 'maddilapalem' | 'nad' | 'siripuram' | 'dwarakanagar' | 'gajuwaka' | 'simhachalam' | 'cityvizag'
export type DistrictInfo = {
  id: DistrictId
  /** Matches a profile's `location`. */
  name: string
  title: string
  kn: string
  identity: string
  accent: string
  built: boolean
}

export const DISTRICTS: DistrictInfo[] = [
  { id: 'rkbeach', name: 'RK Beach', title: 'RK BEACH', kn: 'ఆర్.కే. బీచ్', identity: 'Seafront · Promenade district', accent: '#2E7EA6', built: true },
  { id: 'jagadamba', name: 'Jagadamba Junction', title: 'JAGADAMBA JUNCTION', kn: 'జగదాంబ జంక్షన్', identity: 'Shopping · Cinema district', accent: C.FLAME, built: true },
  { id: 'rushikonda', name: 'Rushikonda', title: 'RUSHIKONDA', kn: 'రుషికొండ', identity: 'Beach · Hills district', accent: '#1F8A70', built: true },
  { id: 'lawsonsbay', name: 'Lawsons Bay', title: 'LAWSONS BAY', kn: 'లాసన్స్ బే', identity: 'Beach · Colony district', accent: '#0E7C86', built: true },
  { id: 'araku', name: 'Araku Valley', title: 'ARAKU VALLEY', kn: 'అరకు లోయ', identity: 'Coffee · Hills getaway', accent: '#8A5A3C', built: true },
  { id: 'mvpcolony', name: 'MVP Colony', title: 'MVP COLONY', kn: 'ఎంవీపీ కాలనీ', identity: 'Residential · Food streets', accent: '#B5651D', built: true },
  { id: 'maddilapalem', name: 'Maddilapalem', title: 'MADDILAPALEM', kn: 'మద్దిలపాలెం', identity: 'Hospitals · Bus depot · Markets', accent: '#B5651D', built: true },
  { id: 'nad', name: 'NAD Junction', title: 'NAD JUNCTION', kn: 'ఎన్ఏడీ జంక్షన్', identity: 'Highway junction · Flyovers · Workshops', accent: '#9A6B2E', built: true },
  { id: 'siripuram', name: 'Siripuram', title: 'SIRIPURAM', kn: 'సిరిపురం', identity: 'Central · Institutions', accent: '#6A4A8A', built: true },
  { id: 'dwarakanagar', name: 'Dwaraka Nagar', title: 'DWARAKA NAGAR', kn: 'ద్వారకా నగర్', identity: 'Commercial · Old city centre', accent: '#2E7EA6', built: true },
  { id: 'gajuwaka', name: 'Gajuwaka', title: 'GAJUWAKA', kn: 'గాజువాక', identity: 'Western suburb · Markets', accent: '#9A6B2E', built: true },
  { id: 'cityvizag', name: 'Vizag City', title: 'VISAKHAPATNAM', kn: 'విశాఖపట్నం', identity: 'Whole city · every OSM street', accent: '#B03A2E', built: true },
  { id: 'simhachalam', name: 'Simhachalam', title: 'SIMHACHALAM', kn: 'సింహాచలం', identity: 'Hill temple district', accent: '#C2570A', built: true },
]

export const districtInfo = (id: DistrictId) => DISTRICTS.find((d) => d.id === id)!

/** Where a person lives in the game. Unknown / legacy locations count as RK Beach. */
export function districtOfLocation(location: string): DistrictInfo {
  return DISTRICTS.find((d) => d.name.toLowerCase() === location.toLowerCase()) ?? DISTRICTS[0]
}

/**
 * Where someone says they are. profiles.location is one text field (≤ 40): a district's name, another
 * area of Vizag as typed ("MVP Colony"), or another city with a leading "@" ("@Hyderabad"). Anything that
 * isn't a built district visits RK Beach.
 */
export type PlaceKind = 'district' | 'blr' | 'city'
export const CITY_MARK = '@'

export function placeKind(location: string): PlaceKind {
  if (location.startsWith(CITY_MARK)) return 'city'
  return DISTRICTS.some((d) => d.name.toLowerCase() === location.toLowerCase()) ? 'district' : 'blr'
}

/** The place as typed, without the city mark. */
export const placeName = (location: string) => (location.startsWith(CITY_MARK) ? location.slice(1) : location)

/** For display: "MVP Colony, Vizag" · "Hyderabad". */
export const placeLabel = (location: string) =>
  placeKind(location) === 'city' ? placeName(location) : `${placeName(location)}, Vizag`

/** The district a person actually appears in right now (visitors stay on RK Beach). */
export function homeDistrict(location: string): DistrictId {
  const d = districtOfLocation(location)
  return d.built ? d.id : 'rkbeach'
}
