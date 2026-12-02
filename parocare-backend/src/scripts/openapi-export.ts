import { writeFile } from 'node:fs/promises';

import { renderOpenApiDocument } from '../openapi.js';

await writeFile(new URL('../../openapi.json', import.meta.url), await renderOpenApiDocument());
console.log('Wrote openapi.json');
