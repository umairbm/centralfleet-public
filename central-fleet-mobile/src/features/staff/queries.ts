import { useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import type { ApiClient } from '../../api/client';
import { assignableCarrierQuery, boardQuery, can, carrierQuery, routeMatchQuery, type BoardCounts, type BoardFilters, type BoardPage, type BoardStage, type CarrierPage, type RouteMatch, type StaffMe,
  type ExceptionTypeOptions, type StaffMessages, type StaffOrder, type StaffOrderDetail } from '../../api/staff';
import { EXCEPTION_TYPE_GROUPS } from '../../api/staff';
import { bolPath, trackingPath, type BolState } from '../../api/staff-order';
import {
  customerLocationsPath, customerSearchPath, quoteAttachmentsPath, quoteNotesPath, quotePath, quotesQuery,
  type CustomerLocation, type QuoteAttachment, type QuoteDetailResponse, type QuoteNote, type QuotePage, type QuoteStage, type StaffCustomerPick,
} from '../../api/staff-quotes';
import * as quoteDemo from './quote-demo';
import * as carrierDemo from './carrier-demo';
import * as customerDemo from './customer-demo';
import * as inboxDemo from './inbox-demo';
import {
  chatListPath, chatPath, exceptionsCentrePath, NOTIFICATIONS_PATH, SMS_UNREAD_PATH,
  type ChatFilter, type ChatPage, type ChatThread, type ExceptionCentrePage, type ExceptionFilter, type NotificationFeed,
} from '../../api/staff-inbox';
import {
  customerActivityPath, customerListPath, customerPath, type CustomerEvent, type CustomerListPage, type CustomerProfileResponse, type CustomerType,
} from '../../api/staff-customers';
import {
  carrierActivityPath, carrierContactsPath, carrierDocumentsPath, carrierGradesPath, carrierLateCarsPath, carrierNotesPath, carrierProfilePath,
  type CarrierContact, type CarrierDocument, type CarrierEvent, type CarrierNote, type CarrierProfileResponse, type LateCar, type Paged, type RouteGrade,
} from '../../api/staff-carrier-profile';
import type { LiveTracking } from '../../api/carrier';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useAuth } from '../auth/provider';
import { useCarrierWrite } from '../carrier/queries';
import * as demo from './demo';

import { t } from '../../i18n';
const enc = encodeURIComponent;

/**
 * Account-scoped query for staff accounts only (never cached across sign-ins). The demo answers with sample data.
 * Building block for every staff module: new screens add their query here with a demo sample.
 */
export function useStaffQuery<T>(key: QueryKey, run: (api: ApiClient, signal: AbortSignal) => Promise<T>, sample: () => T, options: { enabled?: boolean; staleTime?: number; refetchInterval?: number | false } = {}) {
  const { session, api } = useAuth();
  return useQuery({
    queryKey: [session?.key, 'staff', ...key], enabled: session?.accountType === 'admin' && (session.demo || Boolean(api)) && (options.enabled ?? true),
    staleTime: options.staleTime, refetchInterval: options.refetchInterval, queryFn: ({ signal }) => session?.demo ? Promise.resolve(sample()) : run(api!, signal),
  });
}

/** Who is signed in and what they may open (the web admin's permissions). Rarely changes. */
export const useStaffMe = () => useStaffQuery<StaffMe>(['me'], (api, signal) => api.get('/api/mobile/v1/staff', signal), () => demo.demoStaffMe, { staleTime: 5 * 60_000 });

/** Whether the signed-in staff member holds a web permission (false while loading). Only hides; the server decides. */
export function useStaffCan() {
  const me = useStaffMe().data;
  return (permission: string) => can(me, permission);
}

/** The web board's counts (database counts, no rows), optionally for one carrier. Includes open exceptions. */
export const useBoardCounts = (carrierId?: string) => useStaffQuery<BoardCounts>(['counts', carrierId ?? ''],
  async (api, signal) => (await api.get<{ counts: BoardCounts }>('/api/admin/counts?module=orders' + (carrierId ? '&carrier_id=' + enc(carrierId) : ''), signal)).counts, () => demo.demoBoardCounts(carrierId), { staleTime: 30_000 });

/** The first few orders of one board column (small page, no map lookups). */
export const useBoardGlance = (stage: BoardStage, limit = 5) => useStaffQuery<BoardPage>(['glance', stage, limit],
  (api, signal) => api.get(boardQuery(stage, 1, { limit }), signal), () => demo.demoBoard(stage, '', undefined, limit), { staleTime: 30_000 });

/** A paged staff list (page/limit/total answers), rows de-duplicated across pages; for every staff list screen. */
export function usePaged<P extends { page: number; limit: number; total: number }, T extends { id: string | number }>(key: QueryKey, path: (page: number) => string, rows: (page: P) => T[], sample: () => P, enabled = true) {
  const { session, api } = useAuth();
  const query = useInfiniteQuery({
    queryKey: [session?.key, 'staff', ...key], enabled: session?.accountType === 'admin' && (session.demo || Boolean(api)) && enabled,
    initialPageParam: 1,
    queryFn: async ({ signal, pageParam }): Promise<P> => {
      if (session?.demo) return sample();
      const page = await api!.get<P>(path(pageParam), signal);
      if (!Array.isArray(rows(page))) throw new Error(t('Unexpected response from the server.'));
      return page;
    },
    getNextPageParam: (page, pages) => pages.length * page.limit < page.total ? page.page + 1 : undefined,
  });
  const pages = query.data?.pages;
  return { ...query, first: pages?.[0], total: pages?.[0]?.total, data: pages ? [...new Map(pages.flatMap(rows).map(row => [row.id, row])).values()] : undefined };
}

/** One board column, 25 per page, newest first; search covers order number, VIN, customer and city like the web. */
export const useBoard = (stage: BoardStage, q: string, carrierId?: string, filters?: BoardFilters) =>
  usePaged<BoardPage, BoardPage['orders'][number]>(['board', stage, q, carrierId ?? '', filters ?? null], page => boardQuery(stage, page, { q, carrierId, filters }), page => page.orders,
    () => demo.demoBoard(stage, q, carrierId, undefined, filters));

/** One order. ?carriers=0 skips the web's assignable-carrier list, which the phone does not use. */
export const useStaffOrder = (id: string) => useStaffQuery<StaffOrderDetail>(['order', id],
  (api, signal) => api.get(`/api/admin/orders/${enc(id)}?carriers=0`, signal), () => demo.demoStaffOrder(id), { enabled: Boolean(id) });

export const useStaffCarriers = (q: string, enabled = true) =>
  usePaged<CarrierPage, CarrierPage['carriers'][number]>(['carriers', q], page => carrierQuery(page, q), page => page.carriers, () => demo.demoCarrierPage(q), enabled);

/**
 * One staff change: offline check, tap latch, sent once (never replayed), demo preview.
 * Afterwards every staff screen is refreshed (board counts, columns and the order), since one
 * change can move an order between columns.
 */
export function useStaffWrite<I, O = unknown>(options: Omit<Parameters<typeof useCarrierWrite<I, O>>[0], 'account' | 'invalidate'>) {
  return useCarrierWrite<I, O>({ ...options, account: 'admin', invalidate: [['staff']] });
}

/** Carrier suggestions with their lane rates, as the web's assign form shows them first. Loaded only on the assign screen. */
export const useRouteMatch = (order: StaffOrder | undefined) => useStaffQuery<RouteMatch>(['route-match', order?.id ?? ''],
  (api, signal) => api.get(routeMatchQuery(order!), signal), () => demo.demoRouteMatch(order!), { enabled: Boolean(order?.pickup_city && order?.delivery_city), staleTime: 60_000 });

/** Active carriers by name, DOT or city (first 20), for assigning by hand. */
export const useAssignableCarriers = (q: string, enabled = true) => useStaffQuery<CarrierPage>(['assignable', q],
  (api, signal) => api.get(assignableCarrierQuery(q), signal), () => demo.demoCarrierPage(q, true), { enabled, staleTime: 30_000 });

/** The customer conversation on one order; loaded only when that screen opens. */
export const useStaffMessages = (id: string) => useStaffQuery<StaffMessages>(['messages', id],
  (api, signal) => api.get(`/api/admin/orders/${enc(id)}/messages`, signal), () => demo.demoStaffMessages(id), { enabled: Boolean(id) });

/**
 * The report list as the web admin configured it (exception-types, order scope). Loaded only on the
 * report screen; when the server has none configured the web's built-in list is used.
 */
export const useExceptionTypes = () => useStaffQuery<ExceptionTypeOptions>(['exception-types'],
  async (api, signal) => {
    const answer = await api.get<ExceptionTypeOptions>('/api/admin/exception-types?scope=order', signal);
    return answer.options?.some(group => group.items.length > 0) ? answer : { ok: true, options: EXCEPTION_TYPE_GROUPS };
  }, () => ({ ok: true, options: EXCEPTION_TYPE_GROUPS }), { staleTime: 10 * 60_000 });

/** What the bill of lading shows and whether it was made (web BOL panel). */
export const useOrderBol = (id: string, enabled = true) => useStaffQuery<BolState>(['bol', id],
  (api, signal) => api.get(bolPath(id), signal), () => demo.demoBol(id), { enabled: enabled && Boolean(id) });

/** Seconds between position refreshes on the staff tracking screen (only while it is open). */
export const STAFF_TRACKING_REFRESH_MS = 60_000;
/** Live position of the order's tracker (web LiveOrderTrackingPanel): loaded only while the screen is focused, once a minute at most. */
export function useStaffOrderTracking(id: string) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  return useStaffQuery<LiveTracking>(['tracking', id], (api, signal) => api.get(trackingPath(id), signal), () => demo.demoStaffTracking(id),
    { enabled: focused && Boolean(id), staleTime: 30_000, refetchInterval: focused ? STAFF_TRACKING_REFRESH_MS : false });
}

/** Staff quotes list (web /admin/quotes): one stage, search, 25 a page; counts come with every page. */
export const useQuotes = (stage: QuoteStage, search: string) =>
  usePaged<QuotePage, QuotePage['inquiries'][number]>(['quotes', stage, search], page => quotesQuery(stage, page, search), page => page.inquiries, () => quoteDemo.demoQuotePage(stage, search));
/** One quote with its vehicles and carrier rates (web quote page). */
export const useQuote = (id: string) => useStaffQuery<QuoteDetailResponse>(['quote', id], (api, signal) => api.get(quotePath(id), signal), () => quoteDemo.demoQuote(id), { enabled: Boolean(id) });
/** A quote's notes, newest first (the file entries are filtered out by the screen). */
export const useQuoteNotes = (id: string) => useStaffQuery<{ ok: true; notes: QuoteNote[] }>(['quote', id, 'notes'], (api, signal) => api.get(quoteNotesPath(id), signal),
  () => ({ ok: true, notes: quoteDemo.demoNotes(id) }), { enabled: Boolean(id) });
/** A quote's files: release forms per car and other attachments. */
export const useQuoteAttachments = (id: string) => useStaffQuery<{ ok: true; attachments: QuoteAttachment[] }>(['quote', id, 'files'], (api, signal) => api.get(quoteAttachmentsPath(id), signal),
  () => ({ ok: true, attachments: quoteDemo.demoAttachments(id) }), { enabled: Boolean(id) });
/** Customers for a new quote (web: the customer search on "New quote"). Needs customers.view. */
export const useCustomerPick = (q: string, enabled: boolean) => useStaffQuery<{ ok: true; customers: StaffCustomerPick[]; total: number }>(['customer-pick', q],
  (api, signal) => api.get(customerSearchPath(q), signal), () => quoteDemo.demoCustomerPick(q), { enabled, staleTime: 60_000 });
/** A customer's saved addresses (web: "Use a saved address"). */
export const useCustomerLocations = (customerId: string) => useStaffQuery<{ ok: true; locations: CustomerLocation[] }>(['customer-locations', customerId],
  (api, signal) => api.get(customerLocationsPath(customerId), signal), () => ({ ok: true, locations: quoteDemo.demoLocations(customerId) }), { enabled: Boolean(customerId), staleTime: 60_000 });

// ---- Carrier profile (admin plan phase 3): the web carrier page's own calls ----
const carrierKey = (id: string, part: string) => ['carrier-profile', id, part];
export const useCarrierProfile = (id: string) => useStaffQuery<CarrierProfileResponse>(carrierKey(id, 'main'), (api, signal) => api.get(carrierProfilePath(id), signal),
  () => carrierDemo.demoCarrierProfile(id), { enabled: Boolean(id) });
export const useCarrierContacts = (id: string) => useStaffQuery<Paged<'contacts', CarrierContact>>(carrierKey(id, 'contacts'), (api, signal) => api.get(carrierContactsPath(id), signal),
  () => ({ ok: true, contacts: carrierDemo.demoCarrierContacts(id), total: 2, nextCursor: null }), { enabled: Boolean(id) });
export const useCarrierDocuments = (id: string) => useStaffQuery<Paged<'documents', CarrierDocument>>(carrierKey(id, 'documents'), (api, signal) => api.get(carrierDocumentsPath(id), signal),
  () => ({ ok: true, documents: carrierDemo.demoCarrierDocuments(), total: 2, nextCursor: null }), { enabled: Boolean(id) });
export const useCarrierGrades = (id: string) => useStaffQuery<{ ok: true; route_grades: RouteGrade[] }>(carrierKey(id, 'grades'), (api, signal) => api.get(carrierGradesPath(id), signal),
  () => ({ ok: true, route_grades: carrierDemo.demoCarrierGrades() }), { enabled: Boolean(id) });
export const useCarrierLateCars = (id: string) => useStaffQuery<{ ok: true; late_cars: LateCar[] }>(carrierKey(id, 'late'), (api, signal) => api.get(carrierLateCarsPath(id), signal),
  () => ({ ok: true, late_cars: carrierDemo.demoCarrierLateCars() }), { enabled: Boolean(id) });
export const useCarrierNotes = (id: string) => useStaffQuery<Paged<'notes', CarrierNote>>(carrierKey(id, 'notes'), (api, signal) => api.get(carrierNotesPath(id), signal),
  () => ({ ok: true, notes: carrierDemo.demoCarrierNotes(), total: 1, nextCursor: null }), { enabled: Boolean(id) });
export const useCarrierActivity = (id: string) => useStaffQuery<Paged<'events', CarrierEvent>>(carrierKey(id, 'activity'), (api, signal) => api.get(carrierActivityPath(id), signal),
  () => ({ ok: true, events: carrierDemo.demoCarrierActivity(), total: 2, nextCursor: null }), { enabled: Boolean(id) });

// ---- Customers (admin plan phase 3 part 2): the web customer list and profile calls ----
export const useStaffCustomers = (q: string, type: CustomerType | 'all') =>
  usePaged<CustomerListPage, CustomerListPage['customers'][number]>(['customers', q, type], page => customerListPath(page, q, type), page => page.customers,
    () => customerDemo.demoCustomerPage(q, type));
export const useCustomerProfile = (id: string) => useStaffQuery<CustomerProfileResponse>(['customer', id, 'main'], (api, signal) => api.get(customerPath(id), signal),
  () => customerDemo.demoCustomerProfile(id), { enabled: Boolean(id) });
export const useCustomerActivity = (id: string) => useStaffQuery<{ ok: true; events: CustomerEvent[]; nextCursor: string | null }>(['customer', id, 'activity'],
  (api, signal) => api.get(customerActivityPath(id), signal), () => ({ ok: true, events: customerDemo.demoCustomerActivity(), nextCursor: null }), { enabled: Boolean(id) });

// ---- Inbox screens (admin plan phase 4): exceptions centre, notifications, text messages ----
export const useExceptionsCentre = (filter: ExceptionFilter) => useStaffQuery<ExceptionCentrePage>(['exceptions-centre', filter],
  (api, signal) => api.get(exceptionsCentrePath(filter), signal), () => inboxDemo.demoExceptionsCentre(filter));
export const useStaffNotifications = (refetchInterval?: number) => useStaffQuery<NotificationFeed>(['notifications'],
  (api, signal) => api.get(NOTIFICATIONS_PATH, signal), () => inboxDemo.demoNotifications(), { refetchInterval });
export const useChats = (filter: ChatFilter, search: string) =>
  usePaged<ChatPage, ChatPage['conversations'][number]>(['chats', filter, search], page => chatListPath(page, filter, search), page => page.conversations,
    () => inboxDemo.demoChats(filter, search));
export const useChat = (id: number) => useStaffQuery<ChatThread>(['chat', id], (api, signal) => api.get(chatPath(id), signal), () => inboxDemo.demoChat(id),
  { enabled: Number.isInteger(id) && id > 0, refetchInterval: 30_000 });
export const useSmsUnread = () => useStaffQuery<{ ok: true; unread: number }>(['sms-unread'], (api, signal) => api.get(SMS_UNREAD_PATH, signal),
  () => ({ ok: true, unread: 1 }), { refetchInterval: 60_000 });
