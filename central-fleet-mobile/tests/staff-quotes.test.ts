import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changedPrices, canChooseCarrier, convertProblem, exceptionTextProblem, manualRateBody, quoteActions, quoteNextStep, quotePriceProblems, quotesQuery,
  rateForVehicle, rateTotal, stageCount, visibleRates, waitingOnPrice, type QuoteVehicle, type RateQuote,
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
