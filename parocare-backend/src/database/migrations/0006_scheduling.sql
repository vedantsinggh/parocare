-- Keep aligned with the scheduling, coverage and verification table definitions.
-- Times are the agency's wall clock: a date and minutes after its midnight, which may run past
-- 1440 for an overnight visit. No timezone rule can shift them.

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

ALTER TABLE caregivers ADD COLUMN user_id uuid REFERENCES users (id);
CREATE UNIQUE INDEX caregivers_user_uidx ON caregivers (user_id) WHERE deleted_at IS NULL;

CREATE TABLE visit_series (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  location_id uuid NOT NULL,
  caregiver_id uuid,
  weekdays integer[] NOT NULL,
  start_minute integer NOT NULL,
  end_minute integer NOT NULL,
  service varchar(200),
  instructions text,
  starts_on date NOT NULL,
  ends_on date,
  generated_through date,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id),
  FOREIGN KEY (tenant_id, location_id) REFERENCES client_locations (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id)
);

CREATE TABLE visits (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  location_id uuid NOT NULL,
  series_id uuid,
  series_date date,
  is_exception boolean NOT NULL,
  date date NOT NULL,
  start_minute integer NOT NULL,
  end_minute integer NOT NULL,
  service varchar(200),
  instructions text,
  status varchar(20) NOT NULL,
  caregiver_id uuid,
  assigned_as varchar(20),
  override_codes text[] NOT NULL,
  override_reason varchar(500),
  override_by uuid,
  published_at timestamptz,
  escalated_at timestamptz,
  cancel_reason varchar(500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id),
  FOREIGN KEY (tenant_id, location_id) REFERENCES client_locations (tenant_id, id),
  FOREIGN KEY (tenant_id, series_id) REFERENCES visit_series (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  CONSTRAINT visits_status_known
    CHECK (status IN ('scheduled', 'in_progress', 'completed', 'cancelled')),
  CONSTRAINT visits_times CHECK (
    start_minute BETWEEN 0 AND 1439
    AND end_minute > start_minute
    AND end_minute <= start_minute + 1440
  ),
  CONSTRAINT visits_assigned_as CHECK ((caregiver_id IS NULL) = (assigned_as IS NULL)),
  -- The last line of defence against two schedulers booking one person twice.
  CONSTRAINT visits_no_double_booking EXCLUDE USING gist (
    caregiver_id WITH =,
    tsrange(
      date + make_interval(mins => start_minute),
      date + make_interval(mins => end_minute)
    ) WITH &&
  ) WHERE (caregiver_id IS NOT NULL AND status <> 'cancelled' AND deleted_at IS NULL)
);
CREATE INDEX visits_week_idx ON visits (tenant_id, date) WHERE deleted_at IS NULL;
CREATE INDEX visits_client_idx ON visits (tenant_id, client_id, date) WHERE deleted_at IS NULL;
CREATE INDEX visits_caregiver_idx ON visits (tenant_id, caregiver_id, date)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX visits_series_date_uidx ON visits (series_id, series_date)
  WHERE deleted_at IS NULL;

CREATE TABLE call_offs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  visit_id uuid NOT NULL,
  caregiver_id uuid NOT NULL,
  reason varchar(500) NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id)
);
CREATE INDEX call_offs_visit_idx ON call_offs (tenant_id, visit_id);

CREATE TABLE visit_offers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  visit_id uuid NOT NULL,
  caregiver_id uuid NOT NULL,
  message varchar(500),
  deadline_at timestamptz NOT NULL,
  status varchar(20) NOT NULL,
  responded_at timestamptz,
  closed_reason varchar(200),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  CONSTRAINT visit_offers_status_known CHECK (
    status IN ('pending', 'accepted', 'declined', 'expired', 'confirmed', 'withdrawn')
  )
);
CREATE UNIQUE INDEX visit_offers_live_uidx ON visit_offers (visit_id, caregiver_id)
  WHERE status IN ('pending', 'accepted') AND deleted_at IS NULL;
CREATE UNIQUE INDEX visit_offers_confirmed_uidx ON visit_offers (visit_id)
  WHERE status = 'confirmed' AND deleted_at IS NULL;

CREATE TABLE clock_events (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  visit_id uuid NOT NULL,
  caregiver_id uuid NOT NULL,
  type varchar(5) NOT NULL,
  occurred_at timestamptz NOT NULL,
  -- What was scheduled at that moment, kept even if the visit is corrected later.
  scheduled_date date NOT NULL,
  scheduled_start_minute integer NOT NULL,
  scheduled_end_minute integer NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id),
  CONSTRAINT clock_events_type_known CHECK (type IN ('in', 'out'))
);
CREATE UNIQUE INDEX clock_events_once_uidx ON clock_events (visit_id, type);

CREATE FUNCTION clock_events_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'clock_events is append-only';
END;
$$;
CREATE TRIGGER clock_events_no_update_or_delete
  BEFORE UPDATE OR DELETE ON clock_events
  FOR EACH ROW EXECUTE FUNCTION clock_events_reject_change();
CREATE TRIGGER clock_events_no_truncate
  BEFORE TRUNCATE ON clock_events
  FOR EACH STATEMENT EXECUTE FUNCTION clock_events_reject_change();

CREATE TABLE visit_notes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  visit_id uuid NOT NULL,
  caregiver_id uuid,
  body text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id)
);
CREATE INDEX visit_notes_visit_idx ON visit_notes (tenant_id, visit_id);
