import type { ApiClient } from '../../api/client';
import { documentPath, safeFilename } from './document-path';

/** Browser preview: download the authenticated file as a regular browser download. */
export function openDocument(api: ApiClient, loadId: string, doc: { url: string; filename: string; label: string }) {
  return openFile(api, documentPath(doc.url, loadId), doc);
}
export async function openFile(api: ApiClient, path: string, doc: { filename: string; label: string }) {
  const { bytes, contentType } = await api.getFile(path);
  const url = URL.createObjectURL(new Blob([bytes], { type: contentType }));
  const link = document.createElement('a');
  link.href = url; link.download = safeFilename(doc.filename, contentType); link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function clearDocumentCache() { /* Browser downloads are managed by the browser. */ }
