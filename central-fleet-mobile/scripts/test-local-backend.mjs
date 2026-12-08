import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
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
const checks = [];
async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(base + path, { method, redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data, allowOrigin: response.headers.get('access-control-allow-origin') };
}
function pass(message) { checks.push(message); console.log('PASS ' + message); }
async function login(email = state.email) {
  const result = await request('/api/mobile/auth/login', { method: 'POST', body: { email, password: state.password } });
  assert.equal(result.status, 200, 'Synthetic carrier login'); assert.equal(result.data.account_type, 'carrier');
  return result.data;
}
try {
  // Prove the HTTP server is bound to the same isolated database BEFORE any POST.
  const attestation = await request('/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') } });
  assert.equal(attestation.status, 200, 'Start/restart npm run backend:serve before testing');
  assert.equal(attestation.data.database, url.pathname.slice(1));
  pass('HTTP backend attests to the isolated local Docker database');
  const allowedCors = await request('/api/mobile/auth/login', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8084', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(allowedCors.status, 204); assert.equal(allowedCors.allowOrigin, 'http://localhost:8084');
  const deniedCors = await request('/api/mobile/auth/login', { method: 'OPTIONS', headers: { Origin: 'https://untrusted.example.invalid', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(deniedCors.allowOrigin, null); pass('Local browser CORS is limited to the test origin');
  assert.equal((await request('/api/mobile/auth/login', { method: 'POST', body: { email: 23, password: 42 } })).status, 400);
  assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: 42 } })).status, 400);
  assert.equal((await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: 42 } })).status, 400);
  pass('Malformed auth payloads return validation errors without creating sessions');
  // Only synthetic fixtures in the attested isolated database are reset.
  await db.orderDeliveryPromise.deleteMany({ where: { orderId: { startsWith: 'MOB-LOAD-' } } });
  await db.activityEvent.deleteMany({ where: { parentType: 'order', parentId: { startsWith: 'MOB-LOAD-' } } });
  await db.exception.deleteMany({ where: { orderId: { startsWith: 'MOB-LOAD-' } } });
  await db.order.updateMany({ where: { id: { startsWith: 'MOB-LOAD-' } }, data: { carrierId: 'MOB-CARRIER', status: 'carrier_pending_acceptance', declinedCarrierIds: [], currentPromiseDate: null } });
  assert.equal((await request('/api/mobile/v1/loads')).status, 401);
  let auth = await login(); pass('Real carrier login works without browser cookies');
  const me = await request('/api/carriers/me', { token: auth.access_token });
  assert.equal(me.status, 200); assert.equal(me.data.carrier.id, 'MOB-CARRIER'); pass('Bearer-scoped carrier profile');
  const seen = new Set(); let cursor = null;
  do {
    const path = '/api/mobile/v1/loads?filter=all&limit=2&search=MOB-LOAD-00' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '');
    const page = await request(path, { token: auth.access_token }); assert.equal(page.status, 200);
    assert.ok(page.data.orders.length <= 2);
    for (const order of page.data.orders) {
      assert.ok(order.id.startsWith('MOB-LOAD-')); assert.ok(!seen.has(order.id)); seen.add(order.id);
      assert.ok(!('customer_price' in order)); assert.ok(!('pickup_lat' in order));
    }
    cursor = page.data.next_cursor;
  } while (cursor);
  assert.equal(seen.size, 7); pass('Bounded cursor pagination has no duplicates or cross-carrier data');
  assert.equal((await request('/api/mobile/v1/loads?limit=101', { token: auth.access_token })).status, 400);
  const search = await request('/api/mobile/v1/loads?search=MOB-LOAD-003&filter=all', { token: auth.access_token });
  assert.equal(search.data.orders.length, 1); pass('Server search and list bounds');
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001', { token: auth.access_token })).status, 200);
  assert.equal((await request('/api/carriers/loads/MOB-OTHER-LOAD', { token: auth.access_token })).status, 404);
  pass('Real detail contract and cross-carrier denial');
  const future = new Date(); future.setUTCDate(future.getUTCDate() + 4); const pickup = future.toISOString().slice(0, 10);
  future.setUTCDate(future.getUTCDate() + 1); const delivery = future.toISOString().slice(0, 10);
  const initial = await request('/api/carriers/loads/MOB-LOAD-001', { token: auth.access_token });
  const version = initial.data.order.updated_at;
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/respond', { method: 'POST', token: auth.access_token, body: { decision: 'accept', note: 23 } })).status, 400);
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/respond', { method: 'POST', token: auth.access_token,
    headers: { 'x-load-version': version }, body: { decision: 'accept', estimated_pickup_date: '2026-02-30', estimated_delivery_date: delivery } })).status, 400);
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/respond', { method: 'POST', token: auth.access_token,
    headers: { 'x-load-version': version }, body: { decision: 'accept', estimated_pickup_date: pickup, estimated_delivery_date: delivery, operation_id: 'not-an-id' } })).status, 400);
  const acceptOp = randomUUID();
  const acceptBody = { decision: 'accept', estimated_pickup_date: pickup, estimated_delivery_date: delivery, operation_id: acceptOp };
  const decisions = await Promise.all(Array.from({ length: 2 }, () => request('/api/carriers/loads/MOB-LOAD-001/respond', {
    method: 'POST', token: auth.access_token, headers: { 'x-load-version': version }, body: acceptBody,
  })));
  assert.equal(decisions.filter(result => result.status === 200).length, 1, 'One carrier acceptance succeeds');
  assert.equal(decisions.filter(result => result.status === 409).length, 1, 'Duplicate acceptance conflicts');
  assert.equal(await db.activityEvent.count({ where: { parentId: 'MOB-LOAD-001', metadata: { path: ['kind'], equals: 'carrier_accepted' } } }), 1);
  pass('Concurrent acceptance commits one carrier event; duplicate returns 409');
  const resent = await request('/api/carriers/loads/MOB-LOAD-001/respond', { method: 'POST', token: auth.access_token, headers: { 'x-load-version': version }, body: acceptBody });
  assert.equal(resent.status, 200); assert.equal(resent.data.replayed, true); assert.equal(resent.data.order.id, 'MOB-LOAD-001');
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/respond', { method: 'POST', token: auth.access_token, headers: { 'x-load-version': version },
    body: { decision: 'decline', operation_id: acceptOp } })).status, 409);
  assert.equal(await db.activityEvent.count({ where: { parentId: 'MOB-LOAD-001', metadata: { path: ['kind'], equals: 'carrier_accepted' } } }), 1);
  pass('The same acceptance sent again (lost answer) is recognised, not applied twice; reusing its id for a decline is refused');
  const accepted = await request('/api/carriers/loads/MOB-LOAD-001', { token: auth.access_token });
  future.setUTCDate(future.getUTCDate() + 1); const revised = future.toISOString().slice(0, 10);
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/eta', { method: 'PATCH', token: auth.access_token, headers: { 'x-load-version': version }, body: { estimated_delivery_date: revised } })).status, 409);
  const sameDate = await request('/api/carriers/loads/MOB-LOAD-001/eta', { method: 'PATCH', token: auth.access_token, headers: { 'x-load-version': version }, body: { estimated_delivery_date: delivery } });
  assert.equal(sameDate.status, 200); assert.equal(sameDate.data.replayed, true);
  const eta = await request('/api/carriers/loads/MOB-LOAD-001/eta', { method: 'PATCH', token: auth.access_token, headers: { 'x-load-version': accepted.data.order.updated_at }, body: { estimated_delivery_date: revised } });
  assert.equal(eta.status, 200); assert.equal(eta.data.order.estimated_delivery_date.slice(0, 10), revised);
  pass('Stale ETA is rejected unless it repeats the date already saved; fresh ETA updates the delivery promise');
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-001/eta', { method: 'PATCH', token: auth.access_token, body: { estimated_delivery_date: revised + 'T00:00:00.000Z' } })).status, 200);
  pass('Legacy UTC ISO ETA values remain supported without the mobile version header');
  assert.equal((await request('/api/carriers/loads/MOB-OTHER-LOAD/eta', { method: 'PATCH', token: auth.access_token, body: { estimated_delivery_date: revised } })).status, 404);
  const declineLoad = await request('/api/carriers/loads/MOB-LOAD-002', { token: auth.access_token });
  const declineBody = { decision: 'decline', note: 'Synthetic local test only', operation_id: randomUUID() };
  const declined = await request('/api/carriers/loads/MOB-LOAD-002/respond', { method: 'POST', token: auth.access_token, headers: { 'x-load-version': declineLoad.data.order.updated_at }, body: declineBody });
  assert.equal(declined.status, 200); assert.deepEqual(declined.data, { ok: true, declined: true });
  const declinedAgain = await request('/api/carriers/loads/MOB-LOAD-002/respond', { method: 'POST', token: auth.access_token, headers: { 'x-load-version': declineLoad.data.order.updated_at }, body: declineBody });
  assert.deepEqual([declinedAgain.status, declinedAgain.data], [200, { ok: true, declined: true, replayed: true }]);
  assert.equal(await db.activityEvent.count({ where: { parentId: 'MOB-LOAD-002', metadata: { path: ['kind'], equals: 'carrier_declined' } } }), 1);
  assert.equal((await request('/api/carriers/loads/MOB-LOAD-002', { token: auth.access_token })).status, 404);
  pass('Decline removes access and returns no reassignment/customer data');
  const raced = await Promise.all(Array.from({ length: 4 }, () => request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: auth.refresh_token } })));
  assert.equal(raced.filter(result => result.status === 200).length, 1);
  assert.equal(raced.filter(result => result.status === 401).length, 3);
  auth = raced.find(result => result.status === 200).data; pass('Concurrent refresh: exactly one replacement session');
  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: auth.refresh_token } });
  assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: auth.refresh_token } })).status, 401);
  pass('Logout revokes the refresh credential');
  auth = await login();
  const contact = await db.contact.findUnique({ where: { email: state.email } });
  const membership = await db.carrierMembership.findUnique({ where: { contactId_carrierId: { contactId: contact.id, carrierId: 'MOB-CARRIER' } } });
  try {
    await db.carrierMembership.delete({ where: { id: membership.id } });
    assert.equal((await request('/api/carriers/me', { token: auth.access_token })).status, 401);
    assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: auth.refresh_token } })).status, 401);
    pass('Removed membership denies access and refresh');
  } finally { await db.carrierMembership.create({ data: { contactId: contact.id, carrierId: 'MOB-CARRIER', role: 'owner', isPrimary: true } }); }
  auth = await login();
  try {
    await db.carrier.update({ where: { id: 'MOB-CARRIER' }, data: { status: 'suspended' } });
    assert.equal((await request('/api/carriers/me', { token: auth.access_token })).status, 401);
    assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: auth.refresh_token } })).status, 401);
    pass('Suspended carrier denies access and refresh');
    const signIn = () => request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } });
    const suspendedLogin = await signIn();
    assert.deepEqual([suspendedLogin.status, suspendedLogin.data.code, suspendedLogin.data.access_token], [403, 'CARRIER_NOT_ACTIVE', undefined]);
    await db.carrier.update({ where: { id: 'MOB-CARRIER' }, data: { status: 'pending' } });
    const pendingLogin = await signIn();
    assert.deepEqual([pendingLogin.status, pendingLogin.data.code, pendingLogin.data.access_token], [403, 'CARRIER_SETUP_PENDING', undefined]);
    assert.match(pendingLogin.data.error, /invitation email/);
    pass('Sign-in of a carrier still in setup points to the invitation link; inactive says contact us; no tokens either way');
  } finally { await db.carrier.update({ where: { id: 'MOB-CARRIER' }, data: { status: 'active' } }); }
  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: auth.refresh_token } });
  writeFileSync(resolve(mobile, 'docs/local-backend-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, restored_database_writes: 0, checks }, null, 2) + '\n');
} finally { await db.$disconnect(); }
