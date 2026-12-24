// Names are set once in About you and shown, not changed (owner, 16 Dec): Settings shows your name and sex as values to
// read, and Friends shows the same name with no box to change it. Made-up people only.
import { test, expect, type Page } from '@playwright/test';
import { fixturePlan, seed } from './fixture.ts';

const app = (p: Page) => p.locator('#app');
const sheet = (p: Page) => p.locator('#sheet');
const bar = (p: Page) => p.locator('#app .topbar');

test('your name and sex are shown in Settings and on Friends, and can’t be changed', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'samename@example.com', url: baseURL ?? '' }]);
  const p = await ctx.newPage();
  const prof = JSON.parse(fixturePlan()) as {
    docs: { cfg: { data: { settings: { name: string; lastName?: string; sex?: string } } } };
  };
  prof.docs.cfg.data.settings.name = 'Alex';
  prof.docs.cfg.data.settings.lastName = 'Lee';
  prof.docs.cfg.data.settings.sex = 'male';
  await seed(p, JSON.stringify(prof));
  await p.goto('/');
  await expect(p.locator('#tabs')).toBeVisible({ timeout: 15000 });
  await p.goto('/#you');
  await bar(p).getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(app(p).getByText('Alex Lee')).toBeVisible();
  await expect(app(p).getByText('Male', { exact: true })).toBeVisible();
  await expect(app(p).getByRole('button', { name: /^Your name/ })).toHaveCount(0);
  await expect(app(p).getByRole('button', { name: /^Sex/ })).toHaveCount(0);
  // Friends: the handle can be chosen; the name is the one given, with no box.
  await p.goto('/#feed');
  await bar(p)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(sheet(p).getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await expect(sheet(p)).toContainText('Name shown to friendsAlex Lee');
  await expect(sheet(p).getByLabel('Name shown to friends')).toHaveCount(0);
  // Saved: the profile on You (Friends has no header of its own since 17 Dec) keeps the name Settings shows.
  await sheet(p).getByRole('textbox', { name: 'Username' }).fill('fn_alex');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(p)).toHaveCount(0);
  await p.goto('/#you');
  await expect(app(p).getByText('Alex Lee', { exact: true })).toBeVisible();
  await expect(app(p).getByText(/^@fn_alex/)).toBeVisible();
  await ctx.close();
});
