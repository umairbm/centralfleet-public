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

// ---------------------------------------------------------------------------------------------
// Part 2: new quote, editing vehicles and the lane, notes, files, delete (web: the "New quote"
// form on /admin/quotes and the quote page's vehicle, address, notes and attachments panels).

/** The web's QUOTE_VEHICLE_TYPE_OPTIONS (src/lib/vehicle-types.ts). */
export const STAFF_VEHICLE_TYPES = [
  { value: 'sedan', label: 'Sedan' }, { value: 'small_car', label: 'Small car' }, { value: 'hatchback', label: 'Hatchback' },
  { value: 'suv', label: 'SUV' }, { value: 'pickup', label: 'Pickup' }, { value: 'van', label: 'Van' },
  { value: 'motorcycle', label: 'Motorcycle' }, { value: 'oversized', label: 'Oversized' },
] as const;
export const QUOTE_PROVINCES = ['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU'] as const;
/** More cars than this on one quote belong on the web form. */
export const MAX_QUOTE_VEHICLES = 10;
export const RELEASE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const RELEASE_MAX_BYTES = 10 * 1024 * 1024;

export type QuoteVehicleDraft = {
  key: string; vin: string; year: string; make: string; model: string; type: string;
  condition: 'running' | 'non_running'; transport: 'open' | 'enclosed';
  /** New quotes only: a release form file, or staff confirm none is needed (the web requires one of the two). */
  release: 'attach' | 'not_required' | null; releaseName: string | null;
};
export type QuoteStopDraft = { address: string; city: string; province: string };
export type NewQuoteForm = { customerId: string; pickup: QuoteStopDraft; delivery: QuoteStopDraft; date: string; note: string; vehicles: QuoteVehicleDraft[] };

let draftSeq = 0;
export const emptyQuoteVehicle = (): QuoteVehicleDraft =>
  ({ key: `qv${++draftSeq}`, vin: '', year: '', make: '', model: '', type: 'sedan', condition: 'running', transport: 'open', release: null, releaseName: null });
export const emptyQuoteStop = (): QuoteStopDraft => ({ address: '', city: '', province: 'ON' });
export const emptyNewQuote = (): NewQuoteForm => ({ customerId: '', pickup: emptyQuoteStop(), delivery: emptyQuoteStop(), date: '', note: '', vehicles: [emptyQuoteVehicle()] });

export const cleanVin = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
/** The server's parseVinField: 17 letters and digits, never I, O or Q. Required on a new quote. */
export function vinProblem(vin: string, required: boolean): string | null {
  const clean = cleanVin(vin);
  if (!clean) return required ? t('VIN is required.') : null;
  if (clean.length !== 17) return t('VIN must be exactly 17 characters ({0} entered).', [clean.length]);
  if (/[IOQ]/.test(clean)) return t('VIN cannot contain I, O or Q.');
  return null;
}
export function quoteVehicleProblem(vehicle: QuoteVehicleDraft, vinRequired: boolean): string | null {
  if (!/^\d{4}$/.test(vehicle.year.trim())) return t('Enter the 4-digit year.');
  if (!vehicle.make.trim()) return t('Make is required.');
  if (!vehicle.model.trim()) return t('Model is required.');
  if (!STAFF_VEHICLE_TYPES.some(item => item.value === vehicle.type)) return t('Choose the vehicle type.');
  return vinProblem(vehicle.vin, vinRequired);
}
export function quoteStopProblem(stop: QuoteStopDraft, pickup: boolean): string | null {
  if (!stop.address.trim()) return pickup ? t('Enter the pickup address.') : t('Enter the delivery address.');
  if (!stop.city.trim()) return pickup ? t('Enter the pickup city.') : t('Enter the delivery city.');
  if (!(QUOTE_PROVINCES as readonly string[]).includes(stop.province)) return t('Choose a province.');
  return null;
}
const vehicleName = (v: Pick<QuoteVehicleDraft, 'year' | 'make' | 'model'>, index: number) =>
  [v.year, v.make, v.model].map(s => s.trim()).filter(Boolean).join(' ') || t('Vehicle {0}', [index + 1]);

/** Every problem on the new quote form, in screen order (empty = ready to send). `today` is YYYY-MM-DD. */
export function newQuoteProblems(form: NewQuoteForm, today: string): string[] {
  const problems: string[] = [];
  if (!form.customerId) problems.push(t('Choose the customer.'));
  const pickup = quoteStopProblem(form.pickup, true); if (pickup) problems.push(pickup);
  const delivery = quoteStopProblem(form.delivery, false); if (delivery) problems.push(delivery);
  if (form.date && form.date < today) problems.push(t('Pickup date cannot be in the past.'));
  if (form.vehicles.length === 0) problems.push(t('Add at least one vehicle.'));
  if (form.vehicles.length > MAX_QUOTE_VEHICLES) problems.push(t('Up to {0} vehicles on the phone. Use the web form for more.', [MAX_QUOTE_VEHICLES]));
  const seen = new Set<string>();
  form.vehicles.forEach((vehicle, index) => {
    const name = vehicleName(vehicle, index);
    const problem = quoteVehicleProblem(vehicle, true); if (problem) problems.push(`${name}: ${problem}`);
    const vin = cleanVin(vehicle.vin);
    if (vin.length === 17 && seen.has(vin)) problems.push(t('{0}: the same VIN is on another vehicle.', [name]));
    seen.add(vin);
    if (vehicle.release !== 'not_required' && !(vehicle.release === 'attach' && vehicle.releaseName)) problems.push(t('{0}: attach the release form or tick "No release needed".', [name]));
  });
  return problems;
}
/** The web's POST /api/admin/inquiries body. */
export function newQuoteBody(form: NewQuoteForm) {
  const note = form.note.trim();
  return {
    customer_id: form.customerId,
    pickup_address: form.pickup.address.trim(), pickup_city: form.pickup.city.trim(), pickup_province: form.pickup.province,
    delivery_address: form.delivery.address.trim(), delivery_city: form.delivery.city.trim(), delivery_province: form.delivery.province,
    preferred_date: form.date || null,
    admin_notes: note ? note.slice(0, 2000) : null,
    vehicles: form.vehicles.map(v => ({
      vehicle_type: v.type, year: v.year.trim(), make: v.make.trim(), model: v.model.trim(), vin: cleanVin(v.vin),
      condition: v.condition, transport_type: v.transport, release_not_required: v.release === 'not_required',
    })),
  };
}
export type NewQuoteResult = { ok: true; inquiry: { id: string }; quote_id: string | null; customer_approval_required: boolean; message?: string };

/** Body for adding a car to a quote (POST .../vehicles). The VIN may be left empty there, as on the web. */
export const vehicleBody = (v: QuoteVehicleDraft) => ({
  vehicle_type: v.type, year: v.year.trim(), make: v.make.trim(), model: v.model.trim(), vin: cleanVin(v.vin) || null,
  condition: v.condition, transport_type: v.transport,
});
export const draftFromVehicle = (v: QuoteVehicle): QuoteVehicleDraft => ({
  key: v.id, vin: v.vin ?? '', year: v.year ?? '', make: v.make ?? '', model: v.model ?? '', type: v.vehicle_type,
  condition: v.condition === 'non_running' ? 'non_running' : 'running', transport: v.transport_type === 'enclosed' ? 'enclosed' : 'open', release: null, releaseName: null,
});
/** Only what changed, for PATCH .../vehicles/:id (null when nothing did). */
export function vehicleChanges(original: QuoteVehicle, draft: QuoteVehicleDraft): Record<string, string | null> | null {
  const next = vehicleBody(draft); const before = vehicleBody(draftFromVehicle(original));
  const changes: Record<string, string | null> = {};
  for (const key of Object.keys(next) as (keyof typeof next)[]) if (next[key] !== before[key]) changes[key] = next[key];
  return Object.keys(changes).length ? changes : null;
}
/** Cars can be added or edited until the quote is converted or cancelled (the server refuses adding then). */
export const canEditVehicles = (quote: Pick<QuoteDetail, 'status'>, permissions: string[]) => permissions.includes(QUOTES_MANAGE) && !isQuoteClosed(quote.status);
/** The web lets staff fix the addresses until the quote is cancelled (converted orders get them too). */
export const canEditLane = (quote: Pick<QuoteDetail, 'status'>, permissions: string[]) => permissions.includes(QUOTES_MANAGE) && quote.status !== 'declined';
/** The web's "Delete quote": any quote not converted to orders. */
export const canDeleteQuote = (quote: Pick<QuoteDetail, 'status'>, permissions: string[]) => permissions.includes(QUOTES_MANAGE) && quote.status !== 'converted';
export const laneDraft = (quote: Pick<QuoteDetail, 'pickup_address' | 'pickup_city' | 'pickup_province' | 'delivery_address' | 'delivery_city' | 'delivery_province'>) => ({
  pickup: { address: quote.pickup_address ?? '', city: quote.pickup_city, province: quote.pickup_province },
  delivery: { address: quote.delivery_address ?? '', city: quote.delivery_city, province: quote.delivery_province },
});
/** PATCH body for the lane (the web's EditLaneAddressModal): both stops, no map pin from the phone. */
export const laneBody = (pickup: QuoteStopDraft, delivery: QuoteStopDraft) => ({
  pickup_address: pickup.address.trim(), pickup_city: pickup.city.trim(), pickup_province: pickup.province, pickup_lat: null, pickup_lng: null,
  delivery_address: delivery.address.trim(), delivery_city: delivery.city.trim(), delivery_province: delivery.province, delivery_lat: null, delivery_lng: null,
});

export type QuoteNote = { id: string; content: string; author: string; pinned: boolean; created_at: string };
export type QuoteAttachment = {
  id: string; file_name: string; mime_type: string; size: number | null; created_at: string; source: 'note' | 'document';
  document_type: string; vehicle_vin?: string | null;
};
/** The notes list without the file entries (those show under Files). */
export const visibleNotes = (notes: QuoteNote[]) => notes.filter(note => !note.content.startsWith('[[ATTACHMENT]]'));
export const NOTE_MAX = 2000;

export const quotesPath = '/api/admin/inquiries';
export const quoteVehiclesPath = (id: string) => `/api/admin/inquiries/${enc(id)}/vehicles`;
export const quoteNotesPath = (id: string) => `/api/admin/inquiries/${enc(id)}/notes`;
export const quoteAttachmentsPath = (id: string) => `/api/admin/inquiries/${enc(id)}/attachments`;
const ATTACHMENT_ID = /^(document:\d+|[A-Za-z0-9_-]{1,40})$/;
function attachmentId(value: string) {
  if (!ATTACHMENT_ID.test(value)) throw new Error(t('This document link is not supported in the app. Use the web portal.'));
  return enc(value);
}
export const quoteAttachmentPath = (id: string, attachment: string) => `/api/admin/inquiries/${enc(id)}/attachments/${attachmentId(attachment)}`;
/** Downloaded with the staff sign-in (inquiries.view). */
export const quoteAttachmentFilePath = (id: string, attachment: string) => `${quoteAttachmentPath(id, attachment)}/file`;
export const customerSearchPath = (q: string) => `/api/admin/customers?${new URLSearchParams({ q: q.trim().slice(0, 100), limit: '20' })}`;
export const customerLocationsPath = (customerId: string) => `/api/admin/customers/${enc(customerId)}/locations`;
export const vinDecodePath = (vin: string) => `/api/admin/vin/decode?vin=${enc(cleanVin(vin))}`;
export type StaffCustomerPick = { id: string; company_name: string; contact_name: string | null; contact_email: string | null; status?: string | null };
export type CustomerLocation = { id: string; name: string; address: string; city: string; province: string };

// ---------------------------------------------------------------------------------------------
// Release form read from a photo or PDF (web: the new-quote form reads it as soon as it is attached).
// The server reads it with an AI service and saves nothing; it refuses when that service is not set up.

export const READ_RELEASE_PATH = '/api/admin/orders/read-release-form';
/** The reader's own limit for photos (PDFs up to 10 MB). Photos taken in the app are resized well below it. */
export const READ_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export type ReleaseRead = {
  pickup_name: string | null; pickup_address: string | null; pickup_city: string | null; pickup_province: string | null; pickup_postal_code: string | null;
  pickup_contact_name: string | null; pickup_contact_phone: string | null;
  vin: string | null; vin_unclear: boolean; vin_check_digit_ok: boolean | null; vin_corrected: boolean;
  year: string | null; make: string | null; model: string | null; release_number: string | null;
};
const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';
/** The pickup place on the release as a whole address line, like the web; a US state stays in the line only. Null when it has none. */
export function releasePickup(read: Partial<ReleaseRead> | null | undefined): QuoteStopDraft | null {
  const street = str(read?.pickup_address), city = str(read?.pickup_city), province = str(read?.pickup_province).toUpperCase();
  if (!street && !city) return null;
  return {
    address: street ? [street, city, [province, str(read?.pickup_postal_code)].filter(Boolean).join(' ')].filter(Boolean).join(', ') : city,
    city, province: (QUOTE_PROVINCES as readonly string[]).includes(province) ? province : '',
  };
}
/** What staff should check about the VIN read off the release (null when it reads cleanly). */
export function releaseVinNote(read: Partial<ReleaseRead>): string | null {
  const vin = cleanVin(str(read.vin));
  if (!vin) return t('No VIN found on the release. Enter it from the car or the paperwork.');
  if (read.vin_corrected) return t('One unclear character of the VIN was corrected. Check it against the paperwork.');
  if (read.vin_check_digit_ok === false) return t('The VIN may be misread (its check digit does not match). Check it against the paperwork.');
  if (read.vin_unclear) return t('Some characters of the VIN were hard to read. Check it against the paperwork.');
  return null;
}
/**
 * Fills what is still empty from the release, as the web does: the car's VIN (and year, make, model if empty) and the
 * pickup when no pickup was typed. What staff already typed is left alone; the release's pickup is offered instead.
 */
export function applyReleaseRead(form: NewQuoteForm, key: string, read: Partial<ReleaseRead>): { form: NewQuoteForm; pickupOffer: QuoteStopDraft | null } {
  const place = releasePickup(read); const vin = cleanVin(str(read.vin));
  const pickupEmpty = !form.pickup.address.trim() && !form.pickup.city.trim();
  const vehicles = form.vehicles.map(v => v.key !== key ? v : {
    ...v, vin: v.vin.trim() ? v.vin : vin,
    year: v.year.trim() || (/^\d{4}$/.test(str(read.year)) ? str(read.year) : ''), make: v.make.trim() || str(read.make).slice(0, 50), model: v.model.trim() || str(read.model).slice(0, 100),
  });
  const pickup = place && pickupEmpty ? { address: place.address, city: place.city, province: place.province || form.pickup.province } : form.pickup;
  const same = place && place.address.toLowerCase() === form.pickup.address.trim().toLowerCase();
  return { form: { ...form, vehicles, pickup }, pickupOffer: place && !pickupEmpty && !same ? place : null };
}
/** Other files on a new quote (web "Files"): uploaded as "other" after the quote exists. */
export const QUOTE_FILE_TYPES = [...RELEASE_TYPES, 'image/webp'];
export const MAX_NEW_QUOTE_FILES = 5;
