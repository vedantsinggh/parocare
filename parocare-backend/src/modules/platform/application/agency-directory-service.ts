import { authorizePlatform } from '../../../shared/application/platform-authorization.js';
import { PlatformPermission } from '../../../shared/auth/permissions.js';
import { NotFoundError } from '../../../shared/errors/domain-error.js';
import type { OperatorPrincipal } from '../../../shared/http/actor.js';
import type {
  AgencyDirectoryDetails,
  AgencyDirectoryEntry,
  AgencyDirectoryQuery,
  AgencyDirectoryRepository,
} from '../domain/agency-directory.js';

export class AgencyDirectoryService {
  constructor(private readonly repository: AgencyDirectoryRepository) {}

  list(
    operator: OperatorPrincipal,
    query: AgencyDirectoryQuery,
  ): Promise<{ items: AgencyDirectoryEntry[]; totalItems: number }> {
    authorizePlatform(operator, PlatformPermission.agencies.read);
    return this.repository.list(query);
  }

  async get(operator: OperatorPrincipal, id: string): Promise<AgencyDirectoryDetails> {
    authorizePlatform(operator, PlatformPermission.agencies.read);
    const agency = await this.repository.findById(id);
    if (!agency) {
      throw new NotFoundError('Agency', id);
    }
    return agency;
  }
}
