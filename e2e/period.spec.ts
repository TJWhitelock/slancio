// Period tracking, first version (owner, 15 Dec; Fable's review), in a real browser: offered when Sex is Female, its
// one home in Body log, Undo, period days marked on the weight chart (named for screen readers), and removable.
// Made-up people only.
import { test, expect, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';
import { said } from './shell.ts';

async function open(p: Page, baseURL: string, user: string, settings: Record<string, unknown>): Promise<void> {
  await p.context().addCookies([{ name: 'testuser', value: user, url: baseURL }]);
  const prof = JSON.parse(fixturePlan()) as { docs: { cfg: { data: { settings: Record<string, unknown> } } } };
  Object.assign(prof.docs.cfg.data.settings, settings);
  // Weight tracked, so the chart can show the marks.
  (prof.docs.cfg.data.settings.track as Record<string, unknown>).weight = true;
  await seed(p, JSON.stringify(prof));
  await p.goto('/');
  await expect(p.locator('#tabs')).toBeVisible({ timeout: 15000 });
}
const app = (p: Page) => p.locator('#app');

test('period days: offered for Female, logged in Body log with Undo, marked on the weight chart, removable', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  // Sex is given once in About you and can't be changed (owner, 16 Dec), so the plan starts as Female; the Male test
  // below shows it isn't offered otherwise.
  await open(page, baseURL, 'periodf@example.com', { sex: 'female' });
  await page.goto('/#more/track');
  const sw = app(page).getByRole('switch', { name: /^Period days/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  // Not on Today's This day sheet any more: its one home is Body log.
  await page.goto('/#progress/body');
  const card = page.getByRole('region', { name: 'Period' });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Period started' }).click();
  // "Day 1" is the confirmation: no Undo bar (toast plan Q3), the words read out; the day's own toggle takes it off.
  await expect(said(page)).toContainText('Period started on');
  await expect(page.locator('#toast.on')).toHaveCount(0);
  await expect(card.getByText(/^Day 1$/)).toBeVisible();
  // The two weeks' toggles: 44px and pressed for the day.
  const days = card.getByRole('list', { name: /^Period days/ }).getByRole('button');
  await days.last().click();
  await expect(card.getByText(/^Day 1$/)).toHaveCount(0);
  await card.getByRole('button', { name: 'Period started' }).click();
  await expect(days).toHaveCount(14);
  await expect(days.last()).toHaveAttribute('aria-pressed', 'true');
  const b = await days.first().boundingBox();
  expect(Math.round(b?.height ?? 0)).toBeGreaterThanOrEqual(44);
  // A weigh-in, then Trends: the day is a hatched band, named in the chart's table, with a key.
  await page.getByRole('spinbutton', { name: /^Weight on .* in kg$/ }).fill('63.4');
  await page.getByRole('spinbutton', { name: /^Weight on .* in kg$/ }).blur();
  await page.goto('/#you/trends');
  await expect(app(page).locator('.markband')).toHaveCount(1);
  await expect(app(page).getByText('Period days', { exact: true })).toBeVisible();
  await expect(app(page).locator('table.sr, .sr table').first()).toContainText('period day');
  // Remove period days, with Undo.
  await page.goto('/#progress/body');
  await card.getByRole('button', { name: 'Remove period days' }).click();
  await expect(days.last()).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
  await expect(days.last()).toHaveAttribute('aria-pressed', 'true');
});

test('period days are never in the This day sheet, and a Male plan is never offered them', async ({
  page,
  baseURL,
}) => {
  if (!baseURL) throw new Error('no baseURL');
  await open(page, baseURL, 'periodm@example.com', { sex: 'male' });
  await page.goto('/#more/track');
  await expect(app(page).getByRole('switch', { name: /^Period days/ })).toHaveCount(0);
  await page.goto('/#today');
  await app(page)
    .locator('.topbar')
    .getByRole('button', { name: /^This day/ })
    .click();
  await expect(page.locator('#sheet').getByText('On my period')).toHaveCount(0);
});
