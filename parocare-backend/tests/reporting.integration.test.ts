import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  caregiversTable,
  credentialsTable,
  credentialTypesTable,
} from '../src/modules/caregivers/infrastructure/tables.js';
import { clientsTable, clientLocationsTable } from '../src/modules/clients/infrastructure/tables.js';
import { callOffsTable, offersTable } from '../src/modules/coverage/infrastructure/tables.js';
import { draftsTable } from '../src/modules/billing/infrastructure/tables.js';
import { visitsTable } from '../src/modules/scheduling/infrastructure/tables.js';
import { timesheetLinesTable, timesheetPeriodsTable } from '../src/modules/timesheets/infrastructure/tables.js';
import { clockEventsTable } from '../src/modules/verification/infrastructure/tables.js';
import { createHarness, engines, type Harness, type SignedIn } from './harness.js';

const NOW = new Date('2026-01-31T14:30:00.000Z');

function audit(actor: SignedIn) {
  return {
    createdAt: NOW,
    updatedAt: NOW,
    createdBy: actor.id,
    updatedBy: actor.id,
    deletedAt: null,
    deletedBy: null,
    version: 1,
  };
}

async function baseRecords(h: Harness, actor: SignedIn, caregivers = 1) {
  const db = h.context.current();
  const clientId = randomUUID();
  const locationId = randomUUID();
  const people = Array.from({ length: caregivers }, (_, index) => ({
    id: randomUUID(),
    name: `Reporting caregiver ${index + 1}`,
  }));
  await db.insert(clientsTable).values({
    id: clientId,
    tenantId: actor.tenantId,
    name: 'Reporting client',
    preferredName: null,
    dateOfBirth: null,
    serviceNotes: null,
    status: 'active' as const,
    ...audit(actor),
  });
  await db.insert(clientLocationsTable).values({
    id: locationId,
    tenantId: actor.tenantId,
    clientId,
    label: 'Home',
    addressLine1: '10 Main Street',
    addressLine2: null,
    city: 'Vancouver',
    province: 'BC',
    postalCode: 'V5K 0A1',
    accessNotes: null,
    isPrimary: true,
    ...audit(actor),
  });
  await db.insert(caregiversTable).values(people.map((person) => ({
    id: person.id,
    tenantId: actor.tenantId,
    name: person.name,
    email: null,
    phone: null,
    status: 'active' as const,
    userId: null,
    skills: [],
    preferredWeeklyMinutes: null,
    ...audit(actor),
  })));
  return { clientId, locationId, people };
}

function personId(base: Awaited<ReturnType<typeof baseRecords>>, index: number): string {
  const person = base.people[index];
  if (!person) throw new Error(`Missing reporting caregiver at index ${index}`);
  return person.id;
}

async function addVisit(
  h: Harness,
  actor: SignedIn,
  base: Awaited<ReturnType<typeof baseRecords>>,
  input: {
    date?: string;
    status?: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
    caregiverId?: string | null;
    startMinute?: number;
    endMinute?: number;
  } = {},
) {
  const id = randomUUID();
  await h.context.current().insert(visitsTable).values({
    id,
    tenantId: actor.tenantId,
    clientId: base.clientId,
    locationId: base.locationId,
    seriesId: null,
    seriesDate: null,
    isException: false,
    date: input.date ?? '2026-01-30',
    startMinute: input.startMinute ?? 540,
    endMinute: input.endMinute ?? 600,
    service: 'Personal care',
    instructions: null,
    status: input.status ?? 'completed',
    caregiverId: input.caregiverId === undefined ? base.people[0]?.id ?? null : input.caregiverId,
    assignedAs: input.caregiverId === null ? null : 'employee',
    overrideCodes: [],
    overrideReason: null,
    overrideBy: null,
    publishedAt: NOW,
    escalatedAt: null,
    cancelReason: input.status === 'cancelled' ? 'Cancelled' : null,
    ...audit(actor),
  });
  return id;
}

async function addCleanClockEvents(
  h: Harness,
  actor: SignedIn,
  visitId: string,
  caregiverId: string,
  date: string,
  startMinute = 540,
  endMinute = 600,
) {
  const start = new Date(`${date}T00:00:00.000Z`);
  start.setUTCMinutes(start.getUTCMinutes() + startMinute + 8 * 60);
  const end = new Date(start);
  end.setUTCMinutes(end.getUTCMinutes() + endMinute - startMinute);
  await h.context.current().insert(clockEventsTable).values([
    {
      id: randomUUID(),
      tenantId: actor.tenantId,
      visitId,
      caregiverId,
      type: 'in',
      occurredAt: start,
      scheduledDate: date,
      scheduledStartMinute: startMinute,
      scheduledEndMinute: endMinute,
      ...audit(actor),
    },
    {
      id: randomUUID(),
      tenantId: actor.tenantId,
      visitId,
      caregiverId,
      type: 'out',
      occurredAt: end,
      scheduledDate: date,
      scheduledStartMinute: startMinute,
      scheduledEndMinute: endMinute,
      ...audit(actor),
    },
  ]);
}

describe.each(engines)('reporting routes on $engine', ({ open }) => {
  it('filters visit counts by inclusive dates and status', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportVisitCounts');
      const base = await baseRecords(h, owner);
      await addVisit(h, owner, base, { date: '2026-01-29', status: 'completed' });
      await addVisit(h, owner, base, { date: '2026-01-30', status: 'completed', startMinute: 650, endMinute: 710 });
      await addVisit(h, owner, base, { date: '2026-01-31', status: 'scheduled' });
      await addVisit(h, owner, base, { date: '2026-01-31', status: 'cancelled', startMinute: 760, endMinute: 820 });

      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/visit-counts?from=2026-01-30&to=2026-01-31&status=completed',
        headers: owner.headers,
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json().data).toEqual([{ status: 'completed', date: null, count: 1 }]);
      expect(response.json().pagination.totalItems).toBe(1);
    } finally {
      await h.close();
    }
  });

  it('returns approved work hours from the immutable approved line snapshot with overlap semantics', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportHours');
      const base = await baseRecords(h, owner);
      const periodId = randomUUID();
      await h.context.current().insert(timesheetPeriodsTable).values({
        id: periodId,
        tenantId: owner.tenantId,
        startsOn: '2026-01-05',
        endsOn: '2026-01-18',
        status: 'approved',
        submittedAt: NOW,
        submittedBy: owner.id,
        approvedAt: NOW,
        approvedBy: owner.id,
        ...audit(owner),
      });
      await h.context.current().insert(timesheetLinesTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        periodId,
        caregiverId: personId(base, 0),
        engagement: 'contractor',
        visits: 4,
        scheduledMinutes: 1800,
        actualMinutes: 1500,
        payableMinutes: 1234,
        payRateCents: 9999,
        payCents: 205600,
        ...audit(owner),
      });
      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/approved-work-hours?from=2026-01-18&to=2026-01-18',
        headers: owner.headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject([{
        periodId,
        startsOn: '2026-01-05',
        endsOn: '2026-01-18',
        engagement: 'contractor',
        payableMinutes: 1234,
      }]);
    } finally {
      await h.close();
    }
  });

  it('excludes pending and needs-review visits from continuity', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportContinuity');
      const base = await baseRecords(h, owner, 2);
      const clean = await addVisit(h, owner, base, {
        date: '2026-01-30',
        caregiverId: personId(base, 0),
      });
      await addCleanClockEvents(h, owner, clean, personId(base, 0), '2026-01-30');
      await addVisit(h, owner, base, {
        date: '2026-01-30',
        caregiverId: personId(base, 1),
        startMinute: 700,
        endMinute: 760,
      });
      await addVisit(h, owner, base, {
        date: '2026-02-01',
        caregiverId: personId(base, 1),
        startMinute: 800,
        endMinute: 860,
      });

      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/continuity?from=2026-01-30&to=2026-02-01',
        headers: owner.headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject({
        methodology: 'most_frequent_caregiver',
        version: 'v1',
        items: [{
          clientId: base.clientId,
          completedVisits: 1,
          assignedCompletedVisits: 1,
          maxCaregiverVisits: 1,
          continuityRate: 100,
        }],
      });
    } finally {
      await h.close();
    }
  });

  it('returns call-offs with effective expired status for overdue pending offers', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportCoverage');
      const base = await baseRecords(h, owner, 2);
      const visitId = await addVisit(h, owner, base, { date: '2026-01-30' });
      await h.context.current().insert(callOffsTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        visitId,
        caregiverId: personId(base, 0),
        reason: 'Caregiver unavailable',
        ...audit(owner),
      });
      await h.context.current().insert(offersTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        visitId,
        caregiverId: personId(base, 1),
        message: null,
        deadlineAt: new Date('2026-01-30T12:00:00.000Z'),
        status: 'pending',
        respondedAt: null,
        closedReason: null,
        ...audit(owner),
      });
      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/replacement-activity?from=2026-01-30&to=2026-01-30',
        headers: owner.headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toMatchObject([{
        visitId,
        callOffReason: 'Caregiver unavailable',
        offerStatus: 'pending',
        effectiveOfferStatus: 'expired',
      }]);
    } finally {
      await h.close();
    }
  });

  it('reports all credential cases and matches dashboard exception count for duplicate credentials', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportCredentials');
      const base = await baseRecords(h, owner, 4);
      const types = ['Duplicate valid', 'Expired', 'Expiring', 'Missing'];
      const typeIds = types.map(() => randomUUID());
      await h.context.current().insert(credentialTypesTable).values(types.map((name, index) => ({
        id: typeIds[index] as string,
        tenantId: owner.tenantId,
        name,
        mandatory: true,
        ...audit(owner),
      })));
      const addCredential = (
        caregiverId: string,
        credentialTypeId: string,
        expiresOn: string | null,
      ) => ({
        id: randomUUID(),
        tenantId: owner.tenantId,
        caregiverId,
        credentialTypeId,
        reference: null,
        issuedOn: null,
        expiresOn,
        ...audit(owner),
      });
      await h.context.current().insert(credentialsTable).values([
        addCredential(personId(base, 0), typeIds[0] as string, null),
        addCredential(personId(base, 0), typeIds[0] as string, '2026-01-30'),
        addCredential(personId(base, 1), typeIds[1] as string, '2026-01-30'),
        addCredential(personId(base, 2), typeIds[2] as string, '2026-02-15'),
      ]);

      const report = await h.app.inject({
        method: 'GET',
        url: `/api/v1/reporting/reports/credential-status?asOf=2026-01-31&caregiverId=${personId(base, 0)}`,
        headers: owner.headers,
      });
      const dashboard = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/dashboard',
        headers: owner.headers,
      });
      expect(report.statusCode, report.body).toBe(200);
      expect(report.json().data.map((row: { status: string }) => row.status)).toEqual([
        'valid',
        'missing',
        'missing',
        'missing',
      ]);
      const fullReport = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/credential-status?asOf=2026-01-31&pageSize=100',
        headers: owner.headers,
      });
      const exceptionRows = fullReport.json().data.filter(
        (row: { status: string }) => row.status !== 'valid',
      );
      expect(fullReport.statusCode).toBe(200);
      expect(exceptionRows.map((row: { status: string }) => row.status)).toContain('expired');
      expect(exceptionRows.map((row: { status: string }) => row.status)).toContain('expiring');
      expect(exceptionRows.map((row: { status: string }) => row.status)).toContain('missing');
      expect(dashboard.statusCode).toBe(200);
      expect(dashboard.json().data.credentialExceptions).toBe(exceptionRows.length);
    } finally {
      await h.close();
    }
  });

  it('includes overlapping timesheet periods and invoice drafts in date-filtered totals', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportOverlap');
      const base = await baseRecords(h, owner);
      await h.context.current().insert(timesheetPeriodsTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        startsOn: '2026-01-05',
        endsOn: '2026-01-18',
        status: 'approved',
        submittedAt: NOW,
        submittedBy: owner.id,
        approvedAt: NOW,
        approvedBy: owner.id,
        ...audit(owner),
      });
      await h.context.current().insert(draftsTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        number: 1,
        clientId: base.clientId,
        startsOn: '2026-01-10',
        endsOn: '2026-01-20',
        status: 'draft',
        billableMinutes: 600,
        subtotalCents: 10000,
        taxCents: 500,
        totalCents: 10500,
        voidReason: null,
        ...audit(owner),
      });
      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/timesheets-drafts?from=2026-01-18&to=2026-01-18',
        headers: owner.headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().data).toHaveLength(2);
      expect(response.json().data).toEqual(expect.arrayContaining([
        expect.objectContaining({ kind: 'timesheet_period', startsOn: '2026-01-05', endsOn: '2026-01-18' }),
        expect.objectContaining({ kind: 'invoice_drafts', status: 'draft', draftCount: 1, totalCents: 10500 }),
      ]));
    } finally {
      await h.close();
    }
  });

  it('paginates completed report rows in SQL with stable page boundaries', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportPagination');
      const base = await baseRecords(h, owner, 2);
      await addVisit(h, owner, base, { date: '2026-01-30', status: 'completed' });
      await addVisit(h, owner, base, { date: '2026-01-31', status: 'scheduled' });

      const periodIds = [randomUUID(), randomUUID()];
      await h.context.current().insert(timesheetPeriodsTable).values(
        periodIds.map((id, index) => ({
          id,
          tenantId: owner.tenantId,
          startsOn: index === 0 ? '2026-01-05' : '2026-01-19',
          endsOn: index === 0 ? '2026-01-18' : '2026-02-01',
          status: 'approved' as const,
          submittedAt: NOW,
          submittedBy: owner.id,
          approvedAt: NOW,
          approvedBy: owner.id,
          ...audit(owner),
        })),
      );
      await h.context.current().insert(timesheetLinesTable).values(
        base.people.map((person, index) => ({
          id: randomUUID(),
          tenantId: owner.tenantId,
          periodId: periodIds[0] as string,
          caregiverId: person.id,
          engagement: 'employee' as const,
          visits: index + 1,
          scheduledMinutes: 600,
          actualMinutes: 600,
          payableMinutes: 600 + index,
          payRateCents: 4000,
          payCents: 40000,
          ...audit(owner),
        })),
      );

      const callOffIds = [randomUUID(), randomUUID()];
      const visitIds = [
        await addVisit(h, owner, base, { date: '2026-01-30', caregiverId: null }),
        await addVisit(h, owner, base, { date: '2026-01-31', caregiverId: null }),
      ];
      await h.context.current().insert(callOffsTable).values(
        visitIds.map((visitId, index) => ({
          id: callOffIds[index] as string,
          tenantId: owner.tenantId,
          visitId,
          caregiverId: personId(base, index),
          reason: `Reason ${index + 1}`,
          ...audit(owner),
        })),
      );

      await h.context.current().insert(credentialTypesTable).values({
        id: randomUUID(),
        tenantId: owner.tenantId,
        name: 'Required credential',
        mandatory: true,
        ...audit(owner),
      });

      const fetchPage = async (path: string, page: number) => {
        const response = await h.app.inject({
          method: 'GET',
          url: `${path}${path.includes('?') ? '&' : '?'}page=${page}&pageSize=1`,
          headers: owner.headers,
        });
        expect(response.statusCode, response.body).toBe(200);
        return response.json();
      };
      const visitPages = await Promise.all([
        fetchPage('/api/v1/reporting/reports/visit-counts?grouping=day', 1),
        fetchPage('/api/v1/reporting/reports/visit-counts?grouping=day', 2),
      ]);
      expect(visitPages.map((response) => response.pagination.totalItems)).toEqual([2, 2]);
      expect(visitPages[0].data[0].date).not.toBe(visitPages[1].data[0].date);

      const hoursPages = await Promise.all([
        fetchPage('/api/v1/reporting/reports/approved-work-hours', 1),
        fetchPage('/api/v1/reporting/reports/approved-work-hours', 2),
      ]);
      expect(hoursPages.map((response) => response.pagination.totalItems)).toEqual([2, 2]);
      expect(hoursPages[0].data[0].caregiverId).not.toBe(hoursPages[1].data[0].caregiverId);

      const replacementPages = await Promise.all([
        fetchPage('/api/v1/reporting/reports/replacement-activity', 1),
        fetchPage('/api/v1/reporting/reports/replacement-activity', 2),
      ]);
      expect(replacementPages.map((response) => response.pagination.totalItems)).toEqual([2, 2]);
      expect(replacementPages[0].data[0].callOffId).not.toBe(replacementPages[1].data[0].callOffId);

      const credentialPages = await Promise.all([
        fetchPage('/api/v1/reporting/reports/credential-status?asOf=2026-01-31', 1),
        fetchPage('/api/v1/reporting/reports/credential-status?asOf=2026-01-31', 2),
      ]);
      expect(credentialPages.map((response) => response.pagination.totalItems)).toEqual([2, 2]);
      expect(credentialPages[0].data[0].caregiverId).not.toBe(credentialPages[1].data[0].caregiverId);

      const periodPages = await Promise.all([
        fetchPage('/api/v1/reporting/reports/timesheets-drafts', 1),
        fetchPage('/api/v1/reporting/reports/timesheets-drafts', 2),
      ]);
      expect(periodPages.map((response) => response.pagination.totalItems)).toEqual([2, 2]);
      expect(periodPages[0].data[0].id).not.toBe(periodPages[1].data[0].id);
    } finally {
      await h.close();
    }
  });

  it('exports all matching rows and escapes spreadsheet formulas in CSV', async () => {
    const h = await createHarness(open);
    try {
      const owner = await h.agency('ReportCsv');
      const base = await baseRecords(h, owner);
      const visits = await Promise.all(
        Array.from({ length: 101 }, (_, index) =>
          addVisit(h, owner, base, {
            date: '2026-01-30',
            caregiverId: null,
            startMinute: 300 + index * 2,
            endMinute: 301 + index * 2,
          }),
        ),
      );
      await h.context.current().insert(callOffsTable).values(visits.map((visitId, index) => ({
        id: randomUUID(),
        tenantId: owner.tenantId,
        visitId,
        caregiverId: personId(base, 0),
        reason: index === 0 ? '=HYPERLINK("https://example.test")' : `Reason ${index}`,
        ...audit(owner),
      })));
      const response = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/replacement-activity/export?from=2026-01-30&to=2026-01-30',
        headers: owner.headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/csv');
      const lines = response.body.trim().split('\r\n');
      expect(lines).toHaveLength(102);
      const formulaRow = lines.find((line) => line.includes("'=HYPERLINK"));
      expect(formulaRow).toContain('""https://example.test""');
    } finally {
      await h.close();
    }
  });

  it('isolates populated report data between tenants', async () => {
    const h = await createHarness(open);
    try {
      const first = await h.agency('ReportTenantOne');
      const second = await h.agency('ReportTenantTwo');
      const base = await baseRecords(h, first);
      await addVisit(h, first, base, { date: '2026-01-30', status: 'completed' });
      const firstResponse = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/visit-counts?from=2026-01-30&to=2026-01-30',
        headers: first.headers,
      });
      const secondResponse = await h.app.inject({
        method: 'GET',
        url: '/api/v1/reporting/reports/visit-counts?from=2026-01-30&to=2026-01-30',
        headers: second.headers,
      });
      expect(firstResponse.statusCode, firstResponse.body).toBe(200);
      expect(secondResponse.statusCode, secondResponse.body).toBe(200);
      expect(firstResponse.json().pagination.totalItems).toBe(1);
      expect(secondResponse.json().data).toEqual([]);
      expect(secondResponse.json().pagination.totalItems).toBe(0);
    } finally {
      await h.close();
    }
  });
});
