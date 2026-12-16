import { defineConfig } from 'vitest/config';

/** Pure unit tests (no emulator): npm run test:unit. */
export default defineConfig({
  test: { include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'], environment: 'node' },
});
