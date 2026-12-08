import { t } from '../../i18n';
// Card payment of open invoices (the web portal's "Pay balance", /api/portal/card-payments). The server
// prices the payment again and Stripe's page shows the exact amount; this only previews it.

/** One invoice the customer can pay by card (card-payments.ts describeInvoice). */
export type PayableInvoice = { id: string; orderId: string | null; status: string; dueDate: string | null; issuedAt: string | null; total: number; vehicle: string; vin: string | null; route: string };
export type PayableGroup = { customerId: string; company: string; invoices: PayableInvoice[] };
export type CardBalance = { ok: true; ready: boolean; feePercent: number; groups: PayableGroup[] };
export type CheckoutStart = { ok: true; url: string; token: string };

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Subtotal, card fee and total for the chosen invoices (the server's feeFor). */
export function cardTotals(invoices: Pick<PayableInvoice, 'id' | 'total'>[], chosen: ReadonlySet<string>, feePercent: number) {
  const subtotal = round2(invoices.filter(invoice => chosen.has(invoice.id)).reduce((sum, invoice) => sum + invoice.total, 0));
  const fee = round2((subtotal * feePercent) / 100);
  return { subtotal, fee, total: round2(subtotal + fee) };
}
/** The server refuses a card payment under $1 or over $100,000 (createPayRequest). */
export function cardAmountProblem(subtotal: number): string | null {
  if (subtotal <= 0) return t('Choose at least one invoice.');
  if (subtotal < 1) return t('The amount is too small to pay by card.');
  if (subtotal > 100000) return t('That amount is too large for one card payment. Pay it in parts or by bank transfer.');
  return null;
}
/** Only Stripe's checkout page or the server's own /pay page may be opened from the app. */
export function safeCheckoutUrl(url: string, apiHost: string | null): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && (parsed.hostname === 'checkout.stripe.com' || parsed.hostname.endsWith('.stripe.com'))) return true;
    return Boolean(apiHost) && /^https?:$/.test(parsed.protocol) && parsed.host === apiHost && parsed.pathname.startsWith('/pay/');
  } catch { return false; }
}
