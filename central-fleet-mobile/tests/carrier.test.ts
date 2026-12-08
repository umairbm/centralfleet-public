import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildQuote, draftFrom, emptyQuote, inquiryLane, parseAmount, requestBucket, requestedTypes, transitError, vehicleLines } from '../src/features/carrier/quote';
import { ageLabel, minutesSince, trackingHealth } from '../src/features/carrier/tracking';
import { toggleCity, toggleProvince, toggleZone } from '../src/features/carrier/coverage';
import { projector, regionFor, validPoint } from '../src/components/map/model';
import { issueHoldsLoad, laneName } from '../src/api/carrier';

test('amounts accept common Canadian formats and reject nonsense', () => {
  assert.equal(parseAmount('1250'), 1250); assert.equal(parseAmount('$1,250.50'), 1250.5); assert.equal(parseAmount('1 250,50'), 1250.5);
  for (const bad of ['', '0', '-5', 'abc', '12.345', '100000']) assert.equal(parseAmount(bad), null, bad);
});
test('transit days follow the server range, with ranges allowed', () => {
  assert.equal(transitError('', false), null); assert.match(transitError('', true)!, /required/);
  for (const ok of ['3', '3 days', '4-5', '365']) assert.equal(transitError(ok, true), null, ok);
  for (const bad of ['0', '366', '5-4', 'soon']) assert.ok(transitError(bad, true), bad);
});
test('quotes need one priced vehicle and never carry a customer price', () => {
  const today = '2026-12-03';
  assert.match((buildQuote(emptyQuote(), { types: ['sedan'], requireTransit: false, today }) as { error: string }).error, /at least one/);
  const draft = { ...emptyQuote(), rates: { sedan: '420', suv: 'x' }, na: { pickup: true }, transit: '2 days', contractEnd: '2027-01-31', fuelIncluded: false, fuelPercent: '8,5' };
  assert.match((buildQuote(draft, { types: ['sedan', 'suv'], requireTransit: false, today }) as { error: string }).error, /SUV/);
  const result = buildQuote({ ...draft, rates: { sedan: '420' } }, { types: ['sedan', 'suv', 'pickup'], requireTransit: true, today });
  assert.ok('body' in result);
  assert.deepEqual(result.body.rates, { sedan: { carrier_rate: 420, customer_rate: null }, pickup: { carrier_rate: null, customer_rate: null, na: true } });
  assert.equal(result.body.transit_estimate, '2'); assert.equal(result.body.fuel_surcharge_percent, 8.5);
  assert.match((buildQuote({ ...draft, rates: { sedan: '420' }, contractEnd: '2026-12-01' }, { types: ['sedan'], requireTransit: false, today }) as { error: string }).error, /today or later/);
});
test('requests sort into waiting, answered and closed, and earlier answers refill the form', () => {
  assert.equal(requestBucket({ status: 'sent', closed_outcome: null }), 'waiting');
  assert.equal(requestBucket({ status: 'viewed', closed_outcome: null }), 'waiting');
  assert.equal(requestBucket({ status: 'replied', closed_outcome: null }), 'answered');
  assert.equal(requestBucket({ status: 'replied', closed_outcome: 'booked' }), 'closed');
  assert.equal(requestBucket({ status: 'cancelled', closed_outcome: null }), 'closed');
  // Same rules as the web carrier portal (carrier-route-requests.ts rateTypes / ROUTE_SOURCING_VEHICLE_TYPES).
  const all = ['sedan', 'suv', 'pickup', 'van', 'motorcycle', 'oversized', 'inoperable', 'other'];
  assert.deepEqual(requestedTypes({ requested_rates: { suv: null, sedan: null }, inquiry_id: null, inquiry_vehicles: undefined }), all, 'lane request: every type');
  const vehicle = (vehicle_type: string) => ({ vehicle_type, year: '2024', make: 'Honda', model: 'Civic', condition: 'running', transport_type: 'open' });
  assert.deepEqual(requestedTypes({ requested_rates: null, inquiry_id: 'INQ-1', inquiry_vehicles: [vehicle('pickup'), vehicle('sedan'), vehicle('pickup')] }), ['sedan', 'pickup'], 'booking: its vehicle types, web order');
  assert.deepEqual(requestedTypes({ requested_rates: null, inquiry_id: 'INQ-1', inquiry_vehicles: [vehicle('hatchback')] }), ['sedan'], 'hatchback is not on the carrier list');
  assert.deepEqual(requestedTypes({ requested_rates: { van: { carrier_rate: null }, suv: null }, inquiry_id: 'INQ-1', inquiry_vehicles: [] }), ['van'], 'booking without vehicles: requested types with a value');
  assert.deepEqual(requestedTypes({ requested_rates: null, inquiry_id: null, inquiry_vehicles: [vehicle('van')] }), ['van'], 'vehicles alone make it a booking');
  assert.deepEqual(vehicleLines({ requested_rates: null, inquiry_id: 'INQ-1', inquiry_vehicles: [vehicle('suv'), { bad: true }, 'x'] }), ['2024 Honda Civic — SUV, open, running']);
  const draft = draftFrom({ reply_rates: { sedan: { carrier_rate: 420 }, van: { carrier_rate: null, na: true } }, reply_notes: 'n', reply_transit: 2, contract_end_date: '2027-03-01T00:00:00Z' });
  assert.equal(draft.rates.sedan, '420'); assert.equal(draft.na.van, true); assert.equal(draft.transit, '2'); assert.equal(draft.contractEnd, '2027-03-01');
});
test('tracking health warns about stale positions and low batteries', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const base = { active: true, configured: true, tag: { id: 't', code: 'CF-1', status: 'on_order', label: null, attached_at: null }, error: null };
  assert.equal(trackingHealth({ ...base, device: { lat: 1, lon: 1, loc_time_iso: at(5), battery_percent: 80 } }, undefined, now).tone, 'success');
  assert.equal(trackingHealth({ ...base, device: { lat: 1, lon: 1, loc_time_iso: at(200), battery_percent: 80 } }, undefined, now).title, 'Position is out of date');
  assert.equal(trackingHealth({ ...base, device: { lat: 1, lon: 1, loc_time_iso: at(5), battery_percent: 12 } }, undefined, now).title, 'Tag battery is low');
  assert.equal(trackingHealth({ ...base, active: false, device: null }, undefined, now).title, 'Tracking paused');
  assert.equal(trackingHealth({ ...base, configured: false, device: null }, undefined, now).tone, 'neutral');
  assert.equal(minutesSince('2026-12-03T13:00:00Z', now), 0, 'future positions are not negative');
  assert.equal(ageLabel(null), 'No position yet'); assert.equal(ageLabel(90), '1 h ago'); assert.equal(ageLabel(3000), '2 days ago');
});
test('coverage edits match the server rules', () => {
  const zone = { id: 'Z', province: 'QC', cities: [{ key: 'a', city: 'A', province: 'QC' }, { key: 'b', city: 'B', province: 'QC' }] };
  let areas = toggleZone([], zone);
  assert.deepEqual(areas, [{ zone_id: 'Z', country: 'CA', province: 'QC', excluded_city_keys: [] }]);
  areas = toggleCity(areas, zone, 'a'); assert.deepEqual(areas[0].excluded_city_keys, ['a']);
  assert.deepEqual(toggleCity(areas, zone, 'b'), [], 'unticking every city removes the zone');
  areas = toggleProvince(areas, 'US', 'NY'); assert.equal(areas.length, 2);
  assert.equal(toggleProvince(areas, 'US', 'NY').length, 1);
});
test('map helpers ignore bad coordinates and keep every point inside the preview', () => {
  assert.equal(validPoint(0, 0), null); assert.equal(validPoint(91, 0), null); assert.equal(validPoint(Number.NaN, 1), null);
  const points = [{ latitude: 43.65, longitude: -79.38 }, { latitude: 45.5, longitude: -73.57 }];
  assert.ok(regionFor(points)!.longitudeDelta > 5.8);
  const project = projector(points, 300, 200)!;
  for (const point of points) { const p = project(point); assert.ok(p.x >= 0 && p.x <= 300 && p.y >= 0 && p.y <= 200); }
  assert.ok(project(points[1]).x > project(points[0]).x && project(points[1]).y < project(points[0]).y, 'east is right, north is up');
});
test('issue types that stop a load match the server', () => {
  assert.ok(issueHoldsLoad('carrier_cancelled') && issueHoldsLoad('delivery_refused') && !issueHoldsLoad('delivery_delayed'));
  assert.equal(laneName({ origin_city: 'Toronto', origin_province: 'ON', destination_city: 'Halifax', destination_province: 'NS' }), 'Toronto, ON → Halifax, NS');
});

test('inquiry lane shows cities only and tolerates any server shape', () => {
  const location = { pickup_address: '1 Example St', pickup_city: 'Toronto', pickup_province: 'ON', delivery_address: '2 Example Rd', delivery_city: 'Ottawa', delivery_province: 'ON' };
  assert.equal(inquiryLane(location), 'Toronto, ON → Ottawa, ON');
  assert.ok(!inquiryLane(location)!.includes('Example'));
  assert.equal(inquiryLane({ pickup_city: 'Laval', delivery_city: '' }), 'Laval → ?');
  assert.equal(inquiryLane(null), null);
  assert.equal(inquiryLane('Toronto'), null);
  assert.equal(inquiryLane({}), null);
});
