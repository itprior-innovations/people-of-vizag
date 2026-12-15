/** Venue records: what a place is, what happens there, and where that came from.
 *
 * These are the sourced records for the signage names that had none. They attach to the list, not to
 * the scene: a record with a published coordinate can be walked to, and a record with no published
 * coordinate is a row with no marker and no stand. A place we can describe and cannot place is still
 * a place - dropping it would hide the evidence, and pinning it would invent one.
 */
import raw from '../districts/osmkit/venue-records.json'

export type VenueRecord = {
  name: string
  kind: string
  record_line: string
  there: string
  happens: string
  sources: string
  source_date: string
  lat: string
  lon: string
  has_coords: boolean
  walkable: string
  verdict: string
  name_change: string
  flag: string
  /** "listed only" when the record has no marker of its own, even if a footprint exists. */
  marker?: string
  marker_reason?: string
}

const ROWS = (raw as { rows: VenueRecord[] }).rows
const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '')
const BY = new Map(ROWS.map((r) => [k(r.name), r]))

/** The record for a row's name, or null when no sourced record exists. */
export const recordFor = (name: string): VenueRecord | null => BY.get(k(name)) ?? null
export const allRecords = (): VenueRecord[] => ROWS
/** One line a person can read: what the record says the place is, then where it came from. */
export const recordLine = (r: VenueRecord): string => [r.record_line, r.there].filter(Boolean).join(' - ')
