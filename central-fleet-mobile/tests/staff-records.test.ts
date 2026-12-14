import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankCustomer, newCustomerBody, newCustomerProblems, type CustomerDetail } from '../src/api/staff-customers';
import {
  addressBody, addressProblems, blankAddress, blankCarrier, blankContact, carrierContactPath, contactCreateBody, contactEditBody, contactProblems, countryFor,
  customerContactPath, customerEditBody, customerEditForm, customerEditProblems, customerLocationPath, documentProblem, newCarrierBody, newCarrierProblems,
} from '../src/api/staff-records';

test('new carrier: the web form rules; the address is all or nothing; US states allowed', () => {
  const ok = { ...blankCarrier(), company: 'Sample Haul', name: 'Sam', phone: '514 555 0100', email: 'Dispatch@Example.invalid' };
  assert.deepEqual(newCarrierProblems(ok), {});
  assert.deepEqual(Object.keys(newCarrierProblems(blankCarrier())).sort(), ['company', 'email', 'name', 'phone']);
  assert.deepEqual(Object.keys(newCarrierProblems({ ...ok, city: 'Laval' })).sort(), ['address', 'province']);
  assert.deepEqual(newCarrierProblems({ ...ok, address: '1 Main', city: 'Laval', province: 'qc', postal: 'h7n1a1' }), {});
  assert.deepEqual(newCarrierProblems({ ...ok, address: '1 Main', city: 'Buffalo', province: 'NY', postal: '14201' }), {});
  assert.ok(newCarrierProblems({ ...ok, address: '1 Main', city: 'Buffalo', province: 'NY', postal: 'H7N 1A1' }).postal);
  assert.ok(newCarrierProblems({ ...ok, insuranceExpiry: '2027-13-40' }).insuranceExpiry);
  assert.ok(newCarrierProblems({ ...ok, dot: '12a' }).dot); assert.deepEqual(newCarrierProblems({ ...ok, dot: '1234567', mc: 'mc-123456' }), {});
  assert.equal(newCarrierBody({ ...ok, mc: 'mc-123456' }).mc_number, '123456');
  assert.equal(countryFor('ny'), 'US'); assert.equal(countryFor('QC'), 'CA'); assert.equal(countryFor(''), 'CA');

  const body = newCarrierBody({ ...ok, address: '1 Main', city: 'Laval', province: 'qc', postal: 'h7n1a1', insuranceExpiry: '2027-03-01' });
  assert.equal(body.contact_email, 'dispatch@example.invalid'); assert.equal(body.province, 'QC'); assert.equal(body.postal_code, 'H7N 1A1');
  assert.equal(body.country, 'CA'); assert.equal(body.insurance_expiry, '2027-03-01'); assert.equal(body.portal_access, false); assert.equal(body.status, 'active');
  const bare = newCarrierBody(ok); assert.equal(bare.address, ''); assert.equal(bare.postal_code, ''); assert.equal(bare.insurance_expiry, null);
});

test('new customer: optional billing contact, credit and night drop-off are sent like the web', () => {
  const ok = { ...blankCustomer(), company: 'Sample Motors', name: 'Pat', phone: '4165550100', email: 'pat@example.invalid' };
  assert.deepEqual(newCustomerProblems(ok), {});
  assert.deepEqual(Object.keys(newCustomerProblems({ ...ok, billing: true })).sort(), ['billEmail', 'billName']);
  const plain = newCustomerBody(ok);
  assert.equal(plain.billing_contact_different, false); assert.equal(plain.night_dropoff, null); assert.equal(plain.credit_status, 'good');
  const billed = newCustomerBody({ ...ok, billing: true, billName: 'AP', billEmail: 'AP@Example.invalid', credit: 'on_hold', night: 'no' });
  assert.equal(billed.billing_contact_different, true); assert.equal(billed.billing_contact.email, 'ap@example.invalid'); assert.equal(billed.billing_contact.role, 'billing');
  assert.equal(billed.credit_status, 'on_hold'); assert.equal(billed.night_dropoff, 'no');
});

const customer = {
  id: 'C1', company_name: 'Sample Motors', customer_type: 'dealership', status: 'active', contact_name: 'Pat', contact_email: 'pat@example.invalid', contact_phone: '4165550100',
  billing_email: null, portal_access: true, payment_terms: 'net_30', billing_cycle: '15th', credit_status: 'good', notes_text: null, created_at: null, night_dropoff: 'yes',
  contacts: [], locations: [], orders: [], invoices: [], notes: [], quotes_count: 0, order_stats: { orders_count: 0, active_orders_count: 0, avg_order_value: 0 },
} as CustomerDetail & { night_dropoff: string };

test('customer edit: starts from the profile and sends only what changed', () => {
  const before = customerEditForm(customer);
  assert.equal(before.terms, 'net_30_15'); assert.equal(before.night, 'yes');
  assert.equal(customerEditBody(before, before), null);
  assert.deepEqual(customerEditBody(before, { ...before, company: ' Sample Motors Ltd ', billingEmail: 'AP@Example.invalid' }),
    { company_name: 'Sample Motors Ltd', billing_email: 'ap@example.invalid' });
  assert.deepEqual(customerEditBody(before, { ...before, terms: 'net_45', night: 'unknown', notes: 'x' }), { payment_terms: 'net_45', night_dropoff: null, notes: 'x' });
  assert.deepEqual(customerEditBody({ ...before, billingEmail: 'a@b.ca' }, { ...before, billingEmail: '' }), { billing_email: null });
  assert.deepEqual(Object.keys(customerEditProblems({ ...before, company: '', email: 'x', billingEmail: 'y' })).sort(), ['billingEmail', 'company', 'email']);
});

test('contacts: rules, add body, only changed fields on edit, ids checked', () => {
  const form = { ...blankContact('dispatch'), name: 'Lee', email: 'Lee@Example.invalid' };
  assert.deepEqual(contactProblems(form), {});
  assert.ok(contactProblems({ ...form, phone: '123' }).phone);
  assert.deepEqual(contactCreateBody(form), { name: 'Lee', email: 'lee@example.invalid', phone: '', role: 'dispatch', is_primary: false });
  assert.equal(contactEditBody(form, form, true), null);
  assert.deepEqual(contactEditBody(form, { ...form, primary: true, language: 'fr' }, true), { is_primary: true, language: 'fr' });
  assert.deepEqual(contactEditBody(form, { ...form, language: 'fr', role: 'owner' }, false), { role: 'owner' });
  assert.equal(customerContactPath('C 1', 4), '/api/admin/customers/C%201/contacts/4');
  assert.equal(carrierContactPath('CR1', 9), '/api/admin/carriers/CR1/contacts/9');
  assert.throws(() => carrierContactPath('CR1', 0)); assert.throws(() => customerContactPath('C1', 1.5));
});

test('addresses and documents', () => {
  const form = { ...blankAddress(), name: 'Main lot', address: '1 Main', city: 'Toronto', province: 'on', postal: 'm5v2t6' };
  assert.deepEqual(addressProblems(form), {});
  assert.deepEqual(Object.keys(addressProblems(blankAddress())).sort(), ['address', 'city', 'name', 'postal', 'province']);
  assert.deepEqual(addressBody(form), { name: 'Main lot', address: '1 Main', city: 'Toronto', province: 'ON', postal_code: 'M5V 2T6', contact_name: null, contact_phone: '', is_default: false });
  assert.equal(customerLocationPath('C1', 'LOC-1'), '/api/admin/customers/C1/locations/LOC-1');
  assert.throws(() => customerLocationPath('C1', '../x'));
  assert.ok(documentProblem('insurance_cert', '', true)); assert.ok(documentProblem('other', '', false));
  assert.equal(documentProblem('other', '', true), null); assert.equal(documentProblem('cargo_insurance', '2027-01-31', true), null);
});
