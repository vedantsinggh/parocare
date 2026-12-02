import { describe, expect, it } from 'vitest';

import { loadEnv } from '../src/config/env.js';
import { createMailer } from '../src/shared/mail/create-mailer.js';
import { FileMailer, LogMailer, UnconfiguredMailer } from '../src/shared/mail/dev-mailers.js';
import { SmtpMailer } from '../src/shared/mail/smtp-mailer.js';
import { NoopLogger } from './fakes.js';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'test-secret-test-secret-test-secret',
};

const mailerFor = (extra: Record<string, string>) =>
  createMailer(loadEnv({ ...base, ...extra }), new NoopLogger());

describe('mailer choice', () => {
  const smtp = { SMTP_USER: 'a@example.com', SMTP_PASSWORD: 'abcd efgh ijkl mnop' };

  it('uses SMTP once user and password are both set', () => {
    expect(mailerFor(smtp)).toBeInstanceOf(SmtpMailer);
    expect(mailerFor({ ...smtp, NODE_ENV: 'production' })).toBeInstanceOf(SmtpMailer);
  });

  it('logs in development and fails in production without full settings', () => {
    const partial = { SMTP_USER: '', SMTP_PASSWORD: 'abcd' };
    expect(mailerFor(partial)).toBeInstanceOf(LogMailer);
    expect(mailerFor({ ...partial, NODE_ENV: 'production' })).toBeInstanceOf(UnconfiguredMailer);
  });

  it('never sends real mail when a development mail folder is set', () => {
    expect(mailerFor({ ...smtp, MAIL_OUTBOX_DIR: '/tmp/mail' })).toBeInstanceOf(FileMailer);
    expect(
      mailerFor({ ...smtp, MAIL_OUTBOX_DIR: '/tmp/mail', NODE_ENV: 'production' }),
    ).toBeInstanceOf(SmtpMailer);
  });
});
