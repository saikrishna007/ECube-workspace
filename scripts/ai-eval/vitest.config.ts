// Runs only the AI evaluation (npm run eval:paste). Not part of npm run test.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/ai-eval/*.eval.ts'],
    testTimeout: 30 * 60_000,
  },
});
