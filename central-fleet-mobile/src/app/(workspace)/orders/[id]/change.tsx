import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, Notice, Pill, SectionHeader, Segmented, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useCustomerOrder, useCustomerWrite, useOrderRequests } from '../../../../features/customer/queries';
import { canRequestChange, customerRequestLabel, type CustomerRequest, type CustomerRequestType } from '../../../../api/customer';
import { formatDay } from '../../../../lib/format';

import { t } from '../../../../i18n';
const MAX_LENGTH = 2000;

/**
 * Ask Central Fleet to change or cancel an order (the web portal's modification/cancellation
 * requests). The team decides; nothing about the order changes here except that a cancellation
 * request puts the order on hold, exactly as on the web.
 */
export default function OrderChange() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const order = useCustomerOrder(id); const requests = useOrderRequests(id);
  const [type, setType] = useState<CustomerRequestType>('customer_modification_request');
  const [details, setDetails] = useState(''); const [confirming, setConfirming] = useState(false);
  const send = useCustomerWrite<{ type: CustomerRequestType; description: string }>({
    run: (api, body) => api.write('POST', `/api/portal/orders/${encodeURIComponent(id)}/exceptions`, body),
    invalidate: [['requests', id], ['order', id], ['messages', id], ['orders']],
    success: (_, input) => input.type === 'customer_cancel_request'
      ? t('Cancellation requested. The order is on hold while our team reviews it.') : t('Change requested. Our team will reply in Messages.'),
  });
  const cancel = type === 'customer_cancel_request';
  const openSame = (requests.data ?? []).find(request => request.type === type && request.status === 'open');
  async function submit() {
    const done = await send.submit({ type, description: details.trim().slice(0, MAX_LENGTH) });
    setConfirming(false);
    if (done !== undefined) setDetails('');
  }

  if (order.isPending) return <ScrollView contentContainerStyle={styles.page}><CardSkeleton /></ScrollView>;
  if (order.isError || !order.data) return <ScrollView contentContainerStyle={styles.page}><Notice error message={errorMessage(order.error)} /></ScrollView>;
  const allowed = canRequestChange(order.data.order.status);

  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
    <Stack.Screen options={{ title: t('Change · {0}', [id]) }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed ? <Notice tone="neutral" message={t('This order is delivered or cancelled, so it can no longer be changed. Write to us in Messages if you need help.')} />
        : send.message ? <>
          <Notice tone={send.demo ? 'info' : 'success'} message={send.message} />
          <Button title={t('Back to the order')} secondary onPress={() => router.back()} />
        </> : <>
          <Segmented<CustomerRequestType> label={t('What do you need?')} value={type} onChange={value => { setType(value); send.reset(); }} disabled={send.pending}
            options={[{ value: 'customer_modification_request', label: t('Change') }, { value: 'customer_cancel_request', label: t('Cancel') }]} />
          <Notice tone={cancel ? 'warning' : 'info'} message={cancel
            ? t('Asking to cancel puts the order on hold right away. Our team confirms the cancellation and any charges with you.')
            : t('Tell us what should change: dates, addresses, contacts or the vehicle. Our team confirms before anything changes.')} />
          <TextField label={cancel ? t('Reason (optional)') : t('What should change?')} value={details} onChangeText={setDetails} maxLength={MAX_LENGTH} multiline
            style={{ minHeight: 100, textAlignVertical: 'top' }} editable={!send.pending}
            placeholder={cancel ? t('For example: the vehicle was sold') : t('For example: pickup can only happen after Friday')} />
          {openSame && <Notice tone="warning" message={t('You already have an open {0} on this order (sent {1}). Our team is on it; add details in Messages.', [customerRequestLabel(type).toLowerCase(), formatDay(openSame.created_at)])} />}
          {send.error && <Notice error message={send.error} />}
          <Button title={cancel ? t('Request cancellation') : t('Send change request')} variant={cancel ? 'danger' : undefined} busy={send.pending}
            disabled={send.pending || Boolean(openSame) || (!cancel && !details.trim())} onPress={() => setConfirming(true)} />
        </>}

      {(requests.data?.length ?? 0) > 0 && <>
        <SectionHeader title={t('Your requests on this order')} />
        {requests.data!.map(request => <RequestCard key={request.id} request={request} />)}
      </>}
      {requests.isError && <Notice error message={t('Earlier requests could not be loaded: {0}', [errorMessage(requests.error)])} />}

      <ConfirmDialog visible={confirming} busy={send.pending} destructive={cancel}
        title={cancel ? t('Ask to cancel this order?') : t('Send this change request?')} confirmLabel={cancel ? t('Request cancellation') : t('Send request')}
        message={cancel ? t('The order goes on hold until our team reviews your request.') : t('Our team reviews it and replies in Messages.')}
        onCancel={() => setConfirming(false)} onConfirm={() => void submit()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

function RequestCard({ request }: { request: CustomerRequest }) {
  const open = request.status === 'open';
  return <Card style={{ gap: 6 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText style={{ fontWeight: '700' }}>{customerRequestLabel(request.type)}</AppText>
      <Pill label={open ? t('Open') : t('Answered')} tone={open ? 'warning' : 'neutral'} />
    </View>
    <AppText>{request.description}</AppText>
    <AppText tone="caption">{request.resolved_at ? t('Sent {0} · Answered {1}', [formatDay(request.created_at), formatDay(request.resolved_at)]) : t('Sent {0}', [formatDay(request.created_at)])}</AppText>
    {request.resolution_note && <AppText tone="muted">{request.resolution_note}</AppText>}
  </Card>;
}
