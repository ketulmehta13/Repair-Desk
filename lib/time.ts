// Shop-local calendar maths. Servers (Vercel) run in UTC, but "today" for the
// shop means the day in India. IST is a fixed UTC+05:30 with no DST, so a
// constant offset is exact.

export const SHOP_UTC_OFFSET_MINUTES = 330;
const OFFSET_MS = SHOP_UTC_OFFSET_MINUTES * 60_000;
export const DAY_MS = 24 * 60 * 60_000;

/** UTC instant of 00:00 shop-local time on the shop-local day containing `date`. */
export function startOfShopDay(date: Date = new Date()): Date {
  const local = date.getTime() + OFFSET_MS;
  return new Date(local - (((local % DAY_MS) + DAY_MS) % DAY_MS) - OFFSET_MS);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Whole + fractional days between two instants. */
export function daysBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / DAY_MS;
}
