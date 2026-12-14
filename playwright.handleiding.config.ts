import { defineConfig } from '@playwright/test';
import basis from './playwright.config';

// Alleen Chromium, alleen de schermafbeeldingen voor de handleiding.
export default defineConfig({
  ...basis,
  testMatch: '*.screens.ts',
  retries: 0,
  projects: basis.projects?.filter((p) => p.name === 'chromium'),
});
