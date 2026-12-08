import type { QueryClient } from '@tanstack/react-query';

// Browser preview: nothing is kept between page loads (the web session itself is in memory only).
export const offlineCache = {
  async load(_client: QueryClient, _sessionKey: string, _accountType: string): Promise<number | null> { return null; },
  save(_client: QueryClient, _sessionKey: string, _accountType: string) {},
  clear() {},
};
