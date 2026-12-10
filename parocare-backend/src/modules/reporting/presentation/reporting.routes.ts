import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { authorize } from '../../../shared/application/records.js';
import { Permission as P } from '../../../shared/auth/permissions.js';
import { actorFrom } from '../../../shared/http/actor-from.js';
import { paginated, success } from '../../../shared/http/response.js';
import { paginatedSchema, successSchema } from '../../../shared/http/schemas.js';
import type { ReportingService } from '../application/reporting-service.js';
import { REPORT_IDS } from '../domain/reporting.js';
import { csvDocument } from './csv.js';

const dateRange = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

const reportFilter = dateRange.refine((value) => !value.from || !value.to || value.from <= value.to, {
  message: 'from must be on or before to',
});

const dashboardSchema = z.object({
  visitsRequiringVerification: z.number().int().nullable(),
  uncoveredVisits: z.number().int().nullable(),
  credentialExceptions: z.number().int().nullable(),
  timesheetsAwaitingAction: z.number().int().nullable(),
  openIncidents: z.number().int().nullable(),
  invoiceDrafts: z.number().int().nullable(),
});

const reportRow = z.record(z.string(), z.unknown());
const continuitySchema = z.object({
  items: z.array(z.object({
    clientId: z.uuid(),
    clientName: z.string(),
    completedVisits: z.number().int(),
    assignedCompletedVisits: z.number().int(),
    maxCaregiverVisits: z.number().int(),
    continuityRate: z.number(),
  })),
  pagination: z.object({
    page: z.number().int(),
    pageSize: z.number().int(),
    totalItems: z.number().int(),
  }),
  methodology: z.literal('most_frequent_caregiver'),
  version: z.literal('v1'),
});

function validateRange(filter: z.infer<typeof reportFilter>) {
  return {
    page: filter.page,
    pageSize: filter.pageSize,
    ...(filter.from ? { from: filter.from } : {}),
    ...(filter.to ? { to: filter.to } : {}),
  };
}

export function registerReportingRoutes(app: FastifyInstance, reporting: ReportingService): void {
  const routes = app.withTypeProvider<ZodTypeProvider>();
  const base = '/api/v1/reporting';

  routes.get(`${base}/dashboard`, {
    schema: { response: { 200: successSchema(dashboardSchema) } },
  }, async (request) =>
    success(request.id, await reporting.dashboard(actorFrom(request))),
  );

  routes.get(`${base}/reports/visit-counts`, {
    schema: {
      response: { 200: paginatedSchema(reportRow) },
      querystring: reportFilter.extend({ status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).optional(), grouping: z.enum(['status', 'day']).default('status') }),
    },
  }, async (request) => {
    const filter = validateRange(request.query);
    const result = await reporting.visitCounts(actorFrom(request), {
      ...filter,
      ...(request.query.status ? { status: request.query.status } : {}),
      grouping: request.query.grouping,
    });
    return paginated(request.id, result.items, result.pagination);
  });

  routes.get(`${base}/reports/approved-work-hours`, {
    schema: { response: { 200: paginatedSchema(reportRow) }, querystring: reportFilter.extend({ caregiverId: z.uuid().optional() }) },
  }, async (request) => {
    const base = validateRange(request.query);
    const result = await reporting.approvedWorkHours(actorFrom(request), {
      ...base,
      ...(request.query.caregiverId ? { caregiverId: request.query.caregiverId } : {}),
    });
    return paginated(request.id, result.items, result.pagination);
  });

  routes.get(`${base}/reports/continuity`, {
    schema: { response: { 200: successSchema(continuitySchema) }, querystring: reportFilter },
  }, async (request) => {
    const result = await reporting.continuity(actorFrom(request), validateRange(request.query));
    return success(request.id, result);
  });

  routes.get(`${base}/reports/replacement-activity`, {
    schema: { response: { 200: paginatedSchema(reportRow) }, querystring: reportFilter },
  }, async (request) => {
    const result = await reporting.replacementActivity(actorFrom(request), validateRange(request.query));
    return paginated(request.id, result.items, result.pagination);
  });

  routes.get(`${base}/reports/credential-status`, {
    schema: { response: { 200: paginatedSchema(reportRow) }, querystring: reportFilter.extend({ caregiverId: z.uuid().optional(), asOf: z.iso.date().optional() }) },
  }, async (request) => {
    const base = validateRange(request.query);
    const result = await reporting.credentialStatus(actorFrom(request), {
      ...base,
      ...(request.query.caregiverId ? { caregiverId: request.query.caregiverId } : {}),
      ...(request.query.asOf ? { asOf: request.query.asOf } : {}),
    });
    return paginated(request.id, result.items, result.pagination);
  });

  routes.get(`${base}/reports/timesheets-drafts`, {
    schema: { response: { 200: paginatedSchema(reportRow) }, querystring: reportFilter },
  }, async (request) => {
    const result = await reporting.timesheetsAndDrafts(actorFrom(request), validateRange(request.query));
    return paginated(request.id, result.items, result.pagination);
  });

  routes.get(`${base}/reports/:report/export`, {
    schema: {
      response: { 200: z.string() },
      params: z.strictObject({ report: z.enum(REPORT_IDS) }),
      querystring: reportFilter.extend({
        caregiverId: z.uuid().optional(),
        asOf: z.iso.date().optional(),
      }),
    },
  }, async (request, reply) => {
    const actor = actorFrom(request);
    authorize(actor, P.reporting.exports.create);
    const report = request.params.report;
    const filter = validateRange(request.query);
    const { headers, rows } = await reporting.exportRows(actor, report, {
      ...filter,
      grouping: 'status',
      ...(request.query.caregiverId ? { caregiverId: request.query.caregiverId } : {}),
      ...(request.query.asOf ? { asOf: request.query.asOf } : {}),
    });

    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${report}.csv"`);
    return reply.send(csvDocument(headers, rows));
  });
}
