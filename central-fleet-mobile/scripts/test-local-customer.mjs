// Real HTTP checks for the customer (dealership) screens: sign-in, the one-request home summary, orders,
// quotes, invoices (detail and PDF), messages, change/cancel requests, saved addresses, transport
// requests (booking), dealership switching, profile, password, and that accounts cannot see each
// other's data.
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
const apiLocations = [];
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
let passwordChanged = false; let originalName = null; let secondMembership = null;
const timings = {};
async function timed(label, run) { const start = performance.now(); const result = await run(); timings[label] = Math.round(performance.now() - start); return result; }
const bytes = response => JSON.stringify(response.data ?? '').length;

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
  const qStale = id('QX');
  await db.quote.create({ data: { ...quote(qStale, 'MOB-CUSTOMER', 'sent_to_customer', 300), validUntil: new Date(Date.now() - 3 * 86400000) } });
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

  // Speed: the "Today" screen in one request instead of four (me, counts, active orders, waiting quotes).
  // Measured warm (second call) so the dev server's first compile is not counted.
  await request('/api/mobile/v1/customer/home', { token });
  const home = await timed('home_summary_ms', () => request('/api/mobile/v1/customer/home', { token }));
  assert.equal(home.status, 200, JSON.stringify(home.data));
  for (const key of ['needs_carrier', 'in_transit', 'late', 'completed']) assert.equal(typeof home.data.counts[key], 'number', key);
  assert.ok(home.data.latest_orders.length <= 3 && home.data.latest_orders.every(o => o.customer_id === 'MOB-CUSTOMER' && !['delivered', 'cancelled'].includes(o.status)));
  assert.ok(home.data.active_total >= home.data.latest_orders.length);
  assert.equal(home.data.active_organization_id, 'MOB-CUSTOMER'); assert.ok(!home.data.organizations.some(org => org.id === otherOrg));
  assert.equal(typeof home.data.quotes_waiting, 'number'); assert.ok(home.data.quotes_waiting >= 2, 'both waiting quotes counted');
  assert.equal((await db.quote.findUniqueOrThrow({ where: { id: qStale } })).status, 'sent_to_customer', 'the summary is read-only (no expiry write)');
  const legacy = await timed('home_legacy_four_requests_ms', () => Promise.all([request('/api/portal/me', { token }), request('/api/portal/dashboard/counts', { token }),
    request('/api/portal/orders?page=1&limit=25&map_coords=0&status=active', { token }), request('/api/portal/quotes?status=pending_response&limit=50', { token })]));
  timings.home_summary_bytes = bytes(home); timings.home_legacy_bytes = legacy.reduce((sum, r) => sum + bytes(r), 0);
  const waitingIds = legacy[3].data.quotes.map(q => q.id);
  assert.ok(!waitingIds.includes(qStale), 'past valid-until quotes are not waiting');
  assert.equal(home.data.quotes_waiting, waitingIds.length, 'summary counts the same waiting quotes as the Quotes tab');
  assert.equal(home.data.counts.in_transit, (await request('/api/portal/dashboard/counts', { token })).data.counts.in_transit);
  pass(`Home summary: one read-only request (${timings.home_summary_bytes} bytes) instead of four (${timings.home_legacy_bytes} bytes), same numbers as the web`);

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

  // Order messages (the web order conversation).
  const sent = await request('/api/portal/orders/MOB-LOAD-001/messages', { method: 'POST', token, body: { content: `Synthetic question ${run}`, is_update_request: false } });
  assert.equal(sent.status, 201, JSON.stringify(sent.data)); assert.equal(sent.data.message.author_type, 'customer');
  const update = await request('/api/portal/orders/MOB-LOAD-001/messages', { method: 'POST', token, body: { content: '', is_update_request: true } });
  assert.equal(update.status, 201); assert.equal(update.data.message.is_update_request, true);
  assert.equal((await request('/api/portal/orders/MOB-LOAD-001/messages', { method: 'POST', token, body: { content: '  ' } })).status, 400);
  const thread = await request('/api/portal/orders/MOB-LOAD-001/messages', { token });
  assert.ok(thread.data.messages.some(m => m.id === sent.data.message.id));
  assert.equal((await request(`/api/portal/orders/${otherOrder}/messages`, { token })).status, 404);
  assert.equal((await request(`/api/portal/orders/${otherOrder}/messages`, { method: 'POST', token, body: { content: 'x' } })).status, 404);
  pass('Messages: send and ask for an update on own order; empty text refused; another dealership\'s order not found');

  // Change and cancellation requests, on orders made for this run.
  const changeOrder = id('CORD'), doneOrder = id('DORD');
  await db.order.create({ data: { ...orderFields, id: changeOrder, organizationId: 'MOB-CUSTOMER', carrierId: 'MOB-OTHER', status: 'dispatched' } });
  await db.order.create({ data: { ...orderFields, id: doneOrder, organizationId: 'MOB-CUSTOMER', carrierId: 'MOB-OTHER', status: 'delivered' } });
  const change = await request(`/api/portal/orders/${changeOrder}/exceptions`, { method: 'POST', token, body: { type: 'customer_modification_request', description: 'Pickup after Friday' } });
  assert.equal(change.status, 201, JSON.stringify(change.data));
  assert.equal((await request(`/api/portal/orders/${changeOrder}/exceptions`, { method: 'POST', token, body: { type: 'customer_modification_request', description: 'Again' } })).status, 409);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: changeOrder } })).status, 'dispatched', 'a change request does not change the order');
  const cancel = await request(`/api/portal/orders/${changeOrder}/exceptions`, { method: 'POST', token, body: { type: 'customer_cancel_request', description: '' } });
  assert.equal(cancel.status, 201); assert.equal((await db.order.findUniqueOrThrow({ where: { id: changeOrder } })).status, 'on_hold');
  const listed = await request(`/api/portal/orders/${changeOrder}/exceptions`, { token });
  assert.deepEqual(listed.data.exceptions.map(e => e.type).sort(), ['customer_cancel_request', 'customer_modification_request']);
  assert.equal((await request(`/api/portal/orders/${doneOrder}/exceptions`, { method: 'POST', token, body: { type: 'customer_modification_request', description: 'x' } })).status, 400);
  assert.equal((await request(`/api/portal/orders/${changeOrder}/exceptions`, { method: 'POST', token, body: { type: 'carrier_delay', description: 'x' } })).status, 400);
  assert.equal((await request(`/api/portal/orders/${otherOrder}/exceptions`, { method: 'POST', token, body: { type: 'customer_cancel_request' } })).status, 404);
  pass('Change/cancel: one open request per type, cancellation puts the order on hold, delivered and foreign orders refused');

  // Invoice detail and PDF (the app's render: synthetic invoices are not in Zoho, so no Zoho call is made).
  const invoice = await request('/api/portal/invoices/' + invSent, { token });
  assert.equal(invoice.status, 200); assert.equal(invoice.data.invoice.id, invSent); assert.equal(invoice.data.order.id, 'MOB-LOAD-002');
  assert.equal((await request('/api/portal/invoices/' + invDraft, { token })).status, 404);
  const pdf = await fetch(`${base}/api/portal/invoices/${invSent}/pdf`, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(90000) });
  const pdfBytes = new Uint8Array(await pdf.arrayBuffer());
  assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-type') ?? '', /application\/pdf/);
  assert.equal(new TextDecoder().decode(pdfBytes.slice(0, 5)), '%PDF-');
  const otherInvoice = id('IO');
  await db.invoice.create({ data: { id: otherInvoice, orderId: otherOrder, organizationId: otherOrg, amount: 10, totalDue: 10, status: 'sent' } });
  assert.equal((await request('/api/portal/invoices/' + otherInvoice, { token })).status, 404);
  assert.equal((await fetch(`${base}/api/portal/invoices/${otherInvoice}/pdf`, { headers: { Authorization: 'Bearer ' + token } })).status, 404);
  pass(`Invoice detail and PDF (${pdfBytes.length} bytes) for own invoices; drafts and other dealerships not found`);

  // Saved addresses for the booking form.
  const location = id('LOC');
  await db.customerLocation.create({ data: { id: location, organizationId: 'MOB-CUSTOMER', name: 'Synthetic lot ' + run, address: '9 Example Ave', city: 'Toronto', province: 'ON', postalCode: 'M5V 2T6', contactName: 'Sam Test', contactPhone: '4165550111' } });
  const locations = await request('/api/portal/locations?org_id=MOB-CUSTOMER', { token });
  assert.equal(locations.status, 200); assert.ok(locations.data.locations.some(l => l.id === location && l.postal_code === 'M5V 2T6'));
  assert.equal((await request('/api/portal/locations?org_id=' + otherOrg, { token })).status, 403);
  pass('Saved addresses: own dealership listed; another dealership refused');

  // Address book from the app: add, change, make default, remove; another dealership and missing fields refused.
  const addressBody = extra => ({ organization_id: 'MOB-CUSTOMER', name: 'App lot ' + run, address: '5 App St', city: 'Barrie', province: 'ON', postal_code: 'L4M 1A1',
    contact_name: null, contact_phone: '7055550199', is_default: false, ...extra });
  const created = await request('/api/portal/locations', { method: 'POST', token, body: addressBody() });
  assert.equal(created.status, 201, JSON.stringify(created.data)); const lid = created.data.location.id; apiLocations.push(lid);
  assert.equal((await request('/api/portal/locations', { method: 'POST', token, body: addressBody({ organization_id: otherOrg }) })).status, 403);
  assert.equal((await request('/api/portal/locations', { method: 'POST', token, body: addressBody({ postal_code: '' }) })).status, 400);
  const changedAddress = await request('/api/portal/locations/' + lid, { method: 'PATCH', token, body: addressBody({ address: '6 App St', contact_name: 'Pat Test', contact_phone: null }) });
  assert.equal(changedAddress.status, 200, JSON.stringify(changedAddress.data)); assert.equal(changedAddress.data.location.address, '6 App St'); assert.equal(changedAddress.data.location.contact_phone, null);
  assert.equal((await request('/api/portal/locations/' + lid, { method: 'PATCH', token, body: { is_default: true } })).status, 200);
  const defaults = (await request('/api/portal/locations?org_id=MOB-CUSTOMER', { token })).data.locations.filter(l => l.is_default);
  assert.deepEqual(defaults.map(l => l.id), [lid], 'exactly one default');
  assert.equal((await request('/api/portal/locations/' + lid, { method: 'DELETE', token })).status, 200);
  assert.ok(!(await request('/api/portal/locations?org_id=MOB-CUSTOMER', { token })).data.locations.some(l => l.id === lid));
  pass('Address book: add, change, one default, remove; another dealership and missing postal code refused');

  // Pay by card: open invoices per dealership; the local server uses the web's pretend checkout (no Stripe).
  const balance = await request('/api/portal/card-payments', { token });
  assert.equal(balance.status, 200); assert.ok(balance.data.groups.every(g => g.customerId !== otherOrg), 'other dealership hidden');
  const open = balance.data.groups.find(g => g.customerId === 'MOB-CUSTOMER');
  assert.ok(open?.invoices.some(i => i.id === invSent) && !open.invoices.some(i => i.id === invPaid || i.id === invDraft), 'only sent/overdue invoices');
  // With card payments off the server refuses every payment (400) before looking at the dealership.
  assert.equal((await request('/api/portal/card-payments', { method: 'POST', token, body: { customerId: otherOrg, invoiceIds: [otherInvoice] } })).status, balance.data.ready ? 403 : 400);
  assert.equal((await request('/api/portal/card-payments', { method: 'POST', token, body: { customerId: 'MOB-CUSTOMER', invoiceIds: [invPaid] } })).status, 400);
  if (balance.data.ready) {
    const checkout = await request('/api/portal/card-payments', { method: 'POST', token, body: { customerId: 'MOB-CUSTOMER', invoiceIds: [invSent] } });
    assert.equal(checkout.status, 200, JSON.stringify(checkout.data)); assert.match(checkout.data.url, /^http:\/\/127\.0\.0\.1:3040\/pay\/[\w-]+\?simulate=1$/);
    const payRequest = await db.cardPaymentRequest.findUniqueOrThrow({ where: { token: checkout.data.token } });
    assert.equal(Number(payRequest.subtotal), 1130); assert.equal(Number(payRequest.total), Math.round(1130 * (1 + Number(payRequest.feePercent) / 100) * 100) / 100);
    await db.cardPaymentRequest.delete({ where: { token: checkout.data.token } });
    pass('Pay by card: own open invoices only; checkout page for own invoice with the card fee; paid and foreign invoices refused');
  } else pass('Pay by card: own open invoices only; paid and foreign invoices refused (card payments off on this server: restart it with npm run dev:local for the checkout check)');

  // Statement of account: built from Zoho, which is switched off locally, so a clear 503; other dealerships 404.
  const statement = await fetch(`${base}/api/portal/statement`, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(90000) });
  assert.ok([200, 503].includes(statement.status), 'statement ' + statement.status);
  if (statement.status === 503) assert.match((await statement.json()).error, /could not be prepared/);
  assert.equal((await fetch(`${base}/api/portal/statement?customer_id=${otherOrg}`, { headers: { Authorization: 'Bearer ' + token } })).status, 404);
  pass(`Statement PDF: ${statement.status === 503 ? 'clear message while Zoho is off locally' : 'PDF returned'}; another dealership not found`);

  // Where is my vehicle: read-only tracking of own orders (tracking switch off on synthetic orders), others not found.
  const tracking = await request('/api/portal/orders/MOB-LOAD-002/live-tracking', { token });
  assert.equal(tracking.status, 200, JSON.stringify(tracking.data)); assert.equal(typeof tracking.data.live_tracking_enabled, 'boolean'); assert.ok(Array.isArray(tracking.data.trail));
  assert.equal((await request(`/api/portal/orders/${otherOrder}/live-tracking`, { token })).status, 404);
  pass('Live tracking: own order readable with a bearer token; another dealership\'s order not found');

  // Request transport: price check, then the same POST the web booking form sends.
  const cityA = `Synthbury ${run}`, cityB = `Testford ${run}`, cityC = `Nowhere ${run}`;
  const routeId = id('RT').slice(0, 20), optionId = id('RCO');
  await db.route.create({ data: { id: routeId, name: `${cityA} - ${cityB}`, originCity: cityA, originProvince: 'ON', originLat: 43.6, originLng: -79.4, originRadiusKm: 50,
    destinationCity: cityB, destinationProvince: 'ON', destinationLat: 45.4, destinationLng: -75.7, destinationRadiusKm: 50, status: 'active',
    routeCarrierOptions: { create: [{ id: optionId, carrierId: 'MOB-CARRIER', isDefault: true, rank: 1, pricing: { create: [{ vehicleType: 'sedan', carrierRate: 300, customerRate: 425 }] } }] } } });
  const priced = await request('/api/portal/quote-preview', { method: 'POST', token, body: { pickup_city: cityA, delivery_city: cityB, vehicle_type: 'sedan' } });
  assert.equal(priced.status, 200); assert.equal(priced.data.route_found, true); assert.equal(priced.data.customer_rate, 425);
  const unpriced = await request('/api/portal/quote-preview', { method: 'POST', token, body: { pickup_city: cityA, delivery_city: cityB, vehicle_type: 'suv' } });
  assert.equal(unpriced.data.route_found, true); assert.ok(!(unpriced.data.customer_rate > 0));
  assert.equal((await request('/api/portal/quote-preview', { method: 'POST', token, body: { pickup_city: cityC, delivery_city: cityB, vehicle_type: 'sedan' } })).data.route_found, false);
  pass('Price check: priced lane, lane without a price for the type, and a new lane');

  const stopA = { address: '1 Synthetic St', city: cityA, province: 'ON', postal_code: 'M5V 2T6', contact_name: 'Jo Test', contact_phone: '4165550100', notes: null };
  const booking = (pickup, vehicles, extra = {}) => ({ organization_id: 'MOB-CUSTOMER',
    pickup_address: pickup.address, pickup_city: pickup.city, pickup_province: 'ON', pickup_postal_code: pickup.postal_code, pickup_contact_name: pickup.contact_name, pickup_contact_phone: pickup.contact_phone, pickup_notes: null,
    delivery_address: '2 Example Rd', delivery_city: cityB, delivery_province: 'ON', delivery_postal_code: 'K1A 0B1', delivery_contact_name: 'Lee Test', delivery_contact_phone: '6135550100', delivery_notes: 'Synthetic note',
    preferred_date: null, delivery_date: null, vehicles, ...extra });
  const sedan = vin => ({ vehicle_type: 'sedan', year: '2021', make: 'Honda', model: 'Accord', vin, color: 'Red', condition: 'running', transport_type: 'open' });
  const vin = n => ('1HGCM8263' + run + String(n).padStart(2, '0')).replace(/[IOQ]/g, '1').slice(0, 17).padEnd(17, '7');
  assert.equal((await request('/api/portal/inquiries', { method: 'POST', token, body: booking(stopA, [sedan('SHORT')]) })).status, 400);
  assert.equal((await request('/api/portal/inquiries', { method: 'POST', token, body: booking(stopA, [sedan(vin(1))], { organization_id: otherOrg }) })).status, 403);
  assert.equal((await request('/api/portal/inquiries', { method: 'POST', token, body: booking(stopA, [sedan(vin(1))], { preferred_date: '2020-01-01' }) })).status, 400);
  const book = await request('/api/portal/inquiries', { method: 'POST', token, body: booking(stopA, [sedan(vin(2))]) });
  assert.equal(book.status, 200, JSON.stringify(book.data)); assert.equal(book.data.customer_approval_required, true);
  const bookedQuote = await request('/api/portal/quotes/' + book.data.quote_id, { token });
  assert.equal(bookedQuote.data.quote.status, 'sent_to_customer'); assert.equal(Number(bookedQuote.data.quote.customer_price_total), 425, 'server price equals the price check');
  // Release form per vehicle (as the app sends it): the car's VIN goes with the file; a VIN not on the quote is refused.
  const releaseUpload = vehicleVin => {
    const form = new FormData(); form.append('document_type', 'vehicle_release'); form.append('vehicle_vin', vehicleVin);
    form.append('file', new Blob([new TextEncoder().encode('%PDF-1.4\n% synthetic release form\n%%EOF\n')], { type: 'application/pdf' }), 'release.pdf');
    return fetch(`${base}/api/portal/quotes/${book.data.quote_id}/documents`, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
  };
  assert.equal((await releaseUpload(vin(9))).status, 400, 'a VIN that is not on the quote is refused');
  const upload = await releaseUpload(vin(2));
  assert.equal(upload.status, 200, await upload.clone().text());
  const quoteDocs = await request(`/api/portal/quotes/${book.data.quote_id}/documents`, { token });
  assert.equal(quoteDocs.status, 200);
  assert.ok(quoteDocs.data.documents.some(d => d.document_type === 'vehicle_release' && d.vehicle_vin === vin(2)), 'release stored for its car');
  assert.deepEqual(quoteDocs.data.vehicles.map(v => [v.vin, v.release_not_required]), [[vin(2), false]]);
  // Quote documents from the app: open the release file, remove it (marked replaced), other dealerships refused.
  const release = quoteDocs.data.documents.find(d => d.vehicle_vin === vin(2));
  const releaseFile = await fetch(`${base}/api${release.file_url}`, { headers: { Authorization: 'Bearer ' + token } });
  assert.equal(releaseFile.status, 200); assert.match(Buffer.from(await releaseFile.arrayBuffer()).toString('latin1'), /^%PDF/);
  assert.equal((await request(`/api/portal/quotes/${qOther}/documents`, { token })).status, 404);
  assert.equal((await request(`/api/portal/quotes/${book.data.quote_id}/documents/${release.id}`, { method: 'DELETE', token })).status, 200);
  assert.ok(!(await request(`/api/portal/quotes/${book.data.quote_id}/documents`, { token })).data.documents.some(d => d.id === release.id));
  const again = await releaseUpload(vin(2)); assert.equal(again.status, 200); // the booking below is accepted with its release
  const accept = await request(`/api/portal/quotes/${book.data.quote_id}/decision`, { method: 'POST', token, body: { action: 'accept', reason: null } });
  assert.equal(accept.status, 200); assert.equal(accept.data.quote.status, 'accepted');
  const ask = await request('/api/portal/inquiries', { method: 'POST', token, body: booking({ ...stopA, city: cityC }, [{ ...sedan(vin(3)), release_not_required: true }, { ...sedan(vin(4)), vehicle_type: 'suv', condition: 'non_running', release_not_required: false }]) });
  assert.equal(ask.status, 200); assert.equal(ask.data.customer_approval_required, false);
  const askQuote = await request('/api/portal/quotes/' + ask.data.quote_id, { token });
  assert.equal(askQuote.data.quote.status, 'sourcing_rates'); assert.equal(askQuote.data.quote.vehicles.length, 2);
  const askDocs = await request(`/api/portal/quotes/${ask.data.quote_id}/documents`, { token });
  assert.deepEqual(Object.fromEntries(askDocs.data.vehicles.map(v => [v.vin, v.release_not_required])), { [vin(3)]: true, [vin(4)]: false }, '"not required" kept per car');
  pass('Request transport: invalid VIN, foreign dealership and past dates refused; priced lane books at the checked price with a release form for its car (wrong VIN refused); "no release needed" kept per car; a new lane goes to our team for a quote');

  // Dealership switching: new tokens for another of the person's dealerships, never for someone else's.
  const secondOrg = id('ORG2');
  await db.organization.create({ data: { id: secondOrg, companyName: 'Synthetic Second Dealer', customerType: 'dealership', contactName: 'Test', contactEmail: `second-${run.toLowerCase()}@example.invalid`, paymentTerms: 'net_30' } });
  const contact = await db.contact.findUniqueOrThrow({ where: { email: CUSTOMER }, select: { id: true } });
  secondMembership = await db.orgMembership.create({ data: { contactId: contact.id, organizationId: secondOrg } });
  const phoneC = await login(CUSTOMER);
  const refused = await request('/api/mobile/auth/switch-organization', { method: 'POST', body: { refresh_token: phoneC.data.refresh_token, organization_id: otherOrg } });
  assert.equal(refused.status, 403);
  const switched = await request('/api/mobile/auth/switch-organization', { method: 'POST', body: { refresh_token: phoneC.data.refresh_token, organization_id: secondOrg } });
  assert.equal(switched.status, 200, JSON.stringify(switched.data)); assert.equal(switched.data.active_organization_id, secondOrg);
  const meAfter = await request('/api/portal/me', { token: switched.data.access_token });
  assert.equal(meAfter.data.customer.id, secondOrg);
  assert.equal((await request('/api/mobile/v1/customer/home', { token: switched.data.access_token })).data.active_organization_id, secondOrg);
  assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: phoneC.data.refresh_token } })).status, 401, 'the old refresh token is used up');
  assert.equal((await request('/api/mobile/auth/switch-organization', { method: 'POST', body: { refresh_token: phoneC.data.refresh_token, organization_id: 'MOB-CUSTOMER' } })).status, 401);
  const renewed = await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: switched.data.refresh_token } });
  assert.equal(renewed.status, 200);
  assert.equal((await request('/api/portal/me', { token: renewed.data.access_token })).data.customer.id, secondOrg, 'refresh keeps the switched dealership');
  await db.orgMembership.delete({ where: { id: secondMembership.id } }); secondMembership = null;
  assert.equal((await request('/api/mobile/auth/refresh', { method: 'POST', body: { refresh_token: renewed.data.refresh_token } })).status, 401, 'removed from the dealership: signed out');
  const carrierLogin = await login(state.email);
  assert.equal((await request('/api/mobile/auth/switch-organization', { method: 'POST', body: { refresh_token: carrierLogin.data.refresh_token, organization_id: 'MOB-CUSTOMER' } })).status, 403);
  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: carrierLogin.data.refresh_token } });
  pass('Dealership switch: own dealership only, old token used up, refresh keeps the choice, removal signs out, carriers refused');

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

  writeFileSync(resolve(mobile, 'docs/local-customer-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, external_requests: 0, timings_note: 'local Next.js dev server on this PC; relative comparison only, not a device or production measurement', timings, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} customer HTTP checks passed.`);
} finally {
  // Put the documented test login back, whatever happened above.
  const restore = { failedAttempts: 0, lockedUntil: null };
  if (passwordChanged) Object.assign(restore, { passwordHash: hashSync(state.password, 10) });
  if (originalName) Object.assign(restore, { name: originalName, phone: null });
  await db.contact.update({ where: { email: CUSTOMER }, data: restore }).catch(() => {});
  await db.customerLocation.deleteMany({ where: { organizationId: 'MOB-CUSTOMER', OR: [{ id: { startsWith: 'MOB-LOC-' } }, { id: { in: apiLocations } }] } }).catch(() => {});
  if (secondMembership) await db.orgMembership.delete({ where: { id: secondMembership.id } }).catch(() => {});
  await db.$disconnect();
}
