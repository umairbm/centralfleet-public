import { randomBytes, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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
// Real data copy: a restored Azure dump in its own local database, served on its own port so it is never
// confused with the synthetic test server. Test scripts never use it (they read .local/backend.json).
const realStatePath = resolve(mobile, '.local/realcopy.json');
const realPort = 3041;
const dumpFolder = resolve(mobile, '../../database-backup');
// The local web checkout (its .env names the local Docker database) and the Docker container behind port
// 55432 differ between PCs: CF_WEB_DIR / CF_DOCKER_CONTAINER override, otherwise the known places are tried.
const WEB_DIRS = [process.env.CF_WEB_DIR, 'E:/central-revamp/central_fleet_rewamp', 'D:/xamp/htdocs/Central-fleet-final'].filter(Boolean);
function webEnvPath() {
  const found = WEB_DIRS.map(dir => resolve(dir, '.env')).find(file => existsSync(file));
  if (!found) throw new Error('Local web checkout .env not found. Set CF_WEB_DIR to the web checkout folder.');
  return found;
}
let containerName;
function dockerContainer() {
  if (containerName) return containerName;
  if (process.env.CF_DOCKER_CONTAINER) return (containerName = process.env.CF_DOCKER_CONTAINER);
  const listed = spawnSync('docker', ['ps', '--format', '{{.Names}}|{{.Ports}}'], { encoding: 'utf8' });
  const line = (listed.stdout || '').split(/\r?\n/).find(row => /:55432->5432\/tcp/.test(row));
  if (!line) throw new Error('No running Docker container publishes port 55432. Start Docker Desktop, or set CF_DOCKER_CONTAINER.');
  return (containerName = line.split('|')[0]);
}
const SYNTHETIC_DB = /^\/central_fleet_mobile_[a-f0-9]{12}$/;
const REAL_DB = /^\/central_fleet_realcopy_[a-f0-9]{12}$/;
// Heavy synthetic dataset for speed tests (scripts/heavy-seed.mjs), its own database and port.
const heavyStatePath = resolve(mobile, '.local/heavy.json');
const heavyPort = 3042;
const HEAVY_DB = /^\/central_fleet_heavy_[a-f0-9]{12}$/;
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

/** Only local Docker port 55432; `name` (a pattern, or false for any) pins the database. */
function assertLocal(raw, name = SYNTHETIC_DB) {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== '55432' || (name && !name.test(url.pathname))) {
    throw new Error('Refused: expected the isolated mobile database on local Docker port 55432.');
  }
  return url;
}
function environment(state, real = false, heavy = false) {
  assertLocal(state.databaseUrl, heavy ? HEAVY_DB : real ? REAL_DB : SYNTHETIC_DB);
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(path|pathext|systemroot|windir|comspec|temp|tmp|userprofile|appdata|localappdata|programfiles|programfiles\(x86\)|home|homedrive|homepath|number_of_processors)$/i.test(key)) env[key] = value;
  }
  return { ...env, NODE_ENV: 'development', DATABASE_URL: state.databaseUrl,
    MOBILE_AUTH_JWT_SECRET: state.jwtSecret, APP_URL: `http://127.0.0.1:${heavy ? heavyPort : real ? realPort : port}`, NEXT_TELEMETRY_DISABLED: '1',
    // Test-only hooks stay off on the real data copy.
    // Card payments use the web's pretend checkout on the synthetic server only (no Stripe key anywhere here).
    ...(real || heavy ? {} : { CF_MOBILE_TEST_SECRET: createHash('sha256').update(state.jwtSecret + ':test-attestation').digest('hex'), CARD_PAY_SIMULATOR: 'on' }),
    CARRIER_ONBOARDING_JOBS: 'off', CARRIER_NUDGES: 'off', CARRIER_GRADES: 'off',
    ZOHO_LEDGER_SYNC: 'off', ZOHO_MONEY_SYNC: 'off', ZOHO_RETRY: 'off', SMS_ARCHIVE_SYNC: 'off',
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '11025', SMTP_SECURE: 'false', SMTP_FROM: 'mobile-test@example.invalid',
  };
}
/**
 * Bring an existing local synthetic or heavy database up to the backend worktree's schema, so a web
 * update (new columns or enum values) works without rebuilding the data. Local Docker only.
 */
function pushSchema(state, heavy = false) {
  const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate', '--schema', 'prisma/schema.prisma'], {
    cwd: backend, env: environment(state, false, heavy), encoding: 'utf8', stdio: 'pipe',
  });
  if (result.status !== 0) throw new Error('Local schema update failed (no data was removed):\n' + (result.stderr || result.stdout).slice(-1500));
}
// The restored Azure copy keeps Azure's own migration history, which has a failed and many unrecorded
// entries, so `prisma migrate deploy` stops there. These web migrations are idempotent (IF NOT EXISTS)
// and are applied to the LOCAL copy directly. Add newer ones here when the web schema moves on.
// They run on every real-copy start, so a plain ADD COLUMN is made idempotent below (IF NOT EXISTS).
const REAL_COPY_MIGRATIONS = ['20261203120000_release_form_per_vehicle', '20261205120000_vehicle_type_hatchback_small_car',
  '20261208090000_inquiry_rate_quote_hatchback_small_car', '20261209120000_inquiry_exception', '20261209140000_carrier_vehicle_condition'];
function applyRealCopyMigrations(state) {
  const url = assertLocal(state.databaseUrl, REAL_DB);
  for (const name of REAL_COPY_MIGRATIONS) {
    const sql = readFileSync(resolve(backend, 'prisma/migrations', name, 'migration.sql'), 'utf8').replace(/ADD COLUMN (?!IF NOT EXISTS)/gi, 'ADD COLUMN IF NOT EXISTS ');
    const result = spawnSync('docker', ['exec', '-i', dockerContainer(), 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', decodeURIComponent(url.username), '-d', url.pathname.slice(1)],
      { input: sql, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`Local copy: migration ${name} failed:\n${result.stderr.slice(0, 1500)}`);
  }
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
  const localEnv = webEnvPath();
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
  pushSchema(state);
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

/** The local Docker connection the web checkout uses (its restored /centralfleet database). */
function localSource() {
  const parsed = require('dotenv').parse(readFileSync(webEnvPath()));
  const url = assertLocal(parsed.DATABASE_URL, false);
  if (url.pathname !== '/centralfleet') throw new Error('Unexpected source database; no changes made.');
  return url;
}

/** Models whose tables or columns are missing in `url` (read-only metadata, never rows). */
async function missingColumns(url) {
  const db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try {
    const columns = await db.$queryRaw`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`;
    const schema = readFileSync(resolve(backend, 'prisma/schema.prisma'), 'utf8').replace(/^\uFEFF/, '');
    const models = [...schema.matchAll(/^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm)];
    const modelNames = new Set(models.map(match => match[1]));
    return { models: models.length, missing: models.flatMap(([, model, body]) => {
      const table = body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model;
      const names = new Set(columns.filter(row => row.table_name === table).map(row => row.column_name));
      const fields = [...body.matchAll(/^\s*(\w+)\s+(\w+)(?:\[\]|\?)?\s*([^\r\n]*)/gm)]
        .filter(match => !modelNames.has(match[2])).map(match => match[3].match(/@map\("([^"]+)"\)/)?.[1] ?? match[1]);
      const absent = fields.filter(name => !names.has(name));
      return absent.length ? [{ model, table, missing_table: names.size === 0, missing_columns: absent }] : [];
    }) };
  } finally { await db.$disconnect(); }
}

// ---------------------------------------------------------------------------------------------
// Real data copy (local only). Restores an Azure dump from ../../database-backup into a NEW local
// database central_fleet_realcopy_<hex>; the live database is never contacted. Email goes to the
// local Mailpit and every third-party credential is left out, so nothing reaches real customers.

function latestDump(explicit) {
  if (explicit) return resolve(explicit);
  const files = existsSync(dumpFolder) ? readdirSync(dumpFolder).filter(name => /^azure_new_centralfleet_[\d_-]+\.sql$/.test(name)).sort() : [];
  if (!files.length) throw new Error('No azure_new_centralfleet_*.sql dump found in ' + dumpFolder);
  return resolve(dumpFolder, files.at(-1));
}

/** Drops statements that belong to the Azure server (create/connect database, owners, grants), keeps data as is. */
function dumpFilter() {
  const skip = /^(CREATE DATABASE |ALTER DATABASE |\\connect |GRANT |REVOKE |ALTER DEFAULT PRIVILEGES )|^ALTER .+ OWNER TO /;
  let rest = ''; let copying = false;
  const keep = line => {
    if (copying) { if (line === '\\.' || line === '\\.\r') copying = false; return line + '\n'; }
    if (/^COPY .+ FROM stdin;/.test(line)) { copying = true; return line + '\n'; }
    return skip.test(line) ? '' : line + '\n';
  };
  return new Transform({
    transform(chunk, _encoding, done) { const lines = (rest + chunk).split('\n'); rest = lines.pop(); done(null, lines.map(keep).join('')); },
    flush(done) { done(null, rest ? keep(rest) : ''); },
  });
}

function loadRealState() {
  if (!existsSync(realStatePath)) throw new Error('No real data copy yet: npm run backend:real');
  const state = JSON.parse(readFileSync(realStatePath, 'utf8'));
  assertLocal(state.databaseUrl, REAL_DB);
  return state;
}

async function realInit(fresh) {
  if (!fresh && existsSync(realStatePath)) { const state = loadRealState(); console.log('Using the real data copy from', state.dump); await realAccounts(); return; }
  const dump = latestDump(process.argv.find(arg => arg.endsWith('.sql')));
  const source = localSource();
  const adminUrl = new URL(source); adminUrl.pathname = '/postgres';
  const databaseName = `central_fleet_realcopy_${randomBytes(6).toString('hex')}`;
  const target = new URL(source); target.pathname = '/' + databaseName;
  assertLocal(target.toString(), REAL_DB);
  const previous = existsSync(realStatePath) ? loadRealState() : null;
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    console.log(`Restoring ${dump.split(/[\\/]/).pop()} into local ${databaseName} (a few minutes)...`);
    const psql = spawn('docker', ['exec', '-i', dockerContainer(), 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', decodeURIComponent(source.username), '-d', databaseName],
      { stdio: ['pipe', 'ignore', 'pipe'] });
    let errors = ''; psql.stderr.on('data', data => { if (errors.length < 2000) errors += data; });
    const exited = new Promise(done => psql.on('close', done));
    try { await pipeline(createReadStream(dump, 'utf8'), dumpFilter(), psql.stdin); } catch { /* psql stopped; reported below */ }
    const code = await exited;
    if (code !== 0) {
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
      throw new Error('Restore failed; the partial copy was removed. psql said:\n' + errors.slice(0, 2000));
    }
    const state = { databaseUrl: target.toString(), jwtSecret: randomBytes(48).toString('hex'), dump: dump.split(/[\\/]/).pop(), restoredAt: new Date().toISOString() };
    mkdirSync(dirname(realStatePath), { recursive: true });
    writeFileSync(realStatePath, JSON.stringify(state, null, 2) + '\n');
    if (previous) {
      const old = assertLocal(previous.databaseUrl, REAL_DB).pathname.slice(1);
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${old}" WITH (FORCE)`);
      console.log('Removed the older real data copy', old);
    }
  } finally { await admin.$disconnect(); }
  const { models, missing } = await missingColumns(loadRealState().databaseUrl);
  console.log(missing.length ? `Warning: ${missing.length} of ${models} models differ from the mobile backend schema: ${missing.map(item => item.model).join(', ')}` : `Schema check: all ${models} models match the mobile backend.`);
  await realAccounts();
}

/** In the local copy only: the README password for every portal contact and staff user, and unlocked. */
async function realAccounts() {
  const state = loadRealState(); // refuses anything but central_fleet_realcopy_<hex> on local port 55432
  applyRealCopyMigrations(state);
  const data ={ passwordHash: hashSync(TEST_PASSWORD, 10), failedAttempts: 0, lockedUntil: null };
  const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
  try {
    const contacts = await db.contact.updateMany({ where: { portalAccess: true, email: { not: null } }, data });
    const staff = await db.user.updateMany({ where: {}, data });
    const [carriers, customers, active] = await Promise.all([
      db.contact.count({ where: { portalAccess: true, type: 'carrier' } }), db.contact.count({ where: { portalAccess: true, type: 'customer' } }),
      db.user.count({ where: { isActive: true } })]);
    console.log(`Real data copy: password set in the LOCAL copy for ${contacts.count} portal contacts (${carriers} carrier, ${customers} customer) and ${staff.count} staff users (${active} active). Live is unchanged.`);
  } finally { await db.$disconnect(); }
}

// ---------------------------------------------------------------------------------------------
// Heavy synthetic dataset (local only): about 10x the real volume, generated, for speed tests.
function loadHeavyState() {
  if (!existsSync(heavyStatePath)) throw new Error('No heavy test database yet: npm run backend:heavy');
  const state = JSON.parse(readFileSync(heavyStatePath, 'utf8'));
  assertLocal(state.databaseUrl, HEAVY_DB);
  return state;
}
async function heavyInit(fresh) {
  if (!fresh && existsSync(heavyStatePath)) { const state = loadHeavyState(); pushSchema(state, true); console.log('Using the heavy test database from', state.createdAt); return; }
  const source = localSource();
  const adminUrl = new URL(source); adminUrl.pathname = '/postgres';
  const databaseName = `central_fleet_heavy_${randomBytes(6).toString('hex')}`;
  const target = new URL(source); target.pathname = '/' + databaseName;
  assertLocal(target.toString(), HEAVY_DB);
  const previous = existsSync(heavyStatePath) ? loadHeavyState() : null;
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  const state = { databaseUrl: target.toString(), jwtSecret: randomBytes(48).toString('hex'), createdAt: new Date().toISOString() };
  try {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    try {
      const pushed = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate', '--schema', 'prisma/schema.prisma'], {
        cwd: backend, env: environment(state, false, true), encoding: 'utf8', stdio: 'pipe' });
      if (pushed.status !== 0) throw new Error('Schema setup failed.');
      console.log(`Filling local ${databaseName} with synthetic data (a few minutes)...`);
      const { seedHeavy } = await import('./heavy-seed.mjs');
      const db = new PrismaClient({ datasources: { db: { url: state.databaseUrl } } });
      try { await seedHeavy(db, hashSync(TEST_PASSWORD, 10)); await db.$executeRawUnsafe('ANALYZE'); } finally { await db.$disconnect(); }
    } catch (error) {
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
      throw error;
    }
    mkdirSync(dirname(heavyStatePath), { recursive: true });
    writeFileSync(heavyStatePath, JSON.stringify(state, null, 2) + '\n');
    if (previous) {
      const old = assertLocal(previous.databaseUrl, HEAVY_DB).pathname.slice(1);
      await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${old}" WITH (FORCE)`);
      console.log('Removed the older heavy test database', old);
    }
  } finally { await admin.$disconnect(); }
  console.log('Heavy test database ready:', databaseName);
}

async function compare() {
  const url = localSource();
  const { models, missing } = await missingColumns(url);
  mkdirSync(resolve(mobile, 'docs'), { recursive: true });
  writeFileSync(resolve(mobile, 'docs/local-schema-comparison.json'), JSON.stringify({ destination: 'local Docker localhost:55432/centralfleet', mode: 'read-only metadata against current schema source (not cached generated client)', schema_models: models, missing }, null, 2) + '\n');
  console.log('Read-only restored schema comparison saved. Models with missing columns/tables:', missing.length);
}

if (command === 'init') await init();
else if (command === 'real-init') await realInit(process.argv.includes('--fresh'));
else if (command === 'real-accounts') await realAccounts();
else if (command === 'heavy-init') await heavyInit(process.argv.includes('--fresh'));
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
} else if (command === 'real-serve') {
  const state = loadRealState();
  const host = process.env.CF_BACKEND_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  console.log(`Starting the REAL DATA COPY backend on ${host}:${realPort} (local copy of ${state.dump}); third-party credentials excluded.`);
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', host, '--port', String(realPort)], { cwd: backend, env: environment(state, true), stdio: 'inherit' });
  process.on('SIGINT', () => child.kill('SIGINT'));
  child.on('exit', code => { process.exitCode = code ?? 1; });
} else if (command === 'heavy-serve') {
  const state = loadHeavyState();
  const host = process.env.CF_BACKEND_HOST === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  console.log(`Starting the HEAVY TEST backend on ${host}:${heavyPort} (synthetic data); third-party credentials excluded.`);
  const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '--hostname', host, '--port', String(heavyPort)], { cwd: backend, env: environment(state, false, true), stdio: 'inherit' });
  process.on('SIGINT', () => child.kill('SIGINT'));
  child.on('exit', code => { process.exitCode = code ?? 1; });
} else throw new Error('Use init, accounts, compare, serve, real-init [--fresh] [dump.sql], real-accounts, real-serve, heavy-init [--fresh] or heavy-serve.');
