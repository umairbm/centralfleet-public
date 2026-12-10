import type { QuoteDocuments } from './quote-documents';
import type { CardBalance } from './card-payment';
// Synthetic sample data for the customer (dealership) demo. No real customer, carrier, address or VIN.
// Dates are relative to today so the demo always looks current. Nothing here is ever sent anywhere.
import type {
  CustomerHomeSummary, CustomerMe, CustomerOrder, CustomerQuote, CustomerRequest, Invoice, InvoiceDetail, OrderCounts, OrderDetail,
  OrderFilter, OrderMessage, OrderPage, OrderSearch, Organization, QuoteFilter,
} from '../../api/customer';
import { localToday } from '../../lib/format';
import type { LiveTracking } from '../../api/carrier';
import { demoLiveTracking } from '../carrier/demo';
import type { SavedLocation } from './booking';
import type { ActivityEvent, LinkedInvoice } from './order-extras';

const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const ORG = 'DEMO-DEALER';

export const demoOrganizations: Organization[] = [
  { id: ORG, company_name: 'Maple Auto Group · Demo', is_primary: true, role_label: 'Owner' },
  { id: 'DEMO-DEALER-2', company_name: 'Lakeshore Motors · Demo', role_label: 'Member' },
];

const stop = {
  pickup_address: '100 Example Avenue', pickup_city: 'Toronto', pickup_province: 'ON', pickup_contact_name: 'Demo lot manager', pickup_contact_phone: null,
  delivery_address: '200 Example Boulevard', delivery_city: 'Montréal', delivery_province: 'QC', delivery_contact_name: 'Demo receiving desk', delivery_contact_phone: null,
};
function order(id: string, status: string, vehicle: [string, string, string], pickup: number, delivery: number, price: number, extra: Partial<CustomerOrder> = {}): CustomerOrder {
  const [year, make, model] = vehicle;
  const pickedUp = ['in_transit', 'delivered'].includes(status);
  return {
    ...stop, id, customer_id: ORG, vehicle_type: 'suv', vin: `DEMO ···· ${id.slice(-4)}`, year, make, model, condition: 'running', transport_type: 'open',
    customer_price: price, status, estimated_pickup_date: day(pickup), estimated_delivery_date: day(delivery),
    actual_pickup_date: pickedUp ? day(pickup) : null, actual_delivery_date: status === 'delivered' ? day(delivery) : null,
    created_at: ago(24 * (3 - pickup)), updated_at: ago(3), ...extra,
  };
}
export const demoOrders: CustomerOrder[] = [
  order('DEMO-2051', 'in_transit', ['2024', 'Toyota', 'RAV4'], -1, 1, 465, { live_tracking_enabled: true }),
  order('DEMO-2052', 'dispatched', ['2023', 'Honda', 'Civic'], 1, 2, 425, { vehicle_type: 'sedan', pickup_city: 'Ottawa', live_tracking_enabled: true }),
  order('DEMO-2053', 'needs_carrier', ['2025', 'Ford', 'F-150'], 3, 5, 610, { vehicle_type: 'pickup', delivery_city: 'Québec City' }),
  order('DEMO-2049', 'in_transit', ['2022', 'Hyundai', 'Tucson'], -4, -1, 465, { delivery_city: 'Ottawa', delivery_province: 'ON' }),
  order('DEMO-2054', 'on_hold', ['2021', 'Kia', 'Sorento'], 2, 4, 465, { pickup_city: 'Hamilton' }),
  order('DEMO-2047', 'delivered', ['2022', 'Mazda', 'CX-5'], -7, -6, 465),
  order('DEMO-2045', 'delivered', ['2020', 'Chevrolet', 'Equinox'], -20, -19, 465, { delivery_city: 'Kingston', delivery_province: 'ON' }),
  order('DEMO-2031', 'delivered', ['2021', 'Nissan', 'Rogue'], -42, -40, 465),
];
const finished = (status: string) => ['delivered', 'cancelled'].includes(status);
const isLate = (item: CustomerOrder) => !finished(item.status) && Boolean(item.estimated_delivery_date && item.estimated_delivery_date < day(0));

export function demoCounts(): OrderCounts {
  return {
    needs_carrier: demoOrders.filter(item => ['needs_carrier', 'pending_customer', 'carrier_pending_acceptance'].includes(item.status)).length,
    in_transit: demoOrders.filter(item => item.status === 'in_transit').length,
    late: demoOrders.filter(isLate).length,
    completed: demoOrders.filter(item => item.status === 'delivered').length,
  };
}
export function demoOrderPage(filter: OrderFilter, search: OrderSearch = {}): OrderPage {
  const words = (search.q ?? '').toLowerCase().split(/\s+/).filter(word => word.length > 0);
  const text = (item: CustomerOrder) => [item.id, item.vin, item.year, item.make, item.model, item.pickup_city, item.delivery_city].join(' ').toLowerCase();
  const orders = demoOrders.filter(item => (filter === 'all' || (filter === 'delivered' ? item.status === 'delivered' : filter === 'cancelled' ? item.status === 'cancelled' : !finished(item.status)))
    && (!search.organizationId || item.customer_id === search.organizationId) && words.every(word => text(item).includes(word)));
  return { ok: true, orders, page: 1, limit: 25, total: orders.length };
}
export function demoOrder(id: string): OrderDetail {
  const found = demoOrders.find(item => item.id === id);
  if (!found) throw new Error('Sample order not found.');
  const documents = found.status === 'delivered'
    ? [{ id: 1, document_type: 'bol', filename: `${id}-bill-of-lading.pdf`, file_url: `/uploads/demo/${id}-bol.pdf`, uploaded_at: ago(30) }] : [];
  return { ok: true, order: found, documents };
}

function quote(id: string, status: string, perUnit: number | null, vehicles: [string, string, string, string][], extra: Partial<CustomerQuote> = {}): CustomerQuote {
  return {
    id, customer_id: ORG, status, pickup_address: '100 Example Avenue, Toronto, ON', pickup_date_requested: day(4),
    delivery_address: '200 Example Boulevard, Montréal, QC', delivery_date_requested: day(6),
    customer_price_per_unit: perUnit == null ? null : perUnit.toFixed(2), customer_price_total: perUnit == null ? null : (perUnit * vehicles.length).toFixed(2),
    valid_until: day(5), transit_days_estimate: 2, special_instructions: null, created_at: ago(30), updated_at: ago(4),
    vehicles: vehicles.map(([year, make, model, type], index) => ({ id: index + 1, vin: null, year, make, model, trim: null, vehicle_type: type,
      condition: 'running', transport_type: 'open', customer_price: perUnit == null ? null : perUnit.toFixed(2) })),
    ...extra,
  };
}
export const demoQuotes: CustomerQuote[] = [
  quote('DEMO-Q-311', 'sent_to_customer', 445, [['2024', 'Toyota', 'Corolla', 'sedan'], ['2024', 'Toyota', 'Camry', 'sedan']]),
  quote('DEMO-Q-312', 'sent_to_customer', 620, [['2025', 'Ram', '1500', 'pickup']], { delivery_address: '300 Example Road, Québec City, QC' }),
  quote('DEMO-Q-313', 'sourcing_rates', null, [['2023', 'Subaru', 'Outback', 'suv']], { pickup_address: '400 Example Street, Ottawa, ON' }),
  quote('DEMO-Q-305', 'accepted', 465, [['2022', 'Mazda', 'CX-5', 'suv']], { valid_until: day(-6) }),
  quote('DEMO-Q-301', 'expired', 425, [['2021', 'Honda', 'Accord', 'sedan']], { valid_until: day(-10) }),
];
const quoteLists: Record<QuoteFilter, string[]> = {
  pending_response: ['sent_to_customer'], active: ['new_request', 'sourcing_rates', 'ready_for_review'], completed: ['accepted', 'declined', 'expired', 'cancelled'],
};
export const demoQuoteList = (filter: QuoteFilter) => demoQuotes.filter(item => quoteLists[filter].includes(item.status));
export function demoQuote(id: string) {
  const found = demoQuotes.find(item => item.id === id);
  if (!found) throw new Error('Sample quote not found.');
  return found;
}

export function demoHome(): CustomerHomeSummary {
  const active = demoOrders.filter(item => !finished(item.status));
  return {
    ok: true, contact_name: 'Jordan Demo', organizations: demoOrganizations, active_organization_id: ORG, counts: demoCounts(),
    quotes_waiting: demoQuoteList('pending_response').length, latest_orders: active.slice(0, 3), active_total: active.length,
    invoices_open: 2, invoices_overdue: 1, balance_owing: 1050.90, overdue_owing: 525.45,
  };
}
export const demoCustomerMe: CustomerMe = {
  ok: true,
  contact: { id: 1, name: 'Jordan Demo', email: 'jordan.demo@example.invalid', phone: null, role: 'owner' },
  customer: { id: ORG, company_name: 'Maple Auto Group · Demo', contact_email: null, contact_phone: null, payment_terms: 'net_30' },
  accessible_organizations: demoOrganizations, active_organization_id: ORG,
};

export function demoMessages(id: string): OrderMessage[] {
  if (id !== 'DEMO-2051') return [];
  return [
    { id: 'm1', order_id: id, author_type: 'customer', author_name: 'Jordan Demo', content: 'Hi, can you confirm the delivery window for tomorrow?', is_update_request: true, created_at: ago(5) },
    { id: 'm2', order_id: id, author_type: 'admin', author_name: 'Central Fleet dispatch', content: 'Sample reply: the driver expects to arrive between 10:00 and 12:00.', is_update_request: false, created_at: ago(4) },
  ];
}
export function demoRequests(id: string): CustomerRequest[] {
  if (id !== 'DEMO-2052') return [];
  return [{ id: 'r1', order_id: id, type: 'customer_modification_request', description: 'Sample: please pick up after 2 pm.', status: 'resolved',
    created_at: ago(26), resolved_at: ago(20), resolution_note: 'Sample: pickup moved to the afternoon.' }];
}

function invoice(id: string, status: string, orderId: string, amount: number, issued: number, paid: number): Invoice {
  const found = demoOrders.find(item => item.id === orderId)!;
  const total = Math.round(amount * 1.13 * 100) / 100;
  return {
    id, order_id: orderId, customer_id: ORG, amount, total_due: total, status, amount_paid: paid ? total : 0, balance_due: paid ? 0 : total,
    issued_at: day(issued), due_date: day(issued + 30), paid_at: paid ? day(issued + paid) : null,
    vehicle_label: `${found.year} ${found.make} ${found.model}`, order_vin: found.vin, order_pickup_city: found.pickup_city, order_delivery_city: found.delivery_city,
  };
}
export const demoInvoices: Invoice[] = [
  invoice('DEMO-INV-1047', 'sent', 'DEMO-2047', 465, -6, 0),
  invoice('DEMO-INV-1045', 'paid', 'DEMO-2045', 465, -19, 9),
  invoice('DEMO-INV-1031', 'overdue', 'DEMO-2031', 465, -40, 0),
];
export function demoInvoice(id: string): InvoiceDetail {
  const found = demoInvoices.find(item => item.id === id);
  if (!found) throw new Error('Sample invoice not found.');
  return {
    ok: true,
    invoice: { ...found, hst_amount: Math.round(found.amount * 0.13 * 100) / 100, hst_rate: 13, gst_amount: null, pst_amount: null, qst_amount: null, gst_rate: null, pst_rate: null, qst_rate: null },
    order: demoOrders.find(item => item.id === found.order_id) ?? null,
    customer: { company_name: 'Maple Auto Group · Demo', billing_email: 'billing.demo@example.invalid', billing_address: '100 Example Avenue', billing_city: 'Toronto', billing_province: 'ON', billing_postal_code: 'M5V 0A1' },
  };
}

export const demoLocations = (organizationId: string): SavedLocation[] => organizationId !== ORG ? [] : [
  { id: 'L1', organization_id: ORG, name: 'Main lot · Demo', address: '100 Example Avenue', city: 'Toronto', province: 'ON', postal_code: 'M5V 0A1', contact_name: 'Demo lot manager', contact_phone: '4165550100', is_default: true },
  { id: 'L2', organization_id: ORG, name: 'Montréal store · Demo', address: '200 Example Boulevard', city: 'Montréal', province: 'QC', postal_code: 'H2X 1Y4', contact_name: 'Demo receiving desk', contact_phone: '5145550100', is_default: false },
];

/** Sample price per vehicle on a lane (the real price comes from the server's route pricing). */
const demoRates: Record<string, number> = { sedan: 425, suv: 465, pickup: 525, van: 525, motorcycle: 300, oversized: 720 };
export function demoPricePreview(pickupCity: string, deliveryCity: string, type: string) {
  if (pickupCity.trim().toLowerCase() === deliveryCity.trim().toLowerCase()) return { route_found: false };
  return { route_found: true, customer_rate: demoRates[type] ?? null };
}

/** Sample card balance: the open sample invoices of the demo dealership. */
export const demoCardBalance = (): CardBalance => ({ ok: true, ready: true, feePercent: 3.6, groups: [{
  customerId: 'DEMO-CUSTOMER', company: 'Demo Motors',
  invoices: demoInvoices.filter(item => item.status === 'sent' || item.status === 'overdue').map(item => ({
    id: item.id, orderId: item.order_id, status: item.status, dueDate: item.due_date, issuedAt: item.issued_at,
    total: Math.round(item.amount * 1.13 * 100) / 100, vehicle: item.vehicle_label ?? '', vin: null, route: '' })),
}] });

/** Sample quote documents: one car with a release, one the customer said needs none. */
export function demoQuoteDocuments(id: string): QuoteDocuments {
  const vehicles = demoQuote(id).vehicles.map((v, index) => ({ vin: v.vin, year: v.year ?? '', make: v.make ?? '', model: v.model ?? '', release_not_required: index > 0 }));
  return { ok: true, vehicles, documents: vehicles[0]?.vin
    ? [{ id: 1, document_type: 'vehicle_release', filename: 'release.pdf', file_url: '/uploads/quotes/demo/release.pdf', uploaded_at: new Date().toISOString(), vehicle_vin: vehicles[0].vin }] : [] };
}

/** Customer's live map in the demo: the sample Toronto → Montréal trip on the order that is on the road; a dispatched one has not started. */
export function demoOrderTracking(id: string): LiveTracking {
  const item = demoOrders.find(entry => entry.id === id);
  if (!item) throw new Error('Sample order not found.');
  const trip = demoLiveTracking('DEMO-1042'); const moving = item.live_tracking_enabled === true && item.status === 'in_transit';
  return { ...trip, live_tracking_enabled: item.live_tracking_enabled === true, active: moving,
    order: { ...trip.order, id, status: item.status },
    tag: moving ? trip.tag : null, device: moving ? trip.device : null, trail: moving ? trip.trail : [] };
}

/** Sample order documents (as /api/portal/orders/:id/documents answers). */
export const demoOrderDocuments = (id: string) => ({ ok: true as const, documents: demoOrder(id).documents, release_not_required: false });
/** Sample history of an order or a quote. */
export function demoActivity(id: string): ActivityEvent[] {
  const events: ActivityEvent[] = [
    { id: `${id}-1`, event_type: 'created', actor_type: 'customer_portal', actor_name: 'Customer', description: 'Order placed.', created_at: ago(72) },
    { id: `${id}-2`, event_type: 'dispatch_sent', actor_type: 'admin', actor_name: 'Central Fleet', description: 'A carrier was assigned.', created_at: ago(48) },
  ];
  const item = demoOrders.find(entry => entry.id === id);
  if (item && ['in_transit', 'delivered'].includes(item.status)) events.push({ id: `${id}-3`, event_type: 'pickup_confirmed', actor_type: 'carrier', actor_name: 'Carrier', description: 'Vehicle picked up.', created_at: ago(20) });
  if (item?.status === 'delivered') events.push({ id: `${id}-4`, event_type: 'delivery_confirmed', actor_type: 'carrier', actor_name: 'Carrier', description: 'Vehicle delivered.', created_at: ago(6) });
  return events.reverse();
}
/** The sample invoice of an order, with Ontario HST, or null when it has none. */
export function demoOrderInvoice(orderId: string): LinkedInvoice | null {
  const found = demoInvoices.find(item => item.order_id === orderId);
  if (!found) return null;
  const hst = Math.round(found.amount * 0.13 * 100) / 100;
  return { ...found, total_due: found.amount + hst, hst_amount: hst, hst_rate: 13 };
}
