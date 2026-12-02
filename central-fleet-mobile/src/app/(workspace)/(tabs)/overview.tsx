import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { AppText, Button, Card, Notice, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { useAuth } from '../../../features/auth/provider';
import { useCarrier, useLoads } from '../../../features/loads/queries';
import { LoadCard } from '../../../features/loads/components';

export default function Overview() {
  const { session } = useAuth(); const carrier = useCarrier(); const loads = useLoads();
  const active = (loads.data ?? []).filter(l => !['delivered', 'cancelled'].includes(l.status));
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
    <ScrollView contentContainerStyle={styles.page} refreshControl={<RefreshControl refreshing={loads.isRefetching} onRefresh={() => { void loads.refetch(); void carrier.refetch(); }} tintColor={colors.brand} enabled={session?.accountType === 'carrier'} />}>
      <AppText tone="label">CENTRAL FLEET / {session?.accountType.toUpperCase()}</AppText>
      <View><AppText tone="title">Ready for the road.</AppText><AppText tone="muted">{carrier.data?.company_name ?? 'Your Central Fleet workspace'}</AppText></View>
      {session?.demo && <Notice message="Demo workspace · Sample loads only" />}
      {session?.accountType !== 'carrier' ? <Card><AppText tone="heading">You’re signed in.</AppText><AppText tone="muted">The first mobile build focuses on carrier loads. Customer and staff workflows are planned for later phases. Continue using the web portal for those tasks.</AppText></Card> : <>
        <Card style={{ backgroundColor: colors.deep, borderColor: colors.deep }}><AppText tone="label" style={{ color: '#c9e8d6' }}>YOUR WORK AT A GLANCE</AppText>
          <AppText style={{ color: '#c9e8d6', fontSize: 13 }}>{loads.hasNextPage ? 'Showing the first 25 active loads' : 'Current active loads'}</AppText>
          <View style={[styles.row, { alignItems: 'flex-start', justifyContent: 'space-between' }]}>
            {[{ n: active.length, label: 'Active loads' }, { n: active.filter(l => l.status === 'in_transit').length, label: 'In transit' }, { n: active.filter(l => l.status === 'dispatched').length, label: 'To pick up' }].map(item => <View key={item.label} style={{ flex: 1 }}><AppText tone="title" style={{ color: '#fff' }}>{loads.data ? item.n : '—'}</AppText><AppText style={{ color: '#c9e8d6', fontSize: 13 }}>{item.label}</AppText></View>)}
          </View></Card>
        <AppText tone="heading">Active loads</AppText>
        {loads.isPending && <ActivityIndicator color={colors.brand} />}
        {loads.isError && <><Notice error message="Could not refresh your loads. Check your connection and try again." /><Button title="Try again" secondary onPress={() => void loads.refetch()} /></>}
        {loads.data && !active.length && <Card><AppText tone="heading">All clear</AppText><AppText tone="muted">No active loads are assigned to your account.</AppText></Card>}
        {active.slice(0, 3).map(load => <LoadCard key={load.id} load={load} />)}
        <Button title="View all loads" secondary onPress={() => router.push('/(workspace)/(tabs)/loads')} />
        <AppText tone="muted" style={{ fontSize: 13 }}>Pull down to refresh. View a load to see stop instructions and contact details.</AppText>
      </>}
    </ScrollView></SafeAreaView>;
}
