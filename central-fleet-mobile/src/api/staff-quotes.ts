// Staff quotes (admin portal plan, phase 2): the web's /admin/quotes list and quote page, with the
// web's own stages, next steps and rules (admin/quotes/[id]/page.tsx, api/admin/inquiries/*).
// Pure rules only, so they are unit tested; the screens send what these build.
import type { Tone } from '../design/theme';
import { t } from '../i18n';

export const QUOTES_VIEW = 'inquiries.view';
export const QUOTES_MANAGE = 'inquiries.manage';
const enc = encodeURIComponent;

export type QuoteStatus = 'new' | 'shopping' | 'quoted' | 'accepted' | 'converted' | 'declined';
export type QuoteVehicle = {
  id: string; vehicle_type: string; year: string | null; make: string | null; model: string | null; vin: string | null;
  condition?: string | null; transport_type?: string | null; quoted_price: number | null; quoted_carrier_cost?: number | null;
  converted_order_id?: string | null; notes?: string | null;
};
export type QuoteListItem = {
  id: string; customer_id: string; customer_name: string; customer_contact_name: string | null;
  pickup_city: string; pickup_province: string; delivery_city: string; delivery_province: string;
  preferred_date: string | null; status: QuoteStatus; total_quoted_price: number | null; total_carrier_cost: number | null;
  vehicles: QuoteVehicle[]; created_at: string; route_id: string | null;
};
export type QuoteCounts = Record<'all' | QuoteStatus, number>;
export type QuotePage = { ok: true; inquiries: QuoteListItem[]; counts: QuoteCounts; global_counts: QuoteCounts; page: number; limit: number; total: number };

export type RateQuote = {
  id: string; carrier_id: string; carrier_name: string; selected: boolean; received_via: string; notes: string | null; logged_at: string;
  transit_estimate: string | null; valid_until: string | null; fuel_included: boolean;
  carrier_contact_name?: string | null; carrier_contact_phone?: string | null; carrier_contact_email?: string | null;
} & Partial<Record<`carrier_rate_${string}`, number | null>>;
export type QuoteDetail = {
  id: string; customer_id: string;
  customer: { id: string; company_name: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null };
  pickup_address: string | null; pickup_city: string; pickup_province: string; delivery_address: string | null; delivery_city: string; delivery_province: string;
  route_id: string | null; route: { id: string; name: string; status: string } | null;
  preferred_date: string | null; status: QuoteStatus; admin_notes: string | null;
  total_quoted_price: number | null; total_carrier_cost: number | null; excluded_carrier_ids: string[];
  exception: { reason: string; reported_at: string; reported_by: string | null } | null;
  vehicles: QuoteVehicle[]; rate_quotes: RateQuote[]; converted_order_ids: string[];
  customer_quote_id: string | null; customer_quote_status: string | null; created_at: string;
};
export type QuoteDetailResponse = { ok: true; inquiry: QuoteDetail };

// ---------------------------------------------------------------------------------------------
// List

export type QuoteStage = 'open' | 'all' | QuoteStatus;
export const QUOTE_STAGES: { value: QuoteStage; label: string }[] = [
  { value: 'open', label: 'Open' }, { value: 'new', label: 'New' }, { value: 'shopping', label: 'Shopping' }, { value: 'quoted', label: 'Quoted' },
  { value: 'accepted', label: 'Accepted' }, { value: 'converted', label: 'Converted' }, { value: 'declined', label: 'Cancelled' }, { value: 'all', label: 'All' },
];
export const isQuoteStage = (value: unknown): value is QuoteStage => QUOTE_STAGES.some(item => item.value === value);
export const QUOTE_PAGE = 25;
export function quotesQuery(stage: QuoteStage, page: number, search = '') {
  const params = new URLSearchParams({ page: String(page), limit: String(QUOTE_PAGE), status: stage });
  if (search.trim()) params.set('search', search.trim().slice(0, 100));
  return '/api/admin/inquiries?' + params.toString();
}
/** The web list's "waiting on a price" count: quotes still new or being shopped. */
export const waitingOnPrice = (counts: Partial<QuoteCounts> | undefined) => (counts?.new ?? 0) + (counts?.shopping ?? 0);
export const stageCount = (counts: Partial<QuoteCounts> | undefined, stage: QuoteStage) =>
  !counts ? null : stage === 'open' ? (counts.new ?? 0) + (counts.shopping ?? 0) + (counts.quoted ?? 0) + (counts.accepted ?? 0) : counts[stage] ?? 0;

const STATUS_LABEL: Record<QuoteStatus, string> = { new: 'New', shopping: 'Shopping', quoted: 'Quoted', accepted: 'Accepted', converted: 'Converted', declined: 'Cancelled' };
const STATUS_TONE: Record<QuoteStatus, Tone> = { new: 'warning', shopping: 'warning', quoted: 'info', accepted: 'success', converted: 'success', declined: 'neutral' };
export const quoteStatusLabel = (status: string) => t(STATUS_LABEL[status as QuoteStatus] ?? status);
export const quoteStatusTone = (status: string): Tone => STATUS_TONE[status as QuoteStatus] ?? 'neutral';
export const isQuoteClosed = (status: string) => status === 'converted' || status === 'declined';

/** The web quote page's one-line "what now" for each status. */
export function quoteNextStep(quote: Pick<QuoteDetail, 'status' | 'route_id' | 'customer_quote_status' | 'exception'>): string {
  if (quote.exception) return t('On hold: resolve the exception to move this quote again.');
  switch (quote.status) {
    case 'new': return quote.route_id ? t('Quote received. Start shopping to request carrier rates.') : t('Quote received. Build a route, then start shopping for rates.');
    case 'shopping': return t('Sourcing carrier rates and setting customer prices.');
    case 'quoted': return quote.customer_quote_status === 'sent_to_customer' ? t('Quote sent to customer. Waiting for approval in the portal.') : t('Quote is ready. Confirm acceptance when the customer agrees.');
    case 'accepted': return t('Customer accepted. Convert this quote into orders.');
    case 'converted': return t('Quote converted. Orders have been created.');
    case 'declined': return t('Quote cancelled. You can reopen if needed.');
    default: return '';
  }
}

// ---------------------------------------------------------------------------------------------
// Actions (the web page's header buttons, same order and rules)

export type QuoteAction = 'start_shopping' | 'build_route' | 'send_quote' | 'resend_quote' | 'confirm_acceptance' | 'convert'
  | 'manual_rate' | 'report_exception' | 'resolve_exception' | 'reopen' | 'cancel';
export function quoteActions(quote: Pick<QuoteDetail, 'status' | 'route_id' | 'exception'>, permissions: string[]): { primary: QuoteAction | null; secondary: QuoteAction[] } {
  if (!permissions.includes(QUOTES_MANAGE)) return { primary: null, secondary: [] };
  const { status } = quote; const onHold = Boolean(quote.exception); const routed = Boolean(quote.route_id);
  let primary: QuoteAction | null = null;
  if (onHold) primary = 'resolve_exception';
  else if (status === 'new') primary = routed ? 'start_shopping' : 'build_route';
  else if (status === 'shopping') primary = routed ? 'send_quote' : 'build_route';
  else if (status === 'quoted') primary = routed ? 'confirm_acceptance' : null;
  else if (status === 'accepted') primary = 'convert';
  const secondary: QuoteAction[] = [];
  if (!onHold && !isQuoteClosed(status) && routed) secondary.push('manual_rate');
  if (status === 'quoted' && !onHold) secondary.push('resend_quote');
  if (!onHold && !isQuoteClosed(status)) secondary.push('report_exception');
  if (status === 'declined' && !onHold) secondary.push('reopen');
  if (!isQuoteClosed(status)) secondary.push('cancel');
  return { primary, secondary };
}
export const QUOTE_ACTION_LABEL: Record<QuoteAction, string> = {
  start_shopping: 'Start shopping', build_route: 'Build route', send_quote: 'Send quote to customer', resend_quote: 'Resend quote',
  confirm_acceptance: 'Confirm acceptance', convert: 'Convert to orders', manual_rate: 'Log a carrier rate', report_exception: 'Report exception',
  resolve_exception: 'Resolve and reopen', reopen: 'Reopen', cancel: 'Cancel quote',
};
/** Status changes sent as PATCH { status, expected_status } (the server refuses a stale screen with 409). */
export const QUOTE_STATUS_CHANGE: Partial<Record<QuoteAction, QuoteStatus>> = { start_shopping: 'shopping', confirm_acceptance: 'accepted', reopen: 'new', cancel: 'declined' };
export const quotePath = (id: string) => `/api/admin/inquiries/${enc(id)}`;

// ---------------------------------------------------------------------------------------------
// Carrier rates

/** A carrier's rate for one vehicle: its own type, else hatchback reads SUV and small car reads sedan (web rule). */
export function rateForVehicle(rate: RateQuote, vehicleType: string): number | null {
  const read = (type: string) => { const value = rate[`carrier_rate_${type}`]; return typeof value === 'number' && Number.isFinite(value) ? value : null; };
  const own = read(vehicleType);
  if (own != null) return own;
  return vehicleType === 'hatchback' ? read('suv') : vehicleType === 'small_car' ? read('sedan') : null;
}
/** What the carrier would be paid for the whole quote, or null when a vehicle has no rate from them. */
export function rateTotal(rate: RateQuote, vehicles: Pick<QuoteVehicle, 'vehicle_type'>[]): number | null {
  let total = 0;
  for (const vehicle of vehicles) { const value = rateForVehicle(rate, vehicle.vehicle_type); if (value == null) return null; total += value; }
  return Math.round(total * 100) / 100;
}
/** Rates the person can choose from: not excluded, cheapest complete quote first, chosen one on top. */
export function visibleRates(quote: Pick<QuoteDetail, 'rate_quotes' | 'excluded_carrier_ids' | 'vehicles'>): RateQuote[] {
  const excluded = new Set(quote.excluded_carrier_ids);
  return quote.rate_quotes.filter(rate => !excluded.has(rate.carrier_id)).sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    const ta = rateTotal(a, quote.vehicles) ?? Infinity; const tb = rateTotal(b, quote.vehicles) ?? Infinity;
    return ta - tb;
  });
}
/** The web locks the chosen carrier once the customer accepted. */
export const canChooseCarrier = (quote: Pick<QuoteDetail, 'status' | 'exception'>, permissions: string[]) =>
  permissions.includes(QUOTES_MANAGE) && !quote.exception && ['new', 'shopping', 'quoted'].includes(quote.status);
export const rateQuotesPath = (id: string) => `/api/admin/inquiries/${enc(id)}/rate-quotes`;
export const rateQuotePath = (id: string, rateId: string) => `/api/admin/inquiries/${enc(id)}/rate-quotes/${enc(rateId)}`;
export const excludeCarrierPath = (id: string) => `/api/admin/inquiries/${enc(id)}/exclude-carrier`;

const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
const money = (text: string): number | null | undefined => { const clean = text.replace(/[$,\s]/g, ''); if (!clean) return null; return MONEY.test(clean) ? Number(clean) : undefined; };
/** The vehicle types on the quote, once each (a manual rate asks one price per type). */
export const quoteVehicleTypes = (vehicles: Pick<QuoteVehicle, 'vehicle_type'>[]) => [...new Set(vehicles.map(vehicle => vehicle.vehicle_type))];

export type ManualRate = { carrier_id: string; received_via: 'manual'; notes?: string; selected: boolean; transit_estimate?: string } & Record<`carrier_rate_${string}`, number | null>;
export function manualRateBody(form: { carrierId: string; rates: Record<string, string>; notes: string; transit: string; choose: boolean }, types: string[]): { body: ManualRate | null; problem: string | null } {
  if (!form.carrierId) return { body: null, problem: t('Choose the carrier.') };
  const body = { carrier_id: form.carrierId, received_via: 'manual', selected: form.choose } as ManualRate;
  for (const type of types) {
    const value = money(form.rates[type] ?? '');
    if (value === undefined) return { body: null, problem: t('Enter each rate as a number, for example 450.') };
    if (value === null || value <= 0) return { body: null, problem: t('Enter the carrier’s rate for every vehicle type.') };
    body[`carrier_rate_${type}`] = value;
  }
  if (form.notes.trim()) body.notes = form.notes.trim().slice(0, 1000);
  if (form.transit.trim()) body.transit_estimate = form.transit.trim().slice(0, 100);
  return { body, problem: null };
}

// ---------------------------------------------------------------------------------------------
// Send quote: every vehicle needs a customer price (web: "Enter a customer price for …")

export function quotePriceProblems(vehicles: QuoteVehicle[], drafts: Record<string, string>): { prices: { id: string; amount: number }[]; problem: string | null } {
  const prices: { id: string; amount: number }[] = [];
  for (const vehicle of vehicles) {
    const amount = money(drafts[vehicle.id] ?? '');
    if (amount == null || amount <= 0) {
      const label = [vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ') || t('each vehicle');
      return { prices, problem: t('Enter a customer price for {0}.', [label]) };
    }
    prices.push({ id: vehicle.id, amount });
  }
  return { prices, problem: null };
}
/** Only prices that changed are saved before sending. */
export const changedPrices = (vehicles: QuoteVehicle[], prices: { id: string; amount: number }[]) =>
  prices.filter(price => Math.round((vehicles.find(v => v.id === price.id)?.quoted_price ?? -1) * 100) !== Math.round(price.amount * 100));
export const vehiclePath = (id: string, vehicleId: string) => `/api/admin/inquiries/${enc(id)}/vehicles/${enc(vehicleId)}`;
export const sendQuotePath = (id: string) => `/api/admin/inquiries/${enc(id)}/send-quote`;
export const convertPath = (id: string) => `/api/admin/inquiries/${enc(id)}/convert`;
export const buildRoutePath = (id: string) => `/api/admin/inquiries/${enc(id)}/build-route`;
/** Conversion needs every vehicle priced and no VIN twice (server rules, checked first so the person sees why). */
export function convertProblem(vehicles: QuoteVehicle[]): string | null {
  if (!vehicles.length) return t('Quote has no vehicles to convert.');
  const unpriced = vehicles.filter(vehicle => vehicle.quoted_price == null || vehicle.quoted_price <= 0).length;
  if (unpriced) return t('Set a customer price on every vehicle before converting ({0} without a price).', [unpriced]);
  const seen = new Set<string>();
  for (const vehicle of vehicles) {
    const vin = (vehicle.vin ?? '').trim().toUpperCase();
    if (!vin || /^0+$/.test(vin)) continue;
    if (seen.has(vin)) return t('The same VIN is on more than one vehicle: {0}. Fix the VINs before converting.', [vin]);
    seen.add(vin);
  }
  return null;
}
export const quoteMargin = (quote: Pick<QuoteDetail, 'total_quoted_price' | 'total_carrier_cost'>) =>
  quote.total_quoted_price != null && quote.total_carrier_cost != null ? Math.round((quote.total_quoted_price - quote.total_carrier_cost) * 100) / 100 : null;

// ---------------------------------------------------------------------------------------------
// Exceptions (report puts the quote on hold; resolve reopens it)

export const quoteExceptionPath = (id: string, resolve = false) => `/api/admin/inquiries/${enc(id)}/exception${resolve ? '/resolve' : ''}`;
/** Server rule (inquiry-exception.ts): required, at most 2000 characters. */
export const exceptionTextProblem = (text: string, resolve: boolean) =>
  !text.trim() ? (resolve ? t('Say how it was resolved.') : t('Describe the exception.')) : text.trim().length > 2000 ? t('Keep it under 2000 characters.') : null;
