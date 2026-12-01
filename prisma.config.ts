import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // CLI only (migrate/seed). Hosted Postgres poolers can break migrations, so prefer the
    // direct connection when provided; the app itself connects via DATABASE_URL (lib/db.ts).
    // `prisma generate` needs no DB, so CI can run postinstall without either variable.
    // Also accepts the names the Vercel ↔ Neon integration creates, so no renaming is needed.
    url:
      process.env.DIRECT_DATABASE_URL ||
      process.env.DATABASE_URL_UNPOOLED ||
      process.env.POSTGRES_URL_NON_POOLING ||
      process.env.DATABASE_URL ||
      "",
  },
});
