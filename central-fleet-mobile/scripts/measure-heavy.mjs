// Speed test against the LOCAL heavy synthetic database (npm run backend:heavy, server on 127.0.0.1:3042).
// Signs in as the heavy carrier, customer and admin and times the requests each app screen makes.
// Never contacts the live site. Writes docs/heavy-data-performance.json (synthetic data only).
//   npm run test:heavy
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEAVY, HEAVY_ACCOUNTS } from './heavy-seed.mjs';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = 'http://127.0.0.1:3042';
const PASSWORD = 'CfTest-2026!';
const BUDGET_BYTES = 100 * 1024; // plan: about 100 KB per summary page
const SLOW_MS = 1000;
const RUNS = 3;

async function call(path, token, init = {}) {
  const started = performance.now();
  const response = await fetch(api + path, { ...init, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(init.headers ?? {}) } });
  const body = await response.text();
  return { status: response.status, ms: performance.now() - started, bytes: Buffer.byteLength(body), body };
}
async function login(email) {
  const response = await fetch(api + '/api/mobile/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD }) });
  const data = await response.json();
  if (!response.ok) throw new Error(`Sign-in failed for ${email}: ${response.status} ${data.error ?? ''}. Run npm run backend:heavy first.`);
  return data;
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

const rows = [];
async function measure(account, screen, path, token, init) {
  const warm = await call(path, token, init); // first call compiles the route in dev mode: not counted
  if (warm.status >= 400) { rows.push({ account, screen, path, status: warm.status, note: warm.body.slice(0, 120) }); return null; }
  const runs = []; for (let i = 0; i < RUNS; i++) runs.push(await call(path, token, init));
  const ms = Math.round(median(runs.map(run => run.ms))); const bytes = runs[0].bytes;
  rows.push({ account, screen, path: init?.method ? `${init.method} ${path}` : path, status: runs[0].status, median_ms: ms, kb: Math.round(bytes / 102.4) / 10,
    flags: [bytes > BUDGET_BYTES ? 'over 100 KB' : null, ms > SLOW_MS ? 'slow (>1 s)' : null].filter(Boolean) });
  return JSON.parse(runs[0].body);
}

const health = await fetch(api + '/api/mobile/v1/me').catch(() => null);
if (!health) throw new Error('The heavy test server is not running: npm run backend:heavy:serve');

const carrier = await login(HEAVY_ACCOUNTS.carrier);
await measure('carrier', 'Startup: account and switches', '/api/mobile/v1/me', carrier.access_token);
const active = await measure('carrier', 'Today / Loads: active', '/api/mobile/v1/loads?filter=active&search=&limit=25', carrier.access_token);
await measure('carrier', 'Loads: delivered (history)', '/api/mobile/v1/loads?filter=delivered&search=&limit=25', carrier.access_token);
await measure('carrier', 'Loads: search', '/api/mobile/v1/loads?filter=all&search=Toronto&limit=25', carrier.access_token);
await measure('carrier', 'Map', '/api/mobile/v1/map', carrier.access_token);
await measure('carrier', 'Requests', '/api/carriers/rate-requests', carrier.access_token);
await measure('carrier', 'Payments (app: open + latest 50 paid)', '/api/carriers/payments?limit=50', carrier.access_token);
await measure('carrier', 'Payments (web: every payment)', '/api/carriers/payments', carrier.access_token);
await measure('carrier', 'My rates summary', '/api/carriers/rates/summary', carrier.access_token);
const loadId = active?.orders?.[0]?.id;
if (loadId) await measure('carrier', 'Load detail', '/api/carriers/loads/' + loadId, carrier.access_token);

const customer = await login(HEAVY_ACCOUNTS.customer);
await measure('customer', 'Startup / Today (one request)', '/api/mobile/v1/customer/home', customer.access_token);
const orders = await measure('customer', 'Orders: active, page 1', '/api/portal/orders?page=1&limit=25&map_coords=0&status=active', customer.access_token);
await measure('customer', 'Orders: all, page 100', '/api/portal/orders?page=100&limit=25&map_coords=0', customer.access_token);
await measure('customer', 'Quotes: waiting', '/api/portal/quotes?status=pending_response&limit=50', customer.access_token);
await measure('customer', 'Quotes: past', '/api/portal/quotes?status=completed&limit=50', customer.access_token);
await measure('customer', 'Invoices', '/api/portal/invoices?limit=50', customer.access_token);
await measure('customer', 'Profile', '/api/portal/me', customer.access_token);
const orderId = orders?.orders?.[0]?.id;
if (orderId) {
  await measure('customer', 'Order detail', '/api/portal/orders/' + orderId, customer.access_token);
  await measure('customer', 'Order messages', `/api/portal/orders/${orderId}/messages`, customer.access_token);
}
await measure('customer', 'Booking: check price (50,000 routes)', '/api/portal/quote-preview', customer.access_token,
  { method: 'POST', body: JSON.stringify({ pickup_city: 'Toronto', delivery_city: 'Montréal', vehicle_type: 'sedan' }) });
await measure('customer', 'Check price, busy lane (~2,000 routes)', '/api/portal/quote-preview', customer.access_token,
  { method: 'POST', body: JSON.stringify({ pickup_city: 'Toronto', delivery_city: 'Kingston', vehicle_type: 'sedan' }) });

const admin = await login(HEAVY_ACCOUNTS.admin);
await measure('admin', 'Startup: staff account', '/api/mobile/v1/staff', admin.access_token);
await measure('admin', 'Today: board counts', '/api/admin/counts?module=orders', admin.access_token);
await measure('admin', 'Today: late (3)', '/api/admin/orders?page=1&limit=3&map_coords=0&include_carriers=0&status=late', admin.access_token);
await measure('admin', 'Today: unassigned (3)', '/api/admin/orders?page=1&limit=3&map_coords=0&include_carriers=0&status=needs_carrier', admin.access_token);
const board = await measure('admin', 'Orders: all, page 1', '/api/admin/orders?page=1&limit=25&map_coords=0&include_carriers=0', admin.access_token);
await measure('admin', 'Orders: search', '/api/admin/orders?page=1&limit=25&map_coords=0&include_carriers=0&q=Toronto', admin.access_token);
await measure('admin', 'Carriers: page 1', '/api/admin/carriers?page=1&limit=25', admin.access_token);
await measure('admin', 'Carriers: search', '/api/admin/carriers?page=1&limit=25&search=0042', admin.access_token);
const staffOrder = board?.orders?.[0]?.id;
if (staffOrder) await measure('admin', 'Order detail', `/api/admin/orders/${staffOrder}?carriers=0`, admin.access_token);

for (const session of [carrier, customer, admin]) {
  await fetch(api + '/api/mobile/auth/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
}

console.log(`\nHeavy data speed test (local synthetic database; dev server, median of ${RUNS} after one warm-up)\n`);
console.log('account   screen                                   ms     KB   flags');
for (const row of rows) {
  if (row.median_ms == null) { console.log(`${row.account.padEnd(9)} ${row.screen.padEnd(40)} FAILED ${row.status} ${row.note ?? ''}`); continue; }
  console.log(`${row.account.padEnd(9)} ${row.screen.padEnd(40)} ${String(row.median_ms).padStart(5)} ${String(row.kb).padStart(6)}   ${row.flags.join(', ')}`);
}
mkdirSync(resolve(mobile, 'docs'), { recursive: true });
writeFileSync(resolve(mobile, 'docs/heavy-data-performance.json'), JSON.stringify({
  destination: 'local synthetic database central_fleet_heavy_<hex> on 127.0.0.1:55432 via server 127.0.0.1:3042 (never live)',
  measured_at: new Date().toISOString(), server: 'next dev (development mode; production build is faster)', runs_per_request: RUNS,
  dataset: HEAVY, budgets: { bytes_per_summary_page: BUDGET_BYTES, slow_ms: SLOW_MS }, results: rows,
}, null, 2) + '\n');
const failed = rows.filter(row => row.median_ms == null).length; const flagged = rows.filter(row => row.flags?.length).length;
console.log(`\n${rows.length} requests measured; ${flagged} flagged; ${failed} failed. Saved docs/heavy-data-performance.json`);
if (failed) process.exitCode = 1;
