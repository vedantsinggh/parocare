import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { renderOpenApiDocument } from '../src/openapi.js';

describe('OpenAPI document', () => {
  it('matches the routes. Run npm run openapi:export after changing them', async () => {
    const committed = await readFile(new URL('../openapi.json', import.meta.url), 'utf8');
    expect(JSON.parse(committed)).toEqual(JSON.parse(await renderOpenApiDocument()));
  });
});
