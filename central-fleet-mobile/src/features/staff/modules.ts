// The staff hub under More: every web admin module a staff member may open, by the web's own page
// permissions (ROUTE_PERMISSIONS in the web's src/lib/permissions.ts). A module is either built in the
// app (`app`, a screen) or still on the web admin (`web`, opened in the browser). As each phase of
// docs/ADMIN-PORTAL-PARITY-PLAN.md lands, its module gets an `app` screen; the list itself stays.
// Orders and Carriers are tabs, so they are not listed here. The server enforces every permission;
// this list only hides what a person cannot open.
import type { Href } from 'expo-router';
import type { IconName } from '../../components/ui';

import { t } from '../../i18n';

export type StaffModuleGroup = 'operations' | 'accounts' | 'money' | 'insights';
export type StaffModule = {
  key: string; group: StaffModuleGroup; icon: IconName; title: string; subtitle: string;
  /** Any one of these web permissions opens the module (the web page rule). Empty: every staff member. */
  any: string[];
  /** The web admin page, always kept so the app can offer "Open on the web" too. */
  web: `/admin${string}`;
  /** The app screen, once the module is built in the app. */
  app?: Href;
};

/** In the order shown. Titles and subtitles are translated when the list is built. */
export function allStaffModules(): StaffModule[] {
  return [
    { key: 'quotes', group: 'operations', icon: 'pricetag-outline', title: t('Quotes'), subtitle: t('Price requests, carrier rates, send and convert'), any: ['inquiries.view'], web: '/admin/quotes', app: '/(workspace)/(tabs)/staff-quotes' },
    { key: 'exceptions', group: 'operations', icon: 'warning-outline', title: t('Exceptions'), subtitle: t('Every open problem on orders, carriers and routes'), any: ['orders.view'], web: '/admin/exceptions', app: '/(workspace)/staff-exceptions' },
    { key: 'price-finder', group: 'operations', icon: 'calculator-outline', title: t('Price finder'), subtitle: t('What a lane costs and what carriers charge'), any: ['routes.view'], web: '/admin/price-finder' },
    { key: 'messages', group: 'operations', icon: 'chatbubbles-outline', title: t('Text messages'), subtitle: t('Conversations with customers and carriers'), any: ['dashboard.view'], web: '/admin/messages', app: '/(workspace)/staff-messages' },
    { key: 'notifications', group: 'operations', icon: 'notifications-outline', title: t('Notifications'), subtitle: t('What needs your attention'), any: [], web: '/admin/notifications', app: '/(workspace)/staff-notifications' },
    { key: 'customers', group: 'accounts', icon: 'business-outline', title: t('Customers'), subtitle: t('Dealerships, contacts, invoices and statements'), any: ['customers.view'], web: '/admin/customers', app: '/(workspace)/staff-customers' },
    { key: 'finance', group: 'money', icon: 'cash-outline', title: t('Finance'), subtitle: t('Invoices, purchase orders, what is owed and paid'), any: ['finance.view'], web: '/admin/finance' },
    { key: 'expenses', group: 'money', icon: 'receipt-outline', title: t('Expenses'), subtitle: t('Your expense reports and receipts'), any: ['expenses.view'], web: '/admin/expenses' },
    { key: 'expense-approvals', group: 'money', icon: 'checkmark-done-outline', title: t('Expense approvals'), subtitle: t('Review and reimburse expense reports'), any: ['expenses.review'], web: '/admin/expenses/approvals' },
    { key: 'dashboard', group: 'insights', icon: 'speedometer-outline', title: t('Dashboard'), subtitle: t('Orders and revenue today and this week'), any: ['dashboard.view'], web: '/admin' },
    { key: 'my-numbers', group: 'insights', icon: 'trending-up-outline', title: t('My numbers'), subtitle: t('Your own results and commissions'), any: ['dashboard.view'], web: '/admin/my-numbers' },
    { key: 'analytics', group: 'insights', icon: 'stats-chart-outline', title: t('Analytics'), subtitle: t('Volume, revenue and margins over time'), any: ['analytics.view'], web: '/admin/analytics' },
    { key: 'reports', group: 'insights', icon: 'document-text-outline', title: t('Reports'), subtitle: t('Saved and standard reports'), any: ['analytics.view'], web: '/admin/reports' },
  ];
}

export const staffModuleAllowed = (module: Pick<StaffModule, 'any'>, permissions: readonly string[]) =>
  module.any.length === 0 || module.any.some(permission => permissions.includes(permission));

/** The modules this person may open, grouped in display order; empty groups are left out. */
export function staffModuleGroups(permissions: readonly string[]): { group: StaffModuleGroup; title: string; modules: StaffModule[] }[] {
  const titles: Record<StaffModuleGroup, string> = { operations: t('Operations'), accounts: t('Accounts'), money: t('Finance and expenses'), insights: t('Insights') };
  const allowed = allStaffModules().filter(module => staffModuleAllowed(module, permissions));
  return (Object.keys(titles) as StaffModuleGroup[])
    .map(group => ({ group, title: titles[group], modules: allowed.filter(module => module.group === group) }))
    .filter(entry => entry.modules.length > 0);
}

/**
 * The web admin address of a page, on the same server the app signs in to (the website serves both).
 * Only /admin pages: never a URL taken from a server response.
 */
export function webAdminUrl(base: string | null, path: string): string | null {
  if (!base || !/^\/admin(\/[A-Za-z0-9_-][A-Za-z0-9_.~-]*)*\/?(\?[A-Za-z0-9._~&=+-]*)?$/.test(path) || path.includes('..')) return null;
  const url = new URL(path, base);
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
}
