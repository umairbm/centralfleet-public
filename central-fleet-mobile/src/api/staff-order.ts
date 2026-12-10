// Order screen parity with the web admin (admin portal plan, phase 1): prices, lane addresses and VIN,
// accepting a carrier's quote on its behalf, documents, bill of lading, invoice and purchase order,
// live tracking. Pure rules only, so they are unit tested; the screens send what these build.
//
// Every edit sends `expected`: the values the person saw for the fields they change. The server
// compares them under a row lock and answers 409 ORDER_CHANGED (nothing written) when someone else
// changed the order meanwhile. The web does not send it, so its behaviour is unchanged.
import { t } from '../i18n';
import { MANAGE, words, type StaffOrder, type StaffOrderDetail } from './staff';
import { PROVINCES, sanitizeVin, vinError } from '../features/customer/booking';

export const FINANCE_VIEW = 'finance.view';
const enc = encodeURIComponent;

// ---------------------------------------------------------------------------------------------
// Prices (PATCH /api/admin/orders/:id { customer_price, carrier_cost })

export type OrderExpected = Partial<Record<'customer_price' | 'carrier_cost' | 'vin' | 'pickup_address' | 'pickup_city' | 'pickup_province'
  | 'delivery_address' | 'delivery_city' | 'delivery_province', string | number | null>>;
export type OrderPatch = {
  customer_price?: number; carrier_cost?: number | null; vin?: string;
  pickup_address?: string; pickup_city?: string; pickup_province?: string; pickup_lat?: number | null; pickup_lng?: number | null;
  delivery_address?: string; delivery_city?: string; delivery_province?: string; delivery_lat?: number | null; delivery_lng?: number | null;
  expected?: OrderExpected;
};
export type Edit = { body: OrderPatch; changed: boolean; problem: string | null };

const MONEY = /^\d{1,7}(\.\d{1,2})?$/;
/** "1,250.50" or "$465" → 1250.5 / 465; empty → null; anything else → undefined (not a price). */
export function parseMoneyText(text: string): number | null | undefined {
  const clean = text.replace(/[$,\s]/g, '');
  if (!clean) return null;
  return MONEY.test(clean) ? Number(clean) : undefined;
}
const cents = (value: number | null | undefined) => value == null ? null : Math.round(value * 100);
export const moneyText = (value: number | null | undefined) => value == null ? '' : (Math.round(value * 100) / 100).toFixed(2).replace(/\.00$/, '');

/** Only the prices that changed; customer price is required (web), an empty carrier cost clears it. */
export function priceEdit(order: Pick<StaffOrder, 'customer_price' | 'carrier_cost'>, form: { customerPrice: string; carrierCost: string }): Edit {
  const customer = parseMoneyText(form.customerPrice); const carrier = parseMoneyText(form.carrierCost);
  const body: OrderPatch = {}; const expected: OrderExpected = {};
  let problem: string | null = null;
  if (customer === undefined) problem = t('Enter the customer price as a number, for example 465 or 465.50.');
  else if (customer === null) problem = t('Enter the customer price.');
  else if (cents(customer) !== cents(order.customer_price)) { body.customer_price = customer; expected.customer_price = order.customer_price; }
  if (carrier === undefined) problem ??= t('Enter the carrier cost as a number, or leave it empty.');
  else if (cents(carrier) !== cents(order.carrier_cost)) { body.carrier_cost = carrier; expected.carrier_cost = order.carrier_cost; }
  const changed = Object.keys(body).length > 0;
  if (changed) body.expected = expected;
  return { body, changed, problem };
}
/** Margin shown while typing: the price minus the cost, and its share of the price. */
export function marginPreview(customer: number | null | undefined, carrier: number | null | undefined) {
  if (customer == null || carrier == null) return null;
  const margin = Math.round((customer - carrier) * 100) / 100;
  return { margin, percent: customer > 0 ? Math.round((margin / customer) * 1000) / 10 : null };
}

// ---------------------------------------------------------------------------------------------
// Lane addresses and VIN (PATCH /api/admin/orders/:id). As on the web (EditLaneAddressModal), a lane
// change sends both stops with their city and province; the server copies the lane onto the linked
// quote. Contacts, year/make/model are not editable on the web order page, so not here either.

export type LaneForm = { pickupAddress: string; pickupCity: string; pickupProvince: string; deliveryAddress: string; deliveryCity: string; deliveryProvince: string; vin: string };
type LaneOrder = Pick<StaffOrder, 'vin' | 'pickup_address' | 'pickup_city' | 'pickup_province' | 'delivery_address' | 'delivery_city' | 'delivery_province'
  | 'pickup_lat' | 'pickup_lng' | 'delivery_lat' | 'delivery_lng'>;
export const laneForm = (order: LaneOrder): LaneForm => ({
  pickupAddress: order.pickup_address ?? '', pickupCity: order.pickup_city ?? '', pickupProvince: (order.pickup_province ?? '').toUpperCase(),
  deliveryAddress: order.delivery_address ?? '', deliveryCity: order.delivery_city ?? '', deliveryProvince: (order.delivery_province ?? '').toUpperCase(),
  vin: order.vin ?? '',
});
const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toUpperCase() === (b ?? '').trim().toUpperCase();

export function laneEdit(order: LaneOrder, form: LaneForm): Edit {
  const body: OrderPatch = {}; const expected: OrderExpected = {};
  const pickupChanged = !same(form.pickupAddress, order.pickup_address) || !same(form.pickupCity, order.pickup_city) || !same(form.pickupProvince, order.pickup_province);
  const deliveryChanged = !same(form.deliveryAddress, order.delivery_address) || !same(form.deliveryCity, order.delivery_city) || !same(form.deliveryProvince, order.delivery_province);
  let problem: string | null = null;
  if (pickupChanged || deliveryChanged) {
    for (const [side, label] of [['pickup', t('Pickup')], ['delivery', t('Delivery')]] as const) {
      const address = (side === 'pickup' ? form.pickupAddress : form.deliveryAddress).trim();
      const city = (side === 'pickup' ? form.pickupCity : form.deliveryCity).trim();
      const province = (side === 'pickup' ? form.pickupProvince : form.deliveryProvince).trim().toUpperCase();
      if (!address) problem ??= t('{0} address is required.', [label]);
      else if (!city) problem ??= t('{0} city is required.', [label]);
      else if (!(PROVINCES as readonly string[]).includes(province)) problem ??= t('{0}: choose a province.', [label]);
      body[`${side}_address`] = address.slice(0, 300); body[`${side}_city`] = city.slice(0, 100); body[`${side}_province`] = province;
      // A stop that did not change keeps its map position; a changed one is placed again by the server.
      const unchanged = side === 'pickup' ? !pickupChanged : !deliveryChanged;
      body[`${side}_lat`] = unchanged ? order[`${side}_lat`] ?? null : null;
      body[`${side}_lng`] = unchanged ? order[`${side}_lng`] ?? null : null;
      expected[`${side}_address`] = order[`${side}_address`]; expected[`${side}_city`] = order[`${side}_city`]; expected[`${side}_province`] = order[`${side}_province`];
    }
  }
  const vin = sanitizeVin(form.vin);
  if (!same(vin, sanitizeVin(order.vin ?? ''))) {
    const vinProblem = vinError(vin);
    if (vinProblem) problem ??= vinProblem;
    body.vin = vin; expected.vin = order.vin;
  }
  const changed = Object.keys(body).length > 0;
  if (changed) body.expected = expected;
  return { body, changed, problem };
}
/** Prices, lane and VIN can be changed until the order is cancelled (the web allows it after delivery too). */
export const canEditOrder = (order: Pick<StaffOrder, 'status'>, permissions: string[]) => permissions.includes(MANAGE) && order.status !== 'cancelled';

// ---------------------------------------------------------------------------------------------
// Accept a carrier's quote on its behalf (POST /api/admin/orders/:id/accept-carrier-quote)

export type AcceptForCarrier = {
  estimated_pickup_date?: string; estimated_delivery_date?: string; note?: string;
  include_customer_details: boolean; customer_name?: string; customer_phone?: string;
  /** The carrier the person saw; another carrier now means 409 ORDER_CHANGED. */
  expected_carrier_id: string | null;
};
export const canAcceptForCarrier = (order: Pick<StaffOrder, 'status' | 'carrier_id'>, permissions: string[]) =>
  permissions.includes(MANAGE) && order.status === 'carrier_pending_acceptance' && Boolean(order.carrier_id);

export function acceptForCarrierBody(order: Pick<StaffOrder, 'carrier_id' | 'estimated_pickup_date' | 'estimated_delivery_date'>,
  form: { pickup: string; delivery: string; note: string; includeCustomer: boolean; customerName: string; customerPhone: string }, today: string): { body: AcceptForCarrier; problem: string | null } {
  const body: AcceptForCarrier = { include_customer_details: form.includeCustomer, expected_carrier_id: order.carrier_id };
  if (form.pickup && form.pickup !== (order.estimated_pickup_date ?? '').slice(0, 10)) body.estimated_pickup_date = form.pickup;
  if (form.delivery && form.delivery !== (order.estimated_delivery_date ?? '').slice(0, 10)) body.estimated_delivery_date = form.delivery;
  if (form.note.trim()) body.note = form.note.trim().slice(0, 1000);
  if (form.includeCustomer) { body.customer_name = form.customerName.trim().slice(0, 200); body.customer_phone = form.customerPhone.trim().slice(0, 40); }
  let problem: string | null = null;
  if (body.estimated_pickup_date && body.estimated_pickup_date < today) problem = t('Pickup date cannot be in the past.');
  else if (body.estimated_delivery_date && body.estimated_delivery_date < today) problem = t('Delivery date cannot be in the past.');
  else if (form.pickup && form.delivery && form.delivery < form.pickup) problem = t('Delivery date cannot be earlier than the pickup date.');
  else if (form.includeCustomer && !body.customer_name && !body.customer_phone) problem = t('Enter the customer name or phone to send to the carrier.');
  return { body, problem };
}

// ---------------------------------------------------------------------------------------------
// Documents (order GET attachments; upload POST …/attachments; open …/documents/:docId/file; delete)

export type OrderDocument = { id: number; document_type: string; name: string; url: string; mime_type: string | null; size_kb: number | null; uploaded_at: string };
export type UploadSection = 'vehicle_photos' | 'release_form' | 'carrier_bol' | 'other_documents';
/** The web's upload sections (attachments route). Central Fleet's own BOL is made, never uploaded. */
export const UPLOAD_SECTIONS: { value: UploadSection; label: string }[] = [
  { value: 'vehicle_photos', label: 'Vehicle photos' }, { value: 'release_form', label: 'Release form' },
  { value: 'carrier_bol', label: 'Carrier BOL' }, { value: 'other_documents', label: 'Other' },
];
export const ORDER_UPLOAD_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
/** The server's per-file limit for order documents (order-documents.ts). */
export const ORDER_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const DOCUMENT_LABEL: Record<string, string> = {
  bill_of_lading: 'Bill of lading (Central Fleet)', carrier_bol: 'Carrier BOL', vehicle_release: 'Release form', inspection_report: 'Vehicle photos',
  pickup_photo: 'Pickup photo', delivery_photo: 'Delivery photo', proof_of_delivery: 'Proof of delivery', invoice: 'Invoice', carrier_invoice: 'Carrier invoice', other: 'Other',
};
export const documentLabel = (type: string) => DOCUMENT_LABEL[type] ? t(DOCUMENT_LABEL[type]) : words(type);
export const orderUploadPath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/attachments`;
export const orderDocumentDeletePath = (orderId: string, docId: number) => `/api/admin/orders/${enc(orderId)}/documents/${docId}`;
export function uploadProblem(file: { name: string; size: number | null }): string | null {
  if (file.size != null && file.size > ORDER_UPLOAD_MAX_BYTES) return t('This file is larger than 10 MB. Choose a smaller file.');
  if (!/\.(pdf|jpe?g|png|webp|heic)$/i.test(file.name)) return t('Choose a PDF or a photo (JPG, PNG, WEBP or HEIC).');
  return null;
}

// ---------------------------------------------------------------------------------------------
// Bill of lading (GET/POST …/bol, POST …/bol/send)

export type BolState = {
  ok: true; bol_number: string; status: string; document: { id: number; name: string; made_at: string } | null;
  signed: boolean; signed_at: string | null; received_by: string | null;
  pickup_address_incomplete: boolean; delivery_address_incomplete: boolean;
  carrier_bol_documents: { id: number; name: string }[];
};
export const bolPath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/bol`;
export const bolSendPath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/bol/send`;
export const canMakeBol = (order: Pick<StaffOrder, 'status'>, permissions: string[]) => permissions.includes(MANAGE) && order.status !== 'cancelled';

// ---------------------------------------------------------------------------------------------
// Invoice and carrier purchase order (order GET invoices / carrier_payments; PDFs need finance.view)

export type OrderInvoice = { id: string; status: string; amount: number; total_due: number; due_date: string | null; issued_at: string | null };
export type OrderPurchaseOrder = { id: number; status: string; amount: number; po_number: string | null; due_date: string | null };
export const financeDocsPath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/finance-docs`;
export const sendInvoicePath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/send-invoice`;
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Who gets the invoice by default: the customer's invoice contacts, else billing and main email (web). */
export function invoiceRecipients(customer: StaffOrderDetail['customer']): string[] {
  if (!customer) return [];
  if (Array.isArray(customer.invoice_notification_emails)) return customer.invoice_notification_emails;
  return [customer.billing_email, customer.contact_email].map(email => String(email ?? '').trim().toLowerCase())
    .filter((email, index, list) => EMAIL.test(email) && list.indexOf(email) === index);
}
/** "a@x.ca, b@y.ca" → the list, or a problem naming the first bad address. */
export function parseEmailList(text: string): { emails: string[]; problem: string | null } {
  const emails = text.split(/[\s,;]+/).map(item => item.trim().toLowerCase()).filter(Boolean).filter((email, index, list) => list.indexOf(email) === index);
  if (!emails.length) return { emails, problem: t('Enter at least one email address.') };
  const bad = emails.find(email => !EMAIL.test(email));
  if (bad) return { emails, problem: t('"{0}" is not an email address.', [bad]) };
  if (emails.length > 10) return { emails, problem: t('Send to at most 10 addresses at a time.') };
  return { emails, problem: null };
}
export const canSendInvoice = (invoice: Pick<OrderInvoice, 'status'>) => !['void', 'cancelled', 'paid'].includes(invoice.status);
export const sendInvoiceBody = (orderId: string, invoice: Pick<OrderInvoice, 'id'>, to: string[]) =>
  ({ invoiceId: invoice.id, emailData: { to, subject: `Invoice – Order #${orderId}` } });
/** Money documents are shown to staff who can see finance; making or sending them also needs "Manage orders". */
export const financeAccess = (permissions: string[]) => ({ view: permissions.includes(FINANCE_VIEW), manage: permissions.includes(FINANCE_VIEW) && permissions.includes(MANAGE) });

// ---------------------------------------------------------------------------------------------
// What the order screen offers (one place, so the screen and tests agree)

export type OrderTool = 'prices' | 'lane' | 'accept_for_carrier' | 'documents' | 'tracking';
export function orderTools(order: Pick<StaffOrder, 'status' | 'carrier_id'>, permissions: string[]): OrderTool[] {
  const tools: OrderTool[] = [];
  if (canAcceptForCarrier(order, permissions)) tools.push('accept_for_carrier');
  if (canEditOrder(order, permissions)) tools.push('prices', 'lane');
  tools.push('documents', 'tracking');
  return tools;
}
export const trackingPath = (orderId: string) => `/api/admin/orders/${enc(orderId)}/live-tracking`;
