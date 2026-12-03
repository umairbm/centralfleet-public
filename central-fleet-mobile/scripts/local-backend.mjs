import { randomBytes, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const backend = resolve(mobile, '../central-fleet-backend-mobile');
const statePath = resolve(mobile, '.local/backend.json');
const require = createRequire(resolve(backend, 'package.json'));
const { PrismaClient } = require('@prisma/client');
const { hashSync } = require('bcryptjs');
const port = 3040;
// Documented dummy password for the synthetic test accounts below. They exist only in the isolated
// local database (example.invalid emails); never create them anywhere else.
const TEST_PASSWORD = 'CfTest-2026!';
const TEST_ACCOUNTS = [
  { type: 'carrier', email: 'mobile.carrier@example.invalid', company: 'MOB-CARRIER' },
  { type: 'carrier', email: 'other.carrier@example.invalid', company: 'MOB-OTHER' },
  { type: 'customer', email: 'mobile.customer@example.invalid', company: 'MOB-CUSTOMER' },
  { type: 'staff', email: 'mobile.admin@example.invalid', role: 'admin' },
  { type: 'staff', email: 'mobile.dispatcher@example.invalid', role: 'dispatcher' },
];
const command = process.argv[2] ?? 'serve';

function assertLocal(raw, synthetic = true) {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' ||
      (synthetic && !/^\/central_fleet_mobile_[a-f0-9]{12}$/.test(url.pathname))) {
    throw new Error('Refused: expected the isolated mobile database on local Docker port 55432.');
  }
  return url;
}
function environment(state) {
  assertLocal(state.databaseUrl);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(path|pathext|systemroot|windir|comspec|temp|tmp|userprofile|appdata|localappdata|programfiles|programfiles\(x86\)|home|homedrive|homepath|number_of_processors)$/i.test(key)) env[key] = value;
  }
  return { ...env, NODE_ENV: 'development', DATABASE_URL: state.databaseUrl,
    MOBILE_AUTH_JWT_SECRET: state.jwtSecret, APP_URL: `http://127.0.0.1:${port}`, NEXT_TELEMETRY_DISABLED: '1',
    CF_MOBILE_TEST_SECRET: createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex'),
    CARRIER_ONBOARDING_JOBS: 'off', CARRIER_NUDGES: 'off', CARRIER_GRADES: 'off',
    ZOHO_LEDGER_SYNC: 'off', ZOHO_MONEY_SYNC: 'off', ZOHO_RETRY: 'off', SMS_ARCHIVE_SYNC: 'off',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '11025', SMTP_SECURE: 'false', SMTP_FROM: 'mobile-test@example.invalid',
  };
}
function loadState() {
  if (!existsSync(statePath)) throw new Error('Initialize first: npm run backend:init');
  const state = JSON.parse(readFileSync(statePath, 'utf8'));
  assertLocal(state.databaseUrl);
  return state;
}
async function init() {
  let state;
  if (existsSync(statePath)) {
    state = loadState();
    if (state.ready) { console.log('Existing isolated mobile database retained.'); await accounts(); return; }
  }
  if (!state) {
  // Read the known original LOCAL configuration, then verify before any database write.
  const localEnv = resolve('D:/xamp/htdocs/Central-fleet-final/.env');
  const parsed = require('dotenv').parse(readFileSync(localEnv));
  const source = assertLocal(parsed.DATABASE_URL, false);
  if (source.pathname !== '/centralfleet') throw new Error('Unexpected source database; no changes made.');
  const adminUrl = new URL(source); adminUrl.pathname = '/postgres';
  const databaseName = `central_fleet_mobile_${randomBytes(6).toString('hex')}`;
  const target = new URL(source); target.pathname = '/' + databaseName;
  assertLocal(target.toString());
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try { await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`); }
  finally { await admin.$disconnect(); }
  state = { databaseUrl: target.toString(), jwtSecret: randomBytes(48).toString('hex'),
    email: 'mobile.carrier@example.invalid', otherEmail: 'other.carrier@example.invalid', password: randomBytes(24).toString('base64url') };
  mkdirSync(dirname(statePath), { recursive: true });
  writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
  }
  const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate', '--schema', 'prisma/schema.prisma'], {
    cwd: backend, env: environment(state), encoding: 'utf8', stdio: 'pipe',
  });
  if (result.status !== 0) throw new Error('Isolated schema initialization failed. Database retained for diagnosis; no restored/live database was changed.');
  const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
  try {
    await db.organization.upsert({ where: { id: 'MOB-CUSTOMER' }, update: {}, create: { id: 'MOB-CUSTOMER', companyName: 'Synthetic Mobile Customer', customerType: 'dealership', contactName: 'Test', contactEmail: 'customer@example.invalid', paymentTerms: 'net_30' } });
    for (const [id, email] of [['MOB-CARRIER', state.email], ['MOB-OTHER', state.otherEmail]]) {
      await db.carrier.upsert({ where: { id }, update: {}, create: { id, companyName: 'Synthetic ' + id, contactName: 'Mobile Test', contactEmail: email, portalEnabled: true } });
      await db.contact.upsert({ where: { email }, update: {}, create: { name: 'Synthetic Mobile Contact', email, type: 'carrier', portalAccess: true, passwordHash: hashSync(state.password, 10),
        carrierMemberships: { create: { carrierId: id, isPrimary: true, role: 'owner' } } } });
    }
    const ymd = new Date(); ymd.setUTCDate(ymd.getUTCDate() + 3);
    const base = { organizationId: 'MOB-CUSTOMER', carrierId: 'MOB-CARRIER', vehicleType: 'sedan', year: '2025', make: 'Toyota', model: 'Corolla',
      condition: 'running', transportType: 'open', pickupAddress: '100 Synthetic Way', pickupCity: 'Toronto', pickupProvince: 'ON',
      deliveryAddress: '200 Synthetic Way', deliveryCity: 'Montreal', deliveryProvince: 'QC', customerPrice: 1000, carrierCost: 800,
      estimatedPickupDate: ymd, estimatedDeliveryDate: ymd, status: 'carrier_pending_acceptance' };
    await db.order.createMany({ skipDuplicates: true, data: Array.from({ length: 7 }, (_, i) => ({ ...base, id: `MOB-LOAD-${String(i + 1).padStart(3, '0')}` })) });
    await db.order.upsert({ where: { id: 'MOB-OTHER-LOAD' }, update: {}, create: { ...base, id: 'MOB-OTHER-LOAD', carrierId: 'MOB-OTHER' } });
    state.ready = true;
    writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
    console.log('Ready: isolated synthetic database', new URL(state.databaseUrl).pathname.slice(1));
  } finally { await db.$disconnect(); }
  await accounts();
}

/** Create or refresh the README test logins (one per account type) in the isolated database only. */
async function accounts() {
  const state = loadState(); // assertLocal: refuses anything but central_fleet_mobile_<hex> on local port 55432
  const passwordHash = hashSync(TEST_PASSWORD, 10);
  const unlock = { passwordHash, failedAttempts: 0, lockedUntil: null, isActive: true };
  const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
  try {
    for (const account of TEST_ACCOUNTS) {
      if (account.type === 'staff') {
        await db.user.upsert({ where: { email: account.email }, update: { ...unlock, role: account.role },
          create: { ...unlock, email: account.email, name: 'Synthetic ' + account.role, role: account.role } });
      } else if (account.type === 'carrier') {
        await db.contact.update({ where: { email: account.email }, data: { ...unlock, portalAccess: true } });
      } else {
        const contact = await db.contact.upsert({ where: { email: account.email }, update: { ...unlock, portalAccess: true, type: 'customer' },
          create: { ...unlock, name: 'Synthetic Mobile Customer', email: account.email, type: 'customer', portalAccess: true } });
        await db.orgMembership.upsert({ where: { contactId_organizationId: { contactId: contact.id, organizationId: account.company } }, update: {},
          create: { contactId: contact.id, organizationId: account.company, role: 'owner', isPrimary: true } });
      }
    }
    state.password = TEST_PASSWORD; // the HTTP/browser test scripts sign in with this
    writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
    console.log('Test logins ready (password in README.md):', TEST_ACCOUNTS.map(account => account.email).join(', '));
  } finally { await db.$disconnect(); }
}

async function compare() {
  const parsed = require('dotenv').parse(readFileSync('D:/xamp/htdocs/Central-fleet-final/.env'));
  const url = assertLocal(parsed.DATABASE_URL, false);
  if (url.pathname !== '/centralfleet') throw new Error('Unexpected database.');
  const db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try {
    const columns = await db.$queryRaw`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`;
    const schema = readFileSync(resolve(backend, 'prisma/schema.prisma'), 'utf8').replace(/^\uFEFF/, '');
    const models = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
    const modelNames = new Set(models.map(match => match[1]));
    const missing = models.flatMap(([, model, body]) => {
      const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model;
      const names = new Set(columns.filter(row => row.table_name === table).map(row => row.column_name));
      const fields = [...body.matchAll(/^\s*(\w+)\s+(\w+)(?:\[\]|\?)?\s*([^\r\n]*)/gm)]
        .filter(match => !modelNames.has(match[2])).map(match => match[3].match(/@map\("([^"]+)"\)/)?.[1] ?? match[1]);
      const missingColumns = fields.filter(name => !names.has(name));
      return missingColumns.length ? [{ model, table, missing_table: names.size === 0, missing_columns: missingColumns }] : [];
    });
    mkdirSync(resolve(mobile, 'docs'), { recursive: true });
    writeFileSync(resolve(mobile, 'docs/local-schema-comparison.json'), JSON.stringify({ destination: 'local Docker localhost:55432/centralfleet', mode: 'read-only metadata against current schema source (not cached generated client)', schema_models: models.length, missing }, null, 2) + '\n');
    console.log('Read-only restored schema comparison saved. Models with missing columns/tables:', missing.length);
  } finally { await db.$disconnect(); }
}

if (command === 'init') await init();
else if (command === 'compare') await compare();
else if (command === 'accounts') await accounts();
else if (command === 'serve') {
  const state = loadState();
  // Loopback by default. Phone testing (npm run dev:phone) sets CF_BACKEND_HOST=0.0.0.0 so a phone on the same
  // Wi-Fi can reach this synthetic test server; nothing else changes.
  const host = process.env.CF_BACKEND_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  console.log(`Starting isolated local backend on ${host}:${port}; third-party credentials excluded.`);
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', host, '--port', String(port)], { cwd: backend, env: environment(state), stdio: 'inherit' });
  process.on('SIGINT', () => child.kill('SIGINT'));
  child.on('exit', code => { process.exitCode = code ?? 1; });
} else throw new Error('Use init, accounts, compare or serve.');
