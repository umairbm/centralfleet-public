import { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Pill, ScreenHeader, SectionHeader, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useCarrierWrite, useRateRequests } from '../../../features/carrier/queries';
import { outcomeLabel, requestBucket, type RequestBucket } from '../../../features/carrier/quote';
import { money, vehicleTypeLabel, type RateBatch, type RouteRequest, type VehicleType } from '../../../api/carrier';
import { formatDay, place, timeAgo } from '../../../lib/format';

import { t, tn } from '../../../i18n';
/** Rate requests: grouped offers to accept or decline, and route quotes to answer. */
export default function Requests() {
  const { session } = useAuth(); const requests = useRateRequests();
  const [bucket, setBucket] = useState<RequestBucket>('waiting');
  const [confirm, setConfirm] = useState<{ batch: RateBatch; decision: 'accept' | 'decline' } | null>(null);
  const respond = useCarrierWrite<{ id: string; decision: 'accept' | 'decline' }>({
    run: (api, { id, decision }) => api.write('POST', `/api/carriers/rate-requests/${encodeURIComponent(id)}/${decision}`),
    invalidate: [['rate-requests'], ['loads']], success: (_out, input) => input.decision === 'accept' ? t('Offer accepted. Dispatch will assign the loads to you.') : t('Offer declined.'),
  });
  const routes = requests.data?.route_requests ?? [];
  const batches = requests.data?.batches ?? [];
  const counts = { waiting: batches.length + routes.filter(r => requestBucket(r) === 'waiting').length,
    answered: routes.filter(r => requestBucket(r) === 'answered').length, closed: routes.filter(r => requestBucket(r) === 'closed').length };
  const shown = routes.filter(request => requestBucket(request) === bucket);

  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={requests.isRefetching} onRefresh={() => void requests.refetch()} tintColor={colors.brand} />}>
      <ScreenHeader eyebrow={t('Central Fleet asks for your price')} title={t('Requests')} subtitle={t('Answer quickly to win more work.')} />
      {session?.demo && <Notice tone="info" message={t('Demo requests · Answers are not sent.')} />}
      <Segmented<RequestBucket> label={t('Request status')} value={bucket} onChange={setBucket} options={[
        { value: 'waiting', label: t('Waiting{0}', [counts.waiting ? ` (${counts.waiting})` : '']) }, { value: 'answered', label: t('Answered') }, { value: 'closed', label: t('Closed') }]} />
      {respond.message && <Notice tone={respond.demo ? 'info' : 'success'} message={respond.message} />}
      {respond.error && <Notice error message={respond.error} />}
      {requests.isPending ? <><CardSkeleton /><CardSkeleton /></> : requests.isError ? <Notice error message={errorMessage(requests.error)}>
        <Button compact variant="ghost" title={t('Try again')} onPress={() => void requests.refetch()} /></Notice> : <>
        {bucket === 'waiting' && batches.length > 0 && <>
          <SectionHeader title={t('Offers for grouped loads')} />
          {batches.map(batch => <BatchCard key={batch.id} batch={batch} busy={respond.pending} onRespond={decision => setConfirm({ batch, decision })} />)}
          {shown.length > 0 && <SectionHeader title={t('Price requests')} />}
        </>}
        {shown.map(request => <RequestCard key={request.id} request={request} />)}
        {shown.length === 0 && !(bucket === 'waiting' && batches.length) && <Card><EmptyState icon={bucket === 'waiting' ? 'checkmark-done-outline' : 'file-tray-outline'}
          title={bucket === 'waiting' ? t('You are all caught up') : bucket === 'answered' ? t('No open answers') : t('Nothing closed yet')}
          message={bucket === 'waiting' ? t('New price requests from Central Fleet will appear here.') : bucket === 'answered' ? t('Quotes you send stay here until Central Fleet decides.') : t('Requests that were booked or closed appear here.')} /></Card>}
      </>}
    </ScrollView>
    <ConfirmDialog visible={Boolean(confirm)} busy={respond.pending} destructive={confirm?.decision === 'decline'}
      title={confirm?.decision === 'accept' ? t('Accept this offer?') : t('Decline this offer?')} confirmLabel={confirm?.decision === 'accept' ? t('Accept offer') : t('Decline offer')}
      message={confirm ? (confirm.decision === 'accept'
        ? tn(confirm.batch.order_ids?.length ?? 0, '{1}: {0} load at {2}. Dispatch will confirm the assignment.', '{1}: {0} loads at {2}. Dispatch will confirm the assignment.', [confirm.batch.route_name, money(confirm.batch.carrier_pay_target)])
        : t('Central Fleet will offer this group to another carrier. You cannot undo this here.')) : ''}
      onCancel={() => setConfirm(null)} onConfirm={() => { const current = confirm; if (!current) return; void respond.submit({ id: current.batch.id, decision: current.decision }).then(() => setConfirm(null)); }} />
  </SafeAreaView>;
}

function BatchCard({ batch, busy, onRespond }: { batch: RateBatch; busy: boolean; onRespond(decision: 'accept' | 'decline'): void }) {
  const count = batch.order_ids?.length ?? 0;
  return <Card style={{ gap: 10 }} accessibilityLabel={t('Offer {0}', [batch.route_name])}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><Pill label={t('Offer')} tone="warning" icon="flash-outline" />
      {batch.offered_at && <AppText tone="caption">{timeAgo(batch.offered_at)}</AppText>}</View>
    <AppText tone="heading">{place(batch.origin_city, batch.origin_province)} → {place(batch.destination_city, batch.destination_province)}</AppText>
    <View style={[styles.row, { gap: 16 }]}>
      <View><AppText tone="label">{t('Pay')}</AppText><AppText tone="subheading">{money(batch.carrier_pay_target)}</AppText></View>
      <View><AppText tone="label">{t('Loads')}</AppText><AppText tone="subheading">{count}</AppText></View>
    </View>
    {batch.notes && <AppText tone="muted">{batch.notes}</AppText>}
    <View style={[styles.row, { gap: 10 }]}>
      <Button style={{ flex: 1 }} title={t('Accept')} icon="checkmark" disabled={busy} onPress={() => onRespond('accept')} />
      <Button style={{ flex: 1 }} title={t('Decline')} variant="ghost" disabled={busy} onPress={() => onRespond('decline')} />
    </View>
  </Card>;
}

function RequestCard({ request }: { request: RouteRequest }) {
  const bucket = requestBucket(request);
  const types = Object.keys(request.requested_rates ?? {}).filter(key => key in vehicleTypeLabel) as VehicleType[];
  const tone = bucket === 'waiting' ? 'warning' : bucket === 'answered' ? 'info' : request.closed_outcome === 'booked' ? 'success' : 'neutral';
  const label = bucket === 'waiting' ? (request.viewed_at ? t('Needs your price') : t('New')) : bucket === 'answered' ? t('Quote sent') : request.closed_outcome ? outcomeLabel[request.closed_outcome] : t('Closed');
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Open request {0}', [request.route_name])}
    onPress={() => router.push({ pathname: '/(workspace)/requests/[id]', params: { id: request.id } })} style={({ pressed }) => pressed && { opacity: 0.85 }}>
    <Card style={{ gap: 8 }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}><Pill label={label} tone={tone} /><AppText tone="caption">{timeAgo(request.replied_at ?? request.created_at)}</AppText></View>
      <View style={[styles.row, { gap: 8 }]}>
        <AppText tone="subheading" style={{ flex: 1 }}>{place(request.origin_city, request.origin_province)} → {place(request.destination_city, request.destination_province)}</AppText>
        <Ionicons name="chevron-forward" size={18} color={colors.subtle} accessible={false} />
      </View>
      <AppText tone="caption">{[types.map(type => vehicleTypeLabel[type]).join(', '), request.inquiry_preferred_date && t('Wanted {0}', [formatDay(request.inquiry_preferred_date)]),
        request.inquiry_id && t('Customer quote')].filter(Boolean).join(' · ') || t('Route price')}</AppText>
    </Card>
  </Pressable>;
}
