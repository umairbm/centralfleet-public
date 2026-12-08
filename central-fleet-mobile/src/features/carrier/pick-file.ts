import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';

import { t } from '../../i18n';
export type PickedFile = { uri: string; name: string; mimeType: string; size: number | null; file?: File };
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
export const mimeFor = (name: string, declared?: string | null) =>
  declared && declared !== 'application/octet-stream' ? declared : MIME_BY_EXTENSION[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

/** Opens the system file picker (Files, Drive, photos as files). Returns null when cancelled. */
export async function pickFile(types: string[]): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const picked = { uri: asset.uri, name: asset.name || 'document', mimeType: mimeFor(asset.name, asset.mimeType), size: asset.size ?? asset.file?.size ?? null, file: asset.file };
  if (picked.size !== null && picked.size > MAX_UPLOAD_BYTES) throw new Error(t('This file is larger than 15 MB. Choose a smaller file or a PDF.'));
  if (!types.includes(picked.mimeType) && !types.some(type => type.endsWith('/*') && picked.mimeType.startsWith(type.slice(0, -1)))) {
    throw new Error(t('This file type is not accepted here. Use a PDF or a photo.'));
  }
  return picked;
}

/** Adds the picked file to a multipart form the way each platform's networking expects. */
export function appendFile(form: FormData, field: string, picked: PickedFile) {
  if (Platform.OS === 'web' && picked.file) form.append(field, picked.file, picked.name);
  else form.append(field, { uri: picked.uri, name: picked.name, type: picked.mimeType } as unknown as Blob);
}

export const fileSize = (bytes: number | null) => bytes == null ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
