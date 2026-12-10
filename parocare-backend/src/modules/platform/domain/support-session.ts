export type SupportSessionStatus = 'active' | 'expired' | 'ended';

export type SupportSession = {
  id: string;
  tenantId: string;
  operatorId: string;
  justification: string;
  createdAt: string;
  expiresAt: string;
  endedAt: string | null;
  endedByOperatorId: string | null;
  startRequestId: string;
  endRequestId: string | null;
};

export type SupportSessionView = Pick<
  SupportSession,
  'id' | 'tenantId' | 'operatorId' | 'justification' | 'createdAt' | 'expiresAt' | 'endedAt'
> & { status: SupportSessionStatus };

export type SupportSessionQuery = {
  page: number;
  limit: number;
  agencyId?: string;
  status?: SupportSessionStatus;
};

export interface SupportSessionRepository {
  agencyExists(id: string): Promise<boolean>;
  create(session: SupportSession): Promise<void>;
  list(query: SupportSessionQuery, now: Date): Promise<{ items: SupportSession[]; totalItems: number }>;
  findById(id: string, lock?: boolean): Promise<SupportSession | null>;
  end(id: string, operatorId: string, endedAt: Date, requestId: string): Promise<SupportSession | null>;
}

export function supportSessionStatus(session: SupportSession, now: Date): SupportSessionStatus {
  if (session.endedAt) return 'ended';
  return now.getTime() >= Date.parse(session.expiresAt) ? 'expired' : 'active';
}

export function supportSessionView(session: SupportSession, now: Date): SupportSessionView {
  return {
    id: session.id,
    tenantId: session.tenantId,
    operatorId: session.operatorId,
    justification: session.justification,
    createdAt: session.createdAt,
    expiresAt: session.expiresAt,
    endedAt: session.endedAt,
    status: supportSessionStatus(session, now),
  };
}
