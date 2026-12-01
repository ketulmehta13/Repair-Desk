// Client-safe display helpers. Money is integer paise everywhere; convert only for display.

const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inrPaise = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });

/** 150000 → "₹1,500", 150050 → "₹1,500.50" */
export function formatPaise(paise: number): string {
  assertPaise(paise);
  return (paise % 100 === 0 ? inrWhole : inrPaise).format(paise / 100);
}

/** Parse a user-entered rupee amount ("1,499.50") into integer paise. Returns null if invalid. */
export function rupeesToPaise(input: string | number): number | null {
  const text = String(input).replace(/[,₹\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  // String maths avoids float error (e.g. 1.1 * 100 = 110.00000000000001).
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

function assertPaise(paise: number) {
  if (!Number.isInteger(paise)) throw new TypeError(`Expected integer paise, got ${paise}`);
}

/** "9876543210" → "98765 43210" */
export function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

// Always format in shop time: servers run in UTC, browsers in the viewer's zone, and
// both must print the same string (also avoids React hydration mismatches).
const SHOP_TIME_ZONE = "Asia/Kolkata";
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: SHOP_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: SHOP_TIME_ZONE,
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const dayMonthFormatter = new Intl.DateTimeFormat("en-IN", { timeZone: SHOP_TIME_ZONE, day: "numeric", month: "short" });

/** "1 Dec 2026" */
export function formatDate(date: Date | string): string {
  return dateFormatter.format(new Date(date));
}

/** "1 Dec, 4:05 pm" */
export function formatDateTime(date: Date | string): string {
  return dateTimeFormatter.format(new Date(date));
}

/** "1 Dec" (chart axes) */
export function formatDayMonth(date: Date | string): string {
  return dayMonthFormatter.format(new Date(date));
}

/** Date → "2026-12-01" in shop time, for <input type="date"> values. */
export function toShopDateInput(date: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE }).format(new Date(date));
}

/** "Arjun Mehta" → "AM" */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts.at(-1)![0]! : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Percentage change, rounded. Returns null when there is no baseline to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}
