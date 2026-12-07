import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DRAFT_MAX_AGE_MS, draftKey, isEmptyDraft, parseDraft, type InspectionDraft } from '../src/features/loads/draft-model';

const target = { scope: 'carrier-1', loadId: 'CF-1042', phase: 'pickup' as const };
const now = Date.parse('2026-12-02T12:00:00Z');
const draft = (overrides: Partial<InspectionDraft> = {}): InspectionDraft => ({
  v: 1, ...target, savedAt: new Date(now - 60_000).toISOString(), parked: true, noDamage: false, odometer: '48250', unit: 'km', unreadable: false,
  receiver: '', signature: null, unavailable: false, reason: '', tag: '', excluded: [3],
  pendingPhoto: { uri: 'file:///drafts/a.jpg', uploadId: '9b2f4c1e-8a3d-4e5f-9a1b-2c3d4e5f6a7b', category: 'damage' },
  pendingCompletion: { operationId: '1f2e3d4c-5b6a-4789-8abc-def012345678', body: { status: 'in_transit' }, version: '2026-12-01T10:00:00.000Z' },
  ...overrides,
});

test('a saved draft round-trips, including an unresolved confirmation', () => {
  assert.deepEqual(parseDraft(JSON.stringify(draft()), target, now), draft());
});

test('drafts never cross accounts, loads or stops, and expire', () => {
  const raw = JSON.stringify(draft());
  assert.equal(parseDraft(raw, { ...target, scope: 'carrier-2' }, now), null);
  assert.equal(parseDraft(raw, { ...target, loadId: 'CF-1043' }, now), null);
  assert.equal(parseDraft(raw, { ...target, phase: 'delivery' }, now), null);
  assert.equal(parseDraft(raw, target, now + DRAFT_MAX_AGE_MS + 60_000), null);
  assert.equal(parseDraft(JSON.stringify(draft({ savedAt: new Date(now + 3_600_000).toISOString() })), target, now), null);
});

test('malformed drafts are rejected; invalid optional parts are dropped', () => {
  assert.equal(parseDraft('{not json', target, now), null);
  assert.equal(parseDraft(JSON.stringify({ ...draft(), parked: 'yes' }), target, now), null);
  assert.equal(parseDraft(JSON.stringify(draft({ signature: 'https://evil.example/sig.png' })), target, now), null);
  assert.equal(parseDraft(JSON.stringify({ ...draft(), excluded: ['1'] }), target, now), null);
  const loose = parseDraft(JSON.stringify({ ...draft(), pendingPhoto: { uri: 'x', uploadId: 'not-a-uuid', category: 'dash' }, pendingCompletion: { operationId: 'nope' } }), target, now)!;
  assert.equal(loose.pendingPhoto, null);
  assert.equal(loose.pendingCompletion, null);
});

test('draft keys are filesystem-safe and distinct per identity', () => {
  assert.match(draftKey({ scope: 'a', loadId: '../../etc/passwd', phase: 'pickup' }), /^[A-Za-z0-9_-]+$/);
  assert.notEqual(draftKey({ scope: 'a', loadId: 'X/1', phase: 'pickup' }), draftKey({ scope: 'a', loadId: 'X_1', phase: 'pickup' }));
  assert.notEqual(draftKey(target), draftKey({ ...target, scope: 'carrier-2' }));
});

test('an untouched form is not worth saving', () => {
  const empty = draft({ parked: false, noDamage: null, odometer: '', unit: null, excluded: [], pendingPhoto: null, pendingCompletion: null });
  assert.ok(isEmptyDraft(empty));
  assert.ok(!isEmptyDraft({ ...empty, odometer: '1' }));
  assert.ok(!isEmptyDraft({ ...empty, pendingCompletion: draft().pendingCompletion }));
});
