// Creating and editing carriers and customers from the phone (admin portal plan, phase 5): the web's new-carrier form,
// customer edits, contacts, addresses and carrier documents, through the same API. Pure rules and shapes only, so they are tested.
import { t } from '../i18n';
import { EMAIL_RE, PHONE_MIN_DIGITS, PROVINCES, type CustomerDetail, type CustomerLocationRow, type CustomerType, type PaymentTerms } from './staff-customers';

const enc = encodeURIComponent;
const digits = (value: string) => value.replace(/\D/g, '');
const POSTAL_CA = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/;
const ZIP_US = /^\d{5}(-\d{4})?$/;
export const US_STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE',
  'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC'];
export const formatPostal = (value: string) => value.trim().toUpperCase().replace(/^([A-Z]\d[A-Z])[ -]?(\d[A-Z]\d)$/, '$1 $2');
const phoneOk = (value: string, required: boolean) => required ? digits(value).length >= PHONE_MIN_DIGITS : !value.trim() || digits(value).length >= PHONE_MIN_DIGITS;
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'));
type Problems<F> = Partial<Record<keyof F, string>>;

// ---------------------------------------------------------------------------------------------
// New carrier (web /admin/carriers/new: company, main contact, optional head office, insurance expiry, status, note)

export const carriersCreatePath = '/api/admin/carriers';
export type NewCarrierForm = {
  company: string; name: string; phone: string; email: string; address: string; city: string; province: string; postal: string;
  insuranceExpiry: string; status: 'active' | 'inactive'; notes: string; dot: string; mc: string;
};
export const blankCarrier = (): NewCarrierForm => ({ company: '', name: '', phone: '', email: '', address: '', city: '', province: '', postal: '', insuranceExpiry: '', status: 'active', notes: '', dot: '', mc: '' });
/** Canadian province or US state; the web saves the head office in CA or US from it. */
export const countryFor = (province: string) => PROVINCES.includes(province.trim().toUpperCase()) || !province.trim() ? 'CA' : 'US';
export function newCarrierProblems(form: NewCarrierForm): Problems<NewCarrierForm> {
  const out: Problems<NewCarrierForm> = {};
  if (!form.company.trim()) out.company = t('Enter the company name.');
  if (!form.name.trim()) out.name = t('Enter who we talk to.');
  if (!phoneOk(form.phone, true)) out.phone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  if (!EMAIL_RE.test(form.email.trim())) out.email = t('Enter a valid email.');
  if ([form.address, form.city, form.province, form.postal].some(v => v.trim())) {
    if (!form.address.trim()) out.address = t('Enter the street address, or clear the address.');
    if (!form.city.trim()) out.city = t('Enter the city.');
    const region = form.province.trim().toUpperCase();
    if (![...PROVINCES, ...US_STATES].includes(region)) out.province = t('Two letters, e.g. QC.');
    else if (!(countryFor(region) === 'CA' ? POSTAL_CA : ZIP_US).test(form.postal.trim())) out.postal = t('Enter the postal or ZIP code.');
  }
  if (form.dot.trim() && !/^\d{1,10}$/.test(form.dot.trim())) out.dot = t('Numbers only.');
  if (form.mc.trim() && !/^(MC-?)?\d{1,10}$/i.test(form.mc.trim())) out.mc = t('Numbers only.');
  if (form.insuranceExpiry.trim() && !isDay(form.insuranceExpiry.trim())) out.insuranceExpiry = t('Use the format YYYY-MM-DD.');
  if (form.notes.length > 2000) out.notes = t('Keep it under 2000 characters.');
  return out;
}
/** POST /api/admin/carriers body, as the web form sends it plus DOT / MC (the server checks them for duplicates); no coverage areas; portal access off. */
export function newCarrierBody(form: NewCarrierForm) {
  const province = form.province.trim().toUpperCase(); const hasAddress = Boolean(form.address.trim());
  return {
    company_name: form.company.trim(), contact_name: form.name.trim(), contact_email: form.email.trim().toLowerCase(), contact_phone: form.phone.trim(),
    address: form.address.trim(), city: hasAddress ? form.city.trim() : '', province: hasAddress ? province : '', postal_code: hasAddress ? formatPostal(form.postal) : '',
    dot_number: form.dot.trim(), mc_number: form.mc.trim().toUpperCase().replace(/^MC-?/, ''),
    country: countryFor(province), insurance_expiry: form.insuranceExpiry.trim() || null, status: form.status, notes: form.notes.trim(), portal_access: false, preferred: false,
  };
}

// ---------------------------------------------------------------------------------------------
// Customer details (PUT /api/admin/customers/:id with only the changed fields)

export type NightDropoff = 'yes' | 'no' | 'unknown';
export type CustomerEditForm = {
  company: string; type: CustomerType; name: string; email: string; phone: string; billingEmail: string; notes: string; terms: PaymentTerms; night: NightDropoff;
};
export function customerEditForm(c: CustomerDetail & { night_dropoff?: string | null }): CustomerEditForm {
  const terms = (c.payment_terms === 'net_30' && c.billing_cycle === '15th' ? 'net_30_15' : c.payment_terms ?? 'net_30') as PaymentTerms;
  return {
    company: c.company_name, type: c.customer_type, name: c.contact_name ?? '', email: c.contact_email ?? '', phone: c.contact_phone ?? '', billingEmail: c.billing_email ?? '',
    notes: c.notes_text ?? '', terms, night: c.night_dropoff === 'yes' ? 'yes' : c.night_dropoff === 'no' ? 'no' : 'unknown',
  };
}
export function customerEditProblems(form: CustomerEditForm): Problems<CustomerEditForm> {
  const out: Problems<CustomerEditForm> = {};
  if (!form.company.trim()) out.company = t('Enter the business name.');
  else if (form.company.trim().length > 200) out.company = t('Keep the business name under 200 characters.');
  if (!form.name.trim()) out.name = t('Enter who we deal with.');
  if (!EMAIL_RE.test(form.email.trim())) out.email = t('Enter a valid email.');
  if (!phoneOk(form.phone, false)) out.phone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  if (form.billingEmail.trim() && !EMAIL_RE.test(form.billingEmail.trim())) out.billingEmail = t('Enter a valid email.');
  if (form.notes.length > 2000) out.notes = t('Keep it under 2000 characters.');
  return out;
}
/** Only what changed, so a field someone else edited meanwhile is not overwritten. Null when nothing changed. */
export function customerEditBody(before: CustomerEditForm, after: CustomerEditForm) {
  const body: Record<string, string | null> = {};
  if (after.company.trim() !== before.company.trim()) body.company_name = after.company.trim();
  if (after.type !== before.type) body.customer_type = after.type;
  if (after.name.trim() !== before.name.trim()) body.contact_name = after.name.trim();
  if (after.email.trim().toLowerCase() !== before.email.trim().toLowerCase()) body.contact_email = after.email.trim().toLowerCase();
  if (after.phone.trim() !== before.phone.trim()) body.contact_phone = after.phone.trim();
  if (after.billingEmail.trim() !== before.billingEmail.trim()) body.billing_email = after.billingEmail.trim().toLowerCase() || null;
  if (after.notes.trim() !== before.notes.trim()) body.notes = after.notes.trim() || null;
  if (after.terms !== before.terms) body.payment_terms = after.terms;
  if (after.night !== before.night) body.night_dropoff = after.night === 'unknown' ? null : after.night;
  return Object.keys(body).length ? body : null;
}

// ---------------------------------------------------------------------------------------------
// Contacts (carrier and customer)

export const CUSTOMER_CONTACT_ROLES = ['primary', 'billing', 'operations', 'notifications', 'other'] as const;
export const CARRIER_CONTACT_ROLES = ['dispatch', 'billing', 'manager', 'owner', 'operations', 'accounting', 'other'] as const;
export type ContactForm = { name: string; email: string; phone: string; role: string; primary: boolean; language: 'en' | 'fr' };
export const blankContact = (role: string): ContactForm => ({ name: '', email: '', phone: '', role, primary: false, language: 'en' });
export function contactProblems(form: ContactForm): Problems<ContactForm> {
  const out: Problems<ContactForm> = {};
  if (!form.name.trim()) out.name = t('Enter a name.');
  if (!EMAIL_RE.test(form.email.trim())) out.email = t('Enter a valid email.');
  if (!phoneOk(form.phone, false)) out.phone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  return out;
}
export const contactCreateBody = (form: ContactForm) => ({
  name: form.name.trim(), email: form.email.trim().toLowerCase(), phone: form.phone.trim(), role: form.role, is_primary: form.primary,
});
/** PUT body: only the changed fields; making a contact primary cannot be undone from here (pick another one instead). */
export function contactEditBody(before: ContactForm, after: ContactForm, customer: boolean) {
  const body: Record<string, string | boolean> = {};
  if (after.name.trim() !== before.name.trim()) body.name = after.name.trim();
  if (after.email.trim().toLowerCase() !== before.email.trim().toLowerCase()) body.email = after.email.trim().toLowerCase();
  if (after.phone.trim() !== before.phone.trim()) body.phone = after.phone.trim();
  if (after.role !== before.role) body.role = after.role;
  if (after.primary && !before.primary) body.is_primary = true;
  if (customer && after.language !== before.language) body.language = after.language;
  return Object.keys(body).length ? body : null;
}
const contactNumber = (value: number) => { if (!Number.isInteger(value) || value <= 0) throw new Error(t('This contact cannot be used here.')); return value; };
export const customerContactAddPath = (id: string) => `/api/admin/customers/${enc(id)}/contacts`;
export const customerContactPath = (id: string, contact: number) => `/api/admin/customers/${enc(id)}/contacts/${contactNumber(contact)}`;
export const carrierContactAddPath = (id: string) => `/api/admin/carriers/${enc(id)}/contacts`;
export const carrierContactPath = (id: string, contact: number) => `/api/admin/carriers/${enc(id)}/contacts/${contactNumber(contact)}`;

// ---------------------------------------------------------------------------------------------
// Customer addresses

export type AddressForm = { name: string; address: string; city: string; province: string; postal: string; contactName: string; contactPhone: string; isDefault: boolean };
export const blankAddress = (): AddressForm => ({ name: '', address: '', city: '', province: '', postal: '', contactName: '', contactPhone: '', isDefault: false });
export const addressForm = (loc: CustomerLocationRow): AddressForm => ({
  name: loc.name, address: loc.address, city: loc.city, province: loc.province, postal: loc.postal_code, contactName: loc.contact_name ?? '', contactPhone: loc.contact_phone ?? '', isDefault: loc.is_default,
});
export function addressProblems(form: AddressForm): Problems<AddressForm> {
  const out: Problems<AddressForm> = {};
  if (!form.name.trim()) out.name = t('Name this address, e.g. Main lot.');
  if (!form.address.trim()) out.address = t('Enter the street address.');
  if (!form.city.trim()) out.city = t('Enter the city.');
  if (!PROVINCES.includes(form.province.trim().toUpperCase())) out.province = t('Pick the province.');
  if (!POSTAL_CA.test(form.postal.trim())) out.postal = t('Enter a postal code like A1A 1A1.');
  if (!phoneOk(form.contactPhone, false)) out.contactPhone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  return out;
}
export const addressBody = (form: AddressForm) => ({
  name: form.name.trim(), address: form.address.trim(), city: form.city.trim(), province: form.province.trim().toUpperCase(), postal_code: formatPostal(form.postal),
  contact_name: form.contactName.trim() || null, contact_phone: form.contactPhone.trim(), is_default: form.isDefault,
});
const locationId = (value: string) => { if (!/^[A-Za-z0-9_-]{1,40}$/.test(value)) throw new Error(t('This address cannot be used here.')); return value; };
export const customerLocationAddPath = (id: string) => `/api/admin/customers/${enc(id)}/locations`;
export const customerLocationPath = (id: string, loc: string) => `/api/admin/customers/${enc(id)}/locations/${locationId(loc)}`;

// ---------------------------------------------------------------------------------------------
// Carrier documents (upload; the carrier agreement is signed through onboarding, not uploaded)

export const UPLOAD_DOCUMENT_TYPES = ['insurance_cert', 'cargo_insurance', 'other'] as const;
export type UploadDocumentType = (typeof UPLOAD_DOCUMENT_TYPES)[number];
export const documentNeedsExpiry = (type: UploadDocumentType) => type === 'insurance_cert' || type === 'cargo_insurance';
export const DOCUMENT_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
export function documentProblem(type: UploadDocumentType, expiry: string, hasFile: boolean): string | null {
  if (!hasFile) return t('Choose a file or take a photo first.');
  if (documentNeedsExpiry(type) && !isDay(expiry.trim())) return t('Enter the date the insurance expires (YYYY-MM-DD).');
  if (!documentNeedsExpiry(type) && expiry.trim() && !isDay(expiry.trim())) return t('Use the format YYYY-MM-DD.');
  return null;
}
export const carrierDocumentsUploadPath = (id: string) => `/api/admin/carriers/${enc(id)}/documents`;
export const PROVINCE_OPTIONS = PROVINCES.map(value => ({ value, label: value }));
