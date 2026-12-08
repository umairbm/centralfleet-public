// Staff changes on one order (phase 5): the web admin's status buttons, request update and
// internal notes. Every change is sent once to the same endpoint the web uses; the server
// re-checks permission (orders.manage), the status rules and, with expected_status, that the
// order has not been changed by someone else since this screen loaded.
import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Card, Checkbox, ConfirmDialog, Notice, TextField, styles } from '../../components/ui';
import {
  ACTION_LABEL, blockingExceptions, canRequestUpdate, orderActions, statusChangeBody,
  type OrderAction, type OrderNote, type StaffOrderDetail,
} from '../../api/staff';
import { useStaffWrite } from './queries';

import { t, tn } from '../../i18n';
const enc = encodeURIComponent;

type WriteState = { message: string | null; error: string | null; unknown: boolean; demo: boolean };
/** Outcome of the last change: success, error, or "not confirmed" with a refresh. */
export function WriteOutcome({ write, onRefresh }: { write: WriteState; onRefresh(): void }) {
  return <>
    {write.message && <Notice tone={write.demo ? 'info' : 'success'} message={write.message} />}
    {write.error && <Notice error message={write.error}>
      {(write.unknown || /changed by someone else|already resolved/i.test(write.error)) && <Button compact variant="ghost" title={t('Refresh this order')} icon="refresh" onPress={onRefresh} />}
    </Notice>}
  </>;
}

const DIALOG: Record<Exclude<OrderAction, 'assign_carrier' | 'change_carrier'>, { title: string; message: string; destructive?: boolean }> = {
  mark_in_transit: { title: 'Mark in transit?', message: 'Records the pickup as today if no pickup date is saved yet, and emails the people ticked below.' },
  mark_delivered: { title: 'Mark delivered?', message: 'Records the delivery as today if none is saved yet, updates the invoice and emails the people ticked below.' },
  hold: { title: 'Put this order on hold?', message: 'The order stops moving until someone resumes it.' },
  resume: { title: 'Resume this order?', message: 'The order goes back to Dispatched with its carrier.' },
  cancel: { title: 'Cancel this order?', message: 'The open invoice and carrier purchase order are voided. A cancelled order can be reopened later.', destructive: true },
  reopen: { title: 'Reopen this order?', message: 'The order goes back to Unassigned and the voided invoice comes back as a draft.' },
};

export function OrderActions({ detail, permissions, onRefresh }: { detail: StaffOrderDetail; permissions: string[]; onRefresh(): void }) {
  const { order, exceptions } = detail;
  const actions = orderActions(order, permissions, exceptions);
  const blocking = blockingExceptions(exceptions).length;
  const [open, setOpen] = useState<Exclude<OrderAction, 'assign_carrier' | 'change_carrier'> | null>(null);
  const [reason, setReason] = useState('');
  const [notifyCarrier, setNotifyCarrier] = useState(true);
  const [notifyCustomer, setNotifyCustomer] = useState(true);

  const status = useStaffWrite<OrderAction, { unchanged?: boolean }>({
    run: (api, action) => api.write('PATCH', `/api/admin/orders/${enc(order.id)}/status`, statusChangeBody(order, action, { reason, notifyCarrier, notifyCustomer })),
    success: (out, action) => out?.unchanged ? t('Nothing to change: the order already had that status.') : t('{0}: done.', [ACTION_LABEL[action]]),
  });
  const reopen = useStaffWrite<string, { invoice_warning?: string | null }>({
    run: (api, text) => api.write('POST', `/api/admin/orders/${enc(order.id)}/reopen`, { reason: text.trim().slice(0, 500) || undefined }),
    success: out => out?.invoice_warning ? t('Order reopened.') + ' ' + out.invoice_warning : t('Order reopened.'),
  });
  const write = open === 'reopen' ? reopen : status;
  const last = reopen.message || reopen.error ? reopen : status;

  // A delivered order has no buttons left, but the outcome of the last change stays visible.
  if (actions.length === 0 && !last.message && !last.error) return null;
  function start(action: OrderAction) {
    if (action === 'assign_carrier' || action === 'change_carrier') {
      router.push({ pathname: '/(workspace)/board/[id]/assign', params: { id: order.id } });
      return;
    }
    status.reset(); reopen.reset(); setReason(''); setNotifyCarrier(true); setNotifyCustomer(true); setOpen(action);
  }
  async function confirm() {
    if (!open) return;
    const done = open === 'reopen' ? await reopen.submit(reason) : await status.submit(open);
    if (done !== undefined) setOpen(null);
  }

  return <Card style={{ gap: 10 }} testID="order-actions">
    <AppText tone="label">{t('Manage this order')}</AppText>
    {blocking > 0 && <Notice tone="warning" message={tn(blocking, 'Resolve {0} blocking exception (under Exceptions below) before advancing this order.', 'Resolve {0} blocking exceptions (under Exceptions below) before advancing this order.')} />}
    <View style={{ gap: 8 }}>
      {actions.map(({ action, blocked }, index) => <Button key={action} title={ACTION_LABEL[action]} disabled={blocked || write.pending}
        variant={action === 'cancel' ? 'danger' : index === 0 ? 'primary' : 'secondary'}
        icon={action === 'assign_carrier' || action === 'change_carrier' ? 'swap-horizontal-outline' : action === 'cancel' ? 'close-circle-outline' : undefined}
        onPress={() => start(action)} />)}
    </View>
    {!open && <WriteOutcome write={last} onRefresh={onRefresh} />}

    {open && <ConfirmDialog visible title={t(DIALOG[open].title)} message={t(DIALOG[open].message)} confirmLabel={ACTION_LABEL[open]}
      destructive={DIALOG[open].destructive} busy={write.pending} onConfirm={() => void confirm()} onCancel={() => setOpen(null)}>
      {(open === 'cancel' || open === 'reopen') && <TextField label={t('Reason (optional)')} value={reason}
        onChangeText={setReason} maxLength={500} editable={!write.pending} placeholder={open === 'cancel' ? t('For example: customer sold the vehicle') : ''} />}
      {(open === 'mark_in_transit' || open === 'mark_delivered') && <View style={{ gap: 4 }}>
        <Checkbox label={t('Email the carrier')} checked={notifyCarrier} disabled={write.pending} onPress={() => setNotifyCarrier(v => !v)} />
        <Checkbox label={t('Email the customer')} checked={notifyCustomer} disabled={write.pending} onPress={() => setNotifyCustomer(v => !v)} />
      </View>}
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setOpen(null); onRefresh(); }} />
    </ConfirmDialog>}
  </Card>;
}

/** "Request update" on the carrier card: a note to the carrier plus their email, as on the web. */
export function RequestUpdate({ detail, onRefresh }: { detail: StaffOrderDetail; onRefresh(): void }) {
  const { order } = detail;
  const [open, setOpen] = useState(false); const [text, setText] = useState('');
  const write = useStaffWrite<string, { milestone?: string }>({
    run: (api, message) => api.write('POST', `/api/admin/orders/${enc(order.id)}/request-update`, { message: message.trim().slice(0, 500) }),
    success: out => out?.milestone === 'pickup' ? t('Asked the carrier for a pickup update.') : out?.milestone === 'delivery' ? t('Asked the carrier for a delivery update.') : t('Asked the carrier for a status update.'),
  });
  if (!canRequestUpdate(order)) return null;
  async function send() { if (await write.submit(text) !== undefined) { setOpen(false); setText(''); } }
  return <>
    <Button compact variant="ghost" title={t('Request update')} icon="time-outline" disabled={write.pending} onPress={() => { write.reset(); setOpen(true); }} />
    {!open && (write.message || write.error) && <View style={{ width: '100%' }}><WriteOutcome write={write} onRefresh={onRefresh} /></View>}
    {open && <ConfirmDialog visible title={t('Ask the carrier for an update?')} confirmLabel={t('Send request')} busy={write.pending}
      message={order.actual_pickup_date ? t('{0} gets an email asking where the vehicle is and when it will be delivered.', [order.carrier_name ?? t('The carrier')]) : t('{0} gets an email asking where the vehicle is and when it will be picked up.', [order.carrier_name ?? t('The carrier')])}
      onConfirm={() => void send()} onCancel={() => setOpen(false)}>
      <TextField label={t('Note from dispatch (optional)')} value={text} onChangeText={setText} maxLength={500} editable={!write.pending} multiline />
      <WriteOutcome write={{ ...write, message: null }} onRefresh={() => { setOpen(false); onRefresh(); }} />
    </ConfirmDialog>}
  </>;
}

/** Internal note: saved on the order for staff only (never shown to the customer or carrier). */
export function AddNote({ orderId, onRefresh }: { orderId: string; onRefresh(): void }) {
  const [text, setText] = useState('');
  const write = useStaffWrite<string, { note: OrderNote }>({
    run: (api, content) => api.write('POST', `/api/admin/orders/${enc(orderId)}/notes`, { content }),
    success: t('Note saved. Only staff can see it.'),
  });
  async function save() {
    const content = text.trim();
    if (!content) return;
    if (await write.submit(content) !== undefined) setText('');
  }
  return <View style={{ gap: 8 }}>
    <TextField label={t('Add an internal note')} value={text} onChangeText={setText} maxLength={2000} multiline editable={!write.pending}
      placeholder={t('Only staff see this note')} style={{ minHeight: 70 }} />
    <View style={[styles.row, { justifyContent: 'flex-end' }]}>
      <Button compact title={t('Save note')} icon="create-outline" busy={write.pending} disabled={write.pending || !text.trim()} onPress={() => void save()} />
    </View>
    <WriteOutcome write={write} onRefresh={onRefresh} />
  </View>;
}
