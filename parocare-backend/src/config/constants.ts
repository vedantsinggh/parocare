export const MAX_PAGE_SIZE = 100;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_BODY_BYTES = 64 * 1024;
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers["x-support-session-id"]',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  'req.body.password',
  'req.body.token',
  'password',
  'passwordHash',
  'refreshToken',
  'SMTP_PASSWORD',
  'accessToken',
] as const;
export const IDEMPOTENCY_KEY_PATTERN = /^[\w-]{8,128}$/;
export const OUTBOX_POLL_INTERVAL_MS = 2_000;
export const REQUEST_ID_PATTERN = /^[\w-]{1,100}$/;
