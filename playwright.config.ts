import { defineConfig, devices } from '@playwright/test';

// e2e: productiebuild (base /ladescan/) via `vite preview`, nagebootste camera en gemockte Worker.
// Lokaal zonder WebKit? Draai alleen Chromium: `npx playwright test --project=chromium`.
// Een al geïnstalleerde Chromium gebruiken: PW_CHROMIUM_PAD=/pad/naar/chromium
const chromiumPad = process.env.PW_CHROMIUM_PAD;

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4173/ladescan/',
    viewport: { width: 390, height: 844 },
    locale: 'nl-NL',
    serviceWorkers: 'block',
    trace: 'off',
    acceptDownloads: true,
    // alsof het welkomstscherm al geweest is; welkom.spec.ts begint met een lege app
    storageState: {
      cookies: [],
      origins: [
        {
          origin: 'http://localhost:4173',
          localStorage: [{ name: 'ladescan.instellingen', value: JSON.stringify({ welkomKlaar: true }) }],
        },
      ],
    },
  },
  webServer: {
    command: 'npm run build && npm run build:pc && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173/ladescan/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        ...(chromiumPad ? { launchOptions: { executablePath: chromiumPad } } : {}),
      },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 } } },
  ],
});
