import { defineConfig } from 'vitest/config';

/** QR Worker suite; runs inside `firebase emulators:exec` (npm run test:worker). */
export default defineConfig({
  test: {
    include: ['tests/worker/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
