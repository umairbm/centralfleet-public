// Browser walk-through of the staff screens (admin and dispatcher) against the isolated local server.
// Screenshots in _review/staff-*.png. Needs the local test server (3040) and the browser preview on 8084:
//   EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3040 npx expo start --web --port 8084
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const state = JSON.parse(readFileSync(resolve(mobile, '.local/backend.json'), 'utf8'));
const url = new URL(state.databaseUrl);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '55432' && /^\/central_fleet_mobile_[a-f0-9]{12}$/.test(url.pathname));
const attestation = await fetch('http://127.0.0.1:3040/api/mobile/dev/environment', {
  headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') }, signal: AbortSignal.timeout(30000),
});
assert.equal(attestation.status, 200); assert.equal((await attestation.json()).database, url.pathname.slice(1));
const require = createRequire(resolve(mobile, '../central-fleet-backend-mobile/package.json'));
const puppeteer = require('puppeteer');
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
const staffOrders = [];
const executablePath = process.env.CF_CHROME_PATH ?? (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : puppeteer.executablePath());
const browser = await puppeteer.launch({ headless: true, executablePath });
const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
const shots = resolve(mobile, '_review'); mkdirSync(shots, { recursive: true });
let page; const errors = []; const failures = []; const calls = [];

async function signIn(email) {
  const context = await browser.createBrowserContext();
  page = await context.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { const path = new URL(response.url()).pathname; if (path.startsWith('/api/')) { calls.push(path); if (response.status() >= 400) failures.push(`${response.status()} ${path}`); } });
  page.on('request', request => { assert.ok(!new URL(request.url()).hostname.endsWith('centralfleet.ca'), 'No live requests permitted in this test'); });
  page.setDefaultTimeout(60000);
  await page.goto('http://localhost:8084', { waitUntil: 'networkidle0', timeout: 180000 });
  await page.waitForSelector('input[aria-label="Email address"]');
  await page.type('input[aria-label="Email address"]', email);
  await page.type('input[aria-label="Password"]', state.password);
  await page.locator('[role="button"][aria-label="Sign in"]').click();
}
const text = needle => page.waitForFunction(n => document.body.innerText.includes(n), {}, needle);
const shot = name => page.screenshot({ path: resolve(shots, `staff-${name}.png`) });

try {
  await signIn('mobile.admin@example.invalid');
  await text('ORDER BOARD'); await text('Needs a carrier'); await page.waitForNetworkIdle();
  await shot('home');
  pass('Admin sign-in opens the staff home (board counts, late, needs a carrier)');

  await page.locator('[role="button"][aria-label$="In transit. Show orders"]').click();
  await page.waitForSelector('[data-testid="board-list"]'); await page.waitForNetworkIdle();
  assert.ok(await page.$('[data-testid="board-list"] [role="tab"][aria-selected="true"]'));
  await page.waitForSelector('[data-testid="board-list"] [role="button"][aria-label^="Open order MOB-"]');
  await shot('board');
  await page.locator('[data-testid="board-list"] [role="button"][aria-label^="Open order MOB-"]').click();
  await text('CUSTOMER'); await text('PICKUP'); await text('DELIVERY'); await page.waitForNetworkIdle();
  await shot('order');
  pass('A board tile opens that column; an order opens with customer, carrier, both stops');

  await page.goBack(); await page.locator('::-p-text(Carriers)').click();
  await page.waitForSelector('[data-testid="carriers-list"]');
  await page.type('[data-testid="carriers-list"] input', 'Synthetic'); await new Promise(r => setTimeout(r, 900)); await page.waitForNetworkIdle();
  await page.waitForSelector('[role="button"][aria-label^="Open carrier "]');
  await shot('carriers');
  await page.locator('[role="button"][aria-label^="Open carrier "]').click();
  await page.waitForSelector('[data-testid="carrier-orders"]'); await page.waitForNetworkIdle();
  await shot('carrier-orders');
  pass('Carrier search and a carrier\'s orders');

  await page.goBack(); await page.locator('::-p-text(More)').click(); await text('Staff account'); await page.waitForNetworkIdle();
  // Only the tab bar. The admin may view quotes, so the staff Quotes tab shows (admin plan phase 2); no carrier
  // or customer tabs (Loads, Requests, the customer's own quotes come from a different screen).
  const tabs = await page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].map(tab => tab.textContent).join(' '));
  assert.ok(tabs.includes('More') && tabs.includes('Quotes') && !tabs.includes('Loads') && !tabs.includes('Requests'), 'staff tabs: ' + tabs);
  // Staff hub (admin plan phase 0): the admin sees every module group; modules not yet in the app are marked Web.
  for (const label of ['Operations', 'Accounts', 'Finance and expenses', 'Insights', 'Exceptions', 'Customers', 'Expense approvals', 'Items marked Web'])
    await text(label);
  await shot('more');
  pass('More shows the staff account and the staff hub (all module groups for the admin); carrier and customer tabs are hidden');
  await page.browserContext().close();

  calls.length = 0;
  await signIn('mobile.dispatcher@example.invalid');
  await text('Dispatcher'); await text('Needs a carrier'); await page.waitForNetworkIdle();
  await shot('dispatcher-home');
  assert.ok(!calls.some(path => path.startsWith('/api/admin/finance') || path.startsWith('/api/admin/users')), 'dispatcher never asks for finance or users');
  pass('Dispatcher sees the board home and never requests finance or staff data');
  // Staff hub by permission: the dispatcher role has no finance, expenses or analytics on the web.
  await page.locator('::-p-text(More)').click(); await text('Items marked Web'); await text('Customers');
  const hub = await page.evaluate(() => document.body.innerText);
  assert.ok(!hub.includes('Finance and expenses') && !hub.includes('Expense approvals') && !hub.includes('Analytics'), 'dispatcher hub hides finance, expenses and analytics');
  await shot('dispatcher-more');
  await page.locator('::-p-text(Today)').click(); await text('Needs a carrier');
  pass('Dispatcher staff hub shows only the modules the dispatcher role may open');

  // Phase 5: changes from the phone screens (synthetic order created for this run, closed afterwards).
  const orderId = `MOB-STAFFB-${Date.now().toString(36).toUpperCase()}`; staffOrders.push(orderId);
  const inDays = days => { const d = new Date(); d.setUTCDate(d.getUTCDate() + days); return new Date(d.toISOString().slice(0, 10) + 'T00:00:00Z'); };
  await db.order.create({ data: { id: orderId, organizationId: 'MOB-CUSTOMER', vehicleType: 'sedan', year: '2024', make: 'Honda', model: 'Civic', condition: 'running',
    transportType: 'open', pickupAddress: '1 Synthetic Lot', pickupCity: 'Toronto', pickupProvince: 'ON', deliveryAddress: '2 Synthetic Lot', deliveryCity: 'Ottawa',
    deliveryProvince: 'ON', customerPrice: 500, estimatedPickupDate: inDays(3), estimatedDeliveryDate: inDays(5), status: 'needs_carrier' } });
  const button = label => page.locator(`[role="button"][aria-label="${label}"]`);
  const dialogButton = label => page.locator(`[data-testid="confirm-dialog"] [role="button"][aria-label="${label}"]`);
  const field = async (label, value) => { const input = await page.waitForSelector(`[aria-label="${label}"]`); await input.click({ count: 3 }); await input.type(value); };
  // In-app navigation (a page reload signs the web preview out: the web build keeps the sign-in in memory only).
  const openOrder = async () => {
    await page.evaluate(url => {
      const modules = typeof __r === 'function' && __r.getModules ? [...__r.getModules()] : [];
      const entry = modules.find(([, m]) => m.verboseName && /expo-router\/build\/imperative-api\.js$/.test(m.verboseName));
      if (entry) { const { router } = __r(entry[0]); if (router.canDismiss()) router.dismissAll(); router.push(url); return; }
      history.pushState({}, '', url); dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    }, `/board/${orderId}`);
    await page.waitForSelector('[data-testid="order-actions"]'); await page.waitForNetworkIdle();
  };

  await openOrder();
  await text('Assign carrier'); await text('Put on hold'); await text('Cancel order');
  await shot('order-actions');
  await button('Assign carrier').click();
  await text('Search active carriers'); await page.waitForNetworkIdle();
  await field('Search active carriers', 'Synthetic MOB-CARRIER'); await page.waitForNetworkIdle();
  await page.locator('[role="radio"][aria-label^="Synthetic MOB-CARRIER"]').click();
  await page.waitForSelector('[data-testid="assign-rates"]');
  assert.equal(await page.$eval('[aria-label="Customer rate (CAD)"]', el => el.value), '500', 'customer rate starts from the order price');
  await field('Carrier rate (CAD)', '410'); await text('Margin');
  await shot('assign');
  await page.locator('[data-testid="assign-rates"] [role="button"][aria-label="Assign carrier"]').click();
  await page.waitForSelector('[data-testid="confirm-dialog"]'); await dialogButton('Assign carrier').click();
  await text('is on this order now');
  let saved = await db.order.findUnique({ where: { id: orderId }, select: { carrierId: true, carrierCost: true, status: true } });
  assert.equal(saved.carrierId, 'MOB-CARRIER'); assert.equal(Number(saved.carrierCost), 410); assert.equal(saved.status, 'carrier_pending_acceptance');
  pass('Assign carrier screen: search, pick, customer rate prefilled, carrier rate and margin, confirm; saved on the server');

  await openOrder(); await text('Change carrier');
  await button('Put on hold').click(); await page.waitForSelector('[data-testid="confirm-dialog"]'); await dialogButton('Put on hold').click();
  await text('Put on hold: done.'); await text('Resume order');
  saved = await db.order.findUnique({ where: { id: orderId }, select: { status: true } });
  assert.equal(saved.status, 'on_hold');
  pass('Status button with confirmation: Put on hold saved, the buttons change to Resume / Cancel');

  await field('Add an internal note', 'Synthetic browser note'); await button('Save note').click();
  await text('Note saved'); await text('Synthetic browser note');
  await shot('order-after');
  pass('Internal note saved and listed on the order');

  await page.locator('[role="button"][aria-label^="Customer messages"]').click();
  await field('Reply to the customer', 'Synthetic browser reply'); await button('Send reply').click();
  await text('Reply sent'); await text('Synthetic browser reply');
  await shot('messages');
  pass('Customer messages: reply sent and shown in the conversation');

  await openOrder(); await page.locator('[role="button"][aria-label^="Dates and carrier notes"]').click();
  await field('Delivery notes', 'Synthetic: call the lot first'); await button('Save changes').click();
  await text('Saved.');
  await shot('edit');
  saved = await db.order.findUnique({ where: { id: orderId }, select: { deliveryInstructions: true } });
  assert.equal(saved.deliveryInstructions, 'Synthetic: call the lot first');
  pass('Dates and carrier notes: delivery note saved');

  assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join(' | '));
  assert.deepEqual(failures, [], 'failed API calls: ' + failures.join(' | '));
  pass('No runtime errors and no failed API calls');
  writeFileSync(resolve(mobile, 'docs/local-staff-browser-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} staff browser checks passed. Screenshots: _review/staff-*.png`);
} catch (error) {
  if (page) await page.screenshot({ path: resolve(shots, 'staff-browser-failure.png'), fullPage: true }).catch(() => {});
  if (page) console.error((await page.evaluate(() => document.body.innerText).catch(() => '')).slice(0, 800));
  console.error('Errors:', errors, 'Failed API calls:', failures);
  throw error;
} finally {
  await browser.close();
  // Test orders are closed so they do not fill the board's open columns on later runs.
  if (staffOrders.length) await db.order.updateMany({ where: { id: { in: staffOrders } }, data: { status: 'cancelled' } }).catch(() => {});
  await db.$disconnect();
}
