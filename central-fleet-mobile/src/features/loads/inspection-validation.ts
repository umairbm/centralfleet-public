import { locale, t } from '../../i18n';
export function inspectionOdometer(raw: string, unreadable: boolean, pickup: boolean, minimum?: number | null): number | null {
  if (unreadable || (!pickup && !raw.trim())) return null;
  const digits = raw.replace(/[ ,]/g, '');
  if (!/^\d+$/.test(digits) || Number(digits) >= 2_000_000) throw new Error(t('Enter a whole-number odometer below 2,000,000, or mark it unreadable.'));
  const value = Number(digits);
  // Odometers do not run backwards: a lower delivery reading is almost always a typo.
  if (minimum != null && value < minimum) throw new Error(t('The delivery odometer is lower than the pickup reading ({0}). Check it, or mark it unreadable.', [minimum.toLocaleString(locale())]));
  return value;
}

export type ReportState = {
  phase: 'pickup' | 'delivery'; parked: boolean; noDamage: boolean | null; categories: string[];
  odometer: string; unreadable: boolean; trackingRequired: boolean; tag: string;
  receiver: string; signature: boolean; unavailable: boolean; reason: string;
};
export type Requirement = { key: string; label: string; met: boolean };

/** Everything the server requires before a stop can be confirmed, in screen order. */
export function reportRequirements(state: ReportState): Requirement[] {
  const pickup = state.phase === 'pickup';
  const items: Requirement[] = [{ key: 'parked', label: t('Parked and ready'), met: state.parked }];
  if (pickup) {
    items.push({ key: 'odometer', label: t('Odometer entered or marked unreadable'), met: state.unreadable || state.odometer.trim() !== '' });
    items.push({ key: 'dash', label: t('Dashboard photo saved'), met: state.categories.includes('dash') });
  }
  items.push({ key: 'condition', label: t('Vehicle condition answered'), met: state.noDamage !== null });
  if (state.noDamage === false) items.push({ key: 'damage', label: t('At least one damage photo included'), met: state.categories.includes('damage') });
  if (state.noDamage === true && state.categories.includes('damage')) items.push({ key: 'damage-excluded', label: t('Damage photos excluded, or condition changed to damage present'), met: false });
  if (pickup && state.trackingRequired) items.push({ key: 'tag', label: t('Tracking tag entered'), met: state.tag.trim().length > 0 });
  if (!pickup) items.push(state.unavailable
    ? { key: 'receipt', label: t('Reason the receiver is unavailable (5+ characters)'), met: state.reason.trim().length >= 5 }
    : { key: 'receipt', label: t('Receiver name and signature'), met: state.receiver.trim().length >= 2 && state.signature });
  return items;
}
