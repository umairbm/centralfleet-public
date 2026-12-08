import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, Checkbox, Notice, TextField, styles } from '../../../../components/ui';
import { useCarrierWrite } from '../../../../features/carrier/queries';
import { ISSUE_TYPES, issueHoldsLoad, type IssueType } from '../../../../api/carrier';

import { t } from '../../../../i18n';
/** Tell dispatch about a problem on a load. Most issues are logged while the carrier keeps going. */
export default function ReportIssue() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const [type, setType] = useState<IssueType | null>(null); const [details, setDetails] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const report = useCarrierWrite<{ type: IssueType; description: string }, { on_hold?: boolean }>({
    run: (api, body) => api.write('POST', `/api/carriers/loads/${encodeURIComponent(id)}/issues`, body), invalidate: [['load', id], ['loads']],
    success: output => output?.on_hold ? t('Reported. The load is on hold until dispatch contacts you.') : t('Reported. Dispatch has been notified; carry on with the load.') });
  const done = Boolean(report.message);
  function send() {
    if (!type) { setProblem(t('Choose what happened.')); return; }
    if (type === 'other' && details.trim().length < 5) { setProblem(t('Describe what happened.')); return; }
    setProblem(null);
    void report.submit({ type, description: details.trim() });
  }
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <AppText tone="muted">{t('Load {0}. Dispatch sees this right away. For anything urgent or unsafe, also call them.', [id])}</AppText>
      <Card style={{ gap: 2 }}>
        {ISSUE_TYPES.map(([value, label]) => <Checkbox key={value} label={label} checked={type === value} disabled={done} a11yLabel={t('Issue: {0}', [label])}
          description={issueHoldsLoad(value) ? t('Puts the load on hold for dispatch') : undefined} onPress={() => { setType(value); setProblem(null); }} />)}
      </Card>
      <TextField label={type === 'other' ? t('What happened') : t('Details (optional)')} multiline value={details} onChangeText={setDetails} maxLength={1000} editable={!done}
        placeholder={t('Time, place, what you see, who you spoke to…')} />
      {type && issueHoldsLoad(type) && !done && <Notice tone="warning" message={t('This stops the load. Dispatch will contact you before anything else happens.')} />}
      {problem && <Notice error message={problem} />}
      {report.error && <Notice error message={report.error} />}
      {report.message && <Notice tone={report.demo ? 'info' : 'success'} message={report.message} />}
      {done ? <Button title={t('Back to load')} onPress={() => router.back()} />
        : <Button title={t('Send to dispatch')} icon="send" variant={type && issueHoldsLoad(type) ? 'danger' : 'primary'} busy={report.pending} onPress={send} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
