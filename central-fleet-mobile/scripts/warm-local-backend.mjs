// Compile every API route the app calls on the LOCAL test server once, before the browser/HTTP tests.
// The Next development server compiles a route on its first request (8-25 s each on a cold start), longer
// than the app's 20 s request limit, so the first test runs used to time out. Run it right before the
// tests: later compiles of the same route reuse the server's build cache and are much faster. (Keeping
// every route loaded was tried and dropped: each upload under public/ then rebuilt all of them, and
// requests failed during that rebuild.)
// Each request is a GET with a dummy bearer token: the route compiles and answers 401/404/405 before any
// database work. Nothing is written. Local test servers only (127.0.0.1 ports 3040-3042).
// Usage: npm run backend:warm [-- --port 3041]
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mobile = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const portArg = process.argv.indexOf('--port');
const port = portArg > 0 ? Number(process.argv[portArg + 1]) : 3040;
if (![3040, 3041, 3042].includes(port)) throw new Error('Refused: only the local test servers (127.0.0.1:3040-3042).');
const base = `http://127.0.0.1:${port}`;
const PREFIXES = ['/api/mobile/', '/api/admin/', '/api/carriers/', '/api/portal/', '/api/uploads/'];

/** API paths written in the app source ('/api/...' and `/api/${id}/...`), dynamic parts as "warmup". */
function appApiPaths() {
  const paths = new Set();
  const walk = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.tsx?$/.test(entry.name)) continue;
      for (const match of readFileSync(full, 'utf8').matchAll(/['`](\/api\/[^'`\s]+)/g)) {
        // A nested template part (`${a.replace(...)}`) is not matched whole: cut the path there.
        const path = match[1].replace(/\$\{[^}]*\}/g, 'warmup').split(/[?$(]/)[0].replace(/\/+$/, '');
        if (PREFIXES.some(prefix => path.startsWith(prefix)) && !path.includes('..')) paths.add(path);
      }
    }
  };
  walk(resolve(mobile, 'src'));
  return [...paths].sort();
}

async function warm(path) {
  const started = Date.now();
  try {
    const response = await fetch(base + path, { headers: { Accept: 'application/json', Authorization: 'Bearer warmup' }, redirect: 'manual', signal: AbortSignal.timeout(180_000) });
    await response.arrayBuffer().catch(() => {});
    return { path, status: response.status, ms: Date.now() - started };
  } catch (error) {
    return { path, status: 0, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) };
  }
}

const reachable = await fetch(base + '/api/mobile/v1/me', { signal: AbortSignal.timeout(180_000) }).catch(() => null);
if (!reachable) throw new Error(`The local test server is not running on ${base}. Start it first (npm run backend:serve).`);
const paths = appApiPaths();
console.log(`Warming ${paths.length} API routes on ${base} (dummy token, nothing is written)...`);
const started = Date.now();
const results = [];
const queue = [...paths];
// Three at a time: the development server compiles one route after another anyway.
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) results.push(await warm(queue.shift())); }));
const failed = results.filter(result => result.status === 0 || result.status >= 500);
for (const result of failed) console.log(`  ${result.status || 'no answer'} ${result.path}${result.error ? ' (' + result.error + ')' : ''}`);
const slowest = [...results].sort((a, b) => b.ms - a.ms).slice(0, 3).map(result => `${result.path} ${Math.round(result.ms / 1000)} s`).join(', ');
console.log(`Done in ${Math.round((Date.now() - started) / 1000)} s; slowest: ${slowest}.${failed.length ? ` ${failed.length} route(s) did not answer cleanly (listed above).` : ''}`);
