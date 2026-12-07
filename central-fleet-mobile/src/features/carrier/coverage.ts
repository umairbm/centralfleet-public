// Pure coverage edits. Same shape the server stores (carrier-coverage.ts CoverageInput).
import type { CatalogueZone, Coverage, CoverageArea } from '../../api/carrier';

export const hasZone = (coverage: Coverage, zoneId: string) => coverage.areas.some(area => area.zone_id === zoneId);
export const hasProvince = (coverage: Coverage, country: 'CA' | 'US', code: string) =>
  coverage.areas.some(area => !area.zone_id && area.country === country && area.province === code);
export const areaCount = (coverage: Coverage) => coverage.areas.length;

export function toggleZone(areas: CoverageArea[], zone: Pick<CatalogueZone, 'id' | 'province'>): CoverageArea[] {
  return areas.some(area => area.zone_id === zone.id) ? areas.filter(area => area.zone_id !== zone.id)
    : [...areas, { zone_id: zone.id, country: 'CA', province: zone.province, excluded_city_keys: [] }];
}
export function toggleProvince(areas: CoverageArea[], country: 'CA' | 'US', code: string): CoverageArea[] {
  const match = (area: CoverageArea) => !area.zone_id && area.country === country && area.province === code;
  return areas.some(match) ? areas.filter(area => !match(area)) : [...areas, { zone_id: null, country, province: code, excluded_city_keys: [] }];
}
/** Untick or tick one city inside a selected zone. Unticking the last city removes the zone, as the server does. */
export function toggleCity(areas: CoverageArea[], zone: Pick<CatalogueZone, 'id' | 'cities'>, cityKey: string): CoverageArea[] {
  return areas.flatMap(area => {
    if (area.zone_id !== zone.id) return [area];
    const excluded = area.excluded_city_keys.includes(cityKey) ? area.excluded_city_keys.filter(key => key !== cityKey) : [...area.excluded_city_keys, cityKey];
    return excluded.length >= zone.cities.length ? [] : [{ ...area, excluded_city_keys: excluded }];
  });
}
