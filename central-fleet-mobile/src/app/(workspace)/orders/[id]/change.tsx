import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, CardSkeleton, ConfirmDialog, Notice, Pill, SectionHeader, Segmented, TextField, styles } from '../../../../components/ui';
import { errorMessage } from '../../../../features/auth/provider';
import { useCustomerOrder, useCustomerWrite, useOrderRequests } from '../../../../features/customer/queries';
import { canRequestChange, customerRequestLabel, type CustomerRequest, type CustomerRequestType } from '../../../../api/customer';
import { formatDay } from '../../../../lib/format';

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
      ? 'Cancellation requested. The order is on hold while our team reviews it.' : 'Change requested. Our team will reply in Messages.',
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
    <Stack.Screen options={{ title: `Change · ${id}` }} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {!allowed ? <Notice tone="neutral" message="This order is delivered or cancelled, so it can no longer be changed. Write to us in Messages if you need help." />
        : send.message ? <>
          <Notice tone={send.demo ? 'info' : 'success'} message={send.message} />
          <Button title="Back to the order" secondary onPress={() => router.back()} />
        </> : <>
          <Segmented<CustomerRequestType> label="What do you need?" value={type} onChange={value => { setType(value); send.reset(); }} disabled={send.pending}
            options={[{ value: 'customer_modification_request', label: 'Change' }, { value: 'customer_cancel_request', label: 'Cancel' }]} />
          <Notice tone={cancel ? 'warning' : 'info'} message={cancel
            ? 'Asking to cancel puts the order on hold right away. Our team confirms the cancellation and any charges with you.'
            : 'Tell us what should change: dates, addresses, contacts or the vehicle. Our team confirms before anything changes.'} />
          <TextField label={cancel ? 'Reason (optional)' : 'What should change?'} value={details} onChangeText={setDetails} maxLength={MAX_LENGTH} multiline
            style={{ minHeight: 100, textAlignVertical: 'top' }} editable={!send.pending}
            placeholder={cancel ? 'For example: the vehicle was sold' : 'For example: pickup can only happen after Friday'} />
          {openSame && <Notice tone="warning" message={`You already have an open ${customerRequestLabel(type).toLowerCase()} on this order (sent ${formatDay(openSame.created_at)}). Our team is on it; add details in Messages.`} />}
          {send.error && <Notice error message={send.error} />}
          <Button title={cancel ? 'Request cancellation' : 'Send change request'} variant={cancel ? 'danger' : undefined} busy={send.pending}
            disabled={send.pending || Boolean(openSame) || (!cancel && !details.trim())} onPress={() => setConfirming(true)} />
        </>}

      {(requests.data?.length ?? 0) > 0 && <>
        <SectionHeader title="Your requests on this order" />
        {requests.data!.map(request => <RequestCard key={request.id} request={request} />)}
      </>}
      {requests.isError && <Notice error message={`Earlier requests could not be loaded: ${errorMessage(requests.error)}`} />}

      <ConfirmDialog visible={confirming} busy={send.pending} destructive={cancel}
        title={cancel ? 'Ask to cancel this order?' : 'Send this change request?'} confirmLabel={cancel ? 'Request cancellation' : 'Send request'}
        message={cancel ? 'The order goes on hold until our team reviews your request.' : 'Our team reviews it and replies in Messages.'}
        onCancel={() => setConfirming(false)} onConfirm={() => void submit()} />
    </ScrollView>
  </KeyboardAvoidingView>;
}

function RequestCard({ request }: { request: CustomerRequest }) {
  const open = request.status === 'open';
  return <Card style={{ gap: 6 }}>
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <AppText style={{ fontWeight: '700' }}>{customerRequestLabel(request.type)}</AppText>
      <Pill label={open ? 'Open' : 'Answered'} tone={open ? 'warning' : 'neutral'} />
    </View>
    <AppText>{request.description}</AppText>
    <AppText tone="caption">Sent {formatDay(request.created_at)}{request.resolved_at ? ` · Answered ${formatDay(request.resolved_at)}` : ''}</AppText>
    {request.resolution_note && <AppText tone="muted">{request.resolution_note}</AppText>}
  </Card>;
}
