// One CSV cell, quoted, with spreadsheet formula injection neutralized.
// A leading apostrophe forces Excel/Sheets to treat the cell as text when the
// value (after leading whitespace/control/BOM) would start a formula
// (=, +, -, @) or a tab/CR-prefixed payload. Real numbers stay numeric so
// counts and amounts keep their type in the sheet.
export function csvCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return `"${value}"`;
  const text = String(value ?? '');
  const safe = /^[\s\uFEFF\u0000-\u001F]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)
    ? "'" + text
    : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function csvRow(values: readonly unknown[]): string {
  return values.map(csvCell).join(',');
}
