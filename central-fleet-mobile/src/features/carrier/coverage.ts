// Pure coverage edits. Same shape the server stores (carrier-coverage.ts CoverageInput).
import type { CatalogueZone, Coverage, CoverageArea, FleetProfile } from '../../api/carrier';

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

// Fleet profile (the web carrier profile page's "Fleet profile" card). The server keeps the labels as typed.
export const FLEET_EQUIPMENT = ['Open', 'Enclosed', 'Flatbed', 'Driveaway'];
export const FLEET_VEHICLE_TYPES = ['Sedan', 'SUV', 'Pickup', 'Van', 'Inoperable', 'Oversized'];
export const FLEET_SERVICES = ['Inoperable', 'EV', 'Auction pickup', 'Dealer trades', 'Cross-border', 'Heavy duty', 'Commercial'];
export type FleetForm = { equipment: string[]; vehicle_types: string[]; services: string[]; preferred_routes: string; blackout_notes: string };
/** The saved profile as a complete form (the server replaces the whole profile on save). Values saved on the web outside these lists are kept. */
export function fleetForm(profile: FleetProfile | null | undefined): FleetForm {
  const list = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  return { equipment: list(profile?.equipment), vehicle_types: list(profile?.vehicle_types), services: list(profile?.services),
    preferred_routes: typeof profile?.preferred_routes === 'string' ? profile.preferred_routes : '', blackout_notes: typeof profile?.blackout_notes === 'string' ? profile.blackout_notes : '' };
}
export const toggleItem = (items: string[], item: string) => items.includes(item) ? items.filter(value => value !== item) : [...items, item];
/** PATCH /api/carriers/profile body; notes trimmed to a sensible length. */
export const fleetPayload = (form: FleetForm) => ({ action: 'fleet' as const, equipment: form.equipment, vehicle_types: form.vehicle_types, services: form.services,
  preferred_routes: form.preferred_routes.trim().slice(0, 1000), blackout_notes: form.blackout_notes.trim().slice(0, 1000) });
