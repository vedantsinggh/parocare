import type { DatabaseContext } from '../../database/transaction.js';
import type { AuditLog } from '../../shared/audit/audit-log.js';
import type { AccessTokens } from '../../shared/auth/jwt-token.js';
import type { PasswordHasher } from '../../shared/auth/password-hasher.js';
import { RandomSecretTokens } from '../../shared/auth/secret-token.js';
import type { Clock } from '../../shared/clock/clock.js';
import type { IdGenerator } from '../../shared/ids/id-generator.js';
import type { Logger } from '../../shared/logging/logger.js';
import type { EmailDispatch, Notifier } from '../../shared/notifications/ports.js';
import { AccountService } from './application/account-service.js';
import { AuthService } from './application/auth-service.js';
import { OneTimeLinks } from './application/one-time-links.js';
import { PlatformAuthService } from './application/platform-auth-service.js';
import { ProvisioningService } from './application/provisioning-service.js';
import { SessionIssuer } from './application/session-issuer.js';
import { AccountDirectory } from './application/staff-directory.js';
import { DrizzleAccountRepository } from './infrastructure/drizzle-account-repository.js';
import {
  DrizzleAgencyRepository,
  DrizzleOneTimeTokenRepository,
  DrizzleOperatorRepository,
  DrizzleSessionRepository,
} from './infrastructure/drizzle-repositories.js';

export function createIdentityModule(deps: {
  database: DatabaseContext;
  passwords: PasswordHasher;
  accessTokens: AccessTokens;
  mail: EmailDispatch;
  notifier: Notifier;
  clock: Clock;
  ids: IdGenerator;
  logger: Logger;
  audit: AuditLog;
  webAppUrl: string;
}) {
  const { database, clock, ids, passwords, accessTokens, audit, logger } = deps;
  const accounts = new DrizzleAccountRepository(database);
  const agencies = new DrizzleAgencyRepository(database);
  const sessions = new DrizzleSessionRepository(database);
  const tokens = new DrizzleOneTimeTokenRepository(database);
  const operators = new DrizzleOperatorRepository(database);
  const secrets = new RandomSecretTokens();
  const issuer = new SessionIssuer(sessions, accessTokens, secrets, clock, ids, database);
  const links = new OneTimeLinks(accounts, agencies, tokens, secrets, clock, ids, deps.webAppUrl);
  return {
    auth: new AuthService(
      accounts,
      agencies,
      tokens,
      sessions,
      issuer,
      accessTokens,
      passwords,
      secrets,
      clock,
      database,
      audit,
      deps.mail,
      deps.notifier,
      logger,
    ),
    platformAuth: new PlatformAuthService(operators, issuer, accessTokens, passwords, logger),
    accounts: new AccountService(
      accounts,
      agencies,
      sessions,
      clock,
      ids,
      database,
      audit,
      deps.mail,
      deps.notifier,
    ),
    provisioning: new ProvisioningService(
      accounts,
      agencies,
      operators,
      links,
      passwords,
      clock,
      ids,
      database,
      audit,
      deps.mail,
    ),
    directory: new AccountDirectory(accounts),
    emailComposers: links.composers(),
  };
}

export type IdentityModule = ReturnType<typeof createIdentityModule>;
