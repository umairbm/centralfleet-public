// Response shapes for the carrier modules beyond loads. They mirror the backend mappers
// (carrier-mappers.ts, carrier-documents.ts, order-live-tracking.ts, carrier-lane-rates.ts).
import type { Carrier } from './contracts';

import { labels, locale, t } from '../i18n';
export type Features = { live_tracking: boolean };
export type Me = { carrier: Carrier; features: Features };

export type LatLng = { latitude: number; longitude: number };

// Fleet map: saved stop coordinates only (GET /api/mobile/v1/map).
export type MapLoad = {
  id: string; status: string; year: string | null; make: string | null; model: string | null;
  pickup_city: string; pickup_province: string; delivery_city: string; delivery_province: string;
  pickup_lat: number | null; pickup_lng: number | null; delivery_lat: number | null; delivery_lng: number | null;
  estimated_pickup_date: string | null; estimated_delivery_date: string | null; live_tracking_enabled: boolean;
};
export type MapPage = { ok: true; loads: MapLoad[]; truncated: boolean };

// Live tracking (GET /api/carriers/loads/:id/live-tracking).
export type DevicePoint = { lat: number; lon: number; loc_time_iso: string | null; electricity?: number | null; battery_percent?: number | null };
export type LiveTracking = {
  ok: true; live_tracking_enabled: boolean; active: boolean; configured: boolean; error: string | null;
  order: { id: string; status: string; pickup_city: string; delivery_city: string; pickup_lat: number | null; pickup_lng: number | null; delivery_lat: number | null; delivery_lng: number | null };
  tag: { id: string; code: string; status: string; label: string | null; attached_at: string | null } | null;
  device: DevicePoint | null;
  trail: DevicePoint[];
};

export type TrackingTag = {
  id: string; code: string; label: string | null; tag_type: string; condition: string; status: string;
  order: { id: string; status: string; pickup_city: string; delivery_city: string; vin: string | null } | null;
  last_battery_percent: number | null; last_loc_time: string | null; attached_at: string | null;
};
export type TagStandards = { min_battery_percent: number; max_ping_age_minutes: number };
export type TagInventory = { ok: true; tags: TrackingTag[]; counts: { available: number; on_order: number; all: number }; standards: TagStandards };
export type TagAlert = {
  id: number; alert_type: string; status: string; battery_percent: number | null; message: string; tag_code: string;
  order: { id: string; pickup_city?: string; delivery_city?: string } | null; created_at: string;
};
export type TagReadiness = { ok: true; ready: boolean; battery_percent: number | null; min_battery_percent: number; error?: string };

// Rate requests (GET /api/carriers/rate-requests).
export const VEHICLE_TYPES = ['sedan', 'suv', 'pickup', 'van', 'motorcycle', 'oversized', 'inoperable', 'other'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];
export const vehicleTypeLabel: Record<VehicleType, string> = labels({
  sedan: 'Sedan', suv: 'SUV', pickup: 'Pickup', van: 'Van', motorcycle: 'Motorcycle',
  oversized: 'Oversized', inoperable: 'Inoperable', other: 'Other',
}, 'vehicle');
export type RateBatch = {
  id: string; route_id: string; route_name: string; origin_city: string | null; origin_province: string | null;
  destination_city: string | null; destination_province: string | null; carrier_pay_target: number | null;
  status: string; offered_at: string | null; awarded_rate: number | null; awarded_at: string | null; notes: string | null;
  created_at: string; order_ids?: string[];
};
export type QuoteRates = Partial<Record<VehicleType, { carrier_rate: number | null; na?: boolean }>>;
export type InquiryLocation = {
  pickup_city?: string | null; pickup_province?: string | null; pickup_address?: string | null;
  delivery_city?: string | null; delivery_province?: string | null; delivery_address?: string | null;
};
export type RouteRequest = {
  id: string; route_id: string; status: string; notes: string | null; decline_reason: string | null;
  requested_rates: Partial<Record<VehicleType, unknown>> | null; viewed_at: string | null; replied_at: string | null; created_at: string;
  route_name: string; origin_city: string | null; origin_province: string | null; destination_city: string | null; destination_province: string | null;
  closed_outcome: 'booked' | 'other_carrier' | 'not_going_ahead' | 'withdrawn' | 'declined' | null;
  inquiry_id: string | null; inquiry_vehicles: unknown; inquiry_preferred_date: string | null;
  /** An object from the server (street addresses included on older servers); show it through inquiryLane(). */
  inquiry_location: InquiryLocation | null;
  reply_rates: QuoteRates | null; reply_notes: string | null; reply_transit: string | number | null; contract_end_date: string | null;
};
export type RateRequests = { ok: true; batches: RateBatch[]; route_requests: RouteRequest[] };

// Payments.
export type Payment = {
  id: number; po_number: string | null; order_id: string | null; amount: number; subtotal_before_tax: number | null;
  tax_amount: number | null; total: number; gst_amount: number | null; pst_amount: number | null; qst_amount: number | null; hst_amount: number | null;
  status: 'pending' | 'paid' | 'disputed' | 'void' | string; amount_paid: number | null; balance_due: number | null;
  due_date: string | null; paid_date: string | null; payment_method: string | null; payment_reference: string | null; notes: string | null; created_at: string;
  invoice_uploaded?: boolean;
  order: { id: string; year: string | null; make: string | null; model: string | null; actual_delivery_date: string | null } | null;
};

// Carrier documents.
export const CARRIER_UPLOAD_TYPES = ['insurance_cert', 'cargo_insurance', 'other'] as const;
export type CarrierUploadType = (typeof CARRIER_UPLOAD_TYPES)[number];
export const documentTypeLabel = (type: string) => ({
  insurance_cert: t('Insurance certificate'), cargo_insurance: t('Cargo insurance'), carrier_agreement: t('Carrier agreement'), other: t('Other'),
} as Record<string, string>)[type] ?? type.replaceAll('_', ' ');
export const documentNeedsExpiry = (type: string) => type === 'insurance_cert' || type === 'cargo_insurance';
export type CarrierDocument = {
  id: number; document_type: string; filename: string; file_url: string; file_size_kb: number | null; mime_type: string | null;
  status: 'valid' | 'expiring_soon' | 'expired' | 'replaced' | 'pending_approval' | string; expiry_date: string | null; uploaded_at: string;
};

// Profile and preferences.
export type NotificationPrefs = { rate_requests: boolean; load_updates: boolean; payment_notifications: boolean };
export type FleetProfile = { equipment?: string[]; vehicle_types?: string[]; services?: string[]; preferred_routes?: string; blackout_notes?: string };
export type Profile = {
  ok: true; carrier: Carrier & { contact_phone?: string | null; dot_number?: string | null; mc_number?: string | null; status?: string };
  primary_contact: { id: string; name: string | null; email: string | null; phone: string | null } | null;
  notification_prefs: NotificationPrefs; fleet_profile: FleetProfile;
};

// Coverage.
export type CoverageArea = { zone_id: string | null; country: 'CA' | 'US'; province: string; excluded_city_keys: string[] };
export type Coverage = {
  areas: CoverageArea[]; load_size: 'singles' | 'loads' | 'both' | null; trailer_capacity: number | null; truck_count: number | null;
  transport_preference: 'open_only' | 'enclosed_only' | 'both' | null;
};
export type CatalogueZone = { id: string; name: string; province: string; hub_city: string; cities: { key: string; city: string; province: string }[] };
export type CoverageCatalogue = { regions: { CA: { code: string; name: string; zones: CatalogueZone[] }[]; US: { code: string; name: string }[] } };

// My rates.
export const RATE_STATUSES = ['current', 'due_soon', 'expired', 'declined'] as const;
export type RateStatus = (typeof RATE_STATUSES)[number];
export type LaneRate = {
  id: string; request_id: string | null; route_id: string; origin_city: string; origin_province: string; destination_city: string; destination_province: string;
  total_orders: number; contract_end_date: string | null; updated_at: string; notes: string | null; rates: Partial<Record<VehicleType, number>>;
};
export type LanePage = { ok: true; status: RateStatus; page: number; total: number; totalPages: number; lanes: LaneRate[] };
export type RateSummary = { ok: true; counts: Record<RateStatus | 'all', number>; provinces: { code: string; count: number }[] };
export type CatalogRoute = { route_id: string; origin_city: string; origin_province: string; destination_city: string; destination_province: string; total_orders: number };
export type CatalogPage = { ok: true; page: number; total: number; totalPages: number; routes: CatalogRoute[] };

// Loads by VIN.
export type VinMatch = { id: string; vin: string | null; status: string; vehicle: string; pickup: string; delivery: string; estimated_pickup_date: string | null; pickup_ready: boolean };

export const ISSUE_TYPES = [
  ['delivery_delayed', 'Running late'], ['vehicle_not_ready', 'Vehicle not ready'], ['vehicle_not_available', 'Vehicle not available'],
  ['vehicle_inoperable', 'Vehicle does not run'], ['vehicle_damaged', 'Damage found'], ['delivery_refused', 'Delivery refused'],
  ['carrier_cancelled', 'I can no longer do this load'], ['rate_dispute', 'Rate question'], ['other', 'Something else'],
] as const;
export type IssueType = (typeof ISSUE_TYPES)[number][0];
/** These put the load on hold for dispatch (matches HOLDS_THE_LOAD on the server). */
export const issueHoldsLoad = (type: IssueType) => type === 'carrier_cancelled' || type === 'delivery_refused';

export const money = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? '—'
  : new Intl.NumberFormat(locale(), { style: 'currency', currency: 'CAD' }).format(value);

export const laneName = (lane: { origin_city: string | null; origin_province: string | null; destination_city: string | null; destination_province: string | null }) =>
  `${[lane.origin_city, lane.origin_province].filter(Boolean).join(', ')} → ${[lane.destination_city, lane.destination_province].filter(Boolean).join(', ')}`;
