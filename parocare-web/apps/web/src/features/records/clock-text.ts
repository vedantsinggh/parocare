/** Times arrive as the agency's wall clock and are shown as they are, never converted. */

const DAY = 24 * 60;

export function timeText(minute: number): string {
  const value = minute % DAY;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${pad(Math.floor(value / 60))}:${pad(value % 60)}`;
}

export function timeRange(visit: { startMinute: number; endMinute: number }): string {
  const overnight = visit.endMinute > DAY ? ' (next day)' : '';
  return `${timeText(visit.startMinute)}–${timeText(visit.endMinute)}${overnight}`;
}

/** Minutes of a visit. An end at or before the start is the next day. */
export function toMinutes(start: string, end: string): { startMinute: number; endMinute: number } {
  const parse = (value: string) => {
    const [hour = 0, minute = 0] = value.split(':').map(Number);
    return hour * 60 + minute;
  };
  const startMinute = parse(start);
  const endMinute = parse(end);
  return { startMinute, endMinute: endMinute > startMinute ? endMinute : endMinute + DAY };
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export function hoursText(minutes: number): string {
  return `${Math.round((minutes / 60) * 100) / 100}h`;
}
