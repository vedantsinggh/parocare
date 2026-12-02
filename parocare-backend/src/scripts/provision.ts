/**
 * Creates a pilot agency with its owner, or a Parocare operator.
 *
 *   npm run provision -- agency --name "Pacific Home Care" --email owner@x.ca --owner "Alex Owner"
 *   OPERATOR_PASSWORD=... npm run provision -- operator --email ops@x.ca --name "Sam"
 *
 * Passwords come from the environment so they stay out of shell history. An agency owner
 * without OWNER_PASSWORD gets an activation link.
 */
import { parseArgs } from 'node:util';

import { createRuntime } from '../composition-root.js';
import { createDatabase } from '../database/client.js';
import { loadEnv, loadProvisionEnv } from '../config/env.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: 'string' }, email: { type: 'string' }, owner: { type: 'string' } },
});

function required(value: string | undefined, label: string): string {
  if (!value) {
    throw new Error(`Missing ${label}`);
  }
  return value;
}

const env = loadEnv();
const secrets = loadProvisionEnv();
const database = createDatabase(env);
try {
  const { identity } = createRuntime(env, database);
  const kind = positionals[0];
  if (kind === 'agency') {
    const ownerPassword = secrets.OWNER_PASSWORD;
    const result = await identity.provisioning.createAgency({
      agencyName: required(values.name, '--name'),
      ownerEmail: required(values.email, '--email'),
      ownerName: required(values.owner, '--owner'),
      ...(ownerPassword ? { password: ownerPassword } : {}),
    });
    console.log(JSON.stringify(result, null, 2));
  } else if (kind === 'operator') {
    const id = await identity.provisioning.createOperator({
      email: required(values.email, '--email'),
      name: required(values.name, '--name'),
      password: required(secrets.OPERATOR_PASSWORD, 'OPERATOR_PASSWORD'),
    });
    console.log(JSON.stringify({ operatorId: id }, null, 2));
  } else {
    throw new Error('Use "agency" or "operator"');
  }
} finally {
  await database.close();
}
