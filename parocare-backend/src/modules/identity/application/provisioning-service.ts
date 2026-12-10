import type { AuditLog } from '../../../shared/audit/audit-log.js';
import type { PasswordHasher } from '../../../shared/auth/password-hasher.js';
import type { Clock } from '../../../shared/clock/clock.js';
import { DuplicateError } from '../../../shared/errors/domain-error.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import type { EmailDispatch } from '../../../shared/notifications/ports.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import { Account, normalizeEmail } from '../domain/account.js';
import type {
  AccountRepository,
  AgencyRepository,
  OperatorRepository,
} from '../domain/repositories.js';
import type { OneTimeLinks } from './one-time-links.js';
import { IdentityEmail } from './one-time-links.js';

type CreateAgencyInput = {
  agencyName: string;
  ownerEmail: string;
  ownerName: string;
  password?: string;
};

type ProvisioningAttribution =
  | { kind: 'cli' }
  | { kind: 'platform'; operatorId: string; requestId: string };

/**
 * Creates the first accounts from the command line. The admin portal will create agencies;
 * until then this is the only way, so it has no HTTP route.
 */
export class ProvisioningService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly agencies: AgencyRepository,
    private readonly operators: OperatorRepository,
    private readonly links: OneTimeLinks,
    private readonly passwords: PasswordHasher,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
    private readonly mail: EmailDispatch,
  ) {}

  /** Without a password the owner gets an activation link instead. */
  createAgency(
    input: CreateAgencyInput,
  ): Promise<{ agencyId: string; ownerId: string; activationLink: string | null }> {
    return this.provision(input, { kind: 'cli' });
  }

  async createAgencyForOperator(
    input: Omit<CreateAgencyInput, 'password'>,
    operatorId: string,
    requestId: string,
  ): Promise<{
    agencyId: string;
    agencyName: string;
    status: 'active';
    ownerInvitationStatus: 'queued';
  }> {
    const { agencyId } = await this.provision(input, {
      kind: 'platform',
      operatorId,
      requestId,
    });
    return {
      agencyId,
      agencyName: input.agencyName,
      status: 'active',
      ownerInvitationStatus: 'queued',
    };
  }

  private provision(
    input: CreateAgencyInput,
    attribution: ProvisioningAttribution,
  ): Promise<{ agencyId: string; ownerId: string; activationLink: string | null }> {
    return this.unitOfWork.run(async () => {
      const email = normalizeEmail(input.ownerEmail);
      if (await this.accounts.findForAuthentication({ email })) {
        throw new DuplicateError('Account', 'email');
      }
      const agencyId = this.ids.uuid();
      const ownerId = this.ids.uuid();
      const now = this.clock.now();
      await this.agencies.insert({ id: agencyId, name: input.agencyName, status: 'active' }, now);
      const owner = Account.invite({
        id: ownerId,
        tenantId: agencyId,
        email,
        name: input.ownerName,
        roles: ['owner'],
        extraPermissions: [],
        actorId: attribution.kind === 'cli' ? ownerId : attribution.operatorId,
        now,
      });
      if (input.password) {
        owner.activate(input.ownerName, await this.passwords.hash(input.password), now);
      }
      await this.accounts.insert(owner);
      if (attribution.kind === 'cli') {
        await this.audit.record({
          tenantId: agencyId,
          actorId: ownerId,
          action: 'identity.agency.provisioned',
          entityType: 'account',
          entityId: ownerId,
          requestId: 'cli',
          occurredAt: now,
        });
      } else {
        await this.audit.record({
          tenantId: agencyId,
          actorId: attribution.operatorId,
          action: 'platform.agency.provisioned',
          entityType: 'agency',
          entityId: agencyId,
          requestId: attribution.requestId,
          occurredAt: now,
          details: { ownerInvitationStatus: 'queued' },
        });
        await this.mail.requestEmail({
          tenantId: agencyId,
          userId: ownerId,
          kind: IdentityEmail.Invitation,
        });
      }
      const activationLink =
        attribution.kind === 'cli' && !input.password
          ? await this.links.create(owner, 'invite')
          : null;
      return { agencyId, ownerId, activationLink };
    });
  }

  async createOperator(input: { email: string; name: string; password: string }): Promise<string> {
    const email = normalizeEmail(input.email);
    if (await this.operators.findForAuthentication({ email })) {
      throw new DuplicateError('Operator', 'email');
    }
    const id = this.ids.uuid();
    await this.operators.insert(
      {
        id,
        email,
        name: input.name.trim(),
        passwordHash: await this.passwords.hash(input.password),
        isActive: true,
      },
      this.clock.now(),
    );
    return id;
  }
}
