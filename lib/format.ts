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
