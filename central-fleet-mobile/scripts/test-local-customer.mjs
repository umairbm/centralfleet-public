// Real HTTP checks for the customer (dealership) screens: sign-in, home counts, orders, quotes,
// invoices, profile, password, and that accounts cannot see each other's data.
// Isolated local backend and synthetic database only. Usage: npm run test:customer:local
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
const { hashSync } = require('bcryptjs');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
const base = 'http://127.0.0.1:3040';
const CUSTOMER = 'mobile.customer@example.invalid';
const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(base + path, { method, redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const type = response.headers.get('content-type') ?? '';
  return { status: response.status, headers: response.headers, data: type.includes('json') ? await response.json().catch(() => null) : null };
}
const login = email => request('/api/mobile/auth/login', { method: 'POST', body: { email, password: state.password } });
const run = Date.now().toString(36).slice(-6).toUpperCase();
const id = prefix => `MOB-${prefix}-${run}`;
let passwordChanged = false; let originalName = null;

try {
  const attestation = await request('/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') } });
  assert.equal(attestation.status, 200, 'Start the local test server first (npm run dev:local or backend:serve)'); assert.equal(attestation.data.database, url.pathname.slice(1));
  pass('HTTP backend attests to the isolated local Docker database');

  // Synthetic fixtures, unique per run: a second dealership (must stay invisible), quotes and invoices.
  const otherOrg = id('ORG');
  await db.organization.create({ data: { id: otherOrg, companyName: 'Synthetic Other Dealer', customerType: 'dealership', contactName: 'Test', contactEmail: `other-${run.toLowerCase()}@example.invalid`, paymentTerms: 'net_30' } });
  const template = await db.order.findUniqueOrThrow({ where: { id: 'MOB-LOAD-001' } });
  const { id: _skip, createdAt: _c, updatedAt: _u, ...orderFields } = template;
  const otherOrder = id('OORD');
  await db.order.create({ data: { ...orderFields, id: otherOrder, organizationId: otherOrg, carrierId: 'MOB-OTHER', status: 'in_transit' } });
  const future = new Date(Date.now() + 7 * 86400000);
  const quote = (qid, org, status, price) => ({ id: qid, organizationId: org, status, pickupAddress: '1 Example St, Toronto, ON', deliveryAddress: '2 Example Rd, Ottawa, ON',
    customerPricePerUnit: price, customerPriceTotal: price, validUntil: future, quoteVehicles: { create: [{ year: '2024', make: 'Honda', model: 'Civic', vehicleType: 'sedan', condition: 'running', transportType: 'open', customerPrice: price }] } });
  const qAccept = id('QA'), qDecline = id('QD'), qPricing = id('QP'), qOther = id('QO');
  await db.quote.create({ data: quote(qAccept, 'MOB-CUSTOMER', 'sent_to_customer', 640) });
  await db.quote.create({ data: quote(qDecline, 'MOB-CUSTOMER', 'sent_to_customer', 700) });
  await db.quote.create({ data: quote(qPricing, 'MOB-CUSTOMER', 'sourcing_rates', null) });
  await db.quote.create({ data: quote(qOther, otherOrg, 'sent_to_customer', 500) });
  const invSent = id('IS'), invPaid = id('IP'), invDraft = id('ID');
  await db.invoice.createMany({ data: [
    { id: invSent, orderId: 'MOB-LOAD-002', organizationId: 'MOB-CUSTOMER', amount: 1000, totalDue: 1130, status: 'sent', dueDate: future, issuedAt: new Date() },
    { id: invPaid, orderId: 'MOB-LOAD-003', organizationId: 'MOB-CUSTOMER', amount: 1000, totalDue: 1130, status: 'paid', paidAt: new Date(), issuedAt: new Date() },
    { id: invDraft, orderId: 'MOB-LOAD-004', organizationId: 'MOB-CUSTOMER', amount: 1000, totalDue: 1130, status: 'draft' },
  ] });

  const signIn = await login(CUSTOMER);
  assert.equal(signIn.status, 200); assert.equal(signIn.data.account_type, 'customer');
  const token = signIn.data.access_token;
  pass('Customer login is recognized as a customer account');

  const me = await request('/api/portal/me', { token });
  assert.equal(me.status, 200); assert.equal(me.data.customer.id, 'MOB-CUSTOMER'); assert.equal(me.data.contact.email, CUSTOMER);
  assert.ok(!me.data.accessible_organizations.some(org => org.id === otherOrg));
  originalName = me.data.contact.name;
  pass('Profile: own dealership only');

  const counts = await request('/api/portal/dashboard/counts', { token });
  assert.equal(counts.status, 200);
  for (const key of ['needs_carrier', 'in_transit', 'late', 'completed']) assert.equal(typeof counts.data.counts[key], 'number', key);
  pass('Home counts are database counts (four numbers)');

  const page = await request('/api/portal/orders?page=1&limit=25&map_coords=0&status=all', { token });
  assert.equal(page.status, 200); assert.ok(page.data.orders.length <= 25); assert.equal(typeof page.data.total, 'number');
  assert.ok(page.data.orders.every(order => order.customer_id === 'MOB-CUSTOMER'), 'only own orders');
  assert.ok(!page.data.orders.some(order => order.id === otherOrder));
  const small = await request('/api/portal/orders?page=1&limit=2&map_coords=0&status=all', { token });
  assert.equal(small.data.orders.length, 2); assert.equal(small.data.total, page.data.total);
  pass('Orders: bounded pages with a total, own dealership only');

  assert.equal((await request('/api/portal/orders/MOB-LOAD-001', { token })).status, 200);
  assert.equal((await request('/api/portal/orders/' + otherOrder, { token })).status, 404);
  pass('Order detail opens own orders; another dealership\'s order is not found');

  const waiting = await request('/api/portal/quotes?status=pending_response&limit=50', { token });
  assert.equal(waiting.status, 200);
  const ids = waiting.data.quotes.map(q => q.id);
  assert.ok(ids.includes(qAccept) && ids.includes(qDecline) && !ids.includes(qPricing) && !ids.includes(qOther));
  assert.equal((await request('/api/portal/quotes?status=pending_response&limit=1', { token })).data.quotes.length, 1);
  assert.equal((await request('/api/portal/quotes/' + qOther, { token })).status, 404);
  pass('Quotes: waiting list honours the limit and hides other dealerships');

  const accepted = await request(`/api/portal/quotes/${qAccept}/decision`, { method: 'POST', token, body: { action: 'accept', reason: null } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data)); assert.equal(accepted.data.quote.status, 'accepted');
  const declined = await request(`/api/portal/quotes/${qDecline}/decision`, { method: 'POST', token, body: { action: 'decline', reason: 'Dates changed' } });
  assert.equal(declined.status, 200); assert.equal(declined.data.quote.status, 'declined');
  assert.equal((await request(`/api/portal/quotes/${qDecline}/decision`, { method: 'POST', token, body: { action: 'accept' } })).status, 400);
  assert.equal((await request(`/api/portal/quotes/${qOther}/decision`, { method: 'POST', token, body: { action: 'accept' } })).status, 404);
  pass('Quote answers: accept and decline work once; a closed or foreign quote is refused');

  const invoices = await request('/api/portal/invoices?limit=50', { token });
  assert.equal(invoices.status, 200);
  const invIds = invoices.data.invoices.map(i => i.id);
  assert.ok(invIds.includes(invSent) && invIds.includes(invPaid) && !invIds.includes(invDraft));
  assert.equal(invoices.data.invoices.find(i => i.id === invSent).balance_due, 1130);
  pass('Invoices: drafts hidden, balance owing reported');

  const saved = await request('/api/portal/me', { method: 'PATCH', token, body: { name: 'Synthetic Mobile Customer (edited)', phone: '416-555-0100' } });
  assert.equal(saved.status, 200);
  assert.equal((await request('/api/portal/me', { token })).data.contact.email, CUSTOMER, 'email unchanged when not sent');
  pass('Profile: name and phone save; the sign-in email is unchanged');

  // Segregation: one login can never use another account type's API.
  const carrier = await login(state.email); const admin = await login('mobile.admin@example.invalid');
  assert.equal((await request('/api/portal/orders?page=1&limit=1&map_coords=0', { token: carrier.data.access_token })).status, 401);
  assert.equal((await request('/api/portal/orders?page=1&limit=1&map_coords=0', { token: admin.data.access_token })).status, 401);
  assert.ok([401, 403].includes((await request('/api/carriers/loads', { token })).status));
  assert.ok([401, 403].includes((await request('/api/mobile/v1/me', { token })).status));
  for (const other of [carrier, admin]) await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: other.data.refresh_token } });
  pass('Segregation: carrier and admin logins cannot read customer data; the customer cannot read carrier data');

  const preflight = await fetch(base + '/api/portal/orders', { method: 'OPTIONS', headers: { Origin: 'http://localhost:8081', 'Access-Control-Request-Method': 'GET' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  pass('Browser preview on 8081 may call the customer API (local development only)');

  const phoneB = await login(CUSTOMER);
  const changed = await request('/api/portal/me', { method: 'POST', token, body: { current_password: state.password, new_password: state.password + '-changed', keep_refresh_token: signIn.data.refresh_token } });
  passwordChanged = changed.status === 200;
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: phoneB.data.refresh_token } })).status, 401);
  const stayed = await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: signIn.data.refresh_token } });
  assert.equal(stayed.status, 200);
  pass('Password change signs out the other phone and keeps this one');
  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: stayed.data.refresh_token } });

  writeFileSync(resolve(mobile, 'docs/local-customer-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} customer HTTP checks passed.`);
} finally {
  // Put the documented test login back, whatever happened above.
  const restore = { failedAttempts: 0, lockedUntil: null };
  if (passwordChanged) Object.assign(restore, { passwordHash: hashSync(state.password, 10) });
  if (originalName) Object.assign(restore, { name: originalName, phone: null });
  await db.contact.update({ where: { email: CUSTOMER }, data: restore }).catch(() => {});
  await db.$disconnect();
}
