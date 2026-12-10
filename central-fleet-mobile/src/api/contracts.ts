import { t } from '../i18n';
export type AccountType = 'carrier' | 'customer' | 'admin';
export type Tokens = {
  ok: true;
  access_token: string;
  refresh_token: string;
  expires_in: number;
  account_type?: AccountType;
};
export type SavedSession = { refreshToken: string; accountType: AccountType };
export type Carrier = { id: string; company_name: string; contact_name: string | null; contact_email: string | null };
export type Load = {
  id: string;
  status: string;
  vin: string | null;
  year: string | null;
  make: string | null;
  model: string | null;
  pickup_city: string;
  pickup_province: string;
  pickup_address: string | null;
  pickup_contact_name: string | null;
  pickup_contact_phone: string | null;
  pickup_instructions: string | null;
  delivery_city: string;
  delivery_province: string;
  delivery_address: string | null;
  delivery_contact_name: string | null;
  delivery_contact_phone: string | null;
  delivery_instructions: string | null;
  estimated_pickup_date: string | null;
  estimated_delivery_date: string | null;
  updated_at: string;
  pickup_odometer?: number | null;
  delivery_odometer?: number | null;
  odometer_unit?: 'km' | 'mi';
  live_tracking_enabled?: boolean;
  /** The carrier's own pay for this load, before tax (web: "Carrier pay (before tax)"). */
  carrier_cost?: number | null;
  condition?: string | null;
};
export type LoadSummary = Pick<Load, 'id' | 'status' | 'vin' | 'year' | 'make' | 'model' | 'pickup_city' | 'pickup_province' | 'delivery_city' | 'delivery_province' | 'estimated_pickup_date' | 'estimated_delivery_date' | 'updated_at'> & Partial<Pick<Load, 'carrier_cost'>>;
export type LoadPage = { ok: true; orders: LoadSummary[]; next_cursor: string | null };
export type LoadDetail = {
  ok: true;
  order: Load;
  activity: { id: string; description: string; created_at: string }[];
  documents: { id: number; filename: string; label: string; url: string; document_type?: string; size_kb?: number | null; uploaded_at?: string | null }[];
  /** The purchase order for this load, once accounting made one (GET /api/carriers/loads/:id). */
  payment?: LoadPayment | null;
  /** Invoices this carrier uploaded for this load (newest first). Their files are not opened from the app. */
  invoices?: { id: number; filename: string; mime_type: string | null; uploaded_at: string | null }[];
  /** The receiver signed on the phone at delivery: that is the proof of delivery. */
  delivery_signed?: { by: string | null; at: string | null } | null;
};
export type LoadPayment = { id: number; po_number: string | null; status: string; amount: number; total?: number; amount_paid: number | null; balance_due: number | null; paid_date: string | null };
export type EvidencePhoto = { id: number; phase: 'pickup' | 'delivery'; category: 'dash' | 'damage' | 'other'; upload_id: string; mime: string; size: number };
export const statusLabel = (status: string) => ({
  carrier_pending_acceptance: t('Awaiting acceptance'), dispatched: t('Ready for pickup'),
  in_transit: t('In transit'), delivered: t('Delivered'), needs_carrier: t('Needs carrier'),
  confirmed: t('Confirmed'), on_hold: t('On hold'), cancelled: t('Cancelled'),
}[status] ?? status.replaceAll('_', ' '));
// Pending acceptance needs the carrier; finished loads are neutral, not warnings.
export const statusTone = (status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' => ({
  carrier_pending_acceptance: 'warning', on_hold: 'warning', dispatched: 'info', in_transit: 'success',
  delivered: 'neutral', cancelled: 'danger',
} as const)[status] ?? 'neutral';
export const loadStages = ['Accepted', 'Picked up', 'Delivered'] as const;
/** Index of the last completed stage, or -1 before acceptance; null when the load is off the normal path. */
export function loadStage(status: string): number | null {
  const stage = ({ carrier_pending_acceptance: -1, dispatched: 0, in_transit: 1, delivered: 2 } as Record<string, number>)[status];
  return stage ?? null;
}
export const terminalStatus = (status: string) => ['delivered', 'cancelled'].includes(status);
