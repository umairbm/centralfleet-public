// Pure quote rules for rate requests and My rates. They mirror the server's checks
// (carrier-route-quote-validation.ts) so the person sees problems before sending.
import { VEHICLE_TYPES, vehicleTypeLabel, type RouteRequest, type VehicleType } from '../../api/carrier';

export type QuoteDraft = {
  rates: Partial<Record<VehicleType, string>>; na: Partial<Record<VehicleType, boolean>>;
  transit: string; contractEnd: string; notes: string; fuelIncluded: boolean; fuelPercent: string;
};
export type QuoteBody = {
  rates: Partial<Record<VehicleType, { carrier_rate: number | null; customer_rate: null; na?: true }>>;
  notes: string | null; contract_end_date: string | null; transit_estimate: string | null;
  fuel_included: boolean; fuel_surcharge_percent: number | null;
};
export const emptyQuote = (): QuoteDraft => ({ rates: {}, na: {}, transit: '', contractEnd: '', notes: '', fuelIncluded: true, fuelPercent: '' });

const MAX_RATE = 100_000;
/** Parses "1 250,50" / "$1,250.50" style amounts. Null when it is not a positive amount. */
export function parseAmount(raw: string): number | null {
  const text = raw.replace(/[\s$]/g, '').replace(/,(\d{2})$/, '.$1').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const value = Number(text);
  return value > 0 && value < MAX_RATE ? value : null;
}
/** "3", "3 days", "4-5" are fine; the server accepts 1..365 days. */
export function transitError(raw: string, required: boolean): string | null {
  const text = raw.trim().replace(/\s*days?$/i, '').trim();
  if (!text) return required ? 'Transit days are required for this request.' : null;
  const range = /^(\d{1,3})\s*-\s*(\d{1,3})$/.exec(text);
  if (range) return Number(range[1]) >= 1 && Number(range[2]) >= Number(range[1]) && Number(range[2]) <= 365 ? null : 'Enter transit days between 1 and 365.';
  if (!/^\d{1,3}$/.test(text)) return 'Enter transit days as a number, for example 3 or 4-5.';
  const days = Number(text);
  return days >= 1 && days <= 365 ? null : 'Enter transit days between 1 and 365.';
}

export function buildQuote(draft: QuoteDraft, options: { types: VehicleType[]; requireTransit: boolean; today: string }): { body: QuoteBody } | { error: string } {
  const rates: QuoteBody['rates'] = {};
  let priced = 0;
  for (const type of options.types) {
    if (draft.na[type]) { rates[type] = { carrier_rate: null, customer_rate: null, na: true }; continue; }
    const raw = draft.rates[type]?.trim() ?? '';
    if (!raw) continue;
    const amount = parseAmount(raw);
    if (amount === null) return { error: `Enter a valid rate for ${vehicleTypeLabel[type]}.` };
    rates[type] = { carrier_rate: amount, customer_rate: null }; priced++;
  }
  if (!priced) return { error: 'Enter a rate for at least one vehicle type.' };
  const transit = transitError(draft.transit, options.requireTransit);
  if (transit) return { error: transit };
  if (draft.contractEnd && (!/^\d{4}-\d{2}-\d{2}$/.test(draft.contractEnd) || draft.contractEnd < options.today)) return { error: 'The price end date must be today or later.' };
  let fuel: number | null = null;
  if (!draft.fuelIncluded && draft.fuelPercent.trim()) {
    fuel = Number(draft.fuelPercent.trim().replace(',', '.'));
    if (!Number.isFinite(fuel) || fuel < 0 || fuel > 999.99) return { error: 'Enter a fuel surcharge between 0 and 999.99 %.' };
  }
  if (draft.notes.length > 2000) return { error: 'Keep notes under 2000 characters.' };
  return { body: {
    rates, notes: draft.notes.trim() || null, contract_end_date: draft.contractEnd || null,
    transit_estimate: draft.transit.trim().replace(/\s*days?$/i, '').trim() || null, fuel_included: draft.fuelIncluded, fuel_surcharge_percent: fuel,
  } };
}

/** Vehicle types the request asks about, in the standard order; all types when it names none. */
/**
 * The customer's lane as "City, PROV → City, PROV". Carriers quoting a request see cities only,
 * never street addresses (web privacy rule, 2 Dec 2026), whatever the server version sends.
 */
export function inquiryLane(location: unknown): string | null {
  if (!location || typeof location !== 'object') return null;
  const l = location as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
  const side = (city: unknown, province: unknown) => [text(city), text(province)].filter(Boolean).join(', ');
  const from = side(l.pickup_city, l.pickup_province), to = side(l.delivery_city, l.delivery_province);
  return from || to ? `${from || '?'} → ${to || '?'}` : null;
}

export function requestedTypes(request: Pick<RouteRequest, 'requested_rates'>): VehicleType[] {
  const keys = Object.keys(request.requested_rates ?? {});
  const types = VEHICLE_TYPES.filter(type => keys.includes(type));
  return types.length ? types : ['sedan', 'suv', 'pickup'];
}

/** A quote the carrier already sent, back into the form for an update. */
export function draftFrom(request: Pick<RouteRequest, 'reply_rates' | 'reply_notes' | 'reply_transit' | 'contract_end_date'>): QuoteDraft {
  const draft = emptyQuote();
  for (const [type, value] of Object.entries(request.reply_rates ?? {}) as [VehicleType, { carrier_rate: number | null; na?: boolean } | null][]) {
    if (!value) continue;
    if (value.na) draft.na[type] = true; else if (value.carrier_rate != null) draft.rates[type] = String(value.carrier_rate);
  }
  draft.notes = request.reply_notes ?? ''; draft.transit = request.reply_transit == null ? '' : String(request.reply_transit);
  draft.contractEnd = request.contract_end_date?.slice(0, 10) ?? '';
  return draft;
}

export type RequestBucket = 'waiting' | 'answered' | 'closed';
export function requestBucket(request: Pick<RouteRequest, 'status' | 'closed_outcome'>): RequestBucket {
  if (request.closed_outcome || ['declined', 'cancelled', 'failed'].includes(request.status)) return 'closed';
  return request.status === 'replied' ? 'answered' : 'waiting';
}
export const outcomeLabel: Record<NonNullable<RouteRequest['closed_outcome']>, string> = {
  booked: 'Booked with you', other_carrier: 'Went to another carrier', not_going_ahead: 'Customer did not go ahead',
  withdrawn: 'Withdrawn by Central Fleet', declined: 'You declined',
};
