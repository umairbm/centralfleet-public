import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import * as Network from 'expo-network';
import { ApiClient, validateBaseUrl } from '../../api/client';
import type { AccountType } from '../../api/contracts';
import { sessionStorage } from '../../storage/session';
import { draftStorage } from '../../storage/drafts';
import { clearDocumentCache } from '../loads/documents';

type Session = { key: string; accountType: AccountType; demo: boolean };
type Auth = {
  session: Session | null; ready: boolean; error: string | null; api: ApiClient | null;
  configError: string | null; cleanupPending: boolean; login(email: string, password: string): Promise<void>;
  /** Sample workspace for one account type: sample data only, nothing is sent. */
  demo(accountType?: AccountType): void; logout(): Promise<void>; retryRestore(): Promise<void>;
  /** Customer: make another of the person's dealerships the active one (new tokens, empty cache). */
  switchOrganization(organizationId: string): Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function useAuth() { const value = useContext(Context); if (!value) throw new Error('AuthProvider missing'); return value; }
const loopbackApi = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(process.env.EXPO_PUBLIC_API_BASE_URL ?? '');
/** On a phone, 127.0.0.1 is the phone itself: a connection failure there means the app was started for the PC browser. */
const phoneHint = (message: string) => Platform.OS !== 'web' && loopbackApi && /fetch failed|connect|network request failed/i.test(message)
  ? 'This phone cannot reach the test server: the app was started for the PC browser (address 127.0.0.1). On the PC, close that window and run start-phone.cmd (npm run dev:phone), then scan the new QR code.'
  : message;
export const errorMessage = (error: unknown) => error instanceof Error ? phoneHint(error.message) : 'Unable to connect. Please try again.';
const config = (() => {
  try {
    const raw = process.env.EXPO_PUBLIC_API_BASE_URL;
    if (!raw) return { url: null, error: __DEV__
      ? 'Sign in is off: this app was started without a server address (plain npm start). Close this window and run start-local.cmd for the browser, or start-phone.cmd for Expo Go. You can still explore the demo.'
      : 'Live sign-in is not configured yet. You can explore the demo.' };
    return { url: validateBaseUrl(raw, __DEV__), error: null };
  } catch (error) { return { url: null, error: errorMessage(error) }; }
})();
/** Host shown in the account screen, e.g. 127.0.0.1:3040. */
export const apiOrigin = config.url ? new URL(config.url).host : null;

export function AuthProvider({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: {
    staleTime: 60000, gcTime: 300000, retry: false,
  } } }));
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleanupPending, setCleanupPending] = useState(false);
  const [api] = useState(() => config.url ? new ApiClient({ baseUrl: config.url, storage: sessionStorage,
    onExpired: () => { queryClient.clear(); setSession(null); setError('Your session has expired. Please sign in again.'); },
  }) : null);

  async function retryRestore() {
    setReady(false); setError(null);
    try {
      const saved = await api?.restore();
      if (saved) setSession({ key: `live-${Date.now()}`, accountType: saved.accountType, demo: false });
    } catch (error) { setError(errorMessage(error)); }
    finally { setReady(true); }
  }
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        const saved = await api?.restore();
        if (mounted && saved) setSession({ key: `live-${Date.now()}`, accountType: saved.accountType, demo: false });
      } catch (error) { if (mounted) setError(errorMessage(error)); }
      finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
  }, [api]);
  useEffect(() => {
    const app = AppState.addEventListener('change', state => { if (Platform.OS !== 'web') focusManager.setFocused(state === 'active'); });
    const update = (state: Network.NetworkState) => onlineManager.setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    const network = Network.addNetworkStateListener(update);
    void Network.getNetworkStateAsync().then(update).catch(() => {});
    return () => { app.remove(); network.remove(); };
  }, []);
  const value: Auth = {
    session, ready, error, api, configError: config.error, cleanupPending, retryRestore,
    async login(email, password) {
      if (!api) throw new Error(config.error ?? 'API not configured.');
      if (cleanupPending) throw new Error('Finish sign-out cleanup before signing in again.');
      await queryClient.cancelQueries(); queryClient.clear();
      const saved = await api.login(email, password);
      setError(null); setSession({ key: `live-${Date.now()}`, accountType: saved.accountType, demo: false });
    },
    async switchOrganization(organizationId) {
      if (session?.demo) throw new Error('Demo preview only. Switching dealership works when you sign in.');
      if (!api || session?.accountType !== 'customer') throw new Error('Only customer accounts can switch dealership.');
      // Nothing from the previous dealership may stay on screen or in the cache.
      await queryClient.cancelQueries(); queryClient.clear();
      try { await api.switchOrganization(organizationId); }
      finally { if (api.accountType === 'customer') setSession({ key: `live-${Date.now()}`, accountType: 'customer', demo: false }); }
    },
    demo(accountType = 'carrier') { queryClient.clear(); setError(null); setSession({ key: 'demo-' + accountType, accountType, demo: true }); },
    async logout() {
      const wasDemo = session?.demo;
      await queryClient.cancelQueries(); queryClient.clear(); setSession(null); setError(null);
      if (!wasDemo) {
        // Explicit sign-out removes on-device report drafts and downloaded documents (shared-phone privacy).
        // Session expiry does not, so a driver can sign back in and finish an unsent report.
        await draftStorage.clearAll().catch(() => {}); clearDocumentCache();
        try { await api?.logout(); setCleanupPending(false); }
        catch { setCleanupPending(true); setError('Sign-out cleanup could not finish. Reconnect and retry sign-out cleanup.'); }
      }
    },
  };
  return <QueryClientProvider client={queryClient}><Context.Provider value={value}>{children}</Context.Provider></QueryClientProvider>;
}
