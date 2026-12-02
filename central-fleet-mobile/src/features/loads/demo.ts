import type { Carrier, Load, LoadDetail } from '../../api/contracts';
export const demoCarrier: Carrier = { id: 'demo', company_name: 'Maple Transport · Demo', contact_name: 'Alex', contact_email: null };
const base = {
  pickup_city: 'Toronto', pickup_province: 'ON', pickup_address: '100 Example Avenue',
  pickup_contact_name: 'Demo pickup contact', pickup_contact_phone: null,
  pickup_instructions: 'Sample load. Check in at the reception before entering the lot.',
  delivery_city: 'Montréal', delivery_province: 'QC', delivery_address: '200 Example Boulevard',
  delivery_contact_name: 'Demo delivery contact', delivery_contact_phone: null,
  delivery_instructions: 'Sample load. Delivery by appointment.',
  estimated_pickup_date: '2026-12-02T14:00:00Z', estimated_delivery_date: '2026-12-03T18:00:00Z',
  updated_at: '2026-12-01T10:00:00.000Z',
};
export const demoLoads: Load[] = [
  { ...base, id: 'DEMO-1042', year: '2024', make: 'Toyota', model: 'RAV4', vin: 'DEMO ···· 1042', status: 'in_transit' },
  { ...base, id: 'DEMO-1043', year: '2023', make: 'Honda', model: 'Civic', vin: 'DEMO ···· 1043', status: 'dispatched', pickup_city: 'Ottawa' },
  { ...base, id: 'DEMO-1044', year: '2025', make: 'Ford', model: 'F-150', vin: 'DEMO ···· 1044', status: 'carrier_pending_acceptance', delivery_city: 'Québec City' },
];
export function demoDetail(id: string): LoadDetail {
  const order = demoLoads.find(item => item.id === id);
  if (!order) throw new Error('Sample load not found.');
  return { ok: true, order, activity: [], documents: [] };
}
