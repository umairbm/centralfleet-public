// Real HTTP checks for the carrier modules (feature switches, map, requests, rates, documents,
// profile, coverage, issues, payments, VIN, tracking). Isolated local backend and synthetic database only.
// Usage: npm run backend:serve (another terminal), then npm run test:carrier:local
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const state = JSON.parse(readFileSync(resolve(mobile, '.local/backend.json'), 'utf8'));
const url = new URL(state.databaseUrl);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.port === '55432' && /^\/central_fleet_mobile_[a-f0-9]{12}$/.test(url.pathname), 'Only the isolated synthetic local database is allowed.');
const require = createRequire(resolve(mobile, '../central-fleet-backend-mobile/package.json'));
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
const base = 'http://127.0.0.1:3040';
assert.ok(!base.includes('centralfleet.ca'));
const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
let token = '';
let passwordChanged = false;
async function request(path, { method = 'GET', body, form, headers = {} } = {}) {
  const response = await fetch(base + path, { method, redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : form ? { body: form } : {}),
  });
  const type = response.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await response.json().catch(() => null) : new Uint8Array(await response.arrayBuffer());
  return { status: response.status, data };
}
const run = Date.now().toString(36).slice(-6).toUpperCase();
const id = prefix => `MOB-${prefix}-${run}`;

try {
  const attestation = await request('/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') } });
  assert.equal(attestation.status, 200, 'Start npm run backend:serve first'); assert.equal(attestation.data.database, url.pathname.slice(1));
  pass('HTTP backend attests to the isolated local Docker database');

  // Synthetic fixtures, unique per run, in the attested database only.
  const routeA = id('RA'), routeB = id('RB'), batchId = id('B'), requestId = id('RSR');
  const route = (rid, from, to) => ({ id: rid, name: `${from[0]} to ${to[0]} (synthetic)`, originCity: from[0], originProvince: from[1], originLat: from[2], originLng: from[3], originRadiusKm: 50,
    destinationCity: to[0], destinationProvince: to[1], destinationLat: to[2], destinationLng: to[3], destinationRadiusKm: 50, status: 'active' });
  await db.route.create({ data: route(routeA, ['Toronto', 'ON', 43.65, -79.38], ['Halifax', 'NS', 44.65, -63.57]) });
  await db.route.create({ data: route(routeB, ['Ottawa', 'ON', 45.42, -75.7], ['Kingston', 'ON', 44.23, -76.49]) });
  await db.batch.create({ data: { id: batchId, routeId: routeA, status: 'offered', offeredToCarrierId: 'MOB-CARRIER', offeredAt: new Date(), carrierPayTarget: 1450 } });
  await db.routeRateSourcingRequest.create({ data: { id: requestId, routeId: routeA, carrierId: 'MOB-CARRIER', status: 'sent', requestedRates: { sedan: null, suv: null }, tokenHash: randomBytes(32).toString('hex') } });
  await db.order.updateMany({ where: { id: { startsWith: 'MOB-LOAD-' } }, data: { carrierId: 'MOB-CARRIER', status: 'dispatched', liveTrackingEnabled: false } });
  await db.order.update({ where: { id: 'MOB-LOAD-001' }, data: { pickupLat: 43.6532, pickupLng: -79.3832, deliveryLat: 45.5019, deliveryLng: -73.5674 } });

  const login = await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } });
  assert.equal(login.status, 200); token = login.data.access_token;

  const me = await request('/api/mobile/v1/me');
  assert.equal(me.status, 200); assert.equal(me.data.carrier.id, 'MOB-CARRIER'); assert.equal(me.data.features.live_tracking, false);
  pass('Startup request returns the carrier and the server tracking switch (off, like the web portal)');

  const map = await request('/api/mobile/v1/map');
  assert.equal(map.status, 200); assert.ok(map.data.loads.length > 0 && map.data.loads.length <= 100);
  const owned = new Set((await db.order.findMany({ where: { carrierId: 'MOB-CARRIER' }, select: { id: true } })).map(row => row.id));
  assert.ok(map.data.loads.every(load => owned.has(load.id) && !['delivered', 'cancelled'].includes(load.status)));
  const placed = map.data.loads.find(load => load.id === 'MOB-LOAD-001');
  assert.equal(typeof placed.pickup_lat, 'number'); assert.equal(placed.delivery_lng, -73.5674);
  pass('Fleet map: one bounded request, own active loads only, saved coordinates as numbers');

  const raced = await Promise.all([request(`/api/carriers/rate-requests/${batchId}/accept`, { method: 'POST' }), request(`/api/carriers/rate-requests/${batchId}/decline`, { method: 'POST' })]);
  assert.deepEqual(raced.map(result => result.status).filter(status => status === 200).length, 1, 'exactly one decision wins: ' + raced.map(r => r.status));
  assert.ok(raced.every(result => [200, 404, 409].includes(result.status)));
  const batch = await db.batch.findUnique({ where: { id: batchId } });
  assert.equal(batch.status, raced[0].status === 200 ? 'awarded' : 'draft');
  pass('Concurrent accept and decline on one offer: exactly one decision is applied');

  let requests = await request('/api/carriers/rate-requests');
  assert.equal(requests.status, 200); assert.equal(requests.data.route_requests.find(item => item.id === requestId).status, 'sent');
  const badQuote = await request(`/api/carriers/rate-requests/${requestId}/submit-route-quote`, { method: 'POST', body: { rates: { sedan: { carrier_rate: -5, customer_rate: null } } } });
  assert.equal(badQuote.status, 400);
  const quote = await request(`/api/carriers/rate-requests/${requestId}/submit-route-quote`, { method: 'POST',
    body: { rates: { sedan: { carrier_rate: 900, customer_rate: 5000 }, suv: { carrier_rate: null, customer_rate: null, na: true } }, notes: 'Synthetic quote', transit_estimate: '3', fuel_included: true, fuel_surcharge_percent: null } });
  assert.equal(quote.status, 200, JSON.stringify(quote.data));
  requests = await request('/api/carriers/rate-requests');
  const answered = requests.data.route_requests.find(item => item.id === requestId);
  assert.equal(answered.status, 'replied'); assert.equal(answered.reply_rates.sedan.carrier_rate, 900);
  assert.ok(!JSON.stringify(answered).includes('5000'), 'a customer price is never stored from the carrier or shown back');
  pass('Route quote: invalid rates rejected; valid quote saved; customer price ignored');

  const lane = await request(`/api/carriers/rates/lane/${routeB}/submit`, { method: 'POST', body: { rates: { sedan: { carrier_rate: 410, customer_rate: null } }, notes: null, contract_end_date: null, transit_estimate: null, fuel_included: true, fuel_surcharge_percent: null } });
  assert.equal(lane.status, 200, JSON.stringify(lane.data));
  let current = await request('/api/carriers/rates/current?pageSize=100&q=Kingston');
  assert.ok(current.data.lanes.some(item => item.route_id === routeB && item.rates.sedan === 410));
  assert.equal((await request('/api/carriers/rates/summary')).status, 200);
  assert.equal((await request(`/api/carriers/rates/lane/${routeB}/unavailable`, { method: 'POST' })).status, 200);
  current = await request('/api/carriers/rates/declined?pageSize=100&q=Kingston');
  assert.ok(current.data.lanes.some(item => item.route_id === routeB));
  assert.equal((await request('/api/carriers/rates/catalog?q=Halifax')).status, 200);
  pass('My rates: add a route with a price, list it, mark it unavailable; catalogue search works');

  assert.equal((await request('/api/carriers/loads/MOB-LOAD-002/issues', { method: 'POST', body: { type: 'not_a_type' } })).status, 400);
  const issue = await request('/api/carriers/loads/MOB-LOAD-002/issues', { method: 'POST', body: { type: 'delivery_delayed', description: 'Synthetic: traffic on 401' } });
  assert.equal(issue.status, 200); assert.equal(issue.data.on_hold, false);
  assert.equal((await db.order.findUnique({ where: { id: 'MOB-LOAD-002' } })).status, 'dispatched');
  assert.equal((await request('/api/carriers/loads/MOB-OTHER-LOAD/issues', { method: 'POST', body: { type: 'other' } })).status, 404);
  pass('Report a problem: validated type, logged without holding the load, other loads refused');

  const insurance = new FormData(); insurance.append('document_type', 'insurance_cert'); insurance.append('file', new Blob([Buffer.from('%PDF-1.4\n%synthetic\n')], { type: 'application/pdf' }), 'synthetic.pdf');
  assert.equal((await request('/api/carriers/documents', { method: 'POST', form: insurance })).status, 400, 'insurance needs an expiry');
  const bytes = Buffer.from('%PDF-1.4\n% synthetic carrier document ' + run + '\n');
  const form = new FormData(); form.append('document_type', 'other'); form.append('file', new Blob([bytes], { type: 'application/pdf' }), 'synthetic-' + run + '.pdf');
  const uploaded = await request('/api/carriers/documents', { method: 'POST', form });
  assert.equal(uploaded.status, 200, JSON.stringify(uploaded.data)); const docId = uploaded.data.document.id;
  assert.ok((await request('/api/carriers/documents')).data.documents.some(doc => doc.id === docId));
  const file = await request(`/api/carriers/documents/${docId}/file`);
  assert.equal(file.status, 200); assert.deepEqual(Buffer.from(file.data), bytes);
  assert.equal((await request(`/api/carriers/documents/${docId}`, { method: 'DELETE' })).status, 200);
  assert.ok(!(await request('/api/carriers/documents')).data.documents.some(doc => doc.id === docId));
  pass('Company documents: expiry enforced for insurance; upload, list, authenticated download and delete');

  const profile = await request('/api/carriers/profile'); assert.equal(profile.status, 200); assert.equal(profile.data.carrier.id, 'MOB-CARRIER');
  assert.equal((await request('/api/carriers/profile', { method: 'PATCH', body: { action: 'notifications', rate_requests: false } })).status, 200);
  assert.equal((await request('/api/carriers/profile')).data.notification_prefs.rate_requests, false);
  await request('/api/carriers/profile', { method: 'PATCH', body: { action: 'notifications', rate_requests: true } });
  assert.equal((await request('/api/carriers/profile', { method: 'PATCH', body: { action: 'password', current_password: 'wrong-password', new_password: 'another-password' } })).status, 400);
  assert.equal((await request('/api/carriers/preferences', { method: 'PATCH', body: { language: 'fr' } })).status, 200);
  assert.equal((await request('/api/carriers/preferences')).data.language, 'fr');
  await request('/api/carriers/preferences', { method: 'PATCH', body: { language: 'en' } });
  pass('Profile: notification switches and language save; a wrong current password is refused');

  // Fleet profile from the app: the whole profile is saved, admin notes on the carrier are kept, then put back.
  const notesBefore = (await db.carrier.findUniqueOrThrow({ where: { id: 'MOB-CARRIER' }, select: { notes: true } })).notes;
  const fleet = { action: 'fleet', equipment: ['Open', 'Enclosed'], vehicle_types: ['Sedan', 'SUV'], services: ['EV'], preferred_routes: 'Toronto ↔ Montréal ' + run, blackout_notes: '' };
  try {
    assert.equal((await request('/api/carriers/profile', { method: 'PATCH', body: fleet })).status, 200);
    const saved = (await request('/api/carriers/profile')).data.fleet_profile;
    assert.deepEqual(saved, { equipment: ['Open', 'Enclosed'], vehicle_types: ['Sedan', 'SUV'], services: ['EV'], preferred_routes: 'Toronto ↔ Montréal ' + run, blackout_notes: '' });
  } finally { await db.carrier.update({ where: { id: 'MOB-CARRIER' }, data: { notes: notesBefore } }); }
  pass('Fleet profile: equipment, vehicle types, services and notes save and read back');

  const before = (await request('/api/carriers/coverage')).data.coverage;
  assert.equal((await request('/api/carriers/coverage', { method: 'PUT', body: { ...before, areas: [] } })).status, 400);
  const saved = await request('/api/carriers/coverage', { method: 'PUT', body: { areas: [{ zone_id: null, country: 'CA', province: 'AB', excluded_city_keys: [] }, { zone_id: null, country: 'US', province: 'NY', excluded_city_keys: [] }], load_size: 'both', trailer_capacity: 8, truck_count: 2, transport_preference: 'open_only' } });
  assert.equal(saved.status, 200); assert.equal(saved.data.coverage.areas.length, 2); assert.equal(saved.data.coverage.trailer_capacity, 8);
  if (before.areas.length) await request('/api/carriers/coverage', { method: 'PUT', body: before });
  assert.equal((await request('/api/carrier/coverage-catalogue')).status, 200);
  pass('Coverage: at least one area required; provinces and haul details save');

  const payments = await request('/api/carriers/payments'); assert.equal(payments.status, 200); assert.ok(Array.isArray(payments.data.payments));
  // The app asks for every open payment plus the newest N others; the web (no limit) keeps the full list.
  const limited = await request('/api/carriers/payments?limit=1'); assert.equal(limited.status, 200);
  assert.equal(typeof limited.data.closed_total, 'number'); assert.ok(limited.data.closed_shown <= 1);
  assert.equal(limited.data.payments.filter(p => !['pending', 'disputed'].includes(p.status)).length, limited.data.closed_shown);
  assert.equal(payments.data.closed_total, undefined);
  assert.equal((await request('/api/carriers/loads/find-by-vin?vin=ABC')).status, 400);
  const vinOrder = await db.order.findUnique({ where: { id: 'MOB-LOAD-001' }, select: { vin: true } });
  if (vinOrder.vin && vinOrder.vin.length >= 8) {
    const found = await request('/api/carriers/loads/find-by-vin?vin=' + vinOrder.vin.slice(-8));
    assert.ok(found.data.matches.every(match => owned.has(match.id)) && found.data.matches.some(match => match.id === 'MOB-LOAD-001'));
  }
  assert.equal((await request('/api/carriers/tracking-tags?status=all')).status, 200);
  pass('Payments, VIN lookup (own loads only) and tag inventory respond');

  // With the switch off, pickup must not be blocked by an old per-load tracking flag (web parity).
  const tracked = await db.order.update({ where: { id: 'MOB-LOAD-003' }, data: { liveTrackingEnabled: true, status: 'dispatched' } });
  const pickup = await request('/api/mobile/v1/loads/MOB-LOAD-003/status', { method: 'PATCH', headers: { 'x-load-version': tracked.updatedAt.toISOString() },
    body: { status: 'in_transit', operation_id: randomUUID(), parked: true, photo_ids: [], live_tracking_enabled: false, pickup_report: { no_damage: true, odometer: 1000, odometer_unit: 'km', odometer_unreadable: false } } });
  assert.ok(!/live tracking/i.test(pickup.data?.error ?? ''), 'tracking guard must follow the switch: ' + pickup.data?.error);
  await db.order.update({ where: { id: 'MOB-LOAD-003' }, data: { liveTrackingEnabled: false } });
  pass('Pickup is not blocked by a per-load tracking flag while the tracking switch is off');

  // A new password signs out the person's other phones; the phone that changed it stays signed in.
  const phoneA = await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } });
  const phoneB = await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } });
  assert.equal(phoneA.status, 200); assert.equal(phoneB.status, 200);
  const mainToken = token; token = phoneA.data.access_token;
  const changed = await request('/api/carriers/profile', { method: 'PATCH', body: { action: 'password', current_password: state.password, new_password: state.password + '-changed', keep_refresh_token: phoneA.data.refresh_token } });
  token = mainToken; passwordChanged = changed.status === 200;
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  const refreshB = await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: phoneB.data.refresh_token } });
  const refreshA = await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: phoneA.data.refresh_token } });
  assert.equal(refreshB.status, 401, 'the other phone must be signed out'); assert.equal(refreshA.status, 200, 'the changing phone stays signed in');
  assert.equal((await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } })).status, 401);
  pass('Password change signs out other phones and keeps the phone that made it; the old password stops working');

  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: login.data.refresh_token } });
  writeFileSync(resolve(mobile, 'docs/local-carrier-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} carrier HTTP checks passed.`);
} finally {
  // Put the documented test password back, whatever happened above.
  if (passwordChanged) await db.contact.update({ where: { email: state.email }, data: { passwordHash: require('bcryptjs').hashSync(state.password, 10), failedAttempts: 0, lockedUntil: null } });
  await db.$disconnect();
}
