// One command for local development.
//   npm run dev:local   browser on this PC (test server reachable from this PC only)
//   npm run dev:phone   Expo Go on a phone on the same Wi-Fi (test server reachable on the Wi-Fi)
// 1. checks the local Docker database, 2. prepares the test logins, 3. reuses or starts the
// isolated test server on port 3040, 4. starts the app connected to it.
// It never contacts or writes to the live site; the test server holds synthetic data only.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backendScript = resolve(mobile, 'scripts/local-backend.mjs');
const phone = process.argv.includes('--phone');
const arg = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : undefined; };
const webPort = Number(arg('--port') ?? 8081);

/** This PC's Wi-Fi/LAN address (a phone's 127.0.0.1 is the phone itself). Override with --ip. */
function lanAddress() {
  const candidates = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? [])
    .filter(item => item.family === 'IPv4' && !item.internal && !/vEthernet|WSL|Hyper-V|VirtualBox|VMware|Bluetooth|Loopback/i.test(name))
    .map(item => ({ name, address: item.address })));
  return (candidates.find(item => /wi-?fi|wlan|wireless/i.test(item.name)) ?? candidates[0])?.address;
}
const ip = phone ? arg('--ip') ?? lanAddress() : '127.0.0.1';
const api = `http://${ip}:3040`;
const children = [];

const fail = message => { console.error('\n  ' + message + '\n'); stop(1); };
const step = message => console.log('> ' + message);

function stop(code = 0) {
  for (const child of children) if (child.exitCode === null) child.kill();
  process.exit(code);
}
process.on('SIGINT', () => stop(0));

const portOpen = (port, host = '127.0.0.1') => new Promise(done => {
  const socket = createConnection({ port, host });
  socket.setTimeout(1500);
  socket.once('connect', () => { socket.destroy(); done(true); });
  socket.once('error', () => done(false));
  socket.once('timeout', () => { socket.destroy(); done(false); });
});
const portFree = port => new Promise(done => {
  const server = createServer().once('error', () => done(false)).once('listening', () => server.close(() => done(true)));
  server.listen(port);
});
async function apiUp(origin = api) {
  try { const res = await fetch(origin + '/api/mobile/v1/me', { signal: AbortSignal.timeout(60000) }); return res.status === 401 || res.ok; }
  catch { return false; }
}
function node(args) {
  const result = spawnSync(process.execPath, args, { cwd: mobile, stdio: 'inherit' });
  if (result.status !== 0) fail('Stopped: "' + args.slice(1).join(' ') + '" failed (see above).');
}

if (!(webPort === 8081 || webPort === 8084)) fail('Use port 8081 (default) or 8084; the test server only accepts these.');
if (phone && !ip) fail('No Wi-Fi/LAN address found. Connect this PC to the same Wi-Fi as the phone, or pass --ip <address>.');

step('Checking the local Docker database (port 55432)');
if (!(await portOpen(55432))) fail('Docker database is not running. Start Docker Desktop (container central-fleet-local-postgres-1), then run this again.');

step('Preparing the local test database and test logins');
node([backendScript, existsSync(resolve(mobile, '.local/backend.json')) ? 'accounts' : 'init']);

if (!(await portFree(webPort))) fail(`Port ${webPort} is already in use: close the other "npm start" / Expo terminal first (Ctrl+C there), then run this again.`);

step('Checking the test server on ' + api);
if (await portOpen(3040)) {
  if (!(await apiUp('http://127.0.0.1:3040'))) fail('Something else is using port 3040. Close it, then run this again.');
  if (phone && !(await apiUp())) fail(`The test server is running for this PC only, so a phone cannot reach it. Close the other window that runs it (npm run dev:local or backend:serve), then run this again.`);
  console.log('  Already running: reusing it.');
} else {
  const server = spawn(process.execPath, [backendScript, 'serve'], { cwd: mobile, stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, ...(phone ? { CF_BACKEND_HOST: '0.0.0.0' } : {}) } });
  children.push(server);
  server.on('exit', code => { if (code) fail('The test server stopped (code ' + code + ').'); });
  process.stdout.write('  Starting (the first start can take a minute)');
  const deadline = Date.now() + 240000;
  while (!(await apiUp())) {
    if (Date.now() > deadline) fail(phone ? `The test server did not answer on ${api} within 4 minutes. If Windows asked about the firewall, allow Node.js on private networks.` : 'The test server did not start within 4 minutes.');
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 3000));
  }
  console.log(' ready.');
}

console.log(`
  ==============================================================
   Central Fleet - local test (this PC only, never the live site)
${phone ? `   Phone:    open Expo Go and scan the QR code below (same Wi-Fi as this PC)
   Server:   ${api}   (this PC's Wi-Fi address)` : `   App:      http://localhost:${webPort}   (opens in your browser)
   Server:   ${api}`}
   Password for every account:  CfTest-2026!
     Carrier     mobile.carrier@example.invalid
     Carrier 2   other.carrier@example.invalid
     Customer    mobile.customer@example.invalid
     Admin       mobile.admin@example.invalid
     Dispatcher  mobile.dispatcher@example.invalid
${phone ? '' : '   Testing on a phone with Expo Go? Use start-phone.cmd instead.\n'}   Press Ctrl+C to stop everything.
  ==============================================================
`);

const expoCli = resolve(mobile, 'node_modules/expo/bin/cli');
if (!existsSync(expoCli)) fail('Packages are missing: run "npm ci" first.');
// Phone: Expo Go on the LAN; --clear so the new server address is not taken from an old bundle.
const expoArgs = phone ? ['start', '--go', '--lan', '--clear', '--port', String(webPort)] : ['start', '--web', '--port', String(webPort)];
const app = spawn(process.execPath, [expoCli, ...expoArgs], {
  cwd: mobile, stdio: 'inherit', env: { ...process.env, EXPO_PUBLIC_API_BASE_URL: api },
});
children.push(app);
app.on('exit', code => stop(code ?? 0));
