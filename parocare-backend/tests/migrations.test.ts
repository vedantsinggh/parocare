import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import {
  applyMigrations,
  listMigrationFiles,
  migrationsDirectory,
  type MigrationClient,
} from '../src/database/migrate.js';
import { schema } from '../src/database/schema.js';

function createFakeClient(): { client: MigrationClient; queries: string[] } {
  const queries: string[] = [];
  const applied = new Set<string>();
  const client: MigrationClient = {
    async unsafe(query: string, parameters?: readonly unknown[]) {
      queries.push(query);
      if (query.startsWith('select id from schema_migrations')) {
        const id = String(parameters?.[0] ?? '');
        return applied.has(id) ? [{ id }] : [];
      }
      if (query.startsWith('insert into schema_migrations')) {
        applied.add(String(parameters?.[0] ?? ''));
      }
      return [];
    },
    async begin(callback) {
      return callback(client);
    },
  };
  return { client, queries };
}

async function apply(database: PGlite, from: number, to: number): Promise<void> {
  for (const file of (await listMigrationFiles(migrationsDirectory())).slice(from, to)) {
    await database.exec(await readFile(file.path, 'utf8'));
  }
}

describe('migrations', () => {
  it('applies pending sql files in order and skips them on the next run', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'paro-care-migrations-'));
    await writeFile(path.join(directory, '0002_b.sql'), 'select 2');
    await writeFile(path.join(directory, 'notes.txt'), 'ignore');
    await writeFile(path.join(directory, '0001_a.sql'), 'select 1');
    const { client, queries } = createFakeClient();
    const now = new Date('2026-01-31T14:30:00.000Z');

    await expect(applyMigrations(client, directory, now)).resolves.toEqual([
      '0001_a.sql',
      '0002_b.sql',
    ]);
    await expect(applyMigrations(client, directory, now)).resolves.toEqual([]);
    expect(
      queries.some((query) => query.includes('CREATE TABLE IF NOT EXISTS schema_migrations')),
    ).toBe(true);
    expect(queries).toContain('select 1');
    expect(queries).toContain('select 2');
  });

  it('produces the columns the Drizzle tables expect', async () => {
    const database = new PGlite({ extensions: { btree_gist } });
    await apply(database, 0, Infinity);

    for (const table of Object.values(schema)) {
      const result = await database.query<{ column_name: string }>(
        'select column_name from information_schema.columns where table_name = $1',
        [getTableName(table)],
      );
      expect(result.rows.map((row) => row.column_name).sort()).toEqual(
        Object.values(getTableColumns(table))
          .map((column) => column.name)
          .sort(),
      );
    }
    await database.close();
  });

  it('carries existing users into agencies and statuses', async () => {
    const database = new PGlite({ extensions: { btree_gist } });
    await apply(database, 0, 2);
    await database.exec(`
      INSERT INTO users (id, tenant_id, email, name, password_hash, is_active,
        created_at, updated_at, created_by, updated_by)
      VALUES (gen_random_uuid(), 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'a@x.test', 'A', 'h',
        true, now(), now(), gen_random_uuid(), gen_random_uuid())`);

    await apply(database, 2, Infinity);

    const result = await database.query(
      'select u.status, a.status as agency from users u join agencies a on a.id = u.tenant_id',
    );
    expect(result.rows).toEqual([{ status: 'active', agency: 'active' }]);
    await database.close();
  });
});
