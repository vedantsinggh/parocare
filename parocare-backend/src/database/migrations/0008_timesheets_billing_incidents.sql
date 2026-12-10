-- Keep aligned with the timesheets, billing and incidents table definitions.
-- Rates and amounts are whole cents. A blank rate means none has been agreed yet.

ALTER TABLE agencies ADD COLUMN timesheet_period varchar(20) NOT NULL DEFAULT 'biweekly';
ALTER TABLE agencies ADD COLUMN timesheet_anchor date NOT NULL DEFAULT '2026-01-05';
ALTER TABLE agencies ADD CONSTRAINT agencies_timesheet_period_known
  CHECK (timesheet_period IN ('weekly', 'biweekly', 'semimonthly'));

ALTER TABLE caregiver_engagements ADD COLUMN pay_rate_cents integer;
ALTER TABLE caregiver_engagements ADD CONSTRAINT engagements_pay_rate_positive
  CHECK (pay_rate_cents IS NULL OR pay_rate_cents > 0);

CREATE TABLE timesheet_periods (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status varchar(20) NOT NULL,
  submitted_at timestamptz,
  submitted_by uuid,
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  CONSTRAINT timesheet_periods_status_known CHECK (status IN ('submitted', 'approved')),
  CONSTRAINT timesheet_periods_dates CHECK (ends_on >= starts_on),
  -- Two periods never cover the same day.
  CONSTRAINT timesheet_periods_no_overlap EXCLUDE USING gist (
    tenant_id WITH =,
    daterange(starts_on, ends_on, '[]') WITH &&
  ) WHERE (deleted_at IS NULL)
);

-- What was approved, kept as it was: later corrections do not change it.
CREATE TABLE timesheet_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  period_id uuid NOT NULL,
  caregiver_id uuid NOT NULL,
  engagement varchar(20) NOT NULL,
  visits integer NOT NULL,
  scheduled_minutes integer NOT NULL,
  actual_minutes integer NOT NULL,
  payable_minutes integer NOT NULL,
  pay_rate_cents integer,
  pay_cents bigint,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, period_id) REFERENCES timesheet_periods (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  CONSTRAINT timesheet_lines_engagement_known CHECK (engagement IN ('employee', 'contractor'))
);
CREATE INDEX timesheet_lines_period_idx ON timesheet_lines (tenant_id, period_id);

CREATE TABLE billing_agreements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  basis varchar(20) NOT NULL,
  rate_cents integer,
  minimum_minutes integer,
  rounding_minutes integer,
  tax_basis_points integer,
  starts_on date NOT NULL,
  ends_on date,
  notes varchar(500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id),
  CONSTRAINT billing_agreements_basis_known CHECK (basis IN ('actual', 'scheduled')),
  CONSTRAINT billing_agreements_values CHECK (
    (rate_cents IS NULL OR rate_cents > 0)
    AND (minimum_minutes IS NULL OR minimum_minutes BETWEEN 1 AND 1440)
    AND (rounding_minutes IS NULL OR rounding_minutes BETWEEN 1 AND 60)
    AND (tax_basis_points IS NULL OR tax_basis_points BETWEEN 0 AND 5000)
    AND (ends_on IS NULL OR ends_on >= starts_on)
  ),
  CONSTRAINT billing_agreements_no_overlap EXCLUDE USING gist (
    client_id WITH =,
    daterange(starts_on, ends_on, '[]') WITH &&
  ) WHERE (deleted_at IS NULL)
);

CREATE TABLE invoice_drafts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  number integer NOT NULL,
  client_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status varchar(20) NOT NULL,
  billable_minutes integer NOT NULL,
  subtotal_cents bigint,
  tax_cents bigint,
  total_cents bigint,
  void_reason varchar(500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id),
  CONSTRAINT invoice_drafts_status_known CHECK (status IN ('draft', 'ready', 'void'))
);

CREATE TABLE invoice_draft_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  draft_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  date date NOT NULL,
  actual_minutes integer,
  billed_minutes integer NOT NULL,
  rate_cents integer,
  amount_cents bigint,
  -- Copied from the draft so a visit can be billed only once at a time.
  live boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  FOREIGN KEY (tenant_id, draft_id) REFERENCES invoice_drafts (tenant_id, id),
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id)
);
CREATE INDEX invoice_draft_lines_draft_idx ON invoice_draft_lines (tenant_id, draft_id);
CREATE UNIQUE INDEX invoice_draft_lines_once_uidx ON invoice_draft_lines (visit_id)
  WHERE live AND deleted_at IS NULL;

CREATE TABLE incidents (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  number integer NOT NULL,
  summary varchar(200) NOT NULL,
  description text,
  severity varchar(10) NOT NULL,
  status varchar(10) NOT NULL,
  owner_id uuid,
  client_id uuid,
  caregiver_id uuid,
  visit_id uuid,
  resolution text,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  UNIQUE (tenant_id, number),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  FOREIGN KEY (tenant_id, visit_id) REFERENCES visits (tenant_id, id),
  CONSTRAINT incidents_severity_known CHECK (severity IN ('low', 'medium', 'high')),
  CONSTRAINT incidents_status_known CHECK (status IN ('open', 'resolved'))
);

CREATE TABLE incident_entries (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  incident_id uuid NOT NULL,
  kind varchar(20) NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  seq bigint GENERATED ALWAYS AS IDENTITY,
  FOREIGN KEY (tenant_id, incident_id) REFERENCES incidents (tenant_id, id),
  CONSTRAINT incident_entries_kind_known
    CHECK (kind IN ('created', 'note', 'action', 'severity', 'owner', 'resolved', 'reopened'))
);
CREATE INDEX incident_entries_incident_idx ON incident_entries (tenant_id, incident_id);

CREATE FUNCTION history_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END;
$$;
CREATE TRIGGER timesheet_lines_no_change BEFORE UPDATE OR DELETE ON timesheet_lines
  FOR EACH ROW EXECUTE FUNCTION history_reject_change();
CREATE TRIGGER incident_entries_no_change BEFORE UPDATE OR DELETE ON incident_entries
  FOR EACH ROW EXECUTE FUNCTION history_reject_change();
