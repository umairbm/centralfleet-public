import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatDay, initials, localToday, relativeDay, timeAgo, vehicleTitle } from '../src/lib/format';
import { loadStage, statusTone, terminalStatus } from '../src/api/contracts';

test('calendar days never shift through the device timezone', () => {
  assert.equal(formatDay('2026-12-02T23:30:00-05:00', '2026-01-01'), 'Wed, Dec 2');
  assert.equal(formatDay('2027-01-04', '2026-12-02'), 'Mon, Jan 4, 2027');
  assert.equal(formatDay(null), null);
  assert.equal(formatDay('not a date'), null);
  assert.equal(localToday(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('relative days cover today, neighbours and month/year boundaries', () => {
  assert.equal(relativeDay('2026-12-02', '2026-12-02'), 'Today');
  assert.equal(relativeDay('2027-01-01T00:00:00Z', '2026-12-31'), 'Tomorrow');
  assert.equal(relativeDay('2026-02-28', '2026-03-01'), 'Yesterday');
  assert.equal(relativeDay('2026-12-09', '2026-12-02'), 'Wed, Dec 9');
});

test('activity times read naturally', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  assert.equal(timeAgo('2026-12-02T11:59:30Z', now), 'just now');
  assert.equal(timeAgo('2026-12-02T11:55:00Z', now), '5 min ago');
  assert.equal(timeAgo('2026-12-02T09:00:00Z', now), '3 h ago');
  assert.equal(timeAgo('2026-12-01T12:00:00Z', now), '1 day ago');
  assert.equal(timeAgo('2026-12-02T13:00:00Z', now), 'just now');
  assert.equal(timeAgo('garbage', now), '');
});

test('vehicle titles and initials fall back gracefully', () => {
  assert.equal(vehicleTitle({ year: '2024', make: 'Toyota', model: null }), '2024 Toyota');
  assert.equal(vehicleTitle({ year: null, make: null, model: null }), 'Vehicle details pending');
  assert.equal(initials('Maple Transport · Demo'), 'MD');
  assert.equal(initials('Québec'), 'QU');
  assert.equal(initials(''), 'CF');
});

test('status tones distinguish action-needed from finished loads', () => {
  assert.equal(statusTone('carrier_pending_acceptance'), 'warning');
  assert.equal(statusTone('delivered'), 'neutral');
  assert.equal(statusTone('in_transit'), 'success');
  assert.equal(statusTone('cancelled'), 'danger');
  assert.equal(statusTone('something_new'), 'neutral');
  assert.deepEqual(['carrier_pending_acceptance', 'dispatched', 'in_transit', 'delivered', 'on_hold'].map(loadStage), [-1, 0, 1, 2, null]);
  assert.ok(terminalStatus('delivered') && terminalStatus('cancelled') && !terminalStatus('dispatched'));
});
