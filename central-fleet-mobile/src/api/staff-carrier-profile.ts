// Staff carrier profile (admin portal plan, phase 3): the web's /admin/carriers/[id] page and its
// API (api/admin/carriers/[id]/*). Pure rules and shapes only, so they are unit tested.
import type { Tone } from '../design/theme';
import { t } from '../i18n';

export const CARRIERS_VIEW = 'carriers.view';
export const CARRIERS_MANAGE = 'carriers.manage';
const enc = encodeURIComponent;

export type CarrierStatus = 'active' | 'inactive' | 'pending' | 'suspended' | 'invited';
export type CarrierProfile = {
  id: string; company_name: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null;
  dot_number: string | null; mc_number: string | null; insurance_expiry: string | null; insurance_status: string | null;
  status: CarrierStatus; portal_access: boolean; preferred: boolean; flag: string | null; flag_reason: string | null;
  star_rating: number | null; graded_cars: number | null; business_type: string | null; joined_at: string | null; last_active_at: string | null;
};
export type CarrierSummary = {
  active_loads: number; delivered_count: number; order_count: number; route_count: number; delivered_carrier_cost: number;
  star_rating: number | null; graded_cars: number | null; unpaid_total: number;
  has_insurance_document: boolean; has_carrier_agreement: boolean; agreement_awaiting_approval: boolean;
};
export type CarrierProfileResponse = { ok: true; carrier: CarrierProfile; summary: CarrierSummary };
export type CarrierContact = { id: number; name: string | null; role: string | null; email: string | null; phone: string | null; is_primary: boolean };
export type CarrierDocument = {
  id: number; document_type: string; filename: string; file_size_kb: number | null; mime_type: string | null; status: string; expiry_date: string | null; uploaded_at: string;
};
export type RouteGrade = { route_id: string; route_name: string; stars: number; effective_stars: number; graded_cars: number; trust: string | null; penalty_until: string | null };
export type LateCar = {
  order_id: string; route_name: string | null; status: string; business_days_late: number | null; broken_promise: boolean; score: number | null;
  grade_excluded: boolean; grade_excluded_reason: string | null;
};
export type CarrierNote = { id: string; content: string; author: string; pinned: boolean; created_at: string };
export type CarrierEvent = { id: string; event_type: string; actor_name: string | null; description: string; created_at: string };
export type Paged<K extends string, T> = { ok: true; total: number; nextCursor: string | null } & Record<K, T[]>;

// ---------------------------------------------------------------------------------------------
// Paths (the web page's own calls)

export const carrierProfilePath = (id: string) => `/api/admin/carriers/${enc(id)}`;
export const carrierStatusPath = (id: string) => `/api/admin/carriers/${enc(id)}/status`;
export const carrierContactsPath = (id: string) => `/api/admin/carriers/${enc(id)}/contacts?limit=50`;
export const carrierDocumentsPath = (id: string) => `/api/admin/carriers/${enc(id)}/documents?limit=25`;
export const carrierNotesPath = (id: string, limit = 25) => `/api/admin/carriers/${enc(id)}/notes?limit=${limit}`;
export const carrierNotePostPath = (id: string) => `/api/admin/carriers/${enc(id)}/notes`;
export const carrierActivityPath = (id: string) => `/api/admin/carriers/${enc(id)}/activity?limit=10`;
export const carrierGradesPath = (id: string) => `/api/admin/carriers/${enc(id)}/grades`;
export const carrierLateCarsPath = (id: string) => `/api/admin/carriers/${enc(id)}/late-cars`;
export const carrierOnboardingPath = (id: string) => `/api/admin/carriers/${enc(id)}/onboarding`;
const contactId = (value: number) => { if (!Number.isInteger(value) || value <= 0) throw new Error(t('This contact cannot be used here.')); return value; };
export const contactInvitePath = (id: string, contact: number) => `/api/admin/carriers/${enc(id)}/contacts/${contactId(contact)}/send-portal-access`;
export const contactResetPath = (id: string, contact: number) => `/api/admin/carriers/${enc(id)}/contacts/${contactId(contact)}/reset-password`;

// ---------------------------------------------------------------------------------------------
// Status (web: the profile menu "Activate carrier" / "Suspend carrier" / "Reinstate carrier")

const STATUS_LABEL: Record<CarrierStatus, string> = { active: 'Active', inactive: 'Inactive', pending: 'Pending', suspended: 'Suspended', invited: 'Invited' };
const STATUS_TONE: Record<CarrierStatus, Tone> = { active: 'success', inactive: 'neutral', pending: 'warning', suspended: 'danger', invited: 'info' };
export const carrierProfileStatusLabel = (status: string) => t(STATUS_LABEL[status as CarrierStatus] ?? status);
export const carrierProfileStatusTone = (status: string): Tone => STATUS_TONE[status as CarrierStatus] ?? 'neutral';

export type CarrierStatusAction = 'activate' | 'suspend' | 'reinstate';
export const STATUS_ACTION_TARGET: Record<CarrierStatusAction, CarrierStatus> = { activate: 'active', suspend: 'suspended', reinstate: 'active' };
export const STATUS_ACTION_LABEL: Record<CarrierStatusAction, string> = { activate: 'Activate carrier', suspend: 'Suspend carrier', reinstate: 'Reinstate carrier' };
/** The web menu, same rules: Activate unless active (not when suspended: that is Reinstate); Suspend or Reinstate. */
export function carrierStatusActions(status: string, permissions: string[]): CarrierStatusAction[] {
  if (!permissions.includes(CARRIERS_MANAGE)) return [];
  if (status === 'suspended') return ['reinstate'];
  return status === 'active' ? ['suspend'] : ['activate', 'suspend'];
}
/** PATCH .../status body: the server applies it only while the carrier still has the status the screen showed. */
export const statusChangeBody = (action: CarrierStatusAction, shown: string) => ({ status: STATUS_ACTION_TARGET[action], expected_status: shown });

// ---------------------------------------------------------------------------------------------
// Contacts, documents, grades

export const hasEmail = (contact: Pick<CarrierContact, 'email'>) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email?.trim() ?? '');
/** Primary first, then by name. */
export const sortedContacts = (contacts: CarrierContact[]) =>
  [...contacts].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.name ?? '').localeCompare(b.name ?? ''));

const DOCUMENT_LABEL: Record<string, string> = {
  insurance_cert: 'Insurance certificate', cargo_insurance: 'Cargo insurance', carrier_agreement: 'Carrier agreement', w9: 'W-9', void_cheque: 'Void cheque',
  operating_authority: 'Operating authority', other: 'Other',
};
export const carrierDocumentLabel = (type: string) => t(DOCUMENT_LABEL[type] ?? type.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));
/** Live documents only (a replaced one is history), newest first. */
export const liveDocuments = (docs: CarrierDocument[]) => docs.filter(doc => doc.status !== 'replaced').sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at));
/** Days until the insurance runs out (negative = expired), from YYYY-MM-DD and today's YYYY-MM-DD. */
export function insuranceDaysLeft(expiry: string | null, today: string): number | null {
  if (!expiry || !/^\d{4}-\d{2}-\d{2}/.test(expiry)) return null;
  return Math.round((Date.parse(expiry.slice(0, 10) + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000);
}
export function insuranceNote(expiry: string | null, today: string): { text: string; tone: Tone } {
  const days = insuranceDaysLeft(expiry, today);
  if (days === null) return { text: t('No insurance expiry on file'), tone: 'warning' };
  if (days < 0) return { text: t('Insurance expired {0} days ago', [-days]), tone: 'danger' };
  if (days <= 30) return { text: t('Insurance expires in {0} days', [days]), tone: 'warning' };
  return { text: t('Insurance valid until {0}', [expiry!.slice(0, 10)]), tone: 'success' };
}
export const stars = (value: number | null) => value == null ? '—' : `${value.toFixed(1)} ★`;
export const NOTE_MAX = 2000;
