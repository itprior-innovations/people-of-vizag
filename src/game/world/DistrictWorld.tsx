'use client'

import { useGame } from '../store'
import { World as KoramangalaWorld } from './World'
import { HSRWorld } from '../districts/hsr/World'
import { GenericWorld } from '../districts/osmkit/GenericWorld'
import { getOsm } from '../districts/osmkit/all'
import { RKBeachWorld } from '../districts/rkbeach/World'
import { CityWorld } from '../districts/city/CityWorld'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'rkbeach') return <RKBeachWorld key="rkbeach" />
  if (district === 'cityvizag') return <CityWorld key="cityvizag" />
  const osm = getOsm(district)
  if (osm) return <GenericWorld key={district} data={osm.data} portal={osm.portal} zone={osm.zone} />
  if (district === 'hsr') return <HSRWorld key="hsr" />
  return <KoramangalaWorld key="koramangala" />
}
