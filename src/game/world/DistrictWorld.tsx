'use client'

import { lazy } from 'react'
import { useGame } from '../store'
import { getOsm } from '../districts/osmkit/all'
import { RKBeachWorld } from '../districts/rkbeach/World'
<<<<<<< HEAD

const CityWorld = lazy(() => import('../districts/city/CityWorld').then((m) => ({ default: m.CityWorld })))
const GenericWorld = lazy(() => import('../districts/osmkit/GenericWorld').then((m) => ({ default: m.GenericWorld })))
const HSRWorld = lazy(() => import('../districts/hsr/World').then((m) => ({ default: m.HSRWorld })))
const KoramangalaWorld = lazy(() => import('./World').then((m) => ({ default: m.World })))
=======
import { CityWorld } from '../districts/city/CityWorld'
import { CoastExtras } from '../districts/osmkit/CoastExtras'
>>>>>>> refs/remotes/zones/zone-g-coast

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'rkbeach') return <RKBeachWorld key="rkbeach" />
  if (district === 'cityvizag') return <CityWorld key="cityvizag" />
  const osm = getOsm(district)
<<<<<<< HEAD
  if (osm) return <GenericWorld key={district} data={osm.data} portal={osm.portal} zone={osm.zone} />
=======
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
>>>>>>> refs/remotes/zones/zone-g-coast
  if (district === 'hsr') return <HSRWorld key="hsr" />
  return <KoramangalaWorld key="koramangala" />
}
