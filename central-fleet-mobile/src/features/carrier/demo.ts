// Synthetic sample data for the carrier modules. No real customer, carrier or location record.
// Coordinates are public city centres so the demo map looks right.
import type {
  CarrierDocument, CatalogPage, Coverage, CoverageCatalogue, LanePage, LiveTracking, MapLoad, Me, Payment, Profile,
  RateRequests, RateStatus, RateSummary, TagAlert, TagInventory, VinMatch,
} from '../../api/carrier';
import { localToday } from '../../lib/format';
import { demoCarrier, demoLoads } from '../loads/demo';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date); };
const cities: Record<string, [number, number]> = {
  Toronto: [43.6532, -79.3832], 'Montréal': [45.5019, -73.5674], Ottawa: [45.4215, -75.6972], 'Québec City': [46.8139, -71.208],
};

// Demo shows tracking switched on so the whole flow can be reviewed; live accounts follow the server switch.
export const demoMe: Me = { carrier: demoCarrier, features: { live_tracking: true } };

export const demoMap = (): MapLoad[] => demoLoads.filter(load => load.status !== 'delivered').map(load => ({
  id: load.id, status: load.status, year: load.year, make: load.make, model: load.model,
  pickup_city: load.pickup_city, pickup_province: load.pickup_province, delivery_city: load.delivery_city, delivery_province: load.delivery_province,
  pickup_lat: cities[load.pickup_city]?.[0] ?? null, pickup_lng: cities[load.pickup_city]?.[1] ?? null,
  delivery_lat: cities[load.delivery_city]?.[0] ?? null, delivery_lng: cities[load.delivery_city]?.[1] ?? null,
  estimated_pickup_date: load.estimated_pickup_date, estimated_delivery_date: load.estimated_delivery_date,
  live_tracking_enabled: load.id === 'DEMO-1042',
}));

// Toronto → Montréal along the 401, last seen near Kingston.
const trail = [[43.6532, -79.3832, 300], [43.8971, -78.8658, 240], [44.1628, -77.3832, 120], [44.2312, -76.486, 6]] as const;
export function demoLiveTracking(id: string): LiveTracking {
  const load = demoLoads.find(item => item.id === id);
  if (!load) throw new Error('Sample load not found.');
  const tracked = id === 'DEMO-1042';
  const points = trail.map(([lat, lon, minutes]) => ({ lat, lon, loc_time_iso: ago(minutes), electricity: null, battery_percent: 82 }));
  return {
    ok: true, live_tracking_enabled: tracked, active: tracked, configured: true, error: null,
    order: { id, status: load.status, pickup_city: load.pickup_city, delivery_city: load.delivery_city,
      pickup_lat: cities[load.pickup_city]?.[0] ?? null, pickup_lng: cities[load.pickup_city]?.[1] ?? null,
      delivery_lat: cities[load.delivery_city]?.[0] ?? null, delivery_lng: cities[load.delivery_city]?.[1] ?? null },
    tag: tracked ? { id: 'TAG-7', code: 'CF-TAG-0007', status: 'on_order', label: 'Sample tag', attached_at: ago(300) } : null,
    device: tracked ? points[points.length - 1] : null, trail: tracked ? points : [],
  };
}

export const demoTags = (): TagInventory => ({
  ok: true, counts: { available: 2, on_order: 1, all: 3 }, standards: { min_battery_percent: 30, max_ping_age_minutes: 120 },
  tags: [
    { id: 'TAG-7', code: 'CF-TAG-0007', label: 'Sample tag', tag_type: 'gps', condition: 'good', status: 'on_order',
      order: { id: 'DEMO-1042', status: 'in_transit', pickup_city: 'Toronto', delivery_city: 'Montréal', vin: null }, last_battery_percent: 82, last_loc_time: ago(6), attached_at: ago(300) },
    { id: 'TAG-12', code: 'CF-TAG-0012', label: null, tag_type: 'gps', condition: 'new', status: 'with_carrier', order: null, last_battery_percent: 95, last_loc_time: ago(40), attached_at: null },
    { id: 'TAG-19', code: 'CF-TAG-0019', label: null, tag_type: 'gps', condition: 'good', status: 'with_carrier', order: null, last_battery_percent: 22, last_loc_time: ago(600), attached_at: null },
  ],
});
export const demoAlerts = (): TagAlert[] => [
  { id: 1, alert_type: 'low_battery', status: 'open', battery_percent: 22, message: 'Battery is low (22%). Charge before the next load.', tag_code: 'CF-TAG-0019', order: null, created_at: ago(90) },
];

export const demoRateRequests = (): RateRequests => ({
  ok: true,
  batches: [{
    id: 'DEMO-BATCH-1', route_id: 'R-1', route_name: 'Toronto, ON → Halifax, NS', origin_city: 'Toronto', origin_province: 'ON',
    destination_city: 'Halifax', destination_province: 'NS', carrier_pay_target: 1450, status: 'offered', offered_at: ago(180),
    awarded_rate: null, awarded_at: null, notes: 'Three sedans, flexible pickup this week (sample).', created_at: ago(200), order_ids: ['DEMO-2001', 'DEMO-2002', 'DEMO-2003'],
  }],
  route_requests: [
    { id: 'DEMO-RSR-1', route_id: 'R-2', status: 'sent', notes: 'Regular weekly volume expected (sample).', decline_reason: null,
      requested_rates: { sedan: null, suv: null, pickup: null }, viewed_at: null, replied_at: null, created_at: ago(240),
      route_name: 'Montréal, QC → Calgary, AB', origin_city: 'Montréal', origin_province: 'QC', destination_city: 'Calgary', destination_province: 'AB',
      closed_outcome: null, inquiry_id: 'DEMO-INQ-1', inquiry_vehicles: [
        { id: 'DEMO-IV-1', vehicle_type: 'suv', year: '2024', make: 'Toyota', model: 'RAV4', vin: null, condition: 'running', transport_type: 'open', notes: null },
        { id: 'DEMO-IV-2', vehicle_type: 'suv', year: '2023', make: 'Honda', model: 'CR-V', vin: null, condition: 'running', transport_type: 'open', notes: null },
      ], inquiry_preferred_date: day(7), inquiry_location: null,
      reply_rates: null, reply_notes: null, reply_transit: null, contract_end_date: null },
    { id: 'DEMO-RSR-2', route_id: 'R-3', status: 'replied', notes: null, decline_reason: null, requested_rates: { sedan: null, suv: null },
      viewed_at: ago(3000), replied_at: ago(2900), created_at: ago(3100), route_name: 'Ottawa, ON → Toronto, ON', origin_city: 'Ottawa', origin_province: 'ON',
      destination_city: 'Toronto', destination_province: 'ON', closed_outcome: null, inquiry_id: null, inquiry_vehicles: null, inquiry_preferred_date: null,
      inquiry_location: null, reply_rates: { sedan: { carrier_rate: 420 }, suv: { carrier_rate: 470 } }, reply_notes: 'Two trucks on this lane weekly.',
      reply_transit: 2, contract_end_date: day(120) },
    { id: 'DEMO-RSR-3', route_id: 'R-4', status: 'replied', notes: null, decline_reason: null, requested_rates: { sedan: null },
      viewed_at: ago(9000), replied_at: ago(8800), created_at: ago(9100), route_name: 'Toronto, ON → Québec City, QC', origin_city: 'Toronto', origin_province: 'ON',
      destination_city: 'Québec City', destination_province: 'QC', closed_outcome: 'booked', inquiry_id: null, inquiry_vehicles: null, inquiry_preferred_date: null,
      inquiry_location: null, reply_rates: { sedan: { carrier_rate: 690 } }, reply_notes: null, reply_transit: 3, contract_end_date: day(60) },
  ],
});

const payment = (id: number, status: Payment['status'], subtotal: number, extra: Partial<Payment>): Payment => ({
  id, po_number: `PO-DEMO-${id}`, order_id: 'DEMO-1039', amount: subtotal, subtotal_before_tax: subtotal, tax_amount: Math.round(subtotal * 0.13 * 100) / 100,
  total: Math.round(subtotal * 1.13 * 100) / 100, gst_amount: null, pst_amount: null, qst_amount: null, hst_amount: Math.round(subtotal * 0.13 * 100) / 100,
  status, amount_paid: null, balance_due: null, due_date: null, paid_date: null, payment_method: null, payment_reference: null, notes: null,
  created_at: ago(60 * 24 * 5), invoice_uploaded: false,
  order: { id: 'DEMO-1039', year: '2022', make: 'Mazda', model: 'CX-5', actual_delivery_date: ago(60 * 24 * 5) }, ...extra,
});
export const demoPayments = (): Payment[] => [
  payment(3, 'pending', 640, { due_date: day(25), balance_due: 723.2 }),
  payment(2, 'paid', 580, { paid_date: day(-12), amount_paid: 655.4, balance_due: 0, payment_method: 'eft', payment_reference: 'SAMPLE-EFT', invoice_uploaded: true,
    order: { id: 'DEMO-0988', year: '2021', make: 'Kia', model: 'Sorento', actual_delivery_date: ago(60 * 24 * 40) }, order_id: 'DEMO-0988' }),
];

export const demoDocuments = (): CarrierDocument[] => [
  { id: 901, document_type: 'cargo_insurance', filename: 'cargo-insurance-sample.pdf', file_url: '', file_size_kb: 240, mime_type: 'application/pdf', status: 'expiring_soon', expiry_date: day(20), uploaded_at: ago(60 * 24 * 340) },
  { id: 902, document_type: 'insurance_cert', filename: 'insurance-certificate-sample.pdf', file_url: '', file_size_kb: 180, mime_type: 'application/pdf', status: 'valid', expiry_date: day(200), uploaded_at: ago(60 * 24 * 160) },
  { id: 903, document_type: 'carrier_agreement', filename: 'carrier-agreement-sample.pdf', file_url: '', file_size_kb: 310, mime_type: 'application/pdf', status: 'valid', expiry_date: null, uploaded_at: ago(60 * 24 * 400) },
];

export const demoProfile = (): Profile => ({
  ok: true, carrier: { ...demoCarrier, contact_phone: null, dot_number: null, mc_number: null, status: 'active' },
  primary_contact: { id: 'demo', name: 'Alex Demo', email: 'alex@example.com', phone: null },
  notification_prefs: { rate_requests: true, load_updates: true, payment_notifications: true },
  fleet_profile: { equipment: ['Open'], vehicle_types: ['Sedan', 'SUV'], services: [], preferred_routes: 'Ontario ↔ Québec', blackout_notes: '' },
});

export const demoCatalogue: CoverageCatalogue = { regions: {
  CA: [
    { code: 'QC', name: 'Quebec', zones: [
      { id: 'Z-MTL', name: 'Montréal area', province: 'QC', hub_city: 'Montréal', cities: [
        { key: 'montreal|QC', city: 'Montréal', province: 'QC' }, { key: 'laval|QC', city: 'Laval', province: 'QC' }, { key: 'longueuil|QC', city: 'Longueuil', province: 'QC' }] },
      { id: 'Z-QC', name: 'Québec City area', province: 'QC', hub_city: 'Québec City', cities: [
        { key: 'quebec|QC', city: 'Québec City', province: 'QC' }, { key: 'levis|QC', city: 'Lévis', province: 'QC' }] }] },
    { code: 'ON', name: 'Ontario', zones: [
      { id: 'Z-GTA', name: 'GTA', province: 'ON', hub_city: 'Toronto', cities: [
        { key: 'toronto|ON', city: 'Toronto', province: 'ON' }, { key: 'mississauga|ON', city: 'Mississauga', province: 'ON' }, { key: 'brampton|ON', city: 'Brampton', province: 'ON' }] },
      { id: 'Z-OTT', name: 'Ottawa area', province: 'ON', hub_city: 'Ottawa', cities: [
        { key: 'ottawa|ON', city: 'Ottawa', province: 'ON' }, { key: 'kanata|ON', city: 'Kanata', province: 'ON' }] }] },
    { code: 'AB', name: 'Alberta', zones: [] }, { code: 'BC', name: 'British Columbia', zones: [] }, { code: 'NS', name: 'Nova Scotia', zones: [] },
  ],
  US: [{ code: 'NY', name: 'New York' }, { code: 'VT', name: 'Vermont' }],
} };
export const demoCoverage = (): Coverage => ({
  areas: [
    { zone_id: 'Z-GTA', country: 'CA', province: 'ON', excluded_city_keys: [] },
    { zone_id: 'Z-MTL', country: 'CA', province: 'QC', excluded_city_keys: ['longueuil|QC'] },
    { zone_id: null, country: 'CA', province: 'AB', excluded_city_keys: [] },
  ],
  load_size: 'both', trailer_capacity: 8, truck_count: 3, transport_preference: 'open_only',
});

export const demoRateSummary = (): RateSummary => ({ ok: true, counts: { current: 2, due_soon: 1, expired: 1, declined: 0, all: 4 }, provinces: [{ code: 'ON', count: 3 }, { code: 'QC', count: 1 }] });
const lanes: Record<RateStatus, LanePage['lanes']> = {
  current: [
    { id: 'L-1', request_id: null, route_id: 'R-3', origin_city: 'Ottawa', origin_province: 'ON', destination_city: 'Toronto', destination_province: 'ON', total_orders: 48, contract_end_date: day(120), updated_at: ago(2900), notes: null, rates: { sedan: 420, suv: 470 } },
    { id: 'L-2', request_id: null, route_id: 'R-5', origin_city: 'Toronto', origin_province: 'ON', destination_city: 'Montréal', destination_province: 'QC', total_orders: 112, contract_end_date: day(200), updated_at: ago(9000), notes: null, rates: { sedan: 560, suv: 610, pickup: 640 } },
  ],
  due_soon: [{ id: 'L-3', request_id: null, route_id: 'R-6', origin_city: 'Montréal', origin_province: 'QC', destination_city: 'Ottawa', destination_province: 'ON', total_orders: 31, contract_end_date: day(12), updated_at: ago(40000), notes: null, rates: { sedan: 380 } }],
  expired: [{ id: 'L-4', request_id: null, route_id: 'R-7', origin_city: 'Toronto', origin_province: 'ON', destination_city: 'London', destination_province: 'ON', total_orders: 9, contract_end_date: day(-20), updated_at: ago(90000), notes: null, rates: { sedan: 300 } }],
  declined: [],
};
export const demoLanes = (status: RateStatus, q: string): LanePage => {
  const words = q.trim().toLowerCase();
  const list = lanes[status].filter(lane => !words || `${lane.origin_city} ${lane.destination_city}`.toLowerCase().includes(words));
  return { ok: true, status, page: 1, total: list.length, totalPages: 1, lanes: list };
};
export const demoCatalog = (q: string): CatalogPage => {
  const routes = [
    { route_id: 'R-10', origin_city: 'Toronto', origin_province: 'ON', destination_city: 'Halifax', destination_province: 'NS', total_orders: 64 },
    { route_id: 'R-11', origin_city: 'Montréal', origin_province: 'QC', destination_city: 'Québec City', destination_province: 'QC', total_orders: 57 },
    { route_id: 'R-12', origin_city: 'Ottawa', origin_province: 'ON', destination_city: 'Kingston', destination_province: 'ON', total_orders: 12 },
  ].filter(route => !q.trim() || `${route.origin_city} ${route.destination_city}`.toLowerCase().includes(q.trim().toLowerCase()));
  return { ok: true, page: 1, total: routes.length, totalPages: 1, routes };
};

export const demoVin = (vin: string): VinMatch[] => {
  const clean = vin.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return demoLoads.filter(load => (load.vin ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').endsWith(clean.slice(-8))).map(load => ({
    id: load.id, vin: load.vin, status: load.status, vehicle: [load.year, load.make, load.model].filter(Boolean).join(' '),
    pickup: `${load.pickup_city}, ${load.pickup_province}`, delivery: `${load.delivery_city}, ${load.delivery_province}`,
    estimated_pickup_date: load.estimated_pickup_date, pickup_ready: load.status === 'dispatched',
  }));
};
