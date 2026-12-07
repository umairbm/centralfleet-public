import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addressShort, customerDocumentPath, invoiceStatusLabel, orderBanner, orderQuery, orderStatusLabel, orderStep, quoteBanner, quoteStatusLabel, quoteTotal,
} from '../src/api/customer';

const day = (iso: string) => iso.slice(0, 10);

test('order statuses use the web portal words and steps', () => {
  for (const status of ['needs_carrier', 'pending_customer', 'carrier_pending_acceptance']) {
    assert.equal(orderStatusLabel(status), 'Pending'); assert.equal(orderStep(status), 0);
  }
  assert.equal(orderStatusLabel('dispatched'), 'Confirmed'); assert.equal(orderStep('dispatched'), 1);
  assert.equal(orderStep('in_transit'), 2); assert.equal(orderStep('delivered'), 3);
  assert.equal(orderStep('on_hold'), null); assert.equal(orderStep('cancelled'), null);
  assert.equal(orderBanner({ status: 'confirmed', estimated_pickup_date: '2026-12-09T00:00:00.000Z', estimated_delivery_date: null, actual_delivery_date: null }, day).message,
    'Pickup is scheduled for 2026-12-09.');
  assert.equal(orderBanner({ status: 'on_hold', estimated_pickup_date: null, estimated_delivery_date: null, actual_delivery_date: null }, day).tone, 'danger');
});

test('order list requests are always one bounded page without map lookups', () => {
  const url = new URL('http://x' + orderQuery('active', 2));
  assert.equal(url.pathname, '/api/portal/orders');
  assert.equal(url.searchParams.get('page'), '2'); assert.equal(url.searchParams.get('limit'), '25');
  assert.equal(url.searchParams.get('map_coords'), '0'); assert.equal(url.searchParams.get('status'), 'active');
  assert.equal(new URL('http://x' + orderQuery('all', 1)).searchParams.has('status'), false);
});

test('quotes: labels, banners and totals', () => {
  assert.equal(quoteStatusLabel('sourcing_rates'), 'Preparing your price');
  assert.equal(quoteStatusLabel('sent_to_customer'), 'Ready to accept');
  assert.equal(quoteStatusLabel('superseded'), 'Closed');
  assert.equal(quoteBanner({ status: 'sent_to_customer', valid_until: '2026-12-20' }, day).message, 'Valid until 2026-12-20. Accept to lock in this price.');
  const vehicles = [{}, {}] as never[];
  assert.equal(quoteTotal({ customer_price_total: '1250.50', customer_price_per_unit: '600', vehicles }), 1250.5);
  assert.equal(quoteTotal({ customer_price_total: null, customer_price_per_unit: '600', vehicles }), 1200);
  assert.equal(quoteTotal({ customer_price_total: null, customer_price_per_unit: null, vehicles }), null);
  assert.equal(invoiceStatusLabel('sent'), 'Payment due'); assert.equal(invoiceStatusLabel('overdue'), 'Overdue');
});

test('order documents only follow the protected uploads path', () => {
  assert.equal(customerDocumentPath('/uploads/orders/ORD-1/bol.pdf'), '/api/uploads/orders/ORD-1/bol.pdf');
  for (const bad of ['https://evil.example/uploads/x.pdf', '/uploads/../secrets', '/uploads/a/%2e%2e/b', '/api/admin/x', '//evil.example/uploads/x', '/uploads/']) {
    assert.throws(() => customerDocumentPath(bad), /not supported/, bad);
  }
});

test('quote addresses shorten to city and province', () => {
  assert.equal(addressShort('100 Example St, Toronto, ON M5V 2T6'), 'Toronto, ON');
  assert.equal(addressShort('Montreal, QC'), 'Montreal, QC');
  assert.equal(addressShort(null), 'Address pending');
});
