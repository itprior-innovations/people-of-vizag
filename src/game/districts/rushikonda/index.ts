import { makeOsmDistrict } from '../osmkit/make'
import raw from './osm.json'

// Rushikonda from OpenStreetMap (ODbL, (c) OpenStreetMap contributors), fetched 2026-12-07.
const made = makeOsmDistrict('rushikonda', raw, 'RUSHIKONDA')
export const RUSH = made.data
export const RUSH_PORTAL = made.portal
