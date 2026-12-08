import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bookingProblems, combinePreviews, dateErrors, emptyStop, emptyVehicle, inquiryPayload, normalizePostalCode, releaseCounts, stopErrors, stopFromLocation, typeCounts,
  typeFromDecode, vehicleErrors, vinError,
  type BookingForm,
} from '../src/features/customer/booking';
import { canRequestChange, customerRequestLabel, invoiceTaxLines, type InvoiceDetail } from '../src/api/customer';
import { ApiClient, ApiError, MutationOutcomeUnknown } from '../src/api/client';
import type { SavedSession } from '../src/api/contracts';

const stop = { savedLocationId: null, address: '1 Synthetic St', city: 'Toronto', province: 'ON', postalCode: 'm5v2t6', contactName: "Jo O'Neil", contactPhone: '(416) 555-0100', notes: '' };
const vehicle = { ...emptyVehicle(), vin: '1HGCM82633A004352', year: '2021', make: 'Honda', model: 'Accord', type: 'sedan' as const, release: 'not_required' as const };
const form = (patch: Partial<BookingForm> = {}): BookingForm => ({ organizationId: 'ORG-1', pickup: stop, delivery: { ...stop, city: 'Ottawa' }, vehicles: [vehicle],
  pickupDate: '', deliveryDate: '', ...patch });

test('booking stop and vehicle rules match the web booking form', () => {
  assert.deepEqual(stopErrors(stop), {});
  assert.equal(normalizePostalCode(' m5v2t6 '), 'M5V 2T6');
  const bad = stopErrors({ ...emptyStop(), postalCode: '12345', contactName: '7Bob', contactPhone: '555' });
  assert.ok(bad.address && bad.city && bad.postalCode && bad.contactName && bad.contactPhone);
  assert.equal(stopErrors({ ...stop, contactPhone: '1 416 555 0100' }).contactPhone, undefined);
  assert.equal(vinError('1HGCM82633A00435'), 'VIN must be exactly 17 characters (16 entered).');
  assert.equal(vinError('1HGCM82633A00435O'), 'VIN cannot contain I, O or Q.');
  assert.equal(vinError('1hgcm82633a004352'), null);
  assert.deepEqual(vehicleErrors(vehicle), {});
  assert.ok(vehicleErrors({ ...vehicle, year: '21', type: '' }).year);
  assert.ok(vehicleErrors({ ...vehicle, type: '' }).type);
});

test('dates: optional, not in the past, delivery not before pickup', () => {
  assert.deepEqual(dateErrors('', '', '2026-12-04'), {});
  assert.ok(dateErrors('2026-12-03', '', '2026-12-04').pickup);
  assert.ok(dateErrors('2026-12-10', '2026-12-09', '2026-12-04').delivery);
  assert.deepEqual(dateErrors('2026-12-10', '2026-12-10', '2026-12-04'), {});
});

test('booking problems list what is missing in screen order, including duplicate VINs and the release form of each car', () => {
  assert.deepEqual(bookingProblems(form(), '2026-12-04'), []);
  const problems = bookingProblems(form({ organizationId: '', vehicles: [vehicle, { ...vehicle, key: 'b', release: null }] }), '2026-12-04');
  assert.deepEqual(problems.map(p => p.section), ['dealership', 'vehicles', 'vehicles']);
  assert.match(problems[1].message, /^Vehicle 2: tell us about the release form/);
  assert.match(problems[2].message, /same VIN/);
  assert.match(bookingProblems(form({ vehicles: [{ ...vehicle, release: 'attach' }] }), '2026-12-04')[0].message, /^Vehicle 1: attach the release form/);
  assert.deepEqual(bookingProblems(form({ vehicles: [{ ...vehicle, release: 'attach', releaseFileName: 'release.pdf' }] }), '2026-12-04'), []);
});

test('release forms are per car: summary counts, and no-release answers go to the server per vehicle', () => {
  const vehicles = [vehicle, { ...vehicle, key: 'b', release: 'attach' as const, releaseFileName: 'r.pdf' }, { ...vehicle, key: 'c', release: 'attach' as const }, { ...vehicle, key: 'd', release: null }];
  assert.deepEqual(releaseCounts(vehicles), { attached: 1, notRequired: 1, missing: 2 });
  const body = inquiryPayload(form({ vehicles: vehicles.slice(0, 2) }));
  assert.deepEqual(body.vehicles.map(v => v.release_not_required), [true, false]);
});

test('VIN look-up type: offered types kept, hatchback booked as SUV and small car as sedan (web pricing fallback)', () => {
  assert.equal(typeFromDecode('pickup'), 'pickup');
  assert.equal(typeFromDecode('hatchback'), 'suv');
  assert.equal(typeFromDecode('small_car'), 'sedan');
  assert.equal(typeFromDecode('other'), null); assert.equal(typeFromDecode(null), null);
});

test('inquiry payload has the web booking fields, cleaned', () => {
  const body = inquiryPayload(form({ pickupDate: '2026-12-10', vehicles: [{ ...vehicle, vin: '1hgcm82633a004352', color: ' Red ' }] }));
  assert.equal(body.organization_id, 'ORG-1');
  assert.equal(body.pickup_postal_code, 'M5V 2T6'); assert.equal(body.pickup_contact_phone, '4165550100');
  assert.equal(body.pickup_notes, null); assert.equal(body.preferred_date, '2026-12-10'); assert.equal(body.delivery_date, null);
  assert.deepEqual(body.vehicles[0], { vehicle_type: 'sedan', year: '2021', make: 'Honda', model: 'Accord', vin: '1HGCM82633A004352', color: 'Red', condition: 'running', transport_type: 'open', release_not_required: true });
});

test('a saved address fills the whole stop', () => {
  const filled = stopFromLocation({ id: 'LOC-1', organization_id: 'ORG-1', name: 'Main lot', address: '2 Lot Rd', city: 'Barrie', province: 'ON', postal_code: 'L4M 1A1', contact_name: 'Sam', contact_phone: '705-555-0199', is_default: true });
  assert.equal(filled.savedLocationId, 'LOC-1'); assert.equal(filled.contactPhone, '7055550199'); assert.deepEqual(stopErrors(filled), {});
});

test('price preview: a price only when every vehicle type on the lane has one', () => {
  const counts = typeCounts([{ type: 'sedan' }, { type: 'sedan' }, { type: 'suv' }]);
  assert.deepEqual(combinePreviews(counts, new Map([['sedan', { route_found: true, customer_rate: 400 }], ['suv', { route_found: true, customer_rate: 450.5 }]])), { kind: 'priced', total: 1250.5 });
  assert.deepEqual(combinePreviews(counts, new Map([['sedan', { route_found: true, customer_rate: 400 }], ['suv', { route_found: true, customer_rate: 0 }]])), { kind: 'unpriced' });
  assert.deepEqual(combinePreviews(counts, new Map([['sedan', { route_found: false }]])), { kind: 'no_route' });
});

test('customer requests and invoice tax lines', () => {
  assert.equal(customerRequestLabel('customer_cancel_request'), 'Cancellation request');
  assert.equal(canRequestChange('in_transit'), true); assert.equal(canRequestChange('delivered'), false); assert.equal(canRequestChange('cancelled'), false);
  const invoice = { hst_amount: 52, hst_rate: 13, gst_amount: 5, gst_rate: 0.05, pst_amount: 0, pst_rate: 7, qst_amount: null, qst_rate: null } as unknown as InvoiceDetail['invoice'];
  assert.deepEqual(invoiceTaxLines(invoice), [{ label: 'GST 5%', amount: 5 }, { label: 'HST 13%', amount: 52 }]);
});

function client(handler: (path: string, body: Record<string, unknown>) => Response | Promise<Response>, accountType: SavedSession['accountType'] = 'customer') {
  let saved: SavedSession | null = { refreshToken: 'refresh-1', accountType };
  let expired = 0;
  const api = new ApiClient({ baseUrl: 'https://staging.example.com',
    storage: { read: async () => saved, write: async value => { saved = value; }, clear: async () => { saved = null; } },
    fetcher: (async (url, init) => handler(String(url).replace('https://staging.example.com', ''), JSON.parse(String(init?.body ?? '{}')))) as typeof fetch,
    onExpired: () => { expired++; },
  });
  return { api, saved: () => saved, expired: () => expired };
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const tokens = (n: number) => ({ ok: true, access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 900, account_type: 'customer' });

test('dealership switch sends the refresh token once and stores the new pair', async () => {
  const calls: string[] = [];
  const f = client((path, body) => {
    calls.push(path);
    if (path === '/api/mobile/auth/refresh') return json(tokens(1));
    if (path === '/api/mobile/auth/switch-organization') { assert.equal(body.refresh_token, 'refresh-1'); assert.equal(body.organization_id, 'ORG-2'); return json(tokens(2)); }
    return json({ ok: true });
  });
  await f.api.restore();
  await f.api.switchOrganization('ORG-2');
  assert.deepEqual(calls, ['/api/mobile/auth/refresh', '/api/mobile/auth/switch-organization']);
  assert.equal(f.saved()?.refreshToken, 'refresh-2');
});

test('dealership switch: refused keeps the session, lost answer is reported as unknown, non-customers never send', async () => {
  const refused = client(path => path === '/api/mobile/auth/refresh' ? json(tokens(1)) : json({ ok: false, error: 'Organization not accessible.' }, 403));
  await refused.api.restore();
  await assert.rejects(refused.api.switchOrganization('ORG-X'), (e: unknown) => e instanceof ApiError && e.status === 403);
  assert.equal(refused.saved()?.refreshToken, 'refresh-1'); assert.equal(refused.expired(), 0);

  const lost = client(path => { if (path === '/api/mobile/auth/refresh') return json(tokens(1)); throw new TypeError('Network request failed'); });
  await lost.api.restore();
  await assert.rejects(lost.api.switchOrganization('ORG-2'), MutationOutcomeUnknown);

  const ended = client(path => path === '/api/mobile/auth/refresh' ? json(tokens(1)) : json({ ok: false, error: 'Refresh session was already used.' }, 401));
  await ended.api.restore();
  await assert.rejects(ended.api.switchOrganization('ORG-2'));
  assert.equal(ended.saved(), null); assert.equal(ended.expired(), 1);

  let sent = 0;
  const carrier = client(path => { if (path !== '/api/mobile/auth/refresh') sent++; return json({ ...tokens(1), account_type: 'carrier' }); }, 'carrier');
  await carrier.api.restore();
  await assert.rejects(carrier.api.switchOrganization('ORG-2'), /Only customer/);
  assert.equal(sent, 0);
});
