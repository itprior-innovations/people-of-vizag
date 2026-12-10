import { DISTRICTS, districtInfo, type DistrictId } from './registry'

/** Only published, built districts can be selected by URL or through a portal. */
export function resolveDistrict(requested: string | null): DistrictId {
  return DISTRICTS.find((d) => d.built && d.id === requested)?.id ?? 'rkbeach'
}

export function entryTitle(id: DistrictId): string {
  return id === 'cityvizag' ? 'VIZAG CITY · JAGADAMBA JUNCTION' : districtInfo(id).title
}
