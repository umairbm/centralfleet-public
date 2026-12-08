import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CARRIER_REASSIGN_TYPES, EXCEPTION_PLAYBOOKS, EXCEPTION_TYPE_GROUPS, canReportException, exceptionTypeLabel, isBlockingException,
  reportBody, reportProblem, resolveBody, resolvePlan, resolveProblem, resolvesByReassigning,
} from '../src/api/staff';
import { setLanguage } from '../src/i18n';

const manage = ['orders.view', 'orders.manage'];

test('resolve choices follow the web: carrier problems reassign, playbooks limit the actions, the rest closes with no action', () => {
  for (const type of CARRIER_REASSIGN_TYPES) assert.deepEqual(resolvePlan(type).choices.map(c => c.action), ['reassigned_carrier', 'no_action']);
  assert.deepEqual(resolvePlan('vehicle_damaged').choices.map(c => c.action), ['damage_documented', 'dispute_settled']);
  assert.deepEqual(resolvePlan('vehicle_inoperable').choices.map(c => c.action), ['reassigned_carrier', 'order_cancelled']);
  assert.deepEqual(resolvePlan('customer_cancel_request').choices.map(c => c.action), ['order_cancelled', 'customer_notified']);
  assert.deepEqual(resolvePlan('other').choices.map(c => c.action), ['no_action']);
  assert.deepEqual(resolvePlan('insurance_expired').choices.map(c => c.action), ['no_action']);
  assert.equal(resolvePlan('vehicle_damaged').steps.length, 3);
  assert.ok(resolvesByReassigning('reassigned_carrier') && !resolvesByReassigning('order_cancelled'));
});

test('every playbook action is one the server accepts', () => {
  const server = new Set(['replace_carrier', 'reassigned_carrier', 'rate_adjustment', 'rate_adjusted', 'rate_waived', 'damage_claim', 'damage_documented',
    'accepted_with_damage', 'dispute_settled', 'vehicle_recovered', 'vehicle_returned', 'customer_notified', 'order_cancelled', 'no_action', 'other']);
  for (const [type, playbook] of Object.entries(EXCEPTION_PLAYBOOKS)) {
    assert.equal(playbook.choices.length, 2, type);
    for (const choice of playbook.choices) assert.ok(server.has(choice.action), `${type}: ${choice.action}`);
  }
});

test('resolution checks: a listed action, and a note where the web requires one', () => {
  assert.match(resolveProblem('vehicle_damaged', '', '') ?? '', /Choose how/);
  assert.match(resolveProblem('vehicle_damaged', 'order_cancelled', 'x') ?? '', /suggested resolution/);
  assert.match(resolveProblem('vehicle_damaged', 'damage_documented', '  ') ?? '', /note/);
  assert.equal(resolveProblem('vehicle_damaged', 'damage_documented', 'Photos on file'), null);
  assert.equal(resolveProblem('other', 'no_action', ''), null, 'no action needs no note');
  assert.equal(resolveProblem('carrier_no_show', 'no_action', ''), null);
});

test('resolution body: trimmed note, reassignment carries the new carrier and its rate', () => {
  assert.deepEqual(resolveBody('no_action', '   '), { action: 'no_action' });
  assert.deepEqual(resolveBody('customer_notified', ' Called them '), { action: 'customer_notified', note: 'Called them' });
  assert.deepEqual(resolveBody('reassigned_carrier', 'New carrier', { carrierId: 'C-2', carrierRate: 410 }),
    { action: 'reassigned_carrier', note: 'New carrier', newCarrierId: 'C-2', adjustedRate: 410 });
  assert.equal(resolveBody('other', 'x'.repeat(3000)).note?.length, 2000);
});

test('report: only on moving orders with Manage orders; type and description required', () => {
  assert.ok(canReportException({ status: 'in_transit' }, manage));
  assert.ok(canReportException({ status: 'on_hold' }, manage));
  assert.ok(!canReportException({ status: 'delivered' }, manage));
  assert.ok(!canReportException({ status: 'cancelled' }, manage));
  assert.ok(!canReportException({ status: 'in_transit' }, ['orders.view']));
  assert.match(reportProblem('', 'x') ?? '', /went wrong/);
  assert.match(reportProblem('vehicle_damaged', '  ') ?? '', /Describe/);
  assert.match(reportProblem('vehicle_damaged', 'x'.repeat(5001)) ?? '', /too long/);
  assert.equal(reportProblem('vehicle_damaged', 'Dent on the door'), null);
  assert.deepEqual(reportBody('ORD-1', 'vehicle_damaged', 'critical', '  Dent  '), { order_id: 'ORD-1', type: 'vehicle_damaged', severity: 'critical', description: 'Dent' });
});

test('every report type is a server exception type; blocking follows the web', () => {
  const server = new Set(['carrier_cancelled', 'carrier_non_responsive', 'carrier_no_show', 'carrier_refused_load', 'carrier_over_capacity', 'load_rejected',
    'vehicle_not_ready', 'vehicle_not_available', 'vehicle_inoperable', 'vehicle_missing', 'vehicle_wrong_delivery', 'vehicle_damaged', 'condition_mismatch',
    'delivery_refused', 'delivery_delayed', 'rate_dispute', 'invoice_dispute', 'insurance_expired', 'insurance_expiring_soon', 'carrier_agreement_missing',
    'rate_agreement_expired', 'rate_agreement_expiring_soon', 'route_paused', 'duplicate_vin', 'customer_modification_request', 'customer_cancel_request', 'other']);
  for (const group of EXCEPTION_TYPE_GROUPS) for (const item of group.items) assert.ok(server.has(item.value), item.value);
  assert.ok(isBlockingException({ status: 'open', type: 'vehicle_damaged' }));
  assert.ok(!isBlockingException({ status: 'open', type: 'delivery_delayed' }));
  assert.ok(!isBlockingException({ status: 'resolved', type: 'vehicle_damaged' }));
});

test('type names: built-in, server-configured and French', () => {
  assert.equal(exceptionTypeLabel('vehicle_not_available'), 'Vehicle not at pickup');
  assert.equal(exceptionTypeLabel('customer_cancel_request'), 'Customer cancellation request');
  assert.equal(exceptionTypeLabel('something_new'), 'Something New');
  assert.equal(exceptionTypeLabel('vehicle_damaged', [{ group: 'Vehicle', items: [{ value: 'vehicle_damaged', label: 'Body damage' }] }]), 'Body damage');
  setLanguage('fr');
  try {
    assert.equal(exceptionTypeLabel('vehicle_damaged'), 'Dommage signalé');
    assert.equal(exceptionTypeLabel('route_paused'), 'Trajet en pause');
    assert.match(resolveProblem('other', '', '') ?? '', /Choisissez/);
  } finally { setLanguage('en'); }
});
