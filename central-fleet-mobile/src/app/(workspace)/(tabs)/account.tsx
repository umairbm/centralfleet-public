import { useState } from 'react';
import { Linking, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Card, Notice, styles } from '../../../components/ui';
import { colors } from '../../../design/theme';
import { errorMessage, useAuth } from '../../../features/auth/provider';
import { useCarrier } from '../../../features/loads/queries';
export default function Account() {
  const auth = useAuth(); const carrier = useCarrier(); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}><ScrollView contentContainerStyle={styles.page}>
    <AppText tone="label">CENTRAL FLEET</AppText><AppText tone="title">Your account</AppText>
    {auth.session?.demo && <Notice message="Demo workspace · No connection to your database" />}
    <Card><AppText tone="heading">{carrier.data?.company_name ?? 'Central Fleet account'}</AppText><AppText tone="muted">Account type: {auth.session?.accountType}</AppText>
      {carrier.data?.contact_name && <AppText>{carrier.data.contact_name}</AppText>}
      <AppText tone="muted">Mobile foundation · Version 0.1.0</AppText></Card>
    <Card><AppText tone="heading">Need a hand?</AppText><AppText tone="muted">Contact the Central Fleet operations team.</AppText>
      <Button title="Email operations" secondary onPress={() => void Linking.openURL('mailto:orders@centralfleet.ca').catch(e => setError(errorMessage(e)))} />
      <Button title="Visit Central Fleet" secondary onPress={() => void Linking.openURL('https://centralfleet.ca/').catch(e => setError(errorMessage(e)))} />
    </Card>
    {error && <Notice error message={error} />}
    <Button title={auth.session?.demo ? 'Leave demo' : 'Sign out'} secondary busy={busy} onPress={() => { setBusy(true); void auth.logout().finally(() => setBusy(false)); }} />
  </ScrollView></SafeAreaView>;
}
