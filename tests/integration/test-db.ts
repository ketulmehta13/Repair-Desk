import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * Integration tests run against a separate database: TEST_DATABASE_URL, or the
 * dev DATABASE_URL with "_test" appended to the database name. Never the dev DB.
 */
export function testDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) throw new Error("Set TEST_DATABASE_URL (or DATABASE_URL) to run integration tests.");

  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname.replace(/\/+$/, "")}_test`;

  const dbName = url.pathname.slice(1);
  // Guard: the suite truncates tables, so it must only ever touch a *_test database.
  if (!/^[a-z0-9_]+_test$/.test(dbName)) {
    throw new Error(`Refusing to run integration tests against "${dbName}" (name must end in _test).`);
  }
  return url.toString();
}

export function createTestClient(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
}

/** Empties every table, children first. */
export async function resetDatabase(client: PrismaClient) {
  await client.$executeRawUnsafe(
    `TRUNCATE TABLE audit_logs, notifications, payments, job_events, job_photos, jobs, customers, otp_codes, webhook_events, counters, rate_limits, users RESTART IDENTITY CASCADE`,
  );
}
