// Synthetic exceptions, notifications and texts for the staff demo. No real person, number or message.
import type { CentreException, ChatFilter, ChatPage, ChatThread, ExceptionCentrePage, ExceptionFilter, NotificationFeed } from '../../api/staff-inbox';

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const exceptions: CentreException[] = [
  { id: 'DEMO-EXC-3', order_id: 'DEMO-3052', type: 'carrier_no_show', severity: 'critical', description: 'Sample: carrier did not arrive for pickup.', status: 'open', reported_by: 'admin',
    reported_at: ago(3), created_at: ago(3), resolved_at: null, resolution_note: null, customer_id: 'DEMO-CUST-1', customer_name: 'Maple Auto Group · Demo', carrier_id: 'DEMO-C2' },
  { id: 'DEMO-EXC-2', order_id: 'DEMO-3049', type: 'pickup_delayed', severity: 'medium', description: 'Sample: lot closed early, pickup moved to tomorrow.', status: 'open', reported_by: 'carrier',
    reported_at: ago(20), created_at: ago(20), resolved_at: null, resolution_note: null, customer_id: 'DEMO-CUST-2', customer_name: 'Lakeshore Motors · Demo', carrier_id: null },
  { id: 'DEMO-EXC-1', order_id: 'DEMO-3040', type: 'vehicle_damaged', severity: 'critical', description: 'Sample: scratch on the rear bumper.', status: 'resolved', reported_by: 'customer',
    reported_at: ago(24 * 5), created_at: ago(24 * 5), resolved_at: ago(24 * 4), resolution_note: 'Sample: photos show the scratch was there at pickup.', customer_id: 'DEMO-CUST-1',
    customer_name: 'Maple Auto Group · Demo', carrier_id: null },
];
export function demoExceptionsCentre(filter: ExceptionFilter): ExceptionCentrePage {
  const keep = exceptions.filter(e => filter === 'all' || (filter === 'resolved' ? e.status === 'resolved' : e.status === 'open' && (filter === 'open' || e.severity === 'critical')));
  return { ok: true, exceptions: keep, counts: { All: 3, Open: 2, Critical: 1, Resolved: 1 } };
}

export const demoNotifications = (): NotificationFeed => ({
  ok: true, total: 4, unread_total: 2, window_days: 30, unread_by_category: { inquiries: 1, orders: 1, customers: 0, exceptions: 0, finance: 0 },
  items: [
    { id: 'new_inquiries:DEMO-Q1', group: 'new_inquiries', entity_id: 'DEMO-Q1', category: 'inquiries', priority: 'attention', title: 'New quote request (sample)',
      subtitle: 'Maple Auto Group · Demo', detail: 'Toronto → Montréal · 2 vehicles', href: '/admin/quotes/DEMO-Q1', action_label: 'Open quote', occurred_at: ago(1), read: false, resolved: false },
    { id: 'needs_carrier:DEMO-3053', group: 'needs_carrier', entity_id: 'DEMO-3053', category: 'orders', priority: 'warning', title: 'Order needs a carrier (sample)',
      subtitle: 'Lakeshore Motors · Demo', detail: 'Ottawa → Toronto', href: '/admin/orders/DEMO-3053', action_label: 'Assign carrier', occurred_at: ago(4), read: false, resolved: false },
    { id: 'order_delivered:DEMO-3051', group: 'order_delivered', entity_id: 'DEMO-3051', category: 'orders', priority: 'success', title: 'Delivered (sample)',
      subtitle: 'Maple Auto Group · Demo', detail: '2023 Toyota RAV4', href: '/admin/orders/DEMO-3051', action_label: 'Open order', occurred_at: ago(26), read: true, resolved: false },
    { id: 'invoice_paid:DEMO-INV-1', group: 'invoice_paid', entity_id: 'DEMO-INV-1', category: 'finance', priority: 'success', title: 'Invoice paid (sample)',
      subtitle: 'Maple Auto Group · Demo', detail: '$446.35', href: '/admin/finance', action_label: 'Open finance', occurred_at: ago(50), read: true, resolved: false },
  ],
});

const chats: ChatPage['conversations'] = [
  { id: 1, phone: '+14165550120', name: 'Jordan Demo', company: 'Maple Auto Group · Demo', kind: 'customer', isGroup: false, participants: [], optedOut: false, messageCount: 4,
    lastMessageAt: ago(0.5), lastDirection: 'inbound', lastPreview: 'Sample: is the CR-V still coming today?', lastHasMedia: false, unread: 1, undeliverable: false, customerId: 'DEMO-CUST-1', carrierId: null },
  { id: 2, phone: '+16135550121', name: 'Sam Demo', company: 'Northern Haul · Demo', kind: 'carrier', isGroup: false, participants: [], optedOut: false, messageCount: 6,
    lastMessageAt: ago(5), lastDirection: 'outbound', lastPreview: 'Sample: thanks, see you at 9.', lastHasMedia: false, unread: 0, undeliverable: false, customerId: null, carrierId: 'DEMO-C2' },
];
export function demoChats(filter: ChatFilter, search: string): ChatPage {
  const q = search.trim().toLowerCase();
  const rows = chats.filter(c => (filter === 'all' || filter === 'mine' || (filter === 'unread' || filter === 'waiting' ? c.unread > 0 : filter === 'customers' ? c.kind === 'customer' : filter === 'carriers' ? c.kind === 'carrier' : c.kind === 'lead'))
    && (!q || [c.name, c.company, c.lastPreview].some(v => v?.toLowerCase().includes(q))));
  return { ok: true, page: 1, limit: 25, total: rows.length, conversations: rows };
}
export function demoChat(id: number): ChatThread {
  const c = chats.find(item => item.id === id) ?? chats[0];
  return {
    ok: true,
    conversation: { id: c.id, phone: c.phone, name: c.name, company: c.company, isGroup: false, participants: [], customerId: c.customerId, carrierId: c.carrierId, optedOut: false, undeliverable: false, messageCount: 3 },
    messages: [
      { id: 11, direction: 'outbound', body: 'Sample: your CR-V was picked up this morning.', sentAt: ago(6), status: 'Delivered', sentBy: 'Taylor Demo', media: [] },
      { id: 12, direction: 'inbound', body: 'Sample: great, thank you!', sentAt: ago(5.5), status: 'Received', sentBy: null, media: [] },
      { id: 13, direction: 'inbound', body: c.lastPreview ?? 'Sample message', sentAt: c.lastMessageAt ?? ago(1), status: 'Received', sentBy: null, media: [] },
    ],
  };
}
