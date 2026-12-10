CREATE TABLE support_sessions (
  id uuid PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES platform_operators(id),
  tenant_id uuid NOT NULL REFERENCES agencies(id),
  justification varchar(1000) NOT NULL CHECK (length(btrim(justification)) > 0),
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  ended_by_operator_id uuid REFERENCES platform_operators(id),
  start_request_id varchar(100) NOT NULL,
  end_request_id varchar(100),
  CONSTRAINT support_sessions_justification_nonblank CHECK (justification ~ '[^[:space:]]'),
  CONSTRAINT support_sessions_expiry_after_creation CHECK (expires_at > created_at),
  CONSTRAINT support_sessions_end_after_creation CHECK (ended_at IS NULL OR ended_at >= created_at),
  CONSTRAINT support_sessions_end_operator_consistency CHECK (
    (ended_at IS NULL AND ended_by_operator_id IS NULL) OR
    (ended_at IS NOT NULL AND ended_by_operator_id IS NOT NULL)
  )
);

CREATE INDEX support_sessions_operator_date_idx ON support_sessions (operator_id, created_at, id);
CREATE INDEX support_sessions_tenant_date_idx ON support_sessions (tenant_id, created_at, id);
CREATE INDEX support_sessions_expiry_idx ON support_sessions (expires_at);
CREATE INDEX support_sessions_operator_active_idx ON support_sessions (operator_id, expires_at) WHERE ended_at IS NULL;
