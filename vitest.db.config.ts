import { defineConfig } from 'vitest/config';

// Database tests run against a real Postgres (see docs/testing.md). Skipped when TEST_DATABASE_URL is unset.
export default defineConfig({
  test: { environment: 'node', include: ['supabase/tests/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 60_000 },
});
