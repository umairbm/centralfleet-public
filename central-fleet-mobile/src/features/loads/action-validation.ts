import { t } from '../../i18n';
export function validCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
export function validateLoadDates(pickup: string, delivery: string, accepting: boolean) {
  if ((accepting && !validCalendarDate(pickup)) || !validCalendarDate(delivery)) throw new Error(t('Enter valid dates in YYYY-MM-DD format.'));
  if (pickup && delivery < pickup) throw new Error(t('Delivery date cannot be earlier than pickup.'));
  // The backend validates business-day rules and "today" in Toronto.
}
