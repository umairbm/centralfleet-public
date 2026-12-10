// Customer (dealership) API shapes from /api/portal/* and the wording of the web customer portal
// (portal-i18n.ts), so the app and the website say the same thing.

import type { Tone } from '../design/theme';

import { labels, locale, t } from '../i18n';
export type CustomerOrder = {
  id: string; customer_id: string; vehicle_type: string; vin: string | null; year: string | null; make: string | null; model: string | null;
  condition: string | null; transport_type: string | null;
  pickup_address: string | null; pickup_city: string | null; pickup_province: string | null; pickup_contact_name: string | null; pickup_contact_phone: string | null;
  delivery_address: string | null; delivery_city: string | null; delivery_province: string | null; delivery_contact_name: string | null; delivery_contact_phone: string | null;
  customer_price: number | null; status: string;
  estimated_pickup_date: string | null; estimated_delivery_date: string | null; actual_pickup_date: string | null; actual_delivery_date: string | null;
  created_at: string; updated_at: string;
  /** Central Fleet switched live tracking on for this order (the web's order tracking section). */
  live_tracking_enabled?: boolean;
};
export type OrderPage = { ok: true; orders: CustomerOrder[]; page: number; limit: number; total: number };
export type OrderDocument = { id: number; document_type: string; filename: string; file_url: string; uploaded_at: string; vehicle_vin?: string | null };
export type OrderDetail = { ok: true; order: CustomerOrder; documents: OrderDocument[] };
export type OrderCounts = { needs_carrier: number; in_transit: number; late: number; completed: number };

export type QuoteVehicle = { id: number; vin: string | null; year: string | null; make: string | null; model: string | null; trim: string | null;
  vehicle_type: string | null; condition: string | null; transport_type: string | null; customer_price: string | null };
export type CustomerQuote = {
  id: string; customer_id: string; status: string;
  pickup_address: string | null; pickup_date_requested: string | null; delivery_address: string | null; delivery_date_requested: string | null;
  customer_price_per_unit: string | null; customer_price_total: string | null; valid_until: string | null; transit_days_estimate: number | null;
  special_instructions: string | null; created_at: string; updated_at: string; vehicles: QuoteVehicle[];
};
export type Invoice = {
  id: string; order_id: string | null; customer_id: string; amount: number; total_due: number | null; status: string;
  amount_paid: number | null; balance_due: number | null; issued_at: string | null; due_date: string | null; paid_at: string | null;
  vehicle_label: string | null; order_vin: string | null; order_pickup_city: string | null; order_delivery_city: string | null;
};
export type Organization = { id: string; company_name: string; is_primary?: boolean; role_label?: string };
export type CustomerMe = {
  ok: true;
  contact: { id: number; name: string; email: string; phone: string | null; role: string | null };
  customer: { id: string; company_name: string; contact_email: string | null; contact_phone: string | null; payment_terms: string | null };
  accessible_organizations: Organization[]; active_organization_id: string;
};

/** Orders: the portal's status words (orderStatusCopyKey). */
export function orderStatusLabel(status: string) {
  if (['needs_carrier', 'pending_customer', 'carrier_pending_acceptance'].includes(status)) return t('Pending');
  return ({ confirmed: t('Confirmed'), dispatched: t('Confirmed'), in_transit: t('In transit'), delivered: t('Delivered'), cancelled: t('Cancelled'), on_hold: t('On hold') } as Record<string, string>)[status] ?? t('Pending');
}
export function orderStatusTone(status: string): Tone {
  return ({ in_transit: 'success', delivered: 'neutral', cancelled: 'danger', on_hold: 'warning', confirmed: 'info', dispatched: 'info' } as Record<string, Tone>)[status] ?? 'warning';
}
export const orderSteps = ['Order placed', 'Pickup scheduled', 'In transit', 'Delivered'] as const;
/** Index of the current step; null when the order is off the normal path (on hold, cancelled). */
export function orderStep(status: string): number | null {
  if (['needs_carrier', 'pending_customer', 'carrier_pending_acceptance'].includes(status)) return 0;
  return ({ confirmed: 1, dispatched: 1, in_transit: 2, delivered: 3 } as Record<string, number>)[status] ?? null;
}
/** The banner at the top of an order (portal "detail.banner*" copy). */
export function orderBanner(order: Pick<CustomerOrder, 'status' | 'estimated_pickup_date' | 'estimated_delivery_date' | 'actual_delivery_date'>, day: (iso: string) => string | null): { title: string; message: string; tone: Tone } {
  switch (order.status) {
    case 'needs_carrier': case 'pending_customer': case 'carrier_pending_acceptance':
      return { title: t('Your order is pending'), message: t('We are arranging transport with a carrier. We will notify you once a driver is confirmed.'), tone: 'info' };
    case 'confirmed':
      return { title: t('Your transport is confirmed'), message: order.estimated_pickup_date ? t('Pickup is scheduled for {0}.', [day(order.estimated_pickup_date)]) : t('Pickup details will be shared shortly.'), tone: 'info' };
    case 'dispatched':
      return { title: t('Driver dispatched'), message: t('A driver is on their way to pick up your vehicle.'), tone: 'info' };
    case 'in_transit':
      return { title: t('Your vehicle is on its way'), message: order.estimated_delivery_date ? t('Estimated delivery {0}.', [day(order.estimated_delivery_date)]) : t('Your vehicle is on its way.'), tone: 'success' };
    case 'delivered':
      return { title: t('Delivered'), message: order.actual_delivery_date ? t('Delivered on {0}.', [day(order.actual_delivery_date)]) : t('Your vehicle has been delivered.'), tone: 'success' };
    case 'on_hold':
      return { title: t('Your order is on hold'), message: t('There is an issue with your transport. Our team will contact you shortly.'), tone: 'danger' };
    case 'cancelled':
      return { title: t('This order was cancelled'), message: t('This transport order is no longer active.'), tone: 'neutral' };
    default:
      return { title: t('Order update'), message: t('Our team is working on your transport.'), tone: 'info' };
  }
}

/** Order list filters. "Active" and "Delivered" are the portal's own filters; all is unfiltered. */
export type OrderFilter = 'active' | 'delivered' | 'cancelled' | 'all';
/** Narrowing of the orders list, like the web's filter bar: words (order number, VIN, vehicle or city) and one dealership. */
export type OrderSearch = { q?: string; organizationId?: string | null };
export function orderQuery(filter: OrderFilter, page: number, search: OrderSearch = {}) {
  // Always one bounded page and no per-order map lookups (map_coords=0): fast on any account size.
  const params = new URLSearchParams({ page: String(page), limit: '25', map_coords: '0' });
  if (filter === 'cancelled') params.set('statuses', 'cancelled');
  else if (filter !== 'all') params.set('status', filter);
  const q = search.q?.trim().replace(/\s+/g, ' ').slice(0, 100);
  if (q && q.length >= 2) params.set('q', q);
  if (search.organizationId) params.set('orgs', search.organizationId);
  return '/api/portal/orders?' + params.toString();
}

/** Quotes: the portal's words (quoteStatusCopyKey) and the three lists the app shows. */
export function quoteStatusLabel(status: string) {
  if (['new_request', 'sourcing_rates', 'ready_for_review'].includes(status)) return t('Preparing your price');
  return ({ sent_to_customer: t('Ready to accept'), accepted: t('Accepted'), declined: t('Declined'), expired: t('Expired'), cancelled: t('Cancelled') } as Record<string, string>)[status] ?? t('Closed');
}
export function quoteStatusTone(status: string): Tone {
  return ({ sent_to_customer: 'warning', accepted: 'success', declined: 'neutral', expired: 'neutral', cancelled: 'neutral' } as Record<string, Tone>)[status] ?? 'info';
}
export type QuoteFilter = 'pending_response' | 'active' | 'completed';
export const quoteFilterLabel: Record<QuoteFilter, string> = labels({ pending_response: 'Waiting for you', active: 'Being priced', completed: 'Past' });
export function quoteBanner(quote: Pick<CustomerQuote, 'status' | 'valid_until'>, day: (iso: string) => string | null): { message: string; tone: Tone } {
  switch (quote.status) {
    case 'sent_to_customer': return { message: quote.valid_until ? t('Valid until {0}. Accept to lock in this price.', [day(quote.valid_until)]) : t('Accept to lock in this price.'), tone: 'warning' };
    case 'accepted': return { message: t('Quote accepted. We will confirm next steps shortly.'), tone: 'success' };
    case 'declined': return { message: t('This quote was declined.'), tone: 'neutral' };
    case 'expired': return { message: quote.valid_until ? t('This quote expired on {0}.', [day(quote.valid_until)]) : t('This quote has expired.'), tone: 'neutral' };
    case 'cancelled': return { message: t('This quote was cancelled.'), tone: 'neutral' };
    case 'new_request': case 'sourcing_rates': case 'ready_for_review': return { message: t('We are preparing your price. We will notify you when it is ready.'), tone: 'info' };
    default: return { message: t('Our team is working on this quote.'), tone: 'info' };
  }
}
/** The total the customer would pay: the stored total, else per-unit × vehicles. */
export function quoteTotal(quote: Pick<CustomerQuote, 'customer_price_total' | 'customer_price_per_unit' | 'vehicles'>): number | null {
  const total = Number(quote.customer_price_total);
  if (quote.customer_price_total != null && Number.isFinite(total)) return total;
  const unit = Number(quote.customer_price_per_unit);
  return quote.customer_price_per_unit != null && Number.isFinite(unit) ? Math.round(unit * Math.max(1, quote.vehicles.length) * 100) / 100 : null;
}

/** Invoices: the portal's lanes (invoiceLaneCopyKey). */
export function invoiceStatusLabel(status: string) {
  return ({ overdue: t('Overdue'), paid: t('Paid'), sent: t('Payment due'), void: t('Void'), cancelled: t('Cancelled') } as Record<string, string>)[status] ?? t('Payment due');
}
export function invoiceStatusTone(status: string): Tone {
  return ({ overdue: 'danger', paid: 'success', void: 'neutral', cancelled: 'neutral' } as Record<string, Tone>)[status] ?? 'warning';
}

/**
 * Order documents are stored under /uploads/… and served (per customer, checked by the server)
 * at /api/uploads/…. Only that exact shape is followed; anything else opens on the web instead.
 */
export function customerDocumentPath(fileUrl: string) {
  const match = /^\/uploads\/([A-Za-z0-9._~%-]+(?:\/[A-Za-z0-9._~%-]+)*)$/.exec(fileUrl);
  if (!match || match[1].split('/').some(part => part === '.' || part === '..' || /%2e|%2f|%5c/i.test(part))) {
    throw new Error(t('This document link is not supported in the app. Use the web portal.'));
  }
  return '/api' + fileUrl;
}

export const documentTypeLabel = (type: string) =>
  ({ bol: t('Bill of lading'), vehicle_release: t('Vehicle release'), inspection_report: t('Inspection report') } as Record<string, string>)[type] ?? t('Document');

export const moneyCad = (value: number | string | null | undefined) => {
  const amount = typeof value === 'string' ? Number(value) : value;
  return amount == null || !Number.isFinite(amount) ? '—' : new Intl.NumberFormat(locale(), { style: 'currency', currency: 'CAD' }).format(amount);
};

/** Short lane text from a quote's free-text addresses ("…, Toronto, ON" → last two parts). */
export function addressShort(address: string | null) {
  if (!address) return t('Address pending');
  const parts = address.split(',').map(part => part.trim()).filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join(', ').replace(/\s+[A-Z]\d[A-Z]\s?\d[A-Z]\d$/i, '') : address;
}

/** GET /api/mobile/v1/customer/home: the whole "Today" screen in one request. */
export type CustomerHomeSummary = {
  ok: true; contact_name: string | null; organizations: Organization[]; active_organization_id: string;
  counts: OrderCounts; quotes_waiting: number; latest_orders: CustomerOrder[]; active_total: number;
  /** Unpaid invoices (sent or overdue) and what is owed on them; missing from older servers. */
  invoices_open?: number; invoices_overdue?: number; balance_owing?: number; overdue_owing?: number;
};

/** Order conversation with Central Fleet (/api/portal/orders/:id/messages). */
export type OrderMessage = { id: string; order_id: string; author_type: string; author_name: string; content: string; is_update_request: boolean; created_at: string };
/** A customer's change or cancellation request on an order (/api/portal/orders/:id/exceptions). */
export type CustomerRequestType = 'customer_modification_request' | 'customer_cancel_request';
export type CustomerRequest = { id: string; order_id: string; type: CustomerRequestType; description: string; status: string; created_at: string; resolved_at: string | null; resolution_note: string | null };
export const customerRequestLabel = (type: string) => type === 'customer_cancel_request' ? t('Cancellation request') : t('Change request');
/** The web refuses new requests once an order is delivered or cancelled. */
export const canRequestChange = (status: string) => !['delivered', 'cancelled'].includes(status);

export type InvoiceDetail = {
  ok: true;
  invoice: Invoice & { gst_amount: number | null; pst_amount: number | null; qst_amount: number | null; hst_amount: number | null; gst_rate: number | null; pst_rate: number | null; qst_rate: number | null; hst_rate: number | null };
  order: CustomerOrder | null;
  customer: { company_name: string; billing_email: string | null; billing_address: string | null; billing_city: string | null; billing_province: string | null; billing_postal_code: string | null } | null;
};

/** Tax lines that apply to an invoice, labelled like a Canadian invoice ("HST 13%"). */
export function invoiceTaxLines(invoice: InvoiceDetail['invoice']) {
  return (['gst', 'pst', 'qst', 'hst'] as const).flatMap(tax => {
    const amount = invoice[`${tax}_amount`]; const rate = invoice[`${tax}_rate`];
    if (amount == null || !(amount > 0)) return [];
    const percent = rate == null ? '' : ` ${rate <= 1 ? Math.round(rate * 10000) / 100 : rate}%`;
    return [{ label: tax.toUpperCase() + percent, amount }];
  });
}
