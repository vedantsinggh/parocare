/**
 * Conversions between instants and an agency's wall clock. Zone rules come from a bundled
 * database: Node's own copy can be out of date, and was wrong for BC after November 2026.
 */
import moment from 'moment-timezone';

import { MINUTES_PER_DAY } from '../eligibility/dates.js';

const MINUTE_MS = 60_000;

export type WallTime = { date: string; minute: number };

export function isTimezone(name: string): boolean {
  return moment.tz.zone(name) !== null;
}

/** Minutes to add to UTC to get the wall clock. */
function offsetMinutes(timezone: string, instant: number): number {
  const zone = moment.tz.zone(timezone);
  if (!zone) {
    throw new Error(`Unknown timezone ${timezone}`);
  }
  return -zone.utcOffset(instant);
}

export function toWall(timezone: string, instant: Date): WallTime {
  const ms = instant.getTime() + offsetMinutes(timezone, instant.getTime()) * MINUTE_MS;
  const iso = new Date(ms).toISOString();
  return {
    date: iso.slice(0, 10),
    minute: Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)),
  };
}

/**
 * The instant of a wall-clock time. Minutes may run past midnight. A time skipped by a clock
 * change moves forward; a repeated one takes its first occurrence.
 */
export function toInstant(timezone: string, { date, minute }: WallTime): Date {
  const naive = Date.parse(`${date}T00:00:00Z`) + minute * MINUTE_MS;
  const day = MINUTES_PER_DAY * MINUTE_MS;
  const before = naive - offsetMinutes(timezone, naive - day) * MINUTE_MS;
  const after = naive - offsetMinutes(timezone, naive + day) * MINUTE_MS;
  const valid = [before, after].filter(
    (instant) => instant + offsetMinutes(timezone, instant) * MINUTE_MS === naive,
  );
  return new Date(valid.length > 0 ? Math.min(...valid) : before);
}

/** "2026-12-15 13:05", for showing without further conversion. */
export function wallText(timezone: string, instant: Date): string {
  const { date, minute } = toWall(timezone, instant);
  return `${date} ${timeText(minute)}`;
}

/** "4 Dec 2026", for a calendar date in a message. */
export function dayText(date: string): string {
  return moment.utc(date, 'YYYY-MM-DD', true).format('D MMM YYYY');
}

export function timeText(minute: number): string {
  const value = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}
