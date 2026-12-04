import { defineConfig } from '@playwright/test';
const PORT = process.env.PORT || 4173;
export default defineConfig({
  testDir: 'tests/e2e', timeout: 30000, fullyParallel: false, workers: 1,
  use: { baseURL: `http://localhost:${PORT}`, launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} },
  projects: [{ name: 'mobile', use: { viewport: { width: 390, height: 800 } } }, { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } }],
  webServer: { command: `python3 -m http.server ${PORT} -d public`, port: Number(PORT), reuseExistingServer: true },
});
