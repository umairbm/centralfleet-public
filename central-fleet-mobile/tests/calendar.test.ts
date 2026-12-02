import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarMonth } from '../src/components/calendar-dates';

test('calendar aligns leap February and excludes impossible dates', () => {
  const { days } = calendarMonth(2028, 1);
  assert.equal(days.length, 42);
  assert.equal(days[2], '2028-02-01');
  assert.equal(days.filter(Boolean).length, 29);
  assert.ok(days.includes('2028-02-29'));
  assert.equal(calendarMonth(2027, 1).days.filter(Boolean).length, 28);
});

test('calendar handles year boundaries and preserves date-only values', () => {
  const january = calendarMonth(2026, 12);
  assert.equal(january.days.find(Boolean), '2027-01-01');
  assert.equal(calendarMonth(2027, -1).days.find(Boolean), '2026-12-01');
  assert.ok(january.days.filter(Boolean).every(date => /^\d{4}-\d{2}-\d{2}$/.test(date!)));
});
