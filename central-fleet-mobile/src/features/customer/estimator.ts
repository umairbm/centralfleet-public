// "Get an estimate" (the web portal's estimator): instant rates per vehicle type for a lane, from
// POST /api/portal/estimator/rates. Read-only: nothing is booked or sent to the team.
import { VEHICLE_TYPES as ALL_TYPES } from '../../api/carrier';

export type EstimatorRate = { vehicle_type: string; label: string; customer_rate: number | null; available: boolean };
export type EstimatorAnswer = { ok: true; route_found: boolean; route_label: string; priced_count?: number; rates: EstimatorRate[] };
export type EstimatorView =
  | { kind: 'priced'; route: string; priced: EstimatorRate[]; unpriced: EstimatorRate[] }
  /** The lane is not on the standard list: the team reviews a request (web: "Custom route review"). */
  | { kind: 'custom'; route: string }
  /** The lane exists but no type has a published price yet (web: "No instant pricing"). */
  | { kind: 'none'; route: string };

/** How the web shows the answer. A rate of 0 or less is "not priced", never a $0 price. */
export function estimatorView(answer: EstimatorAnswer): EstimatorView {
  const route = answer.route_label;
  if (!answer.route_found || answer.rates.length === 0) return { kind: 'custom', route };
  const order = (rate: EstimatorRate) => { const index = (ALL_TYPES as readonly string[]).indexOf(rate.vehicle_type); return index < 0 ? 99 : index; };
  const rates = [...answer.rates].sort((a, b) => order(a) - order(b));
  const isPriced = (rate: EstimatorRate) => rate.available && rate.customer_rate != null && rate.customer_rate > 0;
  const priced = rates.filter(isPriced);
  return priced.length ? { kind: 'priced', route, priced, unpriced: rates.filter(rate => !isPriced(rate)) } : { kind: 'none', route };
}

/** Both cities are needed (as the server requires); the province only helps the booking form later. */
export const estimatorReady = (pickupCity: string, deliveryCity: string) => pickupCity.trim().length >= 2 && deliveryCity.trim().length >= 2;

/** Up to `max` known lane cities that start with (then contain) what was typed, accents ignored. */
export function citySuggestions(cities: string[], typed: string, max = 6) {
  const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const query = fold(typed);
  if (query.length < 2) return [];
  if (cities.some(city => fold(city) === query)) return [];
  const starts = cities.filter(city => fold(city).startsWith(query));
  const contains = cities.filter(city => !fold(city).startsWith(query) && fold(city).includes(query));
  return [...starts, ...contains].slice(0, max);
}

/** Sample answer for the demo (same sample prices as the demo booking preview). */
const SAMPLE: Record<string, number> = { sedan: 425, suv: 465, pickup: 525, van: 525, motorcycle: 300, oversized: 720 };
export function demoEstimate(pickupCity: string, deliveryCity: string): EstimatorAnswer {
  const route_label = `${pickupCity.trim()} → ${deliveryCity.trim()}`;
  if (pickupCity.trim().toLowerCase() === deliveryCity.trim().toLowerCase()) return { ok: true, route_found: false, route_label, rates: [] };
  const rates = ALL_TYPES.map(type => ({ vehicle_type: type, label: type, customer_rate: SAMPLE[type] ?? null, available: SAMPLE[type] != null }));
  return { ok: true, route_found: true, route_label, priced_count: rates.filter(rate => rate.available).length, rates };
}
export const DEMO_CITIES = ['Calgary', 'Edmonton', 'Halifax', 'Hamilton', 'Kingston', 'London', 'Montréal', 'Ottawa', 'Québec City', 'Toronto', 'Vancouver', 'Winnipeg'];
