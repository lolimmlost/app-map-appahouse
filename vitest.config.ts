import { defineConfig } from "vitest/config";
import { envOnlyMacros } from "vite-env-only";
import viteTsConfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [
    // Same macros as vite.config.ts, so tests can import server modules
    // such as db.server.ts that use serverOnly$.
    envOnlyMacros(),
    viteTsConfigPaths({
      projects: ["./tsconfig.json"],
    }),
  ],
  test: {
    // Test environment
    environment: "node",

    // Include test files
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "tests/unit/**/*.{test,spec}.{ts,tsx}",
      "tests/integration/**/*.{test,spec}.{ts,tsx}",
    ],

    // Exclude patterns
    exclude: [
      "node_modules",
      "dist",
      ".nitro",
      ".tanstack",
      "tests/e2e/**/*", // E2E tests use Playwright
    ],

    // Setup files
    setupFiles: ["./tests/setup.ts"],

    // Global test timeout
    testTimeout: 30000,

    // Coverage configuration
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json", "lcov"],
      reportsDirectory: "./coverage",
      include: [
        "src/lib/server/**/*.ts",
        "src/lib/server/repositories/**/*.ts",
        "src/lib/validation/**/*.ts",
        // Vitest 5 reads a pattern without a wildcard as a directory, so the
        // single file needs one.
        "src/lib/utils*.ts",
        "src/database/**/*.ts",
      ],
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.spec.ts",
        "node_modules",
        "tests",
      ],
      // No thresholds yet: coverage is about 1% with unit tests only. The old
      // "global" block was never enforced (vitest reads unknown keys as file
      // globs). Add real thresholds once integration tests exist.
    },

    // Reporter configuration
    reporters: ["verbose"],

    // Pool configuration for parallel execution
    pool: "forks",
    isolate: true,

    // Environment variables for tests
    env: {
      NODE_ENV: "test",
    },

    // Globals (if needed)
    globals: true,

    // Vitest 5 clears mock call history before each test by default; keep
    // the Vitest 4 behavior the existing tests were written for.
    clearMocks: false,
  },
});
