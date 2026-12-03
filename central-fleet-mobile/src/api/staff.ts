// Staff (admin, dispatcher, sales, accounting…) API shapes from /api/admin/* and /api/mobile/v1/staff,
// with the web admin's own words (admin-order-board.ts), so the app and the website say the same thing.
// The server enforces every permission; the app only uses them to hide what a person cannot open.

import type { Tone } from '../design/theme';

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
  { value: 'needs_carrier', label: 'Unassigned' }, { value: 'dispatched', label: 'Dispatched' }, { value: 'awaiting_pickup', label: 'Awaiting pickup' },
  { value: 'in_transit', label: 'In transit' }, { value: 'late', label: 'Late' }, { value: 'exceptions', label: 'Exceptions' },
  { value: 'delivered', label: 'Delivered' }, { value: 'all', label: 'All' },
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
  if (order.status === 'dispatched') return order.carrier_ack_status === 'pending' ? 'Dispatched' : 'Awaiting pickup';
  return ({
    needs_carrier: 'Unassigned', pending_customer: 'Pending customer', carrier_pending_acceptance: 'Dispatched', confirmed: 'Confirmed',
    in_transit: 'In transit', delivered: 'Delivered', cancelled: 'Cancelled', on_hold: 'On hold',
  } as Record<string, string>)[order.status] ?? order.status.replace(/_/g, ' ');
}
export function staffStatusTone(status: string): Tone {
  return ({ needs_carrier: 'danger', pending_customer: 'warning', on_hold: 'warning', in_transit: 'success', delivered: 'neutral', cancelled: 'neutral' } as Record<string, Tone>)[status] ?? 'info';
}
export const carrierStatusTone = (status: string): Tone => ({ active: 'success', pending: 'warning', invited: 'info', suspended: 'danger' } as Record<string, Tone>)[status] ?? 'neutral';
export const words = (value: string | null | undefined) => value ? value.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : '';
export const telHref = (phone: string) => 'tel:' + phone.replace(/[^+\d]/g, '');
