// Staff (admin, dispatcher, sales, accounting…) API shapes from /api/admin/* and /api/mobile/v1/staff,
// with the web admin's own words (admin-order-board.ts), so the app and the website say the same thing.
// The server enforces every permission; the app only uses them to hide what a person cannot open.

import type { Tone } from '../design/theme';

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
};
export type BoardCounts = Record<'all' | 'needs_carrier' | 'pending_customer' | 'confirmed' | 'dispatched' | 'awaiting_pickup' | 'in_transit' | 'late' | 'exceptions' | 'delivered' | 'cancelled', number>;
export type BoardPage = { ok: true; orders: StaffOrder[]; page: number; limit: number; total: number; counts: BoardCounts };

export type Party = { id: string; company_name: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null };
export type ActivityEvent = { id: number | string; event_type: string; description: string | null; actor_name: string | null; created_at: string };
export type OrderNote = { id: number | string; content: string; author: string | null; pinned: boolean; created_at: string };
export type OrderException = { id: number | string; type: string; severity: string | null; status: string; description: string | null; reported_at: string };
export type StaffOrderDetail = {
  ok: true; order: StaffOrder; customer: (Party & { payment_terms: string | null }) | null; carrier: (Party & { dot_number: string | null }) | null;
  activity_events: ActivityEvent[]; notes: OrderNote[]; exceptions: OrderException[];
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

/** One bounded board page; no map lookups and no carrier list (both are web-only extras). */
export function boardQuery(stage: BoardStage, page: number, options: { q?: string; carrierId?: string; limit?: number } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(options.limit ?? BOARD_PAGE), map_coords: '0', include_carriers: '0' });
  if (stage !== 'all') params.set('status', stage);
  if (options.q) params.set('q', options.q);
  if (options.carrierId) params.set('carrier_id', options.carrierId);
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

/** Customer conversation on one order (GET/POST /api/admin/orders/:id/messages). */
export type StaffOrderMessage = { id: string; author_type: 'customer' | 'admin' | string; author_name: string; content: string; is_update_request: boolean; created_at: string };
export type StaffMessages = { ok: true; messages: StaffOrderMessage[]; pending_update_requests: number };
