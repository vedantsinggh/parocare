import { and, asc, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { DatabaseContext } from '../../../database/transaction.js';
import {
  strongestCredentialStatus,
  type CredentialDates,
  type CredentialStatus,
} from '../../../shared/eligibility/credentials.js';
import type { DateFilter, ReportingRepository } from '../domain/reporting.js';
import { caregiversTable, credentialsTable, credentialTypesTable } from '../../caregivers/infrastructure/tables.js';
import { clientsTable } from '../../clients/infrastructure/tables.js';
import { callOffsTable, offersTable } from '../../coverage/infrastructure/tables.js';
import { draftsTable } from '../../billing/infrastructure/tables.js';
import { incidentsTable } from '../../incidents/infrastructure/tables.js';
import { visitsTable } from '../../scheduling/infrastructure/tables.js';
import { timesheetLinesTable, timesheetPeriodsTable } from '../../timesheets/infrastructure/tables.js';
import { visitReviewsTable } from '../../verification/infrastructure/tables.js';

export class DrizzleReportingRepository implements ReportingRepository {
  constructor(private readonly database: DatabaseContext) {}

  private db() { return this.database.current(); }
  private dateRange(column: any, filter: DateFilter) {
    const parts: any[] = [];
    if (filter.from) parts.push(gte(column, filter.from));
    if (filter.to) parts.push(lte(column, filter.to));
    return parts;
  }

  async countVisitsRequiringVerification(tenantId: string) {
    const rows = await this.db().select({ count: sql<number>`count(*)::int` })
      .from(visitsTable)
      .leftJoin(visitReviewsTable, and(
        eq(visitReviewsTable.visitId, visitsTable.id),
        eq(visitReviewsTable.tenantId, tenantId),
        isNull(visitReviewsTable.deletedAt),
      ))
      .where(and(
        eq(visitsTable.tenantId, tenantId),
        isNull(visitsTable.deletedAt),
        eq(visitsTable.status, 'completed'),
        sql`${visitReviewsTable.id} is null`,
      ));
    return Number(rows[0]?.count ?? 0);
  }

  async countUncoveredVisits(tenantId: string) {
    const rows = await this.db().select({ count: sql<number>`count(*)::int` })
      .from(visitsTable)
      .where(and(
        eq(visitsTable.tenantId, tenantId),
        isNull(visitsTable.deletedAt),
        sql`${visitsTable.caregiverId} is null`,
        eq(visitsTable.status, 'scheduled'),
      ));
    return Number(rows[0]?.count ?? 0);
  }

  async countCredentialExceptions(tenantId: string, today: string) {
    const caregivers = await this.db().select({ id: caregiversTable.id, name: caregiversTable.name })
      .from(caregiversTable).where(and(
        eq(caregiversTable.tenantId, tenantId),
        isNull(caregiversTable.deletedAt),
      ));
    const types = await this.db().select({ id: credentialTypesTable.id, mandatory: credentialTypesTable.mandatory })
      .from(credentialTypesTable).where(and(
        eq(credentialTypesTable.tenantId, tenantId),
        isNull(credentialTypesTable.deletedAt),
      ));
    const creds = await this.db().select()
      .from(credentialsTable).where(and(
        eq(credentialsTable.tenantId, tenantId),
        isNull(credentialsTable.deletedAt),
      ));
    const mandatory = new Set(types.filter((type) => type.mandatory).map((type) => type.id));
    let count = 0;
    for (const caregiver of caregivers) {
      for (const type of mandatory) {
        const held = creds.filter((cred) => cred.caregiverId === caregiver.id && cred.credentialTypeId === type);
        if (held.length === 0) count += 1;
        else if (strongestCredentialStatus(held, today) !== 'valid') count += 1;
      }
    }
    return count;
  }

  async countTimesheetsAwaitingAction(tenantId: string) {
    const rows = await this.db().select({ count: sql<number>`count(*)::int` })
      .from(timesheetPeriodsTable)
      .where(and(
        eq(timesheetPeriodsTable.tenantId, tenantId),
        isNull(timesheetPeriodsTable.deletedAt),
        eq(timesheetPeriodsTable.status, 'submitted'),
      ));
    return Number(rows[0]?.count ?? 0);
  }

  async countOpenIncidents(tenantId: string) {
    const rows = await this.db().select({ count: sql<number>`count(*)::int` })
      .from(incidentsTable)
      .where(and(
        eq(incidentsTable.tenantId, tenantId),
        isNull(incidentsTable.deletedAt),
        eq(incidentsTable.status, 'open'),
      ));
    return Number(rows[0]?.count ?? 0);
  }

  async countInvoiceDrafts(tenantId: string) {
    const rows = await this.db().select({ count: sql<number>`count(*)::int` })
      .from(draftsTable)
      .where(and(
        eq(draftsTable.tenantId, tenantId),
        isNull(draftsTable.deletedAt),
        eq(draftsTable.status, 'draft'),
      ));
    return Number(rows[0]?.count ?? 0);
  }

  async visitCounts(tenantId: string, filter: DateFilter & { status?: string; grouping?: string }) {
    const parts: any[] = [
      eq(visitsTable.tenantId, tenantId),
      isNull(visitsTable.deletedAt),
      ...this.dateRange(visitsTable.date, filter),
    ];
    if (filter.status) parts.push(eq(visitsTable.status, filter.status as any));
    const start = (filter.page - 1) * filter.pageSize;
    if (filter.grouping === 'day') {
      const grouped = this.db().select({
          date: visitsTable.date,
          count: sql<number>`count(*)::int`.as('count'),
        }).from(visitsTable).where(and(...parts)).groupBy(visitsTable.date).as('grouped_visits');
      const [total] = await this.db().select({
        totalItems: sql<number>`count(*)::int`,
      }).from(grouped);
      const rows = await this.db().select().from(grouped)
        .orderBy(asc(grouped.date)).limit(filter.pageSize).offset(start);
      return {
        items: rows.map((row) => ({
          date: row.date,
          count: Number(row.count),
        })),
        totalItems: Number(total?.totalItems ?? 0),
      };
    }

    const grouped = this.db().select({
          status: visitsTable.status,
          count: sql<number>`count(*)::int`.as('count'),
        }).from(visitsTable).where(and(...parts)).groupBy(visitsTable.status).as('grouped_visits');
    const [total] = await this.db().select({
      totalItems: sql<number>`count(*)::int`,
    }).from(grouped);
    const rows = await this.db().select().from(grouped)
      .orderBy(asc(grouped.status)).limit(filter.pageSize).offset(start);
    return {
      items: rows.map((row) => ({
        status: row.status,
        date: null,
        count: Number(row.count),
      })),
      totalItems: Number(total?.totalItems ?? 0),
    };
  }

  async approvedWorkHours(tenantId: string, filter: DateFilter & { caregiverId?: string }) {
    const parts: any[] = [
      eq(timesheetPeriodsTable.tenantId, tenantId),
      eq(timesheetPeriodsTable.status, 'approved'),
      isNull(timesheetPeriodsTable.deletedAt),
      isNull(timesheetLinesTable.deletedAt),
      isNull(caregiversTable.deletedAt),
    ];
    if (filter.to) parts.push(lte(timesheetPeriodsTable.startsOn, filter.to));
    if (filter.from) parts.push(gte(timesheetPeriodsTable.endsOn, filter.from));
    if (filter.caregiverId) parts.push(eq(timesheetLinesTable.caregiverId, filter.caregiverId));
    parts.push(eq(timesheetLinesTable.tenantId, tenantId));
    const matchingRows = this.db().select({ lineId: timesheetLinesTable.id })
      .from(timesheetPeriodsTable)
      .innerJoin(timesheetLinesTable, and(
        eq(timesheetLinesTable.periodId, timesheetPeriodsTable.id),
        eq(timesheetLinesTable.tenantId, tenantId),
        isNull(timesheetLinesTable.deletedAt),
      ))
      .innerJoin(caregiversTable, and(
        eq(caregiversTable.id, timesheetLinesTable.caregiverId),
        eq(caregiversTable.tenantId, tenantId),
        isNull(caregiversTable.deletedAt),
      ))
      .where(and(...parts)).as('approved_work_rows');
    const [total] = await this.db().select({
      totalItems: sql<number>`count(*)::int`,
    }).from(matchingRows);
    const start = (filter.page - 1) * filter.pageSize;
    const rows = await this.db().select({
      periodId: timesheetPeriodsTable.id,
      startsOn: timesheetPeriodsTable.startsOn,
      endsOn: timesheetPeriodsTable.endsOn,
      caregiverId: timesheetLinesTable.caregiverId,
      caregiverName: caregiversTable.name,
      engagement: timesheetLinesTable.engagement,
      payableMinutes: timesheetLinesTable.payableMinutes,
    }).from(timesheetPeriodsTable)
      .innerJoin(timesheetLinesTable, and(
        eq(timesheetLinesTable.periodId, timesheetPeriodsTable.id),
        eq(timesheetLinesTable.tenantId, tenantId),
        isNull(timesheetLinesTable.deletedAt),
      ))
      .innerJoin(caregiversTable, and(
        eq(caregiversTable.id, timesheetLinesTable.caregiverId),
        eq(caregiversTable.tenantId, tenantId),
        isNull(caregiversTable.deletedAt),
      ))
      .where(and(...parts))
      .orderBy(asc(timesheetPeriodsTable.startsOn), asc(timesheetPeriodsTable.id), asc(timesheetLinesTable.id))
      .limit(filter.pageSize).offset(start);
    return { items: rows, totalItems: Number(total?.totalItems ?? 0) };
  }

  async completedVisitsForContinuity(tenantId: string, filter: DateFilter) {
    const parts: any[] = [
      eq(visitsTable.tenantId, tenantId),
      isNull(visitsTable.deletedAt),
      eq(visitsTable.status, 'completed'),
      ...this.dateRange(visitsTable.date, filter),
    ];
    const rows = await this.db().select({ clientId: visitsTable.clientId, caregiverId: visitsTable.caregiverId })
      .from(visitsTable).where(and(...parts)).orderBy(asc(visitsTable.date));
    return rows.map((row) => ({ ...row, status: 'completed' as const }));
  }

  async continuityNames(tenantId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return this.db().select({ id: clientsTable.id, name: clientsTable.name })
      .from(clientsTable)
      .where(and(
        eq(clientsTable.tenantId, tenantId),
        isNull(clientsTable.deletedAt),
        inArray(clientsTable.id, ids),
      ));
  }

  async replacementActivity(tenantId: string, filter: DateFilter) {
    const parts: any[] = [
      eq(callOffsTable.tenantId, tenantId),
      isNull(callOffsTable.deletedAt),
      isNull(visitsTable.deletedAt),
      eq(visitsTable.tenantId, tenantId),
      ...this.dateRange(visitsTable.date, filter),
    ];
    const matchingRows = this.db().select({
      callOffId: callOffsTable.id,
      offerId: offersTable.id,
    }).from(callOffsTable)
      .innerJoin(visitsTable, and(
        eq(visitsTable.id, callOffsTable.visitId),
        eq(visitsTable.tenantId, tenantId),
        isNull(visitsTable.deletedAt),
      ))
      .leftJoin(offersTable, and(
        eq(offersTable.visitId, callOffsTable.visitId),
        eq(offersTable.tenantId, tenantId),
        isNull(offersTable.deletedAt),
      ))
      .where(and(...parts)).as('replacement_rows');
    const [total] = await this.db().select({
      totalItems: sql<number>`count(*)::int`,
    }).from(matchingRows);
    const start = (filter.page - 1) * filter.pageSize;
    const rows = await this.db().select({
      callOffId: callOffsTable.id,
      visitId: callOffsTable.visitId,
      visitDate: visitsTable.date,
      callOffReason: callOffsTable.reason,
      callOffCaregiverId: callOffsTable.caregiverId,
      callOffCaregiverName: caregiversTable.name,
      offerId: offersTable.id,
      offerCaregiverId: offersTable.caregiverId,
      offerStatus: offersTable.status,
      offerDeadlineAt: offersTable.deadlineAt,
      offerRespondedAt: offersTable.respondedAt,
      offerClosedReason: offersTable.closedReason,
    }).from(callOffsTable)
      .innerJoin(visitsTable, and(
        eq(visitsTable.id, callOffsTable.visitId),
        eq(visitsTable.tenantId, tenantId),
        isNull(visitsTable.deletedAt),
      ))
      .leftJoin(caregiversTable, and(
        eq(caregiversTable.id, callOffsTable.caregiverId),
        eq(caregiversTable.tenantId, tenantId),
        isNull(caregiversTable.deletedAt),
      ))
      .leftJoin(offersTable, and(
        eq(offersTable.visitId, callOffsTable.visitId),
        eq(offersTable.tenantId, tenantId),
        isNull(offersTable.deletedAt),
      ))
      .where(and(...parts))
      .orderBy(asc(visitsTable.date), asc(callOffsTable.id), asc(offersTable.id))
      .limit(filter.pageSize).offset(start);
    return { items: rows, totalItems: Number(total?.totalItems ?? 0) };
  }

  async credentialStatus(tenantId: string, today: string, filter: DateFilter & { caregiverId?: string }, status: (dates: CredentialDates, today: string) => CredentialStatus) {
    const eligible = this.db().select({
      caregiverId: sql<string>`${caregiversTable.id}`.as('caregiver_id'),
      caregiverName: sql<string>`${caregiversTable.name}`.as('caregiver_name'),
      credentialTypeId: sql<string>`${credentialTypesTable.id}`.as('credential_type_id'),
      credentialTypeName: sql<string>`${credentialTypesTable.name}`.as('credential_type_name'),
      mandatory: credentialTypesTable.mandatory,
    }).from(caregiversTable)
      .crossJoin(credentialTypesTable)
      .leftJoin(credentialsTable, and(
        eq(credentialsTable.tenantId, tenantId),
        eq(credentialsTable.caregiverId, caregiversTable.id),
        eq(credentialsTable.credentialTypeId, credentialTypesTable.id),
        isNull(credentialsTable.deletedAt),
      ))
      .where(and(
        eq(caregiversTable.tenantId, tenantId),
        isNull(caregiversTable.deletedAt),
        eq(credentialTypesTable.tenantId, tenantId),
        isNull(credentialTypesTable.deletedAt),
        filter.caregiverId ? eq(caregiversTable.id, filter.caregiverId) : undefined,
      ))
      .groupBy(
        caregiversTable.id,
        caregiversTable.name,
        credentialTypesTable.id,
        credentialTypesTable.name,
        credentialTypesTable.mandatory,
      )
      .having(sql`${credentialTypesTable.mandatory} = true or count(${credentialsTable.id}) > 0`)
      .as('eligible_credentials');
    const [total] = await this.db().select({
      totalItems: sql<number>`count(*)::int`,
    }).from(eligible);
    const start = (filter.page - 1) * filter.pageSize;
    const pairs = await this.db().select().from(eligible)
      .orderBy(
        asc(eligible.caregiverName),
        asc(eligible.credentialTypeName),
        asc(eligible.caregiverId),
        asc(eligible.credentialTypeId),
      )
      .limit(filter.pageSize).offset(start);
    const caregiverIds = [...new Set(pairs.map((pair) => pair.caregiverId))];
    const credentialTypeIds = [...new Set(pairs.map((pair) => pair.credentialTypeId))];
    const credentials = caregiverIds.length > 0 && credentialTypeIds.length > 0
      ? await this.db().select().from(credentialsTable).where(and(
          eq(credentialsTable.tenantId, tenantId),
          isNull(credentialsTable.deletedAt),
          inArray(credentialsTable.caregiverId, caregiverIds),
          inArray(credentialsTable.credentialTypeId, credentialTypeIds),
        )).orderBy(asc(credentialsTable.id))
      : [];
    const items = pairs.map((pair) => {
      const held = credentials.filter((credential) =>
        credential.caregiverId === pair.caregiverId &&
        credential.credentialTypeId === pair.credentialTypeId
      );
      if (held.length === 0) {
        return {
          ...pair,
          status: 'missing',
          reference: null,
          issuedOn: null,
          expiresOn: null,
        };
      }
      const strongest = strongestCredentialStatus(held, today);
      const selected = held.find((credential) => status(credential, today) === strongest);
      return {
        ...pair,
        status: strongest ?? 'expired',
        reference: selected?.reference ?? null,
        issuedOn: selected?.issuedOn ?? null,
        expiresOn: selected?.expiresOn ?? null,
      };
    });
    return { items, totalItems: Number(total?.totalItems ?? 0) };
  }

  async timesheetsAndDrafts(tenantId: string, filter: DateFilter) {
    const periodParts: any[] = [eq(timesheetPeriodsTable.tenantId, tenantId)];
    periodParts.push(isNull(timesheetPeriodsTable.deletedAt));
    if (filter.to) periodParts.push(lte(timesheetPeriodsTable.startsOn, filter.to));
    if (filter.from) periodParts.push(gte(timesheetPeriodsTable.endsOn, filter.from));
    const [periodTotal] = await this.db().select({
      totalItems: sql<number>`count(*)::int`,
    }).from(timesheetPeriodsTable).where(and(...periodParts));
    const periodCount = Number(periodTotal?.totalItems ?? 0);
    const start = (filter.page - 1) * filter.pageSize;
    const periods = start < periodCount
      ? await this.db().select({
          id: timesheetPeriodsTable.id,
          startsOn: timesheetPeriodsTable.startsOn,
          endsOn: timesheetPeriodsTable.endsOn,
          status: timesheetPeriodsTable.status,
          submittedAt: timesheetPeriodsTable.submittedAt,
          approvedAt: timesheetPeriodsTable.approvedAt,
        }).from(timesheetPeriodsTable).where(and(...periodParts))
        .orderBy(asc(timesheetPeriodsTable.startsOn), asc(timesheetPeriodsTable.id))
        .limit(filter.pageSize).offset(start)
      : [];
    const draftParts: any[] = [eq(draftsTable.tenantId, tenantId)];
    draftParts.push(isNull(draftsTable.deletedAt));
    if (filter.to) draftParts.push(lte(draftsTable.startsOn, filter.to));
    if (filter.from) draftParts.push(gte(draftsTable.endsOn, filter.from));
    const draftStatuses = await this.db().select({ status: draftsTable.status })
      .from(draftsTable).where(and(...draftParts)).groupBy(draftsTable.status);
    const draftOffset = Math.max(0, start - periodCount);
    const draftLimit = Math.max(0, filter.pageSize - periods.length);
    const drafts = draftLimit > 0
      ? await this.db().select({
          status: draftsTable.status,
          count: sql<number>`count(*)::int`,
          billableMinutes: sql<number>`coalesce(sum(${draftsTable.billableMinutes}),0)::int`,
          subtotalCents: sql<number>`coalesce(sum(${draftsTable.subtotalCents}),0)::int`,
          taxCents: sql<number>`coalesce(sum(${draftsTable.taxCents}),0)::int`,
          totalCents: sql<number>`coalesce(sum(${draftsTable.totalCents}),0)::int`,
        }).from(draftsTable).where(and(...draftParts)).groupBy(draftsTable.status)
        .orderBy(asc(draftsTable.status)).limit(draftLimit).offset(draftOffset)
      : [];
    const items: any[] = [
      ...periods.map((period) => ({ kind: 'timesheet_period', ...period, draftCount: 0, billableMinutes: 0, subtotalCents: 0, taxCents: 0, totalCents: 0 })),
      ...drafts.map((draft) => ({
        kind: 'invoice_drafts',
        status: draft.status,
        draftCount: Number(draft.count),
        billableMinutes: Number(draft.billableMinutes),
        subtotalCents: Number(draft.subtotalCents),
        taxCents: Number(draft.taxCents),
        totalCents: Number(draft.totalCents),
      })),
    ];
    return { items, totalItems: periodCount + draftStatuses.length };
  }
}
