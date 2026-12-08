import { locale } from '../i18n';
// Calendar values stay date-only; never convert a selected day through local time.
export function calendarMonth(year: number, month: number) {
  const start = new Date(0);
  start.setUTCFullYear(year, month, 1);
  const last = new Date(start);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const prefix = `${String(start.getUTCFullYear()).padStart(4, '0')}-${String(start.getUTCMonth() + 1).padStart(2, '0')}-`;
  return {
    title: start.toLocaleDateString(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    days: Array.from({ length: 42 }, (_, index) => {
      const day = index - start.getUTCDay() + 1;
      return day > 0 && day <= last.getUTCDate() ? prefix + String(day).padStart(2, '0') : null;
    }),
  };
}
