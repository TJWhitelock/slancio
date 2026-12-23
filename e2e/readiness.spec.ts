// Readiness review batches A and B (23 Dec): a new plan says nothing untrue on day one, and the visual bugs it found.
// Made-up people only.
import { type Browser, expect, type Page, test } from '@playwright/test';
import { firstRun, goTab, openSettings, setupFlow, toTab } from './shell.ts';

/** Wednesday 23 Dec 2026, 09:00. */
const WED = new Date(2026, 11, 23, 9, 0);

async function phone(browser: Browser, baseURL: string, user: string, dark = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    colorScheme: dark ? 'dark' : 'light',
  });
  await ctx.addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const page = await ctx.newPage();
  await page.clock.setFixedTime(WED);
  await page.goto('/');
  return page;
}

test('A cardio-only plan starting with walking: no gym screens, walks named as walks (B2, R5)', async ({
  browser,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  const page = await phone(browser, baseURL, 'readycardio@example.com');
  await firstRun(page, { first: 'Jo', areas: ['Exercise'], flow: 'stay' });
  await setupFlow(page, {
    answers: {
      'ex-what': ['Cardio'],
      'cardio-acts': ['Run'],
      'cardio-run': 'I’d rather start with walking',
    },
  });
  await expect(page.locator('#tabs')).toBeVisible();
  const app = page.locator('#app');
  // Today: Start here asks for nothing gym.
  await expect(app.getByRole('region', { name: 'Start here' })).toBeVisible();
  await expect.soft(app.getByRole('region', { name: 'Start here' })).not.toContainText('Start a workout');
  await page.screenshot({ path: 'test-results/ready-b2-today.png', fullPage: true });
  // Exercise: no gym card, Lifts row, Lifts chart or programme row.
  await goTab(page, 'Exercise');
  await expect(app.getByRole('heading', { name: 'This week' })).toBeVisible();
  await expect.soft(app.getByRole('button', { name: /Start workout/ })).toHaveCount(0);
  await expect.soft(app.getByText('Next up', { exact: true })).toHaveCount(0);
  await expect.soft(app.locator('.thisweek .row', { hasText: 'Lifts' })).toHaveCount(0);
  await expect.soft(app.locator('#lifts-h')).toHaveCount(0);
  await expect.soft(app.getByRole('button', { name: /^Your programme/ })).toHaveCount(0);
  // R5: walks, not runs.
  await expect.soft(app).not.toContainText('Easy run');
  await page.screenshot({ path: 'test-results/ready-b2-exercise.png', fullPage: true });
  await app.locator('.topbar').getByRole('button', { name: 'Cardio plan' }).click();
  await expect(app.locator('.navbar h1')).toHaveText('Cardio plan');
  await expect.soft(app).toContainText('2 walks a week');
  await expect.soft(app).toContainText('Thursday: Brisk walk');
  await expect.soft(app).toContainText('This week: Walk · 1 h');
  await expect.soft(app).not.toContainText(/Easy run|runs a week|Run · /);
  await page.screenshot({ path: 'test-results/ready-r5-cardioplan.png', fullPage: true });
  // Settings: the Exercise row has no gym programme in it.
  await openSettings(page);
  await expect.soft(app.getByRole('button', { name: /^Exercise/ })).not.toContainText('Your own');
  await page.screenshot({ path: 'test-results/ready-b2-settings.png', fullPage: true });
  await toTab(page, 'Today');
  await page.context().close();
});
