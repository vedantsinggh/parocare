import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

import type { Logger } from '../logging/logger.js';
import type { Mail, Mailer } from './mailer.js';

/** Development only: shows each message, links included, in the local log. */
export class LogMailer implements Mailer {
  constructor(private readonly logger: Logger) {}

  async send(mail: Mail): Promise<void> {
    this.logger.info(`mail to ${mail.to}: ${mail.subject}\n${mail.text}`);
  }
}

/** Development and tests: writes each message to a folder so it can be read back. */
export class FileMailer implements Mailer {
  constructor(private readonly directory: string) {}

  async send(mail: Mail): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(path.join(this.directory, `${randomUUID()}.json`), JSON.stringify(mail));
  }
}

/** Production until a provider is wired in: fails so the outbox keeps the event visible. */
export class UnconfiguredMailer implements Mailer {
  async send(): Promise<void> {
    throw new Error('No email provider is configured');
  }
}
