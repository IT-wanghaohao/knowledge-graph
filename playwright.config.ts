import { defineConfig } from '@playwright/test'

// Preview the production build so offline caching is exercised alongside editor flows.
export default defineConfig({
  testDir: './test/browser',
  use: { baseURL: 'http://localhost:4278', browserName: 'chromium', channel: 'msedge' },
  webServer: { command: 'npm run preview -- --host localhost --port 4278 --strictPort', url: 'http://localhost:4278' },
})
