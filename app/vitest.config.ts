import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        // Pages projects have no `main`; the unit tests only need the D1 binding.
        miniflare: { compatibilityDate: "2026-11-01", d1Databases: ["DB"], bindings: { TEST_MIGRATIONS: migrations } },
      }),
    ],
    test: { include: ["test/core/**/*.test.ts"], setupFiles: ["./test/core/apply-migrations.ts"] },
  };
});
