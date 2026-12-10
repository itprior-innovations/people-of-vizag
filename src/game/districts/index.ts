// Registers every built district (import once, early). RK Beach is the default.
import './koramangala'
import './hsr'
import './rkbeach'
import './city'
import { activateDistrict } from './active'
import { resolveDistrict } from './entry'

const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('district') : null
export const START_DISTRICT = 'rkbeach' as const
export const ENTRY_DISTRICT = resolveDistrict(query)
export const QA_DISTRICT = query === ENTRY_DISTRICT
activateDistrict(START_DISTRICT)
