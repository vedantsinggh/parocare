-- Keep aligned with src/database/agencies.table.ts and
-- src/modules/notifications/infrastructure/tables.ts.

-- Timezone has a province default; the other settings stay blank until the agency chooses.
ALTER TABLE agencies ADD COLUMN timezone varchar(64) NOT NULL DEFAULT 'America/Vancouver';
ALTER TABLE agencies ADD COLUMN ops_email varchar(320);
ALTER TABLE agencies ADD COLUMN offer_deadline_minutes integer;
ALTER TABLE agencies ADD COLUMN updated_by uuid;
ALTER TABLE agencies ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE agencies ADD CONSTRAINT agencies_offer_deadline_positive
  CHECK (offer_deadline_minutes IS NULL OR offer_deadline_minutes > 0);

CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  category varchar(30) NOT NULL,
  title varchar(200) NOT NULL,
  body varchar(1000) NOT NULL,
  link varchar(300),
  created_at timestamptz NOT NULL,
  read_at timestamptz
);
CREATE INDEX notifications_inbox_idx ON notifications (tenant_id, user_id, created_at);

CREATE TABLE email_deliveries (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  kind varchar(60) NOT NULL,
  notification_id uuid REFERENCES notifications (id) ON DELETE CASCADE,
  status varchar(20) NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  needs_follow_up boolean NOT NULL DEFAULT false,
  followed_up_at timestamptz,
  followed_up_by uuid,
  follow_up_note varchar(500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT email_deliveries_status_known
    CHECK (status IN ('pending', 'sent', 'failed', 'cancelled'))
);
CREATE INDEX email_deliveries_follow_up_idx
  ON email_deliveries (tenant_id, created_at) WHERE needs_follow_up;
CREATE INDEX email_deliveries_recipient_idx ON email_deliveries (user_id, kind);
