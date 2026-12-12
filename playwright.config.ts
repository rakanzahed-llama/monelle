import { defineConfig, devices } from '@playwright/test'

// Its own port, so a `npm run dev` server on 3000 is never mistaken for the build under test.
const PORT = 3100

export default defineConfig({
  testDir: './e2e',
  // Signed-in tests load her data from the real Supabase project over the internet. With the whole
  // suite running at once that can take longer than the default 5 seconds, so allow 15:
  // Monelle asks again after 10 seconds without an answer (src/lib/time-limit.ts), and that try needs time too.
  expect: { timeout: 15_000 },
  // A failed test keeps a full recording (screens, clicks, network) to replay with
  // `npx playwright show-trace test-results/<test>/trace.zip`, so a one-off failure can still be explained.
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  // Tests run against a production build: closer to what she'll use, and no dev-server reloads mid-test.
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'mobile', use: { ...devices['iPhone 13'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
  ],
})
