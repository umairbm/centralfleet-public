import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allStaffModules, staffModuleAllowed, staffModuleGroups, webAdminUrl } from '../src/features/staff/modules';
import { carrierDocumentPath, carrierPaymentPdfPath, customerStatementPath, invoicePdfPath, orderDocumentPath, staffFilePath } from '../src/features/staff/file-paths';

const keys = (permissions: string[]) => staffModuleGroups(permissions).flatMap(group => group.modules.map(module => module.key));

test('the hub shows only modules the web page rules allow', () => {
  // Dispatcher-like: orders and carriers only. Notifications are open to every staff member, like the web.
  assert.deepEqual(keys(['orders.view', 'orders.manage', 'carriers.view']), ['exceptions', 'notifications']);
  assert.deepEqual(keys([]), ['notifications']);
  const accounting = keys(['finance.view', 'customers.view', 'expenses.view']);
  assert.ok(accounting.includes('finance') && accounting.includes('customers') && accounting.includes('expenses'));
  assert.ok(!accounting.includes('expense-approvals') && !accounting.includes('quotes'));
  assert.ok(keys(['expenses.review']).includes('expense-approvals'));
  assert.ok(staffModuleAllowed({ any: ['a', 'b'] }, ['b']) && !staffModuleAllowed({ any: ['a'] }, ['b']));
});

test('groups keep their order and drop empty ones', () => {
  const groups = staffModuleGroups(['inquiries.view', 'analytics.view']).map(group => group.group);
  assert.deepEqual(groups, ['operations', 'insights']);
});

test('every module points to a web admin page the web link builder accepts', () => {
  const seen = new Set<string>();
  for (const module of allStaffModules()) {
    assert.ok(!seen.has(module.key), `duplicate ${module.key}`); seen.add(module.key);
    assert.ok(webAdminUrl('https://centralfleet.ca', module.web), module.web);
  }
});

test('web admin links stay on the app server and on /admin', () => {
  assert.equal(webAdminUrl('https://centralfleet.ca', '/admin/quotes'), 'https://centralfleet.ca/admin/quotes');
  assert.equal(webAdminUrl('http://127.0.0.1:3040', '/admin'), 'http://127.0.0.1:3040/admin');
  assert.equal(webAdminUrl('https://centralfleet.ca', '/admin/orders/MOB-1?tab=docs'), 'https://centralfleet.ca/admin/orders/MOB-1?tab=docs');
  for (const bad of ['//evil.example/admin', 'https://evil.example/admin', '/admin/../portal', '/admin/%2e%2e/x', '/api/admin/orders', '/administrator', 'javascript:alert(1)', '/admin/a b'])
    assert.equal(webAdminUrl('https://centralfleet.ca', bad), null, bad);
  assert.equal(webAdminUrl(null, '/admin'), null);
});

test('staff file paths are the fixed admin routes', () => {
  assert.equal(orderDocumentPath('MOB LOAD/1', 7), '/api/admin/orders/MOB%20LOAD%2F1/documents/7/file');
  assert.equal(carrierDocumentPath('C-1', '3'), '/api/admin/carriers/C-1/documents/3/file');
  assert.equal(invoicePdfPath('INV-20260310-0001'), '/api/admin/invoices/INV-20260310-0001/pdf');
  assert.equal(carrierPaymentPdfPath(12), '/api/admin/carrier-payments/12/pdf');
  assert.equal(customerStatementPath('ORG-1'), '/api/admin/customers/ORG-1/statement');
  assert.equal(customerStatementPath('ORG-1', { from: '2026-01-01', to: '2026-12-31' }), '/api/admin/customers/ORG-1/statement?from=2026-01-01&to=2026-12-31');
  for (const bad of [() => orderDocumentPath('O', 0), () => orderDocumentPath('O', 'x'), () => carrierPaymentPdfPath(1.5), () => invoicePdfPath(' '),
    () => customerStatementPath('ORG-1', { from: '01/01/2026' }), () => customerStatementPath('')]) assert.throws(bad);
});

test('server-provided staff file links are followed only in the fixed shapes', () => {
  for (const ok of ['/api/admin/orders/MOB-LOAD-001/documents/4/file', '/api/admin/carriers/C-1/documents/2/file', '/api/admin/invoices/INV-1/pdf', '/api/admin/carrier-payments/9/pdf'])
    assert.equal(staffFilePath(ok), ok);
  for (const bad of ['https://evil.example/api/admin/invoices/1/pdf', '/api/admin/orders/../documents/1/file', '/api/admin/orders/%2e%2e/documents/1/file',
    '/api/admin/orders/A/documents/1/file?x=1', '/api/admin/users/1', '/uploads/a.pdf', '/api/admin/carrier-payments/x/pdf']) assert.throws(() => staffFilePath(bad), bad);
});
