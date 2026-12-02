import type { WallTime } from './zoned.js';

/** Time as the agency sees it. */
export interface AgencyClock {
  now(tenantId: string): Promise<WallTime>;
  toInstant(tenantId: string, wall: WallTime): Promise<Date>;
  /** Text like "2026-12-15 13:05" for an instant. */
  text(tenantId: string, instant: Date): Promise<string>;
}
