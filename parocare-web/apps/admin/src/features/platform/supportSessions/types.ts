/** Support-session endpoints are implemented in the backend but are not in the generated OpenAPI contract yet. */
export type SupportSessionStatus = 'active' | 'expired' | 'ended';

export type SupportSession = {
  id: string;
  tenantId: string;
  operatorId: string;
  justification: string;
  status: SupportSessionStatus;
  createdAt: string;
  expiresAt: string;
  endedAt: string | null;
};

export type SupportSessionPageQuery = {
  page?: number;
  limit?: number;
  agencyId?: string;
  status?: SupportSessionStatus;
};
