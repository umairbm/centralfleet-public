import { localToday } from '../../lib/format';

import { t } from '../../i18n';

export type StatementLang = 'en' | 'fr';
export type StatementOptions = { from: string; to: string; customerId?: string | null; lang: StatementLang };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The web's default period: 1 January of this year to today. */
export function defaultStatementPeriod(today = localToday()) {
  return { from: `${today.slice(0, 4)}-01-01`, to: today };
}

/**
 * The statement request, checked like the server does (GET /api/portal/statement): both dates
 * yyyy-mm-dd and the start not after the end. Dealership is optional (the active one by default).
 */
export function statementRequest(options: StatementOptions): { path: string } | { error: string } {
  if (!ISO_DAY.test(options.from) || !ISO_DAY.test(options.to)) return { error: t('Choose both dates.') };
  if (options.from > options.to) return { error: t('The start date is after the end date.') };
  const params = new URLSearchParams({ from: options.from, to: options.to, lang: options.lang });
  if (options.customerId) params.set('customer_id', options.customerId);
  return { path: `/api/portal/statement?${params.toString()}` };
}
