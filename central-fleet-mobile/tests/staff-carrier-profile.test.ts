import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  carrierStatusActions, contactInvitePath, contactResetPath, hasEmail, insuranceDaysLeft, insuranceNote, liveDocuments, sortedContacts, statusChangeBody,
  type CarrierContact, type CarrierDocument,
} from '../src/api/staff-carrier-profile';

const MANAGE = ['carriers.view', 'carriers.manage'];

test('status menu: the web\'s Activate / Suspend / Reinstate, only with "Manage carriers"', () => {
  assert.deepEqual(carrierStatusActions('active', MANAGE), ['suspend']);
  assert.deepEqual(carrierStatusActions('pending', MANAGE), ['activate', 'suspend']);
  assert.deepEqual(carrierStatusActions('suspended', MANAGE), ['reinstate']);
  assert.deepEqual(carrierStatusActions('active', ['carriers.view']), []);
  assert.deepEqual(statusChangeBody('reinstate', 'suspended'), { status: 'active', expected_status: 'suspended' });
  assert.deepEqual(statusChangeBody('suspend', 'active'), { status: 'suspended', expected_status: 'active' });
});

test('insurance: days left and the note shown', () => {
  assert.equal(insuranceDaysLeft('2026-12-21', '2026-12-11'), 10);
  assert.equal(insuranceDaysLeft('2026-12-01T00:00:00Z', '2026-12-11'), -10);
  assert.equal(insuranceDaysLeft(null, '2026-12-11'), null);
  assert.equal(insuranceNote(null, '2026-12-11').tone, 'warning');
  assert.equal(insuranceNote('2026-12-01', '2026-12-11').tone, 'danger');
  assert.equal(insuranceNote('2026-12-21', '2026-12-11').tone, 'warning');
  assert.equal(insuranceNote('2027-06-01', '2026-12-11').tone, 'success');
});

test('contacts and documents: primary first, invites need an email, replaced documents hidden, safe paths', () => {
  const c = (id: number, name: string, primary = false, email: string | null = 'a@b.co'): CarrierContact => ({ id, name, role: null, email, phone: null, is_primary: primary });
  assert.deepEqual(sortedContacts([c(1, 'Zed'), c(2, 'Amy'), c(3, 'Bob', true)]).map(x => x.id), [3, 2, 1]);
  assert.equal(hasEmail(c(1, 'x', false, 'not-an-email')), false); assert.equal(hasEmail(c(1, 'x', false, null)), false); assert.equal(hasEmail(c(1, 'x')), true);
  const d = (id: number, status: string, at: string): CarrierDocument => ({ id, document_type: 'other', filename: 'f', file_size_kb: 1, mime_type: null, status, expiry_date: null, uploaded_at: at });
  assert.deepEqual(liveDocuments([d(1, 'valid', '2026-01-01'), d(2, 'replaced', '2026-02-01'), d(3, 'valid', '2026-03-01')]).map(x => x.id), [3, 1]);
  assert.equal(contactInvitePath('C 1', 7), '/api/admin/carriers/C%201/contacts/7/send-portal-access');
  assert.equal(contactResetPath('C1', 7), '/api/admin/carriers/C1/contacts/7/reset-password');
  assert.throws(() => contactInvitePath('C1', 0)); assert.throws(() => contactResetPath('C1', 1.5));
});
