-- Keep aligned with the clients and caregivers table definitions.
-- Child rows reference (tenant_id, parent id), so a row can never point into another agency.

CREATE TABLE clients (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  name varchar(200) NOT NULL,
  preferred_name varchar(200),
  date_of_birth date,
  service_notes text,
  status varchar(20) NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  CONSTRAINT clients_status_known CHECK (status IN ('inquiry', 'active', 'on_hold', 'hospitalized', 'discharged'))
);
CREATE INDEX clients_lookup_idx ON clients (tenant_id, name) WHERE deleted_at IS NULL;

CREATE TABLE client_contacts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  name varchar(200) NOT NULL,
  relationship varchar(100),
  phone varchar(40),
  email varchar(320),
  is_primary boolean NOT NULL,
  can_authorize boolean NOT NULL,
  authority_note varchar(500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id)
);
CREATE INDEX client_contacts_lookup_idx ON client_contacts (tenant_id, client_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX client_contacts_primary_uidx ON client_contacts (client_id)
  WHERE is_primary AND deleted_at IS NULL;

CREATE TABLE client_locations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  label varchar(100) NOT NULL,
  address_line1 varchar(200) NOT NULL,
  address_line2 varchar(200),
  city varchar(100) NOT NULL,
  province varchar(50) NOT NULL,
  postal_code varchar(20) NOT NULL,
  access_notes text,
  is_primary boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id)
);
CREATE INDEX client_locations_lookup_idx ON client_locations (tenant_id, client_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX client_locations_primary_uidx ON client_locations (client_id)
  WHERE is_primary AND deleted_at IS NULL;

CREATE TABLE client_requirements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  service_type varchar(200),
  care_notes text,
  required_credential_type_ids uuid[] NOT NULL,
  required_skills text[] NOT NULL,
  excluded_caregiver_ids uuid[] NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id)
);
CREATE INDEX client_requirements_lookup_idx ON client_requirements (tenant_id, client_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX client_requirements_client_uidx ON client_requirements (client_id)
  WHERE deleted_at IS NULL;

CREATE TABLE client_status_history (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  client_id uuid NOT NULL,
  from_status varchar(20),
  to_status varchar(20) NOT NULL,
  reason varchar(500) NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, client_id) REFERENCES clients (tenant_id, id)
);
CREATE INDEX client_status_history_lookup_idx ON client_status_history (tenant_id, client_id) WHERE deleted_at IS NULL;

CREATE TABLE caregivers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  name varchar(200) NOT NULL,
  email varchar(320),
  phone varchar(40),
  status varchar(20) NOT NULL,
  skills text[] NOT NULL,
  preferred_weekly_minutes integer,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  CONSTRAINT caregivers_status_known CHECK (status IN ('active', 'inactive'))
);
CREATE INDEX caregivers_lookup_idx ON caregivers (tenant_id, name) WHERE deleted_at IS NULL;

CREATE TABLE caregiver_engagements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  caregiver_id uuid NOT NULL,
  type varchar(20) NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  CONSTRAINT engagements_type_known CHECK (type IN ('employee', 'contractor')),
  CONSTRAINT engagements_period CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX caregiver_engagements_lookup_idx ON caregiver_engagements (tenant_id, caregiver_id) WHERE deleted_at IS NULL;

CREATE TABLE credential_types (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  name varchar(150) NOT NULL,
  mandatory boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id)
);
CREATE INDEX credential_types_lookup_idx ON credential_types (tenant_id, name) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX credential_types_name_uidx ON credential_types (tenant_id, lower(name))
  WHERE deleted_at IS NULL;

CREATE TABLE caregiver_credentials (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  caregiver_id uuid NOT NULL,
  credential_type_id uuid NOT NULL,
  reference varchar(200),
  issued_on date,
  expires_on date,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  FOREIGN KEY (tenant_id, credential_type_id) REFERENCES credential_types (tenant_id, id)
);
CREATE INDEX caregiver_credentials_lookup_idx ON caregiver_credentials (tenant_id, caregiver_id) WHERE deleted_at IS NULL;

CREATE TABLE caregiver_availability (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  caregiver_id uuid NOT NULL,
  weekly jsonb NOT NULL,
  exceptions jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id)
);
CREATE INDEX caregiver_availability_lookup_idx ON caregiver_availability (tenant_id, caregiver_id) WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX caregiver_availability_uidx ON caregiver_availability (caregiver_id)
  WHERE deleted_at IS NULL;

CREATE TABLE time_off_requests (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES agencies (id),
  caregiver_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  reason varchar(500),
  status varchar(20) NOT NULL,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  deleted_at timestamptz,
  deleted_by uuid,
  version integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, caregiver_id) REFERENCES caregivers (tenant_id, id),
  CONSTRAINT time_off_status_known CHECK (status IN ('pending', 'approved', 'declined')),
  CONSTRAINT time_off_period CHECK (ends_on >= starts_on)
);
CREATE INDEX time_off_requests_lookup_idx ON time_off_requests (tenant_id, caregiver_id) WHERE deleted_at IS NULL;
