/** Whole cents for a rate per hour over some minutes, rounded half up. */
export function centsFor(minutes: number, rateCentsPerHour: number | null): number | null {
  return rateCentsPerHour === null ? null : Math.round((minutes * rateCentsPerHour) / 60);
}

/** Sums amounts, staying unknown if any part is. */
export function sumCents(values: ReadonlyArray<number | null>): number | null {
  return values.some((value) => value === null)
    ? null
    : values.reduce<number>((total, value) => total + (value ?? 0), 0);
}
