import type { AuditEntry, AuditLog } from '../shared/audit/audit-log.js';
import type { IdGenerator } from '../shared/ids/id-generator.js';
import { auditLogTable } from './platform.tables.js';
import type { DatabaseContext } from './transaction.js';

export class DrizzleAuditLog implements AuditLog {
  constructor(
    private readonly database: DatabaseContext,
    private readonly ids: IdGenerator,
  ) {}

  async record(entry: AuditEntry): Promise<void> {
    await this.database
      .current()
      .insert(auditLogTable)
      .values({ ...entry, id: this.ids.uuid(), details: entry.details ?? {} });
  }
}
