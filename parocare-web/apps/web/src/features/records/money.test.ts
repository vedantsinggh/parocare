import { describe, expect, it } from 'vitest';

import { centsToText, moneyText, optionalMoney, toCents } from './money';

describe('money', () => {
  it('turns dollars into whole cents and back', () => {
    expect(toCents('32.5')).toBe(3250);
    expect(toCents('0.07')).toBe(7);
    expect(toCents(' ')).toBeNull();
    expect(centsToText(3250)).toBe('32.50');
    expect(centsToText(null)).toBe('');
    expect(moneyText(123456)).toBe('$1,234.56');
    expect(moneyText(null)).toBe('—');
  });

  it.each(['abc', '-1', '0', '1.234'])('rejects %s', (value) => {
    expect(optionalMoney.safeParse(value).success).toBe(false);
  });
});
