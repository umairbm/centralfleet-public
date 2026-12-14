// Staff customers (admin portal plan, phase 3 part 2): the web's /admin/customers list, profile and the
// /admin/customers/new form, through the same API (api/admin/customers/*). Pure rules and shapes only, so they are unit tested.
import type { Tone } from '../design/theme';
import { t } from '../i18n';

export const CUSTOMERS_VIEW = 'customers.view';
export const CUSTOMERS_MANAGE = 'customers.manage';
const enc = encodeURIComponent;

export type CustomerType = 'dealership' | 'individual' | 'fleet' | 'other';
export type CreditStatus = 'good' | 'on_hold';
export type PaymentTerms = 'upon_delivery' | 'net_15' | 'net_30' | 'net_30_15' | 'net_45';

export type StaffCustomerRow = {
  id: string; company_name: string; customer_type: CustomerType; status: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null;
  credit_status: CreditStatus; payment_terms: string | null;
  primary_address: { city: string; province_state: string } | null;
  stats: { orders_count: number; quotes_count: number; total_spend: number; last_order_at: string | null };
};
export type CustomerListPage = { ok: true; customers: StaffCustomerRow[]; page: number; limit: number; total: number };

export type CustomerContact = { id: number; name: string | null; role: string | null; email: string | null; phone: string | null; portal_access: boolean; is_primary: boolean; language: 'en' | 'fr' };
export type CustomerLocationRow = { id: string; name: string; address: string; city: string; province: string; postal_code: string; contact_name: string | null; contact_phone: string | null; is_default: boolean };
export type CustomerOrderRow = { id: string; vin: string | null; year: string | null; make: string | null; model: string | null; status: string; pickup_city: string | null; delivery_city: string | null; created_at: string; customer_price: number };
export type CustomerInvoiceRow = { id: string; amount: number; total_due: number; status: string; due_date: string | null; created_at: string };
export type CustomerNote = { id: string; content: string; author: string; created_at: string; pinned: boolean };
export type CustomerDetail = {
  id: string; company_name: string; customer_type: CustomerType; status: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null;
  billing_email: string | null; portal_access: boolean; payment_terms: string | null; credit_status: CreditStatus; notes_text: string | null; created_at: string | null;
  billing_cycle?: string | null;
  contacts: CustomerContact[]; locations: CustomerLocationRow[]; orders: CustomerOrderRow[]; invoices: CustomerInvoiceRow[]; notes: CustomerNote[]; quotes_count: number;
  order_stats: { orders_count: number; active_orders_count: number; avg_order_value: number };
};
export type CustomerAccountSummary = {
  totalOrders: number; activeOrders: number; revenue: number; avgOrder: number | null; openInquiries: number; totalInquiries: number;
  outstanding: number; outstandingCount: number; pastDueAmount: number; pastDueCount: number; lastOrderAt: string | null; lastPaymentAt: string | null;
};
export type CustomerProfileResponse = { ok: true; customer: CustomerDetail; account_summary: CustomerAccountSummary | null };
export type CustomerEvent = { id: string; actor_name: string | null; description: string; created_at: string };

// ---------------------------------------------------------------------------------------------
// Paths

export const CUSTOMER_PAGE = 25;
export const customerListPath = (page: number, q: string, type: CustomerType | 'all') => `/api/admin/customers?${new URLSearchParams({
  page: String(page), limit: String(CUSTOMER_PAGE), ...(q.trim() ? { q: q.trim().slice(0, 100) } : {}), ...(type !== 'all' ? { type } : {}),
})}`;
export const customerPath = (id: string) => `/api/admin/customers/${enc(id)}`;
export const customerActivityPath = (id: string) => `/api/admin/customers/${enc(id)}/activity?limit=10`;
export const customersCreatePath = '/api/admin/customers';
const contactId = (value: number) => { if (!Number.isInteger(value) || value <= 0) throw new Error(t('This contact cannot be used here.')); return value; };
export const customerInvitePath = (id: string, contact: number) => `/api/admin/customers/${enc(id)}/contacts/${contactId(contact)}/send-portal-access`;
export const customerResetPath = (id: string, contact: number) => `/api/admin/customers/${enc(id)}/contacts/${contactId(contact)}/reset-password`;
/** Statement of account PDF (web "Statement" button): the server's default period, in English or French. */
export const customerStatementPath = (id: string, lang: 'en' | 'fr') => `/api/admin/customers/${enc(id)}/statement?lang=${lang}`;
export const invoicePdfPath = (invoiceId: string) => `/api/admin/invoices/${enc(invoiceId)}/pdf`;

// ---------------------------------------------------------------------------------------------
// Labels

const TYPE_LABEL: Record<CustomerType, string> = { dealership: 'Dealership', individual: 'Individual', fleet: 'Fleet', other: 'Other' };
export const CUSTOMER_TYPES: CustomerType[] = ['dealership', 'individual', 'fleet', 'other'];
export const customerTypeLabel = (type: string) => t(TYPE_LABEL[type as CustomerType] ?? type);
export const creditLabel = (status: string) => status === 'on_hold' ? t('On hold') : t('Good standing');
export const creditTone = (status: string): Tone => status === 'on_hold' ? 'danger' : 'success';
const TERMS_LABEL: Record<PaymentTerms, string> = {
  upon_delivery: 'Upon delivery', net_15: 'Net 15', net_30: 'Net 30', net_30_15: 'Net 30 · paid on the 15th', net_45: 'Net 45',
};
export const PAYMENT_TERMS: PaymentTerms[] = ['upon_delivery', 'net_15', 'net_30', 'net_30_15', 'net_45'];
/** The web shows Net 30 with a 15th billing cycle as its own choice. */
export const termsLabel = (terms: string | null, cycle?: string | null) =>
  !terms ? '—' : t(TERMS_LABEL[(terms === 'net_30' && cycle === '15th' ? 'net_30_15' : terms) as PaymentTerms] ?? terms);

const INVOICE_TONE: Record<string, Tone> = { paid: 'success', overdue: 'danger', sent: 'info', draft: 'neutral', void: 'neutral', cancelled: 'neutral' };
const INVOICE_LABEL: Record<string, string> = { paid: 'Paid', overdue: 'Overdue', sent: 'Sent', draft: 'Draft', void: 'Void', cancelled: 'Cancelled' };
export const invoiceStatusLabel = (status: string) => t(INVOICE_LABEL[status] ?? status);
export const invoiceStatusTone = (status: string): Tone => INVOICE_TONE[status] ?? 'neutral';
/** An open invoice whose due date (YYYY-MM-DD…) is before today. */
export const isPastDue = (invoice: Pick<CustomerInvoiceRow, 'status' | 'due_date'>, today: string) =>
  !['paid', 'void', 'cancelled', 'draft'].includes(invoice.status) && Boolean(invoice.due_date) && invoice.due_date!.slice(0, 10) < today;

export const hasEmail = (contact: { email: string | null }) => EMAIL_RE.test(contact.email?.trim() ?? '');
export const sortedCustomerContacts = (contacts: CustomerContact[]) =>
  [...contacts].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.name ?? '').localeCompare(b.name ?? ''));
/** Default address first. */
export const sortedLocations = (locations: CustomerLocationRow[]) => [...locations].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name));
export const creditBody = (next: CreditStatus) => ({ credit_status: next });

// ---------------------------------------------------------------------------------------------
// New customer (web /admin/customers/new; more contacts are added from the profile afterwards)

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_MIN_DIGITS = 10;
export const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];
export type NewCustomerForm = {
  company: string; type: CustomerType; name: string; email: string; phone: string;
  address: string; city: string; province: string; postal: string; terms: PaymentTerms; invite: boolean; notes: string;
  /** Invoices go to a different person (web "Billing contact"). */
  billing: boolean; billName: string; billEmail: string; billPhone: string; credit: CreditStatus; night: 'yes' | 'no' | 'unknown';
};
export const blankCustomer = (): NewCustomerForm => ({
  company: '', type: 'dealership', name: '', email: '', phone: '', address: '', city: '', province: '', postal: '', terms: 'net_30', invite: true, notes: '',
  billing: false, billName: '', billEmail: '', billPhone: '', credit: 'good', night: 'unknown',
});
const digits = (value: string) => value.replace(/\D/g, '');
const POSTAL = /^[A-Za-z]\d[A-Za-z][ -]?\d[A-Za-z]\d$/;

/** Field problems, keyed by field (the web form's messages). The address is optional, but all of it or none. */
export function newCustomerProblems(form: NewCustomerForm): Partial<Record<keyof NewCustomerForm, string>> {
  const out: Partial<Record<keyof NewCustomerForm, string>> = {};
  if (!form.company.trim()) out.company = t('Enter the business name.');
  else if (form.company.trim().length > 200) out.company = t('Keep the business name under 200 characters.');
  if (!form.name.trim()) out.name = t('Enter who we deal with.');
  if (!EMAIL_RE.test(form.email.trim())) out.email = t('Enter a valid email.');
  if (digits(form.phone).length < PHONE_MIN_DIGITS) out.phone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  const anyAddress = [form.address, form.city, form.province, form.postal].some(v => v.trim());
  if (anyAddress) {
    if (!form.address.trim()) out.address = t('Enter the street address, or clear the address.');
    if (!form.city.trim()) out.city = t('Enter the city.');
    if (!PROVINCES.includes(form.province.trim().toUpperCase())) out.province = t('Pick the province.');
    if (!POSTAL.test(form.postal.trim())) out.postal = t('Enter a postal code like A1A 1A1.');
  }
  if (form.billing) {
    if (!form.billName.trim()) out.billName = t('Enter the billing contact, or remove it.');
    if (!EMAIL_RE.test(form.billEmail.trim())) out.billEmail = t('Invoices go to this email.');
    if (form.billPhone.trim() && digits(form.billPhone).length < PHONE_MIN_DIGITS) out.billPhone = t('Enter a phone number (at least {0} digits).', [PHONE_MIN_DIGITS]);
  }
  if (form.notes.length > 2000) out.notes = t('Keep it under 2000 characters.');
  return out;
}

/** POST /api/admin/customers body, as the web form sends it. */
export function newCustomerBody(form: NewCustomerForm) {
  const contact = { name: form.name.trim(), role: 'gm', phone: form.phone.trim(), email: form.email.trim().toLowerCase() };
  const postal = form.postal.trim().toUpperCase().replace(/^([A-Z]\d[A-Z])[ -]?(\d[A-Z]\d)$/, '$1 $2');
  return {
    company_name: form.company.trim(), customer_type: form.type,
    primary_address: form.address.trim(), primary_city: form.city.trim(), primary_province: form.province.trim().toUpperCase(), primary_postal_code: form.address.trim() ? postal : '',
    notes: form.notes.trim(), primary_contact: contact,
    billing_contact_different: form.billing,
    billing_contact: form.billing ? { name: form.billName.trim(), role: 'billing', phone: form.billPhone.trim(), email: form.billEmail.trim().toLowerCase() } : { name: '', role: 'billing', phone: '', email: '' },
    additional_contacts: [],
    payment_terms: form.terms, credit_status: form.credit, night_dropoff: form.night === 'unknown' ? null : form.night,
    send_portal_access: form.invite, portal_email: contact.email, welcome_message: '', sendInvite: form.invite,
  };
}
