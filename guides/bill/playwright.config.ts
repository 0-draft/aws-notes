import { defineConfig, devices } from '@playwright/test';

/** Browser tests run against the built site, served under its GitHub Pages base path. */
const BASE_URL = 'http://localhost:4321/aws-notes/bill/';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  // Three engines because the CSS this site leans on is not uniformly old:
  // clip-path for the visually-hidden text, context-stroke on the diagram
  // arrowheads, and prefers-reduced-motion. A Chromium-only run would not
  // notice an arrowhead that renders nowhere else.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node scripts/serve-dist.mjs 4321',
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
