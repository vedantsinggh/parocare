import type { AccessTokens, Audience } from '../../../shared/auth/jwt-token.js';
import type { SecretTokens } from '../../../shared/auth/secret-token.js';
import type { Clock } from '../../../shared/clock/clock.js';
import { AuthenticationError } from '../../../shared/errors/domain-error.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import type { Session, SessionRepository } from '../domain/repositories.js';

export const SESSION_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
/** Two tabs may refresh together; a second use this soon is not treated as theft. */
export const ROTATION_GRACE_MS = 10_000;

export type IssuedSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
};

export class SessionIssuer {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly accessTokens: AccessTokens,
    private readonly secrets: SecretTokens,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async start(
    subjectId: string,
    audience: Audience,
    familyId = this.ids.uuid(),
  ): Promise<IssuedSession> {
    const { token, hash } = this.secrets.create();
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
    await this.sessions.insert({
      id: this.ids.uuid(),
      subjectId,
      audience,
      familyId,
      tokenHash: hash,
      createdAt: now,
      expiresAt,
      rotatedAt: null,
      revokedAt: null,
    });
    return {
      accessToken: await this.accessTokens.issue({ subject: subjectId, audience }),
      refreshToken: token,
      expiresAt,
    };
  }

  /**
   * Swaps a refresh token for a new one. Reusing an old token ends every session from that
   * sign-in. `allowed` rechecks that the subject may still sign in.
   */
  async rotate<T>(
    refreshToken: string,
    audience: Audience,
    allowed: (session: Session) => Promise<T | null>,
  ): Promise<{ session: IssuedSession; subject: T }> {
    // The unit of work returns instead of throwing so that a revocation is committed.
    const result = await this.unitOfWork.run(async () => {
      const now = this.clock.now();
      const current = await this.sessions.findForUpdate(this.secrets.hash(refreshToken));
      if (
        !current ||
        current.audience !== audience ||
        current.revokedAt ||
        current.expiresAt <= now
      ) {
        return null;
      }
      const reused =
        current.rotatedAt && now.getTime() - current.rotatedAt.getTime() > ROTATION_GRACE_MS;
      const subject = reused ? null : await allowed(current);
      if (!subject) {
        await this.sessions.revokeFamily(current.familyId, now);
        return null;
      }
      if (!current.rotatedAt) {
        await this.sessions.markRotated(current.id, now);
      }
      return {
        session: await this.start(current.subjectId, audience, current.familyId),
        subject,
      };
    });
    if (!result) {
      throw new AuthenticationError('Your session has ended. Sign in again.');
    }
    return result;
  }

  async end(refreshToken: string): Promise<void> {
    await this.unitOfWork.run(async () => {
      const current = await this.sessions.findForUpdate(this.secrets.hash(refreshToken));
      if (current) {
        await this.sessions.revokeFamily(current.familyId, this.clock.now());
      }
    });
  }
}
