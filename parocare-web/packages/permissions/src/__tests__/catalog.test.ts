import { describe, expect, it } from 'vitest';

import { listAgencyPermissions, listAllPermissions, listPlatformPermissions } from '../catalog';

const PATTERN = /^[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*\.[a-z][a-zA-Z0-9]*$/;

describe('permission catalog', () => {
  it('uses module.submodule.action for every string', () => {
    const invalid = listAllPermissions().filter((value) => !PATTERN.test(value));
    expect(invalid).toEqual([]);
  });

  it('contains no duplicate strings', () => {
    const all = listAllPermissions();
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps platform permissions out of the agency export', () => {
    const agency = listAgencyPermissions();
    expect(agency.some((value) => value.startsWith('platform.'))).toBe(false);
    expect(listPlatformPermissions().every((value) => value.startsWith('platform.'))).toBe(true);
  });
});
