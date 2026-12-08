// End-to-end tests: a real browser against the real app and server code, with a throwaway database.
// Run with `npm run e2e`. Set E2E_CHROME to a Chrome or Chromium binary to use it instead of Playwright's own download.
import { defineConfig } from '@playwright/test';

const PORT = 8799;
export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}/`,
    launchOptions: process.env.E2E_CHROME ? { executablePath: process.env.E2E_CHROME, args: ['--no-sandbox'] } : {},
  },
  webServer: {
    command: `node --no-warnings scripts/local.ts ${PORT}`,
    url: `http://127.0.0.1:${PORT}/__db`,
    reuseExistingServer: false,
    env: {
      SLANCIO_TEST: '1',
      SLANCIO_ALLOWED:
        'alex@example.com,sam@example.com,new@example.com,phone@example.com,home@example.com,train@example.com,eat@example.com,progress@example.com,study@example.com,demo@example.com,track@example.com,setup@example.com,first@example.com,look@example.com,pick@example.com,quick@example.com,fresh@example.com,dayone@example.com,late@example.com,count@example.com,nowopen@example.com,dayoff@example.com,system@example.com,shortplan@example.com,switches@example.com,eatorder@example.com,weighin@example.com,setupweigh@example.com,mfporder@example.com,firstweigh@example.com,studyloop@example.com,studytoday@example.com,subjects@example.com,studystray@example.com,taper@example.com,prog@example.com,week@example.com,weekplan@example.com,review@example.com,reviewmon@example.com,notify@example.com,notifyno@example.com,notifyios@example.com,notifyskip@example.com,notifyrenew@example.com,notifykey@example.com,notifyout@example.com,habits@example.com,csv@example.com,mealweek@example.com',
    },
  },
});
