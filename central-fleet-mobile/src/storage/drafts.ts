import { Directory, File, Paths } from 'expo-file-system';
import { draftKey, parseDraft, type DraftTarget, type InspectionDraft } from '../features/loads/draft-model';

// App-private documents folder (not cache): drafts must survive OS cache purges and restarts.
const root = () => new Directory(Paths.document, 'inspection-drafts');
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T> | T): Promise<T> {
  const next = queue.then(task);
  queue = next.catch(() => {});
  return next;
}
function ensureRoot() { const directory = root(); if (!directory.exists) directory.create({ intermediates: true }); return directory; }
const draftFile = (key: string) => new File(root(), key + '.json');
function removePhotos(key: string, keep?: string) {
  const directory = root();
  if (!directory.exists) return;
  for (const entry of directory.list()) {
    if (entry instanceof File && entry.name.startsWith(key + '-photo-') && entry.uri !== keep) entry.delete();
  }
}

export const draftStorage = {
  read: (target: DraftTarget) => serial(async () => {
    const file = draftFile(draftKey(target));
    if (!file.exists) return null;
    const draft = parseDraft(await file.text(), target);
    if (!draft) { file.delete(); removePhotos(draftKey(target)); return null; }
    if (draft.pendingPhoto && !new File(draft.pendingPhoto.uri).exists) draft.pendingPhoto = null;
    return draft;
  }),
  /** Returns the stored draft; an unsent photo is copied into draft storage so the OS cannot purge it. */
  write: (draft: InspectionDraft) => serial(async () => {
    const key = draftKey(draft);
    const directory = ensureRoot();
    let stored = draft;
    if (draft.pendingPhoto) {
      const copy = new File(directory, `${key}-photo-${draft.pendingPhoto.uploadId}.jpg`);
      if (!copy.exists) await new File(draft.pendingPhoto.uri).copy(copy);
      stored = { ...draft, pendingPhoto: { ...draft.pendingPhoto, uri: copy.uri } };
    }
    removePhotos(key, stored.pendingPhoto?.uri);
    const file = draftFile(key);
    if (!file.exists) file.create();
    file.write(JSON.stringify(stored));
    return stored;
  }),
  remove: (target: DraftTarget) => serial(() => {
    const key = draftKey(target); const file = draftFile(key);
    if (file.exists) file.delete();
    removePhotos(key);
  }),
  count: () => serial(() => { const directory = root(); return directory.exists ? directory.list().filter(entry => entry instanceof File && entry.name.endsWith('.json')).length : 0; }),
  /** Explicit sign-out removes every draft (they can include receiver names and signatures). */
  clearAll: () => serial(() => { const directory = root(); if (directory.exists) directory.delete(); }),
};
