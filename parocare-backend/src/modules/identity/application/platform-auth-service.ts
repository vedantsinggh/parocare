import type { AccessTokens } from '../../../shared/auth/jwt-token.js';
import type { PasswordHasher } from '../../../shared/auth/password-hasher.js';
import { PLATFORM_PERMISSIONS } from '../../../shared/auth/permissions.js';
import { AuthenticationError } from '../../../shared/errors/domain-error.js';
import type { OperatorPrincipal } from '../../../shared/http/actor.js';
import type { Logger } from '../../../shared/logging/logger.js';
import { normalizeEmail } from '../domain/account.js';
import type { Operator, OperatorRepository } from '../domain/repositories.js';
import type { IssuedSession, SessionIssuer } from './session-issuer.js';

export type OperatorView = {
  id: string;
  email: string;
  name: string;
  permissions: string[];
};

export type OperatorSignedIn = IssuedSession & { profile: OperatorView };

function viewOf({ id, email, name }: Operator): OperatorView {
  return { id, email, name, permissions: [...PLATFORM_PERMISSIONS] };
}

/** Parocare staff. Separate accounts with no access to agency routes. */
export class PlatformAuthService {
  constructor(
    private readonly operators: OperatorRepository,
    private readonly issuer: SessionIssuer,
    private readonly accessTokens: AccessTokens,
    private readonly passwords: PasswordHasher,
    private readonly logger: Logger,
  ) {}

  private decoyHash: Promise<string> | null = null;

  async authenticate(accessToken: string): Promise<OperatorPrincipal> {
    const { subject } = await this.accessTokens.verify(accessToken, 'platform');
    const operator = await this.active({ id: subject });
    if (!operator) {
      throw new AuthenticationError('Invalid or expired token');
    }
    return { operatorId: operator.id, permissions: PLATFORM_PERMISSIONS };
  }

  async login(
    input: { email: string; password: string },
    requestId: string,
  ): Promise<OperatorSignedIn> {
    const operator = await this.active({ email: normalizeEmail(input.email) });
    this.decoyHash ??= this.passwords.hash('no-account-has-this-password');
    const matches = await this.passwords.verify(
      input.password,
      operator?.passwordHash ?? (await this.decoyHash),
    );
    if (!operator || !matches) {
      this.logger.info('operator sign-in rejected', { requestId });
      throw new AuthenticationError('Email or password is incorrect');
    }
    this.logger.info('operator signed in', { requestId, operatorId: operator.id });
    return { ...(await this.issuer.start(operator.id, 'platform')), profile: viewOf(operator) };
  }

  async refresh(refreshToken: string): Promise<OperatorSignedIn> {
    const { session, subject } = await this.issuer.rotate(refreshToken, 'platform', (current) =>
      this.active({ id: current.subjectId }),
    );
    return { ...session, profile: viewOf(subject) };
  }

  logout(refreshToken: string): Promise<void> {
    return this.issuer.end(refreshToken);
  }

  async profile(operatorId: string): Promise<OperatorView> {
    const operator = await this.active({ id: operatorId });
    if (!operator) {
      throw new AuthenticationError();
    }
    return viewOf(operator);
  }

  private async active(by: { id: string } | { email: string }): Promise<Operator | null> {
    const operator = await this.operators.findForAuthentication(by);
    return operator?.isActive ? operator : null;
  }
}
