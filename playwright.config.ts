/**
 * Playwright config for the U10 accessibility suite only (`npm run test:a11y`
 * = `playwright test tests/a11y`). Vitest owns every other test; it must not
 * collect tests/a11y (see the exclude in vite.config.ts).
 */

import { defineConfig } from "@playwright/test";

const BASE_URL = "http://localhost:5173";

export default defineConfig({
  testDir: "./tests/a11y",
  reporter: "list",
  use: {
    baseURL: BASE_URL,
  },
  webServer: {
    command: "npm run dev",
    url: BASE_URL,
    reuseExistingServer: !process.env["CI"],
  },
});
