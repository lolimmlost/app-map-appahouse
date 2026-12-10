/**
 * Vitest setup, loaded before every test file (see vitest.config.ts).
 * Unit tests need no global setup yet; add shared mocks or env here.
 */
process.env.BETTER_AUTH_SECRET ??= "test-only-secret"
