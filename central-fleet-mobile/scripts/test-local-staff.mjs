// Real HTTP checks for staff (admin / dispatcher) sign-in on the mobile app: the staff API accepts the
// mobile token with the same permission checks as the web, and nobody else can use it.
// Isolated local backend and synthetic database only. Usage: npm run test:staff:local
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
const ADMIN = 'mobile.admin@example.invalid', DISPATCHER = 'mobile.dispatcher@example.invalid';
const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(base + path, { method, redirect: 'error', signal: AbortSignal.timeout(120000),
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const type = response.headers.get('content-type') ?? '';
  return { status: response.status, data: type.includes('json') ? await response.json().catch(() => null) : null };
}
const login = email => request('/api/mobile/auth/login', { method: 'POST', body: { email, password: state.password } });
const sessions = [];
const ORDERS = '/api/admin/orders?page=1&limit=2&map_coords=0&include_carriers=0';

try {
  const attestation = await request('/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') } });
  assert.equal(attestation.status, 200, 'Start the local test server first (npm run dev:local or backend:serve)'); assert.equal(attestation.data.database, url.pathname.slice(1));
  pass('HTTP backend attests to the isolated local Docker database');

  const admin = await login(ADMIN); const dispatcher = await login(DISPATCHER);
  assert.equal(admin.status, 200); assert.equal(admin.data.account_type, 'admin');
  assert.equal(dispatcher.status, 200); assert.equal(dispatcher.data.account_type, 'admin');
  sessions.push(admin.data.refresh_token, dispatcher.data.refresh_token);
  pass('Admin and dispatcher logins are recognized as staff accounts');

  const adminMe = await request('/api/mobile/v1/staff', { token: admin.data.access_token });
  const dispMe = await request('/api/mobile/v1/staff', { token: dispatcher.data.access_token });
  assert.equal(adminMe.status, 200); assert.equal(adminMe.data.staff.email, ADMIN); assert.ok(adminMe.data.permissions.includes('finance.view'));
  assert.equal(dispMe.status, 200); assert.equal(dispMe.data.staff.role, 'dispatcher');
  assert.ok(dispMe.data.permissions.includes('orders.manage') && dispMe.data.permissions.includes('carriers.view'));
  assert.ok(!dispMe.data.permissions.includes('finance.view') && !dispMe.data.permissions.includes('users.manage'));
  pass('Staff profile returns the role and the same permissions the web uses (dispatcher: no finance, no users)');

  const list = await request(ORDERS, { token: dispatcher.data.access_token });
  assert.equal(list.status, 200, JSON.stringify(list.data)); assert.ok(list.data.orders.length <= 2); assert.equal(typeof list.data.total, 'number');
  for (const key of ['needs_carrier', 'awaiting_pickup', 'in_transit', 'late']) assert.equal(typeof list.data.counts[key], 'number', key);
  pass('Dispatcher reads the order board with the mobile token (bounded page, board counts)');

  assert.equal((await request('/api/admin/finance/summary', { token: dispatcher.data.access_token })).status, 403);
  assert.equal((await request('/api/admin/users', { token: dispatcher.data.access_token })).status, 403);
  assert.equal((await request('/api/admin/finance/summary', { token: admin.data.access_token })).status, 200);
  pass('Permissions enforced per request: dispatcher refused finance and users (403); admin allowed');

  const carrier = await login(state.email); const customer = await login('mobile.customer@example.invalid');
  sessions.push(carrier.data.refresh_token, customer.data.refresh_token);
  assert.equal((await request(ORDERS)).status, 401);
  assert.equal((await request(ORDERS, { token: 'not-a-token' })).status, 401);
  assert.equal((await request(ORDERS, { token: carrier.data.access_token })).status, 401);
  assert.equal((await request(ORDERS, { token: customer.data.access_token })).status, 401);
  assert.equal((await request('/api/mobile/v1/staff', { token: carrier.data.access_token })).status, 401);
  assert.ok([401, 403].includes((await request('/api/carriers/loads', { token: dispatcher.data.access_token })).status));
  assert.equal((await request('/api/portal/orders?page=1&limit=1&map_coords=0', { token: dispatcher.data.access_token })).status, 401);
  pass('Segregation: no token, a bad token, carrier and customer tokens cannot use the staff API; staff cannot use carrier/customer APIs');

  await db.user.update({ where: { email: DISPATCHER }, data: { isActive: false } });
  assert.equal((await request(ORDERS, { token: dispatcher.data.access_token })).status, 401);
  await db.user.update({ where: { email: DISPATCHER }, data: { isActive: true } });
  assert.equal((await request(ORDERS, { token: dispatcher.data.access_token })).status, 200);
  pass('A disabled staff account is refused at once, even with an unexpired token');

  const preflight = await fetch(base + '/api/admin/orders', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'GET' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  pass('Browser preview on 8081 may call the staff API (local development only)');

  writeFileSync(resolve(mobile, 'docs/local-staff-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} staff HTTP checks passed.`);
} finally {
  await db.user.update({ where: { email: DISPATCHER }, data: { isActive: true } }).catch(() => {});
  for (const token of sessions) if (token) await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: token } }).catch(() => {});
  await db.$disconnect();
}
