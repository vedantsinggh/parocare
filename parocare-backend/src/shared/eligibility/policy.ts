/**
 * Whether a caregiver can take a visit. Assignment, suggestions and offer confirmation all
 * use this one policy. It reads only what it is given.
 */
import { coversDate, type CredentialDates } from './credentials.js';
import { addDays, MINUTES_PER_DAY, weekday } from './dates.js';

export type TimeRange = { startMinute: number; endMinute: number };

export type EngagementPeriod = {
  type: 'employee' | 'contractor';
  startsOn: string;
  endsOn: string | null;
};

export type VisitSlot = TimeRange & {
  date: string;
};

export type EligibilityInput = {
  /** An end past midnight is written as more than 1440 minutes. */
  visit: VisitSlot;
  client: {
    requiredCredentials: ReadonlyArray<{ typeId: string; name: string }>;
    requiredSkills: readonly string[];
    excludedCaregiverIds: readonly string[];
  };
  /** Credentials every caregiver of the agency must hold. */
  agencyCredentials: ReadonlyArray<{ typeId: string; name: string }>;
  caregiver: {
    id: string;
    active: boolean;
    skills: readonly string[];
    engagements: ReadonlyArray<{ startsOn: string; endsOn: string | null }>;
    credentials: ReadonlyArray<CredentialDates & { typeId: string }>;
    weekly: ReadonlyArray<TimeRange & { weekday: number }>;
    exceptions: ReadonlyArray<TimeRange & { date: string; available: boolean }>;
    approvedTimeOff: ReadonlyArray<{ startsOn: string; endsOn: string }>;
    preferredWeeklyMinutes: number | null;
    /** Already assigned in the visit's week, not counting this visit. */
    scheduledWeeklyMinutes: number;
    otherVisits: readonly VisitSlot[];
  };
};

export type FindingCode =
  | 'inactive'
  | 'notEngaged'
  | 'excluded'
  | 'doubleBooked'
  | 'timeOff'
  | 'unavailable'
  | 'availabilityUnknown'
  | 'credentialMissing'
  | 'credentialExpired'
  | 'skillMissing'
  | 'abovePreferredHours'
  | 'travelUnknown';

export type Finding = {
  severity: 'block' | 'warning';
  code: FindingCode;
  message: string;
};

export type Eligibility = {
  outcome: 'eligible' | 'warning' | 'blocked';
  findings: Finding[];
};

/** A visit cut at midnight, so each part can be checked against its own date. */
function days(visit: VisitSlot): VisitSlot[] {
  const parts: VisitSlot[] = [];
  for (let offset = 0; offset * MINUTES_PER_DAY < visit.endMinute; offset += 1) {
    const base = offset * MINUTES_PER_DAY;
    const startMinute = Math.max(visit.startMinute - base, 0);
    const endMinute = Math.min(visit.endMinute - base, MINUTES_PER_DAY);
    if (endMinute > startMinute) {
      parts.push({ date: addDays(visit.date, offset), startMinute, endMinute });
    }
  }
  return parts;
}

function overlaps(left: TimeRange, right: TimeRange): boolean {
  return left.startMinute < right.endMinute && right.startMinute < left.endMinute;
}

/** True when the ranges together cover the whole of `wanted` without a gap. */
function covers(ranges: readonly TimeRange[], wanted: TimeRange): boolean {
  let reached = wanted.startMinute;
  for (const range of [...ranges].sort((a, b) => a.startMinute - b.startMinute)) {
    if (range.startMinute <= reached) {
      reached = Math.max(reached, range.endMinute);
    }
  }
  return reached >= wanted.endMinute;
}

type Availability = 'available' | 'unavailable' | 'unknown';

/** A dated exception outranks the weekly pattern. */
function availabilityOn(caregiver: EligibilityInput['caregiver'], part: VisitSlot): Availability {
  const dated = caregiver.exceptions.filter((item) => item.date === part.date);
  if (dated.some((item) => !item.available && overlaps(item, part))) {
    return 'unavailable';
  }
  const extra = dated.filter((item) => item.available);
  if (covers(extra, part)) {
    return 'available';
  }
  if (caregiver.weekly.length === 0) {
    return 'unknown';
  }
  const pattern = caregiver.weekly.filter((item) => item.weekday === weekday(part.date));
  return covers([...pattern, ...extra], part) ? 'available' : 'unavailable';
}

export function checkEligibility(input: EligibilityInput): Eligibility {
  const { visit, client, caregiver } = input;
  const findings: Finding[] = [];
  const block = (code: FindingCode, message: string) =>
    findings.push({ severity: 'block', code, message });
  const warn = (code: FindingCode, message: string) =>
    findings.push({ severity: 'warning', code, message });
  const parts = days(visit);
  const dates = parts.map((part) => part.date);

  if (!caregiver.active) {
    block('inactive', 'This caregiver is inactive');
  }
  const engaged = dates.every((date) =>
    caregiver.engagements.some(
      (item) => item.startsOn <= date && (item.endsOn === null || item.endsOn >= date),
    ),
  );
  if (!engaged) {
    block('notEngaged', 'No employee or contractor engagement covers this date');
  }
  if (client.excludedCaregiverIds.includes(caregiver.id)) {
    block('excluded', 'The client has excluded this caregiver');
  }
  const clash = caregiver.otherVisits
    .flatMap(days)
    .some((other) => parts.some((part) => part.date === other.date && overlaps(part, other)));
  if (clash) {
    block('doubleBooked', 'Already assigned to a visit at this time');
  }
  if (
    caregiver.approvedTimeOff.some((off) =>
      dates.some((date) => off.startsOn <= date && off.endsOn >= date),
    )
  ) {
    block('timeOff', 'Approved time off covers this date');
  }
  const availability = parts.map((part) => availabilityOn(caregiver, part));
  if (availability.includes('unavailable')) {
    block('unavailable', 'Not available at this time');
  } else if (availability.includes('unknown')) {
    warn('availabilityUnknown', 'No availability is recorded');
  }

  const required = new Map(
    [...input.agencyCredentials, ...client.requiredCredentials].map((item) => [
      item.typeId,
      item.name,
    ]),
  );
  for (const [typeId, name] of required) {
    const held = caregiver.credentials.filter((item) => item.typeId === typeId);
    if (held.length === 0) {
      block('credentialMissing', `${name} is required and not recorded`);
    } else if (!dates.every((date) => held.some((item) => coversDate(item, date)))) {
      block('credentialExpired', `${name} is not valid on the visit date`);
    }
  }

  const skills = new Set(caregiver.skills.map((skill) => skill.toLowerCase()));
  for (const skill of client.requiredSkills) {
    if (!skills.has(skill.toLowerCase())) {
      warn('skillMissing', `Skill not recorded: ${skill}`);
    }
  }
  const total = caregiver.scheduledWeeklyMinutes + visit.endMinute - visit.startMinute;
  if (caregiver.preferredWeeklyMinutes !== null && total > caregiver.preferredWeeklyMinutes) {
    warn(
      'abovePreferredHours',
      `Week would be ${total / 60} hours; preferred is ${caregiver.preferredWeeklyMinutes / 60}`,
    );
  }
  // Travel is not calculated, so a second visit the same day cannot be vouched for.
  if (caregiver.otherVisits.some((other) => dates.includes(other.date))) {
    warn('travelUnknown', 'Travel time between visits is unknown');
  }

  const outcome = findings.some((item) => item.severity === 'block')
    ? 'blocked'
    : findings.length > 0
      ? 'warning'
      : 'eligible';
  return { outcome, findings };
}
