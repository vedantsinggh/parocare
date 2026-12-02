import type { Availability } from './model';

const DAY = 24 * 60;

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** Midnight at the end of a day shows as 00:00, which time inputs can hold. */
export function toTime(minute: number): string {
  const value = minute % DAY;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}

function toMinute(time: string): number {
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export type WeeklyRow = { weekday: number; start: string; end: string };
export type ExceptionRow = { date: string; available: boolean; start: string; end: string };

function range(row: { start: string; end: string }) {
  const end = toMinute(row.end);
  return { startMinute: toMinute(row.start), endMinute: end === 0 ? DAY : end };
}

export function toRows(availability: Availability) {
  const times = (item: { startMinute: number; endMinute: number }) => ({
    start: toTime(item.startMinute),
    end: toTime(item.endMinute),
  });
  return {
    weekly: availability.weekly.map((item) => ({ weekday: item.weekday, ...times(item) })),
    exceptions: availability.exceptions.map((item) => ({
      date: item.date,
      available: item.available,
      ...times(item),
    })),
  };
}

/** Null if a row is incomplete or ends before it starts. */
export function fromRows(weekly: WeeklyRow[], exceptions: ExceptionRow[]) {
  const all = [...weekly, ...exceptions];
  const incomplete =
    all.some((row) => !row.start || !row.end) || exceptions.some((row) => !row.date);
  if (incomplete || all.some((row) => range(row).endMinute <= range(row).startMinute)) {
    return null;
  }
  return {
    weekly: weekly.map((row) => ({ weekday: row.weekday, ...range(row) })),
    exceptions: exceptions.map((row) => ({
      date: row.date,
      available: row.available,
      ...range(row),
    })),
  };
}
