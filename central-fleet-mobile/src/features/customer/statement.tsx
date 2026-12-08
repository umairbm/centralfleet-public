import { useState } from 'react';
import { Button, Notice } from '../../components/ui';
import { errorMessage, useAuth } from '../auth/provider';
import { openFile } from '../loads/documents';

import { t } from '../../i18n';
/**
 * Statement of account PDF (the web portal's "Statement"): Zoho Books' statement for the active dealership,
 * default period, followed by the unpaid invoices. Built by the server on request; can take a while.
 */
export function StatementButton() {
  const { api, session } = useAuth();
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  async function open() {
    if (session?.demo) { setError(t('Demo preview: the statement opens when you sign in.')); return; }
    if (!api || busy) return;
    setBusy(true); setError(null);
    try { await openFile(api, '/api/portal/statement', { filename: 'statement-of-account.pdf', label: t('Statement of account') }); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <>
    <Button title={t('Statement PDF')} icon="document-text-outline" secondary busy={busy} disabled={busy} onPress={() => void open()} />
    {error && <Notice error message={error} />}
  </>;
}
