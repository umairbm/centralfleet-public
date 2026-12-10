import type { Carrier, Load, LoadDetail } from '../../api/contracts';
import { localToday } from '../../lib/format';
// Synthetic sample data only. Dates are relative to today so the demo always looks current.
export const demoCarrier: Carrier = { id: 'demo', company_name: 'Maple Transport · Demo', contact_name: 'Alex Demo', contact_email: null };
// Local calendar day (not UTC) so 'Today' is right in every timezone.
const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date) + 'T14:00:00Z'; };
const base = {
  pickup_city: 'Toronto', pickup_province: 'ON', pickup_address: '100 Example Avenue',
  pickup_contact_name: 'Demo pickup contact', pickup_contact_phone: null,
  pickup_instructions: 'Sample load. Check in at the reception before entering the lot.',
  delivery_city: 'Montréal', delivery_province: 'QC', delivery_address: '200 Example Boulevard',
  delivery_contact_name: 'Demo delivery contact', delivery_contact_phone: null,
  delivery_instructions: 'Sample load. Delivery by appointment.',
  estimated_pickup_date: day(0), estimated_delivery_date: day(1),
  updated_at: '2026-12-01T10:00:00.000Z', odometer_unit: 'km' as const, carrier_cost: 650,
};
export const demoLoads: Load[] = [
  { ...base, id: 'DEMO-1042', year: '2024', make: 'Toyota', model: 'RAV4', vin: 'DEMO ···· 1042', status: 'in_transit', estimated_pickup_date: day(-1), pickup_odometer: 48250 },
  { ...base, id: 'DEMO-1043', year: '2023', make: 'Honda', model: 'Civic', vin: 'DEMO ···· 1043', status: 'dispatched', pickup_city: 'Ottawa' },
  { ...base, id: 'DEMO-1044', year: '2025', make: 'Ford', model: 'F-150', vin: 'DEMO ···· 1044', status: 'carrier_pending_acceptance', delivery_city: 'Québec City', estimated_pickup_date: day(2), estimated_delivery_date: day(4) },
  { ...base, id: 'DEMO-1039', year: '2022', make: 'Mazda', model: 'CX-5', vin: 'DEMO ···· 1039', status: 'delivered', estimated_pickup_date: day(-6), estimated_delivery_date: day(-5) },
];
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
export function demoDetail(id: string): LoadDetail {
  const order = demoLoads.find(item => item.id === id);
  if (!order) throw new Error('Sample load not found.');
  const activity = [
    ...(order.status === 'delivered' ? [{ id: id + '-d', description: 'Delivered and signed for (sample)', created_at: ago(120) }] : []),
    ...(['in_transit', 'delivered'].includes(order.status) ? [{ id: id + '-p', description: 'Picked up · dashboard photo and odometer recorded (sample)', created_at: ago(order.status === 'delivered' ? 140 : 20) }] : []),
    ...(order.status !== 'carrier_pending_acceptance' ? [{ id: id + '-a', description: 'Load accepted by carrier (sample)', created_at: ago(order.status === 'delivered' ? 170 : 30) }] : []),
    { id: id + '-o', description: 'Load offered to Maple Transport (sample)', created_at: ago(order.status === 'delivered' ? 180 : 32) },
  ];
  if (order.status !== 'delivered') return { ok: true, order, activity, documents: [], invoices: [], payment: null, delivery_signed: null };
  // The delivered sample: signed on the phone, invoice uploaded, PO made and not yet paid.
  return { ok: true, order, activity, documents: [], delivery_signed: { by: 'Demo receiver', at: ago(120) },
    invoices: [{ id: 1, filename: 'maple-invoice-1039.pdf', mime_type: 'application/pdf', uploaded_at: ago(100) }],
    payment: { id: 3, po_number: 'PO-DEMO-3', status: 'pending', amount: 640, total: 723.2, amount_paid: null, balance_due: 723.2, paid_date: null } };
}
