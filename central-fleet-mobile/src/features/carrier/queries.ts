import { useCallback, useRef, useState } from 'react';
import { keepPreviousData, onlineManager, useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { ApiError, MutationOutcomeUnknown, type ApiClient } from '../../api/client';
import type {
  CarrierDocument, CatalogPage, Coverage, CoverageCatalogue, Features, LanePage, LiveTracking, MapPage, Me, Payment, Profile,
  RateRequests, RateStatus, RateSummary, TagAlert, TagInventory, VinMatch,
} from '../../api/carrier';
import type { Carrier } from '../../api/contracts';
import { errorMessage, useAuth } from '../auth/provider';
import * as demo from './demo';

import { t } from '../../i18n';
const enc = encodeURIComponent;
/** Account-scoped query: never shared between sign-ins, never run for customer/admin shells. */
function useCarrierQuery<T>(key: QueryKey, run: (api: ApiClient, signal: AbortSignal) => Promise<T>, sample: () => T, options: { enabled?: boolean; staleTime?: number; refetchInterval?: number | false; placeholder?: boolean } = {}) {
  const { session, api } = useAuth();
  return useQuery({
    queryKey: [session?.key, ...key], enabled: session?.accountType === 'carrier' && (options.enabled ?? true),
    staleTime: options.staleTime, refetchInterval: options.refetchInterval, placeholderData: options.placeholder ? keepPreviousData : undefined,
    queryFn: ({ signal }) => session?.demo ? Promise.resolve(sample()) : run(api!, signal),
  });
}

/**
 * The signed-in carrier and the server's feature switches, in one startup request.
 * Falls back to the older /api/carriers/me (switches off) on a backend without the mobile endpoint.
 */
export function useMe() {
  return useCarrierQuery<Me>(['me'], async (api, signal) => {
    try {
      const me = await api.get<{ carrier: Carrier; features?: Partial<Features> }>('/api/mobile/v1/me', signal);
      return { carrier: me.carrier, features: { live_tracking: me.features?.live_tracking === true } };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      const legacy = await api.get<{ carrier: Carrier }>('/api/carriers/me', signal);
      return { carrier: legacy.carrier, features: { live_tracking: false } };
    }
  }, () => demo.demoMe, { staleTime: 5 * 60_000 });
}
/** Feature switches; everything optional stays off until the server says otherwise. */
export function useFeatures(): Features { return useMe().data?.features ?? { live_tracking: false }; }

export const useFleetMap = () => useCarrierQuery<MapPage>(['map'], (api, signal) => api.get('/api/mobile/v1/map', signal),
  () => ({ ok: true, loads: demo.demoMap(), truncated: false }), { staleTime: 2 * 60_000 });

/** Seconds between live position refreshes. Only while the tracking screen is focused. */
export const LIVE_REFRESH_MS = 60_000;
export function useLiveTracking(id: string) {
  const { live_tracking } = useFeatures();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const query = useCarrierQuery<LiveTracking>(['live', id], (api, signal) => api.get('/api/carriers/loads/' + enc(id) + '/live-tracking', signal),
    () => demo.demoLiveTracking(id), { enabled: live_tracking && focused && Boolean(id), staleTime: 30_000, refetchInterval: focused ? LIVE_REFRESH_MS : false });
  return query;
}

export function useTrackingTags(status: 'with_carrier' | 'all' = 'all') {
  const { live_tracking } = useFeatures();
  return useCarrierQuery<TagInventory>(['tags', status], (api, signal) => api.get('/api/carriers/tracking-tags?status=' + status, signal),
    () => { const data = demo.demoTags(); return status === 'all' ? data : { ...data, tags: data.tags.filter(tag => tag.status === status) }; }, { enabled: live_tracking });
}
export function useTagAlerts() {
  const { live_tracking } = useFeatures();
  return useCarrierQuery<TagAlert[]>(['tag-alerts'], async (api, signal) => (await api.get<{ alerts: TagAlert[] }>('/api/carriers/tracking-tag-alerts', signal)).alerts ?? [],
    demo.demoAlerts, { enabled: live_tracking });
}

export const useRateRequests = () => useCarrierQuery<RateRequests>(['rate-requests'], (api, signal) => api.get('/api/carriers/rate-requests', signal), demo.demoRateRequests);
/** Paid purchase orders the phone shows; older ones stay on the web portal. Open ones always come in full (they make up "due"). */
export const PAID_PAYMENTS_SHOWN = 50;
/** The server's cap for ?limit: past this many paid POs, the rest stay on the web portal. */
export const PAID_PAYMENTS_MAX = 200;
export type PaymentList = { payments: Payment[]; olderPaid: number; shownPaid: number };
/** "Show more" raises the limit 50 at a time (open POs always come in full, so no page can drop or repeat one). */
export const usePayments = (limit = PAID_PAYMENTS_SHOWN) => useCarrierQuery<PaymentList>(['payments', limit], async (api, signal) => {
  const data = await api.get<{ payments: Payment[]; closed_total?: number; closed_shown?: number }>(`/api/carriers/payments?limit=${Math.min(limit, PAID_PAYMENTS_MAX)}`, signal);
  return { payments: data.payments ?? [], shownPaid: data.closed_shown ?? 0, olderPaid: Math.max(0, (data.closed_total ?? 0) - (data.closed_shown ?? 0)) };
}, () => ({ payments: demo.demoPayments(), olderPaid: 0, shownPaid: 1 }), { placeholder: true });
export const usePayment = (id: string) => useCarrierQuery<Payment>(['payment', id], async (api, signal) => {
  const payment = (await api.get<{ payment: Omit<Payment, 'total'> & { total?: number } }>('/api/carriers/payments/' + enc(id), signal)).payment;
  // The detail route has no "total"; use the list's rule (subtotal before tax + tax), as on the PO.
  return { ...payment, total: payment.total ?? Math.round(((payment.subtotal_before_tax ?? payment.amount) + (payment.tax_amount ?? 0)) * 100) / 100 };
},
  () => { const found = demo.demoPayments().find(item => String(item.id) === id); if (!found) throw new Error(t('Sample payment not found.')); return found; }, { enabled: Boolean(id) });
export const useCarrierDocuments = () => useCarrierQuery<CarrierDocument[]>(['documents'], async (api, signal) => (await api.get<{ documents: CarrierDocument[] }>('/api/carriers/documents', signal)).documents ?? [], demo.demoDocuments);
export const useProfile = () => useCarrierQuery<Profile>(['profile'], (api, signal) => api.get('/api/carriers/profile', signal), demo.demoProfile);
export const useLanguage = () => useCarrierQuery<'en' | 'fr'>(['language'], async (api, signal) => (await api.get<{ language: 'en' | 'fr' }>('/api/carriers/preferences', signal)).language, () => 'en');
export const useCoverage = () => useCarrierQuery<Coverage>(['coverage'], async (api, signal) => (await api.get<{ coverage: Coverage }>('/api/carriers/coverage', signal)).coverage, demo.demoCoverage);
export const useCoverageCatalogue = () => useCarrierQuery<CoverageCatalogue>(['coverage-catalogue'], async (api, signal) => {
  const data = await api.get<{ catalogue?: CoverageCatalogue } & Partial<CoverageCatalogue>>('/api/carrier/coverage-catalogue', signal);
  return data.catalogue ?? { regions: data.regions! };
}, () => demo.demoCatalogue, { staleTime: 30 * 60_000 });
export const useRateSummary = () => useCarrierQuery<RateSummary>(['rates-summary'], (api, signal) => api.get('/api/carriers/rates/summary', signal), demo.demoRateSummary);
export const useLaneRates = (status: RateStatus, q: string) => useCarrierQuery<LanePage>(['rates', status, q],
  (api, signal) => api.get(`/api/carriers/rates/${status.replace('_', '-')}?` + new URLSearchParams({ q, pageSize: '50' }), signal), () => demo.demoLanes(status, q), { placeholder: true });
export const useRateCatalog = (q: string) => useCarrierQuery<CatalogPage>(['rate-catalog', q],
  (api, signal) => api.get('/api/carriers/rates/catalog?' + new URLSearchParams({ q }), signal), () => demo.demoCatalog(q), { placeholder: true });
export const useVinSearch = (vin: string) => useCarrierQuery<VinMatch[]>(['vin', vin],
  async (api, signal) => (await api.get<{ matches: VinMatch[] }>('/api/carriers/loads/find-by-vin?vin=' + enc(vin), signal)).matches ?? [], () => demo.demoVin(vin), { enabled: vin.length >= 8 });

/**
 * One carrier write: offline check, a tap latch, demo short-circuit and cache refresh.
 * Writes are sent once and never replayed; an unknown outcome asks the person to refresh first.
 */
export function useCarrierWrite<I, O = unknown>({ run, invalidate, demoMessage = t('Demo preview only. Nothing was sent or saved.'), success, account = 'carrier' }: {
  run(api: ApiClient, input: I): Promise<O>; invalidate?: QueryKey[]; demoMessage?: string; success?: string | ((output: O, input: I) => string | null);
  /** Which signed-in account may send it (customer and staff screens reuse the same rules). */
  account?: 'carrier' | 'customer' | 'admin';
}) {
  const { session, api } = useAuth(); const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const latch = useRef(false);
  const mutation = useMutation({ retry: false, networkMode: 'always',
    mutationFn: async (input: I) => {
      if (!onlineManager.isOnline()) throw new Error(t('You are offline. Reconnect before saving.'));
      if (session?.demo) return { demo: true } as O & { demo?: boolean };
      if (!api || session?.accountType !== account) throw new Error(account === 'admin' ? t('Sign in with a staff account.') : account === 'carrier' ? t('Sign in with a carrier account.') : t('Sign in with a customer account.'));
      return run(api, input);
    },
    onSuccess: (output, input) => {
      if (session?.demo) { setMessage(demoMessage); return; }
      setMessage(typeof success === 'function' ? success(output, input) : success ?? null);
      for (const key of invalidate ?? []) void queryClient.invalidateQueries({ queryKey: [session?.key, ...key] });
    },
  });
  async function submit(input: I): Promise<O | undefined> {
    if (latch.current) return undefined;
    latch.current = true; setMessage(null);
    try { return await mutation.mutateAsync(input); } catch { return undefined; }
    finally { latch.current = false; }
  }
  const error = mutation.error;
  return {
    submit, pending: mutation.isPending, message, demo: Boolean(session?.demo),
    error: error ? errorMessage(error) : null, unknown: error instanceof MutationOutcomeUnknown,
    reset() { mutation.reset(); setMessage(null); },
  };
}
