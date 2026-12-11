// Synthetic sample quotes for the staff demo. No real customer, carrier, person, address or VIN.
import type { CustomerLocation, QuoteAttachment, QuoteCounts, QuoteDetail, QuoteDetailResponse, QuoteNote, QuotePage, QuoteStage, QuoteStatus, StaffCustomerPick } from '../../api/staff-quotes';
import { localToday } from '../../lib/format';

const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

function quote(id: string, status: QuoteStatus, vehicles: [string, string, string, string, number | null][], extra: Partial<QuoteDetail> = {}): QuoteDetail {
  const priced = vehicles.every(v => v[4] != null);
  const total = priced ? vehicles.reduce((sum, v) => sum + (v[4] ?? 0), 0) : null;
  return {
    id, customer_id: 'DEMO-DEALER', customer: { id: 'DEMO-DEALER', company_name: 'Maple Auto Group · Demo', contact_name: 'Jordan Demo', contact_email: 'jordan.demo@example.invalid', contact_phone: '4165550100' },
    pickup_address: '100 Example Avenue', pickup_city: 'Toronto', pickup_province: 'ON', delivery_address: '200 Example Boulevard', delivery_city: 'Montréal', delivery_province: 'QC',
    route_id: status === 'new' ? null : 'DEMO-ROUTE', route: status === 'new' ? null : { id: 'DEMO-ROUTE', name: 'Toronto → Montréal (sample)', status: 'active' },
    preferred_date: day(3), status, admin_notes: null, total_quoted_price: total, total_carrier_cost: priced ? Math.round((total ?? 0) * 0.78) : null,
    excluded_carrier_ids: [], exception: null,
    vehicles: vehicles.map(([type, year, make, model, price], index) => ({ id: `${id}-V${index + 1}`, vehicle_type: type, year, make, model, vin: null, condition: 'running', transport_type: 'open',
      quoted_price: price, quoted_carrier_cost: price != null ? Math.round(price * 0.78) : null, converted_order_id: status === 'converted' ? `DEMO-31${index}0` : null })),
    rate_quotes: status === 'new' ? [] : [
      { id: `${id}-R1`, carrier_id: 'DEMO-C1', carrier_name: 'Maple Transport · Demo', selected: status !== 'shopping', received_via: 'manual', notes: 'Sample rate by phone', logged_at: ago(20),
        transit_estimate: '2 days', valid_until: day(10), fuel_included: true, carrier_rate_sedan: 340, carrier_rate_suv: 370, carrier_rate_pickup: 420 },
      { id: `${id}-R2`, carrier_id: 'DEMO-C2', carrier_name: 'Northern Haul · Demo', selected: false, received_via: 'email', notes: null, logged_at: ago(30),
        transit_estimate: '3 days', valid_until: null, fuel_included: true, carrier_rate_sedan: 360, carrier_rate_suv: 395, carrier_rate_pickup: null },
    ],
    converted_order_ids: status === 'converted' ? vehicles.map((_, index) => `DEMO-31${index}0`) : [],
    customer_quote_id: status === 'quoted' ? 'DEMO-Q1' : null, customer_quote_status: status === 'quoted' ? 'sent_to_customer' : null,
    created_at: ago(48), ...extra,
  };
}
export const demoQuotes: QuoteDetail[] = [
  quote('DEMO-Q2001', 'new', [['suv', '2024', 'Toyota', 'RAV4', null]]),
  quote('DEMO-Q2002', 'shopping', [['sedan', '2023', 'Honda', 'Civic', null], ['suv', '2024', 'Mazda', 'CX-5', null]], { delivery_city: 'Ottawa', delivery_province: 'ON' }),
  quote('DEMO-Q2003', 'quoted', [['pickup', '2025', 'Ford', 'F-150', 540]]),
  quote('DEMO-Q2004', 'accepted', [['suv', '2024', 'Hyundai', 'Tucson', 480]], { pickup_city: 'Hamilton' }),
  quote('DEMO-Q2005', 'shopping', [['sedan', '2022', 'Kia', 'Forte', null]], { exception: { reason: 'Sample: customer is checking the pickup address.', reported_at: ago(5), reported_by: 'Taylor Demo' } }),
  quote('DEMO-Q1999', 'converted', [['sedan', '2023', 'Toyota', 'Corolla', 430]]),
];

const inStage = (q: QuoteDetail, stage: QuoteStage) => stage === 'all' || (stage === 'open' ? ['new', 'shopping', 'quoted', 'accepted'].includes(q.status) : q.status === stage);
function counts(list: QuoteDetail[]): QuoteCounts {
  const by = (status: QuoteStatus) => list.filter(q => q.status === status).length;
  return { all: list.length, new: by('new'), shopping: by('shopping'), quoted: by('quoted'), accepted: by('accepted'), converted: by('converted'), declined: by('declined') };
}
export function demoQuotePage(stage: QuoteStage, search = ''): QuotePage {
  const text = search.trim().toLowerCase();
  const matches = demoQuotes.filter(q => inStage(q, stage) && (!text || [q.id, q.customer.company_name, q.pickup_city, q.delivery_city, ...q.vehicles.flatMap(v => [v.make, v.model])]
    .some(value => value?.toLowerCase().includes(text))));
  return {
    ok: true, page: 1, limit: 25, total: matches.length, counts: counts(demoQuotes), global_counts: counts(demoQuotes),
    inquiries: matches.map(q => ({ id: q.id, customer_id: q.customer_id, customer_name: q.customer.company_name, customer_contact_name: q.customer.contact_name,
      pickup_city: q.pickup_city, pickup_province: q.pickup_province, delivery_city: q.delivery_city, delivery_province: q.delivery_province, preferred_date: q.preferred_date,
      status: q.status, total_quoted_price: q.total_quoted_price, total_carrier_cost: q.total_carrier_cost, vehicles: q.vehicles, created_at: q.created_at, route_id: q.route_id })),
  };
}
export function demoQuote(id: string): QuoteDetailResponse {
  const found = demoQuotes.find(q => q.id === id);
  if (!found) throw new Error('Sample quote not found.');
  return { ok: true, inquiry: found };
}

export const demoNotes = (id: string): QuoteNote[] => [
  { id: `${id}-N2`, content: 'Sample note: customer prefers a morning pickup.', author: 'Sam Demo', pinned: false, created_at: ago(5) },
  { id: `${id}-N1`, content: 'Sample note: ask about the second car next week.', author: 'Customer · Demo', pinned: true, created_at: ago(40) },
];
export const demoAttachments = (id: string): QuoteAttachment[] => [
  { id: 'document:1', file_name: 'release-sample.pdf', mime_type: 'application/pdf', size: 120_000, created_at: ago(30), source: 'document', document_type: 'vehicle_release', vehicle_vin: null },
  { id: `${id}-F1`, file_name: 'photo-sample.jpg', mime_type: 'image/jpeg', size: 640_000, created_at: ago(10), source: 'note', document_type: 'other' },
];
const DEMO_CUSTOMERS: StaffCustomerPick[] = [
  { id: 'DEMO-DEALER', company_name: 'Maple Auto Group · Demo', contact_name: 'Jordan Demo', contact_email: 'jordan.demo@example.invalid', status: 'active' },
  { id: 'DEMO-DEALER-2', company_name: 'Lakeshore Motors · Demo', contact_name: 'Riley Demo', contact_email: 'riley.demo@example.invalid', status: 'active' },
];
export const demoCustomerPick = (q: string) => {
  const customers = DEMO_CUSTOMERS.filter(c => c.company_name.toLowerCase().includes(q.trim().toLowerCase()));
  return { ok: true as const, customers, total: customers.length };
};
export const demoLocations = (customerId: string): CustomerLocation[] => customerId.startsWith('DEMO') ? [
  { id: 'DEMO-L1', name: 'Main lot (sample)', address: '100 Example Avenue', city: 'Toronto', province: 'ON' },
  { id: 'DEMO-L2', name: 'East store (sample)', address: '300 Sample Road', city: 'Ottawa', province: 'ON' },
] : [];
