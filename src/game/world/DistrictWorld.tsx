'use client'

import { useGame } from '../store'
import { World as KoramangalaWorld } from './World'
import { HSRWorld } from '../districts/hsr/World'
import { GenericWorld } from '../districts/osmkit/GenericWorld'
import { RUSH, RUSH_PORTAL } from '../districts/rushikonda'
import { JAG, JAG_PORTAL } from '../districts/jagadamba'
import { RKBeachWorld } from '../districts/rkbeach/World'

/** Only the active district is mounted — travelling unmounts the old one. */
export function DistrictWorld() {
  const district = useGame((s) => s.district)
  if (district === 'rkbeach') return <RKBeachWorld key="rkbeach" />
  if (district === 'rushikonda') return <GenericWorld key="rushikonda" data={RUSH} portal={RUSH_PORTAL} />
  if (district === 'jagadamba') return <GenericWorld key="jagadamba" data={JAG} portal={JAG_PORTAL} />
  if (district === 'hsr') return <HSRWorld key="hsr" />
  return <KoramangalaWorld key="koramangala" />
}
