// Registers every built district (import once, early). RK Beach is the default.
import './koramangala'
import './hsr'
import './rkbeach'
import './rushikonda'
import './jagadamba'
import { activateDistrict } from './active'

const _q = (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('district')) || ''
export const START_DISTRICT: 'rkbeach' | 'rushikonda' | 'jagadamba' = _q === 'rushikonda' || _q === 'jagadamba' ? _q : 'rkbeach'
activateDistrict(START_DISTRICT)

/** QA: ?district=rushikonda keeps you there instead of your home district. */
export const QA_DISTRICT = START_DISTRICT !== 'rkbeach'
