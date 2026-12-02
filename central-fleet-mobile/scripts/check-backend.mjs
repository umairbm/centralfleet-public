import assert from 'node:assert/strict';

const origin = process.env.CF_BACKEND_ORIGIN ?? 'http://localhost:3000';
const host = new URL(origin).hostname.toLowerCase().replace(/\.$/, '');
if (host === 'centralfleet.ca' || host.endsWith('.centralfleet.ca')) {
  throw new Error('Live Central Fleet is read-only. This script includes POST probes; use the local backend.');
}
const probes = [
  ['GET', '/api/carriers/me', 401],
  ['GET', '/api/carriers/loads', 401],
  ['GET', '/api/portal/me', 401],
  ['POST', '/api/mobile/auth/refresh', 400],
  ['POST', '/api/mobile/auth/logout', 400],
];
for (const [method, path, expected] of probes) {
  const response = await fetch(new URL(path, origin), { method, redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { Accept: 'application/json', ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
    ...(method === 'POST' ? { body: '{}' } : {}),
  });
  assert.equal(response.status, expected, `${method} ${path}`);
  const body = await response.json();
  assert.equal(body.ok, false);
  console.log(`PASS ${method} ${path}: ${response.status}`);
}
console.log('Unauthenticated contract smoke checks only. No login, records or mutations exercised.');
