-- Keep this file aligned with src/modules/identity/infrastructure/tables.ts.

CREATE TABLE agencies (
  id uuid PRIMARY KEY,
  name varchar(200) NOT NULL,
  status varchar(20) NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT agencies_status_known CHECK (status IN ('active', 'suspended'))
);

-- Rows made before agencies existed.
INSERT INTO agencies (id, name, status, created_at, updated_at)
SELECT DISTINCT tenant_id, 'Unnamed agency', 'active', now(), now() FROM users;

ALTER TABLE users ADD CONSTRAINT users_tenant_fk FOREIGN KEY (tenant_id) REFERENCES agencies (id);
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN status varchar(20);
UPDATE users SET status = CASE WHEN is_active THEN 'active' ELSE 'deactivated' END;
ALTER TABLE users ALTER COLUMN status SET NOT NULL;
ALTER TABLE users DROP COLUMN is_active;
ALTER TABLE users ADD CONSTRAINT users_status_known
  CHECK (status IN ('invited', 'active', 'deactivated'));
ALTER TABLE users ADD CONSTRAINT users_active_has_password
  CHECK (status <> 'active' OR password_hash IS NOT NULL);

DROP INDEX users_tenant_email_active_uidx;
CREATE UNIQUE INDEX users_email_active_uidx ON users (email) WHERE deleted_at IS NULL;

CREATE TABLE user_roles (
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role varchar(30) NOT NULL,
  PRIMARY KEY (user_id, role)
);
CREATE INDEX user_roles_tenant_role_idx ON user_roles (tenant_id, role);

CREATE TABLE user_permissions (
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  permission varchar(100) NOT NULL,
  PRIMARY KEY (user_id, permission)
);

CREATE TABLE one_time_tokens (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose varchar(30) NOT NULL,
  token_hash varchar(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
CREATE INDEX one_time_tokens_user_idx ON one_time_tokens (user_id, purpose);

CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  subject_id uuid NOT NULL,
  audience varchar(20) NOT NULL,
  family_id uuid NOT NULL,
  token_hash varchar(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  rotated_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX sessions_subject_idx ON sessions (subject_id);
CREATE INDEX sessions_family_idx ON sessions (family_id);

CREATE TABLE platform_operators (
  id uuid PRIMARY KEY,
  email varchar(320) NOT NULL UNIQUE,
  name varchar(200) NOT NULL,
  password_hash varchar(255) NOT NULL,
  is_active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
