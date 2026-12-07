'use client'

import { useGame } from '../store'
import { World as KoramangalaWorld } from './World'
import { HSRWorld } from '../districts/hsr/World'
import { GenericWorld } from '../districts/osmkit/GenericWorld'
import { OSM_DISTRICTS } from '../districts/osmkit/all'
import { RKBeachWorld } from '../districts/rkbeach/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'rkbeach') return <RKBeachWorld key="rkbeach" />
  const osm = OSM_DISTRICTS[district as keyof typeof OSM_DISTRICTS]
  if (osm) return <GenericWorld key={district} data={osm.data} portal={osm.portal} />
  if (district === 'hsr') return <HSRWorld key="hsr" />
  return <KoramangalaWorld key="koramangala" />
}
