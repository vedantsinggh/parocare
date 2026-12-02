import type { Data } from '../../records/api';

export type Week = Data<'/api/v1/schedule/week'>;
export type Visit = Week['visits'][number];
export type Person = Data<'/api/v1/schedule/people'>[number];
export type Check = Data<'/api/v1/schedule/check', 'post'>;
export type Summary = Data<'/api/v1/schedule/publication'>;
export type Evidence = Data<'/api/v1/schedule/visits/{id}/evidence'>;

export type Tone = 'assigned' | 'open' | 'problem' | 'done' | 'cancelled';

export function toneOf(visit: Visit): Tone {
  if (visit.status === 'cancelled') {
    return 'cancelled';
  }
  if (visit.problems.length > 0) {
    return 'problem';
  }
  if (visit.status !== 'scheduled') {
    return 'done';
  }
  return visit.caregiverId ? 'assigned' : 'open';
}

export const TONE_LABELS: Record<Tone, string> = {
  assigned: 'Assigned',
  open: 'Open',
  problem: 'Problem',
  done: 'Started or done',
  cancelled: 'Cancelled',
};

export type View = 'client' | 'caregiver' | 'open' | 'problems';

export type Row = { key: string; label: string; visits: Visit[] };

/** Groups a week for display: by client or by caregiver, or only what needs attention. */
export function rowsFor(view: View, visits: readonly Visit[]): Row[] {
  const shown = visits.filter((visit) => {
    const tone = toneOf(visit);
    if (view === 'open') {
      return tone !== 'cancelled' && tone !== 'done' && !visit.caregiverId;
    }
    return view === 'problems' ? tone === 'problem' : true;
  });
  const rows = new Map<string, Row>();
  for (const visit of shown) {
    const byCaregiver = view === 'caregiver';
    const key = byCaregiver ? (visit.caregiverId ?? '') : visit.clientId;
    const label = byCaregiver ? (visit.caregiverName ?? 'Open shifts') : visit.clientName;
    const row = rows.get(key) ?? { key, label, visits: [] };
    row.visits.push(visit);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) =>
    a.key === '' ? -1 : b.key === '' ? 1 : a.label.localeCompare(b.label),
  );
}
