-- Keep this file aligned with src/database/platform.tables.ts.

CREATE TABLE audit_log (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action varchar(100) NOT NULL,
  entity_type varchar(100) NOT NULL,
  entity_id uuid NOT NULL,
  request_id varchar(100) NOT NULL,
  details jsonb NOT NULL,
  occurred_at timestamptz NOT NULL
);

CREATE INDEX audit_log_tenant_entity_idx
  ON audit_log (tenant_id, entity_type, entity_id, occurred_at);

CREATE FUNCTION audit_log_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$;

CREATE TRIGGER audit_log_no_update_or_delete
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_reject_change();

CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_reject_change();

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  type varchar(100) NOT NULL,
  payload jsonb NOT NULL,
  occurred_at timestamptz NOT NULL,
  available_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  processed_at timestamptz,
  failed_at timestamptz,
  last_error text
);

CREATE INDEX outbox_events_due_idx
  ON outbox_events (available_at, occurred_at)
  WHERE processed_at IS NULL AND failed_at IS NULL;

CREATE TABLE idempotency_keys (
  tenant_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  key varchar(128) NOT NULL,
  request_hash varchar(64) NOT NULL,
  status_code integer,
  response_body jsonb,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, actor_id, key)
);

CREATE INDEX idempotency_keys_created_idx ON idempotency_keys (created_at);
