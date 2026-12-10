import type { CredentialDates, CredentialStatus } from '../../../shared/eligibility/credentials.js';

export const REPORT_IDS = [
  'visit-counts',
  'approved-work-hours',
  'continuity',
  'replacement-activity',
  'credential-status',
  'timesheets-drafts',
] as const;

export type ReportId = (typeof REPORT_IDS)[number];

export type DateFilter = {
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
};

export type VisitCountRow = { status?: string; date: string | null; count: number };
export type ApprovedWorkHourRow = {
  periodId: string;
  startsOn: string;
  endsOn: string;
  caregiverId: string;
  caregiverName: string;
  engagement: 'employee' | 'contractor';
  payableMinutes: number;
};
export type ReplacementRow = Record<string, unknown> & {
  visitDate: string;
  callOffReason: string;
  offerStatus: 'pending' | 'accepted' | 'declined' | 'expired' | 'confirmed' | 'withdrawn' | null;
  offerDeadlineAt: Date | null;
  offerRespondedAt: Date | null;
  offerClosedReason: string | null;
  visitId: string;
};
export type CredentialRow = Record<string, unknown> & {
  caregiverName: string;
  credentialTypeName: string;
  mandatory: boolean;
  status: string;
  reference: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
};
export type TimesheetDraftRow = Record<string, unknown>;

export interface ReportingRepository {
  countVisitsRequiringVerification(tenantId: string): Promise<number>;
  countUncoveredVisits(tenantId: string): Promise<number>;
  countCredentialExceptions(tenantId: string, today: string): Promise<number>;
  countTimesheetsAwaitingAction(tenantId: string): Promise<number>;
  countOpenIncidents(tenantId: string): Promise<number>;
  countInvoiceDrafts(tenantId: string): Promise<number>;
  visitCounts(
    tenantId: string,
    filter: DateFilter & { status?: string; grouping?: string },
  ): Promise<{ items: VisitCountRow[]; totalItems: number }>;
  approvedWorkHours(
    tenantId: string,
    filter: DateFilter & { caregiverId?: string },
  ): Promise<{ items: ApprovedWorkHourRow[]; totalItems: number }>;
  completedVisitsForContinuity(
    tenantId: string,
    filter: DateFilter,
  ): Promise<Array<{ clientId: string; caregiverId: string | null; status: 'completed' }>>;
  continuityNames(tenantId: string, ids: string[]): Promise<Array<{ id: string; name: string }>>;
  replacementActivity(
    tenantId: string,
    filter: DateFilter,
  ): Promise<{ items: ReplacementRow[]; totalItems: number }>;
  credentialStatus(
    tenantId: string,
    today: string,
    filter: DateFilter & { caregiverId?: string; asOf?: string },
    status: (dates: CredentialDates, today: string) => CredentialStatus,
  ): Promise<{ items: CredentialRow[]; totalItems: number }>;
  timesheetsAndDrafts(
    tenantId: string,
    filter: DateFilter,
  ): Promise<{ items: TimesheetDraftRow[]; totalItems: number }>;
}
