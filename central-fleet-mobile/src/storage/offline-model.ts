// What a carrier can read without signal: the account, the load lists and the loads already opened.
// Saved in the app's private folder after each successful read, read back when the app starts, never
// older than three days, and removed on sign-out or when the sign-in ends.
import { dehydrate, hashKey, type DehydratedState, type QueryClient } from '@tanstack/react-query';

export const OFFLINE_KEYS = new Set(['me', 'features', 'loads', 'load']);
export const OFFLINE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
export const OFFLINE_MAX_DETAILS = 40;
export type OfflineSnapshot = { v: 1; savedAt: number; accountType: string; queries: DehydratedState['queries'] };

/** Successful carrier reads of this session, keys without the session part, newest 40 load details. */
export function snapshot(client: QueryClient, sessionKey: string, accountType: string, now = Date.now()): OfflineSnapshot {
  const state = dehydrate(client, { shouldDehydrateQuery: query => query.state.status === 'success' && query.queryKey[0] === sessionKey && OFFLINE_KEYS.has(String(query.queryKey[1])) });
  const details = state.queries.filter(q => q.queryKey[1] === 'load').sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt).slice(0, OFFLINE_MAX_DETAILS);
  const queries = [...state.queries.filter(q => q.queryKey[1] !== 'load'), ...details]
    .map(q => { const queryKey = q.queryKey.slice(1); return { ...q, queryKey, queryHash: hashKey(queryKey) }; });
  return { v: 1, savedAt: now, accountType, queries };
}

/** A stored snapshot for this account type, under the new session's keys; null when missing, stale or not ours. */
export function restoreFor(raw: string | null, sessionKey: string, accountType: string, now = Date.now()): DehydratedState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OfflineSnapshot>;
    if (parsed.v !== 1 || parsed.accountType !== accountType || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > OFFLINE_MAX_AGE_MS || !Array.isArray(parsed.queries)) return null;
    const queries = parsed.queries.filter(q => Array.isArray(q.queryKey) && OFFLINE_KEYS.has(String(q.queryKey[0])))
      .map(q => { const queryKey = [sessionKey, ...q.queryKey]; return { ...q, queryKey, queryHash: hashKey(queryKey) }; });
    return { mutations: [], queries };
  } catch { return null; }
}
