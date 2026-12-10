import { z } from 'zod';

/** Money is kept in whole cents. */
export function moneyText(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) {
    return '—';
  }
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(cents / 100);
}

/** "32.50" as 3250; blank stays null. */
export function toCents(text: string): number | null {
  return text.trim() ? Math.round(Number(text) * 100) : null;
}

export function centsToText(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2);
}

export const optionalMoney = z
  .string()
  .trim()
  .refine(
    (value) => !value || (/^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0),
    'Enter an amount such as 32.50, or leave blank',
  );
