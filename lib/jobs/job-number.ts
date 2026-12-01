// Human-friendly job numbers (RD-1001, RD-1002, …) backed by the `counters` table.

export const JOB_NUMBER_COUNTER_KEY = "job_number";
export const JOB_NUMBER_START = 1000;

export function formatJobNumber(n: number): string {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError(`Invalid job sequence: ${n}`);
  return `RD-${n}`;
}
