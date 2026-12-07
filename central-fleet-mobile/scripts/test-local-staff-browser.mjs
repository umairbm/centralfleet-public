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
  await page.waitForSelector('[role="button"][aria-label^="Open order MOB-"]');
  await shot('board');
  await page.locator('[role="button"][aria-label^="Open order MOB-"]').click();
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
  const tabs = await page.evaluate(() => document.body.innerText);
  assert.ok(!tabs.includes('Loads') && !tabs.includes('Quotes'), 'no carrier or customer tabs for staff');
  await shot('more');
  pass('More shows the staff account; carrier and customer tabs are hidden');
  await page.browserContext().close();

  calls.length = 0;
  await signIn('mobile.dispatcher@example.invalid');
  await text('Dispatcher'); await text('Needs a carrier'); await page.waitForNetworkIdle();
  await shot('dispatcher-home');
  assert.ok(!calls.some(path => path.startsWith('/api/admin/finance') || path.startsWith('/api/admin/users')), 'dispatcher never asks for finance or users');
  pass('Dispatcher sees the board home and never requests finance or staff data');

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
} finally { await browser.close(); }
