import { makeOsmDistrict } from './make'
import type { DistrictId } from '../registry'

// Every OSM-built district, loaded on demand (one chunk each) so the first load stays small.
// Data (c) OpenStreetMap contributors, ODbL, fetched 2026-12-07.
// Building heights are INFERRED by type unless OSM tags levels/height.
const LABELS = {
  rushikonda: 'RUSHIKONDA',
  lawsonsbay: 'LAWSONS BAY',
  jagadamba: 'JAGADAMBA JUNCTION',
  mvpcolony: 'MVP COLONY',
  maddilapalem: 'MADDILAPALEM',
  nad: 'NAD JUNCTION',
  siripuram: 'SIRIPURAM',
  dwarakanagar: 'DWARAKA NAGAR',
  gajuwaka: 'GAJUWAKA',
  simhachalam: 'SIMHACHALAM',
  araku: 'ARAKU VALLEY',
} as const
export type OsmSlug = keyof typeof LABELS
export const isOsmSlug = (s: string): s is OsmSlug => s in LABELS

const LOADERS: Record<OsmSlug, () => Promise<{ default: unknown }>> = {
  rushikonda: () => import('../rushikonda/osm.json'),
  lawsonsbay: () => import('../lawsonsbay/osm.json'),
  jagadamba: () => import('../jagadamba/osm.json'),
  mvpcolony: () => import('../mvpcolony/osm.json'),
  maddilapalem: () => import('../maddilapalem/osm.json'),
  nad: () => import('../nad/osm.json'),
  siripuram: () => import('../siripuram/osm.json'),
  dwarakanagar: () => import('../dwarakanagar/osm.json'),
  gajuwaka: () => import('../gajuwaka/osm.json'),
  simhachalam: () => import('../simhachalam/osm.json'),
  araku: () => import('../araku/osm.json'),
}

type Built = ReturnType<typeof makeOsmDistrict>
const loaded = new Map<string, Built>()
export const getOsm = (slug: string) => loaded.get(slug)
export async function loadOsm(slug: string): Promise<void> {
  if (!isOsmSlug(slug) || loaded.has(slug)) return
  const m = await LOADERS[slug]()
  // A zone ships its own block plan: Dwaraka Nagar has shop names, levels, the park and the bus
  // station; Jagadamba Junction has the cinema fascia and the bus bay the photographs show.
  const zone =
    slug === 'dwarakanagar'
      ? (await import('../dwarakanagar/zone')).DWARAKA_ZONE
      : slug === 'jagadamba'
        ? (await import('../jagadamba/zone')).JAGADAMBA_ZONE
        : undefined
  loaded.set(slug, makeOsmDistrict(slug as DistrictId, m.default, LABELS[slug], zone))
}
