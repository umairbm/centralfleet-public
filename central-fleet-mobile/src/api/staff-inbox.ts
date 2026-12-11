// Staff inbox screens (admin portal plan, phase 4): the web's Exceptions centre (/admin/exceptions),
// notification centre (/admin/notifications) and text messages (/admin/messages), through the same API.
// Pure rules and shapes only, so they are unit tested.
import type { Href } from 'expo-router';
import type { Tone } from '../design/theme';
import { t } from '../i18n';


// ---------------------------------------------------------------------------------------------
// Exceptions centre

export type ExceptionFilter = 'all' | 'open' | 'critical' | 'resolved';
export type ExceptionEntity = 'all' | 'order' | 'carrier' | 'route';
export type CentreException = {
  id: string; order_id: string | null; type: string; severity: 'critical' | 'medium' | 'low' | null; description: string; status: 'open' | 'resolved' | string;
  reported_by: string; reported_at: string | null; created_at: string; resolved_at: string | null; resolution_note: string | null; resolution_action?: string | null;
  customer_id: string | null; customer_name: string | null; carrier_id: string | null;
};
export type ExceptionCentrePage = { ok: true; exceptions: CentreException[]; counts: { All: number; Open: number; Critical: number; Resolved: number } };

/** ?support=0: the phone does not need the web page's carrier, customer and order lists. */
export const exceptionsCentrePath = (filter: ExceptionFilter) => `/api/admin/exceptions?filter=${filter}&support=0`;
export const EXCEPTION_FILTERS: { value: ExceptionFilter; label: string; count: keyof ExceptionCentrePage['counts'] }[] = [
  { value: 'open', label: 'Open', count: 'Open' }, { value: 'critical', label: 'Critical', count: 'Critical' },
  { value: 'resolved', label: 'Resolved', count: 'Resolved' }, { value: 'all', label: 'All', count: 'All' },
];
/** The web's rule: carrier_* types or a carrier on the order are carrier problems, route_* are route problems. */
export function exceptionEntity(item: Pick<CentreException, 'type' | 'carrier_id'>): Exclude<ExceptionEntity, 'all'> {
  if (item.type.startsWith('carrier_') || item.carrier_id) return 'carrier';
  if (item.type.startsWith('route_')) return 'route';
  return 'order';
}
const SEVERITY_RANK: Record<string, number> = { critical: 0, medium: 1, low: 2 };
/** Web order: open first, then critical → low, then newest. */
export function sortExceptions(list: CentreException[]) {
  return [...list].sort((a, b) => {
    if (a.status !== b.status) { if (a.status === 'open') return -1; if (b.status === 'open') return 1; }
    const sev = (SEVERITY_RANK[a.severity ?? ''] ?? 3) - (SEVERITY_RANK[b.severity ?? ''] ?? 3);
    if (sev) return sev;
    return Date.parse(b.reported_at ?? b.created_at) - Date.parse(a.reported_at ?? a.created_at);
  });
}
export const entityCounts = (list: CentreException[]) => {
  const open = list.filter(item => item.status === 'open');
  return { order: open.filter(item => exceptionEntity(item) === 'order').length, carrier: open.filter(item => exceptionEntity(item) === 'carrier').length,
    route: open.filter(item => exceptionEntity(item) === 'route').length };
};

// ---------------------------------------------------------------------------------------------
// Notifications

export type NotificationCategory = 'inquiries' | 'orders' | 'customers' | 'exceptions' | 'finance';
export type StaffNotification = {
  id: string; group: string; entity_id: string; category: NotificationCategory; priority: 'critical' | 'attention' | 'warning' | 'success' | 'info';
  title: string; subtitle: string | null; detail: string | null; href: string; action_label: string; occurred_at: string; read: boolean; resolved: boolean;
};
export type NotificationFeed = { ok: true; items: StaffNotification[]; total: number; unread_total: number; unread_by_category: Record<NotificationCategory, number>; window_days: number };
export const NOTIFICATIONS_PATH = '/api/admin/notifications?limit=100';
export const NOTIFICATIONS_WRITE = '/api/admin/notifications';
export const NOTIFICATION_CATEGORIES: { value: NotificationCategory | 'all'; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'orders', label: 'Orders' }, { value: 'inquiries', label: 'Quotes' }, { value: 'exceptions', label: 'Exceptions' },
  { value: 'customers', label: 'Customers' }, { value: 'finance', label: 'Finance' },
];
export const readOneBody = (item: Pick<StaffNotification, 'id'>) => ({ action: 'read_one', key: item.id, limit: 100 });
export const readAllBody = () => ({ action: 'read_all', limit: 100 });
const PRIORITY_TONE: Record<StaffNotification['priority'], Tone> = { critical: 'danger', attention: 'warning', warning: 'warning', success: 'success', info: 'info' };
export const priorityTone = (priority: string): Tone => PRIORITY_TONE[priority as StaffNotification['priority']] ?? 'neutral';
/** Unread and still needing attention (the web's count). */
export const isUnread = (item: Pick<StaffNotification, 'read' | 'resolved'>) => !item.read && !item.resolved;

/** The app screen for a notification's web link (orders, quotes, customers, carriers); null keeps it on the web. Only known shapes. */
export function notificationTarget(href: string): Href | null {
  const match = href.match(/^\/admin\/(orders|quotes|customers|carriers)\/([A-Za-z0-9_-]{1,40})$/);
  if (!match) return null;
  const [, kind, id] = match;
  if (kind === 'orders') return { pathname: '/(workspace)/board/[id]', params: { id } };
  if (kind === 'quotes') return { pathname: '/(workspace)/staff-quotes/[id]', params: { id } };
  if (kind === 'customers') return { pathname: '/(workspace)/staff-customers/[id]', params: { id } };
  return { pathname: '/(workspace)/staff-carriers/[id]', params: { id } };
}

// ---------------------------------------------------------------------------------------------
// Text messages (RingCentral texts, archived on the server)

export type ChatFilter = 'all' | 'unread' | 'waiting' | 'customers' | 'carriers' | 'leads' | 'mine';
export const CHAT_FILTERS: { value: ChatFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'waiting', label: 'Waiting on us' }, { value: 'mine', label: 'Mine' },
  { value: 'customers', label: 'Customers' }, { value: 'carriers', label: 'Carriers' }, { value: 'leads', label: 'Leads' },
];
export type ChatRow = {
  id: number; phone: string | null; name: string | null; company: string | null; kind: 'customer' | 'carrier' | 'lead'; isGroup: boolean; participants: string[];
  optedOut: boolean; messageCount: number; lastMessageAt: string | null; lastDirection: string | null; lastPreview: string | null; lastHasMedia: boolean; unread: number;
  undeliverable: boolean; customerId: string | null; carrierId: string | null;
};
export type ChatPage = { ok: true; page: number; limit: number; total: number; conversations: (ChatRow & { id: number })[] };
export type ChatMessage = {
  id: number; direction: 'inbound' | 'outbound' | string; body: string; sentAt: string; status: string | null; sentBy: string | null; media: { contentType: string | null; url: string | null }[];
};
export type ChatThread = {
  ok: true;
  conversation: {
    id: number; phone: string | null; name: string | null; company: string | null; isGroup: boolean; participants: string[]; customerId: string | null; carrierId: string | null;
    optedOut: boolean; neverContact?: boolean; undeliverable: boolean; messageCount: number;
  };
  messages: ChatMessage[];
};
export const CHAT_PAGE = 25;
export const chatListPath = (page: number, filter: ChatFilter, search: string) => `/api/admin/sms/conversations?${new URLSearchParams({
  page: String(page), limit: String(CHAT_PAGE), filter, ...(search.trim() ? { search: search.trim().slice(0, 100) } : {}),
})}`;
const chatId = (id: number) => { if (!Number.isInteger(id) || id <= 0) throw new Error(t('This conversation cannot be opened.')); return id; };
export const chatPath = (id: number) => `/api/admin/sms/conversations/${chatId(id)}`;
export const chatReplyPath = (id: number) => `/api/admin/sms/conversations/${chatId(id)}/reply`;
export const SMS_UNREAD_PATH = '/api/admin/sms/unread';
/** Only the server's own archived media path, never another address. */
export const isChatMediaPath = (url: string | null): url is string => Boolean(url && /^\/api\/admin\/sms\/media\/[0-9A-Za-z-]+\.[a-z0-9]+$/.test(url));
export const chatTitle = (chat: Pick<ChatRow, 'name' | 'company' | 'phone' | 'isGroup' | 'participants'>) =>
  chat.name || chat.company || (chat.isGroup ? t('Group of {0}', [chat.participants.length]) : chat.phone) || t('Unknown number');
export const SMS_MAX = 1000;
/** Reply body; the server refuses it if a text came in after the newest one the screen showed (409 new_messages). */
export const replyBody = (text: string, lastSeenMessageId: number | null) => ({ text: text.trim(), ...(lastSeenMessageId ? { lastSeenMessageId } : {}) });
export function replyProblem(text: string): string | null {
  if (!text.trim()) return t('Write the text first.');
  if (text.trim().length > SMS_MAX) return t('Keep it under {0} characters.', [SMS_MAX]);
  return null;
}
/** The newest message id in a thread (for the reply guard). */
export const lastMessageId = (messages: Pick<ChatMessage, 'id'>[]) => messages.length ? Math.max(...messages.map(m => m.id)) : null;
export const kindLabel = (kind: string) => kind === 'customer' ? t('Customer') : kind === 'carrier' ? t('Carrier') : t('Lead');
