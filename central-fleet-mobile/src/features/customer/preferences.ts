// The customer's portal preferences (GET/PATCH /api/portal/preferences), as on the web profile page:
// which emails/texts they get per event, booking defaults that pre-fill Request transport, and the
// language of Central Fleet emails. Pure rules here; the screen is src/app/(workspace)/settings.tsx.
import type { Organization } from '../../api/customer';
import type { SavedLocation } from './booking';

export type NotificationEvent = 'quote_ready' | 'order_picked_up' | 'order_delivered' | 'invoice_sent' | 'payment_due';
export type NotificationPrefs = Record<NotificationEvent, { email: boolean; sms: boolean }>;
export type BookingDefaults = { default_organization_id: string | null; default_pickup_location_id: string | null; default_delivery_location_id: string | null };
export type CustomerPreferences = {
  ok: true; booking_defaults: BookingDefaults; notification_prefs: NotificationPrefs;
  account_preferences: { timezone: string; date_format: string; language: 'en' | 'fr' };
};

/** The web's notification rows, in its order. */
export const NOTIFICATION_EVENTS: { value: NotificationEvent; label: string }[] = [
  { value: 'quote_ready', label: 'Quotes and order confirmations' }, { value: 'order_picked_up', label: 'Order picked up' },
  { value: 'order_delivered', label: 'Order delivered' }, { value: 'invoice_sent', label: 'Invoice sent' }, { value: 'payment_due', label: 'Payment due' },
];

/** The body that changes one switch: the server merges per event, so only that event is sent (as the web does). */
export function notificationChange(prefs: NotificationPrefs, event: NotificationEvent, channel: 'email' | 'sms', on: boolean) {
  const next = { ...prefs, [event]: { ...prefs[event], [channel]: on } };
  return { next, body: { notification_prefs: { [event]: next[event] } } };
}

/**
 * Booking defaults after choosing a default dealership: its saved addresses differ, so the default
 * pickup and delivery addresses are cleared (the server refuses an address of another dealership).
 */
export function defaultsForDealership(current: BookingDefaults, organizationId: string | null): BookingDefaults {
  if (current.default_organization_id === organizationId) return current;
  return { default_organization_id: organizationId, default_pickup_location_id: null, default_delivery_location_id: null };
}

/** The dealership Request transport starts with: the default one when this login can still book for it. */
export function prefillDealership(defaults: BookingDefaults | undefined, organizations: Organization[]) {
  const id = defaults?.default_organization_id;
  return id && organizations.some(org => org.id === id) ? id : null;
}
/** The saved addresses Request transport fills in, when they belong to the dealership being booked for. */
export function prefillStops(defaults: BookingDefaults | undefined, organizationId: string, locations: SavedLocation[]) {
  const pick = (id: string | null | undefined) => id ? locations.find(location => location.id === id && location.organization_id === organizationId) ?? null : null;
  return { pickup: pick(defaults?.default_pickup_location_id), delivery: pick(defaults?.default_delivery_location_id) };
}

/** Sample preferences for the demo. */
export const demoPreferences = (): CustomerPreferences => ({
  ok: true,
  booking_defaults: { default_organization_id: 'DEMO-DEALER', default_pickup_location_id: 'L1', default_delivery_location_id: null },
  notification_prefs: {
    quote_ready: { email: true, sms: false }, order_picked_up: { email: true, sms: true }, order_delivered: { email: true, sms: true },
    invoice_sent: { email: true, sms: false }, payment_due: { email: true, sms: false },
  },
  account_preferences: { timezone: 'America/Toronto', date_format: 'mdy_text', language: 'en' },
});
