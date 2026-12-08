import { useSyncExternalStore } from 'react';
import { onlineManager, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/provider';
import type { LoadSummary, LoadDetail, LoadPage } from '../../api/contracts';
import { useMe } from '../carrier/queries';
import { demoDetail, demoLoads } from './demo';

import { t } from '../../i18n';
export type LoadFilter = 'active' | 'transit' | 'delivered' | 'all';
export function matchesLoad(load: LoadSummary, filter: LoadFilter, search: string) {
  const matches = filter === 'all' || (filter === 'active' && !['delivered', 'cancelled'].includes(load.status)) ||
    (filter === 'transit' && load.status === 'in_transit') || (filter === 'delivered' && load.status === 'delivered');
  return matches && [load.id, load.vin, load.make, load.model, load.pickup_city, load.delivery_city].join(' ').toLowerCase().includes(search.trim().toLowerCase());
}
/** The signed-in carrier, from the same startup request that carries the feature switches. */
export function useCarrier() {
  const me = useMe();
  return { ...me, data: me.data?.carrier };
}
export function useLoads(filter: LoadFilter = 'active', search = '') {
  const { session, api } = useAuth();
  const query = useInfiniteQuery({ queryKey: [session?.key, 'loads', filter, search], enabled: session?.accountType === 'carrier',
    initialPageParam: null as string | null,
    queryFn: async ({ signal, pageParam }): Promise<LoadPage> => {
      if (session?.demo) return { ok: true, orders: demoLoads.filter(load => matchesLoad(load, filter, search)), next_cursor: null };
      const params = new URLSearchParams({ filter, search, limit: '25' });
      if (pageParam) params.set('cursor', pageParam);
      const page = await api!.get<LoadPage>('/api/mobile/v1/loads?' + params, signal);
      if (!Array.isArray(page.orders) || (page.next_cursor !== null && typeof page.next_cursor !== 'string')) throw new Error(t('Unexpected mobile loads response.'));
      return page;
    }, getNextPageParam: page => page.next_cursor ?? undefined,
  });
  return { ...query, data: query.data ? [...new Map(query.data.pages.flatMap(page => page.orders).map(load => [load.id, load])).values()] : undefined };
}
export function useLoadDetail(id: string) {
  const { session, api } = useAuth();
  return useQuery({ queryKey: [session?.key, 'load', id], enabled: session?.accountType === 'carrier' && Boolean(id),
    queryFn: ({ signal }): Promise<LoadDetail> => session?.demo ? Promise.resolve(demoDetail(id)) : api!.get('/api/carriers/loads/' + encodeURIComponent(id), signal) });
}

/** Live connectivity as reported by the network listener in AuthProvider. */
export function useIsOnline() {
  return useSyncExternalStore(listener => onlineManager.subscribe(listener), () => onlineManager.isOnline(), () => true);
}
