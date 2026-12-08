import { File, Paths } from 'expo-file-system';
import { hydrate, type QueryClient } from '@tanstack/react-query';
import { restoreFor, snapshot } from './offline-model';

// App-private documents folder, like report drafts. One file, rewritten after reads (throttled).
const file = () => new File(Paths.document, 'offline-carrier-cache.json');

export const offlineCache = {
  async load(client: QueryClient, sessionKey: string, accountType: string): Promise<number | null> {
    try {
      const f = file(); if (!f.exists) return null;
      const raw = await f.text();
      const state = restoreFor(raw, sessionKey, accountType);
      if (!state) { f.delete(); return null; }
      hydrate(client, state);
      return (JSON.parse(raw) as { savedAt: number }).savedAt;
    } catch { return null; }
  },
  save(client: QueryClient, sessionKey: string, accountType: string) {
    try {
      const data = snapshot(client, sessionKey, accountType);
      const f = file(); if (!data.queries.length) return;
      if (!f.exists) f.create();
      f.write(JSON.stringify(data));
    } catch { /* Best effort: reading offline is a convenience, never a reason to fail a screen. */ }
  },
  clear() { try { const f = file(); if (f.exists) f.delete(); } catch { /* best effort */ } },
};
