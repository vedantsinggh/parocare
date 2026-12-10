export type ContinuityVisit = {
  clientId: string;
  caregiverId: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
};

export type ContinuityInput = {
  visits: readonly ContinuityVisit[];
};

export type ContinuityRow = {
  clientId: string;
  completedVisits: number;
  assignedCompletedVisits: number;
  maxCaregiverVisits: number;
  continuityRate: number;
};

export type ContinuityResult = {
  methodology: 'most_frequent_caregiver';
  version: 'v1';
  rows: ContinuityRow[];
};

/** Provisional v1 continuity: completed visits, with unassigned visits in the denominator. */
export interface ContinuityMethodology {
  readonly methodology: 'most_frequent_caregiver';
  readonly version: 'v1';
  calculate(input: ContinuityInput): ContinuityResult;
}

export type WorkedContinuityVisit = {
  clientId: string;
  caregiverId: string | null;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  state: 'pending' | 'clean' | 'needsReview' | 'reviewed';
  verificationAction: 'accepted' | 'corrected' | 'notWorked' | null;
};

export function isVerifiedCompletedVisit(
  visit: WorkedContinuityVisit,
): boolean {
  return (
    visit.status === 'completed' &&
    (visit.state === 'clean' || visit.state === 'reviewed') &&
    visit.verificationAction !== 'notWorked'
  );
}

export class MostFrequentCaregiverV1 implements ContinuityMethodology {
  readonly methodology = 'most_frequent_caregiver' as const;
  readonly version = 'v1' as const;

  calculate(input: ContinuityInput): ContinuityResult {
    const completed = new Map<string, ContinuityVisit[]>();
    for (const visit of input.visits) {
      if (visit.status !== 'completed') continue;
      const rows = completed.get(visit.clientId) ?? [];
      rows.push(visit);
      completed.set(visit.clientId, rows);
    }

    const rows = [...completed.entries()].flatMap(([clientId, visits]) => {
      if (visits.length === 0) return [];
      const counts = new Map<string, number>();
      let assignedCompletedVisits = 0;
      for (const visit of visits) {
        if (visit.caregiverId === null) continue;
        assignedCompletedVisits += 1;
        counts.set(visit.caregiverId, (counts.get(visit.caregiverId) ?? 0) + 1);
      }
      const maxCaregiverVisits = Math.max(0, ...counts.values());
      return [{
        clientId,
        completedVisits: visits.length,
        assignedCompletedVisits,
        maxCaregiverVisits,
        continuityRate:
          visits.length === 0 ? 0 : Math.round((maxCaregiverVisits / visits.length) * 10000) / 100,
      }];
    });

    return { methodology: this.methodology, version: this.version, rows };
  }
}
