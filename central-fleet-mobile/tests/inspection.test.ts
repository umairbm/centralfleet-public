import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectionOdometer } from '../src/features/loads/inspection-validation';
test('odometer entries preserve zero and reject fractional, negative and out-of-range values', () => {
  assert.equal(inspectionOdometer('0', false, true), 0);
  assert.equal(inspectionOdometer('48,250', false, true), 48250);
  assert.equal(inspectionOdometer('', true, true), null);
  assert.equal(inspectionOdometer('', false, false), null);
  for (const value of ['', '-1', '2.5', '2000000', 'abc']) assert.throws(() => inspectionOdometer(value, false, true));
});
