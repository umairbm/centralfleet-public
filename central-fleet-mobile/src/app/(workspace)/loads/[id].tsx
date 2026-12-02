import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Card, Notice, styles } from '../../../components/ui';
import { statusLabel } from '../../../api/contracts';
import { useLoadDetail } from '../../../features/loads/queries';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { colors } from '../../../design/theme';
import { LoadActions } from '../../../features/loads/actions';

export default function LoadDetail() {
  const params = useLocalSearchParams<{ id: string }>(); const id = typeof params.id === 'string' ? params.id : '';
  const detail = useLoadDetail(id); const { session } = useAuth(); const [error, setError] = useState<string | null>(null);
  const load = detail.data?.order;
  function open(url: string) { void Linking.openURL(url).catch(e => setError(errorMessage(e))); }
  return <SafeAreaView edges={['bottom']} style={{ flex: 1 }}><ScrollView contentContainerStyle={styles.page}>
    {detail.isPending && <ActivityIndicator color={colors.brand} />}
    {detail.isError && <><Notice error message="Could not refresh this load. It may have been reassigned, or your connection may be unavailable." /><Button title="Retry" onPress={() => void detail.refetch()} /></>}
    {load && <><AppText tone="label">{load.id} / {statusLabel(load.status).toUpperCase()}</AppText>
      <AppText tone="title">{[load.year, load.make, load.model].filter(Boolean).join(' ')}</AppText>
      <AppText tone="muted">VIN: {load.vin ?? 'Not provided'}</AppText>
      {session?.demo && <Notice message="Sample load · Addresses and dates are illustrative" />}
      <LoadActions key={load.id} load={load} refreshing={detail.isFetching} refresh={async () => { const result = await detail.refetch(); return result.isSuccess; }} />
      {['dispatched', 'in_transit'].includes(load.status) && <Button title={load.status === 'dispatched' ? 'Start pickup report' : 'Start delivery report'} onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/inspection', params: { id, phase: load.status === 'dispatched' ? 'pickup' : 'delivery' } })} />}
      {(['pickup', 'delivery'] as const).map(stop => {
        const address = [load[`${stop}_address`], load[`${stop}_city`], load[`${stop}_province`]].filter(Boolean).join(', ');
        const phone = load[`${stop}_contact_phone`];
        const date = load[stop === 'pickup' ? 'estimated_pickup_date' : 'estimated_delivery_date'];
        return <Card key={stop}><AppText tone="label">{stop === 'pickup' ? '01 / PICKUP' : '02 / DELIVERY'}</AppText>
          <AppText tone="heading">{load[`${stop}_city`]}, {load[`${stop}_province`]}</AppText><AppText>{load[`${stop}_address`] ?? 'Address not provided'}</AppText>
          <AppText tone="muted">{load[`${stop}_contact_name`] ?? 'Contact not provided'}</AppText>
          {date && <AppText tone="muted">Estimated: {date.slice(0, 10)}</AppText>}
          {load[`${stop}_instructions`] && <Notice message={load[`${stop}_instructions`]!} />}
          {!session?.demo && <View style={{ gap: 10 }}>
            <Button title="Open directions" secondary onPress={() => open('https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address))} />
            {phone && <Button title="Call site contact" secondary onPress={() => open('tel:' + phone.replace(/[^+\d]/g, ''))} />}
          </View>}
        </Card>;
      })}
      {Boolean(detail.data?.documents?.length) && <Card><AppText tone="heading">Shared documents</AppText>{detail.data!.documents.map(doc => <AppText key={doc.id}>{doc.label} · {doc.filename}</AppText>)}<AppText tone="muted">Use the carrier web portal to download documents in this first build.</AppText></Card>}
      <Card><AppText tone="heading">Recent activity</AppText>{detail.data?.activity?.slice(0, 8).map(item => <View key={item.id}><AppText>{item.description || 'Load updated'}</AppText><AppText tone="muted">{new Date(item.created_at).toLocaleString()}</AppText></View>)}{!detail.data?.activity?.length && <AppText tone="muted">No recent activity.</AppText>}</Card>
      {error && <Notice error message={error} />}
    </>}
  </ScrollView></SafeAreaView>;
}
