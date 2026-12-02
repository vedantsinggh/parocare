import { describe, expect, it } from 'vitest';

import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('keeps a path inside the app', () => {
    expect(safeNext('/staff?page=2')).toBe('/staff?page=2');
  });

  it.each([
    null,
    '',
    'staff',
    'https://evil.test',
    '//evil.test',
    '/\\evil.test',
    '/\t/evil.test',
    '/..//evil.test',
    'javascript:alert(1)',
  ])('falls back to home for %j', (value) => {
    expect(safeNext(value)).toBe('/');
  });
});
