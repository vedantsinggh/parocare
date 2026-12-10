import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import {
  auditLogTable,
  idempotencyKeysTable,
  outboxEventsTable,
  supportSessionsTable,
} from './platform.tables.js';
import {
  oneTimeTokensTable,
  operatorsTable,
  sessionsTable,
  userPermissionsTable,
  userRolesTable,
  usersTable,
} from '../modules/identity/infrastructure/tables.js';
import {
  emailDeliveriesTable,
  notificationsTable,
} from '../modules/notifications/infrastructure/tables.js';
import {
  availabilityTable,
  caregiversTable,
  credentialsTable,
  credentialTypesTable,
  engagementsTable,
  timeOffTable,
} from '../modules/caregivers/infrastructure/tables.js';
import {
  clientContactsTable,
  clientLocationsTable,
  clientRequirementsTable,
  clientsTable,
  clientStatusHistoryTable,
} from '../modules/clients/infrastructure/tables.js';
import { callOffsTable, offersTable } from '../modules/coverage/infrastructure/tables.js';
import { visitSeriesTable, visitsTable } from '../modules/scheduling/infrastructure/tables.js';
import {
  clockEventsTable,
  visitNotesTable,
  visitReviewsTable,
} from '../modules/verification/infrastructure/tables.js';
import {
  agreementsTable,
  draftLinesTable,
  draftsTable,
} from '../modules/billing/infrastructure/tables.js';
import {
  incidentEntriesTable,
  incidentsTable,
} from '../modules/incidents/infrastructure/tables.js';
import {
  timesheetLinesTable,
  timesheetPeriodsTable,
} from '../modules/timesheets/infrastructure/tables.js';
import { agenciesTable } from './agencies.table.js';

export const schema = {
  agencies: agenciesTable,
  users: usersTable,
  userRoles: userRolesTable,
  userPermissions: userPermissionsTable,
  oneTimeTokens: oneTimeTokensTable,
  sessions: sessionsTable,
  operators: operatorsTable,
  notifications: notificationsTable,
  emailDeliveries: emailDeliveriesTable,
  clients: clientsTable,
  clientContacts: clientContactsTable,
  clientLocations: clientLocationsTable,
  clientRequirements: clientRequirementsTable,
  clientStatusHistory: clientStatusHistoryTable,
  caregivers: caregiversTable,
  engagements: engagementsTable,
  credentialTypes: credentialTypesTable,
  credentials: credentialsTable,
  availability: availabilityTable,
  timeOff: timeOffTable,
  visitSeries: visitSeriesTable,
  visits: visitsTable,
  callOffs: callOffsTable,
  offers: offersTable,
  clockEvents: clockEventsTable,
  visitNotes: visitNotesTable,
  visitReviews: visitReviewsTable,
  timesheetPeriods: timesheetPeriodsTable,
  timesheetLines: timesheetLinesTable,
  agreements: agreementsTable,
  drafts: draftsTable,
  draftLines: draftLinesTable,
  incidents: incidentsTable,
  incidentEntries: incidentEntriesTable,
  auditLog: auditLogTable,
  outboxEvents: outboxEventsTable,
  idempotencyKeys: idempotencyKeysTable,
  supportSessions: supportSessionsTable,
};

export type AppSchema = typeof schema;
export type AppDatabase = PostgresJsDatabase<AppSchema>;
