// Synthetic customers for the staff demo. No real business, person, address or number.
import type { CustomerEvent, CustomerListPage, CustomerProfileResponse, CustomerType, StaffCustomerRow } from '../../api/staff-customers';

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const day = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return date.toISOString(); };

const rows: StaffCustomerRow[] = [
  { id: 'DEMO-CUST-1', company_name: 'Maple Auto Group · Demo', customer_type: 'dealership', status: 'active', contact_name: 'Jordan Demo', contact_email: 'jordan.demo@example.invalid', contact_phone: '4165550110',
    credit_status: 'good', payment_terms: 'net_30', primary_address: { city: 'Toronto', province_state: 'ON' }, stats: { orders_count: 42, quotes_count: 9, total_spend: 19_530, last_order_at: ago(20) } },
  { id: 'DEMO-CUST-2', company_name: 'Lakeshore Motors · Demo', customer_type: 'dealership', status: 'active', contact_name: 'Riley Demo', contact_email: 'riley.demo@example.invalid', contact_phone: '6135550111',
    credit_status: 'on_hold', payment_terms: 'net_15', primary_address: { city: 'Ottawa', province_state: 'ON' }, stats: { orders_count: 17, quotes_count: 4, total_spend: 7_905, last_order_at: ago(24 * 12) } },
  { id: 'DEMO-CUST-3', company_name: 'Capital City Cars · Demo', customer_type: 'fleet', status: 'active', contact_name: 'Morgan Demo', contact_email: 'morgan.demo@example.invalid', contact_phone: null,
    credit_status: 'good', payment_terms: 'upon_delivery', primary_address: { city: 'Montréal', province_state: 'QC' }, stats: { orders_count: 3, quotes_count: 2, total_spend: 1_395, last_order_at: ago(24 * 95) } },
];

export function demoCustomerPage(q: string, type: CustomerType | 'all'): CustomerListPage {
  const needle = q.trim().toLowerCase();
  const customers = rows.filter(c => (type === 'all' || c.customer_type === type) && (!needle || [c.id, c.company_name, c.contact_name, c.contact_email, c.primary_address?.city].some(v => v?.toLowerCase().includes(needle))));
  return { ok: true, customers, page: 1, limit: 25, total: customers.length };
}

export function demoCustomerProfile(id: string): CustomerProfileResponse {
  const c = rows.find(item => item.id === id) ?? rows[0];
  const onHold = c.credit_status === 'on_hold';
  return {
    ok: true,
    customer: {
      id: c.id, company_name: c.company_name, customer_type: c.customer_type, status: c.status, contact_name: c.contact_name, contact_email: c.contact_email, contact_phone: c.contact_phone,
      billing_email: 'billing.demo@example.invalid', portal_access: true, payment_terms: c.payment_terms, credit_status: c.credit_status, notes_text: 'Sample: receiving closes at 5 pm.',
      created_at: ago(24 * 400), billing_cycle: null,
      contacts: [
        { id: 1, name: c.contact_name, role: 'gm', email: c.contact_email, phone: c.contact_phone, portal_access: true, is_primary: true, language: 'en' },
        { id: 2, name: 'Accounts · Demo', role: 'billing', email: 'billing.demo@example.invalid', phone: null, portal_access: false, is_primary: false, language: 'fr' },
      ],
      locations: [
        { id: 'DEMO-LOC-1', name: 'Main lot', address: '100 Example Avenue', city: c.primary_address?.city ?? 'Toronto', province: c.primary_address?.province_state ?? 'ON', postal_code: 'A1A 1A1',
          contact_name: c.contact_name, contact_phone: c.contact_phone, is_default: true },
        { id: 'DEMO-LOC-2', name: 'Overflow lot', address: '300 Sample Road', city: 'Mississauga', province: 'ON', postal_code: 'B2B 2B2', contact_name: null, contact_phone: null, is_default: false },
      ],
      orders: [
        { id: 'DEMO-3052', vin: null, year: '2024', make: 'Honda', model: 'CR-V', status: 'in_transit', pickup_city: 'Toronto', delivery_city: 'Montréal', created_at: ago(20), customer_price: 465 },
        { id: 'DEMO-3051', vin: null, year: '2023', make: 'Toyota', model: 'RAV4', status: 'delivered', pickup_city: 'Toronto', delivery_city: 'Ottawa', created_at: ago(24 * 6), customer_price: 395 },
      ],
      invoices: [
        { id: 'DEMO-INV-2', amount: 465, total_due: 525.45, status: onHold ? 'overdue' : 'sent', due_date: day(onHold ? -9 : 21), created_at: ago(24 * 9) },
        { id: 'DEMO-INV-1', amount: 395, total_due: 446.35, status: 'paid', due_date: day(-20), created_at: ago(24 * 50) },
      ],
      notes: [{ id: 'DEMO-CN1', content: 'Sample note: send invoices to the accounts contact.', author: 'Taylor Demo', created_at: ago(48), pinned: false }],
      quotes_count: c.stats.quotes_count,
      order_stats: { orders_count: c.stats.orders_count, active_orders_count: 1, avg_order_value: c.stats.orders_count ? c.stats.total_spend / c.stats.orders_count : 0 },
    },
    account_summary: {
      totalOrders: c.stats.orders_count, activeOrders: 1, revenue: c.stats.total_spend, avgOrder: c.stats.orders_count ? c.stats.total_spend / c.stats.orders_count : null,
      openInquiries: 1, totalInquiries: c.stats.quotes_count, outstanding: 525.45, outstandingCount: 1, pastDueAmount: onHold ? 525.45 : 0, pastDueCount: onHold ? 1 : 0,
      lastOrderAt: c.stats.last_order_at, lastPaymentAt: ago(24 * 18),
    },
  };
}
export const demoCustomerActivity = (): CustomerEvent[] => [
  { id: 'DEMO-CA2', actor_name: 'Customer', description: 'Booked DEMO-3052 (sample)', created_at: ago(20) },
  { id: 'DEMO-CA1', actor_name: 'Taylor Demo', description: 'Invoice DEMO-INV-2 sent (sample)', created_at: ago(24 * 9) },
];
