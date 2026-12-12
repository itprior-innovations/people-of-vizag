import { registerDistrict } from '../active'
import { buildData, type Raw } from './data'
import { portalColliders } from '../koramangala'
import type { DistrictId } from '../registry'
import type { V2 } from '../rkbeach/osm'
import type { Zone } from '../dwarakanagar/zone'

/** Register an OSM-built district. Data (c) OpenStreetMap contributors, ODbL. Heights INFERRED unless tagged. */
export function makeOsmDistrict(id: DistrictId, raw: unknown, label: string, zone?: Zone) {
  const data = buildData(raw as Raw)
  if (zone) {
    // Real OSM building:levels for the zone's blocks, matched to the footprint centres.
    for (const b of data.BUILDINGS) {
      const cx = (b.bb[0] + b.bb[1]) / 2
      const cz = (b.bb[2] + b.bb[3]) / 2
      let best: { x: number; z: number; l: number | null; h: number | null } | null = null
      let bd = 7
      for (const o of zone.heights) {
        const d = Math.hypot(o.x - cx, o.z - cz)
        if (d < bd) {
          bd = d
          best = o
        }
      }
      if (best) {
        const h = best.h ?? (best.l ? best.l * 3.2 + 0.6 : 0)
        if (h > 0) {
          b.h = h
          b.inferred = false
        }
      }
    }
  }
  const [sx, sz] = data.spawn
  const xs: number[] = [sx]
  const zs: number[] = [sz]
  const eat = (p: V2[]) => p.forEach((q) => { xs.push(q[0]); zs.push(q[1]) })
  data.roads.forEach((r) => eat(r.p))
  data.areas.forEach((a) => eat(a.p))
  data.buildings.forEach((b) => eat((b as unknown as { p: V2[] }).p || []))
  const M = 80
  const bbox: [number, number, number, number] = [Math.min(...xs) - M, Math.max(...xs) + M, Math.min(...zs) - M, Math.max(...zs) + M]
  const portal = { x: sx + 14, z: sz, face: Math.PI }
  const at = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('at') : null // QA: ?at=x,z,face
  const atv = at ? at.split(',').map(Number) : null
  const home = zone ? zone.spawn : { x: sx, z: sz, face: data.face ?? 0 }
  const spawn = atv && atv.length >= 2 && atv.every(Number.isFinite) ? { x: atv[0], z: atv[1], face: atv[2] ?? home.face } : home
  const slot = (dx: number, dz: number): [number, number, number] => [spawn.x + dx, spawn.z + dz, 0]
  // Names straight from OSM tags (as mapped by contributors, not independently verified).
  const clean = (n: string) => n.split(';')[0].trim().toUpperCase().slice(0, 40)
  const named = [
    ...data.BUILDINGS.filter((b) => b.name).map((b) => ({ x: (b.bb[0] + b.bb[1]) / 2, z: (b.bb[2] + b.bb[3]) / 2, r: 22, label: clean(b.name) })),
    ...data.areas.filter((a) => a.n && a.p.length > 3).map((a) => ({ x: a.p.reduce((t, q) => t + q[0], 0) / a.p.length, z: a.p.reduce((t, q) => t + q[1], 0) / a.p.length, r: 40, label: clean(a.n) })),
  ].slice(0, 250)
  registerDistrict({
    id,
    bbox,
    colliders: [
      ...data.colliders,
      ...portalColliders(portal.x, portal.z, portal.face),
      // A monument is solid: without this a player walks through the clock tower's plinth.
      ...(zone?.monuments ?? []).map((m) => {
        const h = m.half ?? 3
        return { min: [m.x - h, 0, m.z - h] as [number, number, number], max: [m.x + h, 20, m.z + h] as [number, number, number] }
      }),
    ],
    ground: () => 0,
    blocked: (x, z) => data.isSea(x, z),
    surface: (x, z) => data.surface(x, z),
    landmarks: [
      { x: portal.x, z: portal.z, r: 8, label: 'PORTAL PLAZA' },
      ...(zone?.extraLandmarks ?? []),
      ...(zone
        ? [
            { x: (zone.park ? zone.park.reduce((t, q) => t + q[0], 0) / zone.park.length : zone.spawn.x), z: (zone.park ? zone.park.reduce((t, q) => t + q[1], 0) / zone.park.length : zone.spawn.z), r: 55, label: 'DIAMOND PARK' },
            { x: (zone.terminal[0] + zone.terminal[1]) / 2, z: (zone.terminal[2] + zone.terminal[3]) / 2, r: 70, label: 'RTC COMPLEX' },
          ]
        : []),
      ...named,
      { x: spawn.x, z: spawn.z, r: 600, label },
    ],
    places: zone?.extraLandmarks ?? [],
    area: label,
    spawn,
    portal,
    arrival: { x: portal.x, z: portal.z - 6.5, face: Math.PI },
    spots: { [`${id}-road`]: { label, blurb: 'On the main road', slots: [slot(4, 2), slot(9, 0), slot(-5, 4)] } },
    breaks: [],
    trees: [],
    radio: null,
    orbit: [spawn.x, 8, spawn.z - 20],
  })
  return { data, portal, zone }
}
