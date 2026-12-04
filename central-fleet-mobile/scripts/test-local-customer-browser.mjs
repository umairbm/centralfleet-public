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

  // A fresh order (newest, so it is on the home screen), two saved addresses and a priced lane for booking.
  const template = await db.order.findUniqueOrThrow({ where: { id: 'MOB-LOAD-001' } });
  const { id: _skip, createdAt: _c, updatedAt: _u, ...orderFields } = template;
  const orderId = `MOB-BORD-${run}`;
  await db.order.create({ data: { ...orderFields, id: orderId, organizationId: 'MOB-CUSTOMER', carrierId: 'MOB-OTHER', status: 'dispatched' } });
  // Saved addresses made by earlier test runs (ids MOB-L…, synthetic database only) would crowd the chips.
  await db.customerLocation.deleteMany({ where: { organizationId: 'MOB-CUSTOMER', id: { startsWith: 'MOB-L' } } });
  const cityA = `Synthbury ${run}`, cityB = `Testford ${run}`;
  for (const [suffix, name, city, postal] of [['P', `Pickup lot ${run}`, cityA, 'M5V 2T6'], ['D', `Delivery lot ${run}`, cityB, 'K1A 0B1']]) {
    await db.customerLocation.create({ data: { id: `MOB-L${suffix}-${run}`, organizationId: 'MOB-CUSTOMER', name, address: '1 Example St', city, province: 'ON', postalCode: postal, contactName: 'Sam Test', contactPhone: '4165550111' } });
  }
  await db.route.create({ data: { id: `MOB-BR-${run}`, name: `${cityA} - ${cityB}`, originCity: cityA, originProvince: 'ON', originLat: 43.6, originLng: -79.4, originRadiusKm: 50,
    destinationCity: cityB, destinationProvince: 'ON', destinationLat: 45.4, destinationLng: -75.7, destinationRadiusKm: 50, status: 'active',
    routeCarrierOptions: { create: [{ id: `MOB-BRO-${run}`, carrierId: 'MOB-CARRIER', isDefault: true, rank: 1, pricing: { create: [{ vehicleType: 'sedan', carrierRate: 300, customerRate: 425 }] } }] } } });
  const apiCalls = [];

  page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { const path = new URL(response.url()).pathname; if (path.startsWith('/api/') && response.status() >= 400) failures.push(`${response.status()} ${path}`); });
  page.on('request', request => { const path = new URL(request.url()).pathname; if (path.startsWith('/api/') && request.method() !== 'OPTIONS') apiCalls.push(path); });
  page.on('request', request => { assert.ok(!new URL(request.url()).hostname.endsWith('centralfleet.ca'), 'No live requests permitted in this test'); });
  page.setDefaultTimeout(30000);
  const text = needle => page.waitForFunction(n => document.body.innerText.includes(n), {}, needle);
  // One history step at a time: wait until the address changes, or two quick steps can merge.
  const back = async () => { const before = page.url(); await page.goBack(); await page.waitForFunction(u => location.href !== u, {}, before); };
  // A bottom tab by its exact label (plain text search can match other screens kept in the page).
  const tab = async name => { for (const handle of await page.$$('a, [role="tab"], [role="button"], [role="link"]')) { if ((await handle.evaluate(e => e.textContent.replace(/[^ -~]/g, '').trim())) === name && await handle.isVisible()) { await handle.click(); return; } } throw new Error('No tab ' + name); };
  const shot = name => page.screenshot({ path: resolve(shots, `customer-${name}.png`) });

  await page.goto('http://localhost:8084', { waitUntil: 'networkidle0', timeout: 120000 });
  await page.waitForSelector('input[aria-label="Email address"]');
  await page.type('input[aria-label="Email address"]', 'mobile.customer@example.invalid');
  await page.type('input[aria-label="Password"]', state.password);
  await page.locator('[role="button"][aria-label="Sign in"]').click();
  await text('Being scheduled'); await text('Prices ready for you'); await page.waitForNetworkIdle();
  await shot('home');
  const homeCalls = apiCalls.filter(path => !path.startsWith('/api/mobile/auth/'));
  assert.deepEqual([...new Set(homeCalls)], ['/api/mobile/v1/customer/home'], 'home requests: ' + homeCalls.join(', '));
  pass(`Customer sign-in opens the customer home with one data request (${homeCalls.length} call to /api/mobile/v1/customer/home)`);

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

  // Invoice detail (from My profile: back to More, then Invoices).
  await back(); await page.locator('::-p-text(Invoices)').click();
  await page.locator('[role="button"][aria-label^="Invoice "]').click();
  await text('Open invoice PDF'); await text('Balance'); await page.waitForNetworkIdle();
  await shot('invoice-detail');
  pass('Invoice detail with amounts and the PDF button');

  // Messages and a change request on the fresh order, opened from the home screen.
  await back(); await back(); await tab('Today');
  await page.locator(`[role="button"][aria-label^="Open order ${orderId}"]`).click();
  await text('Questions and changes');
  await page.locator('[role="button"][aria-label^="Messages"]').click();
  await text('No messages yet');
  await page.type('textarea[aria-label="Your message"]', `Synthetic browser question ${run}`);
  await page.locator('[role="button"][aria-label="Send message"]').click();
  await text('Message sent.'); await text(`Synthetic browser question ${run}`);
  assert.equal(await db.orderMessage.count({ where: { orderId, content: `Synthetic browser question ${run}` } }), 1);
  await shot('messages');
  await back(); await page.locator('[role="button"][aria-label^="Change or cancel"]').click();
  await page.waitForSelector('textarea[aria-label="What should change?"]');
  await page.type('textarea[aria-label="What should change?"]', 'Synthetic: pickup after Friday');
  await page.locator('[role="button"][aria-label="Send change request"]').click();
  await page.locator('[data-testid="confirm-dialog"] [role="button"][aria-label="Send request"]').click();
  await text('Change requested.');
  assert.equal(await db.exception.count({ where: { orderId, type: 'customer_modification_request', status: 'open' } }), 1);
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status, 'dispatched');
  await shot('change-request');
  pass('Order messages and change request (sent once, saved on the server, order unchanged)');

  // Request transport with saved addresses on a priced lane: book at the checked price.
  await back(); await back(); await tab('Today');
  await page.locator('[role="button"][aria-label="Request transport"]').click();
  await text('Saved addresses'); await page.waitForNetworkIdle();
  await page.locator(`[role="tab"][aria-label="Pickup lot ${run}"]`).click();
  const deliveryChips = await page.$$(`[role="tab"][aria-label="Delivery lot ${run}"]`);
  assert.equal(deliveryChips.length, 2); await deliveryChips[1].click();
  await page.type('input[aria-label="VIN"]', '1HGCM82633A004352');
  await page.type('input[aria-label="Year"]', '2021'); await page.type('input[aria-label="Make"]', 'Honda'); await page.type('input[aria-label="Model"]', 'Accord');
  await page.locator('[role="tab"][aria-label="Sedan"]').click();
  await page.locator('[role="radio"][aria-label="Not required"]').click();
  await page.locator('[role="button"][aria-label="Check price"]').click();
  await text('$425.00'); await shot('book-priced');
  await page.locator('[role="button"][aria-label="Book for $425.00"]').click();
  await page.locator('[data-testid="confirm-dialog"] [role="button"][aria-label="Book now"]').click();
  await text('Transport booked'); await shot('book-done');
  const booked = await db.quote.findFirstOrThrow({ where: { organizationId: 'MOB-CUSTOMER', source: { startsWith: 'portal_inquiry:' }, pickupAddress: { contains: cityA } }, orderBy: { createdAt: 'desc' } });
  assert.equal(booked.status, 'accepted'); assert.equal(Number(booked.customerPriceTotal), 425);
  pass('Request transport: saved addresses, price check and booking at $425.00 (quote accepted on the server)');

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
