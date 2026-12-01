// CSV generation (RFC 4180) with spreadsheet formula-injection protection.

type Cell = string | number | boolean | Date | null | undefined;

/**
 * A cell starting with = + - @ (or tab/CR) is executed as a formula by Excel/Sheets.
 * Customer-entered text (names, problems) must never run, so such cells get a leading
 * apostrophe, which spreadsheets show as plain text. Plain numbers are left alone.
 */
function neutralise(value: string): string {
  if (/^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value)) return `'${value}`;
  return value;
}

export function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  const text = value instanceof Date ? value.toISOString() : neutralise(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: Cell[][]): string {
  // BOM so Excel opens UTF-8 (₹, Indian names) correctly; CRLF per RFC 4180.
  return "﻿" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function csvResponse(filename: string, csv: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Paise → "1499.50" (no currency symbol, so spreadsheets treat it as a number). */
export const paiseToRupeesString = (paise: number) => (paise / 100).toFixed(2);
