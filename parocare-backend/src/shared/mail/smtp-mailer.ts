import { createTransport, type Transporter } from 'nodemailer';

import type { Mail, Mailer } from './mailer.js';

export type SmtpSettings = {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
};

/** Mail is sent while the delivery row is locked, so a slow server must not hold it long. */
const TIMEOUT_MS = 10_000;

export class SmtpMailer implements Mailer {
  private readonly transport: Transporter;

  constructor(private readonly settings: SmtpSettings) {
    this.transport = createTransport({
      host: settings.host,
      port: settings.port,
      // Port 465 starts encrypted; other ports must upgrade before signing in.
      secure: settings.port === 465,
      requireTLS: true,
      auth: { user: settings.user, pass: settings.password },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
  }

  async send(mail: Mail): Promise<void> {
    await this.transport.sendMail({ from: this.settings.from, ...mail });
  }
}
