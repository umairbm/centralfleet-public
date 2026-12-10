import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Button, Card, Notice, Segmented, styles } from '../../components/ui';
import { DateField } from '../../components/date-field';
import { errorMessage, useAuth } from '../auth/provider';
import { openFile } from '../loads/documents';
import { useIsOnline } from '../loads/queries';
import { useCustomerMe } from './queries';
import { FilterChips } from './components';
import { defaultStatementPeriod, statementRequest, type StatementLang } from './statement-options';

import { LANGUAGES, language, t } from '../../i18n';

/**
 * Statement of account PDF (the web portal's "Statement of account"): Zoho Books' statement for the
 * chosen period and dealership, followed by every unpaid invoice, in English or French. The server
 * builds it on request, which can take up to two minutes.
 */
export function StatementPanel({ onClose }: { onClose(): void }) {
  const { api, session } = useAuth(); const online = useIsOnline(); const me = useCustomerMe();
  const [period, setPeriod] = useState(() => defaultStatementPeriod());
  const [customerId, setCustomerId] = useState('');
  const [lang, setLang] = useState<StatementLang>(language() === 'fr' ? 'fr' : 'en');
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const orgs = me.data?.accessible_organizations ?? [];
  const chosen = customerId || me.data?.active_organization_id || '';
  async function open() {
    if (busy) return;
    const request = statementRequest({ ...period, customerId: chosen || null, lang });
    if ('error' in request) { setError(request.error); return; }
    if (session?.demo) { setError(t('Demo preview: the statement opens when you sign in.')); return; }
    if (!online) { setError(t('You are offline. Reconnect to download the statement.')); return; }
    if (!api) return;
    setBusy(true); setError(null);
    try { await openFile(api, request.path, { filename: `statement-${period.to}.pdf`, label: t('Statement of account') }); }
    catch (e) { setError(errorMessage(e) || t('The statement could not be prepared. Try again in a few minutes.')); }
    finally { setBusy(false); }
  }
  return <Card style={{ gap: 12 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText tone="subheading">{t('Statement of account')}</AppText>
      <Button title={t('Close')} compact variant="ghost" onPress={onClose} disabled={busy} />
    </View>
    <AppText tone="caption">{t('Statement plus all unpaid invoices, one PDF')}</AppText>
    <View style={[styles.row, { gap: 10 }]}>
      <View style={{ flex: 1 }}><DateField label={t('From')} value={period.from} disabled={busy}
        onChange={from => { setPeriod(current => ({ from, to: current.to < from ? from : current.to })); setError(null); }} /></View>
      <View style={{ flex: 1 }}><DateField label={t('To')} value={period.to} minimumDate={period.from} disabled={busy}
        onChange={to => { setPeriod(current => ({ ...current, to })); setError(null); }} /></View>
    </View>
    {orgs.length > 1 && <View style={{ gap: 6 }}>
      <AppText tone="muted">{t('Dealership')}</AppText>
      <FilterChips options={orgs.map(org => ({ value: org.id, label: org.company_name }))} value={chosen} onChange={setCustomerId} />
    </View>}
    <Segmented<StatementLang> label={t('Language')} value={lang} onChange={setLang} options={LANGUAGES} />
    {busy && <AppText tone="caption">{t('Preparing the statement. This can take up to two minutes.')}</AppText>}
    {error && <Notice error message={error} />}
    <Button title={t('Download PDF')} icon="download-outline" busy={busy} disabled={busy} onPress={() => void open()} />
  </Card>;
}
