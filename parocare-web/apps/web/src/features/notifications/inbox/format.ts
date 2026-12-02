const categories: Record<string, string> = {
  staff: 'Staff',
  schedule: 'Schedule',
  coverage: 'Coverage',
  verification: 'Verification',
  delivery: 'Email',
};

export function categoryLabel(category: string): string {
  return categories[category] ?? category;
}

const kinds: Record<string, string> = {
  'identity.invitation': 'Invitation',
  'identity.passwordReset': 'Password reset',
  'notifications.notification': 'Notification',
};

export function emailKindLabel(kind: string): string {
  return kinds[kind] ?? 'Email';
}

/** Shown in the reader's own timezone. */
export function dateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
