import type { Profile } from '../../people/profiles'

// DEMO people for the whole-city walkers: fictional, sample-flagged, Vizag-flavoured.
// They exist so a walker can be focused and opened with [E] like any PoB profile.
// The walking body lives in CityWorld's CityWalkers; this is its directory half.

export const CITY_WALK_CHARS = ['designer', 'developer', 'founder', 'maker', 'creative', 'pm', 'rockstar', 'investor', 'hero', 'moonshot']
export const CITY_WALK_NAMES = [
  'ARJUN', 'BHAVYA', 'CHARAN', 'DIVYA', 'ESWAR', 'FARHANA', 'GANESH', 'HARSHA',
  'INDU', 'JAGAN', 'KEERTHI', 'LOKESH', 'MOUNIKA', 'NITIN', 'PRANAV', 'SIREESHA',
  'TEJA', 'UPENDRA', 'VARSHA', 'WILSON', 'YASHODA', 'ZUBAIR', 'ANITHA', 'BHARGAV',
]
export const CITY_WALK_ROLES: Record<string, string> = {
  designer: 'Designer', developer: 'Developer', founder: 'Founder', maker: 'Maker',
  creative: 'Artist', pm: 'Product Manager', rockstar: 'Musician', investor: 'Investor',
  hero: 'Student', moonshot: 'Engineer',
}
const CITY_WALK_AREAS = [
  'RK Beach', 'Jagadamba Junction', 'Siripuram', 'Dwaraka Nagar', 'MVP Colony',
  'Maddilapalem', 'Gajuwaka', 'Rushikonda', 'Lawsons Bay', 'NAD Junction',
  'Simhachalam', 'Araku Valley',
]
const CITY_WALK_STATUSES = [
  { emoji: '☕', text: 'Up for a coffee chat' },
  { emoji: '💼', text: 'Looking for my next opportunity' },
  { emoji: '🚀', text: 'Building something new' },
  { emoji: '👋', text: 'New in Vizag, say hi!' },
  { emoji: '🤝', text: 'Open to collaborating' },
  { emoji: '💡', text: 'Happy to exchange ideas' },
]

export const CITY_PEOPLE: Profile[] = CITY_WALK_NAMES.map((n, i) => ({
  id: `city-walker-${i}`,
  name: n,
  role: CITY_WALK_ROLES[CITY_WALK_CHARS[i % CITY_WALK_CHARS.length]],
  company: '',
  location: CITY_WALK_AREAS[i % CITY_WALK_AREAS.length],
  openToWork: i % 4 === 0,
  skills: [],
  links: {},
  character: CITY_WALK_CHARS[i % CITY_WALK_CHARS.length],
  sample: true,
  status: { ...CITY_WALK_STATUSES[i % CITY_WALK_STATUSES.length], expiresAt: null },
}))
