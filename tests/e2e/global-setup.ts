import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { Client } from "pg";
import { OUTBOX_FILE, e2eDatabaseUrl } from "./e2e-env";

/** Fresh E2E database: create if missing, migrate, seed the demo shop. */
export default async function globalSetup() {
  const url = new URL(e2eDatabaseUrl());
  const dbName = url.pathname.slice(1);

  const admin = new URL(url);
  admin.pathname = "/postgres";
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (!rowCount) await client.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.end();
  }

  const env = { ...process.env, DATABASE_URL: url.toString(), DIRECT_DATABASE_URL: "" };
  execSync("npx prisma migrate deploy", { env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "pipe" });
  rmSync(OUTBOX_FILE, { force: true });
}
