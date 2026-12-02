import { and, eq, isNull } from 'drizzle-orm';

import type { DatabaseContext } from '../../../database/transaction.js';
import type {
  Agency,
  AgencyRepository,
  OneTimeToken,
  OneTimeTokenRepository,
  Operator,
  OperatorRepository,
  Session,
  SessionRepository,
} from '../domain/repositories.js';
import { agenciesTable as agencies } from '../../../database/agencies.table.js';
import {
  oneTimeTokensTable as tokens,
  operatorsTable as operators,
  sessionsTable as sessions,
} from './tables.js';

export class DrizzleAgencyRepository implements AgencyRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(agency: Agency, at: Date): Promise<void> {
    await this.database
      .current()
      .insert(agencies)
      .values({ ...agency, createdAt: at, updatedAt: at });
  }

  async findById(id: string): Promise<Agency | null> {
    const rows = await this.database
      .current()
      .select({ id: agencies.id, name: agencies.name, status: agencies.status })
      .from(agencies)
      .where(eq(agencies.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  async lock(id: string): Promise<void> {
    await this.database
      .current()
      .select({ id: agencies.id })
      .from(agencies)
      .where(eq(agencies.id, id))
      .for('update');
  }
}

export class DrizzleOneTimeTokenRepository implements OneTimeTokenRepository {
  constructor(private readonly database: DatabaseContext) {}

  async issue(token: OneTimeToken & { tokenHash: string; createdAt: Date }): Promise<void> {
    await this.database
      .current()
      .delete(tokens)
      .where(
        and(
          eq(tokens.userId, token.userId),
          eq(tokens.purpose, token.purpose),
          isNull(tokens.usedAt),
        ),
      );
    await this.database.current().insert(tokens).values(token);
  }

  async findForUpdate(tokenHash: string): Promise<OneTimeToken | null> {
    const rows = await this.database
      .current()
      .select()
      .from(tokens)
      .where(eq(tokens.tokenHash, tokenHash))
      .for('update');
    return rows[0] ?? null;
  }

  async markUsed(id: string, at: Date): Promise<void> {
    await this.database.current().update(tokens).set({ usedAt: at }).where(eq(tokens.id, id));
  }
}

export class DrizzleSessionRepository implements SessionRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(session: Session & { tokenHash: string; createdAt: Date }): Promise<void> {
    await this.database.current().insert(sessions).values(session);
  }

  async findForUpdate(tokenHash: string): Promise<Session | null> {
    const rows = await this.database
      .current()
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .for('update');
    return rows[0] ?? null;
  }

  async markRotated(id: string, at: Date): Promise<void> {
    await this.database
      .current()
      .update(sessions)
      .set({ rotatedAt: at })
      .where(eq(sessions.id, id));
  }

  async revokeFamily(familyId: string, at: Date): Promise<void> {
    await this.database
      .current()
      .update(sessions)
      .set({ revokedAt: at })
      .where(and(eq(sessions.familyId, familyId), isNull(sessions.revokedAt)));
  }

  async revokeAll(subjectId: string, at: Date): Promise<void> {
    await this.database
      .current()
      .update(sessions)
      .set({ revokedAt: at })
      .where(and(eq(sessions.subjectId, subjectId), isNull(sessions.revokedAt)));
  }
}

export class DrizzleOperatorRepository implements OperatorRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(operator: Operator, at: Date): Promise<void> {
    await this.database
      .current()
      .insert(operators)
      .values({ ...operator, createdAt: at, updatedAt: at });
  }

  async findForAuthentication(by: { id: string } | { email: string }): Promise<Operator | null> {
    const rows = await this.database
      .current()
      .select()
      .from(operators)
      .where('id' in by ? eq(operators.id, by.id) : eq(operators.email, by.email))
      .limit(1);
    return rows[0] ?? null;
  }
}
