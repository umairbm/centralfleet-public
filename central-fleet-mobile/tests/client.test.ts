import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiClient, ApiError, MutationOutcomeUnknown, assertLiveReadOnly, validateBaseUrl } from '../src/api/client';
import type { SavedSession } from '../src/api/contracts';

function fixture(handler: (path: string, init: RequestInit) => Promise<Response> | Response) {
  let saved: SavedSession | null = null;
  const writes: SavedSession[] = [];
  const client = new ApiClient({ baseUrl: 'https://staging.example.com',
    storage: { read: async () => saved, write: async value => { saved = value; writes.push(value); }, clear: async () => { saved = null; } },
    fetcher: (async (url, init) => handler(String(url).replace('https://staging.example.com', ''), init ?? {})) as typeof fetch,
  });
  return { client, writes, saved: () => saved };
}
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const token = (access: string, refresh: string) => ({ ok: true, access_token: access, refresh_token: refresh, expires_in: 900, account_type: 'carrier' });

test('live database policy blocks every write method on the production domain and subdomains', () => {
  for (const origin of ['https://centralfleet.ca', 'https://www.centralfleet.ca', 'https://api.centralfleet.ca', 'https://centralfleet.ca.', 'https://API.CENTRALFLEET.CA.:443']) {
    for (const method of ['POST', 'PATCH', 'PUT', 'DELETE', 'post']) {
      assert.throws(() => assertLiveReadOnly(origin, method), /read-only/);
    }
    for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.doesNotThrow(() => assertLiveReadOnly(origin, method));
  }
  assert.doesNotThrow(() => assertLiveReadOnly('http://localhost:3000', 'POST'));
});
test('production login is rejected before sending a request or storing credentials', async () => {
  let requests = 0;
  let writes = 0;
  const client = new ApiClient({ baseUrl: 'https://centralfleet.ca',
    storage: { read: async () => null, clear: async () => {}, write: async () => { writes++; } },
    fetcher: (async () => { requests++; return json(token('access', 'refresh')); }) as typeof fetch,
  });
  await assert.rejects(client.login('synthetic@example.test', 'synthetic'), /read-only/);
  assert.equal(requests, 0); assert.equal(writes, 0);
});

test('simultaneous expired reads share one refresh and use the rotated credential', async () => {
  let refreshes = 0;
  const f = fixture(async (path, init) => {
    if (path.endsWith('/login')) return json(token('old', 'refresh-1'));
    if (path.endsWith('/refresh')) { refreshes++; await new Promise(resolve => setTimeout(resolve, 20)); return json(token('new', 'refresh-2')); }
    return (init.headers as Record<string, string>).Authorization === 'Bearer new' ? json({ ok: true, result: 'scoped' }) : json({ ok: false }, 401);
  });
  await f.client.login('carrier@example.test', 'synthetic');
  const results = await Promise.all(Array.from({ length: 8 }, () => f.client.get('/api/carriers/loads')));
  assert.equal(refreshes, 1); assert.equal(results.length, 8); assert.equal(f.saved()?.refreshToken, 'refresh-2');
});
test('a forbidden read is not retried or refreshed', async () => {
  let refreshes = 0;
  const f = fixture((path) => {
    if (path.endsWith('/login')) return json(token('access', 'refresh'));
    if (path.endsWith('/refresh')) refreshes++;
    return json({ ok: false, error: 'Forbidden' }, 403);
  });
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.get('/api/carriers/loads/other-carrier'), (error: unknown) => error instanceof ApiError && error.status === 403);
  assert.equal(refreshes, 0);
});
test('a revoked refresh removes the saved session', async () => {
  const f = fixture(path => path.endsWith('/login') ? json(token('access', 'revoked')) : json({ ok: false, error: 'Revoked' }, 401));
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.get('/api/carriers/loads'));
  assert.equal(f.saved(), null);
});
test('logout clears the credential even when revocation is offline', async () => {
  const f = fixture(path => { if (path.endsWith('/login')) return json(token('access', 'refresh')); throw new TypeError('Offline'); });
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.logout()); assert.equal(f.saved(), null); assert.equal(f.client.accountType, null);
});
test('a refresh response arriving after logout cannot restore access', async () => {
  let finish: () => void = () => {};
  let started: () => void = () => {};
  const waiting = new Promise<void>(resolve => { started = resolve; });
  const blocked = new Promise<void>(resolve => { finish = resolve; });
  const f = fixture(async path => {
    if (path.endsWith('/login')) return json(token('old', 'r1'));
    if (path.endsWith('/refresh')) { started(); await blocked; return json(token('new', 'r2')); }
    if (path.endsWith('/logout')) return json({ ok: true });
    return json({ ok: false }, 401);
  });
  await f.client.login('carrier@example.test', 'synthetic');
  const request = f.client.get('/api/carriers/loads');
  const rejected = assert.rejects(request);
  await waiting; await f.client.logout(); finish(); await rejected;
  assert.equal(f.saved(), null); assert.equal(f.client.accountType, null);
});
test('only one replay occurs when the replacement access token is rejected', async () => {
  let reads = 0;
  const f = fixture(path => {
    if (path.endsWith('/login')) return json(token('old', 'r1'));
    if (path.endsWith('/refresh')) return json(token('new', 'r2'));
    reads++; return json({ ok: false }, 401);
  });
  await f.client.login('carrier@example.test', 'synthetic'); await assert.rejects(f.client.get('/api/carriers/loads'));
  assert.equal(reads, 2);
});
test('release origins require HTTPS; credentials and URL paths are rejected', () => {
  assert.equal(validateBaseUrl('http://10.0.2.2:3000', true), 'http://10.0.2.2:3000');
  assert.throws(() => validateBaseUrl('http://10.0.2.2:3000', false));
  // Shared-address Wi-Fi (100.64.0.0/10) counts as local in development only; neighbours outside it do not.
  assert.equal(validateBaseUrl('http://100.64.0.152:3040', true), 'http://100.64.0.152:3040');
  assert.equal(validateBaseUrl('http://100.127.255.1:3040', true), 'http://100.127.255.1:3040');
  assert.throws(() => validateBaseUrl('http://100.64.0.152:3040', false));
  assert.throws(() => validateBaseUrl('http://100.128.0.1:3040', true));
  assert.throws(() => validateBaseUrl('http://100.63.0.1:3040', true));
  assert.throws(() => validateBaseUrl('http://centralfleet.ca', true));
  assert.throws(() => validateBaseUrl('https://user:password@example.com', true));
  assert.throws(() => validateBaseUrl('https://example.com/api', true));
});
test('secure-storage failures do not create an authenticated session', async () => {
  const client = new ApiClient({ baseUrl: 'https://staging.example.com',
    storage: { read: async () => null, clear: async () => {}, write: async () => { throw new Error('Vault unavailable'); } },
    fetcher: (async () => json(token('access', 'refresh'))) as typeof fetch,
  });
  await assert.rejects(client.login('carrier@example.test', 'synthetic'), /Vault unavailable/);
  assert.equal(client.accountType, null);
});
test('a failed logout can retry server revocation with the same refresh credential', async () => {
  let calls = 0;
  const f = fixture((path, init) => {
    if (path.endsWith('/login')) return json(token('access', 'refresh-to-revoke'));
    assert.equal(JSON.parse(String(init.body)).refresh_token, 'refresh-to-revoke');
    if (++calls === 1) throw new TypeError('Offline');
    return json({ ok: true });
  });
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.logout()); await f.client.logout();
  assert.equal(calls, 2); assert.equal(f.saved(), null);
});
test('a write rejected with 401 is not automatically refreshed or replayed', async () => {
  let writes = 0; let refreshes = 0;
  const f = fixture(path => {
    if (path.endsWith('/login')) return json(token('access', 'refresh'));
    if (path.endsWith('/refresh')) refreshes++;
    writes++; return json({ ok: false, error: 'Expired' }, 401);
  });
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.mutate('POST', '/api/carriers/loads/test/respond', { decision: 'accept' }, 'version'), error => error instanceof ApiError && error.status === 401);
  assert.equal(writes, 1); assert.equal(refreshes, 0);
});
test('uncertain server failures require reconciliation and are never retried automatically', async () => {
  let writes = 0;
  const f = fixture(path => {
    if (path.endsWith('/login')) return json(token('access', 'refresh'));
    writes++; return json({ ok: false, error: 'Unavailable' }, 503);
  });
  await f.client.login('carrier@example.test', 'synthetic');
  await assert.rejects(f.client.mutate('PATCH', '/api/carriers/loads/test/eta', { estimated_delivery_date: '2026-12-03' }, 'version'), MutationOutcomeUnknown);
  assert.equal(writes, 1);
});
test('a second tap cannot submit an in-flight write twice', async () => {
  let finish: () => void = () => {}; let writes = 0;
  const blocked = new Promise<void>(resolve => { finish = resolve; });
  const f = fixture(async path => {
    if (path.endsWith('/login')) return json(token('access', 'refresh'));
    writes++; await blocked; return json({ ok: true });
  });
  await f.client.login('carrier@example.test', 'synthetic');
  const first = f.client.mutate('POST', '/respond', { decision: 'accept' }, 'version');
  await assert.rejects(f.client.mutate('POST', '/respond', { decision: 'accept' }, 'version'), /already being submitted/);
  finish(); await first; assert.equal(writes, 1);
});
test('photo upload leaves multipart content type to the transport and is sent once', async () => {
  let requests = 0;
  const form = new FormData(); form.set('upload_id', 'synthetic-upload');
  const f = fixture((path, init) => {
    if (path.endsWith('/login')) return json(token('access', 'refresh'));
    requests++; assert.equal(init.body, form); assert.equal((init.headers as Record<string, string>)['Content-Type'], undefined);
    return json({ ok: true, evidence: { id: 1 } });
  });
  await f.client.login('carrier@example.test', 'synthetic'); await f.client.upload('/api/mobile/v1/loads/test/evidence', form); assert.equal(requests, 1);
});
test('photo upload to live is blocked before any request is sent', async () => {
  let requests = 0;
  const client = new ApiClient({ baseUrl: 'https://centralfleet.ca', storage: { read: async () => null, write: async () => {}, clear: async () => {} }, fetcher: (async () => { requests++; return json({ ok: true }); }) as typeof fetch });
  await assert.rejects(client.upload('/api/mobile/v1/loads/test/evidence', new FormData()), /read-only/); assert.equal(requests, 0);
});
test('document downloads use the bearer token, refresh once on 401 and enforce limits', async () => {
  let reads = 0;
  const { client } = fixture(async (path, init) => {
    if (path === '/api/mobile/auth/login') return json(token('a1', 'r1'));
    if (path === '/api/mobile/auth/refresh') return json(token('a2', 'r2'));
    reads++;
    const auth = (init.headers as Record<string, string>).Authorization;
    if (path === '/doc' && auth === 'Bearer a1') return json({ ok: false, error: 'expired' }, 401);
    if (path === '/doc') return new Response(new Uint8Array([37, 80, 68, 70]), { status: 200, headers: { 'Content-Type': 'application/pdf; charset=binary' } });
    if (path === '/big') return new Response('x', { status: 200, headers: { 'Content-Length': String(60 * 1024 * 1024) } });
    if (path === '/missing') return json({ ok: false, error: 'Document not found.' }, 404);
    return new Response(new Uint8Array(0), { status: 200 });
  });
  await client.login('carrier@example.test', 'synthetic');
  const file = await client.getFile('/doc');
  assert.equal(file.contentType, 'application/pdf');
  assert.equal(file.bytes.byteLength, 4);
  assert.equal(reads, 2);
  await assert.rejects(client.getFile('/big'), (error: ApiError) => error.status === 413);
  await assert.rejects(client.getFile('/missing'), /Document not found/);
  await assert.rejects(client.getFile('/empty'), /empty/);
});
test('document reads from live are allowed (GET) but never send writes', async () => {
  const methods: string[] = [];
  const client = new ApiClient({ baseUrl: 'https://centralfleet.ca', storage: { read: async () => null, write: async () => {}, clear: async () => {} },
    fetcher: (async (_url, init) => { methods.push(init?.method ?? 'GET'); return new Response(new Uint8Array([1]), { status: 200 }); }) as typeof fetch });
  await client.getFile('/api/carriers/loads/X/documents/1/file');
  assert.deepEqual(methods, ['GET']);
});

test('carrier writes send once, never replay after a 401, and report unknown outcomes', async () => {
  const calls: string[] = [];
  let reject = true;
  const { client } = fixture(async (path, init) => {
    calls.push(`${init.method ?? 'GET'} ${path}`);
    if (path === '/api/mobile/auth/login') return json(token('a1', 'r1'));
    if (path === '/api/mobile/auth/refresh') return json(token('a2', 'r2'));
    if (path === '/api/carriers/profile') { if (reject) { reject = false; return json({ ok: false, error: 'Unauthorized' }, 401); } return json({ ok: true }); }
    if (path === '/api/carriers/documents/7') return json({ ok: false, error: 'boom' }, 502);
    return json({ ok: true });
  });
  await client.login('carrier@example.com', 'secret');
  await assert.rejects(client.write('PATCH', '/api/carriers/profile', { action: 'notifications' }), (error: ApiError) => error.status === 401 && /tap again/.test(error.message));
  assert.deepEqual(calls.filter(call => call.includes('profile')), ['PATCH /api/carriers/profile'], 'the write itself is not replayed');
  assert.ok(calls.includes('POST /api/mobile/auth/refresh'), 'sign-in is renewed for the next tap');
  await client.write('PATCH', '/api/carriers/profile', { action: 'notifications' });
  await assert.rejects(client.write('DELETE', '/api/carriers/documents/7'), MutationOutcomeUnknown);
  assert.equal(calls.filter(call => call === 'DELETE /api/carriers/documents/7').length, 1);
});
test('carrier writes to live are blocked before any request', async () => {
  let requests = 0;
  const client = new ApiClient({ baseUrl: 'https://centralfleet.ca', storage: { read: async () => null, write: async () => {}, clear: async () => {} },
    fetcher: (async () => { requests++; return json({ ok: true }); }) as typeof fetch });
  for (const method of ['POST', 'PATCH', 'PUT', 'DELETE'] as const) await assert.rejects(client.write(method, '/api/carriers/profile', {}), /read-only/);
  assert.equal(requests, 0);
});
