import { t } from '../../i18n';
// Request transport (book a quote) from the phone. The rules are the web portal's booking form
// (PortalBookTransportPage) and the server's createCustomerInquiry, so a request the phone accepts
// is one the server accepts, and the web and the phone ask for the same details.

export const VEHICLE_TYPES = [
  { value: 'sedan', label: 'Sedan' }, { value: 'suv', label: 'SUV' }, { value: 'pickup', label: 'Pickup truck' },
  { value: 'van', label: 'Van' }, { value: 'motorcycle', label: 'Motorcycle' }, { value: 'oversized', label: 'Oversized' },
  { value: 'inoperable', label: 'Inoperable' },
] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number]['value'];
/**
 * Types the customer list does not offer are booked as the type they are priced as (the web's
 * src/lib/vehicle-types.ts): a VIN that decodes to a hatchback becomes an SUV, a small car a sedan.
 */
const PRICE_FALLBACK: Readonly<Record<string, VehicleType>> = { hatchback: 'suv', small_car: 'sedan' };
/** The booking type for a VIN look-up answer, or null to keep what the customer picked. */
export function typeFromDecode(decoded: string | null | undefined): VehicleType | null {
  if (!decoded) return null;
  return VEHICLE_TYPES.find(item => item.value === decoded)?.value ?? PRICE_FALLBACK[decoded] ?? null;
}
export const PROVINCES = ['ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'YT', 'NT', 'NU'] as const;
/** The server accepts up to 50 per request; on a phone, longer lists belong in a few requests or the web. */
export const MAX_PHONE_VEHICLES = 10;

export type StopForm = { savedLocationId: string | null; address: string; city: string; province: string; postalCode: string; contactName: string; contactPhone: string; notes: string };
/** Each car has its own release form (the web's "release per vehicle"): a file, or the customer's word that none is needed. */
export type ReleaseChoice = 'attach' | 'not_required' | null;
export type VehicleForm = {
  key: string; vin: string; year: string; make: string; model: string; color: string; type: VehicleType | ''; condition: 'running' | 'non_running';
  release: ReleaseChoice; releaseFileName: string | null;
};
export type BookingForm = {
  organizationId: string; pickup: StopForm; delivery: StopForm; vehicles: VehicleForm[];
  pickupDate: string; deliveryDate: string;
};
export type SavedLocation = {
  id: string; organization_id: string; company_name?: string; name: string; address: string; city: string; province: string; postal_code: string;
  contact_name: string | null; contact_phone: string | null; is_default: boolean;
};

export const emptyStop = (): StopForm => ({ savedLocationId: null, address: '', city: '', province: 'ON', postalCode: '', contactName: '', contactPhone: '', notes: '' });
let vehicleSeq = 0;
export const emptyVehicle = (): VehicleForm => ({ key: `v${++vehicleSeq}`, vin: '', year: '', make: '', model: '', color: '', type: '', condition: 'running', release: null, releaseFileName: null });

const CA_POSTAL = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] \d[ABCEGHJ-NPRSTV-Z]\d$/;
const PERSON_NAME = /^[\p{L}][\p{L}\s.'-]{0,149}$/u;
export const phoneDigits = (value: string) => value.replace(/\D/g, '').slice(0, 15);
export const isCanadianPhone = (value: string) => /^1?\d{10}$/.test(phoneDigits(value));
/** "m5v2t6" → "M5V 2T6" (the web's normalizePostalCode). */
export function normalizePostalCode(value: string) {
  const raw = value.trim().toUpperCase(); const compact = raw.replace(/[^A-Z0-9]/g, '');
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : raw.replace(/\s+/g, ' ').slice(0, 10);
}
export const sanitizeVin = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
export function vinError(vin: string): string | null {
  const clean = sanitizeVin(vin);
  if (!clean) return t('VIN is required.');
  if (clean.length !== 17) return t('VIN must be exactly 17 characters ({0} entered).', [clean.length]);
  if (/[IOQ]/.test(clean)) return t('VIN cannot contain I, O or Q.');
  return null;
}

export type StopErrors = Partial<Record<'address' | 'city' | 'province' | 'postalCode' | 'contactName' | 'contactPhone', string>>;
export function stopErrors(stop: StopForm): StopErrors {
  const errors: StopErrors = {};
  if (!stop.address.trim()) errors.address = t('Street address is required.');
  if (!stop.city.trim()) errors.city = t('City is required.');
  if (stop.province.trim().length < 2) errors.province = t('Choose a province.');
  if (!stop.postalCode.trim()) errors.postalCode = t('Postal code is required.');
  else if (!CA_POSTAL.test(normalizePostalCode(stop.postalCode))) errors.postalCode = t('Enter a Canadian postal code, for example M5V 2T6.');
  if (!stop.contactName.trim()) errors.contactName = t('Contact name is required.');
  else if (!PERSON_NAME.test(stop.contactName.trim())) errors.contactName = t('Use letters only for the contact name.');
  if (!phoneDigits(stop.contactPhone)) errors.contactPhone = t('Contact phone is required.');
  else if (!isCanadianPhone(stop.contactPhone)) errors.contactPhone = t('Enter a 10-digit phone number.');
  return errors;
}
export type VehicleErrors = Partial<Record<'vin' | 'year' | 'make' | 'model' | 'type', string>>;
export function vehicleErrors(vehicle: VehicleForm): VehicleErrors {
  const errors: VehicleErrors = {};
  const vin = vinError(vehicle.vin); if (vin) errors.vin = vin;
  if (!/^\d{4}$/.test(vehicle.year.trim())) errors.year = t('Enter the 4-digit year.');
  if (!vehicle.make.trim()) errors.make = t('Make is required.');
  if (!vehicle.model.trim()) errors.model = t('Model is required.');
  if (!vehicle.type) errors.type = t('Choose the vehicle type.');
  return errors;
}
export const releaseDone = (vehicle: Pick<VehicleForm, 'release' | 'releaseFileName'>) =>
  vehicle.release === 'not_required' || (vehicle.release === 'attach' && Boolean(vehicle.releaseFileName));
/** The release summary the web shows under the send button when a booking has several cars. */
export function releaseCounts(vehicles: Pick<VehicleForm, 'release' | 'releaseFileName'>[]) {
  const counts = { attached: 0, notRequired: 0, missing: 0 };
  for (const v of vehicles) {
    if (v.release === 'not_required') counts.notRequired++;
    else if (releaseDone(v)) counts.attached++;
    else counts.missing++;
  }
  return counts;
}
/** Dates are optional; when given they follow the server's rules (Toronto "today"). */
export function dateErrors(pickupDate: string, deliveryDate: string, today: string): { pickup?: string; delivery?: string } {
  const errors: { pickup?: string; delivery?: string } = {};
  if (pickupDate && pickupDate < today) errors.pickup = t('Pickup date cannot be in the past.');
  if (deliveryDate && deliveryDate < today) errors.delivery = t('Delivery date cannot be in the past.');
  else if (deliveryDate && pickupDate && deliveryDate < pickupDate) errors.delivery = t('Delivery cannot be before pickup.');
  return errors;
}

/** Every unfinished item, in screen order, so the review step can list (and jump to) them. */
export function bookingProblems(form: BookingForm, today: string): { section: 'dealership' | 'pickup' | 'delivery' | 'vehicles' | 'dates'; message: string }[] {
  const problems: ReturnType<typeof bookingProblems> = [];
  if (!form.organizationId) problems.push({ section: 'dealership', message: t('Choose the dealership.') });
  if (Object.keys(stopErrors(form.pickup)).length) problems.push({ section: 'pickup', message: t('Finish the pickup details.') });
  if (Object.keys(stopErrors(form.delivery)).length) problems.push({ section: 'delivery', message: t('Finish the delivery details.') });
  if (form.vehicles.length === 0) problems.push({ section: 'vehicles', message: t('Add a vehicle.') });
  form.vehicles.forEach((vehicle, index) => {
    if (Object.keys(vehicleErrors(vehicle)).length) problems.push({ section: 'vehicles', message: t('Finish vehicle {0}.', [index + 1]) });
    if (vehicle.release === null) problems.push({ section: 'vehicles', message: t('Vehicle {0}: tell us about the release form.', [index + 1]) });
    else if (!releaseDone(vehicle)) problems.push({ section: 'vehicles', message: t('Vehicle {0}: attach the release form, or choose "Not required".', [index + 1]) });
  });
  if (new Set(form.vehicles.map(v => sanitizeVin(v.vin)).filter(v => v.length === 17)).size < form.vehicles.filter(v => sanitizeVin(v.vin).length === 17).length) {
    problems.push({ section: 'vehicles', message: t('The same VIN is entered twice.') });
  }
  const dates = dateErrors(form.pickupDate, form.deliveryDate, today);
  if (dates.pickup || dates.delivery) problems.push({ section: 'dates', message: dates.pickup ?? dates.delivery! });
  return problems;
}

/** The body for POST /api/portal/inquiries (same fields the web booking form sends). */
export function inquiryPayload(form: BookingForm) {
  const stop = (s: StopForm) => ({ address: s.address.trim(), city: s.city.trim(), province: s.province.trim().toUpperCase() || 'ON',
    postal: normalizePostalCode(s.postalCode) || null, name: s.contactName.trim() || null, phone: phoneDigits(s.contactPhone) || null, notes: s.notes.trim() || null });
  const p = stop(form.pickup); const d = stop(form.delivery);
  return {
    organization_id: form.organizationId,
    pickup_address: p.address, pickup_city: p.city, pickup_province: p.province,
    delivery_address: d.address, delivery_city: d.city, delivery_province: d.province,
    pickup_postal_code: p.postal, pickup_contact_name: p.name, pickup_contact_phone: p.phone, pickup_notes: p.notes,
    delivery_postal_code: d.postal, delivery_contact_name: d.name, delivery_contact_phone: d.phone, delivery_notes: d.notes,
    preferred_date: form.pickupDate || null, delivery_date: form.deliveryDate || null,
    vehicles: form.vehicles.map(v => ({
      vehicle_type: v.type, year: v.year.trim(), make: v.make.trim(), model: v.model.trim(), vin: sanitizeVin(v.vin),
      color: v.color.trim() || null, condition: v.condition, transport_type: 'open' as const,
      release_not_required: v.release === 'not_required',
    })),
  };
}

/** A saved address fills a whole stop (the web's address book). */
export function stopFromLocation(location: SavedLocation): StopForm {
  return { savedLocationId: location.id, address: location.address, city: location.city, province: location.province || 'ON',
    postalCode: location.postal_code, contactName: location.contact_name ?? '', contactPhone: phoneDigits(location.contact_phone ?? ''), notes: '' };
}

export type PricePreview = { kind: 'priced'; total: number } | { kind: 'unpriced' } | { kind: 'no_route' };
/**
 * Combines one /api/portal/quote-preview answer per vehicle type (the web's resolveBookPricingState):
 * a price only when every type on the lane has one.
 */
export function combinePreviews(counts: Map<string, number>, answers: Map<string, { route_found: boolean; customer_rate?: number | null }>): PricePreview {
  let total = 0; let anyRoute = false; let allPriced = true;
  for (const [type, count] of counts) {
    const answer = answers.get(type);
    if (!answer?.route_found) { allPriced = false; continue; }
    anyRoute = true;
    if (answer.customer_rate == null || !(answer.customer_rate > 0)) { allPriced = false; continue; }
    total += answer.customer_rate * count;
  }
  if (!anyRoute) return { kind: 'no_route' };
  return allPriced ? { kind: 'priced', total: Math.round(total * 100) / 100 } : { kind: 'unpriced' };
}
export function typeCounts(vehicles: Pick<VehicleForm, 'type'>[]) {
  const counts = new Map<string, number>();
  for (const v of vehicles) if (v.type) counts.set(v.type, (counts.get(v.type) ?? 0) + 1);
  return counts;
}
