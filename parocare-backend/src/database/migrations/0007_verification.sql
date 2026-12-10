-- Keep aligned with src/modules/verification/infrastructure/tables.ts and agencies.table.ts.

-- How far off schedule a visit may run before someone looks at it. Agencies can change it.
ALTER TABLE agencies ADD COLUMN visit_tolerance_minutes integer NOT NULL DEFAULT 15;
ALTER TABLE agencies ADD CONSTRAINT agencies_visit_tolerance
  CHECK (visit_tolerance_minutes BETWEEN 0 AND 240);

-- What the office decided about a visit. Never edited: a later decision is added beside it.
CREATE TABLE visit_reviews (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  visit_id uuid NOT NULL,
  caregiver_id uuid,
  action varchar(20) NOT NULL,
  reason varchar(500) NOT NULL,
  actual_start timestamptz,
  actual_end timestamptz,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id),
  CONSTRAINT visit_reviews_action_known CHECK (action IN ('accepted', 'corrected', 'notWorked')),
  CONSTRAINT visit_reviews_times CHECK (
    (action = 'corrected') = (actual_start IS NOT NULL AND actual_end IS NOT NULL)
    AND (actual_end IS NULL OR actual_end > actual_start)
  )
);
CREATE INDEX visit_reviews_visit_idx ON visit_reviews (tenant_id, visit_id, created_at);

CREATE FUNCTION visit_reviews_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'visit_reviews is append-only';
END;
$$;
CREATE TRIGGER visit_reviews_no_update_or_delete
  BEFORE UPDATE OR DELETE ON visit_reviews
  FOR EACH ROW EXECUTE FUNCTION visit_reviews_reject_change();
CREATE TRIGGER visit_reviews_no_truncate
  BEFORE TRUNCATE ON visit_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION visit_reviews_reject_change();
