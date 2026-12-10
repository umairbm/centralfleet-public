import type { LoadDetail, LoadPayment, LoadSummary } from '../../api/contracts';
import type { Payment } from '../../api/carrier';

import { t } from '../../i18n';

/**
 * Central Fleet dispatch, as on the web (NEXT_PUBLIC_DISPATCH_PHONE there, same public default).
 * A public business line: set EXPO_PUBLIC_DISPATCH_PHONE to change it per build.
 */
export const DISPATCH_PHONE = process.env.EXPO_PUBLIC_DISPATCH_PHONE || '+1-514-556-3597';
export const telHref = (phone: string) => 'tel:' + phone.replace(/[^+\d]/g, '');

/** The web's formatCarrierPaymentStatus: what accounting has done about this load's pay. */
export function loadInvoiceStatus(payment: LoadPayment | null | undefined, invoiceUploaded: boolean): string {
  if (!payment) return invoiceUploaded ? t('Invoice received') : t('Not submitted');
  switch (payment.status) {
    case 'paid': return t('Paid');
    case 'pending':
      if (Number(payment.amount_paid ?? 0) > 0 && Number(payment.balance_due ?? 0) > 0) return t('Partly paid');
      return invoiceUploaded ? t('Invoice received · payment pending') : t('Awaiting your invoice');
    case 'disputed': return t('Disputed');
    case 'void': return t('Void');
    default: return payment.status.replaceAll('_', ' ');
  }
}

/** The signed BOL the carrier uploads (POST /api/carriers/loads/:id/documents, field "files"). */
export const BOL_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
export const BOL_MAX_BYTES = 10 * 1024 * 1024;
const BOL_STATUSES = ['dispatched', 'in_transit', 'delivered'];

export type BolState = { canUpload: boolean; buttonLabel: string; signedBy: string | null | undefined; signed: boolean; needed: boolean };

/**
 * Same rules as the web load page: the BOL can be added once the load is dispatched to the carrier;
 * a delivery signed on the phone is the proof of delivery (a paper BOL is optional then); a delivered
 * load with neither a signature nor an uploaded BOL still needs one.
 */
export function bolState(detail: Pick<LoadDetail, 'order' | 'delivery_signed' | 'documents'>): BolState {
  const status = detail.order.status; const signed = Boolean(detail.delivery_signed);
  const hasBol = (detail.documents ?? []).some(doc => doc.document_type === 'carrier_bol');
  return {
    canUpload: BOL_STATUSES.includes(status),
    buttonLabel: signed ? t('Add paper BOL') : t('Upload signed BOL'),
    signedBy: detail.delivery_signed?.by,
    signed: status === 'delivered' && signed,
    needed: status === 'delivered' && !signed && !hasBol,
  };
}

/** Checked before sending, like the server: a photo or PDF, 10 MB at most. */
export function bolFileProblem(file: { mimeType: string; size: number | null }): string | null {
  if (!BOL_TYPES.includes(file.mimeType)) return t('Upload a photo or a PDF of the signed BOL.');
  if (file.size != null && file.size > BOL_MAX_BYTES) return t('The file must be 10 MB or smaller.');
  return null;
}

/**
 * Today's money row (the web dashboard's "Requests and payments"): what is still to be paid on
 * purchase orders (same rule as the Payments screen: pending ones, balance or total with tax) and
 * what the active book pays once delivered (carrier pay before tax of loads not yet delivered).
 */
export function carrierMoney(active: Pick<LoadSummary, 'carrier_cost'>[], payments: Pick<Payment, 'status' | 'balance_due' | 'total'>[]) {
  const unpaid = payments.filter(payment => payment.status === 'pending');
  const owed = Math.round(unpaid.reduce((sum, payment) => sum + (payment.balance_due ?? payment.total), 0) * 100) / 100;
  const priced = active.filter(load => load.carrier_cost != null);
  const book = Math.round(priced.reduce((sum, load) => sum + Number(load.carrier_cost), 0) * 100) / 100;
  return { owed, owedCount: unpaid.length, book, unpriced: active.length - priced.length };
}
