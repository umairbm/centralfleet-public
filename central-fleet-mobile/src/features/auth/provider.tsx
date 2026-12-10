import { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider, focusManager, onlineManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import * as Network from 'expo-network';
import { ApiClient, validateBaseUrl } from '../../api/client';
import type { AccountType } from '../../api/contracts';
import { sessionStorage } from '../../storage/session';
import { draftStorage } from '../../storage/drafts';
import { offlineCache } from '../../storage/offline-cache';
import { clearDocumentCache } from '../loads/documents';

import { t } from '../../i18n';
/** offlineSince: started without signal; the carrier's saved loads (from that time) are shown until the server answers. */
type Session = { key: string; accountType: AccountType; demo: boolean; offlineSince?: number | null };
type Auth = {
  session: Session | null; ready: boolean; error: string | null; api: ApiClient | null;
  configError: string | null; cleanupPending: boolean; login(email: string, password: string): Promise<void>;
  /** Sample workspace for one account type: sample data only, nothing is sent. */
  demo(accountType?: AccountType): void; logout(): Promise<void>; retryRestore(): Promise<void>;
  /** Customer: make another of the person's dealerships the active one (new tokens, empty cache). */
  switchOrganization(organizationId: string): Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function useAuth() { const value = useContext(Context); if (!value) throw new Error(t('AuthProvider missing')); return value; }
const loopbackApi = /^https?:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(process.env.EXPO_PUBLIC_API_BASE_URL ?? '');
/** On a phone, 127.0.0.1 is the phone itself: a connection failure there means the app was started for the PC browser. */
const phoneHint = (message: string) => Platform.OS !== 'web' && loopbackApi && /fetch failed|connect|network request failed/i.test(message)
  ? t('This phone cannot reach the test server: the app was started for the PC browser (address 127.0.0.1). On the PC, close that window and run start-phone.cmd (npm run dev:phone), then scan the new QR code.')
  : message;
export const errorMessage = (error: unknown) => error instanceof Error ? phoneHint(error.message) : t('Unable to connect. Please try again.');
const config = (() => {
  try {
    const raw = process.env.EXPO_PUBLIC_API_BASE_URL;
    if (!raw) return { url: null, error: __DEV__
      ? t('Sign in is off: this app was started without a server address (plain npm start). Close this window and run start-local.cmd for the browser, or start-phone.cmd for Expo Go. You can still explore the demo.')
      : t('Live sign-in is not configured yet. You can explore the demo.') };
    return { url: validateBaseUrl(raw, __DEV__), error: null };
  } catch (error) { return { url: null, error: errorMessage(error) }; }
})();
/** Host shown in the account screen, e.g. 127.0.0.1:3040. */
export const apiOrigin = config.url ? new URL(config.url).host : null;
/** The website the app signs in to (it also serves the web admin), e.g. https://centralfleet.ca. */
export const webBaseUrl = config.url ? new URL(config.url).origin : null;

export function AuthProvider({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: {
    staleTime: 60000, gcTime: 300000, retry: false,
  } } }));
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cleanupPending, setCleanupPending] = useState(false);
  const [api] = useState(() => config.url ? new ApiClient({ baseUrl: config.url, storage: sessionStorage,
    onExpired: () => { queryClient.clear(); offlineCache.clear(); setSession(null); setError(t('Your session has expired. Please sign in again.')); },
  }) : null);

  /** The saved sign-in, also without signal for carriers: their loads saved on this phone are shown until the server answers. */
  async function restoreSession(): Promise<Session | null> {
    const restored = await api?.restoreAllowingOffline();
    if (!restored) return null;
    const key = `live-${Date.now()}`;
    const cachedAt = restored.saved.accountType === 'carrier' ? await offlineCache.load(queryClient, key, 'carrier') : null;
    if (restored.offline && !cachedAt) throw new Error(restored.saved.accountType === 'carrier'
      ? t('No connection, and no loads are saved on this phone yet. Connect and try again.') : t('No connection. Connect and try again.'));
    return { key, accountType: restored.saved.accountType, demo: false, offlineSince: restored.offline ? cachedAt : null };
  }
  async function retryRestore() {
    setReady(false); setError(null);
    try { const restored = await restoreSession(); if (restored) setSession(restored); }
    catch (error) { setError(errorMessage(error)); }
    finally { setReady(true); }
  }
  useEffect(() => {
    let mounted = true;
    void (async () => {
      try { const restored = await restoreSession(); if (mounted && restored) setSession(restored); }
      catch (error) { if (mounted) setError(errorMessage(error)); }
      finally { if (mounted) setReady(true); }
    })();
    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per app start
  }, [api]);
  // Carrier reads are saved for offline reading (throttled), and once more when the app goes to the background.
  useEffect(() => {
    if (!session || session.demo || session.accountType !== 'carrier') return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = () => { timer = null; offlineCache.save(queryClient, session.key, 'carrier'); };
    const unsubscribe = queryClient.getQueryCache().subscribe(event => {
      if (event.type === 'updated' && event.action.type === 'success' && !timer) timer = setTimeout(save, 3000);
    });
    const app = AppState.addEventListener('change', state => { if (state === 'background') save(); });
    return () => { unsubscribe(); app.remove(); if (timer) clearTimeout(timer); };
  }, [queryClient, session]);
  // Back online after an offline start: get a fresh token, then the screens refresh themselves.
  useEffect(() => {
    if (!session?.offlineSince || !api) return;
    const tryNow = () => { if (onlineManager.isOnline()) void api.ensureFresh().then(() => setSession(current => current && current.key === session.key ? { ...current, offlineSince: null } : current)).catch(() => {}); };
    tryNow();
    return onlineManager.subscribe(tryNow);
  }, [api, session]);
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
      if (!api) throw new Error(config.error ?? t('API not configured.'));
      if (cleanupPending) throw new Error(t('Finish sign-out cleanup before signing in again.'));
      await queryClient.cancelQueries(); queryClient.clear(); offlineCache.clear();
      const saved = await api.login(email, password);
      setError(null); setSession({ key: `live-${Date.now()}`, accountType: saved.accountType, demo: false });
    },
    async switchOrganization(organizationId) {
      if (session?.demo) throw new Error(t('Demo preview only. Switching dealership works when you sign in.'));
      if (!api || session?.accountType !== 'customer') throw new Error(t('Only customer accounts can switch dealership.'));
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
        await draftStorage.clearAll().catch(() => {}); clearDocumentCache(); offlineCache.clear();
        try { await api?.logout(); setCleanupPending(false); }
        catch { setCleanupPending(true); setError(t('Sign-out cleanup could not finish. Reconnect and retry sign-out cleanup.')); }
      }
    },
  };
  return <QueryClientProvider client={queryClient}><Context.Provider value={value}>{children}</Context.Provider></QueryClientProvider>;
}
