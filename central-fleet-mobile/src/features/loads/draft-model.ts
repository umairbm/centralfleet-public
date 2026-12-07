// Inspection drafts keep unsent stop reports on this device across restarts. They hold no tokens.
export type Phase = 'pickup' | 'delivery';
export type PhotoCategory = 'dash' | 'damage' | 'other';
export type DraftPhoto = { uri: string; uploadId: string; category: PhotoCategory };
/** A confirmation that was (or is about to be) sent. Kept so its receipt can be checked after a restart. */
export type DraftCompletion = { operationId: string; body: Record<string, unknown>; version: string };
export type InspectionDraft = {
  v: 1; scope: string; loadId: string; phase: Phase; savedAt: string;
  parked: boolean; noDamage: boolean | null; odometer: string; unit: 'km' | 'mi' | null; unreadable: boolean;
  receiver: string; signature: string | null; unavailable: boolean; reason: string; tag: string; excluded: number[];
  pendingPhoto: DraftPhoto | null; pendingCompletion: DraftCompletion | null;
};
export type DraftTarget = { scope: string; loadId: string; phase: Phase };

export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Filesystem-safe and collision-resistant: readable prefix plus a hash of the exact identity. */
export function draftKey({ scope, loadId, phase }: DraftTarget) {
  const identity = JSON.stringify([scope, loadId, phase]);
  let hash = 5381;
  for (let index = 0; index < identity.length; index++) hash = ((hash * 33) ^ identity.charCodeAt(index)) >>> 0;
  return `${phase}-${loadId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40)}-${hash.toString(16)}`;
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isBool = (value: unknown): value is boolean => typeof value === 'boolean';

function photo(value: unknown): DraftPhoto | null {
  const item = value as DraftPhoto | null;
  return item && isString(item.uri) && UUID.test(item.uploadId) && ['dash', 'damage', 'other'].includes(item.category) ? { uri: item.uri, uploadId: item.uploadId, category: item.category } : null;
}
function completion(value: unknown): DraftCompletion | null {
  const item = value as DraftCompletion | null;
  return item && UUID.test(item.operationId) && isString(item.version) && item.body && typeof item.body === 'object' && !Array.isArray(item.body) ? item : null;
}

/** Returns null for anything malformed, expired, or belonging to another account, load or stop. */
export function parseDraft(raw: string, target: DraftTarget, now = Date.now()): InspectionDraft | null {
  let value: Partial<InspectionDraft>;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || value.v !== 1 || value.scope !== target.scope || value.loadId !== target.loadId || value.phase !== target.phase) return null;
  const saved = Date.parse(value.savedAt ?? '');
  if (Number.isNaN(saved) || now - saved > DRAFT_MAX_AGE_MS || saved - now > 60_000) return null;
  if (![value.odometer, value.receiver, value.reason, value.tag].every(isString)) return null;
  if (![value.parked, value.unreadable, value.unavailable].every(isBool)) return null;
  if (!(value.noDamage === null || isBool(value.noDamage)) || !(value.unit === null || value.unit === 'km' || value.unit === 'mi')) return null;
  if (!(value.signature === null || (isString(value.signature) && value.signature.startsWith('data:image/png;base64,')))) return null;
  if (!Array.isArray(value.excluded) || !value.excluded.every(id => Number.isInteger(id))) return null;
  return {
    v: 1, scope: target.scope, loadId: target.loadId, phase: target.phase, savedAt: value.savedAt!,
    parked: value.parked!, noDamage: value.noDamage!, odometer: value.odometer!.slice(0, 12), unit: value.unit!, unreadable: value.unreadable!,
    receiver: value.receiver!.slice(0, 150), signature: value.signature!, unavailable: value.unavailable!, reason: value.reason!.slice(0, 500),
    tag: value.tag!.slice(0, 40), excluded: value.excluded!.slice(0, 100),
    pendingPhoto: photo(value.pendingPhoto), pendingCompletion: completion(value.pendingCompletion),
  };
}

/** Nothing worth restoring: don't keep a file for a form the driver only opened. */
export function isEmptyDraft(draft: InspectionDraft) {
  return !draft.parked && draft.noDamage === null && !draft.odometer.trim() && !draft.unreadable && !draft.receiver.trim() && !draft.signature &&
    !draft.unavailable && !draft.reason.trim() && !draft.tag.trim() && !draft.excluded.length && !draft.pendingPhoto && !draft.pendingCompletion;
}
