import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderQuery } from '../src/api/customer';
import { orderFileProblem, orderInvoiceStatus, orderPricing, orderReleaseNeeded, orderTaxLine, type LinkedInvoice } from '../src/features/customer/order-extras';
import { citySuggestions, estimatorReady, estimatorView, type EstimatorRate } from '../src/features/customer/estimator';
import { defaultsForDealership, demoPreferences, notificationChange, prefillDealership, prefillStops } from '../src/features/customer/preferences';
import { defaultStatementPeriod, statementRequest } from '../src/features/customer/statement-options';
import { bolFileProblem, bolState, carrierMoney, loadInvoiceStatus, telHref } from '../src/features/carrier/load-money';
import type { LoadDetail } from '../src/api/contracts';

const invoice = (extra: Partial<LinkedInvoice> = {}): LinkedInvoice => ({ id: 'INV-1', status: 'sent', total_due: 565, amount: 500, hst_rate: 13, hst_amount: 65, ...extra });

test('order pricing: web arithmetic for tax, total, credit and balance', () => {
  // HST invoice: 500 + 65 = 565, nothing credited, balance due while not paid.
  const hst = orderPricing(500, invoice());
  assert.equal(hst.tax.label, 'HST 13%'); assert.equal(hst.total, 565); assert.equal(hst.credit, 0); assert.equal(hst.balanceDue, 565);
  // A stored total lower than transport + tax is a credit.
  const credit = orderPricing(500, invoice({ total_due: 465 }));
  assert.equal(credit.credit, 100); assert.equal(credit.balanceDue, 465);
  // Paid: no balance. No invoice: "Taxes", no amount, total is the price, not yet issued.
  assert.equal(orderPricing(500, invoice({ status: 'paid' })).balanceDue, null);
  const none = orderPricing(500, null);
  assert.deepEqual(none.tax, { label: 'Taxes', amount: null }); assert.equal(none.total, 500); assert.equal(none.status, 'Not yet issued');
  // GST + QST (fractions are read as percentages), rates of 0 do not show.
  assert.equal(orderTaxLine(invoice({ hst_rate: 0, hst_amount: 0, gst_rate: 0.05, gst_amount: 25, qst_rate: 9.975, qst_amount: 49.88 })).label, 'GST 5% + QST 9.975%');
  assert.equal(orderInvoiceStatus(invoice({ status: 'draft' })), 'Not yet issued');
  assert.equal(orderInvoiceStatus(invoice({ status: 'overdue' })), 'Overdue');
});

test('order documents: release form window and the server file checks', () => {
  assert.equal(orderReleaseNeeded('confirmed'), true);
  for (const status of ['picked_up', 'in_transit', 'delivered', 'cancelled']) assert.equal(orderReleaseNeeded(status), false);
  assert.equal(orderFileProblem({ name: 'release.pdf', mimeType: 'application/pdf', size: 1024 }), null);
  assert.equal(orderFileProblem({ name: 'scan.JPG', mimeType: 'application/octet-stream', size: 1024 }), null);
  assert.ok(orderFileProblem({ name: 'notes.docx', mimeType: 'application/msword', size: 1024 }));
  assert.ok(orderFileProblem({ name: 'big.pdf', mimeType: 'application/pdf', size: 10 * 1024 * 1024 + 1 }));
});

test('orders list: search, cancelled and dealership filters reach the server bounded', () => {
  const url = (filter: Parameters<typeof orderQuery>[0], search: Parameters<typeof orderQuery>[2]) => new URL('https://x' + orderQuery(filter, 2, search)).searchParams;
  const cancelled = url('cancelled', { q: '  2HG   civic ', organizationId: 'ORG-2' });
  assert.equal(cancelled.get('statuses'), 'cancelled'); assert.equal(cancelled.get('status'), null);
  assert.equal(cancelled.get('q'), '2HG civic'); assert.equal(cancelled.get('orgs'), 'ORG-2'); assert.equal(cancelled.get('page'), '2');
  assert.equal(url('all', { q: 'a' }).get('q'), null); // one letter is not a search
  assert.equal(url('all', { q: 'x'.repeat(300) }).get('q')?.length, 100);
});

test('estimator: priced, unpriced and custom routes like the web', () => {
  const rate = (vehicle_type: string, customer_rate: number | null, available = true): EstimatorRate => ({ vehicle_type, label: vehicle_type, customer_rate, available });
  const priced = estimatorView({ ok: true, route_found: true, route_label: 'A → B', rates: [rate('suv', 465), rate('sedan', 425), rate('van', 0)] });
  assert.equal(priced.kind, 'priced');
  if (priced.kind === 'priced') { assert.deepEqual(priced.priced.map(r => r.vehicle_type), ['sedan', 'suv']); assert.deepEqual(priced.unpriced.map(r => r.vehicle_type), ['van']); }
  assert.equal(estimatorView({ ok: true, route_found: true, route_label: 'A → B', rates: [rate('sedan', null, false)] }).kind, 'none');
  assert.equal(estimatorView({ ok: true, route_found: false, route_label: 'A → B', rates: [] }).kind, 'custom');
  assert.equal(estimatorReady('To', 'M'), false); assert.equal(estimatorReady('To', 'Mo'), true);
  assert.deepEqual(citySuggestions(['Montréal', 'Mont-Laurier', 'Lachine', 'Toronto'], 'mont'), ['Montréal', 'Mont-Laurier']);
  assert.deepEqual(citySuggestions(['Montréal'], 'montreal'), []); // already exact (accents ignored)
  assert.deepEqual(citySuggestions(['Montréal'], 'm'), []);
});

test('customer settings: one event sent, dealership change clears stops, prefill only within the dealership', () => {
  const prefs = demoPreferences();
  const change = notificationChange(prefs.notification_prefs, 'invoice_sent', 'sms', true);
  assert.deepEqual(Object.keys(change.body.notification_prefs), ['invoice_sent']);
  assert.equal(change.next.invoice_sent.sms, true); assert.equal(prefs.notification_prefs.invoice_sent.sms, false);
  const defaults = { default_organization_id: 'A', default_pickup_location_id: 'L1', default_delivery_location_id: 'L2' };
  assert.equal(defaultsForDealership(defaults, 'A'), defaults);
  assert.deepEqual(defaultsForDealership(defaults, 'B'), { default_organization_id: 'B', default_pickup_location_id: null, default_delivery_location_id: null });
  assert.equal(prefillDealership(defaults, [{ id: 'B', company_name: 'B' }]), null); // no longer a member
  assert.equal(prefillDealership(defaults, [{ id: 'A', company_name: 'A' }]), 'A');
  const location = (id: string, organization_id: string) => ({ id, organization_id, name: id, address: 'x', city: 'c', province: 'ON', postal_code: 'A1A 1A1', contact_name: null, contact_phone: null, is_default: false });
  const stops = prefillStops(defaults, 'A', [location('L1', 'A'), location('L2', 'B')]);
  assert.equal(stops.pickup?.id, 'L1'); assert.equal(stops.delivery, null);
});

test('statement of account: web default period, date order and parameters', () => {
  assert.deepEqual(defaultStatementPeriod('2026-12-10'), { from: '2026-01-01', to: '2026-12-10' });
  const ok = statementRequest({ from: '2026-01-01', to: '2026-06-30', customerId: 'ORG 2', lang: 'fr' });
  assert.ok('path' in ok);
  if ('path' in ok) { const params = new URL('https://x' + ok.path).searchParams; assert.equal(params.get('customer_id'), 'ORG 2'); assert.equal(params.get('lang'), 'fr'); assert.equal(params.get('from'), '2026-01-01'); }
  assert.deepEqual(statementRequest({ from: '2026-07-01', to: '2026-06-30', lang: 'en' }), { error: 'The start date is after the end date.' });
  assert.ok('error' in statementRequest({ from: '', to: '2026-06-30', lang: 'en' }));
  const noOrg = statementRequest({ from: '2026-01-01', to: '2026-01-01', lang: 'en' });
  assert.ok('path' in noOrg && !noOrg.path.includes('customer_id'));
});

test('carrier load: invoice status words, BOL rules, dispatch call and Today money', () => {
  assert.equal(loadInvoiceStatus(null, false), 'Not submitted');
  assert.equal(loadInvoiceStatus(null, true), 'Invoice received');
  const po = { id: 1, po_number: 'PO-1', status: 'pending', amount: 600, amount_paid: null, balance_due: null, paid_date: null };
  assert.equal(loadInvoiceStatus(po, false), 'Awaiting your invoice');
  assert.equal(loadInvoiceStatus(po, true), 'Invoice received · payment pending');
  assert.equal(loadInvoiceStatus({ ...po, amount_paid: 100, balance_due: 578 }, true), 'Partly paid');
  assert.equal(loadInvoiceStatus({ ...po, status: 'paid' }, true), 'Paid');

  const detail = (status: string, extra: Partial<LoadDetail> = {}) => ({ order: { status } as LoadDetail['order'], documents: [], delivery_signed: null, ...extra });
  assert.equal(bolState(detail('carrier_pending_acceptance')).canUpload, false);
  assert.equal(bolState(detail('dispatched')).canUpload, true);
  const needed = bolState(detail('delivered'));
  assert.equal(needed.needed, true); assert.equal(needed.buttonLabel, 'Upload signed BOL');
  const signed = bolState(detail('delivered', { delivery_signed: { by: 'Sam', at: null } }));
  assert.equal(signed.needed, false); assert.equal(signed.signed, true); assert.equal(signed.buttonLabel, 'Add paper BOL'); assert.equal(signed.signedBy, 'Sam');
  const uploaded = bolState(detail('delivered', { documents: [{ id: 1, filename: 'bol.jpg', label: 'Signed BOL', url: '', document_type: 'carrier_bol' }] }));
  assert.equal(uploaded.needed, false);
  assert.equal(bolFileProblem({ mimeType: 'image/jpeg', size: 2_000_000 }), null);
  assert.ok(bolFileProblem({ mimeType: 'application/msword', size: 10 }));
  assert.ok(bolFileProblem({ mimeType: 'application/pdf', size: 10 * 1024 * 1024 + 1 }));
  assert.equal(telHref('+1-514-556-3597'), 'tel:+15145563597');

  const cash = carrierMoney([{ carrier_cost: 650 }, { carrier_cost: 425.5 }, { carrier_cost: null }],
    [{ status: 'pending', balance_due: 723.2, total: 723.2 }, { status: 'pending', balance_due: null, total: 100 }, { status: 'paid', balance_due: 0, total: 500 }, { status: 'void', balance_due: null, total: 50 }]);
  assert.deepEqual(cash, { owed: 823.2, owedCount: 2, book: 1075.5, unpriced: 1 });
});
