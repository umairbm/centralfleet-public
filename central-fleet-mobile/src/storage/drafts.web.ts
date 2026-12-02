import { draftKey, parseDraft, type DraftTarget, type InspectionDraft } from '../features/loads/draft-model';

// Browser preview: drafts live only for this tab (sessionStorage), matching the in-memory web session.
// Blob photo URLs do not survive a reload, so an unsent web photo is dropped on restore.
const prefix = 'centralfleet.draft.';
const store = () => (typeof window !== 'undefined' ? window.sessionStorage : null);

export const draftStorage = {
  async read(target: DraftTarget) {
    const raw = store()?.getItem(prefix + draftKey(target));
    if (!raw) return null;
    const draft = parseDraft(raw, target);
    if (!draft) { store()?.removeItem(prefix + draftKey(target)); return null; }
    if (draft.pendingPhoto?.uri.startsWith('blob:')) draft.pendingPhoto = null;
    return draft;
  },
  async write(draft: InspectionDraft) { store()?.setItem(prefix + draftKey(draft), JSON.stringify(draft)); return draft; },
  async remove(target: DraftTarget) { store()?.removeItem(prefix + draftKey(target)); },
  async count() { const storage = store(); return storage ? Object.keys(storage).filter(key => key.startsWith(prefix)).length : 0; },
  async clearAll() { const storage = store(); if (storage) for (const key of Object.keys(storage)) if (key.startsWith(prefix)) storage.removeItem(key); },
};
