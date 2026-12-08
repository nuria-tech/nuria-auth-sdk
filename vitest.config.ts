import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    execArgv: ['--no-experimental-webstorage'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/core/types.ts'],
      thresholds: {
        lines: 70,
        functions: 80,
        branches: 60,
        statements: 70,
      },
    },
  },
});
