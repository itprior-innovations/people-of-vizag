// Registers every built district (import once, early). RK Beach is the default.
import './koramangala'
import './hsr'
import './rkbeach'
import { isOsmSlug } from './osmkit/all'
import { activateDistrict } from './active'

const _q = (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('district')) || ''
export const QA_SLUG = isOsmSlug(_q) ? _q : ''
export const START_DISTRICT = 'rkbeach' as const
activateDistrict(START_DISTRICT)

/** QA: ?district=rushikonda keeps you there instead of your home district. */
export const QA_DISTRICT = QA_SLUG !== ''
