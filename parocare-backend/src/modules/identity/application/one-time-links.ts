import type { SecretTokens } from '../../../shared/auth/secret-token.js';
import type { Clock } from '../../../shared/clock/clock.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import type { EmailComposer } from '../../../shared/notifications/ports.js';
import type { Account } from '../domain/account.js';
import type {
  AccountRepository,
  AgencyRepository,
  OneTimeTokenRepository,
  TokenPurpose,
} from '../domain/repositories.js';

const HOUR = 60 * 60 * 1000;
export const TOKEN_LIFETIME_MS: Readonly<Record<TokenPurpose, number>> = {
  invite: 7 * 24 * HOUR,
  password_reset: HOUR,
};

export const IdentityEmail = {
  Invitation: 'identity.invitation',
  PasswordReset: 'identity.passwordReset',
} as const;

const PAGES: Readonly<Record<TokenPurpose, string>> = {
  invite: 'accept-invite',
  password_reset: 'reset-password',
};

/**
 * Creates one-time links and writes the mail that carries them. The token is created at send
 * time, so it is never written anywhere except as a hash.
 */
export class OneTimeLinks {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly agencies: AgencyRepository,
    private readonly tokens: OneTimeTokenRepository,
    private readonly secrets: SecretTokens,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly webAppUrl: string,
  ) {}

  /** Returns the link. The token sits in the fragment, which browsers do not send to servers. */
  async create(account: Account, purpose: TokenPurpose): Promise<string> {
    const { id, tenantId } = account.snapshot();
    const { token, hash } = this.secrets.create();
    const now = this.clock.now();
    await this.tokens.issue({
      id: this.ids.uuid(),
      tenantId,
      userId: id,
      purpose,
      tokenHash: hash,
      createdAt: now,
      expiresAt: new Date(now.getTime() + TOKEN_LIFETIME_MS[purpose]),
      usedAt: null,
    });
    return `${this.webAppUrl.replace(/\/$/, '')}/${PAGES[purpose]}#token=${token}`;
  }

  composers(): ReadonlyArray<[string, EmailComposer]> {
    return [
      [IdentityEmail.Invitation, ({ userId }) => this.compose(userId, 'invite')],
      [IdentityEmail.PasswordReset, ({ userId }) => this.compose(userId, 'password_reset')],
    ];
  }

  /** Null if the account changed since the request, such as by a deactivation. */
  private async compose(userId: string, purpose: TokenPurpose) {
    const account = await this.accounts.findForAuthentication({ id: userId });
    const expected = purpose === 'invite' ? 'invited' : 'active';
    if (!account || account.snapshot().status !== expected) {
      return null;
    }
    const { email, tenantId } = account.snapshot();
    const agency = await this.agencies.findById(tenantId);
    const link = await this.create(account, purpose);
    return purpose === 'invite'
      ? {
          to: email,
          subject: `You are invited to ${agency?.name ?? 'Parocare'}`,
          text: `Activate your Parocare account within 7 days:\n${link}`,
        }
      : {
          to: email,
          subject: 'Reset your Parocare password',
          text: `Choose a new password within 1 hour:\n${link}\nIgnore this if you did not ask.`,
        };
  }
}
