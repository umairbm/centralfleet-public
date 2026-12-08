import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, EmptyState, Notice, TextField, styles } from '../../../../components/ui';
import { colors } from '../../../../design/theme';
import { errorMessage } from '../../../../features/auth/provider';
import { useStaffMe, useStaffOrder, useStaffWrite } from '../../../../features/staff/queries';
import { WriteOutcome } from '../../../../features/staff/order-actions';
import { ChoiceRow, ExceptionCard } from '../../../../features/staff/exceptions';
import {
  exceptionTypeLabel, MANAGE, NOTE_REQUIRED_ACTIONS, resolveBody, resolvePlan, resolveProblem, resolvesByReassigning, type ResolveBody,
} from '../../../../api/staff';

import { t } from '../../../../i18n';
const enc = encodeURIComponent;

/**
 * Resolve one exception (web: Resolve exception). Only the actions the web offers for that type; a note
 * where the web requires one. "Reassign carrier" first picks the new carrier on the assign screen, which
 * then resolves the exception. Resolving does not resume the order; "Cancel order" cancels it.
 */
export default function ResolveException() {
  const { id = '', exception = '' } = useLocalSearchParams<{ id: string; exception: string }>();
  const detail = useStaffOrder(id); const me = useStaffMe();
  const [action, setAction] = useState(''); const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false); const [done, setDone] = useState(false);

  const write = useStaffWrite<ResolveBody>({
    run: (api, body) => api.write('PATCH', `/api/admin/exceptions/${enc(exception)}/resolve`, body),
    success: (_, body) => body.action === 'order_cancelled' ? t('Exception resolved and the order is cancelled.') : t('Exception resolved.'),
  });

  if (detail.isPending || me.isPending) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Resolve exception') }} /><CardSkeleton /></ScrollView>;
  const order = detail.data?.order;
  const item = detail.data?.exceptions.find(row => String(row.id) === exception);
  if (!order || !me.data || !item) return <ScrollView contentContainerStyle={styles.page}><Stack.Screen options={{ title: t('Resolve exception') }} />
    <EmptyState icon="alert-circle-outline" title={t('Exception not available')} message={detail.error ? errorMessage(detail.error) : me.error ? errorMessage(me.error) : t('This exception is no longer on the order. Go back and refresh the order.')} /></ScrollView>;

  const plan = resolvePlan(item.type);
  const manage = me.data.permissions.includes(MANAGE);
  const reassign = resolvesByReassigning(action);
  const problem = reassign ? null : resolveProblem(item.type, action, note);
  const noteRequired = NOTE_REQUIRED_ACTIONS.has(action);
  const stillOnHold = done && order.status === 'on_hold' && action !== 'order_cancelled';

  function choose(next: string, hint: string) {
    write.reset(); setAction(next);
    if (!note.trim() && hint) setNote(t(hint));
  }
  async function send() {
    if (problem) return;
    const result = await write.submit(resolveBody(action, note));
    setConfirming(false);
    if (result !== undefined) setDone(true);
  }

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Resolve exception') }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="resolve-exception">
      <AppText tone="label">{order.id}</AppText>
      <ExceptionCard item={item} />

      {done ? <>
        <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />
        {stillOnHold && <Notice tone="info" message={t('The order stays on hold. Use "Resume order" on the order when it can move again.')} />}
        <Button title={t('Back to the order')} icon="arrow-back" onPress={() => router.back()} />
      </> : item.status !== 'open' ? <Notice tone="info" message={t('This exception is already resolved.')} />
      : !manage ? <Notice tone="warning" message={t('Resolving needs the "Manage orders" permission.')} />
      : <>
        {plan.steps.length > 0 && <Card style={{ gap: 6 }}>
          <AppText tone="label">{t('Steps for {0}', [exceptionTypeLabel(item.type)])}</AppText>
          {plan.steps.map((step, index) => <AppText key={step}>{index + 1}. {t(step)}</AppText>)}
        </Card>}
        <AppText tone="label">{t('How was it resolved?')}</AppText>
        <View style={{ gap: 6 }}>
          {plan.choices.map(choice => <ChoiceRow key={choice.action} title={t(choice.label)} selected={action === choice.action} disabled={write.pending}
            subtitle={choice.action === 'order_cancelled' ? t('Cancels the order and voids its invoice and carrier purchase order.')
              : resolvesByReassigning(choice.action) ? t('Pick the new carrier and rates next; the exception is resolved when the carrier is assigned.') : null}
            onPress={() => choose(choice.action, choice.hint)} />)}
        </View>

        {reassign ? <Button title={t('Choose the new carrier')} icon="swap-horizontal-outline"
          onPress={() => router.push({ pathname: '/(workspace)/board/[id]/assign', params: { id: order.id, resolve: String(item.id), note } })} />
        : action ? <>
          <TextField label={noteRequired ? t('Resolution note (required)') : t('Resolution note (optional)')} value={note} onChangeText={setNote}
            multiline maxLength={2000} editable={!write.pending} placeholder={t('Describe how this was resolved...')} style={{ minHeight: 80 }} />
          {problem ? <AppText tone="caption" style={{ color: colors.danger }}>{problem}</AppText> : null}
          {!confirming && <WriteOutcome write={write} onRefresh={() => void detail.refetch()} />}
          <Button title={t('Resolve exception')} icon="checkmark-done-outline" variant={action === 'order_cancelled' ? 'danger' : 'primary'}
            disabled={Boolean(problem) || write.pending} onPress={() => { write.reset(); setConfirming(true); }} />
        </> : null}
      </>}
    </ScrollView>

    {confirming && <ConfirmDialog visible title={action === 'order_cancelled' ? t('Resolve and cancel this order?') : t('Resolve this exception?')}
      destructive={action === 'order_cancelled'} confirmLabel={t('Resolve exception')} busy={write.pending}
      message={action === 'order_cancelled'
        ? t('The order is cancelled; its open invoice and carrier purchase order are voided. A cancelled order can be reopened later.')
        : order.status === 'on_hold' ? t('The exception is closed. The order stays on hold until someone resumes it.') : t('The exception is closed.')}
      onConfirm={() => void send()} onCancel={() => setConfirming(false)}>
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setConfirming(false); void detail.refetch(); }} />
    </ConfirmDialog>}
  </KeyboardAvoidingView>;
}
