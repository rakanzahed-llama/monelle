import { defineConfig } from 'vitest/config'

// Ask Monelle's saved test questions (evals/). They call the real model and cost a few cents,
// so they only run when asked: npm run eval:mona.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['evals/**/*.eval.ts'],
    environment: 'node',
    fileParallelism: false,
  },
})
