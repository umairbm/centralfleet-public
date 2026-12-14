// Real HTTP checks for staff (admin / dispatcher) sign-in on the mobile app: the staff API accepts the
// mobile token with the same permission checks as the web, and nobody else can use it. Phase 5: staff
// changes from the phone (assign, status, request update, notes, replies, dates) with stale-screen guards.
// Admin plan phase 0: files and PDFs (order/carrier documents, invoice and PO PDFs, statements) accept the
// phone's staff token with the route's permission. Admin plan phase 5: new carrier, customer edits, contacts, addresses
// and carrier document upload (all on synthetic records created here and removed afterwards).
// Isolated local backend and synthetic database only. Usage: npm run test:staff:local
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const staffOrders = [];
const staffQuotes = [];
const carrierNotes = [];
let chatId = null; let inboxStart = null;
let creditBefore = null; let createdCustomer = null; let createdContactEmail = null;
let carrierBefore = null; let createdCarrier = null;
let roleSwapped = false;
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

  // ---- Phase 5: staff changes from the phone (same endpoints as the web admin) ----
  const tok = dispatcher.data.access_token;
  const dispUser = await db.user.findUnique({ where: { email: DISPATCHER }, select: { id: true, name: true } });
  const runId = Date.now().toString(36).toUpperCase();
  const ymd = offset => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
  const fixture = { organizationId: 'MOB-CUSTOMER', carrierId: null, vehicleType: 'sedan', year: '2024', make: 'Honda', model: 'Civic', condition: 'running',
    transportType: 'open', pickupAddress: '1 Synthetic Lot', pickupCity: 'Toronto', pickupProvince: 'ON', deliveryAddress: '2 Synthetic Lot', deliveryCity: 'Ottawa',
    deliveryProvince: 'ON', customerPrice: 500, carrierCost: null, estimatedPickupDate: new Date(ymd(3) + 'T00:00:00Z'), estimatedDeliveryDate: new Date(ymd(5) + 'T00:00:00Z'),
    status: 'needs_carrier' };
  const orderA = `MOB-STAFF-${runId}-A`, orderB = `MOB-STAFF-${runId}-B`;
  staffOrders.push(orderA, orderB);
  await db.order.create({ data: { ...fixture, id: orderA } });
  await db.order.create({ data: { ...fixture, id: orderB, carrierId: 'MOB-CARRIER', carrierCost: 400, status: 'dispatched' } });
  const orderOf = id => db.order.findUnique({ where: { id }, select: { status: true, carrierId: true, carrierCost: true, customerPrice: true, estimatedDeliveryDate: true, deliveryInstructions: true } });
  const at = id => `/api/admin/orders/${encodeURIComponent(id)}`;

  const zero = await request(at(orderA) + '/assign-carrier', { method: 'POST', token: tok, body: { carrier_id: 'MOB-CARRIER', carrier_rate: 0, customer_rate: 500, expected_status: 'needs_carrier', expected_carrier_id: null } });
  assert.equal(zero.status, 400); assert.equal((await orderOf(orderA)).carrierId, null);
  const assign = await request(at(orderA) + '/assign-carrier', { method: 'POST', token: tok,
    body: { carrier_id: 'MOB-CARRIER', carrier_rate: 410, customer_rate: 520, notify_carrier: false, expected_status: 'needs_carrier', expected_carrier_id: null } });
  assert.equal(assign.status, 200, JSON.stringify(assign.data));
  const assigned = await orderOf(orderA);
  assert.equal(assigned.carrierId, 'MOB-CARRIER'); assert.equal(assigned.status, 'carrier_pending_acceptance');
  assert.equal(Number(assigned.carrierCost), 410); assert.equal(Number(assigned.customerPrice), 520);
  const assignAudit = await db.auditLog.findFirst({ where: { entityId: orderA, action: 'order.carrier_assigned' }, orderBy: { id: 'desc' } });
  assert.equal(assignAudit?.actorUserId, dispUser.id, 'the audit log names the staff member who used the phone');
  pass('Assign carrier from the phone: zero rate refused; carrier and both rates saved; audit log names the dispatcher');

  const stale = await request(at(orderA) + '/assign-carrier', { method: 'POST', token: tok,
    body: { carrier_id: 'MOB-OTHER', carrier_rate: 300, customer_rate: 520, notify_carrier: false, expected_status: 'needs_carrier', expected_carrier_id: null } });
  assert.equal(stale.status, 409); assert.equal(stale.data.code, 'ORDER_CHANGED');
  assert.equal((await orderOf(orderA)).carrierId, 'MOB-CARRIER');
  const staleStatus = await request(at(orderA) + '/status', { method: 'PATCH', token: tok, body: { status: 'on_hold', expected_status: 'needs_carrier' } });
  assert.equal(staleStatus.status, 409); assert.equal((await orderOf(orderA)).status, 'carrier_pending_acceptance');
  pass('Stale screen: carrier change and status change based on an old status are refused (409 ORDER_CHANGED), nothing written');

  const race = await Promise.all(['on_hold', 'in_transit'].map(status =>
    request(at(orderB) + '/status', { method: 'PATCH', token: tok, body: { status, expected_status: 'dispatched', notify_carrier: false, notify_customer: false } })));
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409], JSON.stringify(race.map(r => r.data)));
  const winner = race.find(r => r.status === 200).data.order.status;
  assert.equal((await orderOf(orderB)).status, winner);
  pass(`Two staff changes at the same moment: exactly one applies (${winner}), the other gets 409`);

  assert.equal((await request(at(orderA) + '/status', { method: 'PATCH', token: tok, body: { status: 'delivered', expected_status: 'carrier_pending_acceptance' } })).status, 400);
  await db.order.update({ where: { id: orderB }, data: { status: 'dispatched' } });
  const legacy = await request(at(orderB) + '/status', { method: 'PATCH', token: tok, body: { status: 'in_transit', notify_carrier: false, notify_customer: false } });
  assert.equal(legacy.status, 200); assert.equal((await orderOf(orderB)).status, 'in_transit');
  pass('Server status rules still apply (pending acceptance -> delivered refused); a change without expected_status (web) works as before');

  const update = await request(at(orderB) + '/request-update', { method: 'POST', token: tok, body: { message: 'Synthetic check' } });
  assert.equal(update.status, 200, JSON.stringify(update.data)); assert.equal(update.data.milestone, 'delivery');
  assert.equal((await db.note.findUnique({ where: { id: update.data.note.id } })).author, dispUser.name);
  assert.equal((await request(at(orderA) + '/request-update', { method: 'POST', token: tok, body: {} })).status, 200);
  pass('Request update: saved with the dispatcher’s name (was "Central Fleet" for phone sign-ins); email only to the local Mailpit');

  assert.equal((await request(at(orderA) + '/notes', { method: 'POST', token: tok, body: { content: '   ' } })).status, 400);
  const note = await request(at(orderA) + '/notes', { method: 'POST', token: tok, body: { content: 'Synthetic internal note' } });
  assert.equal(note.status, 201, JSON.stringify(note.data)); assert.equal(note.data.note.author, dispUser.name);
  const detailAfter = await request(at(orderA) + '?carriers=0', { token: tok });
  assert.ok(detailAfter.data.notes.some(n => n.id === note.data.note.id && n.content === 'Synthetic internal note'));
  assert.ok(await db.auditLog.findFirst({ where: { entityId: orderA, action: 'order.note_added', actorUserId: dispUser.id } }));
  pass('Internal note: empty refused; saved (the web box only showed it on screen), signed, in the order detail and the audit log');

  const reply = await request(at(orderA) + '/messages', { method: 'POST', token: tok, body: { content: 'Synthetic reply to the customer' } });
  assert.equal(reply.status, 201); assert.equal(reply.data.message.author_name, dispUser.name);
  const thread = await request(at(orderA) + '/messages', { token: tok });
  assert.ok(thread.data.messages.some(m => m.id === reply.data.message.id && m.author_type === 'admin'));
  pass('Customer reply from the phone is saved under the dispatcher’s name and appears in the conversation');

  assert.equal((await request(at(orderA), { method: 'PATCH', token: tok, body: { estimated_delivery_date: ymd(-2) } })).status, 400);
  const edit = await request(at(orderA), { method: 'PATCH', token: tok, body: { estimated_delivery_date: ymd(7), delivery_date_intent: 'reschedule', delivery_instructions: 'Synthetic: call first' } });
  assert.equal(edit.status, 200, JSON.stringify(edit.data));
  const edited = await orderOf(orderA);
  assert.equal(edited.estimatedDeliveryDate.toISOString().slice(0, 10), ymd(7)); assert.equal(edited.deliveryInstructions, 'Synthetic: call first');
  pass('Dates and carrier notes: a past date refused; the new delivery date (reschedule) and the delivery note saved');

  // ---- Admin portal phase 1: prices, lane, VIN with the stale-screen guard; accept for the carrier; send invoice ----
  const laneOf = id => db.order.findUnique({ where: { id }, select: { customerPrice: true, deliveryAddress: true, pickupCity: true, vin: true, status: true } });
  const stalePrice = await request(at(orderA), { method: 'PATCH', token: tok, body: { customer_price: 600, expected: { customer_price: 999 } } });
  assert.equal(stalePrice.status, 409); assert.equal(stalePrice.data.code, 'ORDER_CHANGED'); assert.equal(Number((await laneOf(orderA)).customerPrice), 520);
  const price = await request(at(orderA), { method: 'PATCH', token: tok, body: { customer_price: 600, expected: { customer_price: 520 } } });
  assert.equal(price.status, 200, JSON.stringify(price.data)); assert.equal(Number((await laneOf(orderA)).customerPrice), 600);
  pass('Prices: an edit based on an old price is refused (409 ORDER_CHANGED, nothing written); with the price the screen showed it is saved');

  const laneBody = { pickup_address: '1 Synthetic Lot', pickup_city: 'Toronto', pickup_province: 'ON', delivery_address: '9 Synthetic Road', delivery_city: 'Ottawa', delivery_province: 'ON' };
  const laneSeen = { pickup_address: '1 Synthetic Lot', pickup_city: 'Toronto', pickup_province: 'ON', delivery_address: '2 Synthetic Lot', delivery_city: 'Ottawa', delivery_province: 'ON' };
  const staleLane = await request(at(orderA), { method: 'PATCH', token: tok, body: { ...laneBody, expected: { ...laneSeen, pickup_city: 'Hamilton' } } });
  assert.equal(staleLane.status, 409); assert.equal((await laneOf(orderA)).deliveryAddress, '2 Synthetic Lot');
  const laneEdit = await request(at(orderA), { method: 'PATCH', token: tok, body: { ...laneBody, expected: laneSeen } });
  assert.equal(laneEdit.status, 200, JSON.stringify(laneEdit.data)); assert.equal((await laneOf(orderA)).deliveryAddress, '9 Synthetic Road');
  assert.equal((await request(at(orderA), { method: 'PATCH', token: tok, body: { vin: '1HGCM82633A00435O', expected: { vin: null } } })).status, 400);
  const vin = await request(at(orderA), { method: 'PATCH', token: tok, body: { vin: '1HGCM82633A004352', expected: { vin: null } } });
  assert.equal(vin.status, 200, JSON.stringify(vin.data)); assert.equal((await laneOf(orderA)).vin, '1HGCM82633A004352');
  pass('Addresses and VIN: stale lane refused; both stops saved; a VIN with O refused and a valid VIN saved');

  const wrongCarrier = await request(at(orderA) + '/accept-carrier-quote', { method: 'POST', token: tok, body: { expected_carrier_id: 'MOB-OTHER' } });
  assert.equal(wrongCarrier.status, 409); assert.equal(wrongCarrier.data.code, 'ORDER_CHANGED'); assert.equal((await laneOf(orderA)).status, 'carrier_pending_acceptance');
  const accepted = await request(at(orderA) + '/accept-carrier-quote', { method: 'POST', token: tok, body: { expected_carrier_id: 'MOB-CARRIER', note: 'Synthetic: confirmed by phone' } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data)); assert.equal((await laneOf(orderA)).status, 'dispatched');
  const acceptEvent = await db.activityEvent.findFirst({ where: { parentType: 'order', parentId: orderA, description: 'Carrier quote accepted by admin on behalf of carrier.' }, orderBy: { createdAt: 'desc' } });
  assert.equal(acceptEvent?.actorName, dispUser.name, 'the activity names the staff member, not "Admin"');
  assert.equal((await request(at(orderA) + '/accept-carrier-quote', { method: 'POST', token: tok, body: { expected_carrier_id: 'MOB-CARRIER' } })).status, 409);
  pass('Accept for the carrier: wrong carrier refused (409); accepted once under the dispatcher’s name; a second accept is refused');

  // No recipients: the server's own check answers (400) after the sign-in, so nothing is sent. The local
  // server has no SMTP login for invoice emails, so a real send is not exercised here.
  const invoiceSend = await request(at(orderA) + '/send-invoice', { method: 'POST', token: tok, body: { emailData: { to: [] } } });
  assert.equal(invoiceSend.status, 400, 'the phone sign-in is accepted (it was web-cookie only): ' + JSON.stringify(invoiceSend.data));
  assert.match(invoiceSend.data.error, /recipient/);
  assert.equal((await request(at(orderA) + '/send-invoice', { method: 'POST', token: carrier.data.access_token, body: {} })).status, 401);
  pass('Send invoice accepts the phone sign-in for staff (reaches the recipient check); a carrier token is refused');

  const cancel = await request(at(orderA) + '/status', { method: 'PATCH', token: tok, body: { status: 'cancelled', reason: 'Synthetic test', expected_status: 'dispatched' } });
  assert.equal(cancel.status, 200); assert.equal((await orderOf(orderA)).status, 'cancelled');
  const reopen = await request(at(orderA) + '/reopen', { method: 'POST', token: tok, body: { reason: 'Synthetic test' } });
  assert.equal(reopen.status, 200, JSON.stringify(reopen.data)); assert.equal((await orderOf(orderA)).status, 'needs_carrier');
  pass('Cancel with a reason, then reopen: back to Unassigned');

  // ---- Exceptions from the phone: report and resolve (same endpoints as the web order page) ----
  const exceptionOf = id => db.exception.findUnique({ where: { id }, select: { status: true, resolutionAction: true, resolutionNote: true, reportedBy: true, severity: true } });
  const badType = await request('/api/admin/exceptions', { method: 'POST', token: tok, body: { order_id: orderB, type: 'made_up', description: 'x' } });
  assert.equal(badType.status, 400);
  assert.equal((await request('/api/admin/exceptions', { method: 'POST', token: tok, body: { order_id: orderB, type: 'vehicle_damaged', severity: 'huge', description: 'x' } })).status, 400);
  assert.equal(await db.exception.count({ where: { orderId: orderB } }), 0);
  const reported = await request('/api/admin/exceptions', { method: 'POST', token: tok,
    body: { order_id: orderB, type: 'vehicle_damaged', severity: 'critical', description: 'Synthetic: dent on the rear door' } });
  assert.equal(reported.status, 201, JSON.stringify(reported.data));
  const excId = reported.data.exception.id;
  assert.equal((await orderOf(orderB)).status, 'on_hold');
  assert.equal((await exceptionOf(excId)).severity, 'critical');
  const reportEvent = await db.activityEvent.findFirst({ where: { parentType: 'exception', parentId: excId, eventType: 'exception_created' } });
  assert.equal(reportEvent?.actorName, dispUser.name, 'the report is recorded under the dispatcher’s name (was "admin" for phone sign-ins)');
  const withException = await request(at(orderB) + '?carriers=0', { token: tok });
  assert.ok(withException.data.exceptions.some(e => e.id === excId && e.status === 'open' && e.type === 'vehicle_damaged'));
  pass('Report a problem: unknown type/severity refused (400, nothing saved); saved under the dispatcher’s name; order on hold; listed on the order');

  assert.equal((await request(`/api/admin/exceptions/${excId}/resolve`, { method: 'PATCH', token: tok, body: { action: 'damage_documented' } })).status, 400);
  assert.equal((await exceptionOf(excId)).status, 'open');
  const resolveRace = await Promise.all([1, 2].map(n => request(`/api/admin/exceptions/${excId}/resolve`, { method: 'PATCH', token: tok,
    body: { action: 'damage_documented', note: `Synthetic photos on file (${n})` } })));
  assert.deepEqual(resolveRace.map(r => r.status).sort(), [200, 409], JSON.stringify(resolveRace.map(r => r.data)));
  assert.equal(resolveRace.find(r => r.status === 409).data.code, 'EXCEPTION_ALREADY_RESOLVED');
  assert.equal(await db.activityEvent.count({ where: { parentType: 'exception', parentId: excId, eventType: 'exception_resolved' } }), 1);
  const resolvedRow = await exceptionOf(excId);
  assert.equal(resolvedRow.status, 'resolved'); assert.equal(resolvedRow.resolutionAction, 'damage_documented');
  assert.equal((await db.activityEvent.findFirst({ where: { parentType: 'exception', parentId: excId, eventType: 'exception_resolved' } })).actorName, dispUser.name);
  assert.equal((await orderOf(orderB)).status, 'on_hold', 'resolving does not resume the order (web behaviour)');
  pass('Resolve: a required note is enforced; two people resolving at once -> exactly one applies, the other 409; order stays on hold');

  const orderC = `MOB-STAFF-${runId}-C`; staffOrders.push(orderC);
  await db.order.create({ data: { ...fixture, id: orderC, carrierId: 'MOB-OTHER', carrierCost: 350, status: 'dispatched' } });
  const noShow = await request('/api/admin/exceptions', { method: 'POST', token: tok, body: { order_id: orderC, type: 'carrier_no_show', description: 'Synthetic: carrier did not come' } });
  assert.equal(noShow.status, 201);
  const noShowId = noShow.data.exception.id;
  assert.equal((await request(`/api/admin/exceptions/${noShowId}/resolve`, { method: 'PATCH', token: tok, body: { action: 'reassigned_carrier', newCarrierId: 'MOB-CARRIER', adjustedRate: -5 } })).status, 400);
  assert.equal((await exceptionOf(noShowId)).status, 'open');
  const reassign = await request(at(orderC) + '/assign-carrier', { method: 'POST', token: tok,
    body: { carrier_id: 'MOB-CARRIER', carrier_rate: 380, customer_rate: 500, notify_carrier: false, expected_status: 'on_hold', expected_carrier_id: 'MOB-OTHER' } });
  assert.equal(reassign.status, 200, JSON.stringify(reassign.data));
  const fixed = await request(`/api/admin/exceptions/${noShowId}/resolve`, { method: 'PATCH', token: tok,
    body: { action: 'reassigned_carrier', note: 'Carrier reassigned from route options.', newCarrierId: 'MOB-CARRIER', adjustedRate: 380 } });
  assert.equal(fixed.status, 200, JSON.stringify(fixed.data));
  const orderCNow = await orderOf(orderC);
  assert.equal(orderCNow.carrierId, 'MOB-CARRIER'); assert.equal(Number(orderCNow.carrierCost), 380); assert.equal(orderCNow.status, 'carrier_pending_acceptance');
  assert.equal((await exceptionOf(noShowId)).resolutionAction, 'reassigned_carrier');
  pass('Carrier no-show fixed from the phone: negative rate refused; new carrier assigned on the held order, then the exception resolved as reassigned');

  // Files and PDFs (admin plan phase 0): these routes took only the web cookie. A synthetic PDF in the
  // backend worktree's public/uploads (git-ignored), removed again below.
  const uploads = resolve(mobile, '../central-fleet-backend-mobile/public/uploads/mobile-test');
  mkdirSync(uploads, { recursive: true });
  const pdfBytes = Buffer.from('%PDF-1.4\n% synthetic mobile test document\n%%EOF\n');
  const diskFile = resolve(uploads, `${runId}.pdf`);
  writeFileSync(diskFile, pdfBytes);
  // A new file under public/ makes the development server rebuild once; let that settle before reading it.
  await new Promise(done => setTimeout(done, 2000));
  const doc = await db.document.create({ data: { parentType: 'order', parentId: orderA, documentType: 'other', filename: `mobile-test-${runId}.pdf`,
    fileUrl: `/uploads/mobile-test/${runId}.pdf`, mimeType: 'application/pdf', fileSizeKb: 1 } });
  try {
    const docPath = `${at(orderA)}/documents/${doc.id}`;
    const download = await fetch(base + docPath + '/file', { headers: { Authorization: 'Bearer ' + admin.data.access_token }, signal: AbortSignal.timeout(120000) });
    assert.equal(download.status, 200);
    assert.match(download.headers.get('content-type') ?? '', /pdf/);
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), pdfBytes);
    for (const token of [undefined, 'not-a-token', carrier.data.access_token, customer.data.access_token])
      assert.equal((await request(docPath + '/file', { token })).status, 401);
    assert.equal((await request(`${at(orderA)}/documents/999999999/file`, { token: tok })).status, 404);
    pass('Order document opens with the staff token (same bytes); no token, bad, carrier and customer tokens refused (401)');

    for (const [path, label] of [['/api/admin/invoices/MOB-NO-SUCH-INVOICE/pdf', 'invoice PDF'], ['/api/admin/carrier-payments/999999999/pdf', 'PO PDF']]) {
      assert.equal((await request(path, { token: tok })).status, 403, label + ': dispatcher has no finance');
      assert.equal((await request(path, { token: admin.data.access_token })).status, 404, label + ': admin passes, record not found');
      assert.equal((await request(path, { token: carrier.data.access_token })).status, 401, label + ': carrier');
    }
    assert.equal((await request('/api/admin/carriers/MOB-CARRIER/documents/999999999/file', { token: admin.data.access_token })).status, 404);
    assert.equal((await request('/api/admin/carriers/MOB-CARRIER/documents/999999999/file', { token: customer.data.access_token })).status, 401);
    assert.equal((await request('/api/admin/customers/MOB-CUSTOMER/statement', { token: carrier.data.access_token })).status, 401);
    assert.equal((await request('/api/admin/customers/MOB-CUSTOMER/statement')).status, 401);
    pass('Invoice and PO PDFs need finance on the phone (dispatcher 403, admin reaches the record); carrier documents and statements refuse other accounts');

    const removed = await request(docPath, { method: 'DELETE', token: tok });
    assert.equal(removed.status, 200);
    assert.equal(await db.document.count({ where: { id: doc.id } }), 0);
    assert.equal(existsSync(diskFile), false);
    // The audit entry is written just after the response (Next after()): wait up to 5 s for it.
    let deleteAudit = [];
    for (let i = 0; i < 25 && !deleteAudit.length; i++) {
      deleteAudit = await db.auditLog.findMany({ where: { entityId: orderA, action: 'order.document_deleted' } });
      if (!deleteAudit.length) await new Promise(done => setTimeout(done, 200));
    }
    assert.equal(deleteAudit.length, 1); assert.equal(deleteAudit[0].actorUserId, dispUser.id);
    assert.equal((await request(docPath, { method: 'DELETE', token: carrier.data.access_token })).status, 401);
    pass('Delete an order document from the phone: removed with its file, one audit entry under the dispatcher');
  } finally {
    await db.document.deleteMany({ where: { id: doc.id } }).catch(() => {});
    rmSync(diskFile, { force: true });
  }

  // ---- Admin portal phase 2: a quote from the phone (same endpoints as the web quote page) ----
  const quoteId = `MOB-Q-${runId}`; const qv = `MQV-${runId}`;
  staffQuotes.push(quoteId);
  await db.inquiry.create({ data: { id: quoteId, organizationId: 'MOB-CUSTOMER', pickupCity: 'Toronto', pickupProvince: 'ON', deliveryCity: 'Ottawa', deliveryProvince: 'ON', status: 'new',
    inquiryVehicles: { create: [{ id: qv, vehicleType: 'sedan', year: '2024', make: 'Honda', model: 'Civic', condition: 'running', transportType: 'open' }] } } });
  const qat = `/api/admin/inquiries/${encodeURIComponent(quoteId)}`;
  const quoteOf = () => db.inquiry.findUnique({ where: { id: quoteId }, select: { status: true, exceptionReportedAt: true } });
  const listed = await request('/api/admin/inquiries?page=1&limit=25&status=open&search=' + encodeURIComponent(quoteId), { token: tok });
  assert.equal(listed.status, 200); assert.ok(listed.data.inquiries.some(q => q.id === quoteId)); assert.equal(typeof listed.data.global_counts.new, 'number');
  assert.equal((await request(qat, { token: tok })).data.inquiry.vehicles.length, 1);
  assert.equal((await request(qat, { token: customer.data.access_token })).status, 401);
  pass('Quotes list (open stage, search, counts) and quote detail with the staff token; a customer token is refused');

  const staleQuote = await request(qat, { method: 'PATCH', token: tok, body: { status: 'shopping', expected_status: 'quoted' } });
  assert.equal(staleQuote.status, 409); assert.equal(staleQuote.data.code, 'QUOTE_CHANGED'); assert.equal((await quoteOf()).status, 'new');
  assert.equal((await request(qat, { method: 'PATCH', token: tok, body: { status: 'shopping', expected_status: 'new' } })).status, 200);
  assert.equal((await quoteOf()).status, 'shopping');
  pass('Quote status from the phone: a stale screen is refused (409 QUOTE_CHANGED, nothing written); with the status it showed it moves to Shopping');

  assert.equal((await request(qat + '/exception', { method: 'POST', token: tok, body: { reason: ' ' } })).status, 400);
  assert.equal((await request(qat + '/exception', { method: 'POST', token: tok, body: { reason: 'Synthetic: address unclear' } })).status, 200);
  assert.ok((await quoteOf()).exceptionReportedAt);
  assert.equal((await request(qat, { method: 'PATCH', token: tok, body: { status: 'quoted', expected_status: 'shopping' } })).status, 409);
  assert.equal((await request(qat + '/exception/resolve', { method: 'POST', token: tok, body: { resolution: 'Synthetic: confirmed' } })).status, 200);
  assert.equal((await quoteOf()).exceptionReportedAt, null);
  pass('Quote exception: empty refused; reported (on hold, moving it is refused); resolved and open again');

  const manual = await request(qat + '/rate-quotes', { method: 'POST', token: tok, body: { carrier_id: 'MOB-CARRIER', received_via: 'manual', carrier_rate_sedan: 410, selected: true, notes: 'Synthetic phone rate' } });
  assert.equal(manual.status, 201, JSON.stringify(manual.data));
  const priced = await request(qat + '/vehicles/' + qv, { method: 'PATCH', token: tok, body: { quoted_price: 560 } });
  assert.equal(priced.status, 200, JSON.stringify(priced.data));
  const vehicleRow = await db.inquiryVehicle.findUnique({ where: { id: qv }, select: { quotedPrice: true, quotedCarrierCost: true } });
  assert.equal(Number(vehicleRow.quotedPrice), 560); assert.equal(Number(vehicleRow.quotedCarrierCost), 410);
  const sent = await request(qat + '/send-quote', { method: 'POST', token: tok, body: { notify_customer: false } });
  assert.equal(sent.status, 200, JSON.stringify(sent.data)); assert.equal(sent.data.email_sent, false); assert.equal((await quoteOf()).status, 'quoted');
  pass('Pricing from the phone: manual carrier rate chosen (carrier cost 410), customer price saved, quote sent without an email (Quoted)');

  assert.equal((await request(qat, { method: 'PATCH', token: tok, body: { status: 'accepted', expected_status: 'quoted' } })).status, 200);
  const converted = await request(qat + '/convert', { method: 'POST', token: tok, body: { notify_customer: false, notify_carrier: false } });
  assert.equal(converted.status, 200, JSON.stringify(converted.data));
  const createdOrders = converted.data.created_order_ids ?? [];
  staffOrders.push(...createdOrders);
  assert.equal(createdOrders.length, 1); assert.equal((await quoteOf()).status, 'converted');
  const madeOrder = await db.order.findUnique({ where: { id: createdOrders[0] }, select: { customerPrice: true, carrierId: true } });
  assert.equal(Number(madeOrder.customerPrice), 560); assert.equal(madeOrder.carrierId, 'MOB-CARRIER');
  const again = await request(qat + '/convert', { method: 'POST', token: tok, body: { notify_customer: false, notify_carrier: false } });
  assert.notEqual(again.status, 200); assert.equal(await db.order.count({ where: { id: { in: createdOrders } } }), 1);
  pass('Confirm acceptance, then convert: one order with the customer price and the chosen carrier; a second convert creates nothing');

  // ---- Admin portal phase 2 part 2: new quote, release form, vehicles, lane, notes, files, delete ----
  const newVin = 'MXT' + String(runId).replace(/\D/g, '').padStart(14, '7').slice(-14);
  const vin2 = 'MXU' + newVin.slice(3);
  const madeQuote = await request('/api/admin/inquiries', { method: 'POST', token: tok, body: {
    customer_id: 'MOB-CUSTOMER', pickup_address: '1 Example St', pickup_city: 'Kingston', pickup_province: 'ON',
    delivery_address: '2 Sample Rd', delivery_city: 'Sudbury', delivery_province: 'ON', preferred_date: null, admin_notes: 'Synthetic staff note',
    vehicles: [{ vehicle_type: 'sedan', year: '2024', make: 'Honda', model: 'Civic', vin: newVin, condition: 'running', transport_type: 'open', release_not_required: false }] } });
  assert.equal(madeQuote.status, 201, JSON.stringify(madeQuote.data));
  const newId = madeQuote.data.inquiry.id; staffQuotes.push(newId);
  const nat = `/api/admin/inquiries/${encodeURIComponent(newId)}`;
  assert.ok(['new', 'quoted'].includes((await db.inquiry.findUnique({ where: { id: newId } })).status));
  assert.equal((await request('/api/admin/inquiries', { method: 'POST', token: tok, body: { customer_id: 'MOB-CUSTOMER', pickup_address: '1 Example St', pickup_city: 'Kingston', pickup_province: 'ON',
    delivery_address: '2 Sample Rd', delivery_city: 'Sudbury', delivery_province: 'ON', vehicles: [{ vehicle_type: 'sedan', year: '2024', make: 'Honda', model: 'Civic', vin: 'BAD', condition: 'running', transport_type: 'open' }] } })).status, 400);
  pass('New quote from the phone (staff token): created for the customer with its car and staff note; a bad VIN is refused (400)');

  const pdf = Buffer.from('%PDF-1.4\n% synthetic release form\n%%EOF\n');
  const uploadTo = async (vin) => {
    const form = new FormData(); form.append('document_type', vin ? 'vehicle_release' : 'other'); if (vin) form.append('vehicle_vin', vin);
    form.append('file', new Blob([pdf], { type: 'application/pdf' }), vin ? 'release.pdf' : 'other.pdf');
    const response = await fetch(base + nat + '/attachments', { method: 'POST', body: form, headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(120000) });
    return { status: response.status, data: await response.json().catch(() => null) };
  };
  assert.equal((await uploadTo(newVin)).status, 201);
  assert.equal((await uploadTo('MOBX0000000000000')).status, 400);
  assert.equal((await uploadTo(null)).status, 201);
  await new Promise(done => setTimeout(done, 2000)); // a new file under public/ makes the dev server rebuild once
  const files = (await request(nat + '/attachments', { token: tok })).data.attachments;
  const release = files.find(f => f.document_type === 'vehicle_release' && f.vehicle_vin === newVin); const other = files.find(f => f.source === 'note');
  assert.ok(release && other, JSON.stringify(files));
  for (const file of [release, other]) {
    const got = await fetch(base + nat + '/attachments/' + encodeURIComponent(file.id) + '/file', { headers: { Authorization: 'Bearer ' + tok }, signal: AbortSignal.timeout(120000) });
    assert.equal(got.status, 200, file.id); assert.deepEqual(Buffer.from(await got.arrayBuffer()), pdf);
    assert.equal((await request(nat + '/attachments/' + encodeURIComponent(file.id) + '/file', { token: customer.data.access_token })).status, 401);
  }
  assert.equal((await request(`/api/admin/inquiries/${encodeURIComponent(quoteId)}/attachments/${encodeURIComponent(release.id)}/file`, { token: tok })).status, 404);
  assert.equal((await request(nat + '/attachments/' + encodeURIComponent(other.id), { method: 'DELETE', token: tok })).status, 200);
  assert.equal((await request(nat + '/attachments/' + encodeURIComponent(other.id) + '/file', { token: tok })).status, 404);
  pass('Quote files: release form for the car (a VIN not on the quote refused) and another file; both open with the staff token (same bytes), not with a customer token or through another quote; delete removes it');

  const added = await request(nat + '/vehicles', { method: 'POST', token: tok, body: { vehicle_type: 'suv', year: '2023', make: 'Toyota', model: 'RAV4', vin: vin2, condition: 'running', transport_type: 'open' } });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  assert.equal((await request(nat + '/vehicles', { method: 'POST', token: tok, body: { vehicle_type: 'suv', year: '2023', make: 'Toyota', model: 'RAV4', vin: vin2, condition: 'running', transport_type: 'open' } })).status, 409);
  const addedId = added.data.inquiry.vehicles.find(v => v.vin === vin2).id;
  assert.equal((await request(nat + '/vehicles/' + addedId, { method: 'PATCH', token: tok, body: { transport_type: 'enclosed', condition: 'non_running' } })).status, 200);
  const editedCar = await db.inquiryVehicle.findUnique({ where: { id: addedId } });
  assert.equal(editedCar.transportType, 'enclosed'); assert.equal(editedCar.condition, 'non_running');
  pass('Vehicles from the phone: a car added, the same VIN again refused (409), and only the changed fields edited');

  const lane = await request(nat, { method: 'PATCH', token: tok, body: { pickup_address: '5 Example St', pickup_city: 'Belleville', pickup_province: 'ON', pickup_lat: null, pickup_lng: null,
    delivery_address: '2 Sample Rd', delivery_city: 'Sudbury', delivery_province: 'ON', delivery_lat: null, delivery_lng: null } });
  assert.equal(lane.status, 200, JSON.stringify(lane.data));
  const moved = await db.inquiry.findUnique({ where: { id: newId } });
  assert.equal(moved.pickupCity, 'Belleville'); assert.equal(moved.pickupAddress, '5 Example St');
  assert.equal((await request(nat, { method: 'PATCH', token: tok, body: { pickup_address: '', delivery_address: '2 Sample Rd' } })).status, 400);
  pass('Pickup and delivery edited from the phone; an empty address is refused (400)');

  const noted = await request(nat + '/notes', { method: 'POST', token: tok, body: { content: 'Synthetic note from the phone' } });
  assert.equal(noted.status, 201); assert.equal(noted.data.note.author, dispUser.name);
  assert.equal((await request(nat + '/notes', { method: 'POST', token: tok, body: { content: '  ' } })).status, 400);
  pass('Quote note from the phone is saved under the staff member\'s name (was "Admin"); an empty note is refused');

  assert.equal((await request(nat, { method: 'DELETE', token: tok })).status, 200);
  assert.ok((await db.inquiry.findUnique({ where: { id: newId } })).deletedAt);
  assert.equal((await request(nat, { token: tok })).status, 404);
  assert.equal((await request(qat, { method: 'DELETE', token: tok })).status, 409);
  pass('Delete quote from the phone: removed from the list (soft delete, 404 after); a converted quote cannot be deleted (409)');

  // ---- Admin portal phase 3 part 1: carrier profile from the phone (MOB-OTHER; restored below) ----
  const cat = '/api/admin/carriers/MOB-OTHER';
  carrierBefore = await db.carrier.findUnique({ where: { id: 'MOB-OTHER' }, select: { status: true, preferred: true } });
  const prof = await request(cat, { token: tok });
  assert.equal(prof.status, 200); assert.equal(prof.data.carrier.id, 'MOB-OTHER'); assert.equal(typeof prof.data.summary.active_loads, 'number');
  for (const part of ['/contacts?limit=50', '/documents?limit=25', '/notes?limit=25', '/activity?limit=10', '/grades', '/late-cars'])
    assert.equal((await request(cat + part, { token: tok })).status, 200, part);
  assert.equal((await request(cat, { token: customer.data.access_token })).status, 401);
  assert.equal((await request(cat, { token: carrier.data.access_token })).status, 401);
  pass('Carrier profile with the staff token: profile, contacts, documents, notes, activity, grades and late cars; customer and carrier tokens refused');

  const shown = carrierBefore.status;
  const otherStatus = shown === 'suspended' ? 'active' : 'suspended';
  const staleCarrier = await request(cat + '/status', { method: 'PATCH', token: tok, body: { status: otherStatus, expected_status: shown === 'pending' ? 'invited' : 'pending' } });
  assert.equal(staleCarrier.status, 409); assert.equal(staleCarrier.data.code, 'CARRIER_CHANGED');
  assert.equal((await db.carrier.findUnique({ where: { id: 'MOB-OTHER' } })).status, shown);
  assert.equal((await request(cat + '/status', { method: 'PATCH', token: tok, body: { status: 'suspended', expected_status: shown } })).status, 200);
  assert.equal((await db.carrier.findUnique({ where: { id: 'MOB-OTHER' } })).status, 'suspended');
  assert.equal((await request(cat + '/status', { method: 'PATCH', token: tok, body: { status: 'active', expected_status: 'suspended' } })).status, 200);
  assert.equal((await db.carrier.findUnique({ where: { id: 'MOB-OTHER' } })).status, 'active');
  pass('Carrier status from the phone: a stale screen is refused (409 CARRIER_CHANGED, nothing written); suspend and reinstate apply');

  assert.equal((await request(cat, { method: 'PUT', token: tok, body: { preferred: !carrierBefore.preferred } })).status, 200);
  assert.equal((await db.carrier.findUnique({ where: { id: 'MOB-OTHER' } })).preferred, !carrierBefore.preferred);
  const cnote = await request(cat + '/notes', { method: 'POST', token: tok, body: { content: 'Synthetic carrier note from the phone' } });
  assert.equal(cnote.status, 201); assert.equal(cnote.data.note.author, dispUser.name);
  assert.equal((await request(cat + '/notes', { method: 'POST', token: tok, body: { content: ' ' } })).status, 400);
  assert.ok((await request(cat + '/notes?limit=25', { token: tok })).data.notes.some(n => n.id === cnote.data.note.id));
  carrierNotes.push(cnote.data.note.id);
  pass('Favourite toggled; a carrier note is saved under the staff member\'s name and listed (an empty one refused)');

  assert.equal((await request(cat + '/contacts/abc/send-portal-access', { method: 'POST', token: tok })).status, 400);
  assert.equal((await request(cat + '/contacts/999999999/reset-password', { method: 'POST', token: tok })).status, 404);
  const approveEarly = await request(cat + '/onboarding', { method: 'POST', token: tok, body: { action: 'approve' } });
  assert.ok([404, 409].includes(approveEarly.status), JSON.stringify(approveEarly.data));
  pass('Portal invite and reset link reach the server checks (bad or unknown contact refused, nothing sent); approving an unsigned agreement is refused');

  // ---- Admin portal phase 3 part 2: customers from the phone (MOB-CUSTOMER credit restored; created customer removed below) ----
  const cus = '/api/admin/customers/MOB-CUSTOMER';
  const clist = await request('/api/admin/customers?page=1&limit=25', { token: tok });
  assert.equal(clist.status, 200); assert.ok(clist.data.customers.some(c => c.id === 'MOB-CUSTOMER')); assert.equal(typeof clist.data.total, 'number');
  const csearch = await request('/api/admin/customers?page=1&limit=25&q=MOB-CUSTOMER&type=all', { token: tok });
  assert.equal(csearch.status, 200); assert.ok(csearch.data.customers.some(c => c.id === 'MOB-CUSTOMER'));
  const cprof = await request(cus, { token: tok });
  assert.equal(cprof.status, 200); assert.equal(cprof.data.customer.id, 'MOB-CUSTOMER'); assert.ok(Array.isArray(cprof.data.customer.invoices));
  assert.equal((await request(cus + '/activity?limit=10', { token: tok })).status, 200);
  for (const other of [customer.data.access_token, carrier.data.access_token]) {
    assert.equal((await request('/api/admin/customers?page=1&limit=25', { token: other })).status, 401);
    assert.equal((await request(cus + '/statement?lang=en', { token: other })).status, 401);
  }
  pass('Customers with the staff token: list, search, profile and activity; customer and carrier tokens refused (statement too)');

  const atok = admin.data.access_token;
  assert.equal((await request(cus, { method: 'PUT', token: tok, body: { credit_status: 'on_hold' } })).status, 403);
  creditBefore = (await db.organization.findUnique({ where: { id: 'MOB-CUSTOMER' }, select: { creditStatus: true } })).creditStatus;
  assert.equal((await request(cus, { method: 'PUT', token: atok, body: { credit_status: 'on_hold' } })).status, 200);
  assert.equal((await db.organization.findUnique({ where: { id: 'MOB-CUSTOMER' } })).creditStatus, 'on_hold');
  assert.equal((await request(cus, { method: 'PUT', token: atok, body: { credit_status: 'good' } })).status, 200);
  assert.equal((await db.organization.findUnique({ where: { id: 'MOB-CUSTOMER' } })).creditStatus, 'good');
  assert.equal((await request(cus + '/contacts/abc/send-portal-access', { method: 'POST', token: atok })).status, 400);
  assert.equal((await request(cus + '/contacts/999999999/reset-password', { method: 'POST', token: atok })).status, 404);
  pass('Credit hold put on and removed from the phone (a dispatcher without "Manage customers" is refused, 403); portal invite and reset link reach the server checks (bad or unknown contact refused, nothing sent)');

  const stamp = Date.now();
  const newEmail = `mobile.newcustomer.${stamp}@example.invalid`;
  const made = await request('/api/admin/customers', { method: 'POST', token: atok, body: {
    company_name: `Synthetic Test Customer ${stamp}`, customer_type: 'dealership', primary_address: '1 Example Street', primary_city: 'Toronto', primary_province: 'ON', primary_postal_code: 'A1A 1A1',
    notes: '', primary_contact: { name: 'Synthetic Contact', role: 'gm', phone: '4165550123', email: newEmail },
    billing_contact_different: false, billing_contact: { name: '', role: 'billing', phone: '', email: '' }, additional_contacts: [],
    payment_terms: 'net_30', credit_status: 'good', night_dropoff: null, send_portal_access: false, portal_email: newEmail, welcome_message: '', sendInvite: false,
  } });
  assert.equal(made.status, 201, JSON.stringify(made.data)); createdCustomer = made.data.customer.id; createdContactEmail = newEmail;
  assert.equal(made.data.invite_email.attempted, 0);
  const madeRow = await db.organization.findUnique({ where: { id: createdCustomer }, include: { organizationLocations: true } });
  assert.equal(madeRow.contactEmail, newEmail); assert.equal(madeRow.organizationLocations.length, 1);
  assert.equal((await request('/api/admin/customers', { method: 'POST', token: atok, body: { company_name: 'x', customer_type: 'dealership', primary_contact: { name: 'x' } } })).status, 400);
  pass('New customer from the phone: created with its contact and address, no invite sent when not asked; missing fields refused (400)');

  // ---- Admin portal phase 5: create and edit carriers and customers (synthetic records created here, removed below) ----
  const p5Email = `mobile.newcarrier.${stamp}@example.invalid`;
  const p5Body = { company_name: `Synthetic Test Carrier ${stamp}`, contact_name: 'Synthetic Dispatch', contact_email: p5Email, contact_phone: '5145550111',
    address: '2 Example Road', city: 'Laval', province: 'QC', postal_code: 'H7N 1A1', country: 'CA', insurance_expiry: '2027-06-30', status: 'active', notes: '', portal_access: false, preferred: false };
  assert.equal((await request('/api/admin/carriers', { method: 'POST', token: atok, body: { ...p5Body, contact_email: createdContactEmail } })).status, 409, 'a customer login is not reused for a carrier');
  const p5Made = await request('/api/admin/carriers', { method: 'POST', token: atok, body: p5Body });
  assert.equal(p5Made.status, 201, JSON.stringify(p5Made.data)); createdCarrier = p5Made.data.carrier.id;
  const p5Row = await db.carrier.findUnique({ where: { id: createdCarrier }, include: { carrierLocations: true } });
  assert.equal(p5Row.contactEmail, p5Email); assert.equal(p5Row.carrierLocations.length, 1); assert.equal(p5Row.insuranceExpiry.toISOString().slice(0, 10), '2027-06-30');
  assert.equal((await request('/api/admin/carriers', { method: 'POST', token: atok, body: p5Body })).status, 409, 'the same carrier twice is refused');
  assert.equal((await request('/api/admin/carriers', { method: 'POST', token: atok, body: { company_name: 'x' } })).status, 400);
  pass(`New carrier from the phone: created with its main contact and head office (signup email to the local mail catcher only); a duplicate, a customer's login and missing fields are refused`);

  const p5Car = `/api/admin/carriers/${createdCarrier}`;
  assert.equal((await request(p5Car + '/contacts', { method: 'POST', token: atok, body: { name: 'x', email: createdContactEmail } })).data?.code, 'CUSTOMER_LOGIN');
  const p5Added = await request(p5Car + '/contacts', { method: 'POST', token: atok, body: { name: 'Synthetic Billing', email: `mobile.cbill.${stamp}@example.invalid`, phone: '', role: 'billing', is_primary: false } });
  assert.ok([200, 201].includes(p5Added.status), JSON.stringify(p5Added.data));
  const p5List = (await request(p5Car + '/contacts?limit=50', { token: atok })).data.contacts;
  const p5Bill = p5List.find(c => c.email === `mobile.cbill.${stamp}@example.invalid`); assert.ok(p5Bill && !p5Bill.is_primary);
  assert.equal((await request(p5Car + '/contacts/' + p5Bill.id, { method: 'PUT', token: atok, body: { role: 'accounting', is_primary: true } })).status, 200);
  assert.equal((await db.carrier.findUnique({ where: { id: createdCarrier } })).contactEmail, `mobile.cbill.${stamp}@example.invalid`, 'the new main contact becomes the carrier contact');
  assert.equal((await request(p5Car + '/contacts/' + p5Bill.id, { method: 'DELETE', token: atok })).status, 200);
  assert.equal((await db.carrier.findUnique({ where: { id: createdCarrier } })).contactEmail, p5Email, 'removing the main contact hands it back');
  assert.equal((await request(p5Car + '/contacts/' + p5Bill.id, { method: 'DELETE', token: atok })).status, 404);
  pass('Carrier contacts from the phone: add, edit and make main, remove (the next contact becomes main); a customer login refused (409), removing twice is 404');

  const p5Form = new FormData(); p5Form.append('document_type', 'insurance_cert'); p5Form.append('expiry_date', '2027-09-30');
  p5Form.append('file', new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')], { type: 'application/pdf' }), 'synthetic-insurance.pdf');
  const p5Up = await fetch(base + p5Car + '/documents', { method: 'POST', headers: { Authorization: 'Bearer ' + atok }, body: p5Form, signal: AbortSignal.timeout(120000) });
  assert.ok([200, 201].includes(p5Up.status), await p5Up.text());
  assert.equal((await db.carrier.findUnique({ where: { id: createdCarrier } })).insuranceExpiry.toISOString().slice(0, 10), '2027-09-30');
  const p5NoDate = new FormData(); p5NoDate.append('document_type', 'cargo_insurance');
  p5NoDate.append('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')], { type: 'application/pdf' }), 'x.pdf');
  assert.equal((await fetch(base + p5Car + '/documents', { method: 'POST', headers: { Authorization: 'Bearer ' + atok }, body: p5NoDate })).status, 400);
  const p5Docs = await request(p5Car + '/documents?limit=25', { token: atok });
  assert.ok(p5Docs.data.documents.some(d => d.document_type === 'insurance_cert'));
  const p5Disp = new FormData(); p5Disp.append('document_type', 'other'); p5Disp.append('file', new Blob([Buffer.from('%PDF-1.4\n%%EOF\n')], { type: 'application/pdf' }), 'x.pdf');
  assert.equal((await fetch(base + p5Car + '/documents', { method: 'POST', headers: { Authorization: 'Bearer ' + customer.data.access_token }, body: p5Disp })).status, 401);
  pass('Carrier document upload from the phone: an insurance certificate is saved and updates the insurance date; no expiry date refused (400); a customer token refused');

  const p5Cus = `/api/admin/customers/${createdCustomer}`;
  assert.equal((await request(p5Cus, { method: 'PUT', token: tok, body: { notes: 'x' } })).status, 403);
  const p5Edit = await request(p5Cus, { method: 'PUT', token: atok, body: { company_name: `Synthetic Test Customer ${stamp} Ltd`, billing_email: `mobile.ap.${stamp}@example.invalid`, night_dropoff: 'no', notes: 'Synthetic note' } });
  assert.equal(p5Edit.status, 200, JSON.stringify(p5Edit.data)); assert.equal(p5Edit.data.customer.night_dropoff, 'no');
  const p5Org = await db.organization.findUnique({ where: { id: createdCustomer } });
  assert.equal(p5Org.companyName, `Synthetic Test Customer ${stamp} Ltd`); assert.equal(p5Org.billingEmail, `mobile.ap.${stamp}@example.invalid`); assert.equal(p5Org.notes, 'Synthetic note');
  pass('Customer details from the phone: name, invoice email, night drop-off and note saved (payment terms not sent here: they sync to the accounting system on live); a dispatcher refused (403)');

  assert.equal((await request(p5Cus + '/contacts', { method: 'POST', token: atok, body: { name: 'x', email: p5Email } })).data?.code, 'CARRIER_LOGIN');
  const p5CAdd = await request(p5Cus + '/contacts', { method: 'POST', token: atok, body: { name: 'Synthetic Ops', email: `mobile.ops.${stamp}@example.invalid`, phone: '4165550199', role: 'operations', is_primary: false } });
  assert.ok([200, 201].includes(p5CAdd.status), JSON.stringify(p5CAdd.data)); assert.equal(p5CAdd.data.invite_email.attempted, 1, 'new customers have the portal on, as on the web, so the contact is emailed (local mail catcher only)');
  const p5CId = p5CAdd.data.contact.id;
  assert.equal((await request(p5Cus + '/contacts/' + p5CId, { method: 'PUT', token: atok, body: { role: 'billing', language: 'fr' } })).status, 200);
  assert.equal((await request(p5Cus, { token: atok })).data.customer.contacts.find(c => c.id === p5CId).language, 'fr');
  assert.equal((await request(p5Cus + '/contacts/999999999', { method: 'PUT', token: atok, body: { role: 'billing' } })).status, 404);
  assert.equal((await request(p5Cus + '/contacts/' + p5CId, { method: 'DELETE', token: atok })).status, 200);
  assert.equal((await request(p5Cus + '/contacts/' + p5CId, { method: 'DELETE', token: atok })).status, 404);
  pass('Customer contacts from the phone: add (their portal login emailed, to the local mail catcher), edit role and language, remove; a carrier login refused (409); unknown contact 404 instead of a server error');

  const p5Loc = await request(p5Cus + '/locations', { method: 'POST', token: atok, body: { name: 'Synthetic Lot', address: '3 Example Ave', city: 'Ottawa', province: 'on', postal_code: 'K1A 0B1', contact_name: null, contact_phone: '', is_default: false } });
  assert.ok([200, 201].includes(p5Loc.status), JSON.stringify(p5Loc.data)); const p5LocId = p5Loc.data.location.id;
  assert.equal((await request(p5Cus + '/locations/' + p5LocId, { method: 'PUT', token: atok, body: { city: 'Kanata', is_default: true } })).status, 200);
  const p5Locs = await db.customerLocation.findMany({ where: { organizationId: createdCustomer } });
  assert.equal(p5Locs.find(l => l.id === p5LocId).city, 'Kanata'); assert.equal(p5Locs.filter(l => l.isDefault).length, 1);
  const p5Old = p5Locs.find(l => l.id !== p5LocId);
  assert.equal((await request(p5Cus + '/locations/' + p5LocId, { method: 'DELETE', token: atok })).status, 400, 'the only default cannot be deleted');
  assert.equal((await request(p5Cus + '/locations/' + p5Old.id, { method: 'DELETE', token: atok })).status, 200);
  assert.equal((await request(p5Cus + '/locations/nope-123', { method: 'PUT', token: atok, body: { city: 'x' } })).status, 404);
  pass('Customer addresses from the phone: add, edit and make default, delete; the only default address cannot be deleted (400); unknown address 404');

  // ---- Admin portal phase 6: reading a release form (the local server has no AI key: only the "not set up" answer is checked) ----
  const p6Photo = () => { const f = new FormData(); f.append('file', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])], { type: 'image/jpeg' }), 'release.jpg'); return f; };
  const p6Read = await fetch(base + '/api/admin/orders/read-release-form', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: p6Photo(), signal: AbortSignal.timeout(120000) });
  const p6Body = await p6Read.json();
  assert.equal(p6Read.status, 422, JSON.stringify(p6Body)); assert.match(p6Body.error, /isn't set up/);
  assert.equal((await fetch(base + '/api/admin/orders/read-release-form', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: new FormData() })).status, 400);
  assert.equal((await fetch(base + '/api/admin/orders/read-release-form', { method: 'POST', headers: { Authorization: 'Bearer ' + customer.data.access_token }, body: p6Photo() })).status, 401);
  pass('Release form reading with the staff token: the request reaches the reader, which answers "not set up" on this server (no AI key; nothing saved); no file refused (400); a customer token refused');

  // ---- Admin portal phase 4: exceptions centre, notifications, text messages (synthetic chat removed below) ----
  const p4Centre = await request('/api/admin/exceptions?filter=open&support=0', { token: tok });
  assert.equal(p4Centre.status, 200); assert.ok(Array.isArray(p4Centre.data.exceptions)); assert.equal(typeof p4Centre.data.counts.Open, 'number');
  assert.deepEqual(p4Centre.data.support.customers, []); assert.deepEqual(p4Centre.data.support.orders, []);
  assert.ok(p4Centre.data.exceptions.every(e => e.status === 'open'));
  const p4CentreWeb = await request('/api/admin/exceptions?filter=open', { token: tok });
  assert.ok(p4CentreWeb.data.support.customers.length > 0, 'the web still gets its lists');
  assert.equal((await request('/api/admin/exceptions?filter=open&support=0', { token: customer.data.access_token })).status, 401);
  pass('Exceptions centre: open exceptions with counts; support=0 leaves out the web form lists (the web still gets them); other tokens refused');

  inboxStart = new Date();
  const p4Feed = await request('/api/admin/notifications?limit=100', { token: tok });
  assert.equal(p4Feed.status, 200); assert.ok(Array.isArray(p4Feed.data.items)); assert.equal(typeof p4Feed.data.unread_total, 'number');
  const p4Unread = p4Feed.data.items.find(i => !i.read && !i.resolved);
  if (p4Unread) {
    const p4One = await request('/api/admin/notifications', { method: 'POST', token: tok, body: { action: 'read_one', key: p4Unread.id, limit: 100 } });
    assert.equal(p4One.status, 200); assert.equal(p4One.data.items.find(i => i.id === p4Unread.id).read, true);
  }
  assert.equal((await request('/api/admin/notifications', { method: 'POST', token: tok, body: { action: 'read_one', limit: 100 } })).status, 400);
  const p4All = await request('/api/admin/notifications', { method: 'POST', token: tok, body: { action: 'read_all', limit: 100 } });
  assert.equal(p4All.status, 200); assert.equal(p4All.data.unread_total, 0);
  assert.equal((await request('/api/admin/notifications?limit=100', { token: carrier.data.access_token })).status, 401);
  pass(`Notifications with the staff token: ${p4Feed.data.items.length} items, one marked read, then all; a carrier token refused`);

  const p4Phone = '+15555550' + String(Date.now()).slice(-3);
  const p4Chat = await db.smsConversation.create({ data: { threadKey: 'mobile-test-' + Date.now(), phone: p4Phone, displayName: 'Synthetic Texter', company: 'Synthetic Co',
    messageCount: 2, inboundCount: 1, firstMessageAt: new Date(Date.now() - 120000), lastMessageAt: new Date(Date.now() - 60000), lastDirection: 'inbound',
    lastPreview: 'Synthetic question about a pickup', lastInboundAt: new Date(Date.now() - 60000), lastOutboundAt: new Date(Date.now() - 120000) } });
  chatId = p4Chat.id;
  await db.smsMessage.create({ data: { conversationId: p4Chat.id, fingerprint: 'mt-out-' + p4Chat.id + '-' + Date.now(), direction: 'outbound', body: 'Synthetic hello', sentAt: new Date(Date.now() - 120000), source: 'app', status: 'Delivered' } });
  const p4Inbound = await db.smsMessage.create({ data: { conversationId: p4Chat.id, fingerprint: 'mt-in-' + p4Chat.id + '-' + Date.now(), direction: 'inbound', body: 'Synthetic question about a pickup', sentAt: new Date(Date.now() - 60000), source: 'app', status: 'Received' } });
  const p4Chats = await request('/api/admin/sms/conversations?page=1&limit=25&filter=unread&search=Synthetic%20Texter', { token: tok });
  assert.equal(p4Chats.status, 200, JSON.stringify(p4Chats.data)); assert.ok(p4Chats.data.conversations.some(c => c.id === p4Chat.id && c.unread === 1));
  const p4One = await request(`/api/admin/sms/conversations/${p4Chat.id}`, { token: tok });
  assert.equal(p4One.status, 200); assert.equal(p4One.data.messages.length, 2);
  assert.equal((await request(`/api/admin/sms/conversations/${p4Chat.id}`, { method: 'PATCH', token: tok, body: { read: true } })).status, 200);
  assert.ok((await db.smsConversation.findUnique({ where: { id: p4Chat.id } })).lastReadAt);
  assert.equal((await request('/api/admin/sms/unread', { token: tok })).status, 200);
  const p4Sent = await request(`/api/admin/sms/conversations/${p4Chat.id}/reply`, { method: 'POST', token: tok, body: { text: 'Synthetic reply', lastSeenMessageId: p4Inbound.id } });
  assert.equal(p4Sent.status, 503); assert.equal(p4Sent.data.code, 'sending_off');
  assert.equal(await db.smsMessage.count({ where: { conversationId: p4Chat.id } }), 2);
  for (const p4Other of [customer.data.access_token, carrier.data.access_token]) {
    assert.equal((await request('/api/admin/sms/conversations?page=1&limit=25', { token: p4Other })).status, 401);
    assert.equal((await request(`/api/admin/sms/conversations/${p4Chat.id}/reply`, { method: 'POST', token: p4Other, body: { text: 'x' } })).status, 401);
  }
  pass('Text messages with the staff token: list (unread filter and search), conversation, marked read, unread count; a reply is refused on this server (sending off, nothing sent); other tokens refused');

  await db.user.update({ where: { email: DISPATCHER }, data: { role: 'accounting' } });
  roleSwapped = true;
  assert.equal((await request('/api/admin/exceptions', { method: 'POST', token: tok, body: { order_id: orderA, type: 'other', description: 'must not be saved' } })).status, 403);
  assert.equal(await db.exception.count({ where: { orderId: orderA } }), 0);
  const viewOnly = await request(at(orderA) + '/notes', { method: 'POST', token: tok, body: { content: 'must not be saved' } });
  assert.equal(viewOnly.status, 403);
  assert.equal((await request(at(orderA) + '/status', { method: 'PATCH', token: tok, body: { status: 'on_hold', expected_status: 'needs_carrier' } })).status, 403);
  assert.equal((await request(at(orderA) + '?carriers=0', { token: tok })).status, 200);
  assert.equal(await db.note.count({ where: { parentId: orderA, content: 'must not be saved' } }), 0);
  assert.equal((await orderOf(orderA)).status, 'needs_carrier');
  await db.user.update({ where: { email: DISPATCHER }, data: { role: 'dispatcher' } });
  roleSwapped = false;
  pass('Without "Manage orders" (accounting role) every change, including reporting a problem, is refused (403) and nothing is written; reading still works');

  writeFileSync(resolve(mobile, 'docs/local-staff-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} staff HTTP checks passed.`);
} finally {
  await db.user.update({ where: { email: DISPATCHER }, data: { isActive: true } }).catch(() => {});
  if (roleSwapped) await db.user.update({ where: { email: DISPATCHER }, data: { role: 'dispatcher' } }).catch(() => {});
  // Test orders are closed so they do not fill the board's open columns on later runs.
  if (staffOrders.length) await db.order.updateMany({ where: { id: { in: staffOrders } }, data: { status: 'cancelled' } }).catch(() => {});
  // Test quotes are soft-deleted (as the web's Delete quote does) so they leave the quotes list.
  if (chatId) { await db.smsMessage.deleteMany({ where: { conversationId: chatId } }).catch(() => {}); await db.smsConversation.delete({ where: { id: chatId } }).catch(() => {}); }
  if (inboxStart) {
    const disp = await db.user.findUnique({ where: { email: DISPATCHER }, select: { id: true } });
    if (disp) await db.adminNotificationRead.deleteMany({ where: { userId: disp.id, readAt: { gte: inboxStart } } }).catch(() => {});
  }
  if (creditBefore) await db.organization.update({ where: { id: 'MOB-CUSTOMER' }, data: { creditStatus: creditBefore } }).catch(() => {});
  if (createdCustomer) {
    const contactIds = (await db.orgMembership.findMany({ where: { organizationId: createdCustomer }, select: { contactId: true } }).catch(() => [])).map(m => m.contactId);
    await db.orgMembership.deleteMany({ where: { organizationId: createdCustomer } }).catch(e => console.warn('cleanup memberships', e.message));
    await db.contact.deleteMany({ where: { OR: [{ id: { in: contactIds } }, { email: createdContactEmail }] } }).catch(e => console.warn('cleanup contacts', e.message));
    await db.customerLocation.deleteMany({ where: { organizationId: createdCustomer } }).catch(e => console.warn('cleanup locations', e.message));
    await db.organization.delete({ where: { id: createdCustomer } }).catch(e => console.warn('cleanup customer', e.message));
  }
  if (createdCarrier) {
    rmSync(resolve(mobile, '../central-fleet-backend-mobile/public/uploads/carriers', createdCarrier), { recursive: true, force: true });
    const ids = (await db.carrierMembership.findMany({ where: { carrierId: createdCarrier }, select: { contactId: true } }).catch(() => [])).map(m => m.contactId);
    await db.document.deleteMany({ where: { parentType: 'carrier', parentId: createdCarrier } }).catch(e => console.warn('cleanup carrier documents', e.message));
    await db.carrierMembership.deleteMany({ where: { carrierId: createdCarrier } }).catch(e => console.warn('cleanup carrier memberships', e.message));
    await db.contact.deleteMany({ where: { OR: [{ id: { in: ids } }, { email: { startsWith: 'mobile.cbill.' } }, { email: { startsWith: 'mobile.newcarrier.' } }] } }).catch(e => console.warn('cleanup carrier contacts', e.message));
    for (const model of ['carrierLocation', 'carrierCoverage', 'carrierOnboardingIdentity', 'carrierOnboardingInvitation', 'carrierOnboarding'])
      await db[model].deleteMany({ where: { carrierId: createdCarrier } }).catch(() => {});
    await db.portalInviteToken.deleteMany({ where: { email: { startsWith: 'mobile.newcarrier.' } } }).catch(() => {});
    await db.carrier.delete({ where: { id: createdCarrier } }).catch(async e => {
      console.warn('carrier kept, archived instead:', e.message.split('\n').pop());
      await db.carrier.update({ where: { id: createdCarrier }, data: { deletedAt: new Date(), status: 'inactive' } }).catch(() => {});
    });
  }
  if (carrierBefore) await db.carrier.update({ where: { id: 'MOB-OTHER' }, data: carrierBefore }).catch(() => {});
  if (carrierNotes.length) await db.note.deleteMany({ where: { id: { in: carrierNotes } } }).catch(() => {});
  if (staffQuotes.length) await db.inquiry.updateMany({ where: { id: { in: staffQuotes } }, data: { deletedAt: new Date() } }).catch(() => {});
  // Files the quote checks uploaded (backend worktree public/uploads, git-ignored).
  for (const id of staffQuotes) if (/^[A-Za-z0-9_-]+$/.test(id)) rmSync(resolve(mobile, '../central-fleet-backend-mobile/public/uploads/inquiries', id), { recursive: true, force: true });
  if (staffOrders.length) await db.exception.updateMany({ where: { orderId: { in: staffOrders }, status: 'open' }, data: { status: 'resolved', resolvedAt: new Date() } }).catch(() => {});
  for (const token of sessions) if (token) await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: token } }).catch(() => {});
  await db.$disconnect();
}
