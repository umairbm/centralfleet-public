import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { OFFLINE_MAX_AGE_MS, restoreFor, snapshot } from '../src/storage/offline-model';
import { ApiClient, ApiError } from '../src/api/client';
import type { SavedSession } from '../src/api/contracts';

test('offline snapshot keeps carrier reads of this session only, and comes back under the new session key', () => {
  const client = new QueryClient();
  client.setQueryData(['live-1', 'loads', 'active', ''], { pages: [{ orders: [{ id: 'L1' }] }], pageParams: [null] });
  client.setQueryData(['live-1', 'load', 'L1'], { order: { id: 'L1' } });
  client.setQueryData(['live-1', 'me'], { carrier: { id: 'C1' } });
  client.setQueryData(['live-1', 'payments'], { secret: true });
  client.setQueryData(['live-0', 'load', 'OLD'], { order: { id: 'OLD' } });
  const saved = snapshot(client, 'live-1', 'carrier', 1000);
  assert.deepEqual(saved.queries.map(q => q.queryKey).sort(), [['load', 'L1'], ['loads', 'active', ''], ['me']].sort());

  const raw = JSON.stringify(saved);
  const back = restoreFor(raw, 'live-2', 'carrier', 2000)!;
  assert.ok(back.queries.every(q => q.queryKey[0] === 'live-2' && q.queryHash === JSON.stringify(q.queryKey)));
  assert.equal(restoreFor(raw, 'live-2', 'customer', 2000), null, 'another account type never sees it');
  assert.equal(restoreFor(raw, 'live-2', 'carrier', 1000 + OFFLINE_MAX_AGE_MS + 1), null, 'older than three days is dropped');
  assert.equal(restoreFor('{broken', 'live-2', 'carrier'), null);
});

test('offline snapshot keeps only the newest 40 load details', () => {
  const client = new QueryClient();
  for (let i = 0; i < 45; i++) client.setQueryData(['k', 'load', 'L' + i], { i }, { updatedAt: i });
  const saved = snapshot(client, 'k', 'carrier');
  const ids = saved.queries.filter(q => q.queryKey[0] === 'load').map(q => q.queryKey[1]);
  assert.equal(ids.length, 40); assert.ok(!ids.includes('L0') && ids.includes('L44'));
});

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const tokens = (n: number) => ({ ok: true, access_token: `access-${n}`, refresh_token: `refresh-${n}`, expires_in: 900, account_type: 'carrier' });
function client(handler: (path: string, init: RequestInit) => Response | Promise<Response>) {
  let saved: SavedSession | null = { refreshToken: 'refresh-0', accountType: 'carrier' };
  let expired = 0;
  const api = new ApiClient({ baseUrl: 'https://staging.example.com',
    storage: { read: async () => saved, write: async value => { saved = value; }, clear: async () => { saved = null; } },
    fetcher: (async (url, init) => handler(String(url).replace('https://staging.example.com', ''), init ?? {})) as typeof fetch,
    onExpired: () => { expired++; } });
  return { api, saved: () => saved, expired: () => expired };
}

test('offline start keeps the sign-in; the first write gets a fresh token first and is sent once', async () => {
  let online = false; const sent: string[] = [];
  const f = client(async (path, init) => {
    if (!online) throw new TypeError('Network request failed');
    if (path === '/api/mobile/auth/refresh') return json(tokens(1));
    sent.push(`${path} ${(init.headers as Record<string, string>).Authorization}`);
    await new Promise(resolve => setTimeout(resolve, 5));
    return json({ ok: true });
  });
  const restored = await f.api.restoreAllowingOffline();
  assert.deepEqual(restored, { saved: { refreshToken: 'refresh-0', accountType: 'carrier' }, offline: true });
  await assert.rejects(f.api.write('PATCH', '/api/carriers/profile', {}), (e: unknown) => e instanceof ApiError && /nothing was sent/.test(e.message));
  online = true;
  const [first, second] = await Promise.allSettled([f.api.write('PATCH', '/api/carriers/profile', {}), f.api.write('PATCH', '/api/carriers/profile', {})]);
  assert.equal(first.status, 'fulfilled');
  assert.ok(second.status === 'rejected' && (second.reason as ApiError).status === 409, 'a double tap is refused while the first is in flight');
  assert.deepEqual(sent, ['/api/carriers/profile Bearer access-1']);
  assert.equal(f.saved()?.refreshToken, 'refresh-1');
});

test('offline start: a sign-in the server ended still signs out at once', async () => {
  const f = client(path => path === '/api/mobile/auth/refresh' ? json({ ok: false, error: 'Refresh session was already used.' }, 401) : json({ ok: true }));
  await assert.rejects(f.api.restoreAllowingOffline());
  assert.equal(f.saved(), null); assert.equal(f.expired(), 1);
});
