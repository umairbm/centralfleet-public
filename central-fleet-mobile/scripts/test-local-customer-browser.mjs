// Browser walk-through of the customer screens against the isolated local server (screenshots in _review/).
// Needs the local test server (3040) and the browser preview on 8084:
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
const { PrismaClient } = require('@prisma/client'); const puppeteer = require('puppeteer');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
const executablePath = process.env.CF_CHROME_PATH ?? (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : puppeteer.executablePath());
const browser = await puppeteer.launch({ headless: true, executablePath });
const errors = []; const failures = []; const checks = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
const shots = resolve(mobile, '_review'); mkdirSync(shots, { recursive: true });
const run = Date.now().toString(36).slice(-6).toUpperCase();
let page;
try {
  // One quote with a price waiting for an answer, so the home notice and the quote screen have content.
  const quoteId = `MOB-QW-${run}`;
  await db.quote.create({ data: { id: quoteId, organizationId: 'MOB-CUSTOMER', status: 'sent_to_customer', pickupAddress: '1 Example St, Toronto, ON', deliveryAddress: '2 Example Rd, Ottawa, ON',
    customerPricePerUnit: 640, customerPriceTotal: 640, validUntil: new Date(Date.now() + 7 * 86400000),
    quoteVehicles: { create: [{ year: '2024', make: 'Honda', model: 'Civic', vehicleType: 'sedan', condition: 'running', transportType: 'open', customerPrice: 640 }] } } });

  page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { const path = new URL(response.url()).pathname; if (path.startsWith('/api/') && response.status() >= 400) failures.push(`${response.status()} ${path}`); });
  page.on('request', request => { assert.ok(!new URL(request.url()).hostname.endsWith('centralfleet.ca'), 'No live requests permitted in this test'); });
  page.setDefaultTimeout(30000);
  const text = needle => page.waitForFunction(n => document.body.innerText.includes(n), {}, needle);
  const shot = name => page.screenshot({ path: resolve(shots, `customer-${name}.png`) });

  await page.goto('http://localhost:8084', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForSelector('input[aria-label="Email address"]');
  await page.type('input[aria-label="Email address"]', 'mobile.customer@example.invalid');
  await page.type('input[aria-label="Password"]', state.password);
  await page.locator('[role="button"][aria-label="Sign in"]').click();
  await text('Being scheduled'); await text('Prices ready for you'); await page.waitForNetworkIdle();
  await shot('home');
  pass('Customer sign-in opens the customer home (counts, quotes waiting, latest orders)');

  await page.locator('::-p-text(Orders)').click();
  await page.waitForSelector('[data-testid="orders-list"]'); await text('MOB-LOAD-'); await page.waitForNetworkIdle();
  await shot('orders');
  await page.locator('[role="button"][aria-label^="Open order MOB-LOAD-"]').click();
  await text('Order placed'); await text('$1,000.00'); await page.waitForNetworkIdle();
  await shot('order-detail');
  pass('Orders list and order detail');

  await page.goBack(); await page.locator('::-p-text(Quotes)').click();
  await page.waitForSelector('[data-testid="quotes-list"]'); await text(quoteId); await page.waitForNetworkIdle();
  await shot('quotes');
  await page.locator(`[role="button"][aria-label^="Open quote ${quoteId}"]`).click();
  await text('Accept $640.00'); await page.waitForNetworkIdle();
  await shot('quote-detail');
  await page.locator('[role="button"][aria-label^="Accept $640.00"]').click();
  await page.waitForSelector('[data-testid="confirm-dialog"]');
  await page.locator('[data-testid="confirm-dialog"] [role="button"][aria-label="Accept quote"]').click();
  await text('Quote accepted. We will confirm next steps shortly.');
  assert.equal((await db.quote.findUniqueOrThrow({ where: { id: quoteId } })).status, 'accepted');
  await shot('quote-accepted');
  pass('Quote detail and accept with confirmation (server shows accepted)');

  await page.goBack(); await page.locator('::-p-text(More)').click();
  await text('My profile'); await page.locator('::-p-text(Invoices)').click();
  await text('To pay'); await page.waitForNetworkIdle();
  await shot('invoices');
  await page.goBack(); await page.locator('::-p-text(My profile)').click();
  await text('Sign-in email'); await page.waitForNetworkIdle();
  await shot('profile');
  pass('More: invoices and profile');

  assert.ok(!(await page.evaluate(() => document.body.innerText)).includes('Loads'), 'carrier tabs are hidden');
  assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join(' | '));
  assert.deepEqual(failures, [], 'failed API calls: ' + failures.join(' | '));
  pass('No carrier tabs, no runtime errors and no failed API calls');
  writeFileSync(resolve(mobile, 'docs/local-customer-browser-verification.json'), JSON.stringify({ environment: 'isolated local Docker database with synthetic records', live_requests: 0, checks }, null, 2) + '\n');
  console.log(`\n${checks.length} customer browser checks passed. Screenshots: _review/customer-*.png`);
} catch (error) {
  if (page) await page.screenshot({ path: resolve(shots, 'customer-browser-failure.png'), fullPage: true }).catch(() => {});
  console.error('Errors:', errors, 'Failed API calls:', failures);
  throw error;
} finally { await browser.close(); await db.$disconnect(); }
