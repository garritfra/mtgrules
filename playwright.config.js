// End-to-end tests: the real app in Chromium, phone-sized by default. Scryfall is replayed from
// tests/e2e/scryfall/ (see tests/e2e/fixtures.js), the clock is fixed so the card of the day is stable.
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'en-US',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    // local runs on systems Playwright can't install a browser on: CHROME=/path/to/chrome
    launchOptions: process.env.CHROME ? { executablePath: process.env.CHROME } : {},
  },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } }, grep: /@desktop/ },
  ],
  webServer: { command: `node tests/serve.mjs`, port: PORT, reuseExistingServer: !process.env.CI, env: { PORT: String(PORT) } },
});
