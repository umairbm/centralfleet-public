// Demo-mode browser walkthrough of the exported web bundle. No backend, database or credentials:
// every request must stay on the demo's own site (localhost, or CF_DEMO_URL), and demo submissions never leave the page.
// Usage: npm run export:check (or expo export --platform web), npm run preview, then npm run test:demo:browser
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.env.CF_DEMO_URL ?? 'http://localhost:8082';
const require = createRequire(resolve(mobile, '../central-fleet-backend-mobile/package.json'));
const puppeteer = require('puppeteer'); const { createCanvas } = require('@napi-rs/canvas');
const shots = resolve(mobile, '_review'); mkdirSync(shots, { recursive: true });
const fixture = resolve(shots, 'demo-dashboard.png');
{ const canvas = createCanvas(800, 480); const context = canvas.getContext('2d'); context.fillStyle = '#20262a'; context.fillRect(0, 0, 800, 480); context.fillStyle = '#9fe0b5'; context.font = '64px sans-serif'; context.fillText('048250 km', 220, 260); writeFileSync(fixture, canvas.toBuffer('image/png')); }

const browser = await puppeteer.launch({ headless: true, executablePath: process.env.CF_CHROME_PATH ?? (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : puppeteer.executablePath()) });
const errors = []; const checks = []; const remote = [];
const pass = message => { checks.push(message); console.log('PASS ' + message); };
let page;
const text = value => page.waitForFunction(expected => document.body.innerText.includes(expected), {}, value);
// Locators wait for a visible, stable element: lists re-render after debounced searches.
const click = label => page.locator(`[aria-label="${label}"]`).click();
// Hidden tabs stay mounted (the overview lists the same cards), so scope load cards to the loads list.
const openLoad = id => page.locator(`[data-testid="loads-list"] [aria-label^="Open load ${id},"]`).click();
const shot = name => page.screenshot({ path: resolve(shots, `demo-${name}.png`), fullPage: true });
async function chooseDate(label, date) {
  const field = await page.waitForSelector(`[role="button"][aria-label^="${label}:"]`); await field.scrollIntoView(); await field.click();
  const title = await page.$eval('[data-testid="calendar-month"]', element => element.textContent); const shown = new Date(title + ' 1');
  const offset = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - (shown.getFullYear() * 12 + shown.getMonth() + 1);
  for (let step = 0; step < Math.abs(offset); step++) await click(offset > 0 ? 'Next month' : 'Previous month');
  await click(date); await page.waitForSelector('[data-testid="calendar-month"]', { hidden: true });
}
const localDay = offset => { const date = new Date(); date.setDate(date.getDate() + offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };

try {
  page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 }); page.setDefaultTimeout(30000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404 (File not found)')) errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(`HTTP ${response.status()} ${response.url()}`); });
  page.on('request', request => { const host = new URL(request.url()).hostname; if (!['localhost', '127.0.0.1', new URL(origin).hostname].includes(host) && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) remote.push(request.url()); });

  await page.goto(origin + '/login', { waitUntil: 'networkidle0' }); await text('Explore the demo'); await shot('01-login');
  await click('Show password'); await page.waitForSelector('[aria-label="Hide password"]'); pass('Login renders with a password visibility toggle');
  await click('Explore the demo'); await text('Needs your response'); await text('Up next'); await shot('02-overview');
  pass('Overview greets, highlights loads awaiting a response and lists upcoming work');

  await page.locator('::-p-text(In transit)').click(); await page.waitForSelector('[data-testid="loads-list"] [aria-label^="Open load DEMO-1042,"]');
  assert.equal(await page.$('[data-testid="loads-list"] [aria-label^="Open load DEMO-1043,"]'), null, 'In-transit filter excludes dispatched loads'); await shot('03-loads-transit');
  pass('Overview stat tile opens the matching loads filter');
  await page.locator('[role="tab"] ::-p-text(All)').click(); await page.waitForSelector('[aria-label^="Open load DEMO-1039,"]');
  await page.type('[data-testid="loads-list"] input', 'zzz-no-match'); await text('No matches'); await shot('04-loads-empty');
  await click('Clear search'); await page.waitForSelector('[aria-label^="Open load DEMO-1044,"]'); pass('Search shows a contextual empty state and can be cleared');

  await openLoad('DEMO-1044'); await text('Respond to this load'); await text('Recent activity');
  // Sample delivery is day +4; moving pickup to day +5 makes the pair invalid.
  await chooseDate('Estimated pickup date', localDay(5)); await page.locator('::-p-text(Accept load)').click();
  await text('Delivery date cannot be earlier than pickup.');
  await chooseDate('Estimated delivery date', localDay(6)); await page.locator('::-p-text(Accept load)').click(); await text('Demo preview only'); await shot('05-accept');
  pass('Acceptance validates date order, uses the calendar and reports demo-only results');
  await page.locator('::-p-text(Decline load…)').click(); await text('Declining returns this load to dispatch'); await page.locator('::-p-text(Keep this load)').click();
  pass('Decline requires an explicit confirmation step');

  await page.goBack(); await openLoad('DEMO-1043'); await text('Start pickup report'); await text('Pick up in Ottawa'); await shot('06-detail-dispatched');
  await page.locator('::-p-text(Start pickup report)').click(); await page.waitForSelector('[data-testid="inspection-pickup-form"]'); await text('Review and confirm');
  const confirmPickup = '[data-testid="inspection-pickup-form"] [aria-label="Confirm pickup"]';
  assert.equal(await page.$eval(confirmPickup, element => element.getAttribute('aria-disabled')), 'true', 'Confirm stays disabled until parked');
  await click('I am parked and ready to record this stop'); await page.type('input[aria-label="Stop odometer"]', '48250'); await click('No damage');
  await page.click(confirmPickup); await text('Before confirming: dashboard photo saved.');
  const chooser = page.waitForFileChooser(); await click('Choose dashboard photo'); await (await chooser).accept([fixture]);
  await text('Saved photos: 1'); await shot('07-pickup-ready');
  await page.click(confirmPickup); await page.waitForSelector('[data-testid="inspection-pickup-complete"]'); await text('Demo report checked'); await shot('08-pickup-done');
  pass('Pickup report enforces its checklist, saves a demo photo and completes without sending anything');

  // Navigate in-app: a full reload would end the in-memory demo session.
  await page.locator('::-p-text(Return to load)').click(); await text('Start pickup report'); await page.goBack();
  await openLoad('DEMO-1042'); await text('Start delivery report'); await page.locator('::-p-text(Start delivery report)').click(); await page.waitForSelector('[data-testid="inspection-delivery-form"]');
  await text('Pickup reading: 48,250 km');
  await click('I am parked and ready to record this stop'); await click('No damage'); await page.type('input[aria-label="Stop odometer"]', '100');
  await page.type('input[aria-label="Receiver name"]', 'Demo Receiver');
  const pad = await page.waitForSelector('[data-testid="receiver-signature"]'); await pad.scrollIntoView(); const box = await pad.boundingBox();
  await page.mouse.move(box.x + 25, box.y + 110); await page.mouse.down(); await page.mouse.move(box.x + 90, box.y + 30, { steps: 8 }); await page.mouse.move(box.x + 180, box.y + 120, { steps: 8 }); await page.mouse.up();
  await click('Use signature'); await text('Signature ready to submit');
  const confirmDelivery = '[data-testid="inspection-delivery-form"] [aria-label="Confirm delivery"]';
  await page.click(confirmDelivery); await text('lower than the pickup reading'); await shot('09-delivery-odometer-error');
  await page.click('input[aria-label="Stop odometer"]', { clickCount: 3 }); await page.type('input[aria-label="Stop odometer"]', '48900');
  await page.click(confirmDelivery); await page.waitForSelector('[data-testid="inspection-delivery-complete"]'); await shot('10-delivery-done');
  pass('Delivery rejects a lower odometer than pickup, captures a signature and completes in demo');

  await page.locator('::-p-text(Return to load)').click(); await text('Start delivery report');
  // Demo has the tracking switch on: the in-transit load offers live tracking.
  await page.locator('::-p-text(Live tracking)').click(); await page.waitForSelector('[data-testid="tracking-map"]'); await text('Tracking live'); await text('CF-TAG-0007');
  await shot('11-tracking'); pass('Live tracking shows the vehicle, trail, tag and battery on a no-network map');
  await page.goBack(); await page.locator('::-p-text(Report a problem)').click(); await text('Send to dispatch');
  await page.locator('::-p-text(Send to dispatch)').click(); await text('Choose what happened.');
  await click('Issue: Running late'); await page.locator('::-p-text(Send to dispatch)').click(); await text('Demo preview only'); await shot('12-issue');
  pass('Report a problem requires a type and stays on the phone in demo');
  await page.goBack(); await page.goBack(); await page.waitForSelector('[data-testid="loads-list"]');

  const tab = async name => page.evaluate(label => Array.from(document.querySelectorAll('[role="tab"]')).find(item => item.textContent.includes(label)).click(), name);
  await tab('Map'); await page.waitForSelector('[data-testid="fleet-map"]'); await text('Pick up in Ottawa'); await shot('13-map');
  await click('Pickup: DEMO-1043 · Ottawa, ON'); await text('Start pickup report'); await page.goBack();
  pass('Fleet map pins each active load at its next stop and opens the load');

  await tab('Requests'); await text('Offers for grouped loads'); await text('Toronto, ON → Halifax, NS'); await shot('14-requests');
  await click('Accept'); await page.waitForSelector('[data-testid="confirm-dialog"]'); await page.locator('[data-testid="confirm-dialog"] [aria-label="Accept offer"]').click(); await text('Demo preview only');
  await click('Open request Montréal, QC → Calgary, AB'); await text('Your rate per vehicle');
  await page.locator('::-p-text(Send my quote)').click(); await text('Enter a rate for at least one vehicle type.');
  // A booking shows only its own vehicles' types (two SUVs here), as on the web carrier portal.
  await text('2024 Toyota RAV4 — SUV, open, running'); assert.equal(await page.$('input[aria-label="Sedan rate"]'), null, 'no Sedan row for an SUV booking');
  await page.type('input[aria-label="SUV rate"]', '1850'); await page.locator('::-p-text(Send my quote)').click(); await text('Transit days are required');
  await page.type('input[aria-label="Transit days"]', '5'); await page.locator('::-p-text(Send my quote)').click(); await text('Demo preview only'); await shot('15-quote');
  pass('Requests: offers need confirmation; a booking lists its vehicles and only their types; quotes validate rates and required transit');
  await page.goBack();

  await tab('More'); await text('Your work'); await text('Tracking tags'); await shot('16-more');
  await click('Payments, Purchase orders, what is paid and what is due'); await text('Sample amounts only'); await click('Open PO-DEMO-3'); await text('Subtotal before tax'); await text('HST'); await shot('17-payment');
  await page.goBack(); await page.goBack();
  await click('Company documents, Insurance certificates and your agreement'); await text('Insurance needs attention'); await text('Cargo insurance'); await shot('18-documents');
  await page.goBack();
  await click('My rates, Your prices on the routes you run'); await text('Ottawa, ON → Toronto, ON'); await click('Edit price Ottawa, ON → Toronto, ON');
  await page.waitForSelector('input[aria-label="Sedan rate"]'); assert.equal(await page.$eval('input[aria-label="Sedan rate"]', element => element.value), '420'); await shot('19-rate');
  await page.goBack(); await page.goBack();
  await click('Find a load by VIN, At the lot? Type the last 8 characters'); await page.waitForSelector('input[aria-label="VIN"]'); await page.type('input[aria-label="VIN"]', 'demo1043'); await text('Honda Civic · DEMO-1043'); await page.goBack();
  await click('Tracking tags, Your tags, batteries and alerts'); await text('Battery is low (22%)'); await page.goBack();
  await click('Coverage and equipment, Where you drive and what you haul'); await text('Where you drive · 3 selected'); await click('Ontario, 1 selected'); await text('GTA'); await shot('20-coverage'); await page.goBack();
  await click('Company profile, Contact, notifications, language and password'); await text('Email notifications'); await page.goBack();
  pass('More: payments, documents, rates, VIN lookup, tags, coverage and profile all render from demo data');

  await text('About this app'); await shot('21-account');
  await click('Leave demo'); await page.waitForSelector('[aria-label="Email address"]'); pass('More shows support/about and leaving the demo returns to login');

  // Customer (dealership) demo: sample orders, quotes and invoices; every action is a demo preview.
  await page.locator('[role="radio"][aria-label="Customer"]').click(); await click('Explore the demo');
  await text('Demo dealership'); await text('Prices ready for you'); await shot('22-customer-home');
  await page.locator('[role="button"][aria-label^="Open order DEMO-2051,"]').click(); await text('Your vehicle is on its way'); await text('Questions and changes');
  await page.locator('[role="button"][aria-label^="Messages"]').click(); await text('Sample reply');
  await page.type('textarea[aria-label="Your message"]', 'Demo question'); await click('Send message'); await text('Demo preview only'); await shot('23-customer-messages');
  await page.goBack(); await page.goBack();
  pass('Customer demo: home, order detail and messages from sample data; sending stays on the phone');
  await tab('Quotes'); await page.locator('[role="button"][aria-label^="Open quote DEMO-Q-311,"]').click(); await text('Accept $890.00');
  await click('Accept $890.00'); await page.locator('[data-testid="confirm-dialog"] [role="button"][aria-label="Accept quote"]').click(); await text('Demo preview only'); await shot('24-customer-quote');
  await page.goBack();
  await tab('More'); await click('Invoices, What is owed, overdue and paid'); await page.locator('[role="button"][aria-label^="Invoice DEMO-INV-1031,"]').click();
  await text('HST 13%'); await click('Open invoice PDF'); await text('Demo preview: the invoice PDF'); await shot('25-customer-invoice');
  await page.goBack(); await page.goBack();
  pass('Customer demo: quote acceptance and invoice PDF are demo previews; invoice shows tax');
  await tab('Today'); await click('Request transport'); await text('Saved addresses');
  await page.locator('[role="tab"][aria-label="Main lot · Demo"]').click();
  const deliveryChips = await page.$$('[role="tab"][aria-label="Montréal store · Demo"]'); assert.equal(deliveryChips.length, 2); await deliveryChips[1].click();
  await page.type('input[aria-label="VIN"]', '1HGCM82633A004352');
  await page.type('input[aria-label="Year"]', '2021'); await page.type('input[aria-label="Make"]', 'Honda'); await page.type('input[aria-label="Model"]', 'Accord');
  await page.locator('[role="tab"][aria-label="Sedan"]').click(); await page.locator('[role="radio"][aria-label="Not required"]').click();
  await click('Check price'); await text('$425.00');
  await click('Book for $425.00'); await page.locator('[data-testid="confirm-dialog"] [role="button"][aria-label="Book now"]').click();
  await text('Demo only'); await text('Nothing was sent.'); await shot('26-customer-book');
  pass('Customer demo: request transport with saved addresses and a sample price; booking sends nothing');
  await tab('More'); await click('Leave demo'); await page.waitForSelector('[aria-label="Email address"]');

  // Staff (admin) demo: sample board and carriers, read-only like the staff app.
  await page.locator('[role="radio"][aria-label="Admin"]').click(); await click('Explore the demo');
  await text('Demo staff workspace'); await text('Administrator'); await text('DEMO-3106'); await shot('27-admin-home');
  await click('3 In transit. Show orders'); await page.locator('[data-testid="board-list"] [role="button"][aria-label^="Open order DEMO-3105,"]').click();
  await text('Maple Transport · Demo'); await text('Sample note'); await shot('28-admin-order');
  await page.goBack();
  pass('Admin demo: board counts, late orders and order detail from sample data');
  await tab('Carriers'); await page.waitForSelector('input[aria-label="Search carriers by name, city, phone, DOT or MC"]'); await text('Lakehead Carriers · Demo');
  await page.type('input[aria-label="Search carriers by name, city, phone, DOT or MC"]', 'Rive'); await click('Open carrier Rive-Sud Auto Transport · Demo');
  await page.waitForSelector('[data-testid="carrier-orders"]'); await text('DEMO-3106'); await shot('29-admin-carrier');
  await page.goBack();
  await tab('More'); await click('Leave demo'); await page.waitForSelector('[aria-label="Email address"]');
  pass('Admin demo: carrier search and the orders of one carrier; leaving returns to login');

  assert.deepEqual(remote, [], 'Demo must not contact any remote host');
  assert.deepEqual(errors, [], 'No browser runtime errors');
  pass('No remote requests and no runtime errors');
} catch (error) {
  if (page) await shot('failure').catch(() => {});
  console.error('Errors seen:', errors); throw error;
} finally { await browser.close(); }
console.log(`\n${checks.length} demo browser checks passed. Screenshots: _review/demo-*.png`);
