// Registers every built district (import once, early). RK Beach is the default.
import './koramangala'
import './hsr'
import './rkbeach'
import { OSM_DISTRICTS } from './osmkit/all'
import { activateDistrict } from './active'

const _q = (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('district')) || ''
export type StartDistrict = 'rkbeach' | keyof typeof OSM_DISTRICTS
export const START_DISTRICT: StartDistrict = _q in OSM_DISTRICTS ? (_q as keyof typeof OSM_DISTRICTS) : 'rkbeach'
activateDistrict(START_DISTRICT)

/** QA: ?district=rushikonda keeps you there instead of your home district. */
export const QA_DISTRICT = START_DISTRICT !== 'rkbeach'
