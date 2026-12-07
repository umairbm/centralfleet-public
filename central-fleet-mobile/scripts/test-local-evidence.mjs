import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..'); const backend = resolve(mobile, '../central-fleet-backend-mobile');
const state = JSON.parse(readFileSync(resolve(mobile, '.local/backend.json'), 'utf8')); const url = new URL(state.databaseUrl);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '55432' && /^\/central_fleet_mobile_[a-f0-9]{12}$/.test(url.pathname));
const require = createRequire(resolve(backend, 'package.json')); const { PrismaClient } = require('@prisma/client'); const { createCanvas } = require('@napi-rs/canvas');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } }); const base = 'http://127.0.0.1:3040'; const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
async function request(path, { method = 'GET', body, token, version, form, headers = {} } = {}) {
  const response = await fetch(base + path, { method, signal: AbortSignal.timeout(90000), redirect: 'error', headers: {
    ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(version ? { 'x-load-version': version } : {}), ...headers,
  }, ...(body ? { body: JSON.stringify(body) } : form ? { body: form } : {}) });
  return { status: response.status, data: await response.json().catch(() => null) };
}
const orderId = 'MOB-EVIDENCE-TEST'; const path = '/api/mobile/v1/loads/' + orderId;
const canvas = createCanvas(320, 180); const context = canvas.getContext('2d'); context.fillStyle = '#fff'; context.fillRect(0, 0, 320, 180); context.strokeStyle = '#111'; context.lineWidth = 4; context.beginPath(); context.moveTo(20, 110); context.lineTo(120, 30); context.lineTo(250, 130); context.stroke(); const png = canvas.toBuffer('image/png');
const uploadForm = (uploadId, category = 'dash', phase = 'pickup', contents = png, mime = 'image/png') => { const f = new FormData(); f.set('upload_id', uploadId); f.set('phase', phase); f.set('category', category); f.set('file', new Blob([contents], { type: mime }), 'synthetic.png'); return f; };
try {
  const proof = await request('/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') } });
  assert.equal(proof.status, 200); assert.equal(proof.data.database, url.pathname.slice(1));
  const template = await db.order.findUnique({ where: { id: 'MOB-LOAD-003' } });
  const data = { organizationId: template.organizationId, carrierId: 'MOB-CARRIER', vehicleType: 'sedan', year: '2025', make: 'Toyota', model: 'Corolla', condition: 'running', transportType: 'open', pickupAddress: 'Synthetic pickup', pickupCity: 'Toronto', pickupProvince: 'ON', deliveryAddress: 'Synthetic delivery', deliveryCity: 'Montreal', deliveryProvince: 'QC', customerPrice: 1000, carrierCost: 800, status: 'dispatched', liveTrackingEnabled: false };
  await db.order.upsert({ where: { id: orderId }, create: { id: orderId, ...data }, update: { ...data, pickupOdometer: null, deliveryOdometer: null, deliveryReceivedBy: null, deliverySignatureUrl: null, deliverySignedAt: null } });
  await db.orderPhoto.deleteMany({ where: { orderId } }); await db.activityEvent.deleteMany({ where: { parentType: 'order', parentId: orderId } }); await db.orderDeliveryPromise.deleteMany({ where: { orderId } });
  const login = await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.email, password: state.password } }); assert.equal(login.status, 200); const token = login.data.access_token;
  const other = await request('/api/mobile/auth/login', { method: 'POST', body: { email: state.otherEmail, password: state.password } }); const otherToken = other.data.access_token;
  const detail = async () => (await request('/api/carriers/loads/' + orderId, { token })).data.order;
  let load = await detail();
  const pickup = { status: 'in_transit', parked: true, operation_id: randomUUID(), photo_ids: [], pickup_report: { no_damage: true, odometer: 48250, odometer_unit: 'km' } };
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: pickup })).status, 400); pass('Pickup refuses missing dashboard evidence');
  const uploadId = randomUUID();
  const uploads = await Promise.all(Array.from({ length: 2 }, () => request(path + '/evidence', { method: 'POST', token, form: uploadForm(uploadId) })));
  assert.ok(uploads.every(result => result.status === 200)); assert.equal(uploads[0].data.evidence.id, uploads[1].data.evidence.id);
  assert.equal(await db.orderPhoto.count({ where: { orderId } }), 1); const photoId = uploads[0].data.evidence.id;
  pass('Concurrent upload replay saves one private photo record');
  assert.equal((await request(path + '/evidence', { method: 'POST', token, form: uploadForm(uploadId, 'other') })).status, 409);
  assert.equal((await request(path + '/evidence', { method: 'POST', token, form: uploadForm(randomUUID(), 'other', 'pickup', Buffer.from('fake PNG')) })).status, 400);
  assert.equal((await request(path + '/evidence', { token: otherToken })).status, 404);
  assert.equal((await fetch(base + path + '/evidence/' + photoId)).status, 401);
  assert.equal((await fetch(base + path + '/evidence/' + photoId, { headers: { Authorization: 'Bearer ' + otherToken } })).status, 404);
  const original = await fetch(base + path + '/evidence/' + photoId, { headers: { Authorization: 'Bearer ' + token } }); assert.equal(original.status, 200); assert.ok(original.headers.get('content-disposition').startsWith('attachment')); assert.deepEqual(Buffer.from(await original.arrayBuffer()), png);
  assert.equal((await request(path + '/evidence/' + photoId + '?thumbnail=1', { token })).status, 200); pass('Image validation, replay hash, private download and cross-carrier denial');
  const falseDamage = { ...pickup, operation_id: randomUUID(), photo_ids: [photoId], pickup_report: { ...pickup.pickup_report, no_damage: false, damage_photos: 99 } };
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: falseDamage })).status, 400); pass('Client-reported photo counts cannot replace real damage evidence');
  // The per-load tracking guard applies only while the server tracking switch is on (web parity).
  // With the switch off the report is allowed, so the request is not sent here; test:carrier:local covers that path.
  const trackingSwitch = (await request('/api/mobile/v1/me', { token })).data?.features?.live_tracking === true;
  if (trackingSwitch) {
    await db.order.update({ where: { id: orderId }, data: { liveTrackingEnabled: true } }); load = await detail();
    assert.equal((await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: { ...pickup, operation_id: randomUUID(), photo_ids: [photoId], live_tracking_enabled: false } })).status, 400);
    await db.order.update({ where: { id: orderId }, data: { liveTrackingEnabled: false } }); load = await detail(); pass('Required tracking cannot be switched off by the mobile report');
  } else pass('Tracking switch is off on this server: per-load tracking guard not applicable');
  const command = { ...pickup, operation_id: randomUUID(), photo_ids: [photoId] }; const pickupVersion = load.updated_at;
  const completions = await Promise.all(Array.from({ length: 2 }, () => request(path + '/status', { method: 'PATCH', token, version: pickupVersion, body: command })));
  assert.ok(completions.every(result => result.status === 200), JSON.stringify(completions.map(r => ({ status: r.status, error: r.data?.error }))));
  assert.equal(await db.activityEvent.count({ where: { parentId: orderId, metadata: { path: ['kind'], equals: 'picked_up' } } }), 1);
  assert.equal((await detail()).pickup_odometer, 48250); pass('Concurrent pickup confirmation commits one status event and persists odometer');
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: pickupVersion, body: { ...command, pickup_report: { ...command.pickup_report, odometer: 1 } } })).status, 409);
  assert.equal((await request(path + '/completions/' + command.operation_id, { token })).data.confirmed, true); pass('Lost-response receipt lookup and changed-payload replay rejection');
  load = await detail();
  const delivery = { status: 'delivered', parked: true, operation_id: randomUUID(), photo_ids: [], delivery_report: { no_damage: true, odometer_unit: 'km', received_by: 'Synthetic Receiver', signature: 'data:image/png;base64,' + png.toString('base64'), receiver_unavailable: false } };
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: pickupVersion, body: delivery })).status, 409);
  const blank = createCanvas(200, 100); const blankCtx = blank.getContext('2d'); blankCtx.fillStyle = '#fff'; blankCtx.fillRect(0, 0, 200, 100);
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: { ...delivery, delivery_report: { ...delivery.delivery_report, signature: 'data:image/png;base64,' + blank.toBuffer('image/png').toString('base64') } } })).status, 400); pass('Stale delivery and blank signature are rejected');
  const signed = await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: delivery }); assert.equal(signed.status, 200, signed.data?.error);
  const stored = await db.order.findUnique({ where: { id: orderId } }); assert.equal(stored.status, 'delivered'); assert.equal(stored.deliveryReceivedBy, 'Synthetic Receiver'); assert.ok(stored.deliverySignatureUrl.startsWith('/private-mobile-signatures/'));
  assert.equal((await fetch(base + stored.deliverySignatureUrl)).status, 404); assert.deepEqual(readFileSync(resolve(backend, 'storage/mobile-evidence', stored.deliverySignatureUrl.split('/').pop())), png);
  assert.equal((await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: delivery })).status, 200);
  assert.equal(await db.activityEvent.count({ where: { parentId: orderId, metadata: { path: ['kind'], equals: 'delivered' } } }), 1); pass('Signed delivery stores a private receipt and replays without a duplicate event');
  await db.order.update({ where: { id: orderId }, data: { status: 'in_transit' } }); load = await detail();
  const unavailable = { ...delivery, operation_id: randomUUID(), delivery_report: { no_damage: true, odometer_unit: 'km', receiver_unavailable: true, unavailable_reason: 'Synthetic receiver was absent from the site.' } };
  const unavailableResult = await request(path + '/status', { method: 'PATCH', token, version: load.updated_at, body: unavailable }); assert.equal(unavailableResult.status, 200, unavailableResult.data?.error);
  const unsigned = await db.order.findUnique({ where: { id: orderId } }); assert.equal(unsigned.deliverySignatureUrl, null); assert.equal(unsigned.deliveryReceivedBy, null); pass('Explicit receiver-unavailable reason never substitutes an old signature');
  await db.order.update({ where: { id: orderId }, data: { carrierId: 'MOB-OTHER' } });
  assert.equal((await request(path + '/evidence/' + photoId + '?thumbnail=1', { token })).status, 404); pass('Reassignment revokes the prior carrier’s evidence access');
  await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: login.data.refresh_token } }); await request('/api/mobile/auth/logout', { method: 'POST', body: { refresh_token: other.data.refresh_token } });
  writeFileSync(resolve(mobile, 'docs/local-evidence-verification.json'), JSON.stringify({ date: '2026-12-02', environment: 'isolated synthetic Docker database', live_requests: 0, restored_database_writes: 0, checks }, null, 2) + '\n');
} finally { await db.$disconnect(); }
