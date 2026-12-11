// Staff files and PDFs on the web admin API. These routes accept the phone's staff sign-in (bearer)
// and check the route's permission on the server. Open them with openFile() from
// features/loads/documents (downloads with the bearer token, then previews or shares).
// Only these fixed shapes are followed: a URL from a server response must pass staffFilePath().

import { t } from '../../i18n';
const enc = encodeURIComponent;
const positiveInt = (value: number | string) => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null; };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function required<T>(value: T | null): T {
  if (value === null) throw new Error(t('This document link is not supported in the app. Use the web portal.'));
  return value;
}

/** A document on an order (photos, BOL, release form…). Permission: orders.view. */
export const orderDocumentPath = (orderId: string, docId: number | string) =>
  `/api/admin/orders/${enc(orderId)}/documents/${required(positiveInt(docId))}/file`;

/** A carrier document (insurance, agreement…). Permission: carriers.view. */
export const carrierDocumentPath = (carrierId: string, docId: number | string) =>
  `/api/admin/carriers/${enc(carrierId)}/documents/${required(positiveInt(docId))}/file`;

/** A customer invoice PDF. Permission: finance.view. */
export const invoicePdfPath = (invoiceId: string) => `/api/admin/invoices/${enc(required(invoiceId.trim() || null))}/pdf`;

/** A carrier purchase order (PO) PDF. Permission: finance.view. */
export const carrierPaymentPdfPath = (paymentId: number | string) => `/api/admin/carrier-payments/${required(positiveInt(paymentId))}/pdf`;

/** A customer's statement of account package (from Zoho Books). Permission: customers.view. Dates YYYY-MM-DD. */
export function customerStatementPath(customerId: string, period: { from?: string; to?: string } = {}) {
  const query = new URLSearchParams();
  for (const key of ['from', 'to'] as const) {
    const value = period[key];
    if (value !== undefined) query.set(key, required(DAY.test(value) ? value : null));
  }
  const search = query.toString();
  return `/api/admin/customers/${enc(required(customerId.trim() || null))}/statement${search ? '?' + search : ''}`;
}

const SHAPES = [
  /^\/api\/admin\/orders\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\/documents\/\d+\/file$/,
  /^\/api\/admin\/carriers\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\/documents\/\d+\/file$/,
  /^\/api\/admin\/invoices\/[A-Za-z0-9_-][A-Za-z0-9_.-]*\/pdf$/,
  /^\/api\/admin\/carrier-payments\/\d+\/pdf$/,
];

/** A server-provided staff file link, only when it is one of the shapes above (same API, no host). */
export function staffFilePath(url: string) {
  if (!SHAPES.some(shape => shape.test(url)) || url.includes('..')) throw new Error(t('This document link is not supported in the app. Use the web portal.'));
  return url;
}
