import { t } from '../../i18n';
// Only follow server-provided document links that stay on this API and this load.
export function documentPath(url: string, loadId: string) {
  const expected = `/api/carriers/loads/${encodeURIComponent(loadId)}/documents/`;
  if (!url.startsWith(expected) || !/^\d+\/file$/.test(url.slice(expected.length))) throw new Error(t('This document link is not supported in the app. Use the web portal.'));
  return url;
}

export function safeFilename(name: string, contentType: string) {
  const cleaned = (name.split(/[\\/]/).pop() ?? '').normalize('NFKC').replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/^[.\s]+/, '').trim().slice(0, 80) || 'document';
  if (/\.[A-Za-z0-9]{2,5}$/.test(cleaned)) return cleaned;
  const extension = ({ 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' } as Record<string, string>)[contentType] ?? '';
  return cleaned + extension;
}
