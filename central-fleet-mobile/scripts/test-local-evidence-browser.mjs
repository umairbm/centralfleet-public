import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..'); const backend = resolve(mobile, '../central-fleet-backend-mobile');
const state = JSON.parse(readFileSync(resolve(mobile, '.local/backend.json'), 'utf8')); const url = new URL(state.databaseUrl);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.port === '55432' && /^\/central_fleet_mobile_[a-f0-9]{12}$/.test(url.pathname));
const attestation = await fetch('http://127.0.0.1:3040/api/mobile/dev/environment', { headers: { 'x-cf-mobile-test': createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex') }, signal: AbortSignal.timeout(30000) });
assert.equal(attestation.status, 200); assert.equal((await attestation.json()).database, url.pathname.slice(1));
const require = createRequire(resolve(backend, 'package.json')); const { PrismaClient } = require('@prisma/client'); const { createCanvas } = require('@napi-rs/canvas'); const puppeteer = require('puppeteer');
const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
const browser = await puppeteer.launch({ headless: true, executablePath: process.env.CF_CHROME_PATH ?? (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : puppeteer.executablePath()) });
const checks = []; const errors = []; let page;
const pass = message => { checks.push(message); console.log('PASS ' + message); }; const id = 'MOB-EVIDENCE-UI';
try {
  const template = await db.order.findUnique({ where: { id: 'MOB-LOAD-003' } });
  const data = { organizationId: template.organizationId, carrierId: 'MOB-CARRIER', vehicleType: 'sedan', year: '2025', make: 'Toyota', model: 'Corolla', condition: 'running', transportType: 'open', pickupAddress: 'Synthetic pickup', pickupCity: 'Toronto', pickupProvince: 'ON', deliveryAddress: 'Synthetic delivery', deliveryCity: 'Montreal', deliveryProvince: 'QC', customerPrice: 1000, carrierCost: 800, status: 'dispatched', liveTrackingEnabled: false };
  await db.order.upsert({ where: { id }, create: { id, ...data }, update: { ...data, pickupOdometer: null, deliveryReceivedBy: null, deliverySignatureUrl: null, deliverySignedAt: null } });
  await db.orderPhoto.deleteMany({ where: { orderId: id } }); await db.activityEvent.deleteMany({ where: { parentId: id, parentType: 'order' } });
  mkdirSync(resolve(mobile, '_review'), { recursive: true });
  const fixture = resolve(mobile, '_review/synthetic-dashboard.png'); const canvas = createCanvas(600, 320); const context = canvas.getContext('2d'); context.fillStyle = '#eee'; context.fillRect(0, 0, 600, 320); context.fillStyle = '#111'; context.font = '40px sans-serif'; context.fillText('SYNTHETIC 48250 km', 40, 170); writeFileSync(fixture, canvas.toBuffer('image/png'));
  page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 }); page.setDefaultTimeout(45000); page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => assert.ok(!new URL(request.url()).hostname.endsWith('centralfleet.ca'), 'No live requests'));
  async function loginAndOpen() {
    await page.waitForSelector('input[aria-label="Email address"]'); await page.type('input[aria-label="Email address"]', state.email); await page.type('input[aria-label="Password"]', state.password); await page.locator('[role="button"][aria-label="Sign in"]').click();
    await page.waitForFunction(() => document.body.innerText.includes('Synthetic MOB-CARRIER')); await page.waitForNetworkIdle(); await page.locator('::-p-text(View all loads)').click(); await page.waitForSelector('[data-testid="loads-list"] input'); await page.type('[data-testid="loads-list"] input', id);
    await page.waitForSelector('[data-testid="loads-list"] [aria-label^="Open load MOB-EVIDENCE-UI,"]'); await page.locator('[data-testid="loads-list"] [aria-label^="Open load MOB-EVIDENCE-UI,"]').click(); await page.waitForFunction(() => document.body.innerText.includes('Start pickup report'));
    await page.locator('::-p-text(Start pickup report)').click(); await page.waitForFunction(() => document.body.innerText.includes('Record pickup')); await page.waitForNetworkIdle();
  }
  // Controls are matched by accessible name: icons render as glyph characters inside textContent.
  async function findControl(phase, label) {
    const form = `[data-testid="inspection-${phase}-form"]`;
    for (const handle of await page.$$(`${form} [role="button"], ${form} [role="checkbox"], ${form} [role="radio"]`)) {
      if (await handle.evaluate((element, expectedLabel) => (element.getAttribute('aria-label') ?? element.textContent.trim()) === expectedLabel, label)) return handle;
    }
    throw new Error('Report control not found: ' + phase + '/' + label);
  }
  async function reportClick(phase, label) { const handle = await findControl(phase, label); await handle.scrollIntoView(); await handle.click(); }
  // Drafts restore answers after a reload, so set a checkbox to checked instead of toggling it blindly.
  async function ensureChecked(phase, label) {
    const handle = await findControl(phase, label);
    if (await handle.evaluate(element => element.getAttribute('aria-checked') !== 'true')) { await handle.scrollIntoView(); await handle.click(); }
  }
  await page.goto('http://localhost:8084', { waitUntil: 'networkidle0', timeout: 120000 }); await loginAndOpen();
  await reportClick('pickup', 'I am parked and ready to record this stop');
  const chooserPromise = page.waitForFileChooser(); await page.locator('::-p-text(Choose dashboard photo)').click(); await (await chooserPromise).accept([fixture]);
  await page.waitForFunction(() => document.body.innerText.includes('Saved photos: 1')); pass('Dashboard picker compresses and uploads a real authenticated photo');
  await page.reload({ waitUntil: 'networkidle0' }); await loginAndOpen(); await page.waitForFunction(() => document.body.innerText.includes('Saved photos: 1'));
  const photo = await db.orderPhoto.findFirst({ where: { orderId: id } }); await page.locator('::-p-text(View photo ' + photo.id + ')').click(); await page.waitForNetworkIdle();
  pass('Saved evidence survives browser reload and its private thumbnail can be viewed');
  await ensureChecked('pickup', 'I am parked and ready to record this stop'); await page.type('[data-testid="inspection-pickup-form"] input[aria-label="Stop odometer"]', '48250'); await reportClick('pickup', 'No damage');
  let dropPickupResponse = true;
  await page.setRequestInterception(true);
  page.on('request', async request => {
    if (dropPickupResponse && request.method() === 'PATCH' && new URL(request.url()).pathname === `/api/mobile/v1/loads/${id}/status`) {
      dropPickupResponse = false;
      try {
        const headers = request.headers(); const response = await fetch(request.url(), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: headers.authorization, 'x-load-version': headers['x-load-version'] }, body: request.postData(), signal: AbortSignal.timeout(90000) });
        assert.equal(response.status, 200, 'Server must commit pickup before response loss is simulated'); await response.arrayBuffer(); await request.abort('failed');
      } catch (error) { errors.push(error.message); await request.abort('failed').catch(() => {}); }
    } else await request.continue();
  });
  await page.locator('::-p-text(Confirm pickup)').click(); await page.waitForFunction(() => document.body.innerText.includes('Confirmation is uncertain'));
  await page.screenshot({ path: resolve(mobile, '_review/pickup-uncertain.png') }); await page.locator('::-p-text(Check confirmation receipt)').click();
  await page.waitForSelector('[data-testid="inspection-pickup-complete"]'); assert.equal((await db.order.findUnique({ where: { id } })).pickupOdometer, 48250);
  assert.equal(await db.activityEvent.count({ where: { parentId: id, metadata: { path: ['kind'], equals: 'picked_up' } } }), 1); pass('Lost pickup response recovers by receipt lookup without repeating the mutation');
  await page.locator('::-p-text(Return to load)').click(); await page.waitForFunction(() => document.body.innerText.includes('Start delivery report')); await page.locator('::-p-text(Start delivery report)').click();
  await page.waitForSelector('[data-testid="inspection-delivery-form"]'); await page.waitForNetworkIdle(); await ensureChecked('delivery', 'I am parked and ready to record this stop'); await reportClick('delivery', 'No damage');
  await page.type('input[aria-label="Receiver name"]', 'Synthetic Receiver'); await page.$eval('[data-testid="receiver-signature"]', element => element.scrollIntoView({ block: 'center' }));
  const box = await page.$eval('[data-testid="receiver-signature"]', element => { const r = element.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  await page.mouse.move(box.x + 25, box.y + 110); await page.mouse.down(); await page.mouse.move(box.x + 80, box.y + 35, { steps: 10 }); await page.mouse.move(box.x + 150, box.y + 130, { steps: 10 }); await page.mouse.move(box.x + 230, box.y + 70, { steps: 10 }); await page.mouse.up();
  await reportClick('delivery', 'Use signature'); await page.waitForFunction(() => document.body.innerText.includes('Signature ready to submit'));
  await page.screenshot({ path: resolve(mobile, '_review/delivery-signature.png') }); await page.locator('::-p-text(Confirm delivery)').click(); await page.waitForSelector('[data-testid="inspection-delivery-complete"]');
  const delivered = await db.order.findUnique({ where: { id } }); assert.equal(delivered.status, 'delivered'); assert.equal(delivered.deliveryReceivedBy, 'Synthetic Receiver'); assert.ok(delivered.deliverySignatureUrl.startsWith('/private-mobile-signatures/')); assert.deepEqual(errors, []);
  await page.screenshot({ path: resolve(mobile, '_review/delivery-complete.png') }); pass('Receiver draws a signature and delivery is confirmed by the real local server');
  writeFileSync(resolve(mobile, 'docs/local-evidence-browser-verification.json'), JSON.stringify({ date: '2026-12-02', environment: 'synthetic local Docker backend, 390x844 browser', live_requests: 0, checks, runtime_errors: errors }, null, 2) + '\n');
} catch (error) { if (page) await page.screenshot({ path: resolve(mobile, "_review/evidence-browser-failure.png"), fullPage: true }).catch(() => {}); console.error(JSON.stringify({ screen: page ? (await page.evaluate(() => document.body.innerText)).slice(-2200) : '', runtime_errors: errors })); throw error; }
finally { await browser.close(); await db.$disconnect(); }
