// Documents on a quote (GET /api/portal/quotes/:id/documents): one release-form row per car, then the rest.
// The rows follow the web's PortalQuoteDocumentsSection: a car's own release, else a release for the whole
// quote (older bookings, staff uploads), else the customer's "not required" answer.
import type { OrderDocument } from '../../api/customer';

import { t } from '../../i18n';
export type ReleaseVehicle = { vin: string | null; year: string; make: string; model: string; release_not_required: boolean };
export type QuoteDocuments = { ok: true; documents: OrderDocument[]; vehicles?: ReleaseVehicle[] };
export type ReleaseRow = { key: string; vin: string | null; title: string; document: OrderDocument | null; coversAll: boolean; notRequired: boolean };

export function releaseRows(vehicles: ReleaseVehicle[], documents: OrderDocument[], fallbackTitle = t('This quote')): ReleaseRow[] {
  const releases = documents.filter(doc => doc.document_type === 'vehicle_release');
  const wholeQuote = releases.find(doc => !doc.vehicle_vin) ?? null;
  if (!vehicles.length) return [{ key: 'quote', vin: null, title: fallbackTitle, document: wholeQuote, coversAll: false, notRequired: false }];
  return vehicles.map((vehicle, index) => {
    const own = vehicle.vin ? releases.find(doc => doc.vehicle_vin === vehicle.vin) ?? null : null;
    return { key: vehicle.vin ?? `vehicle-${index}`, vin: vehicle.vin, title: [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || t('Vehicle {0}', [index + 1]),
      document: own ?? wholeQuote, coversAll: !own && Boolean(wholeQuote) && vehicles.length > 1, notRequired: vehicle.release_not_required };
  });
}
export const otherDocuments = (documents: OrderDocument[]) => documents.filter(doc => doc.document_type !== 'vehicle_release');
/** What a release row says under the car's name. */
export function releaseStatus(row: ReleaseRow): { label: string; tone: 'success' | 'neutral' | 'warning' } {
  if (row.document) return { label: row.coversAll ? t('Covered by the release for the whole quote') : t('Release form attached'), tone: 'success' };
  if (row.notRequired) return { label: t('Not required'), tone: 'neutral' };
  return { label: t('No release form yet'), tone: 'warning' };
}
/** Quote document types the customer may add besides release forms (the server's ALLOWED_TYPES). */
export const OTHER_DOCUMENT_TYPES = [
  { value: 'other', label: 'Document' }, { value: 'bol', label: 'Bill of lading' }, { value: 'inspection_report', label: 'Inspection report' },
] as const;
