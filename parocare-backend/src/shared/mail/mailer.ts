export type Mail = {
  to: string;
  subject: string;
  /** Plain text. May hold a one-time link, so it must never reach production logs. */
  text: string;
  replyTo?: string;
};

export interface Mailer {
  send(mail: Mail): Promise<void>;
}
