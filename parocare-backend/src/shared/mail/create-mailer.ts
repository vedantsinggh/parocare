import type { Env } from '../../config/env.js';
import type { Logger } from '../logging/logger.js';
import { FileMailer, LogMailer, UnconfiguredMailer } from './dev-mailers.js';
import type { Mailer } from './mailer.js';
import { SmtpMailer } from './smtp-mailer.js';

/**
 * A mail folder wins outside production, so tests never send real mail. Then SMTP when both
 * its user and password are set.
 */
export function createMailer(env: Env, logger: Logger): Mailer {
  const production = env.NODE_ENV === 'production';
  if (!production && env.MAIL_OUTBOX_DIR) {
    return new FileMailer(env.MAIL_OUTBOX_DIR);
  }
  if (env.SMTP_USER && env.SMTP_PASSWORD) {
    return new SmtpMailer({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      user: env.SMTP_USER,
      // Google shows app passwords in groups of four.
      password: env.SMTP_PASSWORD.replaceAll(' ', ''),
      from: env.MAIL_FROM ?? `Parocare <${env.SMTP_USER}>`,
    });
  }
  if (env.SMTP_USER || env.SMTP_PASSWORD) {
    logger.error('SMTP is incomplete: set both SMTP_USER and SMTP_PASSWORD');
  }
  return production ? new UnconfiguredMailer() : new LogMailer(logger);
}
