import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  acceptForCarrierBody, canAcceptForCarrier, canEditOrder, financeAccess, invoiceRecipients, laneEdit, laneForm, marginPreview, orderTools,
  parseEmailList, parseMoneyText, priceEdit, sendInvoiceBody, uploadProblem,
} from '../src/api/staff-order';
import { boardQuery, NO_FILTERS, activeFilterCount } from '../src/api/staff';

const MANAGE = ['orders.view', 'orders.manage'];
const lane = {
  vin: '1HGCM82633A004352', pickup_address: '100 Example Ave', pickup_city: 'Toronto', pickup_province: 'ON', pickup_lat: 43.6, pickup_lng: -79.4,
  delivery_address: '200 Example Blvd', delivery_city: 'Montréal', delivery_province: 'QC', delivery_lat: 45.5, delivery_lng: -73.6,
};

test('prices: only changed prices are sent, with the values the screen showed', () => {
  assert.equal(parseMoneyText('$1,250.50'), 1250.5);
  assert.equal(parseMoneyText(''), null);
  assert.equal(parseMoneyText('12.345'), undefined);
  assert.equal(parseMoneyText('-5'), undefined);
  const order = { customer_price: 465, carrier_cost: 360 };
  assert.deepEqual(priceEdit(order, { customerPrice: '465', carrierCost: '360.00' }), { body: {}, changed: false, problem: null });
  assert.deepEqual(priceEdit(order, { customerPrice: '480', carrierCost: '360' }).body, { customer_price: 480, expected: { customer_price: 465 } });
  assert.deepEqual(priceEdit(order, { customerPrice: '465', carrierCost: '' }).body, { carrier_cost: null, expected: { carrier_cost: 360 } });
  assert.match(priceEdit(order, { customerPrice: '', carrierCost: '360' }).problem ?? '', /customer price/);
  assert.match(priceEdit(order, { customerPrice: '465', carrierCost: 'abc' }).problem ?? '', /carrier cost/);
  assert.deepEqual(marginPreview(465, 360), { margin: 105, percent: 22.6 });
  assert.equal(marginPreview(465, null), null);
});

test('lane: a change sends both stops, keeps the unchanged stop on the map and guards all six saved values', () => {
  const same = laneEdit(lane, laneForm(lane));
  assert.equal(same.changed, false);
  const edit = laneEdit(lane, { ...laneForm(lane), deliveryAddress: '300 New Street' });
  assert.equal(edit.problem, null);
  assert.equal(edit.body.pickup_lat, 43.6);
  assert.equal(edit.body.delivery_lat, null);
  assert.equal(edit.body.delivery_address, '300 New Street');
  assert.equal(edit.body.pickup_city, 'Toronto');
  assert.deepEqual(edit.body.expected, {
    pickup_address: '100 Example Ave', pickup_city: 'Toronto', pickup_province: 'ON',
    delivery_address: '200 Example Blvd', delivery_city: 'Montréal', delivery_province: 'QC',
  });
  assert.match(laneEdit(lane, { ...laneForm(lane), pickupCity: ' ' }).problem ?? '', /city is required/);
  assert.match(laneEdit(lane, { ...laneForm(lane), pickupProvince: 'XX' }).problem ?? '', /province/);
});

test('VIN: cleaned, checked like the server, and guarded alone', () => {
  const edit = laneEdit(lane, { ...laneForm(lane), vin: '2t1bu4ee9dc000001' });
  assert.deepEqual(edit.body, { vin: '2T1BU4EE9DC000001', expected: { vin: lane.vin } });
  assert.match(laneEdit(lane, { ...laneForm(lane), vin: '2T1BU4EE9DC00000' }).problem ?? '', /17/);
  assert.match(laneEdit(lane, { ...laneForm(lane), vin: '2T1BU4EE9DC00000O' }).problem ?? '', /I, O or Q/);
});

test('accept for the carrier: only while waiting for that carrier, with dates checked and the carrier guarded', () => {
  const order = { status: 'carrier_pending_acceptance', carrier_id: 'C1', estimated_pickup_date: '2026-12-20', estimated_delivery_date: '2026-12-22' };
  assert.equal(canAcceptForCarrier(order, MANAGE), true);
  assert.equal(canAcceptForCarrier(order, ['orders.view']), false);
  assert.equal(canAcceptForCarrier({ ...order, status: 'dispatched' }, MANAGE), false);
  const form = { pickup: '2026-12-20', delivery: '2026-12-22', note: '', includeCustomer: false, customerName: '', customerPhone: '' };
  assert.deepEqual(acceptForCarrierBody(order, form, '2026-12-11'), { body: { include_customer_details: false, expected_carrier_id: 'C1' }, problem: null });
  const moved = acceptForCarrierBody(order, { ...form, pickup: '2026-12-21', note: ' by phone ' }, '2026-12-11');
  assert.deepEqual(moved.body, { include_customer_details: false, expected_carrier_id: 'C1', estimated_pickup_date: '2026-12-21', note: 'by phone' });
  assert.match(acceptForCarrierBody(order, { ...form, pickup: '2026-12-10' }, '2026-12-11').problem ?? '', /past/);
  assert.match(acceptForCarrierBody(order, { ...form, delivery: '2026-12-19' }, '2026-12-11').problem ?? '', /earlier/);
  assert.match(acceptForCarrierBody(order, { ...form, includeCustomer: true }, '2026-12-11').problem ?? '', /name or phone/);
});

test('what the order screen offers depends on status and permission', () => {
  assert.deepEqual(orderTools({ status: 'dispatched', carrier_id: 'C1' }, ['orders.view']), ['documents', 'tracking']);
  assert.deepEqual(orderTools({ status: 'dispatched', carrier_id: 'C1' }, MANAGE), ['prices', 'lane', 'documents', 'tracking']);
  assert.deepEqual(orderTools({ status: 'carrier_pending_acceptance', carrier_id: 'C1' }, MANAGE)[0], 'accept_for_carrier');
  assert.equal(canEditOrder({ status: 'cancelled' }, MANAGE), false);
  assert.deepEqual(financeAccess(['orders.manage']), { view: false, manage: false });
  assert.deepEqual(financeAccess(['finance.view']), { view: true, manage: false });
  assert.deepEqual(financeAccess(['finance.view', 'orders.manage']), { view: true, manage: true });
});

test('invoice email: default recipients like the web, addresses checked, server fills the template', () => {
  const customer = { id: 'O1', company_name: 'X', contact_name: null, contact_email: 'Main@X.ca', contact_phone: null, payment_terms: null, billing_email: 'billing@x.ca' };
  assert.deepEqual(invoiceRecipients(customer), ['billing@x.ca', 'main@x.ca']);
  assert.deepEqual(invoiceRecipients({ ...customer, invoice_notification_emails: ['ap@x.ca'] }), ['ap@x.ca']);
  assert.deepEqual(parseEmailList('a@x.ca, b@y.ca;a@x.ca'), { emails: ['a@x.ca', 'b@y.ca'], problem: null });
  assert.match(parseEmailList('a@x.ca, nope').problem ?? '', /nope/);
  assert.match(parseEmailList(' ').problem ?? '', /at least one/);
  assert.deepEqual(sendInvoiceBody('CF-1', { id: 'INV-9' }, ['a@x.ca']), { invoiceId: 'INV-9', emailData: { to: ['a@x.ca'], subject: 'Invoice – Order #CF-1' } });
});

test('uploads follow the server limits', () => {
  assert.equal(uploadProblem({ name: 'photo.jpg', size: 1000 }), null);
  assert.match(uploadProblem({ name: 'big.pdf', size: 11 * 1024 * 1024 }) ?? '', /10 MB/);
  assert.match(uploadProblem({ name: 'notes.docx', size: 10 }) ?? '', /PDF or a photo/);
});

test('order list filters become the web list query parameters', () => {
  assert.equal(activeFilterCount(NO_FILTERS), 0);
  const url = new URL('http://x' + boardQuery('all', 1, { filters: { transport: 'enclosed', pickupCity: ' Toronto ', deliveryCity: '', from: '2026-12-01', to: '2026-12-10' } }));
  assert.equal(url.searchParams.get('transport_type'), 'enclosed');
  assert.equal(url.searchParams.get('pickup_city'), 'Toronto');
  assert.equal(url.searchParams.get('delivery_city'), null);
  assert.equal(url.searchParams.get('date_from'), '2026-12-01');
  assert.equal(url.searchParams.get('date_to'), '2026-12-10');
  const bad = new URL('http://x' + boardQuery('all', 1, { filters: { ...NO_FILTERS, from: '2026-12-10', to: '2026-12-01' } }));
  assert.equal(bad.searchParams.get('date_from'), null);
});
