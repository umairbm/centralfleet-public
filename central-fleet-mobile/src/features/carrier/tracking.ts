// Pure rules for showing tracking health. Standards come from the server (tracking-tag-standards.ts).
import type { LiveTracking, TagStandards } from '../../api/carrier';
import type { Tone } from '../../design/theme';

import { t } from '../../i18n';
export const DEFAULT_STANDARDS: TagStandards = { min_battery_percent: 30, max_ping_age_minutes: 120 };

/** Whole minutes since a position, or null when unknown or in the future (clock skew). */
export function minutesSince(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now - at) / 60_000));
}
export function ageLabel(minutes: number | null) {
  if (minutes === null) return t('No position yet');
  if (minutes < 1) return t('Just now');
  if (minutes < 60) return t('{0} min ago', [minutes]);
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h ago` : t('{0} days ago', [Math.floor(hours / 24)]);
}

export type Health = { tone: Tone; title: string; message: string };
export function trackingHealth(data: Pick<LiveTracking, 'active' | 'configured' | 'device' | 'tag' | 'error'>, standards = DEFAULT_STANDARDS, now = Date.now()): Health {
  if (!data.configured) return { tone: 'neutral', title: t('Tag service not connected'), message: t('Positions cannot be read on this server yet. The load itself is not affected.') };
  if (!data.active) return data.tag
    ? { tone: 'neutral', title: t('Tracking paused'), message: t('Tag {0} is still on this vehicle. Resume when you are moving again.', [data.tag.code]) }
    : { tone: 'neutral', title: t('Tracking not started'), message: t('Attach a tag from your inventory to share this vehicle’s position with Central Fleet.') };
  const age = minutesSince(data.device?.loc_time_iso, now);
  const battery = data.device?.battery_percent ?? null;
  if (age === null) return { tone: 'info', title: t('Waiting for the first position'), message: t('A new tag can take a few minutes to report. Keep it on the dashboard with a clear view of the sky.') };
  if (age > standards.max_ping_age_minutes) return { tone: 'warning', title: t('Position is out of date'), message: t('The tag last reported {0}. Check it is switched on and not under metal.', [ageLabel(age)]) };
  if (battery !== null && battery < standards.min_battery_percent) return { tone: 'warning', title: t('Tag battery is low'), message: `${battery}% left. Charge or swap the tag at your next stop.` };
  return { tone: 'success', title: t('Tracking live'), message: battery !== null ? t('Last position {0} · battery {1}%.', [ageLabel(age), battery]) : t('Last position {0}.', [ageLabel(age)]) };
}

export const batteryTone = (percent: number | null, standards = DEFAULT_STANDARDS): Tone =>
  percent === null ? 'neutral' : percent < standards.min_battery_percent ? 'danger' : percent < standards.min_battery_percent + 20 ? 'warning' : 'success';

/** The same facts for the dealership (no tag or battery advice; that is the carrier's job). Web: PortalOrderTrackingSection. */
export function customerTrackingHealth(data: Pick<LiveTracking, 'live_tracking_enabled' | 'active' | 'configured' | 'device'> & { order: { status: string } },
  standards = DEFAULT_STANDARDS, now = Date.now()): Health {
  if (data.order.status === 'delivered') return { tone: 'success', title: t('Trip complete'), message: t('The vehicle was delivered. The route it took is shown below when it was tracked.') };
  if (!data.live_tracking_enabled) return { tone: 'neutral', title: t('Live tracking is not on for this order'), message: t('You will see the pickup and delivery updates on the order.') };
  if (!data.configured) return { tone: 'neutral', title: t('Position not available right now'), message: t('The tracking service is not connected. The order itself is not affected.') };
  if (!data.active || !data.device) return { tone: 'info', title: t('Tracking starts soon'), message: t('The position appears once the driver attaches the tracker at pickup.') };
  const age = minutesSince(data.device.loc_time_iso, now);
  if (age === null) return { tone: 'info', title: t('Waiting for the first position'), message: t('The tracker can take a few minutes to report.') };
  if (age > standards.max_ping_age_minutes) return { tone: 'warning', title: t('Position delayed'), message: t('Last position {0}. The vehicle may be out of coverage; we are following up.', [ageLabel(age)]) };
  return { tone: 'success', title: t('On the way'), message: t('Last position {0}.', [ageLabel(age)]) };
}
