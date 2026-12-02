/** The page to return to after sign-in, only if it is inside this app. */
export function safeNext(value: string | null): string {
  if (!value?.startsWith('/')) {
    return '/';
  }
  const base = 'http://app.invalid';
  const url = new URL(value, base);
  const path = `${url.pathname}${url.search}`;
  return url.origin === base && !path.startsWith('//') ? path : '/';
}
