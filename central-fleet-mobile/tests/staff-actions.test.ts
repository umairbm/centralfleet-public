import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assignProblem, blockingExceptions, canRequestUpdate, marginOf, needsDeliveryIntent, orderActions, orderEditBody, orderEditProblem,
  parseRate, routeMatchQuery, statusChangeBody, assignableCarrierQuery, type OrderException,
} from '../src/api/staff';

const manage = ['orders.view', 'orders.manage'];
const base = { carrier_id: null as string | null, actual_pickup_date: null as string | null };
const actionsFor = (status: string, extra: Partial<typeof base> = {}, perms = manage, exceptions: OrderException[] = []) =>
  orderActions({ ...base, ...extra, status }, perms, exceptions).map(item => item.action);
const exception = (type: string, status = 'open'): OrderException => ({ id: 1, type, severity: 'medium', status, description: null, reported_at: '2026-12-01T00:00:00Z' });

test('order actions follow the web admin buttons per status', () => {
  assert.deepEqual(actionsFor('needs_carrier'), ['assign_carrier', 'hold', 'cancel']);
  assert.deepEqual(actionsFor('confirmed'), ['assign_carrier', 'hold', 'cancel']);
  assert.deepEqual(actionsFor('carrier_pending_acceptance', { carrier_id: 'C1' }), ['change_carrier', 'hold', 'cancel']);
  assert.deepEqual(actionsFor('dispatched', { carrier_id: 'C1' }), ['change_carrier', 'mark_in_transit', 'hold', 'cancel']);
  // Picked up: the carrier can no longer be changed (web carrier card hides it).
  assert.deepEqual(actionsFor('in_transit', { carrier_id: 'C1', actual_pickup_date: '2026-12-01' }), ['mark_delivered']);
  assert.deepEqual(actionsFor('on_hold', { carrier_id: 'C1' }), ['change_carrier', 'resume', 'cancel']);
  assert.deepEqual(actionsFor('cancelled', { carrier_id: 'C1' }), ['reopen']);
  assert.deepEqual(actionsFor('delivered', { carrier_id: 'C1', actual_pickup_date: '2026-12-01' }), []);
});

test('no manage permission: no actions at all (view-only staff)', () => {
  assert.deepEqual(actionsFor('needs_carrier', {}, ['orders.view']), []);
});

test('blocking exceptions disable only advancing actions; non-blocking types do not', () => {
  const blocked = orderActions({ ...base, carrier_id: 'C1', status: 'dispatched' }, manage, [exception('damage_reported')]);
  assert.deepEqual(blocked.filter(item => item.blocked).map(item => item.action), ['change_carrier', 'mark_in_transit']);
  assert.ok(!blocked.find(item => item.action === 'cancel')!.blocked);
  assert.ok(!blocked.find(item => item.action === 'hold')!.blocked);
  assert.equal(blockingExceptions([exception('delivery_delayed'), exception('rate_dispute'), exception('damage_reported', 'resolved')]).length, 0);
  const notBlocked = orderActions({ ...base, status: 'needs_carrier' }, manage, [exception('customer_modification_request')]);
  assert.ok(notBlocked.every(item => !item.blocked));
});

test('request update: carrier on a dispatched, open order only', () => {
  assert.equal(canRequestUpdate({ status: 'dispatched', carrier_id: 'C1', dispatched_at: null }), true);
  assert.equal(canRequestUpdate({ status: 'in_transit', carrier_id: 'C1', dispatched_at: null }), true);
  assert.equal(canRequestUpdate({ status: 'carrier_pending_acceptance', carrier_id: 'C1', dispatched_at: null }), false);
  assert.equal(canRequestUpdate({ status: 'on_hold', carrier_id: 'C1', dispatched_at: '2026-12-01T10:00:00Z' }), true);
  assert.equal(canRequestUpdate({ status: 'delivered', carrier_id: 'C1', dispatched_at: '2026-12-01T10:00:00Z' }), false);
  assert.equal(canRequestUpdate({ status: 'dispatched', carrier_id: null, dispatched_at: null }), false);
});

test('status bodies match the web and carry the status the person saw', () => {
  assert.deepEqual(statusChangeBody({ status: 'dispatched' }, 'mark_in_transit', { notifyCustomer: false }),
    { status: 'in_transit', expected_status: 'dispatched', notify_carrier: true, notify_customer: false });
  assert.deepEqual(statusChangeBody({ status: 'in_transit' }, 'mark_delivered'),
    { status: 'delivered', expected_status: 'in_transit', notify_carrier: true, notify_customer: true, create_invoice: true });
  assert.deepEqual(statusChangeBody({ status: 'on_hold' }, 'resume'), { status: 'dispatched', expected_status: 'on_hold' });
  assert.deepEqual(statusChangeBody({ status: 'dispatched' }, 'cancel', { reason: '  sold  ' }), { status: 'cancelled', expected_status: 'dispatched', reason: 'sold' });
  assert.equal(statusChangeBody({ status: 'dispatched' }, 'cancel').reason, null);
  assert.throws(() => statusChangeBody({ status: 'cancelled' }, 'reopen'));
  assert.throws(() => statusChangeBody({ status: 'needs_carrier' }, 'assign_carrier'));
});

test('rates: parsing, required carrier and both rates, margin', () => {
  assert.equal(parseRate('$1,250.50'), 1250.5);
  assert.equal(parseRate('425'), 425);
  for (const bad of ['', '0', '-5', 'abc', '1.234', '1e3', '9999999']) assert.equal(parseRate(bad), null, bad);
  assert.equal(assignProblem({ carrierId: null, carrierRate: '300', customerRate: '400' }), 'Choose a carrier.');
  assert.match(assignProblem({ carrierId: 'C1', carrierRate: '', customerRate: '400' })!, /carrier rate/);
  assert.match(assignProblem({ carrierId: 'C1', carrierRate: '300', customerRate: '0' })!, /customer rate/);
  assert.equal(assignProblem({ carrierId: 'C1', carrierRate: '300', customerRate: '400' }), null);
  assert.deepEqual(marginOf(360, 465), { amount: 105, percent: 22.6 });
  assert.deepEqual(marginOf(500, 400), { amount: -100, percent: -25 });
  assert.equal(marginOf(null, 400), null);
});

test('lane and carrier queries: lane fields, active carriers only', () => {
  const lane = new URLSearchParams(routeMatchQuery({ pickup_city: 'Toronto', pickup_province: 'ON', delivery_city: 'Montréal', delivery_province: 'QC', vehicle_type: 'suv' }).split('?')[1]);
  assert.equal(lane.get('delivery_city'), 'Montréal'); assert.equal(lane.get('vehicle_type'), 'suv');
  const carriers = new URLSearchParams(assignableCarrierQuery(' maple ').split('?')[1]);
  assert.equal(carriers.get('status'), 'active'); assert.equal(carriers.get('search'), 'maple'); assert.equal(carriers.get('limit'), '20');
});

test('order edit: only changed fields, trimmed notes, delivery intent', () => {
  const order = { estimated_pickup_date: '2026-12-10', estimated_delivery_date: '2026-12-12T00:00:00.000Z', pickup_instructions: 'Gate 2', delivery_instructions: null, carrier_id: 'C1' };
  const same = { pickup: '2026-12-10', delivery: '2026-12-12', pickupNotes: ' Gate 2 ', deliveryNotes: '' };
  assert.deepEqual(orderEditBody(order, same), {});
  const moved = orderEditBody(order, { ...same, delivery: '2026-12-14', intent: 'reschedule' });
  assert.deepEqual(moved, { estimated_delivery_date: '2026-12-14', delivery_date_intent: 'reschedule' });
  assert.equal(needsDeliveryIntent(order, moved), true);
  assert.equal(needsDeliveryIntent({ carrier_id: null }, moved), false);
  assert.equal(needsDeliveryIntent(order, orderEditBody(order, { ...same, pickup: '2026-12-11' })), false);
  assert.deepEqual(orderEditBody(order, { ...same, pickupNotes: '', deliveryNotes: 'Call first\r\n' }), { pickup_instructions: null, delivery_instructions: 'Call first' });
});

test('order edit: the web date rules', () => {
  const today = '2026-12-08';
  assert.equal(orderEditProblem({ estimated_pickup_date: '2026-12-07' }, { pickup: '2026-12-07', delivery: '2026-12-12' }, today), 'Pickup date cannot be in the past.');
  assert.equal(orderEditProblem({ estimated_delivery_date: '2026-12-01' }, { pickup: '2026-11-30', delivery: '2026-12-01' }, today), 'Delivery date cannot be in the past.');
  assert.match(orderEditProblem({ estimated_pickup_date: '2026-12-20' }, { pickup: '2026-12-20', delivery: '2026-12-12' }, today)!, /earlier than the pickup/);
  // A past pickup that is not being changed does not block a delivery change (the server checks only sent fields).
  assert.equal(orderEditProblem({ estimated_delivery_date: '2026-12-15' }, { pickup: '2026-12-01', delivery: '2026-12-15' }, today), null);
  assert.equal(orderEditProblem({ pickup_instructions: 'x' }, { pickup: '', delivery: '' }, today), null);
});
