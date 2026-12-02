/**
 * Phase 1 permission catalog.
 * Format: module.submodule.action
 * Add new strings only here. Screens import constants; they never invent literals.
 */
export const Permission = {
  clients: {
    records: {
      create: 'clients.records.create',
      read: 'clients.records.read',
      update: 'clients.records.update',
      changeStatus: 'clients.records.changeStatus',
    },
    contacts: {
      create: 'clients.contacts.create',
      read: 'clients.contacts.read',
      update: 'clients.contacts.update',
      delete: 'clients.contacts.delete',
    },
    requirements: {
      read: 'clients.requirements.read',
      update: 'clients.requirements.update',
    },
    locations: {
      create: 'clients.locations.create',
      read: 'clients.locations.read',
      update: 'clients.locations.update',
    },
  },
  caregivers: {
    profiles: {
      create: 'caregivers.profiles.create',
      read: 'caregivers.profiles.read',
      update: 'caregivers.profiles.update',
    },
    engagements: {
      read: 'caregivers.engagements.read',
      update: 'caregivers.engagements.update',
    },
    credentials: {
      create: 'caregivers.credentials.create',
      read: 'caregivers.credentials.read',
      update: 'caregivers.credentials.update',
    },
    availability: {
      read: 'caregivers.availability.read',
      update: 'caregivers.availability.update',
    },
    timeOff: {
      create: 'caregivers.timeOff.create',
      read: 'caregivers.timeOff.read',
      approve: 'caregivers.timeOff.approve',
    },
  },
  scheduling: {
    visits: {
      create: 'scheduling.visits.create',
      read: 'scheduling.visits.read',
      update: 'scheduling.visits.update',
      cancel: 'scheduling.visits.cancel',
    },
    series: {
      create: 'scheduling.series.create',
      read: 'scheduling.series.read',
      update: 'scheduling.series.update',
    },
    assignments: {
      read: 'scheduling.assignments.read',
      assign: 'scheduling.assignments.assign',
      override: 'scheduling.assignments.override',
    },
    publication: {
      publish: 'scheduling.publication.publish',
    },
  },
  coverage: {
    callOffs: {
      create: 'coverage.callOffs.create',
      read: 'coverage.callOffs.read',
    },
    offers: {
      create: 'coverage.offers.create',
      read: 'coverage.offers.read',
      confirm: 'coverage.offers.confirm',
    },
    suggestions: {
      read: 'coverage.suggestions.read',
    },
  },
  verification: {
    clock: {
      create: 'verification.clock.create',
      read: 'verification.clock.read',
      correct: 'verification.clock.correct',
    },
    exceptions: {
      read: 'verification.exceptions.read',
      review: 'verification.exceptions.review',
    },
    notes: {
      create: 'verification.notes.create',
      read: 'verification.notes.read',
      update: 'verification.notes.update',
    },
  },
  incidents: {
    records: {
      create: 'incidents.records.create',
      read: 'incidents.records.read',
      update: 'incidents.records.update',
      resolve: 'incidents.records.resolve',
    },
  },
  timesheets: {
    periods: {
      read: 'timesheets.periods.read',
      submit: 'timesheets.periods.submit',
      approve: 'timesheets.periods.approve',
    },
    payables: {
      read: 'timesheets.payables.read',
    },
  },
  billing: {
    agreements: {
      read: 'billing.agreements.read',
      update: 'billing.agreements.update',
    },
    drafts: {
      create: 'billing.drafts.create',
      read: 'billing.drafts.read',
      update: 'billing.drafts.update',
    },
  },
  /** A caregiver's own records only. The API derives whose from the signed-in user. */
  selfService: {
    schedule: {
      read: 'selfService.schedule.read',
    },
    offers: {
      respond: 'selfService.offers.respond',
    },
    visits: {
      clock: 'selfService.visits.clock',
    },
    notes: {
      create: 'selfService.notes.create',
    },
    timeOff: {
      create: 'selfService.timeOff.create',
    },
  },
  notifications: {
    inbox: {
      read: 'notifications.inbox.read',
      update: 'notifications.inbox.update',
    },
    deliveries: {
      read: 'notifications.deliveries.read',
      resolve: 'notifications.deliveries.resolve',
    },
  },
  reporting: {
    dashboard: {
      read: 'reporting.dashboard.read',
    },
    exports: {
      create: 'reporting.exports.create',
    },
  },
  identity: {
    accounts: {
      invite: 'identity.accounts.invite',
      read: 'identity.accounts.read',
      update: 'identity.accounts.update',
      deactivate: 'identity.accounts.deactivate',
    },
    grants: {
      read: 'identity.grants.read',
      update: 'identity.grants.update',
    },
  },
  agency: {
    settings: {
      read: 'agency.settings.read',
      update: 'agency.settings.update',
    },
  },
} as const;

/** Platform catalog for apps/admin only. Do not import from apps/web. */
export const PlatformPermission = {
  agencies: {
    create: 'platform.agencies.create',
    read: 'platform.agencies.read',
    activate: 'platform.agencies.activate',
    suspend: 'platform.agencies.suspend',
  },
  supportSessions: {
    start: 'platform.supportSessions.start',
    read: 'platform.supportSessions.read',
  },
} as const;

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) {
      collectStrings(child, out);
    }
  }
}

/** Flat list of every agency-app permission string. */
export function listAgencyPermissions(): readonly string[] {
  const values: string[] = [];
  collectStrings(Permission, values);
  return values;
}

/** Flat list of every platform permission string. */
export function listPlatformPermissions(): readonly string[] {
  const values: string[] = [];
  collectStrings(PlatformPermission, values);
  return values;
}

/** Flat list of every catalog string. */
export function listAllPermissions(): readonly string[] {
  return [...listAgencyPermissions(), ...listPlatformPermissions()];
}
