import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectionOdometer, reportRequirements, type ReportState } from '../src/features/loads/inspection-validation';
import { documentPath, safeFilename } from '../src/features/loads/document-path';

test('odometer entries preserve zero and reject fractional, negative and out-of-range values', () => {
  assert.equal(inspectionOdometer('0', false, true), 0);
  assert.equal(inspectionOdometer('48,250', false, true), 48250);
  assert.equal(inspectionOdometer('', true, true), null);
  assert.equal(inspectionOdometer('', false, false), null);
  for (const value of ['', '-1', '2.5', '2000000', 'abc']) assert.throws(() => inspectionOdometer(value, false, true));
});

test('a delivery odometer cannot be below the pickup reading', () => {
  assert.equal(inspectionOdometer('48 900', false, false, 48250), 48900);
  assert.equal(inspectionOdometer('48250', false, false, 48250), 48250);
  assert.throws(() => inspectionOdometer('4825', false, false, 48250), /lower than the pickup reading/);
  assert.equal(inspectionOdometer('', false, false, 48250), null);
  assert.equal(inspectionOdometer('1', true, false, 48250), null);
});

const pickup: ReportState = { phase: 'pickup', parked: true, noDamage: true, categories: ['dash'], odometer: '100', unreadable: false, trackingRequired: false, tag: '', receiver: '', signature: false, unavailable: false, reason: '' };
const unmet = (state: ReportState) => reportRequirements(state).filter(item => !item.met).map(item => item.key);

test('pickup requirements mirror the server contract', () => {
  assert.deepEqual(unmet(pickup), []);
  assert.deepEqual(unmet({ ...pickup, parked: false, categories: [], odometer: '', noDamage: null }), ['parked', 'odometer', 'dash', 'condition']);
  assert.deepEqual(unmet({ ...pickup, odometer: '', unreadable: true }), []);
  assert.deepEqual(unmet({ ...pickup, noDamage: false }), ['damage']);
  assert.deepEqual(unmet({ ...pickup, categories: ['dash', 'damage'] }), ['damage-excluded']);
  assert.deepEqual(unmet({ ...pickup, trackingRequired: true }), ['tag']);
});

test('delivery requires a signed receipt or an explained absence', () => {
  const delivery: ReportState = { ...pickup, phase: 'delivery', categories: [], odometer: '', trackingRequired: true };
  assert.deepEqual(unmet(delivery), ['receipt']);
  assert.deepEqual(unmet({ ...delivery, receiver: 'Jo', signature: true }), []);
  assert.deepEqual(unmet({ ...delivery, unavailable: true, reason: 'shut' }), ['receipt']);
  assert.deepEqual(unmet({ ...delivery, unavailable: true, reason: 'Closed early' }), []);
});

test('document links must stay on this load and API', () => {
  assert.equal(documentPath('/api/carriers/loads/CF%201/documents/12/file', 'CF 1'), '/api/carriers/loads/CF%201/documents/12/file');
  for (const url of ['https://evil.example/api/carriers/loads/CF/documents/1/file', '/api/carriers/loads/OTHER/documents/1/file', '/api/carriers/loads/CF/documents/1/file/../../x', '//evil.example/x'])
    assert.throws(() => documentPath(url, 'CF'));
  assert.equal(safeFilename('../../BOL #12', 'application/pdf'), 'BOL _12.pdf');
  assert.equal(safeFilename('release.PDF', 'application/pdf'), 'release.PDF');
  assert.equal(safeFilename('C:\\temp\\..\\bol.pdf', 'application/pdf'), 'bol.pdf');
  assert.equal(safeFilename('', 'image/png'), 'document.png');
});
