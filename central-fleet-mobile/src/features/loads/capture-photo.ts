import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { t } from '../../i18n';
export type LocalPhoto = { uri: string; file?: File; uploadId: string };
export async function capturePhoto(camera: boolean) {
  if (camera && Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error(t('Camera access was denied. Enable it in device settings or choose an existing photo.'));
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 0.85, exif: false };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const context = ImageManipulator.manipulate(asset.uri);
  if (Math.max(asset.width, asset.height) > 1600) context.resize(asset.width > asset.height ? { width: 1600 } : { height: 1600 });
  const rendered = await context.renderAsync(); const normalized = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  return normalized.uri;
}
export async function photoForm(uri: string, uploadId: string, phase: string, category: string) {
  const form = new FormData(); form.append('phase', phase); form.append('category', category); form.append('upload_id', uploadId);
  if (Platform.OS === 'web') {
    const response = await fetch(uri); const blob = await response.blob();
    if (blob.size > 10 * 1024 * 1024) throw new Error(t('Photo is too large. Choose a smaller photo.'));
    form.append('file', blob, 'evidence.jpg');
  } else {
    // React Native's multipart transport consumes local URI parts directly.
    form.append('file', { uri, name: 'evidence.jpg', type: 'image/jpeg' } as unknown as Blob);
  }
  return form;
}
