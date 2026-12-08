import { useState } from 'react';
import { router } from 'expo-router';
import { Card, ListRow, Notice, SectionHeader } from '../../components/ui';
import { errorMessage } from '../auth/provider';
import type { Load } from '../../api/contracts';
import { useCarrierWrite, useFeatures } from './queries';
import { appendFile, pickFile, type PickedFile } from './pick-file';

import { t } from '../../i18n';
const INVOICE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

/** Per-load tools beyond the stop reports: live tracking, reporting a problem, and the carrier's invoice after delivery. */
export function LoadExtras({ load }: { load: Load }) {
  const features = useFeatures();
  const [problem, setProblem] = useState<string | null>(null);
  const invoice = useCarrierWrite<PickedFile>({
    run: (api, file) => { const form = new FormData(); appendFile(form, 'file', file); return api.upload(`/api/carriers/loads/${encodeURIComponent(load.id)}/invoice`, form, t('An invoice is already uploading.')); },
    invalidate: [['load', load.id], ['payments']], success: t('Invoice sent to Central Fleet accounting.') });
  const trackable = features.live_tracking && ['dispatched', 'in_transit'].includes(load.status);
  const canReport = load.status !== 'cancelled';
  async function sendInvoice() {
    setProblem(null);
    try { const file = await pickFile(INVOICE_TYPES); if (file) await invoice.submit(file); } catch (error) { setProblem(errorMessage(error)); }
  }
  if (!trackable && !canReport && load.status !== 'delivered') return null;
  return <>
    <SectionHeader title={t('More for this load')} />
    <Card style={{ gap: 0, paddingVertical: 6 }}>
      {trackable && <ListRow icon="radio-outline" title={t('Live tracking')} subtitle={load.live_tracking_enabled ? t('On · see the vehicle on the map') : t('Off · start with a tag from your inventory')}
        onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/tracking', params: { id: load.id } })} />}
      {load.status === 'delivered' && <ListRow icon="receipt-outline" title={invoice.pending ? t('Uploading invoice…') : t('Upload my invoice')} subtitle={t('PDF or photo, up to 15 MB')}
        disabled={invoice.pending} onPress={() => void sendInvoice()} />}
      {canReport && <ListRow icon="alert-circle-outline" title={t('Report a problem')} subtitle={t('Running late, damage, vehicle not ready…')}
        onPress={() => router.push({ pathname: '/(workspace)/loads/[id]/issue', params: { id: load.id } })} />}
    </Card>
    {problem && <Notice error message={problem} />}
    {invoice.error && <Notice error message={invoice.error} />}
    {invoice.message && <Notice tone={invoice.demo ? 'info' : 'success'} message={invoice.message} />}
  </>;
}
