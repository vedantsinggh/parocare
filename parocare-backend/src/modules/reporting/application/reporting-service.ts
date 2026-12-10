import type { ActorContext } from '../../../shared/http/actor.js';
import { authorize } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import type { ReviewService } from '../../verification/application/review-service.js';
import { effectiveStatus } from '../../coverage/domain/coverage.js';
import { credentialStatus } from '../../../shared/eligibility/credentials.js';
import { isVerifiedCompletedVisit, MostFrequentCaregiverV1 } from '../domain/continuity.js';
import type { DateFilter, ReportingRepository } from '../domain/reporting.js';
import type { ReportId } from '../domain/reporting.js';

export class ReportingService {
  constructor(
    private readonly repository: ReportingRepository,
    private readonly clock: AgencyClock,
    private readonly reviews: ReviewService,
  ) {}

  async dashboard(actor: ActorContext) {
    authorize(actor, P.reporting.dashboard.read);
    const counts: {
      visitsRequiringVerification: number | null;
      uncoveredVisits: number | null;
      credentialExceptions: number | null;
      timesheetsAwaitingAction: number | null;
      openIncidents: number | null;
      invoiceDrafts: number | null;
    } = {
      visitsRequiringVerification: null,
      uncoveredVisits: null,
      credentialExceptions: null,
      timesheetsAwaitingAction: null,
      openIncidents: null,
      invoiceDrafts: null,
    };
    if (actor.permissions.includes(P.verification.exceptions.read)) {
      counts.visitsRequiringVerification = (await this.reviews.queue(actor, 'open')).length;
    }
    if (
      actor.permissions.includes(P.coverage.callOffs.read) ||
      actor.permissions.includes(P.coverage.offers.read)
    ) {
      counts.uncoveredVisits = await this.repository.countUncoveredVisits(actor.tenantId);
    }
    if (actor.permissions.includes(P.caregivers.credentials.read)) {
      const today = (await this.clock.now(actor.tenantId)).date;
      counts.credentialExceptions =
        await this.repository.countCredentialExceptions(actor.tenantId, today);
    }
    if (actor.permissions.includes(P.timesheets.periods.read)) {
      counts.timesheetsAwaitingAction =
        await this.repository.countTimesheetsAwaitingAction(actor.tenantId);
    }
    if (actor.permissions.includes(P.incidents.records.read)) {
      counts.openIncidents = await this.repository.countOpenIncidents(actor.tenantId);
    }
    if (actor.permissions.includes(P.billing.drafts.read)) {
      counts.invoiceDrafts = await this.repository.countInvoiceDrafts(actor.tenantId);
    }
    return counts;
  }

  async visitCounts(actor: ActorContext, filter: DateFilter & { status?: string; grouping?: string }) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.scheduling.visits.read);
    const result = await this.repository.visitCounts(actor.tenantId, filter);
    return { items: result.items, pagination: this.pagination(filter, result.totalItems) };
  }

  async approvedWorkHours(actor: ActorContext, filter: DateFilter & { caregiverId?: string }) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.timesheets.periods.read);
    authorize(actor, P.timesheets.payables.read);
    const result = await this.repository.approvedWorkHours(actor.tenantId, filter);
    return { items: result.items, pagination: this.pagination(filter, result.totalItems) };
  }

  async continuity(actor: ActorContext, filter: DateFilter) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.scheduling.visits.read);
    authorize(actor, P.caregivers.profiles.read);
    authorize(actor, P.clients.records.read);
    const today = (await this.clock.now(actor.tenantId)).date;
    const worked = await this.reviews.worked(
      actor.tenantId,
      filter.from ?? '0001-01-01',
      filter.to ?? today,
    );
    const visits = worked
      .filter(isVerifiedCompletedVisit)
      .map((visit) => ({
        clientId: visit.clientId,
        caregiverId: visit.caregiverId,
        status: 'completed' as const,
      }));
    const calculated = new MostFrequentCaregiverV1().calculate({ visits });
    const byClient = await this.repository.continuityNames(
      actor.tenantId,
      calculated.rows.map((row) => row.clientId),
    );
    const names = new Map(byClient.map((row) => [row.id, row.name]));
    const items = calculated.rows
      .map((row) => ({ ...row, clientName: names.get(row.clientId) ?? '' }))
      .sort((a, b) => a.clientName.localeCompare(b.clientName) || a.clientId.localeCompare(b.clientId));
    const start = (filter.page - 1) * filter.pageSize;
    return {
      items: items.slice(start, start + filter.pageSize),
      pagination: this.pagination(filter, items.length),
      methodology: calculated.methodology,
      version: calculated.version,
    };
  }

  async replacementActivity(actor: ActorContext, filter: DateFilter) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.coverage.callOffs.read);
    authorize(actor, P.coverage.offers.read);
    const wall = await this.clock.now(actor.tenantId);
    const now = await this.clock.toInstant(actor.tenantId, wall);
    const result = await this.repository.replacementActivity(actor.tenantId, filter);
    const items = result.items.map((item) => ({
      ...item,
      effectiveOfferStatus: item.offerStatus && item.offerDeadlineAt
        ? effectiveStatus(
            {
              deadlineAt: item.offerDeadlineAt,
              status: item.offerStatus,
            },
            now,
          )
        : null,
    }));
    return { items, pagination: this.pagination(filter, result.totalItems) };
  }

  async credentialStatus(actor: ActorContext, filter: DateFilter & { caregiverId?: string; asOf?: string }) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.caregivers.credentials.read);
    const today = filter.asOf ?? (await this.clock.now(actor.tenantId)).date;
    const result = await this.repository.credentialStatus(
      actor.tenantId,
      today,
      filter,
      credentialStatus,
    );
    return { items: result.items, pagination: this.pagination(filter, result.totalItems) };
  }

  async timesheetsAndDrafts(actor: ActorContext, filter: DateFilter) {
    authorize(actor, P.reporting.dashboard.read);
    authorize(actor, P.timesheets.periods.read);
    authorize(actor, P.billing.drafts.read);
    const result = await this.repository.timesheetsAndDrafts(actor.tenantId, filter);
    return { items: result.items, pagination: this.pagination(filter, result.totalItems) };
  }

  async exportRows(
    actor: ActorContext,
    report: ReportId,
    filter: DateFilter & { status?: string; grouping?: string; caregiverId?: string; asOf?: string },
  ): Promise<{ headers: string[]; rows: unknown[][] }> {
    authorize(actor, P.reporting.exports.create);
    const chunk = 100;
    const headersByReport: Record<ReportId, string[]> = {
      'visit-counts': ['Status', 'Date', 'Count'],
      'approved-work-hours': ['Caregiver', 'Classification', 'Period start', 'Period end', 'Approved payable hours'],
      continuity: ['Client', 'Completed visits', 'Assigned completed visits', 'Max caregiver visits', 'Continuity rate', 'Methodology', 'Version'],
      'replacement-activity': ['Visit date', 'Visit', 'Call-off reason', 'Offer status', 'Effective offer status', 'Deadline', 'Responded at'],
      'credential-status': ['Caregiver', 'Credential type', 'Mandatory', 'Status', 'Reference', 'Issued on', 'Expires on'],
      'timesheets-drafts': ['Kind', 'Status', 'Start', 'End', 'Draft count', 'Billable minutes', 'Subtotal cents', 'Tax cents', 'Total cents'],
    };
    const rows: unknown[][] = [];
    if (report === 'continuity') {
      const result = await this.continuity(actor, {
        ...filter,
        page: 1,
        pageSize: Number.MAX_SAFE_INTEGER,
      });
      for (const item of result.items) {
        rows.push([
          item.clientName,
          item.completedVisits,
          item.assignedCompletedVisits,
          item.maxCaregiverVisits,
          `${item.continuityRate}%`,
          result.methodology,
          result.version,
        ]);
      }
      return { headers: headersByReport[report], rows };
    }

    let page = 1;
    while (true) {
      const pageFilter = { ...filter, page, pageSize: chunk };
      if (report === 'visit-counts') {
        const result = await this.visitCounts(actor, { ...pageFilter, grouping: pageFilter.grouping ?? 'status' });
        for (const item of result.items) rows.push([item.status, item.date ?? '', item.count]);
        if (page * chunk >= result.pagination.totalItems) break;
      } else if (report === 'approved-work-hours') {
        const result = await this.approvedWorkHours(actor, pageFilter);
        for (const item of result.items) rows.push([item.caregiverName, item.engagement, item.startsOn, item.endsOn, (item.payableMinutes / 60).toFixed(2)]);
        if (page * chunk >= result.pagination.totalItems) break;
      } else if (report === 'replacement-activity') {
        const result = await this.replacementActivity(actor, pageFilter);
        for (const item of result.items) rows.push([item.visitDate, item.visitId, item.callOffReason, item.offerStatus ?? '', item.effectiveOfferStatus ?? '', item.offerDeadlineAt?.toISOString() ?? '', item.offerRespondedAt?.toISOString() ?? '']);
        if (page * chunk >= result.pagination.totalItems) break;
      } else if (report === 'credential-status') {
        const result = await this.credentialStatus(actor, pageFilter);
        for (const item of result.items) rows.push([item.caregiverName, item.credentialTypeName, item.mandatory ? 'Yes' : 'No', item.status, item.reference ?? '', item.issuedOn ?? '', item.expiresOn ?? '']);
        if (page * chunk >= result.pagination.totalItems) break;
      } else {
        const result = await this.timesheetsAndDrafts(actor, pageFilter);
        for (const item of result.items) rows.push([item.kind, item.status ?? '', item.startsOn ?? '', item.endsOn ?? '', item.draftCount ?? '', item.billableMinutes ?? '', item.subtotalCents ?? '', item.taxCents ?? '', item.totalCents ?? '']);
        if (page * chunk >= result.pagination.totalItems) break;
      }
      page += 1;
    }
    return { headers: headersByReport[report], rows };
  }

  private pagination(filter: DateFilter, totalItems: number) {
    return { page: filter.page, pageSize: filter.pageSize, totalItems };
  }
}
