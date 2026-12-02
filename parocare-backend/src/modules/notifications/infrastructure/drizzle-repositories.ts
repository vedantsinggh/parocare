import { and, asc, count, desc, eq, isNull } from 'drizzle-orm';

import type { DatabaseContext } from '../../../database/transaction.js';
import { pageOffset } from '../../../shared/pagination/page.js';
import type { Delivery } from '../domain/delivery.js';
import type {
  DeliveryRepository,
  Notification,
  NotificationRepository,
  PageQuery,
} from '../domain/repositories.js';
import { emailDeliveriesTable as deliveries, notificationsTable as inbox } from './tables.js';

type Owner = { tenantId: string; userId: string };

function ownedBy({ tenantId, userId }: Owner) {
  return and(eq(inbox.tenantId, tenantId), eq(inbox.userId, userId));
}

export class DrizzleNotificationRepository implements NotificationRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(notification: Notification): Promise<void> {
    await this.database.current().insert(inbox).values(notification);
  }

  async findById(id: string): Promise<Notification | null> {
    const rows = await this.database.current().select().from(inbox).where(eq(inbox.id, id));
    return rows[0] ?? null;
  }

  async list(
    owner: Owner,
    query: PageQuery & { unreadOnly: boolean },
  ): Promise<{ items: Notification[]; totalItems: number }> {
    const where = and(ownedBy(owner), query.unreadOnly ? isNull(inbox.readAt) : undefined);
    const items = await this.database
      .current()
      .select()
      .from(inbox)
      .where(where)
      .orderBy(desc(inbox.createdAt), asc(inbox.id))
      .limit(query.pageSize)
      .offset(pageOffset(query.page, query.pageSize));
    const totals = await this.database
      .current()
      .select({ total: count() })
      .from(inbox)
      .where(where);
    return { items, totalItems: Number(totals[0]?.total ?? 0) };
  }

  async countUnread(owner: Owner): Promise<number> {
    const rows = await this.database
      .current()
      .select({ total: count() })
      .from(inbox)
      .where(and(ownedBy(owner), isNull(inbox.readAt)));
    return Number(rows[0]?.total ?? 0);
  }

  async markRead(owner: Owner, id: string, at: Date): Promise<boolean> {
    const where = and(ownedBy(owner), eq(inbox.id, id));
    // Keeps the first time it was read.
    await this.database
      .current()
      .update(inbox)
      .set({ readAt: at })
      .where(and(where, isNull(inbox.readAt)));
    const rows = await this.database.current().select({ id: inbox.id }).from(inbox).where(where);
    return rows.length === 1;
  }

  async markAllRead(owner: Owner, at: Date): Promise<void> {
    await this.database
      .current()
      .update(inbox)
      .set({ readAt: at })
      .where(and(ownedBy(owner), isNull(inbox.readAt)));
  }
}

export class DrizzleDeliveryRepository implements DeliveryRepository {
  constructor(private readonly database: DatabaseContext) {}

  async insert(delivery: Delivery): Promise<void> {
    await this.database.current().insert(deliveries).values(delivery);
  }

  async save(delivery: Delivery): Promise<void> {
    await this.database
      .current()
      .update(deliveries)
      .set(delivery)
      .where(eq(deliveries.id, delivery.id));
  }

  async findForUpdate(id: string): Promise<Delivery | null> {
    const rows = await this.database
      .current()
      .select()
      .from(deliveries)
      .where(eq(deliveries.id, id))
      .for('update');
    return rows[0] ?? null;
  }

  async cancelPending(userId: string, kind: string, at: Date): Promise<void> {
    await this.database
      .current()
      .update(deliveries)
      .set({ status: 'cancelled', updatedAt: at })
      .where(
        and(
          eq(deliveries.userId, userId),
          eq(deliveries.kind, kind),
          eq(deliveries.status, 'pending'),
        ),
      );
  }

  async clearFollowUps(userId: string, kind: string, at: Date): Promise<void> {
    await this.database
      .current()
      .update(deliveries)
      .set({ needsFollowUp: false, updatedAt: at })
      .where(
        and(
          eq(deliveries.userId, userId),
          eq(deliveries.kind, kind),
          eq(deliveries.needsFollowUp, true),
        ),
      );
  }

  async listFollowUps(
    tenantId: string,
    query: PageQuery,
  ): Promise<{ items: Delivery[]; totalItems: number }> {
    const where = and(eq(deliveries.tenantId, tenantId), eq(deliveries.needsFollowUp, true));
    const items = await this.database
      .current()
      .select()
      .from(deliveries)
      .where(where)
      .orderBy(desc(deliveries.createdAt), asc(deliveries.id))
      .limit(query.pageSize)
      .offset(pageOffset(query.page, query.pageSize));
    const totals = await this.database
      .current()
      .select({ total: count() })
      .from(deliveries)
      .where(where);
    return { items, totalItems: Number(totals[0]?.total ?? 0) };
  }
}
