export function inspectionOdometer(raw: string, unreadable: boolean, pickup: boolean): number | null {
  if (unreadable || (!pickup && !raw.trim())) return null;
  const digits = raw.replace(/[ ,]/g, '');
  if (!/^\d+$/.test(digits) || Number(digits) >= 2_000_000) throw new Error('Enter a whole-number odometer below 2,000,000, or mark it unreadable.');
  return Number(digits);
}
