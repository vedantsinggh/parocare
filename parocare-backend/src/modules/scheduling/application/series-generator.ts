import type { Kind, Records } from '../../../shared/application/records.js';
import { addDays } from '../../../shared/eligibility/dates.js';
import { ConflictError, DomainError } from '../../../shared/errors/domain-error.js';
import type { ActorContext } from '../../../shared/http/actor.js';
import type { Outbox } from '../../../shared/outbox/outbox.js';
import type { AgencyClock } from '../../../shared/time/agency-clock.js';
import { occursOn, type Visit, type VisitSeries } from '../domain/visit.js';
import { OPEN, type VisitEditor } from './visit-editor.js';

export const EXTEND_SERIES = 'scheduling.series.extendRequested';
/** How far ahead visits exist. A weekly event keeps it topped up. */
export const HORIZON_DAYS = 12 * 7;
const EXTEND_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

export type Generated = { created: number; leftOpen: Array<{ date: string; reason: string }> };

export class SeriesGenerator {
  constructor(
    private readonly series: Kind<VisitSeries>,
    private readonly editor: VisitEditor,
    private readonly records: Records,
    private readonly clock: AgencyClock,
    private readonly outbox: Outbox,
  ) {}

  /** Creates the missing visits up to the horizon. Hold the series or have just created it. */
  async generate(actor: ActorContext, series: VisitSeries): Promise<Generated> {
    const { tenantId } = series;
    const { date: today } = await this.clock.now(tenantId);
    const result: Generated = { created: 0, leftOpen: [] };
    const start = [today, series.startsOn, addDays(series.generatedThrough ?? '2000-01-01', 1)]
      .sort()
      .at(-1) as string;
    const horizon = addDays(today, HORIZON_DAYS);
    const end = series.endsOn !== null && series.endsOn < horizon ? series.endsOn : horizon;
    if (start > end) {
      return result;
    }
    const board = await this.editor.board(tenantId, {
      from: start,
      to: end,
      clientIds: [series.clientId],
    });
    // Nothing new while the client is away. Generation resumes when they return.
    if (!board.client(series.clientId)?.active) {
      return result;
    }
    if (series.caregiverId) {
      await this.editor.lockCaregiver(tenantId, series.caregiverId);
    }
    for (let date = start; date <= end; date = addDays(date, 1)) {
      if (!occursOn(series, date)) {
        continue;
      }
      const visit = this.records.build<Visit>(actor, {
        clientId: series.clientId,
        locationId: series.locationId,
        startMinute: series.startMinute,
        endMinute: series.endMinute,
        service: series.service,
        instructions: series.instructions,
        date,
        seriesId: series.id,
        seriesDate: date,
        isException: false,
        status: 'scheduled',
        publishedAt: null,
        escalatedAt: null,
        cancelReason: null,
        ...OPEN,
      });
      if (series.caregiverId) {
        try {
          Object.assign(
            visit,
            this.editor.decide(actor, board, visit, series.caregiverId, 'assign', null),
          );
        } catch (error) {
          result.leftOpen.push({ date, reason: this.reason(error) });
        }
      }
      try {
        await this.editor.kind.store.insert(visit);
      } catch (error) {
        if (!(error instanceof ConflictError)) {
          throw error;
        }
        Object.assign(visit, OPEN);
        await this.editor.kind.store.insert(visit);
        result.leftOpen.push({ date, reason: error.message });
      }
      board.put(visit);
      result.created += 1;
    }
    await this.records.change(
      this.series,
      actor,
      series.id,
      series.version,
      { generatedThrough: end },
      'generated',
    );
    return result;
  }

  scheduleExtension(tenantId: string, seriesId: string, now: Date): Promise<void> {
    return this.outbox.publish({
      tenantId,
      type: EXTEND_SERIES,
      payload: { seriesId },
      occurredAt: new Date(now.getTime() + EXTEND_EVERY_MS),
    });
  }

  /** Handles the weekly event, and books the next one while the series lasts. */
  async extend(tenantId: string, seriesId: string): Promise<void> {
    const series = await this.series.store.lock(tenantId, seriesId);
    const { date: today } = await this.clock.now(tenantId);
    if (!series || (series.endsOn !== null && series.endsOn < today)) {
      return;
    }
    const actor: ActorContext = {
      tenantId,
      actorId: series.createdBy,
      roles: [],
      permissions: [],
      requestId: 'series-extension',
    };
    await this.generate(actor, series);
    await this.scheduleExtension(tenantId, seriesId, this.records.now());
  }

  private reason(error: unknown): string {
    if (error instanceof DomainError) {
      return error.message;
    }
    throw error;
  }
}
