// Order screen extras that the web portal's order page has: pricing with the linked invoice, the
// documents tab (upload a release form or another document) and the activity history. Pure rules
// here (tested in tests/order-extras.test.ts); the screen parts are in order-extras-section.tsx.
import type { Invoice } from '../../api/customer';
import { language, t } from '../../i18n';

/** An event of /api/portal/orders/:id/activity or /api/portal/quotes/:id/activity (customer wording from the server). */
export type ActivityEvent = { id: string; event_type: string; actor_type: string; actor_name: string | null; description: string; created_at: string };
/** Who did it, as the web says: the customer ("You") or Central Fleet. Carrier names are never sent to customers. */
export const activityActor = (actorType: string) => actorType === 'customer' || actorType === 'customer_portal' ? t('You') : t('Central Fleet');

/** The invoice fields the pricing block reads (the list answer of /api/portal/invoices carries the taxes too). */
export type LinkedInvoice = Pick<Invoice, 'id' | 'status' | 'total_due' | 'amount'> & {
  gst_amount?: number | null; pst_amount?: number | null; qst_amount?: number | null; hst_amount?: number | null;
  gst_rate?: number | null; pst_rate?: number | null; qst_rate?: number | null; hst_rate?: number | null;
};

const pct = (rate: number) => {
  const value = Math.round((rate > 0 && rate <= 1 ? rate * 100 : rate) * 1000) / 1000;
  return language() === 'fr' ? String(value).replace('.', ',') : String(value);
};
/**
 * The tax line of the web's pricing block: the sum of the taxes on the invoice, labelled with the
 * components that apply ("HST 13%", or "GST 5% + QST 9.975%"). No invoice yet: "Taxes" and no amount.
 */
export function orderTaxLine(invoice: LinkedInvoice | null): { label: string; amount: number | null } {
  if (!invoice) return { label: t('Taxes'), amount: null };
  const amount = [invoice.gst_amount, invoice.pst_amount, invoice.qst_amount, invoice.hst_amount]
    .filter((n): n is number => n != null && n > 0).reduce((sum, n) => sum + n, 0);
  // Rates are stored as 0 (not null) when a tax does not apply.
  const part = (rate: number | null | undefined, value: number | null | undefined, withPct: string, plain: string) =>
    rate != null && rate > 0 ? t(withPct, [pct(rate)]) : value != null && value > 0 ? t(plain) : null;
  const hst = part(invoice.hst_rate, invoice.hst_amount, 'HST {0}%', 'HST');
  if (hst) return { label: hst, amount: amount || null };
  const parts = [part(invoice.gst_rate, invoice.gst_amount, 'GST {0}%', 'GST'), part(invoice.qst_rate, invoice.qst_amount, 'QST {0}%', 'QST'),
    part(invoice.pst_rate, invoice.pst_amount, 'PST {0}%', 'PST')].filter((p): p is string => p !== null);
  return { label: parts.length ? parts.join(' + ') : t('Taxes'), amount: amount || null };
}

/** The web's "Invoice status" words: not yet issued (none or draft), payment due, paid, overdue. */
export function orderInvoiceStatus(invoice: LinkedInvoice | null) {
  if (!invoice || invoice.status === 'draft') return t('Not yet issued');
  return ({ sent: t('Payment due'), paid: t('Paid'), overdue: t('Overdue'), void: t('Void'), cancelled: t('Cancelled') } as Record<string, string>)[invoice.status]
    ?? invoice.status.replace(/_/g, ' ');
}

/**
 * The pricing block, with the web's arithmetic: total = transport + taxes (or the invoice total when
 * the taxes are unknown); a credit shows when the invoice total is lower than that; the balance due
 * shows while an invoice exists and is not paid.
 */
export function orderPricing(price: number | null, invoice: LinkedInvoice | null) {
  const transport = price ?? 0;
  const tax = orderTaxLine(invoice);
  const total = tax.amount != null ? transport + tax.amount : invoice?.total_due ?? price;
  const stored = invoice?.total_due ?? null;
  const credit = stored != null && total != null && stored < total - 0.009 ? total - stored : 0;
  const balanceDue = invoice && invoice.status !== 'paid' ? stored ?? total : null;
  return { transport: price, tax, total, credit: credit > 0.009 ? credit : 0, balanceDue, status: orderInvoiceStatus(invoice), invoiceId: invoice?.id ?? null };
}

/** Document types a customer can add to an order (the web's "Type of the next upload"). A BOL they add is kept as their own file. */
export const ORDER_UPLOAD_TYPES = [
  { value: 'other', label: 'Document' }, { value: 'vehicle_release', label: 'Release form' },
  { value: 'bol', label: 'Bill of lading' }, { value: 'inspection_report', label: 'Inspection report' },
] as const;
export type OrderUploadType = (typeof ORDER_UPLOAD_TYPES)[number]['value'];
/** The release form is asked for until the car is picked up (web: releaseNeeded). */
export const orderReleaseNeeded = (status: string) => !['picked_up', 'in_transit', 'delivered', 'cancelled'].includes(status);
/** PDF, JPG or PNG up to 10 MB, as the server accepts. */
export const ORDER_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
export const ORDER_FILE_MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = /\.(pdf|jpe?g|png)$/i;
/** The same checks the server makes, before anything is sent. Null when the file is fine. */
export function orderFileProblem(file: { name: string; mimeType: string; size: number | null }) {
  if (file.size != null && file.size > ORDER_FILE_MAX_BYTES) return t('The file must be 10 MB or smaller.');
  if (!ORDER_FILE_TYPES.includes(file.mimeType.toLowerCase()) && !ALLOWED_EXTENSIONS.test(file.name)) return t('Upload a PDF, JPG or PNG.');
  return null;
}

/** The web's reasons for declining a quote (the value is what the server stores); none chosen sends no reason. */
export const QUOTE_DECLINE_REASONS = [
  { value: 'price_too_high', label: 'Price too high' }, { value: 'timing_doesnt_work', label: 'Timing does not work' },
  { value: 'going_with_another_provider', label: 'Going with another provider' }, { value: 'requirements_changed', label: 'Requirements changed' },
  { value: 'other', label: 'Other' },
] as const;
export type QuoteDeclineReason = (typeof QUOTE_DECLINE_REASONS)[number]['value'];
