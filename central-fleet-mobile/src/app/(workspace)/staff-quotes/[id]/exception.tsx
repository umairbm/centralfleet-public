import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useQuote, useStaffMe, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { exceptionTextProblem, isQuoteClosed, QUOTES_MANAGE, quoteExceptionPath } from '../../../../api/staff-quotes';
import { timeAgo } from '../../../../lib/format';

import { t } from '../../../../i18n';
/**
 * Quote exception (web: "Report exception" / "Resolve & reopen quote"). Reporting puts the quote on hold: it cannot be
 * sent, accepted or converted until resolved. The customer is not notified.
 */
export default function QuoteException() {
  const { id = '', mode = 'report' } = useLocalSearchParams<{ id: string; mode?: string }>();
  const resolve = mode === 'resolve';
  const detail = useQuote(id); const me = useStaffMe(); const quote = detail.data?.inquiry;
  const [text, setText] = useState(''); const [problem, setProblem] = useState<string | null>(null);
  const write = useStaffWrite<string>({
    run: (api, value) => api.write('POST', quoteExceptionPath(id, resolve), resolve ? { resolution: value } : { reason: value }),
    success: resolve ? t('Exception resolved. The quote is open again.') : t('Exception reported. The quote is on hold.'),
  });
  const title = resolve ? t('Resolve and reopen') : t('Report exception');
  if (detail.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title }} /><CardSkeleton /></ScrollView>;
  if (!quote) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title }} />
    <EmptyState icon="alert-circle-outline" title={t('Quote not available')} message={detail.error ? errorMessage(detail.error) : t('This quote could not be found.')} /></ScrollView>;
  const done = Boolean(write.message);
  const allowed = (me.data?.permissions ?? []).includes(QUOTES_MANAGE) && (resolve ? Boolean(quote.exception) : !quote.exception && !isQuoteClosed(quote.status));

  async function send() {
    setProblem(null); write.reset();
    const bad = exceptionTextProblem(text, resolve); if (bad) { setProblem(bad); return; }
    await write.submit(text.trim());
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: `${title} · ${quote.id}` }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed && !done && <Notice tone="warning" message={resolve ? t('This quote has no open exception.') : quote.exception ? t('This quote already has an open exception.') : t('Exceptions cannot be reported on this quote now.')} />}
      {resolve && quote.exception && <Card style={{ gap: 4 }}>
        <AppText tone="label">{t('Open exception')}</AppText>
        <AppText selectable>{quote.exception.reason}</AppText>
        <AppText tone="caption">{[quote.exception.reported_by, timeAgo(quote.exception.reported_at)].filter(Boolean).join(' · ')}</AppText>
      </Card>}
      <Card style={{ gap: 10 }}>
        <AppText tone="muted">{resolve ? t('Say how it was resolved. The quote goes back to where it was and can move again.')
          : t('The quote goes on hold: it cannot be sent, accepted or converted until the exception is resolved. The customer is not notified.')}</AppText>
        <TextField label={resolve ? t('How it was resolved') : t('What went wrong')} value={text} onChangeText={setText} multiline maxLength={2000}
          editable={allowed && !write.pending && !done} style={{ minHeight: 90 }} />
      </Card>
      {problem && <Notice error message={problem} />}
      <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />
      {!done && <Button title={title} icon={resolve ? 'checkmark-done' : 'alert-circle-outline'} variant={resolve ? 'primary' : 'danger'} busy={write.pending}
        disabled={!allowed || write.pending} onPress={() => void send()} />}
      {done && <Button title={t('Back to the quote')} variant="ghost" icon="arrow-back" onPress={() => router.back()} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
