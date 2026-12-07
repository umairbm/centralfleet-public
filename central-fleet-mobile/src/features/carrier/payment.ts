import type { Tone } from '../../design/theme';

export const paymentLabel = (status: string) => ({ pending: 'Not paid yet', paid: 'Paid', disputed: 'Under review', void: 'Cancelled' } as Record<string, string>)[status] ?? status;
export const paymentTone = (status: string): Tone => ({ pending: 'warning', paid: 'success', disputed: 'danger', void: 'neutral' } as Record<string, Tone>)[status] ?? 'neutral';
export const paymentMethodLabel = (method: string | null) => method ? ({ eft: 'Bank transfer (EFT)', cheque: 'Cheque', check: 'Cheque', wire: 'Wire transfer', credit_card: 'Credit card' } as Record<string, string>)[method] ?? method.replaceAll('_', ' ') : null;
