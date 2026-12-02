import type { StaffContact, StaffDirectory } from '../../../shared/notifications/ports.js';
import type { AccountRepository } from '../domain/repositories.js';

/** What other modules may know about accounts. */
export class AccountDirectory implements StaffDirectory {
  constructor(private readonly accounts: AccountRepository) {}

  async contacts(tenantId: string, ids: readonly string[]): Promise<StaffContact[]> {
    const found = await this.accounts.findMany(tenantId, [...new Set(ids)]);
    return found.map((account) => {
      const { id, name, email } = account.snapshot();
      return { id, name, email, isActive: account.isActive };
    });
  }

  async holders(tenantId: string, permission: string): Promise<string[]> {
    const active = await this.accounts.listActive(tenantId);
    return active
      .filter((account) => account.permissions().includes(permission))
      .map((account) => account.snapshot().id);
  }
}
