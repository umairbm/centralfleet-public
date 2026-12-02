import { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, CardSkeleton, EmptyState, IconButton, ListRow, Notice, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage } from '../../../features/auth/provider';
import { useRateCatalog } from '../../../features/carrier/queries';
import { laneName } from '../../../api/carrier';

/** Central Fleet routes the carrier is not priced on yet, busiest first. Lanes only, never customers or prices. */
export default function AddRoute() {
  const [text, setText] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { const timer = setTimeout(() => setQ(text.trim()), 350); return () => clearTimeout(timer); }, [text]);
  const catalog = useRateCatalog(q);
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <AppText tone="muted">Pick a route you run and give your price. Busiest routes are listed first.</AppText>
    <View style={[styles.input, styles.row, { gap: 8, paddingVertical: 0 }]}>
      <Ionicons name="search" size={18} color={colors.subtle} accessible={false} />
      <TextInput accessibilityLabel="Search routes to add" value={text} onChangeText={setText} placeholder="Toronto Halifax, QC…" placeholderTextColor={colors.subtle}
        style={{ flex: 1, minHeight: 46, fontSize: 16, color: colors.ink }} autoCorrect={false} autoFocus />
      {text ? <IconButton icon="close-circle" label="Clear search" onPress={() => setText('')} /> : null}
    </View>
    {catalog.isPending ? <CardSkeleton /> : catalog.isError ? <Notice error message={errorMessage(catalog.error)} />
      : !catalog.data?.routes.length ? <Card><EmptyState icon="search-outline" title="No routes found" message="Try a single city name, or a province code such as ON." /></Card>
      : <Card style={{ gap: 0, paddingVertical: 6 }}>{catalog.data.routes.map(route => <ListRow key={route.route_id} icon="git-commit-outline" title={laneName(route)}
        subtitle={`${route.total_orders} loads shipped`} onPress={() => router.push({ pathname: '/(workspace)/rates/[routeId]', params: { routeId: route.route_id, lane: laneName(route) } })} />)}</Card>}
    {catalog.data && catalog.data.total > catalog.data.routes.length && <AppText tone="caption">Showing {catalog.data.routes.length} of {catalog.data.total}. Search to narrow down.</AppText>}
  </ScrollView>;
}
