// Staff (admin, dispatcher, sales, accounting…) API shapes from /api/admin/* and /api/mobile/v1/staff,
// with the web admin's own words (admin-order-board.ts), so the app and the website say the same thing.
// The server enforces every permission; the app only uses them to hide what a person cannot open.

import type { Tone } from '../design/theme';
import type { OrderDocument, OrderInvoice, OrderPurchaseOrder } from './staff-order';

import { labels, t } from '../i18n';
export type StaffMe = {
  ok: true;
  staff: { id: number; name: string; email: string; role: string; role_label: string };
  permissions: string[];
};
export const can = (me: StaffMe | undefined, permission: string) => Boolean(me?.permissions.includes(permission));

export type StaffOrder = {
  id: string; customer_id: string | null; customer_name: string | null; carrier_id: string | null; carrier_name: string | null;
  vehicle_type: string; vin: string | null; year: string | null; make: string | null; model: string | null; transport_type: string | null;
  pickup_address: string | null; pickup_city: string | null; pickup_province: string | null; pickup_contact_name: string | null; pickup_contact_phone: string | null;
  delivery_address: string | null; delivery_city: string | null; delivery_province: string | null; delivery_contact_name: string | null; delivery_contact_phone: string | null;
  customer_price: number | null; carrier_cost: number | null; status: string; carrier_ack_status: string | null;
  estimated_pickup_date: string | null; estimated_delivery_date: string | null; actual_pickup_date: string | null; actual_delivery_date: string | null;
  created_at: string; open_exceptions?: number;
  /** Notes the carrier gets with the dispatch (web: pickup/delivery instructions). */
  pickup_instructions?: string | null; delivery_instructions?: string | null;
  dispatched_at?: string | null; route_id?: string | null;
  /** Map position of each stop (order detail); kept when a lane edit leaves that stop unchanged. */
  pickup_lat?: number | null; pickup_lng?: number | null; delivery_lat?: number | null; delivery_lng?: number | null;
  live_tracking_enabled?: boolean;
};
export type BoardCounts = Record<'all' | 'needs_carrier' | 'pending_customer' | 'confirmed' | 'dispatched' | 'awaiting_pickup' | 'in_transit' | 'late' | 'exceptions' | 'delivered' | 'cancelled', number>;
export type BoardPage = { ok: true; orders: StaffOrder[]; page: number; limit: number; total: number; counts: BoardCounts };

export type Party = { id: string; company_name: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null };
export type ActivityEvent = { id: number | string; event_type: string; description: string | null; actor_name: string | null; created_at: string };
export type OrderNote = { id: number | string; content: string; author: string | null; pinned: boolean; created_at: string };
export type OrderException = {
  id: number | string; type: string; severity: string | null; status: string; description: string | null; reported_at: string;
  reported_by?: string | null; resolved_at?: string | null; resolution_action?: string | null; resolution_note?: string | null;
};
export type StaffOrderDetail = {
  ok: true; order: StaffOrder;
  customer: (Party & { payment_terms: string | null; billing_email?: string | null; invoice_notification_emails?: string[] | null }) | null;
  carrier: (Party & { dot_number: string | null }) | null;
  activity_events: ActivityEvent[]; notes: OrderNote[]; exceptions: OrderException[];
  /** Order documents, invoices and the carrier purchase order, as the web order page gets them. */
  attachments?: OrderDocument[]; invoices?: OrderInvoice[]; carrier_payments?: OrderPurchaseOrder[];
};

export type StaffCarrier = {
  id: string; company_name: string; status: string; dot_number: string | null; mc_number: string | null;
  contact_name: string | null; contact_email: string | null; contact_phone: string | null; insurance_status: string | null;
  star_rating: number | null; active_loads: number; total_shipments: number; city: string | null; province: string | null; areas_summary: string | null;
};
export type CarrierPage = { ok: true; carriers: StaffCarrier[]; page: number; limit: number; total: number };

/** Board columns as the web admin names them. "Late" is its own filter on the web too. */
export type BoardStage = 'needs_carrier' | 'dispatched' | 'awaiting_pickup' | 'in_transit' | 'late' | 'exceptions' | 'delivered' | 'all';
export const boardStages: { value: BoardStage; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'needs_carrier', label: 'Unassigned' }, { value: 'dispatched', label: 'Dispatched' }, { value: 'awaiting_pickup', label: 'Awaiting pickup' },
  { value: 'in_transit', label: 'In transit' }, { value: 'late', label: 'Late' }, { value: 'exceptions', label: 'Exceptions' },
  { value: 'delivered', label: 'Delivered' },
];
export const isBoardStage = (value: unknown): value is BoardStage => boardStages.some(item => item.value === value);
export const BOARD_PAGE = 25;

/** The web order list's extra filters (orderListFilterWhere): transport, cities and the created-date range. */
export type BoardFilters = { transport: '' | 'open' | 'enclosed'; pickupCity: string; deliveryCity: string; from: string; to: string };
export const NO_FILTERS: BoardFilters = { transport: '', pickupCity: '', deliveryCity: '', from: '', to: '' };
export const activeFilterCount = (f: BoardFilters) => [f.transport, f.pickupCity.trim(), f.deliveryCity.trim(), f.from, f.to].filter(Boolean).length;
export function filtersProblem(f: BoardFilters): string | null {
  return f.from && f.to && f.to < f.from ? t('The "to" date is before the "from" date.') : null;
}

/** One bounded board page; no map lookups and no carrier list (both are web-only extras). */
export function boardQuery(stage: BoardStage, page: number, options: { q?: string; carrierId?: string; limit?: number; filters?: BoardFilters } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(options.limit ?? BOARD_PAGE), map_coords: '0', include_carriers: '0' });
  if (stage !== 'all') params.set('status', stage);
  if (options.q) params.set('q', options.q);
  if (options.carrierId) params.set('carrier_id', options.carrierId);
  const f = options.filters;
  if (f && !filtersProblem(f)) {
    if (f.transport) params.set('transport_type', f.transport);
    if (f.pickupCity.trim()) params.set('pickup_city', f.pickupCity.trim().slice(0, 100));
    if (f.deliveryCity.trim()) params.set('delivery_city', f.deliveryCity.trim().slice(0, 100));
    if (f.from) params.set('date_from', f.from);
    // Created-date range; the server counts the whole "to" day.
    if (f.to) params.set('date_to', f.to);
  }
  return '/api/admin/orders?' + params.toString();
}
export function carrierQuery(page: number, q?: string) {
  const params = new URLSearchParams({ page: String(page), limit: String(BOARD_PAGE) });
  if (q) params.set('search', q);
  return '/api/admin/carriers?' + params.toString();
}

/** The web admin's status words. Dispatched splits by whether the carrier has accepted. */
export function staffStatusLabel(order: Pick<StaffOrder, 'status' | 'carrier_ack_status'>) {
  // Same split as the web board: dispatched and not yet accepted by the carrier vs accepted (awaiting pickup).
  if (order.status === 'dispatched') return order.carrier_ack_status === 'pending' ? t('Dispatched') : t('Awaiting pickup');
  return ({
    needs_carrier: t('Unassigned'), pending_customer: t('Pending customer'), carrier_pending_acceptance: t('Dispatched'), confirmed: t('Confirmed'),
    in_transit: t('In transit'), delivered: t('Delivered'), cancelled: t('Cancelled'), on_hold: t('On hold'),
  } as Record<string, string>)[order.status] ?? order.status.replace(/_/g, ' ');
}
export function staffStatusTone(status: string): Tone {
  return ({ needs_carrier: 'danger', pending_customer: 'warning', on_hold: 'warning', in_transit: 'success', delivered: 'neutral', cancelled: 'neutral' } as Record<string, Tone>)[status] ?? 'info';
}
export const carrierStatusTone = (status: string): Tone => ({ active: 'success', pending: 'warning', invited: 'info', suspended: 'danger' } as Record<string, Tone>)[status] ?? 'neutral';
/** snake_case value -> Title Case words; SUV stays in capitals. */
export const words = (value: string | null | undefined) => value ? value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(/\bSuv\b/g, 'SUV') : '';
export const telHref = (phone: string) => 'tel:' + phone.replace(/[^+\d]/g, '');

// ---------------------------------------------------------------------------------------------
// Staff changes to one order (phase 5). The same buttons per status as the web admin order page
// (admin/orders/[id]/page.tsx), the same endpoints, and the server re-checks everything:
// permission orders.manage, allowed status transitions, carrier compliance and dates.

export type OrderAction = 'assign_carrier' | 'change_carrier' | 'mark_in_transit' | 'mark_delivered' | 'hold' | 'resume' | 'cancel' | 'reopen';
export const MANAGE = 'orders.manage';

/** Exception types the web lets staff work around; every other open exception blocks advancing. */
const NON_BLOCKING_EXCEPTIONS = new Set(['delivery_delayed', 'rate_dispute', 'invoice_dispute', 'customer_modification_request']);
export const blockingExceptions = (exceptions: OrderException[]) =>
  exceptions.filter(item => item.status === 'open' && !NON_BLOCKING_EXCEPTIONS.has(item.type));
export const isClosed = (status: string) => status === 'delivered' || status === 'cancelled';

/** Advancing actions wait until blocking exceptions are resolved (web: "Resolve N blocking exceptions before advancing"). */
const ADVANCING: ReadonlySet<OrderAction> = new Set(['assign_carrier', 'change_carrier', 'mark_in_transit', 'mark_delivered', 'resume']);

/**
 * Which order actions this person sees, in the web's order. "Mark disputed" and "Accept on behalf
 * of carrier" stay on the web (the first is not saved by the web either; the second needs the quote screen).
 */
export function orderActions(order: Pick<StaffOrder, 'status' | 'carrier_id' | 'actual_pickup_date'>, permissions: string[], exceptions: OrderException[] = []) {
  if (!permissions.includes(MANAGE)) return [] as { action: OrderAction; blocked: boolean }[];
  const byStatus: Record<string, OrderAction[]> = {
    needs_carrier: ['assign_carrier', 'hold', 'cancel'],
    confirmed: ['assign_carrier', 'hold', 'cancel'],
    carrier_pending_acceptance: ['hold', 'cancel'],
    dispatched: ['mark_in_transit', 'hold', 'cancel'],
    in_transit: ['mark_delivered'],
    on_hold: ['resume', 'cancel'],
    cancelled: ['reopen'],
  };
  const list = [...(byStatus[order.status] ?? [])];
  // Web carrier card: "Change carrier" while a carrier is on the order and the vehicle is not picked up yet.
  if (order.carrier_id && !isClosed(order.status) && !order.actual_pickup_date && !list.includes('assign_carrier')) list.unshift('change_carrier');
  const blocked = blockingExceptions(exceptions).length > 0;
  return list.map(action => ({ action, blocked: blocked && ADVANCING.has(action) }));
}

/** Request update (web carrier card): a carrier is on the order, it is not closed and it has been dispatched. */
export const canRequestUpdate = (order: Pick<StaffOrder, 'status' | 'carrier_id' | 'dispatched_at'>) =>
  Boolean(order.carrier_id) && !isClosed(order.status) && (['dispatched', 'in_transit'].includes(order.status) || Boolean(order.dispatched_at));

/** Status changes and the status each one sends (PATCH /api/admin/orders/:id/status). */
export const STATUS_TARGET: Partial<Record<OrderAction, string>> = {
  mark_in_transit: 'in_transit', mark_delivered: 'delivered', hold: 'on_hold', resume: 'dispatched', cancel: 'cancelled',
};
export const ACTION_LABEL: Record<OrderAction, string> = labels({
  assign_carrier: 'Assign carrier', change_carrier: 'Change carrier', mark_in_transit: 'Mark in transit', mark_delivered: 'Mark delivered',
  hold: 'Put on hold', resume: 'Resume order', cancel: 'Cancel order', reopen: 'Reopen order',
});

export type StatusChange = {
  status: string; expected_status: string; reason?: string | null;
  notify_carrier?: boolean; notify_customer?: boolean; create_invoice?: boolean;
};
/** The body the web sends for each status button, plus the status the person saw (stale-screen guard). */
export function statusChangeBody(order: Pick<StaffOrder, 'status'>, action: OrderAction, options: { reason?: string; notifyCarrier?: boolean; notifyCustomer?: boolean } = {}): StatusChange {
  const status = STATUS_TARGET[action];
  if (!status) throw new Error(t('Not a status change.'));
  const body: StatusChange = { status, expected_status: order.status };
  if (action === 'cancel') body.reason = options.reason?.trim().slice(0, 500) || null;
  if (action === 'mark_in_transit' || action === 'mark_delivered') {
    body.notify_carrier = options.notifyCarrier !== false; body.notify_customer = options.notifyCustomer !== false;
    if (action === 'mark_delivered') body.create_invoice = true;
  }
  return body;
}

/** One carrier suggestion for the lane (GET /api/admin/orders/route-match). */
export type RouteOption = { id: string; carrier_id: string; carrier_name: string; is_default: boolean; rank: number; pricing: { carrier_rate: number; customer_rate: number } };
export type RouteMatch = {
  ok: true;
  route_match: { route: { id: string; name: string | null }; route_options: RouteOption[]; via_zone?: boolean } | null;
  historical_lane: { count: number; avgCarrier: number; avgCustomer: number; zone_lane?: string } | null;
};
export function routeMatchQuery(order: Pick<StaffOrder, 'pickup_city' | 'pickup_province' | 'delivery_city' | 'delivery_province' | 'vehicle_type'>) {
  const params = new URLSearchParams();
  if (order.pickup_city) params.set('pickup_city', order.pickup_city);
  if (order.pickup_province) params.set('pickup_province', order.pickup_province);
  if (order.delivery_city) params.set('delivery_city', order.delivery_city);
  if (order.delivery_province) params.set('delivery_province', order.delivery_province);
  if (order.vehicle_type) params.set('vehicle_type', order.vehicle_type);
  return '/api/admin/orders/route-match?' + params.toString();
}
/** Active carriers only: the server refuses any other status for assignment. */
export function assignableCarrierQuery(q: string) {
  const params = new URLSearchParams({ page: '1', limit: '20', status: 'active' });
  if (q.trim()) params.set('search', q.trim());
  return '/api/admin/carriers?' + params.toString();
}

/** Parses "1,250.50" / "$425" into dollars; null when not a positive amount with at most 2 decimals. */
export function parseRate(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}
export type AssignInput = {
  carrier_id: string; carrier_rate: number; customer_rate: number; notify_carrier: boolean;
  expected_status: string; expected_carrier_id: string | null;
};
/** Same checks as the web form before sending: a carrier, both rates above zero. The server re-checks compliance. */
export function assignProblem(input: { carrierId: string | null; carrierRate: string; customerRate: string }): string | null {
  if (!input.carrierId) return t('Choose a carrier.');
  if (parseRate(input.carrierRate) == null) return t('Enter the carrier rate (more than $0).');
  if (parseRate(input.customerRate) == null) return t('Enter the customer rate (more than $0).');
  return null;
}
/** Margin as the web shows it: amount and percent of the customer rate. */
export function marginOf(carrierRate: number | null, customerRate: number | null) {
  if (carrierRate == null || customerRate == null || customerRate <= 0) return null;
  const amount = Math.round((customerRate - carrierRate) * 100) / 100;
  return { amount, percent: Math.round((amount / customerRate) * 1000) / 10 };
}

/** Date and carrier-note edits (PATCH /api/admin/orders/:id). Only changed fields are sent, as the web does. */
export type OrderEdit = {
  estimated_pickup_date?: string | null; estimated_delivery_date?: string | null;
  delivery_date_intent?: 'carrier_late' | 'reschedule';
  pickup_instructions?: string | null; delivery_instructions?: string | null;
};
const ymd = (value: string | null | undefined) => (value ?? '').slice(0, 10);
export function orderEditBody(order: Pick<StaffOrder, 'estimated_pickup_date' | 'estimated_delivery_date' | 'pickup_instructions' | 'delivery_instructions'>,
  form: { pickup: string; delivery: string; pickupNotes: string; deliveryNotes: string; intent?: 'carrier_late' | 'reschedule' | null }): OrderEdit {
  const body: OrderEdit = {};
  if (form.pickup !== ymd(order.estimated_pickup_date)) body.estimated_pickup_date = form.pickup || null;
  if (form.delivery !== ymd(order.estimated_delivery_date)) {
    body.estimated_delivery_date = form.delivery || null;
    if (form.intent) body.delivery_date_intent = form.intent;
  }
  const notes = (value: string) => value.replace(/\r\n/g, '\n').trim().slice(0, 4000);
  if (notes(form.pickupNotes) !== notes(order.pickup_instructions ?? '')) body.pickup_instructions = notes(form.pickupNotes) || null;
  if (notes(form.deliveryNotes) !== notes(order.delivery_instructions ?? '')) body.delivery_instructions = notes(form.deliveryNotes) || null;
  return body;
}
/** The web's date rules (date-validation.ts): no past dates for the field being changed; delivery not before pickup. */
export function orderEditProblem(body: OrderEdit, current: { pickup: string; delivery: string }, today: string): string | null {
  if (body.estimated_pickup_date && body.estimated_pickup_date < today) return t('Pickup date cannot be in the past.');
  if (body.estimated_delivery_date && body.estimated_delivery_date < today) return t('Delivery date cannot be in the past.');
  if ((body.estimated_pickup_date !== undefined || body.estimated_delivery_date !== undefined) && current.pickup && current.delivery && current.delivery < current.pickup) {
    return t('Delivery date cannot be earlier than the pickup date.');
  }
  return null;
}
/** A delivery date change on an order with a carrier asks whether the carrier is late (counts on its stars) or it is a reschedule. */
export const needsDeliveryIntent = (order: Pick<StaffOrder, 'carrier_id'>, body: OrderEdit) => Boolean(order.carrier_id && body.estimated_delivery_date);

// ---------------------------------------------------------------------------------------------
// Exceptions on one order: report (POST /api/admin/exceptions) and resolve
// (PATCH /api/admin/exceptions/:id/resolve), with the web order page's types, playbooks and rules
// (admin/orders/[id]/page.tsx). Reporting puts the order on hold (server); resolving does not
// resume it, except "Cancel order", which cancels it.

/** The web's built-in report list (used when the server has no configured list). */
export const EXCEPTION_TYPE_GROUPS: { group: string; items: { value: string; label: string }[] }[] = [
  { group: 'Carrier', items: [
    { value: 'carrier_cancelled', label: 'Carrier cancelled' }, { value: 'carrier_non_responsive', label: 'Carrier not responding' },
    { value: 'carrier_no_show', label: 'Carrier no-show' }, { value: 'carrier_over_capacity', label: 'Carrier over capacity' },
    { value: 'carrier_refused_load', label: 'Carrier refused load' }, { value: 'load_rejected', label: 'Load rejected' },
    { value: 'rate_dispute', label: 'Carrier rate dispute' },
  ] },
  { group: 'Vehicle', items: [
    { value: 'vehicle_not_available', label: 'Vehicle not at pickup' }, { value: 'vehicle_not_ready', label: 'Vehicle not ready' },
    { value: 'vehicle_inoperable', label: 'Vehicle inoperable' }, { value: 'vehicle_damaged', label: 'Damage reported' },
    { value: 'vehicle_missing', label: 'Vehicle missing' }, { value: 'condition_mismatch', label: 'Condition mismatch' },
  ] },
  { group: 'Delivery', items: [
    { value: 'vehicle_wrong_delivery', label: 'Wrong delivery location' }, { value: 'delivery_refused', label: 'Delivery refused' },
    { value: 'delivery_delayed', label: 'Delivery delayed' },
  ] },
  { group: 'Compliance / Finance', items: [{ value: 'duplicate_vin', label: 'Duplicate VIN' }, { value: 'invoice_dispute', label: 'Invoice dispute' }] },
  { group: 'Other', items: [{ value: 'other', label: 'Other issue' }] },
];
/** Names for types that are raised by the system or the customer portal (not in the report list). */
const OTHER_EXCEPTION_LABELS: Record<string, string> = labels({
  insurance_expired: 'Insurance expired', insurance_expiring_soon: 'Insurance expiring soon', carrier_agreement_missing: 'Carrier agreement missing',
  rate_agreement_expired: 'Rate agreement expired', rate_agreement_expiring_soon: 'Rate agreement expiring soon', route_paused: 'Route paused',
  customer_modification_request: 'Customer change request', customer_cancel_request: 'Customer cancellation request',
});
/** Server-configured types (GET /api/admin/exception-types?scope=order), grouped like the web list. */
export type ExceptionTypeOptions = { ok: true; options: { group: string; items: { value: string; label: string }[] }[] };

/** The type's name in the current language (server label for configured types, else the built-in name). */
export function exceptionTypeLabel(type: string, configured?: ExceptionTypeOptions['options']) {
  const fromServer = configured?.flatMap(group => group.items).find(item => item.value === type)?.label;
  if (fromServer) return t(fromServer);
  const builtIn = EXCEPTION_TYPE_GROUPS.flatMap(group => group.items).find(item => item.value === type)?.label;
  return builtIn ? t(builtIn) : OTHER_EXCEPTION_LABELS[type] ?? words(type);
}
export const severityTone = (severity: string | null | undefined): Tone => severity === 'critical' ? 'danger' : severity === 'low' ? 'neutral' : 'warning';
export const SEVERITY_LABEL: Record<string, string> = labels({ critical: 'Critical', medium: 'Medium', low: 'Low' });
export const isBlockingException = (item: Pick<OrderException, 'status' | 'type'>) => item.status === 'open' && !NON_BLOCKING_EXCEPTIONS.has(item.type);

/** Carrier problems are resolved by putting another carrier on the order (or with no action). */
export const CARRIER_REASSIGN_TYPES = new Set(['carrier_cancelled', 'carrier_non_responsive', 'carrier_no_show', 'carrier_over_capacity', 'carrier_refused_load', 'load_rejected']);
/** Actions whose resolution needs a note (web NOTE_REQUIRED_RESOLUTION_ACTIONS; the server checks it too). */
export const NOTE_REQUIRED_ACTIONS = new Set(['rate_waived', 'damage_claim', 'damage_documented', 'accepted_with_damage', 'dispute_settled', 'vehicle_recovered', 'vehicle_returned', 'customer_notified', 'order_cancelled', 'other']);

export type ResolveChoice = { action: string; label: string; hint: string };
/** The web's resolution playbooks: what to check, and the only actions offered for that type. */
export const EXCEPTION_PLAYBOOKS: Record<string, { steps: string[]; choices: ResolveChoice[] }> = {
  vehicle_not_available: { steps: ['Confirm with customer whether vehicle is still available.', 'Document whether a dry run fee applies.', 'Cancel order or notify customer with next steps.'],
    choices: [{ label: 'Customer notified', action: 'customer_notified', hint: 'Customer notified about unavailable vehicle and next steps.' }, { label: 'Cancel order', action: 'order_cancelled', hint: 'Order cancelled because vehicle was not available at pickup.' }] },
  vehicle_not_ready: { steps: ['Capture exact blocker (keys, paperwork, owner unavailable).', 'Notify customer and agree on new pickup readiness time.', 'Cancel only if issue cannot be resolved in window.'],
    choices: [{ label: 'Customer notified', action: 'customer_notified', hint: 'Customer informed and new readiness window confirmed.' }, { label: 'Cancel order', action: 'order_cancelled', hint: 'Order cancelled due to unresolved pickup readiness issue.' }] },
  vehicle_inoperable: { steps: ['Confirm actual operating condition and equipment needed.', 'Reassign if current carrier cannot handle inoperable unit.', 'Document commercial impact and customer communication.'],
    choices: [{ label: 'Reassign carrier', action: 'reassigned_carrier', hint: 'Carrier reassigned due to inoperable vehicle requirements.' }, { label: 'Cancel order', action: 'order_cancelled', hint: 'Order cancelled after inoperable condition review.' }] },
  vehicle_damaged: { steps: ['Document damage details with photos and timestamps.', 'Record claim/dispute details and customer acknowledgement.', 'Choose documented/accepted/settled closure path.'],
    choices: [{ label: 'Damage documented', action: 'damage_documented', hint: 'Damage documented with details and supporting evidence.' }, { label: 'Dispute settled', action: 'dispute_settled', hint: 'Damage-related dispute settled with agreed terms.' }] },
  vehicle_missing: { steps: ['Escalate immediately and capture latest known location.', 'Coordinate carrier and customer communications.', 'Close as recovered or cancelled with full audit note.'],
    choices: [{ label: 'Vehicle recovered', action: 'vehicle_recovered', hint: 'Vehicle recovered and status/location verified.' }, { label: 'Cancel order', action: 'order_cancelled', hint: 'Order cancelled after vehicle remained unrecovered.' }] },
  condition_mismatch: { steps: ['Capture mismatch details versus booked condition.', 'Confirm commercial impact and customer approval path.', 'Resolve through documentation, settlement, or cancellation.'],
    choices: [{ label: 'Damage documented', action: 'damage_documented', hint: 'Condition mismatch documented and acknowledged.' }, { label: 'Accepted with damage', action: 'accepted_with_damage', hint: 'Customer accepted delivery with noted mismatch.' }] },
  vehicle_wrong_delivery: { steps: ['Confirm actual drop location and chain of custody.', 'Coordinate return/recovery movement with carrier.', 'Notify customer and update expected correction ETA.'],
    choices: [{ label: 'Vehicle returned', action: 'vehicle_returned', hint: 'Vehicle return/recovery movement initiated and confirmed.' }, { label: 'Customer notified', action: 'customer_notified', hint: 'Customer informed about wrong delivery and correction plan.' }] },
  delivery_refused: { steps: ['Capture refusal reason and receiving party details.', 'Decide whether to return vehicle or settle dispute.', 'Notify all parties and record final disposition.'],
    choices: [{ label: 'Vehicle returned', action: 'vehicle_returned', hint: 'Vehicle returned after delivery refusal.' }, { label: 'Dispute settled', action: 'dispute_settled', hint: 'Delivery refusal dispute settled with agreed terms.' }] },
  delivery_delayed: { steps: ['Confirm latest ETA and root cause from carrier.', 'Notify customer with revised delivery timeline.', 'Keep monitoring until delivery completion.'],
    choices: [{ label: 'Customer notified', action: 'customer_notified', hint: 'Customer informed with revised ETA and delay reason.' }, { label: 'Other resolution', action: 'other', hint: 'Delay mitigation steps documented.' }] },
  duplicate_vin: { steps: ['Validate duplicate against active order record.', 'Confirm whether duplicate is intentional or error.', 'Cancel duplicate or document approved exception.'],
    choices: [{ label: 'Cancel order', action: 'order_cancelled', hint: 'Duplicate VIN order cancelled after validation.' }, { label: 'Other resolution', action: 'other', hint: 'Duplicate VIN reviewed and accepted as valid scenario.' }] },
  invoice_dispute: { steps: ['Capture dispute reason and supporting records.', 'Align commercial outcome with customer/accounting.', 'Record final adjustment, waiver, or settlement note.'],
    choices: [{ label: 'Rate waived', action: 'rate_waived', hint: 'Invoice dispute resolved via waiver/credit.' }, { label: 'Dispute settled', action: 'dispute_settled', hint: 'Invoice dispute settled with agreed amount/terms.' }] },
  rate_dispute: { steps: ['Review agreed dispatch rate versus claimed amount.', 'Confirm approved commercial decision internally.', 'Document final settlement or waiver outcome.'],
    choices: [{ label: 'Rate waived', action: 'rate_waived', hint: 'Carrier rate dispute resolved via waiver.' }, { label: 'Dispute settled', action: 'dispute_settled', hint: 'Carrier rate dispute settled with final terms.' }] },
  customer_modification_request: { steps: ['Review the requested changes with the customer.', 'Update order details (route, dates, vehicle) if approved.', 'Notify customer of the outcome on the portal.'],
    choices: [{ label: 'Changes applied', action: 'customer_notified', hint: 'Modification approved and order updated. Customer notified via portal.' }, { label: 'Request declined', action: 'other', hint: 'Modification request declined. Explain reason to customer.' }] },
  customer_cancel_request: { steps: ['Confirm cancellation terms with the customer.', 'Cancel the order or explain why cancellation cannot proceed.', 'Notify customer of the final outcome on the portal.'],
    choices: [{ label: 'Cancel order', action: 'order_cancelled', hint: 'Order cancelled per customer request.' }, { label: 'Decline cancellation', action: 'customer_notified', hint: 'Cancellation declined. Customer notified with reason.' }] },
};
const REASSIGN_STEPS = ['Reassign order to a route carrier option.', 'Or close it with no action if the carrier problem is already handled.'];
const NO_ACTION_CHOICE: ResolveChoice = { action: 'no_action', label: 'No action needed', hint: '' };
const REASSIGN_CHOICE: ResolveChoice = { action: 'reassigned_carrier', label: 'Reassign carrier', hint: 'Carrier reassigned from route options.' };

/**
 * What the resolve screen offers for one exception, as on the web: carrier problems -> reassign or no action;
 * types with a playbook -> only its actions; anything else -> "no action" with an optional note.
 */
export function resolvePlan(type: string): { steps: string[]; choices: ResolveChoice[] } {
  if (CARRIER_REASSIGN_TYPES.has(type)) return { steps: REASSIGN_STEPS, choices: [REASSIGN_CHOICE, NO_ACTION_CHOICE] };
  return EXCEPTION_PLAYBOOKS[type] ?? { steps: [], choices: [NO_ACTION_CHOICE] };
}
/** Reassigning goes through the assign screen first; only then is the exception resolved. */
export const resolvesByReassigning = (action: string) => action === 'reassigned_carrier';

export type ResolveBody = { action: string; note?: string; newCarrierId?: string; adjustedRate?: number };
/** The web's checks before sending a resolution. */
export function resolveProblem(type: string, action: string, note: string): string | null {
  if (!action) return t('Choose how this was resolved.');
  if (!resolvePlan(type).choices.some(choice => choice.action === action)) return t('Choose one of the suggested resolution actions for this exception.');
  if (NOTE_REQUIRED_ACTIONS.has(action) && !note.trim()) return t('Write a short note on how this was resolved.');
  return null;
}
export function resolveBody(action: string, note: string, reassign?: { carrierId: string; carrierRate: number }): ResolveBody {
  const body: ResolveBody = { action };
  const clean = note.trim().slice(0, 2000);
  if (clean) body.note = clean;
  if (reassign) { body.newCarrierId = reassign.carrierId; body.adjustedRate = reassign.carrierRate; }
  return body;
}

export type ExceptionReport = { order_id: string; type: string; severity: 'critical' | 'medium' | 'low'; description: string };
/** Report on an order that is still moving (delivered and cancelled orders are handled on the web admin). */
export const canReportException = (order: Pick<StaffOrder, 'status'>, permissions: string[]) => permissions.includes(MANAGE) && !isClosed(order.status);
export function reportProblem(type: string, description: string): string | null {
  if (!type) return t('Choose what went wrong.');
  if (!description.trim()) return t('Describe what happened.');
  if (description.trim().length > 5000) return t('The description is too long (5,000 characters at most).');
  return null;
}
export const reportBody = (orderId: string, type: string, severity: ExceptionReport['severity'], description: string): ExceptionReport =>
  ({ order_id: orderId, type, severity, description: description.trim() });

/** Customer conversation on one order (GET/POST /api/admin/orders/:id/messages). */
export type StaffOrderMessage = { id: string; author_type: 'customer' | 'admin' | string; author_name: string; content: string; is_update_request: boolean; created_at: string };
export type StaffMessages = { ok: true; messages: StaffOrderMessage[]; pending_update_requests: number };
