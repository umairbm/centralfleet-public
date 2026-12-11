import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  blankCustomer, customerInvitePath, customerListPath, customerStatementPath, isPastDue, newCustomerBody, newCustomerProblems, sortedLocations, termsLabel,
  type CustomerLocationRow,
} from '../src/api/staff-customers';

test('list path: page, search and type like the web; no empty filters sent', () => {
  assert.equal(customerListPath(1, '', 'all'), '/api/admin/customers?page=1&limit=25');
  assert.equal(customerListPath(2, ' maple ', 'fleet'), '/api/admin/customers?page=2&limit=25&q=maple&type=fleet');
  assert.equal(customerStatementPath('C 1', 'fr'), '/api/admin/customers/C%201/statement?lang=fr');
  assert.equal(customerInvitePath('C1', 3), '/api/admin/customers/C1/contacts/3/send-portal-access');
  assert.throws(() => customerInvitePath('C1', -1));
});

test('new customer: required fields, all-or-nothing address, body as the web sends it', () => {
  const empty = newCustomerProblems(blankCustomer());
  assert.deepEqual(Object.keys(empty).sort(), ['company', 'email', 'name', 'phone']);
  const ok = { ...blankCustomer(), company: ' Sample Motors ', name: 'Pat', email: 'Pat@Example.invalid', phone: '(416) 555-0100' };
  assert.deepEqual(newCustomerProblems(ok), {});
  assert.deepEqual(Object.keys(newCustomerProblems({ ...ok, city: 'Toronto' })).sort(), ['address', 'postal', 'province']);
  assert.deepEqual(newCustomerProblems({ ...ok, address: '1 Main St', city: 'Toronto', province: 'on', postal: 'm5v2t6' }), {});
  const body = newCustomerBody({ ...ok, address: '1 Main St', city: 'Toronto', province: 'on', postal: 'm5v2t6', invite: false });
  assert.equal(body.company_name, 'Sample Motors'); assert.equal(body.primary_contact.email, 'pat@example.invalid');
  assert.equal(body.primary_province, 'ON'); assert.equal(body.primary_postal_code, 'M5V 2T6');
  assert.equal(body.send_portal_access, false); assert.equal(body.sendInvite, false); assert.equal(body.credit_status, 'good');
  assert.equal(newCustomerBody(ok).primary_address, ''); assert.equal(newCustomerBody(ok).sendInvite, true);
});

test('invoices past due, terms labels, default address first', () => {
  assert.equal(isPastDue({ status: 'sent', due_date: '2026-12-01T00:00:00Z' }, '2026-12-11'), true);
  assert.equal(isPastDue({ status: 'paid', due_date: '2026-12-01' }, '2026-12-11'), false);
  assert.equal(isPastDue({ status: 'sent', due_date: '2026-12-11' }, '2026-12-11'), false);
  assert.equal(isPastDue({ status: 'sent', due_date: null }, '2026-12-11'), false);
  assert.equal(termsLabel('net_30', '15th'), 'Net 30 · paid on the 15th'); assert.equal(termsLabel('net_30', null), 'Net 30'); assert.equal(termsLabel(null), '—');
  const l = (id: string, name: string, is_default = false): CustomerLocationRow => ({ id, name, address: '', city: '', province: '', postal_code: '', contact_name: null, contact_phone: null, is_default });
  assert.deepEqual(sortedLocations([l('1', 'B'), l('2', 'A'), l('3', 'Z', true)]).map(x => x.id), ['3', '2', '1']);
});
