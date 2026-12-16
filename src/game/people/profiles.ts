import type { Status } from '../status'
// SAMPLE PROFILES — fictional people and companies, for prototyping only.
// Replace with real, consented profiles before sharing publicly.

export type Profile = {
  id: string
  name: string
  role: string
  company: string
  /** Where in Vizag they say they're from (not where they stand in the scene). */
  location: string
  building?: string
  previously?: string
  openToWork: boolean
  skills: string[]
  links: { portfolio?: string; linkedin?: string; x?: string }
  /** Character style from the roster. */
  character: string
  /** Where they spend time in the district. Either a fixed spot or a looping walk. */
  spot?: { x: number; z: number; face: number }
  path?: [number, number][]
  pause?: number
  /** Fictional sample person (not a real profile). */
  sample?: boolean
  /** Their status above the nameplate (Phase 5F): a short line + emoji. */
  status?: Status
}

const PI = Math.PI

export const PEOPLE: Profile[] = [
  {
    id: 'sireesha',
    status: { emoji: '☕', text: 'Up for a coffee chat about design systems', expiresAt: null },
    name: 'SIREESHA NAIDU',
    role: 'Product Designer',
    company: 'Konda Labs',
    location: 'RK Beach',
    building: 'Tide — a UI kit for logistics apps',
    previously: 'PortStar',
    skills: ['Figma', 'Prototyping', 'Design systems'],
    openToWork: false,
    links: {},
    character: 'designer',
    spot: { x: -13.5, z: -8.3, face: PI },
  },
  {
    id: 'divya',
    status: { emoji: '👀', text: 'Looking for a frontend co-founder', expiresAt: null },
    name: 'DIVYA MOKA',
    role: 'Founder',
    company: 'Araku Roasters',
    location: 'RK Beach',
    building: 'Bean-to-cup subscriptions for Araku coffee',
    skills: ['Coffee', 'D2C', 'Storytelling'],
    openToWork: false,
    links: {},
    character: 'founder',
    spot: { x: -8, z: -8.3, face: PI - 0.4 },
  },
  {
    id: 'arjunvarma',
    name: 'ARJUN VARMA',
    role: 'Naval Architect',
    company: 'Hindustan Shipyard',
    location: 'RK Beach',
    previously: 'Indian Navy, two decades at sea',
    skills: ['Ship design', 'Marine systems', 'Mentoring'],
    openToWork: false,
    links: {},
    character: 'investor',
    spot: { x: 10, z: 24.5, face: -0.5 },
  },
  {
    id: 'raviteja',
    name: 'RAVI TEJA',
    role: 'Design Engineer',
    company: 'PortTech',
    location: 'RK Beach',
    building: 'CraneCam — port ops dashboards',
    skills: ['React', 'Three.js', 'Data viz'],
    openToWork: true,
    links: {},
    // Street clothes. The developer rig is a gold-and-white costume that reads as an astronaut on a
    // beach road; the person, their role and their tagline stay, only the rig changes. hero is an
    // otherwise unused rig, so this person does not become a twin of the designer on line 44.
    character: 'hero',
    path: [
      [-38, 11],
      [38, 11],
    ],
    pause: 1,
  },
  {
    id: 'santosh',
    status: { emoji: '📷', text: 'Shooting sunrise timelapses all month', expiresAt: null },
    name: 'SANTOSH PATNAIK',
    role: 'Filmmaker',
    company: 'Eastern Frames',
    location: 'RK Beach',
    building: 'A documentary on the submarine museum',
    skills: ['Direction', 'Cinematography', 'Drones'],
    openToWork: true,
    links: {},
    character: 'rockstar',
    path: [
      [-20, 20],
      [20, 20],
    ],
    pause: 0.8,
  },
  {
    id: 'meghana',
    status: { emoji: '💼', text: 'Hiring two baristas and a pastry chef!', expiresAt: null },
    name: 'MEGHANA RAJU',
    role: 'Cafe Owner',
    company: 'Coral Cafe',
    location: 'RK Beach',
    building: 'Coral Cafe — sea-view brunch spot',
    skills: ['Hospitality', 'Branding', 'Menus'],
    openToWork: false,
    links: {},
    character: 'creative',
    spot: { x: -18, z: -8.3, face: PI },
  },
  {
    id: 'kiran',
    status: { emoji: '🧪', text: 'Shipping v2 this week — need beta testers', expiresAt: null },
    name: 'KIRAN DASARI',
    role: 'Indie Hacker',
    company: 'Solo',
    location: 'RK Beach',
    building: 'FishCast — tide times for Vizag fishers',
    skills: ['Mobile', 'Maps', 'Shipping fast'],
    openToWork: false,
    links: {},
    character: 'maker',
    spot: { x: -28, z: 11, face: PI / 2 },
  },
  {
    id: 'padma',
    name: 'DR. PADMA VOLETI',
    role: 'Professor',
    company: 'Andhra University',
    location: 'RK Beach',
    previously: 'Two startups, one exit',
    skills: ['Product strategy', 'Marine biology', 'Teaching'],
    openToWork: false,
    links: {},
    character: 'pm',
    path: [
      [24, 11.5],
      [-24, 11.5],
    ],
    pause: 3,
  },
  {
    id: 'zoya',
    status: { emoji: '', text: 'New in Vizag, say hi!', expiresAt: null },
    name: 'ZOYA SHEIKH',
    role: 'Interaction Designer',
    company: 'Orbit Forge',
    location: 'RK Beach',
    building: 'Mission-control UI',
    skills: ['Interaction', 'Data viz', 'Spacetech'],
    openToWork: false,
    links: {},
    character: 'moonshot',
    spot: { x: 6, z: 14.2, face: 0 },
  },
  {
    id: 'surya',
    name: 'SURYA TEJA',
    role: 'Creative Technologist',
    company: 'Byte Mela',
    location: 'RK Beach',
    building: 'Robots that sketch',
    skills: ['Creative coding', 'Robotics', '3D'],
    openToWork: true,
    links: {},
    character: 'bot',
    spot: { x: 24, z: 13.6, face: 0 },
  },
]
