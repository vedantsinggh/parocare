import type { CaregiverLookup } from '../../../shared/application/ports.js';
import type { Notifier } from '../../../shared/notifications/ports.js';
import { timeText } from '../../../shared/time/zoned.js';
import { termsChanged, type Visit } from '../domain/visit.js';
import type { VisitChange } from './ports.js';

/** Messages never name a client: email is not private enough. */
function when(visit: Visit): string {
  return `${visit.date}, ${timeText(visit.startMinute)}–${timeText(visit.endMinute)}`;
}

export class VisitNotices {
  constructor(
    private readonly notifier: Notifier,
    private readonly caregivers: CaregiverLookup,
  ) {}

  /** Tells caregivers about a change to a visit they have already been told about. */
  async changed({ before, after }: VisitChange): Promise<void> {
    const had = before.publishedAt && before.status !== 'cancelled' ? before.caregiverId : null;
    const has = after.publishedAt && after.status !== 'cancelled' ? after.caregiverId : null;
    if (had && had !== has) {
      await this.tell(before, had, 'A visit was removed', `No longer yours: ${when(before)}.`);
    }
    if (has && has !== had) {
      await this.tell(after, has, 'You have a new visit', `${when(after)}.`);
    }
    if (has && has === had && termsChanged(before, after)) {
      await this.tell(
        after,
        has,
        'A visit changed',
        `Was ${when(before)}. Now ${when(after)}. Check the details in Parocare.`,
      );
    }
  }

  /** A change to a whole series: one message per caregiver, however many visits. */
  async changedTogether(changes: readonly VisitChange[]): Promise<void> {
    const [only] = changes;
    if (changes.length <= 1) {
      return only ? this.changed(only) : undefined;
    }
    const counts = new Map<string, { removed: number; added: number; changed: number }>();
    const count = (id: string, what: 'removed' | 'added' | 'changed') => {
      const entry = counts.get(id) ?? { removed: 0, added: 0, changed: 0 };
      entry[what] += 1;
      counts.set(id, entry);
    };
    for (const { before, after } of changes) {
      const had = before.publishedAt && before.status !== 'cancelled' ? before.caregiverId : null;
      const has = after.publishedAt && after.status !== 'cancelled' ? after.caregiverId : null;
      if (had && had !== has) {
        count(had, 'removed');
      }
      if (has && has !== had) {
        count(has, 'added');
      }
      if (has && has === had && termsChanged(before, after)) {
        count(has, 'changed');
      }
    }
    for (const [caregiverId, { removed, added, changed }] of counts) {
      const parts = [
        removed ? `${removed} removed` : '',
        added ? `${added} added` : '',
        changed ? `${changed} changed` : '',
      ].filter(Boolean);
      const first = changes[0] as VisitChange;
      await this.tell(
        first.after,
        caregiverId,
        'Your schedule changed',
        `Visits: ${parts.join(', ')}. Check your schedule in Parocare.`,
      );
    }
  }

  /** One message per caregiver. Returns those who have no account to tell. */
  async published(tenantId: string, visits: readonly Visit[]): Promise<string[]> {
    const groups = new Map<string, Visit[]>();
    for (const visit of visits) {
      if (visit.caregiverId) {
        groups.set(visit.caregiverId, [...(groups.get(visit.caregiverId) ?? []), visit]);
      }
    }
    const people = await this.caregivers.facts(tenantId, [...groups.keys()]);
    const unreachable: string[] = [];
    for (const person of people) {
      const own = groups.get(person.id) ?? [];
      if (!person.userId) {
        unreachable.push(person.name);
        continue;
      }
      await this.notifier.notify({
        tenantId,
        userIds: [person.userId],
        category: 'schedule',
        title: 'Your schedule was published',
        body: `You have ${own.length} new ${own.length === 1 ? 'visit' : 'visits'}. The first is ${own[0] ? when(own[0]) : ''}.`,
        link: '/my/schedule',
        email: true,
      });
    }
    return unreachable;
  }

  private async tell(visit: Visit, caregiverId: string, title: string, body: string) {
    const [person] = await this.caregivers.facts(visit.tenantId, [caregiverId]);
    if (person?.userId) {
      await this.notifier.notify({
        tenantId: visit.tenantId,
        userIds: [person.userId],
        category: 'schedule',
        title,
        body,
        link: '/my/schedule',
        email: true,
      });
    }
  }
}
