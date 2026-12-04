import { useInfiniteQuery, useQuery, type QueryKey } from '@tanstack/react-query';
import type { ApiClient } from '../../api/client';
import { boardQuery, carrierQuery, type BoardCounts, type BoardPage, type BoardStage, type CarrierPage, type StaffMe, type StaffOrderDetail } from '../../api/staff';
import { useAuth } from '../auth/provider';
import * as demo from './demo';

const enc = encodeURIComponent;

/** Account-scoped query for staff accounts only (never cached across sign-ins). The demo answers with sample data. */
function useStaffQuery<T>(key: QueryKey, run: (api: ApiClient, signal: AbortSignal) => Promise<T>, sample: () => T, options: { enabled?: boolean; staleTime?: number } = {}) {
  const { session, api } = useAuth();
  return useQuery({
    queryKey: [session?.key, 'staff', ...key], enabled: session?.accountType === 'admin' && (session.demo || Boolean(api)) && (options.enabled ?? true),
    staleTime: options.staleTime, queryFn: ({ signal }) => session?.demo ? Promise.resolve(sample()) : run(api!, signal),
  });
}

/** Who is signed in and what they may open (the web admin's permissions). Rarely changes. */
export const useStaffMe = () => useStaffQuery<StaffMe>(['me'], (api, signal) => api.get('/api/mobile/v1/staff', signal), () => demo.demoStaffMe, { staleTime: 5 * 60_000 });

/** The web board's counts (database counts, no rows), optionally for one carrier. Includes open exceptions. */
export const useBoardCounts = (carrierId?: string) => useStaffQuery<BoardCounts>(['counts', carrierId ?? ''],
  async (api, signal) => (await api.get<{ counts: BoardCounts }>('/api/admin/counts?module=orders' + (carrierId ? '&carrier_id=' + enc(carrierId) : ''), signal)).counts, () => demo.demoBoardCounts(carrierId), { staleTime: 30_000 });

/** The first few orders of one board column (small page, no map lookups). */
export const useBoardGlance = (stage: BoardStage, limit = 5) => useStaffQuery<BoardPage>(['glance', stage, limit],
  (api, signal) => api.get(boardQuery(stage, 1, { limit }), signal), () => demo.demoBoard(stage, '', undefined, limit), { staleTime: 30_000 });

function usePaged<P extends { page: number; limit: number; total: number }, T extends { id: string }>(key: QueryKey, path: (page: number) => string, rows: (page: P) => T[], sample: () => P, enabled = true) {
  const { session, api } = useAuth();
  const query = useInfiniteQuery({
    queryKey: [session?.key, 'staff', ...key], enabled: session?.accountType === 'admin' && (session.demo || Boolean(api)) && enabled,
    initialPageParam: 1,
    queryFn: async ({ signal, pageParam }): Promise<P> => {
      if (session?.demo) return sample();
      const page = await api!.get<P>(path(pageParam), signal);
      if (!Array.isArray(rows(page))) throw new Error('Unexpected response from the server.');
      return page;
    },
    getNextPageParam: (page, pages) => pages.length * page.limit < page.total ? page.page + 1 : undefined,
  });
  const pages = query.data?.pages;
  return { ...query, first: pages?.[0], total: pages?.[0]?.total, data: pages ? [...new Map(pages.flatMap(rows).map(row => [row.id, row])).values()] : undefined };
}

/** One board column, 25 per page, newest first; search covers order number, VIN, customer and city like the web. */
export const useBoard = (stage: BoardStage, q: string, carrierId?: string) =>
  usePaged<BoardPage, BoardPage['orders'][number]>(['board', stage, q, carrierId ?? ''], page => boardQuery(stage, page, { q, carrierId }), page => page.orders, () => demo.demoBoard(stage, q, carrierId));

/** One order. ?carriers=0 skips the web's assignable-carrier list, which the phone does not use. */
export const useStaffOrder = (id: string) => useStaffQuery<StaffOrderDetail>(['order', id],
  (api, signal) => api.get(`/api/admin/orders/${enc(id)}?carriers=0`, signal), () => demo.demoStaffOrder(id), { enabled: Boolean(id) });

export const useStaffCarriers = (q: string, enabled = true) =>
  usePaged<CarrierPage, CarrierPage['carriers'][number]>(['carriers', q], page => carrierQuery(page, q), page => page.carriers, () => demo.demoCarrierPage(q), enabled);
