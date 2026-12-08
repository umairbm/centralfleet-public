// Phone-size screenshots of every app screen for the client, taken in demo mode (sample data only,
// no backend, no database, no real customer records). Output: ../client-screenshots/<role>/NN-name.png
// Usage: start the web preview (npx expo start --web --port 8084, or npm run preview), then
//   node scripts/client-screenshots.mjs --qa       visit every screen, report console errors/warnings, save nothing
//   node scripts/client-screenshots.mjs            save; a screen that logs an error or warning is not saved
// CF_SHOTS_URL to use another address.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const origin = process.env.CF_SHOTS_URL ?? 'http://localhost:8084';
const out = resolve(mobile, '../client-screenshots');
const require = createRequire(resolve(mobile, '../central-fleet-backend-mobile/package.json'));
const puppeteer = require('puppeteer');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await puppeteer.launch({ headless: true, executablePath: process.env.CF_CHROME_PATH ?? (existsSync(chrome) ? chrome : puppeteer.executablePath()) });
const W = 390, H = 844; // iPhone 12-15 screen in points; saved at 3x like the phone.
const qa = process.argv.includes('--qa');
const index = []; const problems = [];
const pause = ms => new Promise(done => setTimeout(done, ms));

if (!qa) rmSync(out, { recursive: true, force: true });

async function role(folder, demoLabel, screens) {
  const dir = resolve(out, folder); if (!qa) mkdirSync(dir, { recursive: true });
  let logged = [];
  const context = await browser.createBrowserContext(); const page = await context.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(30000);
  page.on('request', request => { const host = new URL(request.url()).hostname; if (!['localhost', '127.0.0.1'].includes(host) && !/^(data|blob):/.test(request.url())) problems.push(`${folder}: outside request ${request.url()}`); });
  page.on('pageerror', error => logged.push('page error: ' + error.message));
  page.on('console', message => { if (['error', 'warn', 'warning'].includes(message.type())) logged.push(`${message.type()}: ${message.text().split('\n')[0].slice(0, 300)}`); });
  page.on('response', response => { if (response.status() >= 400 && !response.url().endsWith('favicon.ico')) logged.push(`HTTP ${response.status()} ${response.url()}`); });
  const textOn = value => page.waitForFunction(expected => document.body.innerText.includes(expected), {}, value);
  // The scroll area of the screen on top (hidden tabs and screens under it stay mounted).
  const scroller = () => page.evaluateHandle((w, h) => {
    const top = document.elementFromPoint(w / 2, h / 2);
    return [...document.querySelectorAll('div')].filter(el => { const style = getComputedStyle(el); return /(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 24 && el.contains(top); })
      .sort((a, b) => b.clientHeight - a.clientHeight)[0] ?? null;
  }, W, H);
  async function save(name, { parts = 3, focus = null } = {}) {
    await pause(700);
    // Errors show up in the picture (dev overlay) and mean the screen is not right: never save those.
    const overlay = await page.evaluate(() => /cannot contain a nested|Uncaught Error|Render Error/.test(document.body.innerText));
    if (overlay) logged.push('error overlay on screen');
    if (logged.length) { problems.push(`${folder}/${name}:\n    ` + [...new Set(logged)].join('\n    ')); logged = []; return; }
    if (qa) { index.push(`${folder}/${name}`); return; }
    const area = await scroller(); const element = area.asElement();
    if (element) await element.evaluate(el => { el.scrollTop = 0; });
    // One picture centred on a given text (e.g. a confirmation that appears mid-screen).
    if (focus) {
      await page.evaluate(text => { [...document.querySelectorAll('div')].reverse().find(el => el.innerText?.trim() === text)?.scrollIntoView({ block: 'center' }); }, focus);
      await pause(400); await page.screenshot({ path: resolve(dir, `${name}.png`) }); index.push(`${folder}/${name}.png`); return;
    }
    await page.screenshot({ path: resolve(dir, `${name}.png`) }); index.push(`${folder}/${name}.png`);
    for (let part = 2; element && part <= parts; part++) {
      const moved = await element.evaluate(el => { const before = el.scrollTop; el.scrollTop = Math.min(before + el.clientHeight * 0.85, el.scrollHeight - el.clientHeight); return el.scrollTop - before; });
      if (moved < 40) break;
      await pause(400); await page.screenshot({ path: resolve(dir, `${name}-${part}.png`) }); index.push(`${folder}/${name}-${part}.png`);
    }
    if (element) await element.evaluate(el => { el.scrollTop = 0; });
  }
  // Open screens the way the app does (expo-router push, so stacked screens keep their back arrow);
  // tabs are switched to. Falls back to a history change when the router is not reachable (production export).
  const go = async path => { await page.evaluate(url => {
    const tab = /^\/(overview|loads|map|requests|orders|quotes|board|carriers|account)$/.test(url);
    const modules = typeof __r === 'function' && __r.getModules ? [...__r.getModules()] : [];
    const entry = modules.find(([, m]) => m.verboseName && /expo-router\/build\/imperative-api\.js$/.test(m.verboseName));
    if (entry) { const { router } = __r(entry[0]); if (router.canDismiss()) router.dismissAll(); if (tab) router.navigate(url); else router.push(url); return; }
    history.pushState({}, '', url); dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
  }, path); await pause(400); };

  await page.goto(origin + '/login', { waitUntil: 'networkidle0' }); await textOn('Explore the demo');
  await page.locator(`[role="radio"][aria-label="${demoLabel}"]`).click();
  await save('01-sign-in', { parts: 1 });
  await page.locator('[aria-label="Explore the demo"]').click(); await page.waitForFunction(() => !location.pathname.startsWith('/login'));
  let n = 2;
  for (const screen of screens) {
    const name = `${String(n++).padStart(2, '0')}-${screen.name}`;
    try {
      logged = [];
      if (screen.path) await go(screen.path);
      if (screen.wait) await textOn(screen.wait);
      if (screen.act) await screen.act(page);
      await save(name, screen);
    } catch (error) { problems.push(`${folder}/${name}: ${error.message.split('\n')[0]}`); }
  }
  await context.close();
}

const tap = text => async page => { await page.locator(`::-p-text(${text})`).click(); await pause(500); };

try {
  await role('1-carrier', 'Carrier', [
    { name: 'today-overview', path: '/overview', wait: 'Up next' },
    { name: 'loads-list', path: '/loads', wait: 'DEMO-1044' },
    { name: 'new-load-accept-or-decline', path: '/loads/DEMO-1044', wait: 'Respond to this load' },
    { name: 'decline-confirmation', path: '/loads/DEMO-1044', wait: 'Respond to this load', act: tap('Decline load'), focus: 'Confirm decline' },
    { name: 'load-ready-for-pickup', path: '/loads/DEMO-1043', wait: 'Start pickup report' },
    { name: 'pickup-report', path: '/loads/DEMO-1043/inspection?phase=pickup', wait: 'Record pickup', parts: 4 },
    { name: 'load-in-transit', path: '/loads/DEMO-1042', wait: 'Start delivery report' },
    { name: 'delivery-report-with-signature', path: '/loads/DEMO-1042/inspection?phase=delivery', wait: 'Record delivery', parts: 4 },
    { name: 'live-tracking-map', path: '/loads/DEMO-1042/tracking', wait: 'CF-TAG-0007' },
    { name: 'report-a-problem', path: '/loads/DEMO-1042/issue', wait: 'Report' },
    { name: 'delivered-load', path: '/loads/DEMO-1039', wait: 'DEMO-1039' },
    { name: 'map-of-loads', path: '/map', wait: 'DEMO-1042', parts: 1 },
    { name: 'rate-requests', path: '/requests', wait: 'Toronto' },
    { name: 'rate-request-detail', path: '/requests/DEMO-RSR-1', wait: 'Send my quote' },
    { name: 'more-menu', path: '/account', wait: 'Payments' },
    { name: 'payments', path: '/payments', wait: 'PO-DEMO' },
    { name: 'payment-detail', path: '/payments/2', wait: 'PO-DEMO-2' },
    { name: 'company-documents', path: '/documents', wait: 'Company documents' },
    { name: 'my-rates', path: '/rates', wait: 'Ottawa' },
    { name: 'add-a-rate', path: '/rates/add', wait: 'Toronto' },
    { name: 'find-load-by-vin', path: '/find-vin', wait: 'VIN' },
    { name: 'tracking-tags', path: '/tracking-tags', wait: 'CF-TAG-0007' },
    { name: 'company-profile', path: '/profile', wait: 'Save company details' },
    { name: 'coverage-and-equipment', path: '/coverage', wait: 'Save coverage', parts: 4 },
  ]);
  await role('2-customer', 'Customer', [
    { name: 'home', path: '/overview', wait: 'DEMO-' },
    { name: 'orders-list', path: '/orders', wait: 'DEMO-2051' },
    { name: 'order-in-transit', path: '/orders/DEMO-2051', wait: 'DEMO-2051' },
    { name: 'where-is-my-vehicle-map', path: '/orders/DEMO-2051/tracking', wait: 'On the way' },
    { name: 'tracking-not-started-yet', path: '/orders/DEMO-2052/tracking', wait: 'Tracking starts soon', parts: 1 },
    { name: 'order-messages', path: '/orders/DEMO-2051/messages', wait: 'delivery window' },
    { name: 'order-change-or-cancel-request', path: '/orders/DEMO-2054/change', wait: 'DEMO-2054' },
    { name: 'delivered-order', path: '/orders/DEMO-2047', wait: 'DEMO-2047' },
    { name: 'quotes-list', path: '/quotes', wait: 'DEMO-Q-311' },
    { name: 'quote-with-price-and-release-forms', path: '/quotes/DEMO-Q-311', wait: 'Release forms', parts: 5 },
    { name: 'book-a-transport', path: '/book', wait: 'Pickup', parts: 6 },
    { name: 'more-menu', path: '/account', wait: 'Invoices' },
    { name: 'invoices', path: '/invoices', wait: 'DEMO-INV-1047' },
    { name: 'invoice-detail', path: '/invoices/DEMO-INV-1047', wait: 'DEMO-INV-1047' },
    { name: 'pay-by-card', path: '/balance', wait: 'by card' },
    { name: 'saved-addresses', path: '/addresses', wait: 'Make default' },
    { name: 'add-an-address', path: '/addresses', wait: 'Make default', act: tap('Add an address'), parts: 3 },
    { name: 'my-profile', path: '/my-profile', wait: 'Password' },
  ]);
  await role('3-admin', 'Admin', [
    { name: 'today-overview', path: '/overview', wait: 'DEMO-' },
    { name: 'orders-board', path: '/board', wait: 'DEMO-3101' },
    { name: 'order-detail', path: '/board/DEMO-3106', wait: 'DEMO-3106' },
    { name: 'carriers', path: '/carriers', wait: 'Demo' },
    { name: 'carrier-detail', path: '/staff-carriers/DEMO-C1', wait: 'Demo' },
    { name: 'more-menu', path: '/account', wait: 'About this app' },
  ]);
} finally { await browser.close(); }

if (!qa) writeFileSync(resolve(out, 'index.txt'), [
  'Central Fleet mobile app - screenshots (demo mode, sample data only)',
  `Taken ${new Date().toISOString().slice(0, 10)} at phone size 390 x 844 (3x).`, '',
  ...index,
].join('\n') + '\n');
console.log(qa ? `QA: ${index.length} screens clean, ${problems.length} with problems` : `${index.length} screenshots in ${out}`);
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exitCode = 1; }
