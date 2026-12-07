// Presentation helpers. Estimated stop dates are calendar days: never shift them through local time.

const DAY = 86_400_000;

export function calendarDay(value: string | null | undefined) {
  const day = value?.slice(0, 10) ?? '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** Today's calendar date on this device, as YYYY-MM-DD. */
export function localToday(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** "Wed, Dec 2" (adds the year when it differs from today's). */
export function formatDay(value: string | null | undefined, today = localToday()) {
  const day = calendarDay(value);
  if (!day) return null;
  const date = new Date(day + 'T00:00:00.000Z');
  return date.toLocaleDateString('en-CA', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
    ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  });
}

/** "Today", "Tomorrow", "Yesterday", or a formatted calendar day. */
export function relativeDay(value: string | null | undefined, today = localToday()) {
  const day = calendarDay(value);
  if (!day) return null;
  const difference = Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / DAY);
  if (difference === 0) return 'Today';
  if (difference === 1) return 'Tomorrow';
  if (difference === -1) return 'Yesterday';
  return formatDay(day, today);
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then a date for older events. */
export function timeAgo(iso: string, now = Date.now()) {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(time).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? '' : new Date(time).toLocaleString('en-CA', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function vehicleTitle(load: { year: string | null; make: string | null; model: string | null }) {
  return [load.year, load.make, load.model].filter(Boolean).join(' ') || 'Vehicle details pending';
}

export function place(city: string | null | undefined, province: string | null | undefined) {
  return [city, province].filter(Boolean).join(', ') || 'Location pending';
}

export function initials(name: string | null | undefined) {
  const words = (name ?? '').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : words[0]?.[1] ?? '')).toUpperCase() || 'CF';
}

export function greeting(hour = new Date().getHours()) {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export const photoCategoryLabel = (category: string) => ({ dash: 'Dashboard', damage: 'Damage', other: 'Other' }[category] ?? category);
