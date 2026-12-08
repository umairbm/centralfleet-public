import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { ApiClient } from '../../api/client';
import { documentPath, safeFilename } from './document-path';

import { t } from '../../i18n';
const folder = () => new Directory(Paths.cache, 'load-documents');

/** Downloads with the bearer token, then opens the system previewer, or the share sheet as a fallback. */
export function openDocument(api: ApiClient, loadId: string, doc: { url: string; filename: string; label: string }) {
  return openFile(api, documentPath(doc.url, loadId), doc);
}
/** Same, for a fixed carrier API path (company documents, PO PDFs). Never a URL taken from a response. */
export async function openFile(api: ApiClient, path: string, doc: { filename: string; label: string }) {
  const { bytes, contentType } = await api.getFile(path);
  const directory = folder();
  if (!directory.exists) directory.create({ intermediates: true });
  const file = new File(directory, safeFilename(doc.filename, contentType));
  if (file.exists) file.delete();
  file.create();
  file.write(new Uint8Array(bytes));
  if (await file.canPreview({ mimeType: contentType }).catch(() => false)) { await file.preview({ title: doc.label, mimeType: contentType }); return; }
  if (!(await Sharing.isAvailableAsync())) throw new Error(t('No app on this phone can open this document.'));
  await Sharing.shareAsync(file.uri, { mimeType: contentType, dialogTitle: doc.label });
}

/** Downloaded documents can contain customer details: remove them when the user signs out. */
export function clearDocumentCache() {
  try { const directory = folder(); if (directory.exists) directory.delete(); } catch { /* Best effort; the OS also purges the cache. */ }
}
