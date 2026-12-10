'use client'

import { useGame } from '../store'
import { World as KoramangalaWorld } from './World'
import { HSRWorld } from '../districts/hsr/World'
import { GenericWorld } from '../districts/osmkit/GenericWorld'
import { getOsm } from '../districts/osmkit/all'
import { RKBeachWorld } from '../districts/rkbeach/World'
import { CityWorld } from '../districts/city/CityWorld'
import { CoastExtras } from '../districts/osmkit/CoastExtras'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'rkbeach') return <RKBeachWorld key="rkbeach" />
  if (district === 'cityvizag') return <CityWorld key="cityvizag" />
  const osm = getOsm(district)
  if (osm) {
    // The coast districts carry street furniture the inland ones do not need.
    const coast = district === 'lawsonsbay' || district === 'rushikonda'
    return (
      <>
        <GenericWorld key={district} data={osm.data} portal={osm.portal} />
        {coast && <CoastExtras key={`${district}-coast`} data={osm.data} />}
      </>
    )
  }
  if (district === 'hsr') return <HSRWorld key="hsr" />
  return <KoramangalaWorld key="koramangala" />
}
