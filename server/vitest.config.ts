import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@shared': path.resolve(here, '../shared/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Integration suites each open their own temp SQLite file; keep them isolated.
    pool: 'forks',
    // Every suite's setup migrates a fresh database and hashes a few passwords. With all
    // ~35 files starting at once on an ordinary office/laptop CPU, 10s (the default) was
    // not always enough — files failed before running a single test. Setup only; test
    // assertions are unaffected.
    hookTimeout: 60_000,
    // the same ordinary CPU, busy with ~36 files at once: a 5s test limit sometimes cut a
    // fast test off while it waited for its turn (update-check, 2026-12-05). Real hangs
    // still fail.
    testTimeout: 30_000,
  },
});
