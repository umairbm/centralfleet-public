import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { AppText, Card, CardSkeleton, EmptyState, ListRow, Notice, StatusPill, TextField, styles } from '../../components/ui';
import { errorMessage } from '../../features/auth/provider';
import { useVinSearch } from '../../features/carrier/queries';
import { formatDay } from '../../lib/format';

import { t, tn } from '../../i18n';
const cleanVin = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** At the lot: find one of the carrier's own loads by the full VIN or its last 8 characters. */
export default function FindByVin() {
  const [text, setText] = useState(''); const [vin, setVin] = useState('');
  useEffect(() => { const timer = setTimeout(() => setVin(cleanVin(text)), 400); return () => clearTimeout(timer); }, [text]);
  const search = useVinSearch(vin);
  const typed = cleanVin(text);
  return <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
    <AppText tone="muted">{t('Type the VIN from the windshield or door frame. The last 8 characters are enough. Only your own loads are searched.')}</AppText>
    <TextField label={t('VIN')} value={text} onChangeText={setText} autoCapitalize="characters" autoCorrect={false} autoFocus maxLength={24}
      placeholder={t('Last 8 characters or full VIN')} hint={typed.length < 8 ? tn(8 - typed.length, '{0} more character needed', '{0} more characters needed') : t('{0} characters', [typed.length])}
      style={{ fontSize: 20, letterSpacing: 2, fontVariant: ['tabular-nums'] }} />
    {vin.length >= 8 && (search.isPending ? <CardSkeleton /> : search.isError ? <Notice error message={errorMessage(search.error)} />
      : !search.data?.length ? <Card><EmptyState icon="car-outline" title={t('No load found')} message={t('Check the characters, or ask dispatch whether this vehicle is assigned to you.')} /></Card>
      : <Card style={{ gap: 0, paddingVertical: 6 }}>{search.data.map(match => <ListRow key={match.id} icon={match.pickup_ready ? 'arrow-up-circle-outline' : 'car-outline'}
        title={`${match.vehicle || t('Vehicle')} · ${match.id}`} subtitle={`${match.pickup} → ${match.delivery}${match.estimated_pickup_date ? ` · pickup ${formatDay(match.estimated_pickup_date)}` : ''}`}
        right={<StatusPill status={match.status} />} onPress={() => router.push({ pathname: '/(workspace)/loads/[id]', params: { id: match.id } })} />)}</Card>)}
  </ScrollView>;
}
