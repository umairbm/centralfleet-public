import type { Tone } from '../../design/theme';

import { t } from '../../i18n';
export const paymentLabel = (status: string) => ({ pending: t('Not paid yet'), paid: t('Paid'), disputed: t('Under review'), void: t('Cancelled') } as Record<string, string>)[status] ?? status;
export const paymentTone = (status: string): Tone => ({ pending: 'warning', paid: 'success', disputed: 'danger', void: 'neutral' } as Record<string, Tone>)[status] ?? 'neutral';
export const paymentMethodLabel = (method: string | null) => method ? ({ eft: t('Bank transfer (EFT)'), cheque: t('Cheque'), check: t('Cheque'), wire: t('Wire transfer'), credit_card: t('Credit card') } as Record<string, string>)[method] ?? method.replaceAll('_', ' ') : null;
