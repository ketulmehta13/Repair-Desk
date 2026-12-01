import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` throws outside the React Server bundler; in tests it's a no-op.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    restoreMocks: true,
    projects: [
      // Fast, no database: `npm test`
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      // Real Postgres (*_test database, auto-created + migrated): `npm run test:integration`
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.int.test.ts"],
          globalSetup: ["tests/integration/global-setup.ts"],
          fileParallelism: false, // tests share one database
          testTimeout: 20_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: ["lib/generated/**"],
    },
  },
});
