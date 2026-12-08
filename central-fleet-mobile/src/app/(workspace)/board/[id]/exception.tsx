import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, Segmented, TextField, styles } from '../../../../components/ui';
import { colors } from '../../../../design/theme';
import { errorMessage } from '../../../../features/auth/provider';
import { useExceptionTypes, useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { ChoiceRow } from '../../../../features/staff/exceptions';
import { canReportException, CARRIER_REASSIGN_TYPES, exceptionTypeLabel, reportBody, reportProblem, type ExceptionReport } from '../../../../api/staff';
import { place, vehicleTitle } from '../../../../lib/format';

import { t } from '../../../../i18n';
type Severity = ExceptionReport['severity'];

/**
 * Report a problem on an order (web: Report exception). The server puts the order on hold and records who
 * reported it; the order then shows the exception with Resolve. Sent once; an unconfirmed result asks the
 * person to refresh the order before reporting again, so the same problem is not filed twice.
 */
export default function ReportException() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe(); const types = useExceptionTypes();
  const [type, setType] = useState(''); const [severity, setSeverity] = useState<Severity>('medium');
  const [description, setDescription] = useState(''); const [confirming, setConfirming] = useState(false); const [done, setDone] = useState(false);

  const write = useStaffWrite<ExceptionReport>({
    run: (api, body) => api.write('POST', '/api/admin/exceptions', body),
    success: t('Problem reported. The order is on hold until it is resolved and resumed.'),
  });

  if (detail.isPending || me.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Report a problem') }} /><CardSkeleton /></ScrollView>;
  const order = detail.data?.order;
  if (!order || !me.data) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Report a problem') }} />
    <EmptyState icon="alert-circle-outline" title={t('Order not available')} message={detail.error ? errorMessage(detail.error) : me.error ? errorMessage(me.error) : t('This order could not be found.')} /></ScrollView>;

  const allowed = canReportException(order, me.data.permissions);
  const problem = reportProblem(type, description);
  async function send() {
    if (problem) return;
    const result = await write.submit(reportBody(order!.id, type, severity, description));
    setConfirming(false);
    if (result !== undefined) setDone(true);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Report a problem') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="report-exception">
      <Card style={{ gap: 4 }}>
        <AppText tone="label">{order.id}</AppText>
        <AppText tone="subheading">{vehicleTitle(order)}</AppText>
        <AppText tone="muted">{place(order.pickup_city, order.pickup_province)} → {place(order.delivery_city, order.delivery_province)}</AppText>
        {order.carrier_name && <AppText tone="caption">{t('Carrier now: {0}', [order.carrier_name])}</AppText>}
      </Card>

      {done ? <>
        <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />
        <Button title={t('Back to the order')} icon="arrow-back" onPress={() => router.back()} />
      </> : !allowed ? <Notice tone="warning" message={me.data.permissions.includes('orders.manage')
        ? t('Problems on delivered or cancelled orders are reported on the web admin.') : t('Reporting a problem needs the "Manage orders" permission.')} />
      : <>
        <Notice tone="info" message={t('Reporting a problem puts this order on hold. Moving it on waits until the problem is resolved.')} />
        <AppText tone="label">{t('What went wrong?')}</AppText>
        {types.isPending && types.fetchStatus !== 'idle' ? <CardSkeleton /> : types.isError ? <Notice error message={errorMessage(types.error)} /> : null}
        {types.data?.options.map(group => <View key={group.group} style={{ gap: 6 }}>
          <AppText tone="caption" style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>{t(group.group)}</AppText>
          {group.items.map(item => <ChoiceRow key={item.value} title={exceptionTypeLabel(item.value, types.data?.options)} selected={type === item.value}
            disabled={write.pending} onPress={() => { write.reset(); setType(item.value); }} />)}
        </View>)}
        {type && CARRIER_REASSIGN_TYPES.has(type) && <AppText tone="caption">{t('To fix a carrier problem, resolve this exception by putting another carrier on the order.')}</AppText>}

        <Segmented<Severity> label={t('How serious is it?')} value={severity} onChange={setSeverity} disabled={write.pending}
          options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'critical', label: 'Critical' }]} />
        <TextField label={t('What happened?')} value={description} onChangeText={setDescription} multiline maxLength={5000} editable={!write.pending}
          placeholder={t('For example: the dealer says the keys are missing')} style={{ minHeight: 90 }} />
        {problem && (type || description) ? <AppText tone="caption" style={{ color: colors.danger }}>{problem}</AppText> : null}
        {!confirming && <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />}
        <Button title={t('Report problem')} icon="warning-outline" disabled={Boolean(problem) || write.pending} onPress={() => { write.reset(); setConfirming(true); }} />
      </>}
    </ScrollView>

    {confirming && <ConfirmDialog visible title={t('Report this problem?')} confirmLabel={t('Report problem')} busy={write.pending}
      message={t('{0} on order {1}. The order goes on hold until it is resolved and resumed.', [exceptionTypeLabel(type, types.data?.options), order.id])}
      onConfirm={() => void send()} onCancel={() => setConfirming(false)}>
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setConfirming(false); void detail.refetch(); }} />
    </ConfirmDialog>}
  </KeyboardAvoidingView>;
}
