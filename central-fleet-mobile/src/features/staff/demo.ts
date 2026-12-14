// Synthetic sample data for the staff (admin) demo. No real customer, carrier, person, address or VIN.
// The board rules follow the web admin board (admin-order-board.ts). Nothing here is ever sent anywhere.
import type { BoardCounts, BoardFilters, BoardPage, BoardStage, CarrierPage, RouteMatch, StaffCarrier, StaffMe, StaffMessages, StaffOrder, StaffOrderDetail } from '../../api/staff';
import type { BolState } from '../../api/staff-order';
import type { LiveTracking } from '../../api/carrier';
import { demoLiveTracking } from '../carrier/demo';
import { localToday } from '../../lib/format';

const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

export const demoStaffMe: StaffMe = {
  ok: true,
  staff: { id: 1, name: 'Taylor Demo', email: 'taylor.demo@example.invalid', role: 'admin', role_label: 'Administrator' },
  permissions: ['orders.view', 'orders.manage', 'carriers.view', 'finance.view', 'inquiries.view', 'inquiries.manage', 'customers.view'],
};

export const demoStaffCarriers: StaffCarrier[] = [
  { id: 'DEMO-C1', company_name: 'Maple Transport · Demo', status: 'active', dot_number: '0000001', mc_number: 'MC-000001', contact_name: 'Alex Demo', contact_email: 'alex.demo@example.invalid', contact_phone: '4165550101', insurance_status: 'valid', star_rating: 4.8, active_loads: 3, total_shipments: 214, city: 'Toronto', province: 'ON', areas_summary: 'Ontario, Québec' },
  { id: 'DEMO-C2', company_name: 'Northern Haul · Demo', status: 'active', dot_number: '0000002', mc_number: 'MC-000002', contact_name: 'Sam Demo', contact_email: 'sam.demo@example.invalid', contact_phone: '6135550102', insurance_status: 'valid', star_rating: 4.5, active_loads: 2, total_shipments: 96, city: 'Ottawa', province: 'ON', areas_summary: 'Ontario' },
  { id: 'DEMO-C3', company_name: 'Rive-Sud Auto Transport · Demo', status: 'active', dot_number: '0000003', mc_number: null, contact_name: 'Chris Demo', contact_email: 'chris.demo@example.invalid', contact_phone: '5145550103', insurance_status: 'expiring', star_rating: 4.2, active_loads: 1, total_shipments: 51, city: 'Montréal', province: 'QC', areas_summary: 'Québec, Ontario' },
  { id: 'DEMO-C4', company_name: 'Lakehead Carriers · Demo', status: 'pending', dot_number: null, mc_number: null, contact_name: 'Pat Demo', contact_email: 'pat.demo@example.invalid', contact_phone: null, insurance_status: null, star_rating: null, active_loads: 0, total_shipments: 0, city: 'Thunder Bay', province: 'ON', areas_summary: null },
];
const customers = ['Maple Auto Group · Demo', 'Lakeshore Motors · Demo', 'Capital City Cars · Demo'];

function order(id: string, status: string, carrier: number | null, vehicle: [string, string, string], pickup: number, delivery: number, extra: Partial<StaffOrder> = {}): StaffOrder {
  const [year, make, model] = vehicle; const c = carrier == null ? null : demoStaffCarriers[carrier];
  const pickedUp = ['in_transit', 'delivered'].includes(status);
  return {
    id, customer_id: 'DEMO-DEALER', customer_name: customers[Number(id.slice(-1)) % customers.length], carrier_id: c?.id ?? null, carrier_name: c?.company_name ?? null,
    vehicle_type: 'suv', vin: `DEMO ···· ${id.slice(-4)}`, year, make, model, transport_type: 'open',
    pickup_address: '100 Example Avenue', pickup_city: 'Toronto', pickup_province: 'ON', pickup_contact_name: 'Demo lot manager', pickup_contact_phone: '4165550100',
    delivery_address: '200 Example Boulevard', delivery_city: 'Montréal', delivery_province: 'QC', delivery_contact_name: 'Demo receiving desk', delivery_contact_phone: '5145550100',
    customer_price: 465, carrier_cost: 360, status, carrier_ack_status: c ? 'accepted' : null,
    estimated_pickup_date: day(pickup), estimated_delivery_date: day(delivery),
    actual_pickup_date: pickedUp ? day(pickup) : null, actual_delivery_date: status === 'delivered' ? day(delivery) : null,
    created_at: ago(24 * (4 - pickup)), open_exceptions: 0, ...extra,
  };
}
export const demoStaffOrders: StaffOrder[] = [
  order('DEMO-3101', 'needs_carrier', null, ['2025', 'Ford', 'F-150'], 2, 4, { vehicle_type: 'pickup', delivery_city: 'Québec City' }),
  order('DEMO-3102', 'needs_carrier', null, ['2024', 'Toyota', 'Corolla'], 1, 2, { vehicle_type: 'sedan', pickup_city: 'Hamilton' }),
  order('DEMO-3103', 'dispatched', 1, ['2023', 'Honda', 'CR-V'], 1, 2, { carrier_ack_status: 'pending', pickup_city: 'Ottawa', delivery_city: 'Toronto', delivery_province: 'ON' }),
  order('DEMO-3104', 'dispatched', 0, ['2024', 'Hyundai', 'Kona'], 0, 1),
  order('DEMO-3105', 'in_transit', 0, ['2024', 'Toyota', 'RAV4'], -1, 1),
  order('DEMO-3106', 'in_transit', 2, ['2022', 'Kia', 'Sportage'], -4, -1, { open_exceptions: 1, delivery_city: 'Ottawa', delivery_province: 'ON' }),
  order('DEMO-3107', 'in_transit', 1, ['2023', 'Mazda', 'CX-30'], -1, 0, { pickup_city: 'Kingston' }),
  order('DEMO-3108', 'on_hold', 2, ['2021', 'Chevrolet', 'Malibu'], 1, 3, { vehicle_type: 'sedan', open_exceptions: 1 }),
  order('DEMO-3099', 'delivered', 0, ['2022', 'Nissan', 'Rogue'], -6, -5),
  order('DEMO-3098', 'delivered', 1, ['2020', 'Subaru', 'Forester'], -9, -8),
  order('DEMO-3097', 'cancelled', null, ['2021', 'Jeep', 'Compass'], -3, -1),
];

const finished = (o: StaffOrder) => o.status === 'delivered' || o.status === 'cancelled';
const isLate = (o: StaffOrder) => !finished(o) && Boolean(o.estimated_delivery_date && o.estimated_delivery_date < day(0));
const inStage = (o: StaffOrder, stage: BoardStage) => {
  switch (stage) {
    case 'all': return true;
    case 'dispatched': return o.status === 'carrier_pending_acceptance' || (o.status === 'dispatched' && o.carrier_ack_status === 'pending');
    case 'awaiting_pickup': return o.status === 'dispatched' && o.carrier_ack_status !== 'pending';
    case 'late': return isLate(o);
    case 'exceptions': return (o.open_exceptions ?? 0) > 0;
    default: return o.status === stage;
  }
};
const scoped = (carrierId?: string) => demoStaffOrders.filter(o => !carrierId || o.carrier_id === carrierId);

export function demoBoardCounts(carrierId?: string): BoardCounts {
  const list = scoped(carrierId); const count = (test: (o: StaffOrder) => boolean) => list.filter(test).length;
  return {
    all: list.length, needs_carrier: count(o => o.status === 'needs_carrier'), pending_customer: count(o => o.status === 'pending_customer'),
    confirmed: count(o => o.status === 'confirmed'), dispatched: count(o => inStage(o, 'dispatched')), awaiting_pickup: count(o => inStage(o, 'awaiting_pickup')),
    in_transit: count(o => o.status === 'in_transit'), late: count(isLate), exceptions: count(o => inStage(o, 'exceptions')),
    delivered: count(o => o.status === 'delivered'), cancelled: count(o => o.status === 'cancelled'),
  };
}
export function demoBoard(stage: BoardStage, q = '', carrierId?: string, limit = 25, filters?: BoardFilters): BoardPage {
  const text = q.trim().toLowerCase();
  const city = (value: string | null, wanted = '') => !wanted.trim() || (value ?? '').toLowerCase().includes(wanted.trim().toLowerCase());
  const created = (o: StaffOrder) => o.created_at.slice(0, 10);
  const filtered = (o: StaffOrder) => !filters || ((!filters.transport || o.transport_type === filters.transport) && city(o.pickup_city, filters.pickupCity)
    && city(o.delivery_city, filters.deliveryCity) && (!filters.from || created(o) >= filters.from) && (!filters.to || created(o) <= filters.to));
  const matches = scoped(carrierId).filter(o => inStage(o, stage) && filtered(o) && (!text || [o.id, o.vin, o.customer_name, o.carrier_name, o.pickup_city, o.delivery_city, o.make, o.model]
    .some(value => value?.toLowerCase().includes(text))));
  return { ok: true, orders: matches.slice(0, limit), page: 1, limit, total: matches.length, counts: demoBoardCounts(carrierId) };
}
export function demoStaffOrder(id: string): StaffOrderDetail {
  const found = demoStaffOrders.find(o => o.id === id);
  if (!found) throw new Error('Sample order not found.');
  const carrier = demoStaffCarriers.find(c => c.id === found.carrier_id);
  const events = [
    ...(found.status === 'delivered' ? [{ id: 4, event_type: 'delivered', description: 'Delivered and signed for (sample)', actor_name: carrier?.contact_name ?? null, created_at: ago(20) }] : []),
    ...(['in_transit', 'delivered'].includes(found.status) ? [{ id: 3, event_type: 'picked_up', description: 'Picked up · photos and odometer recorded (sample)', actor_name: carrier?.contact_name ?? null, created_at: ago(30) }] : []),
    ...(carrier ? [{ id: 2, event_type: 'carrier_assigned', description: `Assigned to ${carrier.company_name} (sample)`, actor_name: 'Taylor Demo', created_at: ago(50) }] : []),
    { id: 1, event_type: 'created', description: 'Order created from a customer booking (sample)', actor_name: 'System', created_at: found.created_at },
  ];
  return {
    ok: true, order: found,
    customer: { id: 'DEMO-DEALER', company_name: found.customer_name ?? 'Demo customer', contact_name: 'Jordan Demo', contact_email: 'jordan.demo@example.invalid', contact_phone: '4165550100', payment_terms: 'net_30' },
    carrier: carrier ? { id: carrier.id, company_name: carrier.company_name, contact_name: carrier.contact_name, contact_email: carrier.contact_email, contact_phone: carrier.contact_phone, dot_number: carrier.dot_number } : null,
    activity_events: events,
    notes: [{ id: 1, content: 'Sample note: customer prefers morning pickups.', author: 'Taylor Demo', pinned: true, created_at: ago(48) }],
    ...demoOrderPapers(found),
    exceptions: (found.open_exceptions ?? 0) > 0
      ? found.status === 'on_hold'
        ? [{ id: 'EXC-DEMO-1', type: 'vehicle_damaged', severity: 'critical', status: 'open', description: 'Sample: scratch on the rear bumper noticed at pickup.', reported_at: ago(6), reported_by: 'carrier' },
          { id: 'EXC-DEMO-0', type: 'vehicle_not_ready', severity: 'medium', status: 'resolved', description: 'Sample: keys were not at the dealership.', reported_at: ago(30), reported_by: 'admin',
            resolved_at: ago(26), resolution_action: 'customer_notified', resolution_note: 'Customer informed and new readiness window confirmed.' }]
        : [{ id: 'EXC-DEMO-2', type: 'delivery_delayed', severity: 'medium', status: 'open', description: 'Sample: carrier reports a one-day delay.', reported_at: ago(6), reported_by: 'admin' }]
      : [],
  };
}
/** Sample documents, invoice and purchase order: picked-up orders have photos, delivered ones a sent invoice. */
function demoOrderPapers(o: StaffOrder): Pick<StaffOrderDetail, 'attachments' | 'invoices' | 'carrier_payments'> {
  const pickedUp = ['in_transit', 'delivered'].includes(o.status); const assigned = Boolean(o.carrier_id) && o.status !== 'cancelled';
  return {
    attachments: [
      ...(assigned ? [{ id: 9001, document_type: 'bill_of_lading', name: `BOL-${o.id}.pdf`, url: '', mime_type: 'application/pdf', size_kb: 84, uploaded_at: ago(40) }] : []),
      ...(pickedUp ? [{ id: 9002, document_type: 'inspection_report', name: 'pickup-front.jpg', url: '', mime_type: 'image/jpeg', size_kb: 1220, uploaded_at: ago(30) }] : []),
      { id: 9003, document_type: 'vehicle_release', name: 'release-form.pdf', url: '', mime_type: 'application/pdf', size_kb: 210, uploaded_at: o.created_at },
    ],
    invoices: o.status === 'cancelled' ? [] : [{ id: `INV-${o.id}`, status: o.status === 'delivered' ? 'sent' : 'draft', amount: o.customer_price ?? 0,
      total_due: Math.round((o.customer_price ?? 0) * 113) / 100, due_date: o.status === 'delivered' ? day(25) : null, issued_at: o.status === 'delivered' ? ago(20) : null }],
    carrier_payments: assigned ? [{ id: 7000 + Number(o.id.slice(-2)), status: o.status === 'delivered' ? 'approved' : 'pending', amount: o.carrier_cost ?? 0, po_number: `PO-${o.id.slice(-4)}`, due_date: null }] : [],
  };
}
export function demoBol(id: string): BolState {
  const o = demoStaffOrders.find(item => item.id === id);
  return { ok: true, bol_number: `BOL-${id}`, status: o?.status ?? 'dispatched', document: o?.carrier_id ? { id: 9001, name: `BOL-${id}.pdf`, made_at: ago(40) } : null,
    signed: o?.status === 'delivered', signed_at: o?.status === 'delivered' ? ago(20) : null, received_by: o?.status === 'delivered' ? 'Demo receiving desk' : null,
    pickup_address_incomplete: false, delivery_address_incomplete: false, carrier_bol_documents: [] };
}
/** The carrier demo's sample trip, on the staff order (moving only while the order is in transit). */
export function demoStaffTracking(id: string): LiveTracking {
  const o = demoStaffOrders.find(item => item.id === id); const trip = demoLiveTracking('DEMO-1042');
  const moving = o?.status === 'in_transit';
  return { ...trip, live_tracking_enabled: moving, active: moving, order: { ...trip.order, id, status: o?.status ?? 'dispatched', pickup_city: o?.pickup_city ?? trip.order.pickup_city, delivery_city: o?.delivery_city ?? trip.order.delivery_city },
    tag: moving ? trip.tag : null, device: moving ? trip.device : null, trail: moving ? trip.trail : [] };
}
export function demoCarrierPage(q = '', activeOnly = false): CarrierPage {
  const text = q.trim().toLowerCase();
  const carriers = demoStaffCarriers.filter(c => (!activeOnly || c.status === 'active') && !text || [c.company_name, c.contact_name, c.city, c.dot_number, c.mc_number].some(value => value?.toLowerCase().includes(text)));
  return { ok: true, carriers, page: 1, limit: 25, total: carriers.length };
}

/** Sample lane suggestions: two carriers with lane rates, the first one marked as last used. */
export function demoRouteMatch(order: StaffOrder): RouteMatch {
  const options = demoStaffCarriers.slice(0, 2).map((c, index) => ({
    id: `DEMO-RCO-${index + 1}`, carrier_id: c.id, carrier_name: c.company_name, is_default: index === 0, rank: index + 1,
    pricing: { carrier_rate: 360 + index * 25, customer_rate: order.customer_price ?? 465 },
  }));
  return { ok: true, route_match: { route: { id: 'DEMO-ROUTE', name: `${order.pickup_city} → ${order.delivery_city} (sample)` }, route_options: options },
    historical_lane: { count: 12, avgCarrier: 370, avgCustomer: 470 } };
}
export function demoStaffMessages(id: string): StaffMessages {
  return { ok: true, pending_update_requests: 1, messages: [
    { id: 'DEMO-M1', author_type: 'customer', author_name: 'Jordan Demo', content: `Sample question about ${id}: when will the vehicle be picked up?`, is_update_request: true, created_at: ago(5) },
  ] };
}
