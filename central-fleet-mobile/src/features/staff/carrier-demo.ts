// Synthetic carrier profile for the staff demo. No real carrier, person, document or number.
import type { CarrierContact, CarrierDocument, CarrierEvent, CarrierNote, CarrierProfileResponse, LateCar, RouteGrade } from '../../api/staff-carrier-profile';
import { demoStaffCarriers } from './demo';
import { localToday } from '../../lib/format';

const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return localToday(date); };
const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

export function demoCarrierProfile(id: string): CarrierProfileResponse {
  const c = demoStaffCarriers.find(item => item.id === id) ?? demoStaffCarriers[0];
  const pending = c.status === 'pending';
  return {
    ok: true,
    carrier: {
      id: c.id, company_name: c.company_name, contact_name: c.contact_name ?? null, contact_email: c.contact_email ?? null, contact_phone: c.contact_phone ?? null,
      dot_number: c.dot_number ?? null, mc_number: c.mc_number ?? null, insurance_expiry: pending ? null : day(20), insurance_status: pending ? 'missing' : 'valid',
      status: c.status as CarrierProfileResponse['carrier']['status'], portal_access: !pending, preferred: c.id === 'DEMO-C1', flag: null, flag_reason: null,
      star_rating: pending ? null : 4.3, graded_cars: pending ? 0 : 38, business_type: 'carrier', joined_at: ago(24 * 200), last_active_at: ago(6),
    },
    summary: {
      active_loads: pending ? 0 : 3, delivered_count: pending ? 0 : 41, order_count: pending ? 0 : 44, route_count: pending ? 0 : 5, delivered_carrier_cost: pending ? 0 : 14_760,
      star_rating: pending ? null : 4.3, graded_cars: pending ? 0 : 38, unpaid_total: pending ? 0 : 1_080,
      has_insurance_document: !pending, has_carrier_agreement: !pending, agreement_awaiting_approval: pending,
    },
  };
}
export const demoCarrierContacts = (id: string): CarrierContact[] => {
  const c = demoStaffCarriers.find(item => item.id === id) ?? demoStaffCarriers[0];
  return [
    { id: 1, name: c.contact_name ?? 'Alex Demo', role: 'owner', email: c.contact_email ?? null, phone: c.contact_phone ?? null, is_primary: true },
    { id: 2, name: 'Dispatch desk · Demo', role: 'dispatcher', email: 'dispatch.demo@example.invalid', phone: '4165550199', is_primary: false },
  ];
};
export const demoCarrierDocuments = (): CarrierDocument[] => [
  { id: 1, document_type: 'insurance_cert', filename: 'insurance-sample.pdf', file_size_kb: 180, mime_type: 'application/pdf', status: 'valid', expiry_date: day(20), uploaded_at: ago(24 * 30) },
  { id: 2, document_type: 'carrier_agreement', filename: 'agreement-sample.pdf', file_size_kb: 96, mime_type: 'application/pdf', status: 'valid', expiry_date: null, uploaded_at: ago(24 * 90) },
];
export const demoCarrierGrades = (): RouteGrade[] => [
  { route_id: 'DEMO-R1', route_name: 'Toronto → Montréal (sample)', stars: 4.5, effective_stars: 4.5, graded_cars: 22, trust: 'high', penalty_until: null },
  { route_id: 'DEMO-R2', route_name: 'Toronto → Ottawa (sample)', stars: 3.8, effective_stars: 3.2, graded_cars: 9, trust: 'medium', penalty_until: day(12) },
];
export const demoCarrierLateCars = (): LateCar[] => [
  { order_id: 'DEMO-3051', route_name: 'Toronto → Ottawa (sample)', status: 'delivered', business_days_late: 2, broken_promise: true, score: 0, grade_excluded: false, grade_excluded_reason: null },
];
export const demoCarrierNotes = (): CarrierNote[] => [
  { id: 'DEMO-N1', content: 'Sample note: prefers loads leaving before noon.', author: 'Taylor Demo', pinned: false, created_at: ago(30) },
];
export const demoCarrierActivity = (): CarrierEvent[] => [
  { id: 'DEMO-A2', event_type: 'order_delivered', actor_name: 'Carrier', description: 'Delivered DEMO-3051 (sample)', created_at: ago(26) },
  { id: 'DEMO-A1', event_type: 'document_uploaded', actor_name: 'Carrier', description: 'Uploaded the insurance certificate (sample)', created_at: ago(24 * 30) },
];
