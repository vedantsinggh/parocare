/** A signed-in agency user. */
export type Principal = {
  actorId: string;
  tenantId: string;
  roles: readonly string[];
  permissions: readonly string[];
};

export type ActorContext = Principal & {
  requestId: string;
};

/** A signed-in Parocare operator. Belongs to no tenant. */
export type OperatorPrincipal = {
  operatorId: string;
  permissions: readonly string[];
};
