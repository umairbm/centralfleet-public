import { useCallback, useState } from 'react';
import { useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import type { ApiClient } from '../../api/client';
import type { LiveTracking } from '../../api/carrier';
import {
  orderQuery, type CustomerHomeSummary, type CustomerMe, type CustomerQuote, type CustomerRequest, type Invoice, type InvoiceDetail, type OrderCounts,
  type OrderDetail, type OrderFilter, type OrderMessage, type OrderPage, type QuoteFilter,
} from '../../api/customer';
import type { SavedLocation } from './booking';
import type { CardBalance } from './card-payment';
import type { QuoteDocuments } from './quote-documents';
import { useAuth } from '../auth/provider';
import { useCarrierWrite } from '../carrier/queries';
import * as demo from './demo';

import { t } from '../../i18n';
const enc = encodeURIComponent;
/** Lists on the phone show the newest 50; older history stays on the web portal. */
export const CUSTOMER_LIST_LIMIT = 50;

/** Account-scoped query for customer accounts only (never cached across sign-ins). The demo answers with sample data. */
function useCustomerQuery<T>(key: QueryKey, run: (api: ApiClient, signal: AbortSignal) => Promise<T>, sample: () => T, options: { enabled?: boolean; staleTime?: number; refetchInterval?: number | false } = {}) {
  const { session, api } = useAuth();
  return useQuery({
    queryKey: [session?.key, 'customer', ...key], enabled: session?.accountType === 'customer' && (session.demo || Boolean(api)) && (options.enabled ?? true),
    staleTime: options.staleTime, refetchInterval: options.refetchInterval, queryFn: ({ signal }) => session?.demo ? Promise.resolve(sample()) : run(api!, signal),
  });
}

/** The person, their dealership and every dealership they can see. Rarely changes. */
export const useCustomerMe = () => useCustomerQuery<CustomerMe>(['me'], (api, signal) => api.get('/api/portal/me', signal), () => demo.demoCustomerMe, { staleTime: 5 * 60_000 });
/** Four counts (database counts, no rows): waiting for a carrier, in transit, late, delivered. */
export const useOrderCounts = () => useCustomerQuery<OrderCounts>(['counts'], async (api, signal) => (await api.get<{ counts: OrderCounts }>('/api/portal/dashboard/counts', signal)).counts, demo.demoCounts);

/** The whole "Today" screen (counts, quotes waiting, latest orders, dealerships) in one request. */
export const useCustomerHome = () => useCustomerQuery<CustomerHomeSummary>(['home'], (api, signal) => api.get('/api/mobile/v1/customer/home', signal), demo.demoHome, { staleTime: 30_000 });

export function useCustomerOrders(filter: OrderFilter) {
  const { session, api } = useAuth();
  const query = useInfiniteQuery({
    queryKey: [session?.key, 'customer', 'orders', filter], enabled: session?.accountType === 'customer' && (session.demo || Boolean(api)),
    initialPageParam: 1,
    queryFn: async ({ signal, pageParam }): Promise<OrderPage> => {
      if (session?.demo) return demo.demoOrderPage(filter);
      const page = await api!.get<OrderPage>(orderQuery(filter, pageParam), signal);
      if (!Array.isArray(page.orders)) throw new Error(t('Unexpected orders response.'));
      return page;
    },
    getNextPageParam: (page, pages) => pages.length * page.limit < page.total ? page.page + 1 : undefined,
  });
  const pages = query.data?.pages;
  return { ...query, total: pages?.[0]?.total, data: pages ? [...new Map(pages.flatMap(page => page.orders).map(order => [order.id, order])).values()] : undefined };
}
export const useCustomerOrder = (id: string) => useCustomerQuery<OrderDetail>(['order', id], (api, signal) => api.get('/api/portal/orders/' + enc(id), signal), () => demo.demoOrder(id), { enabled: Boolean(id) });

export const useCustomerQuotes = (status: QuoteFilter) => useCustomerQuery<CustomerQuote[]>(['quotes', status],
  async (api, signal) => (await api.get<{ quotes: CustomerQuote[] }>(`/api/portal/quotes?status=${status}&limit=${CUSTOMER_LIST_LIMIT}`, signal)).quotes ?? [], () => demo.demoQuoteList(status));
export const useCustomerQuote = (id: string) => useCustomerQuery<CustomerQuote>(['quote', id],
  async (api, signal) => (await api.get<{ quote: CustomerQuote }>('/api/portal/quotes/' + enc(id), signal)).quote, () => demo.demoQuote(id), { enabled: Boolean(id) });

/** Release forms (one per car) and other documents of a quote; loaded when the quote is opened. */
export const useQuoteDocuments = (id: string) => useCustomerQuery<QuoteDocuments>(['quote-docs', id],
  (api, signal) => api.get(`/api/portal/quotes/${enc(id)}/documents`, signal), () => demo.demoQuoteDocuments(id), { enabled: Boolean(id) });

/** Messages and change requests load only when their screen is opened, never with the order itself. */
export const useOrderMessages = (id: string) => useCustomerQuery<OrderMessage[]>(['messages', id],
  async (api, signal) => (await api.get<{ messages: OrderMessage[] }>(`/api/portal/orders/${enc(id)}/messages`, signal)).messages ?? [], () => demo.demoMessages(id), { enabled: Boolean(id) });
export const useOrderRequests = (id: string) => useCustomerQuery<CustomerRequest[]>(['requests', id],
  async (api, signal) => (await api.get<{ exceptions: CustomerRequest[] }>(`/api/portal/orders/${enc(id)}/exceptions`, signal)).exceptions ?? [], () => demo.demoRequests(id), { enabled: Boolean(id) });

/** Seconds between position refreshes on the customer tracking screen (only while it is open). */
export const CUSTOMER_TRACKING_REFRESH_MS = 60_000;
/** Where the vehicle is: read-only, loaded only while the tracking screen is focused, once a minute at most. */
export function useOrderTracking(id: string) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return useCustomerQuery<LiveTracking>(['tracking', id], (api, signal) => api.get(`/api/portal/orders/${enc(id)}/live-tracking`, signal), () => demo.demoOrderTracking(id),
    { enabled: focused && Boolean(id), staleTime: 30_000, refetchInterval: focused ? CUSTOMER_TRACKING_REFRESH_MS : false });
}

export const useInvoice = (id: string) => useCustomerQuery<InvoiceDetail>(['invoice', id], (api, signal) => api.get('/api/portal/invoices/' + enc(id), signal), () => demo.demoInvoice(id), { enabled: Boolean(id) });
/** Saved pickup/delivery addresses of one dealership (the web's address book). */
export const useSavedLocations = (organizationId: string) => useCustomerQuery<SavedLocation[]>(['locations', organizationId],
  async (api, signal) => (await api.get<{ locations: SavedLocation[] }>('/api/portal/locations?org_id=' + enc(organizationId), signal)).locations ?? [],
  () => demo.demoLocations(organizationId), { enabled: Boolean(organizationId), staleTime: 5 * 60_000 });

/** Open invoices that can be paid by card, per dealership, and whether card payment is switched on. Read when the pay screen opens. */
export const useCardBalance = () => useCustomerQuery<CardBalance>(['card-balance'], (api, signal) => api.get('/api/portal/card-payments', signal), demo.demoCardBalance, { staleTime: 0 });

export const useInvoices = () => useCustomerQuery<Invoice[]>(['invoices'],
  async (api, signal) => (await api.get<{ invoices: Invoice[] }>(`/api/portal/invoices?limit=${CUSTOMER_LIST_LIMIT}`, signal)).invoices ?? [], () => demo.demoInvoices);

/** One customer write: sent once, never replayed; refreshes the listed customer data (and the home summary) afterwards. */
export function useCustomerWrite<I, O = unknown>(options: Omit<Parameters<typeof useCarrierWrite<I, O>>[0], 'account' | 'invalidate'> & { invalidate?: QueryKey[] }) {
  // Every customer change can move a home-screen count, so the home summary is always refreshed too.
  return useCarrierWrite<I, O>({ ...options, account: 'customer', invalidate: [...(options.invalidate ?? []), ['home']].map(key => ['customer', ...key]) });
}
