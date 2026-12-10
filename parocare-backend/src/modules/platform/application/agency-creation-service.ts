import { authorizePlatform } from '../../../shared/application/platform-authorization.js';
import { PlatformPermission } from '../../../shared/auth/permissions.js';
import type { OperatorPrincipal } from '../../../shared/http/actor.js';
import type {
  AgencyProvisioner,
  AgencyProvisioningCommand,
  AgencyProvisioningResult,
} from '../domain/agency-provisioner.js';

export class PlatformAgencyCreationService {
  constructor(private readonly provisioner: AgencyProvisioner) {}

  create(
    operator: OperatorPrincipal,
    requestId: string,
    input: AgencyProvisioningCommand,
  ): Promise<AgencyProvisioningResult> {
    authorizePlatform(operator, PlatformPermission.agencies.create);
    return this.provisioner.createAgencyForOperator(input, operator.operatorId, requestId);
  }
}
