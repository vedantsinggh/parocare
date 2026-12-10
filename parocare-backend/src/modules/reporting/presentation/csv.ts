export function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  let index = 0;
  while (index < text.length) {
    const code = text.charCodeAt(index);
    if (code > 32 && code !== 127) break;
    index += 1;
  }
  const prefix = text[index];
  const safe = prefix === '=' || prefix === '+' || prefix === '-' || prefix === '@'
    ? `'${text}`
    : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csvDocument(headers: readonly string[], rows: readonly (readonly unknown[])[]) {
  const lines = [headers, ...rows].map((row) =>
    row.map((value) => csvEscape(value)).join(','),
  );
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
