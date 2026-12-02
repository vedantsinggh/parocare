export type AuditEntry = {
  tenantId: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  occurredAt: Date;
  /** Identifiers and changed field names only. Never secrets or personal data. */
  details?: Record<string, unknown>;
};

export interface AuditLog {
  record(entry: AuditEntry): Promise<void>;
}
