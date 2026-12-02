/**
 * Fills an agency with sample data for trying things out. Never sends email.
 *
 *   SEED_PASSWORD=... npm run seed -- --dry-run
 *   SEED_PASSWORD=... npm run seed
 *   SEED_PASSWORD=... npm run seed -- --owner owner@example.com --emails "me+{name}@gmail.com"
 *
 * If the owner exists, their agency is filled and its people and clients are used. Otherwise
 * a new agency is created. An agency that already has caregivers is refused.
 */
import { parseArgs } from 'node:util';

import { loadEnv, loadProvisionEnv } from '../config/env.js';
import { createDatabase } from '../database/client.js';
import { DatabaseContext } from '../database/transaction.js';
import { BcryptPasswordHasher } from '../shared/auth/bcrypt-password-hasher.js';
import { seedDemo, type SeedResult } from './seed-demo.js';

class DryRun extends Error {
  constructor(readonly result: SeedResult) {
    super('dry run');
  }
}

const { values } = parseArgs({
  options: {
    owner: { type: 'string', default: 'owner@demo.example.com' },
    agency: { type: 'string', default: 'Demo Home Care' },
    emails: { type: 'string', default: '{name}@demo.example.com' },
    'dry-run': { type: 'boolean', default: false },
  },
});
const env = loadEnv();
const password = loadProvisionEnv().SEED_PASSWORD;
if (env.NODE_ENV === 'production') {
  throw new Error('Sample data is for development only');
}
if (!password) {
  throw new Error('Set SEED_PASSWORD (at least 12 characters) for the sample accounts');
}
if (!values.emails.includes('{name}')) {
  throw new Error('--emails must contain {name}');
}

const database = createDatabase(env);
const context = new DatabaseContext(database.db);
let result: SeedResult;
try {
  result = await context
    .run(async () => {
      const done = await seedDemo(context, {
        now: new Date(),
        agencyName: values.agency,
        ownerEmail: values.owner,
        password,
        emailFor: (name) => values.emails.replace('{name}', name),
        passwords: new BcryptPasswordHasher(env.BCRYPT_ROUNDS),
      });
      if (values['dry-run']) {
        throw new DryRun(done);
      }
      return done;
    })
    .catch((error: unknown) => {
      if (error instanceof DryRun) {
        return error.result;
      }
      throw error;
    });
} finally {
  await database.close();
}
console.log(values['dry-run'] ? 'DRY RUN: nothing was saved' : 'Seeded');
console.log(JSON.stringify({ ...result, logins: undefined }, null, 2));
console.table(result.logins.map(({ who, email }) => ({ who, email })));
console.log('These accounts use SEED_PASSWORD. Accounts that already existed keep theirs.');
console.log('What to look at: documentation/SAMPLE_DATA.md');
