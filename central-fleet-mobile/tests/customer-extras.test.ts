import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressErrors, addressFromLocation, addressPayload, emptyAddress } from '../src/features/customer/addresses';
import { cardAmountProblem, cardTotals, safeCheckoutUrl } from '../src/features/customer/card-payment';
import { otherDocuments, releaseRows, releaseStatus } from '../src/features/customer/quote-documents';
import { fleetForm, fleetPayload, toggleItem } from '../src/features/carrier/coverage';
import { customerTrackingHealth } from '../src/features/carrier/tracking';

test('saved address: server rules, cleaned payload, optional contact', () => {
  const form = { ...emptyAddress(), name: ' Main lot ', address: '1 Lot Rd', city: 'Barrie', postalCode: 'l4m1a1' };
  assert.deepEqual(addressErrors(form), {});
  assert.ok(addressErrors(emptyAddress()).name && addressErrors(emptyAddress()).postalCode);
  assert.ok(addressErrors({ ...form, contactPhone: '555' }).contactPhone);
  assert.ok(addressErrors({ ...form, province: 'XX' }).province);
  const body = addressPayload({ ...form, contactPhone: '(705) 555-0199' }, 'ORG-1');
  assert.deepEqual(body, { organization_id: 'ORG-1', name: 'Main lot', address: '1 Lot Rd', city: 'Barrie', province: 'ON', postal_code: 'L4M 1A1',
    contact_name: null, contact_phone: '7055550199', is_default: false });
  const back = addressFromLocation({ id: 'L', organization_id: 'ORG-1', name: 'A', address: 'B', city: 'C', province: 'QC', postal_code: 'H2X 1Y4', contact_name: null, contact_phone: '514-555-0100', is_default: true });
  assert.equal(back.contactPhone, '5145550100'); assert.equal(back.isDefault, true);
});

test('card payment preview: fee like the server, limits, and only Stripe or our own pay page', () => {
  const invoices = [{ id: 'A', total: 465.45 }, { id: 'B', total: 100 }];
  assert.deepEqual(cardTotals(invoices, new Set(['A', 'B']), 3.6), { subtotal: 565.45, fee: 20.36, total: 585.81 });
  assert.deepEqual(cardTotals(invoices, new Set(), 3.6), { subtotal: 0, fee: 0, total: 0 });
  assert.match(cardAmountProblem(0)!, /Choose/); assert.match(cardAmountProblem(0.5)!, /too small/); assert.equal(cardAmountProblem(10), null);
  assert.equal(safeCheckoutUrl('https://checkout.stripe.com/c/pay/cs_test_1', null), true);
  assert.equal(safeCheckoutUrl('http://127.0.0.1:3040/pay/tok?simulate=1', '127.0.0.1:3040'), true);
  assert.equal(safeCheckoutUrl('https://evil.example/pay/tok', '127.0.0.1:3040'), false);
  assert.equal(safeCheckoutUrl('http://127.0.0.1:3040/portal', '127.0.0.1:3040'), false);
  assert.equal(safeCheckoutUrl('javascript:alert(1)', '127.0.0.1:3040'), false);
});

test('quote release rows: own release, whole-quote release, not required, missing', () => {
  const doc = (id: number, vin: string | null, type = 'vehicle_release') => ({ id, document_type: type, filename: 'f.pdf', file_url: '/uploads/quotes/Q/f.pdf', uploaded_at: '2026-12-07T10:00:00Z', vehicle_vin: vin });
  const vehicles = [
    { vin: 'VIN00000000000001', year: '2021', make: 'Honda', model: 'Civic', release_not_required: false },
    { vin: 'VIN00000000000002', year: '2022', make: 'Kia', model: 'Soul', release_not_required: true },
  ];
  const own = releaseRows(vehicles, [doc(1, 'VIN00000000000001'), doc(2, null, 'bol')]);
  assert.equal(own[0].document?.id, 1); assert.equal(releaseStatus(own[0]).label, 'Release form attached');
  assert.equal(own[1].document, null); assert.equal(releaseStatus(own[1]).label, 'Not required');
  const whole = releaseRows(vehicles, [doc(3, null)]);
  assert.equal(whole[1].document?.id, 3); assert.equal(whole[1].coversAll, true);
  assert.equal(releaseStatus(releaseRows([{ ...vehicles[0] }], [])[0]).tone, 'warning');
  assert.equal(releaseRows([], [doc(4, null)])[0].document?.id, 4);
  assert.deepEqual(otherDocuments([doc(1, 'X'), doc(2, null, 'bol')]).map(d => d.id), [2]);
});

test('fleet profile: complete form, unknown web values kept, trimmed payload', () => {
  const form = fleetForm({ equipment: ['Open', 'Lowboy'], vehicle_types: undefined, services: ['EV'], preferred_routes: ' ON ↔ QC ' });
  assert.deepEqual(form, { equipment: ['Open', 'Lowboy'], vehicle_types: [], services: ['EV'], preferred_routes: ' ON ↔ QC ', blackout_notes: '' });
  assert.deepEqual(toggleItem(['Open'], 'Open'), []); assert.deepEqual(toggleItem([], 'Open'), ['Open']);
  assert.deepEqual(fleetPayload(form), { action: 'fleet', equipment: ['Open', 'Lowboy'], vehicle_types: [], services: ['EV'], preferred_routes: 'ON ↔ QC', blackout_notes: '' });
});

test('customer tracking wording: off, starting, live, delayed, delivered', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const base = { live_tracking_enabled: true, active: true, configured: true, order: { status: 'in_transit' }, device: { lat: 43, lon: -79, loc_time_iso: '2026-12-07T11:50:00Z' } };
  assert.equal(customerTrackingHealth(base, undefined, now).title, 'On the way');
  assert.equal(customerTrackingHealth({ ...base, device: { ...base.device, loc_time_iso: '2026-12-07T08:00:00Z' } }, undefined, now).title, 'Position delayed');
  assert.equal(customerTrackingHealth({ ...base, active: false, device: null }, undefined, now).title, 'Tracking starts soon');
  assert.equal(customerTrackingHealth({ ...base, live_tracking_enabled: false }, undefined, now).title, 'Live tracking is not on for this order');
  assert.equal(customerTrackingHealth({ ...base, order: { status: 'delivered' } }, undefined, now).title, 'Trip complete');
});
