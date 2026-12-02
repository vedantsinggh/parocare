import { MAX_PAGE_SIZE } from '../../../config/constants.js';
import type { AuditLog } from '../../../shared/audit/audit-log.js';
import { hasPermission, Permission } from '../../../shared/auth/permissions.js';
import type { Clock } from '../../../shared/clock/clock.js';
import {
  AuthorizationError,
  ConcurrentModificationError,
  DuplicateError,
  ForbiddenActionError,
  NotFoundError,
  ValidationError,
} from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { IdGenerator } from '../../../shared/ids/id-generator.js';
import type { EmailDispatch, Notifier } from '../../../shared/notifications/ports.js';
import type { UnitOfWork } from '../../../shared/persistence/unit-of-work.js';
import { Account, normalizeEmail, type Grants } from '../domain/account.js';
import type {
  AccountListQuery,
  AccountRepository,
  AgencyRepository,
  SessionRepository,
} from '../domain/repositories.js';
import { effectivePermissions, ROLES, type Role } from '../domain/roles.js';
import {
  toAccountDetailView,
  toAccountView,
  type AccountDetailView,
  type AccountView,
} from './account-view.js';
import { IdentityEmail } from './one-time-links.js';

export type InviteCommand = Grants & { email: string; name: string };

type Change = (account: Account, now: Date) => void;

export class AccountService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly agencies: AgencyRepository,
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly unitOfWork: UnitOfWork,
    private readonly audit: AuditLog,
    private readonly mail: EmailDispatch,
    private readonly notifier: Notifier,
  ) {}

  roles(actor: ActorContext): Role[] {
    this.authorize(actor, Permission.identity.accounts.read);
    return Object.values(ROLES);
  }

  async list(
    actor: ActorContext,
    query: AccountListQuery,
  ): Promise<{ items: AccountView[]; totalItems: number }> {
    this.authorize(actor, Permission.identity.accounts.read);
    if (query.page < 1 || query.pageSize < 1 || query.pageSize > MAX_PAGE_SIZE) {
      throw new ValidationError('Pagination is invalid');
    }
    const result = await this.accounts.list(actor.tenantId, query);
    return { items: result.items.map(toAccountView), totalItems: result.totalItems };
  }

  async get(actor: ActorContext, id: string): Promise<AccountDetailView> {
    this.authorize(actor, Permission.identity.accounts.read);
    const view = toAccountDetailView(await this.require(actor.tenantId, id));
    if (hasPermission(actor.permissions, Permission.identity.grants.read)) {
      return view;
    }
    return { ...view, extraPermissions: [], effectivePermissions: [] };
  }

  async invite(actor: ActorContext, input: InviteCommand): Promise<AccountDetailView> {
    this.authorize(actor, Permission.identity.accounts.invite);
    this.assertMayGrant(actor, null, input);
    const account = Account.invite({
      ...input,
      id: this.ids.uuid(),
      tenantId: actor.tenantId,
      actorId: actor.actorId,
      now: this.clock.now(),
    });
    const { id } = account.snapshot();
    await this.unitOfWork.run(async () => {
      if (await this.accounts.findForAuthentication({ email: normalizeEmail(input.email) })) {
        throw new DuplicateError('Account', 'email');
      }
      await this.accounts.insert(account);
      await this.record(actor, 'identity.account.invited', id);
      await this.requestInvitation(actor.tenantId, id);
    });
    return toAccountDetailView(account);
  }

  async resendInvitation(actor: ActorContext, id: string): Promise<AccountDetailView> {
    this.authorize(actor, Permission.identity.accounts.invite);
    return this.unitOfWork.run(async () => {
      const account = await this.require(actor.tenantId, id);
      if (account.snapshot().status !== 'invited') {
        throw new ValidationError('Only a pending invitation can be sent again');
      }
      await this.record(actor, 'identity.account.invitationResent', id);
      await this.requestInvitation(actor.tenantId, id);
      return toAccountDetailView(account);
    });
  }

  rename(actor: ActorContext, id: string, input: { name: string; version: number }) {
    this.authorize(actor, Permission.identity.accounts.update);
    return this.change(actor, id, input.version, 'identity.account.updated', (account, now) =>
      account.rename(input.name, actor.actorId, now),
    );
  }

  setGrants(actor: ActorContext, id: string, input: Grants & { version: number }) {
    this.authorize(actor, Permission.identity.grants.update);
    return this.change(
      actor,
      id,
      input.version,
      'identity.grants.updated',
      (account, now) => {
        this.assertMayGrant(actor, account, input);
        account.setGrants(input, actor.actorId, now);
      },
      (account) => this.announceAccessChange(actor, account),
    );
  }

  deactivate(actor: ActorContext, id: string, input: { version: number }) {
    this.authorize(actor, Permission.identity.accounts.deactivate);
    return this.change(actor, id, input.version, 'identity.account.deactivated', (account, now) =>
      account.deactivate(actor.actorId, now),
    );
  }

  reactivate(actor: ActorContext, id: string, input: { version: number }) {
    this.authorize(actor, Permission.identity.accounts.deactivate);
    return this.change(actor, id, input.version, 'identity.account.reactivated', (account, now) =>
      account.reactivate(actor.actorId, now),
    );
  }

  /** Applies a change under the agency lock, so the owner rules hold under concurrency. */
  private change(
    actor: ActorContext,
    id: string,
    version: number,
    action: string,
    apply: Change,
    after?: (account: Account) => Promise<void>,
  ): Promise<AccountDetailView> {
    return this.unitOfWork.run(async () => {
      await this.agencies.lock(actor.tenantId);
      const account = await this.require(actor.tenantId, id);
      if (account.snapshot().version !== version) {
        throw new ConcurrentModificationError('Account', id);
      }
      if (account.isOwner) {
        await this.assertActorIsOwner(actor);
      }
      const wasActiveOwner = account.isOwner && account.isActive;
      const now = this.clock.now();
      apply(account, now);
      if (
        wasActiveOwner &&
        !(account.isOwner && account.isActive) &&
        (await this.accounts.countActiveOwners(actor.tenantId)) <= 1
      ) {
        throw new ForbiddenActionError('LAST_OWNER', 'The agency must keep one active owner');
      }
      if (!(await this.accounts.update(account, version))) {
        throw new ConcurrentModificationError('Account', id);
      }
      if (account.snapshot().status === 'deactivated') {
        await this.sessions.revokeAll(id, now);
      }
      await this.record(actor, action, id);
      await after?.(account);
      return toAccountDetailView(account);
    });
  }

  private async announceAccessChange(actor: ActorContext, account: Account): Promise<void> {
    const { id, tenantId } = account.snapshot();
    if (!account.isActive || id === actor.actorId) {
      return;
    }
    await this.notifier.notify({
      tenantId,
      userIds: [id],
      category: 'staff',
      title: 'Your access changed',
      body: 'An administrator updated what you can do in Parocare.',
      email: true,
    });
  }

  /** Nobody hands out access they lack, and only an owner makes another owner. */
  private assertMayGrant(actor: ActorContext, current: Account | null, next: Grants): void {
    const already = new Set(current?.permissions() ?? []);
    const missing = effectivePermissions(
      next.roles.filter((role) => role in ROLES),
      next.extraPermissions,
    ).find((permission) => !already.has(permission) && !this.mayHandOut(actor, permission));
    if (missing) {
      throw new ForbiddenActionError(
        'GRANT_NOT_HELD',
        `You cannot grant a permission you do not have: ${missing}`,
      );
    }
    if (next.roles.includes('owner') && !current?.isOwner && !actor.roles.includes('owner')) {
      throw new ForbiddenActionError('OWNER_ONLY', 'Only an owner can add an owner');
    }
  }

  /** Office staff may set up caregivers, whose own-record permissions nobody else holds. */
  private mayHandOut(actor: ActorContext, permission: string): boolean {
    return (
      hasPermission(actor.permissions, permission) ||
      ROLES.caregiver.permissions.includes(permission)
    );
  }

  private async assertActorIsOwner(actor: ActorContext): Promise<void> {
    const current = await this.accounts.findById(actor.tenantId, actor.actorId);
    if (!current?.isOwner || !current.isActive) {
      throw new ForbiddenActionError('OWNER_ONLY', 'Only an owner can change an owner');
    }
  }

  private requestInvitation(tenantId: string, userId: string): Promise<void> {
    return this.mail.requestEmail({ tenantId, userId, kind: IdentityEmail.Invitation });
  }

  private record(actor: ActorContext, action: string, accountId: string): Promise<void> {
    return this.audit.record({
      tenantId: actor.tenantId,
      actorId: actor.actorId,
      action,
      entityType: 'account',
      entityId: accountId,
      requestId: actor.requestId,
      occurredAt: this.clock.now(),
    });
  }

  private authorize(actor: ActorContext, permission: string): void {
    if (!hasPermission(actor.permissions, permission)) {
      throw new AuthorizationError(permission);
    }
  }

  private async require(tenantId: string, id: string): Promise<Account> {
    const account = await this.accounts.findById(tenantId, id);
    if (!account) {
      throw new NotFoundError('Account', id);
    }
    return account;
  }
}
