import { makeOsmDistrict } from '../osmkit/make'
import raw from './osm.json'

// Jagadamba Junction from OpenStreetMap (ODbL, (c) OpenStreetMap contributors), fetched 2026-12-07. Heights INFERRED.
const made = makeOsmDistrict('jagadamba', raw, 'JAGADAMBA JUNCTION')
export const JAG = made.data
export const JAG_PORTAL = made.portal
