import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changedPrices, canChooseCarrier, convertProblem, exceptionTextProblem, manualRateBody, quoteActions, quoteNextStep, quotePriceProblems, quotesQuery,
  rateForVehicle, rateTotal, stageCount, visibleRates, waitingOnPrice, type QuoteVehicle, type RateQuote,
  canDeleteQuote, canEditLane, canEditVehicles, cleanVin, draftFromVehicle, emptyNewQuote, emptyQuoteVehicle, laneBody, newQuoteBody, newQuoteProblems,
  quoteAttachmentFilePath, quoteAttachmentPath, vehicleBody, vehicleChanges, vinProblem, visibleNotes, type NewQuoteForm,
} from '../src/api/staff-quotes';

const MANAGE = ['inquiries.view', 'inquiries.manage'];
const vehicle = (id: string, type: string, price: number | null, vin: string | null = null): QuoteVehicle =>
  ({ id, vehicle_type: type, year: '2024', make: 'Honda', model: 'Civic', vin, quoted_price: price });
const rate = (id: string, carrier: string, rates: Record<string, number | null>, selected = false): RateQuote =>
  ({ id, carrier_id: carrier, carrier_name: carrier, selected, received_via: 'manual', notes: null, logged_at: '2026-12-10T00:00:00Z', transit_estimate: null,
    valid_until: null, fuel_included: true, ...Object.fromEntries(Object.entries(rates).map(([type, value]) => [`carrier_rate_${type}`, value])) });

test('list: the web query, open-stage count and "waiting on a price"', () => {
  const url = new URL('http://x' + quotesQuery('open', 2, ' Civic '));
  assert.equal(url.pathname, '/api/admin/inquiries');
  assert.equal(url.searchParams.get('status'), 'open'); assert.equal(url.searchParams.get('page'), '2'); assert.equal(url.searchParams.get('search'), 'Civic');
  const counts = { all: 20, new: 3, shopping: 2, quoted: 4, accepted: 1, converted: 8, declined: 2 };
  assert.equal(waitingOnPrice(counts), 5);
  assert.equal(stageCount(counts, 'open'), 10);
  assert.equal(stageCount(counts, 'converted'), 8);
});

test('the web page\'s step buttons, by status, route, hold and permission', () => {
  const q = (status: string, route_id: string | null = 'R', exception: object | null = null) => ({ status: status as never, route_id, exception: exception as never });
  assert.deepEqual(quoteActions(q('new', null), MANAGE).primary, 'build_route');
  assert.deepEqual(quoteActions(q('new'), MANAGE).primary, 'start_shopping');
  assert.deepEqual(quoteActions(q('shopping'), MANAGE), { primary: 'send_quote', secondary: ['manual_rate', 'report_exception', 'cancel'] });
  assert.deepEqual(quoteActions(q('quoted'), MANAGE), { primary: 'confirm_acceptance', secondary: ['manual_rate', 'resend_quote', 'report_exception', 'cancel'] });
  assert.equal(quoteActions(q('accepted'), MANAGE).primary, 'convert');
  assert.deepEqual(quoteActions(q('converted'), MANAGE), { primary: null, secondary: [] });
  assert.deepEqual(quoteActions(q('declined'), MANAGE), { primary: null, secondary: ['reopen'] });
  assert.deepEqual(quoteActions(q('shopping', 'R', { reason: 'x' }), MANAGE), { primary: 'resolve_exception', secondary: ['cancel'] });
  assert.deepEqual(quoteActions(q('shopping'), ['inquiries.view']), { primary: null, secondary: [] });
  assert.match(quoteNextStep({ status: 'quoted', route_id: 'R', exception: null, customer_quote_status: 'sent_to_customer' }), /Waiting for approval/);
});

test('carrier rates: per vehicle with the web fallbacks, totals, sorting and exclusions', () => {
  const r = rate('R1', 'C1', { sedan: 300, suv: 350 });
  assert.equal(rateForVehicle(r, 'sedan'), 300);
  assert.equal(rateForVehicle(r, 'small_car'), 300);
  assert.equal(rateForVehicle(r, 'hatchback'), 350);
  assert.equal(rateForVehicle(r, 'pickup'), null);
  const vehicles = [vehicle('V1', 'sedan', null), vehicle('V2', 'suv', null)];
  assert.equal(rateTotal(r, vehicles), 650);
  assert.equal(rateTotal(r, [...vehicles, vehicle('V3', 'pickup', null)]), null);
  const quote = { vehicles, excluded_carrier_ids: ['C3'], rate_quotes: [rate('R2', 'C2', { sedan: 280, suv: 330 }), r, rate('R3', 'C3', { sedan: 1, suv: 1 }), rate('R4', 'C4', { sedan: 400, suv: 400 }, true)] };
  assert.deepEqual(visibleRates(quote).map(x => x.carrier_id), ['C4', 'C2', 'C1']);
  assert.equal(canChooseCarrier({ status: 'accepted', exception: null }, MANAGE), false);
  assert.equal(canChooseCarrier({ status: 'shopping', exception: null }, MANAGE), true);
});

test('manual rate: carrier and a positive rate for every vehicle type', () => {
  assert.match(manualRateBody({ carrierId: '', rates: {}, notes: '', transit: '', choose: false }, ['sedan']).problem ?? '', /carrier/);
  assert.match(manualRateBody({ carrierId: 'C1', rates: { sedan: '300' }, notes: '', transit: '', choose: false }, ['sedan', 'suv']).problem ?? '', /every vehicle type/);
  assert.match(manualRateBody({ carrierId: 'C1', rates: { sedan: 'abc' }, notes: '', transit: '', choose: false }, ['sedan']).problem ?? '', /number/);
  assert.deepEqual(manualRateBody({ carrierId: 'C1', rates: { sedan: '$1,200.50' }, notes: ' by phone ', transit: '2 days', choose: true }, ['sedan']).body,
    { carrier_id: 'C1', received_via: 'manual', selected: true, carrier_rate_sedan: 1200.5, notes: 'by phone', transit_estimate: '2 days' });
});

test('send and convert: every vehicle priced, only changed prices saved, no repeated VIN', () => {
  const vehicles = [vehicle('V1', 'sedan', 450), vehicle('V2', 'suv', null)];
  assert.match(quotePriceProblems(vehicles, { V1: '450', V2: '' }).problem ?? '', /Honda Civic/);
  assert.match(quotePriceProblems(vehicles, { V1: '450', V2: '0' }).problem ?? '', /customer price/);
  const ok = quotePriceProblems(vehicles, { V1: '450', V2: '520' });
  assert.equal(ok.problem, null);
  assert.deepEqual(changedPrices(vehicles, ok.prices), [{ id: 'V2', amount: 520 }]);
  assert.match(convertProblem([]) ?? '', /no vehicles/);
  assert.match(convertProblem(vehicles) ?? '', /1 without a price/);
  assert.match(convertProblem([vehicle('V1', 'sedan', 1, '1HGCM82633A004352'), vehicle('V2', 'sedan', 1, '1hgcm82633a004352')]) ?? '', /same VIN/);
  assert.equal(convertProblem([vehicle('V1', 'sedan', 1, '00000000000000000'), vehicle('V2', 'sedan', 1, '00000000000000000')]), null);
  assert.equal(exceptionTextProblem(' ', false), 'Describe the exception.');
  assert.equal(exceptionTextProblem('Customer moved', true), null);
});

const VIN = '1HGCM82633A004352';
function readyForm(): NewQuoteForm {
  const form = emptyNewQuote();
  form.customerId = 'C1';
  form.pickup = { address: '1 Example St', city: 'Toronto', province: 'ON' };
  form.delivery = { address: '2 Sample Rd', city: 'Ottawa', province: 'ON' };
  form.vehicles = [{ ...emptyQuoteVehicle(), vin: VIN, year: '2024', make: 'Honda', model: 'Civic', release: 'not_required' }];
  return form;
}

test('new quote: the web form\'s required fields, VIN rules, release per car and the body sent', () => {
  assert.deepEqual(newQuoteProblems(readyForm(), '2026-12-11'), []);
  const empty = newQuoteProblems(emptyNewQuote(), '2026-12-11');
  assert.ok(empty.includes('Choose the customer.')); assert.ok(empty.includes('Enter the pickup address.')); assert.ok(empty.includes('Enter the delivery address.'));
  const past = { ...readyForm(), date: '2026-12-10' };
  assert.ok(newQuoteProblems(past, '2026-12-11').includes('Pickup date cannot be in the past.'));
  const twice = readyForm(); twice.vehicles = [twice.vehicles[0], { ...twice.vehicles[0], key: 'x' }];
  assert.ok(newQuoteProblems(twice, '2026-12-11').some(p => /same VIN/.test(p)));
  const noRelease = readyForm(); noRelease.vehicles[0].release = null;
  assert.ok(newQuoteProblems(noRelease, '2026-12-11').some(p => /release form/.test(p)));
  const attached = readyForm(); attached.vehicles[0] = { ...attached.vehicles[0], release: 'attach', releaseName: 'release.pdf' };
  assert.deepEqual(newQuoteProblems(attached, '2026-12-11'), []);
  assert.equal(vinProblem('', true), 'VIN is required.'); assert.equal(vinProblem('', false), null);
  assert.match(vinProblem('1HGCM82633A00435', true) ?? '', /17 characters/);
  assert.match(vinProblem('1HGCM82633A00435O', true) ?? '', /I, O or Q/);
  assert.equal(cleanVin(' 1hg-cm8 2633a004352 '), VIN);
  const body = newQuoteBody({ ...readyForm(), note: '  call first ' });
  assert.equal(body.customer_id, 'C1'); assert.equal(body.preferred_date, null); assert.equal(body.admin_notes, 'call first');
  assert.deepEqual(body.vehicles[0], { vehicle_type: 'sedan', year: '2024', make: 'Honda', model: 'Civic', vin: VIN, condition: 'running', transport_type: 'open', release_not_required: true });
});

test('editing a quote: only changed vehicle fields, lane body, who may edit or delete', () => {
  const original: QuoteVehicle = { id: 'V1', vehicle_type: 'sedan', year: '2024', make: 'Honda', model: 'Civic', vin: null, condition: 'running', transport_type: 'open', quoted_price: 450 };
  assert.equal(vehicleChanges(original, draftFromVehicle(original)), null);
  assert.deepEqual(vehicleChanges(original, { ...draftFromVehicle(original), type: 'suv', vin: VIN }), { vehicle_type: 'suv', vin: VIN });
  assert.equal(vehicleBody({ ...emptyQuoteVehicle(), year: '2020', make: 'A', model: 'B' }).vin, null);
  assert.deepEqual(laneBody({ address: ' 1 St ', city: 'Toronto', province: 'ON' }, { address: '2 Rd', city: 'Ottawa', province: 'ON' }),
    { pickup_address: '1 St', pickup_city: 'Toronto', pickup_province: 'ON', pickup_lat: null, pickup_lng: null,
      delivery_address: '2 Rd', delivery_city: 'Ottawa', delivery_province: 'ON', delivery_lat: null, delivery_lng: null });
  assert.equal(canEditVehicles({ status: 'quoted' }, MANAGE), true); assert.equal(canEditVehicles({ status: 'converted' }, MANAGE), false);
  assert.equal(canEditLane({ status: 'converted' }, MANAGE), true); assert.equal(canEditLane({ status: 'declined' }, MANAGE), false);
  assert.equal(canDeleteQuote({ status: 'declined' }, MANAGE), true); assert.equal(canDeleteQuote({ status: 'converted' }, MANAGE), false);
  assert.equal(canDeleteQuote({ status: 'new' }, ['inquiries.view']), false);
});

test('notes and files: file entries hidden from notes, only safe attachment ids in paths', () => {
  const notes = [{ id: 'N1', content: 'Call first', author: 'Sam', pinned: false, created_at: '' }, { id: 'N2', content: '[[ATTACHMENT]]{}', author: 'System', pinned: false, created_at: '' }];
  assert.deepEqual(visibleNotes(notes).map(n => n.id), ['N1']);
  assert.equal(quoteAttachmentFilePath('Q 1', 'document:12'), '/api/admin/inquiries/Q%201/attachments/document%3A12/file');
  assert.equal(quoteAttachmentPath('Q1', 'NOTE-1765400000000'), '/api/admin/inquiries/Q1/attachments/NOTE-1765400000000');
  assert.throws(() => quoteAttachmentPath('Q1', '../../etc'));
  assert.throws(() => quoteAttachmentPath('Q1', 'document:x'));
});

test('release form read: fills only what is empty, offers a different pickup, flags a doubtful VIN', async () => {
  const { applyReleaseRead, releasePickup, releaseVinNote, emptyNewQuote: blank } = await import('../src/api/staff-quotes');
  const read = { vin: '1hgcm82633a004352', vin_unclear: false, vin_check_digit_ok: true, vin_corrected: false, year: '2003', make: 'Honda', model: 'Accord',
    pickup_name: 'Sample Auction', pickup_address: '10 Example Rd', pickup_city: 'Milton', pickup_province: 'on', pickup_postal_code: 'L9T 1A1' };
  assert.deepEqual(releasePickup(read), { address: '10 Example Rd, Milton, ON L9T 1A1', city: 'Milton', province: 'ON' });
  assert.equal(releasePickup({ ...read, pickup_province: 'NY' })!.province, '');
  assert.equal(releasePickup({ pickup_address: null, pickup_city: null }), null);

  const form = blank(); const key = form.vehicles[0].key;
  const filled = applyReleaseRead(form, key, read);
  assert.equal(filled.form.vehicles[0].vin, '1HGCM82633A004352'); assert.equal(filled.form.vehicles[0].make, 'Honda'); assert.equal(filled.form.vehicles[0].year, '2003');
  assert.equal(filled.form.pickup.city, 'Milton'); assert.equal(filled.form.pickup.province, 'ON'); assert.equal(filled.pickupOffer, null);

  const typed = { ...form, pickup: { address: '5 Other St, Toronto', city: 'Toronto', province: 'ON' }, vehicles: [{ ...form.vehicles[0], vin: 'JH4KA8260MC000000', make: 'Acura' }] };
  const kept = applyReleaseRead(typed, key, read);
  assert.equal(kept.form.vehicles[0].vin, 'JH4KA8260MC000000'); assert.equal(kept.form.vehicles[0].make, 'Acura'); assert.equal(kept.form.pickup.city, 'Toronto');
  assert.equal(kept.pickupOffer!.city, 'Milton');
  assert.equal(applyReleaseRead(typed, 'other-key', read).form.vehicles[0].vin, 'JH4KA8260MC000000');

  assert.equal(releaseVinNote(read), null);
  assert.ok(releaseVinNote({ ...read, vin: null })); assert.ok(releaseVinNote({ ...read, vin_check_digit_ok: false }));
  assert.ok(releaseVinNote({ ...read, vin_corrected: true })); assert.ok(releaseVinNote({ ...read, vin_unclear: true }));
});
