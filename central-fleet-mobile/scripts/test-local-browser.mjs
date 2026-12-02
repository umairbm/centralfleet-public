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
const errors = []; const checks = [];
let page;
const responses = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
try {
  await db.order.updateMany({ where: { id: { in: ['MOB-LOAD-004', 'MOB-LOAD-005'] } }, data: { status: 'carrier_pending_acceptance', carrierId: 'MOB-CARRIER', currentPromiseDate: null } });
  await db.orderDeliveryPromise.deleteMany({ where: { orderId: { in: ['MOB-LOAD-004', 'MOB-LOAD-005'] } } });
  page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  page.on('response', response => { if (new URL(response.url()).pathname.startsWith('/api/')) responses.push({ path: new URL(response.url()).pathname, status: response.status() }); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { assert.ok(!new URL(request.url()).hostname.endsWith('centralfleet.ca'), 'No live requests permitted in this test'); });
  page.setDefaultTimeout(30000);
  await page.goto('http://localhost:8084', { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForSelector('input[aria-label="Email address"]');
  await page.type('input[aria-label="Email address"]', state.email);
  await page.type('input[aria-label="Password"]', state.password);
  await page.locator('[role="button"][aria-label="Sign in"]').click();
  await page.waitForFunction(() => document.body.innerText.includes('Synthetic MOB-CARRIER'));
  await page.waitForNetworkIdle(); mkdirSync(resolve(mobile, '_review'), { recursive: true });
  await page.screenshot({ path: resolve(mobile, '_review/local-online-overview.png') });
  pass('Real local browser login and scoped overview');
  await page.locator('::-p-text(View all loads)').click();
  const input = '[data-testid="loads-list"] input';
  async function replace(selector, value) {
    await page.click(selector); await page.keyboard.down('Control'); await page.keyboard.press('A'); await page.keyboard.up('Control'); await page.type(selector, value);
  }
  await page.waitForSelector(input); await replace(input, 'MOB-LOAD-004');
  await page.waitForSelector('[data-testid="loads-list"] [aria-label^="Open load MOB-LOAD-004,"]');
  await page.locator('[data-testid="loads-list"] [aria-label^="Open load MOB-LOAD-004,"]').click();
  await page.waitForSelector('[role="button"][aria-label^="Estimated pickup date:"]'); await page.waitForNetworkIdle();
  async function chooseDate(label, date) {
    const field = `[role="button"][aria-label^="${label}:"]`;
    await page.click(field);
    await page.waitForSelector('[data-testid="calendar-month"]');
    const displayed = await page.$eval('[data-testid="calendar-month"]', element => element.textContent);
    const currentMonth = new Date(displayed);
    const monthNumber = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5, 7));
    const offset = monthNumber(date) - (currentMonth.getFullYear() * 12 + currentMonth.getMonth() + 1);
    for (let step = 0; step < Math.abs(offset); step++) {
      await page.click(`[role="button"][aria-label="${offset > 0 ? 'Next' : 'Previous'} month"]`);
    }
    await page.click(`[role="button"][aria-label="${date}"]`);
    await page.waitForSelector('[aria-label="Next month"]', { hidden: true });
  }
  const future = new Date(); future.setUTCDate(future.getUTCDate() + 4); const pickup = future.toISOString().slice(0, 10);
  future.setUTCDate(future.getUTCDate() + 1); const delivery = future.toISOString().slice(0, 10);
  await chooseDate('Estimated pickup date', pickup); await chooseDate('Estimated delivery date', delivery);
  await page.locator('::-p-text(Accept load)').click();
  await page.waitForFunction(() => document.body.innerText.includes('Load accepted by the server.'));
  await page.waitForNetworkIdle(); assert.equal((await db.order.findUnique({ where: { id: 'MOB-LOAD-004' } })).status, 'dispatched');
  pass('Native-style acceptance controls confirm the real server result');
  await db.order.update({ where: { id: 'MOB-LOAD-004' }, data: { pickupInstructions: 'Synthetic dispatcher edit during local UI test' } });
  await page.locator('::-p-text(Change delivery date)').click(); // The date editor is collapsed on accepted loads.
  future.setUTCDate(future.getUTCDate() + 1); await chooseDate('Estimated delivery date', future.toISOString().slice(0, 10));
  await page.locator('::-p-text(Save delivery date)').click();
  await page.waitForFunction(() => document.body.innerText.includes('Refresh load before retrying'));
  await page.locator('::-p-text(Refresh load before retrying)').click();
  await page.waitForNetworkIdle(); await page.locator('::-p-text(Save delivery date)').click();
  await page.waitForFunction(() => document.body.innerText.includes('Delivery date confirmed by the server.')); await page.waitForNetworkIdle();
  await page.screenshot({ path: resolve(mobile, '_review/local-carrier-actions.png') });
  pass('Dispatcher edit triggers conflict; explicit refresh and ETA retry recover');
  await page.goBack({ waitUntil: 'networkidle0' }); await page.waitForSelector(input); await replace(input, 'MOB-LOAD-005');
  await page.waitForSelector('[data-testid="loads-list"] [aria-label^="Open load MOB-LOAD-005,"]');
  await page.locator('[data-testid="loads-list"] [aria-label^="Open load MOB-LOAD-005,"]').click(); await page.waitForNetworkIdle();
  await page.locator('::-p-text(Decline load…)').click(); await page.locator('::-p-text(Confirm decline)').click();
  await page.waitForSelector(input); await page.waitForNetworkIdle();
  assert.equal((await db.order.findUnique({ where: { id: 'MOB-LOAD-005' } })).carrierId, null);
  pass('Explicit decline confirmation removes the load from this carrier');
  await page.evaluate(() => Array.from(document.querySelectorAll('[role="tab"]')).find(tab => tab.textContent.includes('More')).click());
  await page.waitForFunction(() => document.body.innerText.includes('Your work')); await page.locator('::-p-text(Sign out)').click();
  await page.waitForSelector('[data-testid="confirm-dialog"]'); await page.locator('[data-testid="confirm-dialog"] [aria-label="Sign out"]').click();
  await page.waitForFunction(() => location.pathname === '/login' && Boolean(document.querySelector('input[aria-label="Email address"]')));
  assert.deepEqual(errors, []); pass('Real logout returns to login with no browser runtime errors');
  writeFileSync(resolve(mobile, 'docs/local-browser-verification.json'), JSON.stringify({ environment: 'isolated local backend, synthetic accounts, 390x844 browser', live_requests: 0, checks, runtime_errors: errors }, null, 2) + '\n');
} catch (error) {
  console.error(JSON.stringify({ screen: page ? (await page.evaluate(() => document.body.innerText)).slice(0, 1500) : '', responses, runtime_errors: errors }));
  throw error;
} finally { await browser.close(); await db.$disconnect(); }
