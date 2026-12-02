/** How modules tell people things without knowing how it is delivered. */

export type NotificationCategory = 'staff' | 'schedule' | 'coverage' | 'verification' | 'delivery';

export type NotificationRequest = {
  tenantId: string;
  userIds: readonly string[];
  category: NotificationCategory;
  title: string;
  body: string;
  /** A path in the agency app, for example /staff. */
  link?: string;
  /** Also send it by email. */
  email: boolean;
};

export interface Notifier {
  /** Call inside the unit of work that caused the news. */
  notify(request: NotificationRequest): Promise<void>;
}

export type EmailRequest = {
  tenantId: string;
  userId: string;
  /** Selects the composer that writes the message at send time. */
  kind: string;
};

export interface EmailDispatch {
  /** Queues a tracked email. It replaces any unsent one of the same kind for the person. */
  requestEmail(request: EmailRequest): Promise<void>;
}

export type ComposedEmail = {
  to: string;
  subject: string;
  text: string;
};

/**
 * Writes a message just before sending, so one-time links are never stored. Returns null if
 * the message no longer applies.
 */
export type EmailComposer = (request: EmailRequest) => Promise<ComposedEmail | null>;

export type StaffContact = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
};

export interface StaffDirectory {
  contacts(tenantId: string, ids: readonly string[]): Promise<StaffContact[]>;
  /** Active people holding a permission. */
  holders(tenantId: string, permission: string): Promise<string[]>;
}
