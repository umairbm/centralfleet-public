import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardQuery, can, carrierQuery, isBoardStage, staffStatusLabel, staffStatusTone, telHref, type StaffMe } from '../src/api/staff';

test('board pages are bounded, skip map lookups and the carrier list', () => {
  const url = new URL('http://x' + boardQuery('in_transit', 2, { q: 'MOB 1', carrierId: 'C-1' }));
  assert.equal(url.pathname, '/api/admin/orders');
  assert.equal(url.searchParams.get('page'), '2'); assert.equal(url.searchParams.get('limit'), '25');
  assert.equal(url.searchParams.get('map_coords'), '0'); assert.equal(url.searchParams.get('include_carriers'), '0');
  assert.equal(url.searchParams.get('status'), 'in_transit'); assert.equal(url.searchParams.get('q'), 'MOB 1'); assert.equal(url.searchParams.get('carrier_id'), 'C-1');
  assert.equal(new URL('http://x' + boardQuery('all', 1)).searchParams.get('status'), null);
  assert.equal(new URL('http://x' + boardQuery('late', 1, { limit: 3 })).searchParams.get('limit'), '3');
  assert.equal(new URL('http://x' + carrierQuery(1, 'Acme')).searchParams.get('search'), 'Acme');
});

test('board stages are the web columns only', () => {
  assert.ok(isBoardStage('needs_carrier') && isBoardStage('late') && isBoardStage('all'));
  assert.ok(!isBoardStage('anything') && !isBoardStage(undefined));
});

test('status words follow the web board, including the dispatched split', () => {
  assert.equal(staffStatusLabel({ status: 'needs_carrier', carrier_ack_status: null }), 'Unassigned');
  assert.equal(staffStatusLabel({ status: 'dispatched', carrier_ack_status: 'pending' }), 'Dispatched');
  assert.equal(staffStatusLabel({ status: 'dispatched', carrier_ack_status: 'acknowledged' }), 'Awaiting pickup');
  assert.equal(staffStatusLabel({ status: 'dispatched', carrier_ack_status: null }), 'Awaiting pickup');
  assert.equal(staffStatusLabel({ status: 'carrier_pending_acceptance', carrier_ack_status: null }), 'Dispatched');
  assert.equal(staffStatusLabel({ status: 'retrieval_pending', carrier_ack_status: null }), 'retrieval pending');
  assert.equal(staffStatusTone('needs_carrier'), 'danger'); assert.equal(staffStatusTone('in_transit'), 'success');
});

test('permissions come from the server list; missing data means no access', () => {
  const me = { ok: true, staff: { id: 1, name: 'A', email: 'a@example.invalid', role: 'dispatcher', role_label: 'Dispatcher' }, permissions: ['orders.view'] } satisfies StaffMe;
  assert.ok(can(me, 'orders.view')); assert.ok(!can(me, 'finance.view')); assert.ok(!can(undefined, 'orders.view'));
});

test('phone links keep only dialable characters', () => {
  assert.equal(telHref('(416) 555-0100 ext'), 'tel:4165550100'); assert.equal(telHref('+1 416 555 0100'), 'tel:+14165550100');
});
