function hasCode(error: unknown, code: string): boolean {
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    if ('code' in current && current.code === code) {
      return true;
    }
    current = 'cause' in current ? current.cause : undefined;
  }
  return false;
}

export function isUniqueViolation(error: unknown): boolean {
  return hasCode(error, '23505');
}

export function isExclusionViolation(error: unknown): boolean {
  return hasCode(error, '23P01');
}
