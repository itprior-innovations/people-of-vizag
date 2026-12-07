// Registers every built district (import once, early). RK Beach is the default.
import './koramangala'
import './hsr'
import './rkbeach'
import './rushikonda'
import { activateDistrict } from './active'

export const START_DISTRICT = ((typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('district')) || 'rkbeach') === 'rushikonda' ? 'rushikonda' : 'rkbeach'
activateDistrict(START_DISTRICT)

/** QA: ?district=rushikonda keeps you there instead of your home district. */
export const QA_DISTRICT = START_DISTRICT !== 'rkbeach'
