// One name everywhere (owner, 15 Dec), in a real browser: Settings → Your name changes the name Friends see too, and
// Undo puts both back. Made-up people only.
import { test, expect, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';

const app = (p: Page) => p.locator('#app');
const sheet = (p: Page) => p.locator('#sheet');
const bar = (p: Page) => p.locator('#app .topbar');

async function friendsName(p: Page): Promise<string> {
  await p.goto('/#friends');
  await app(p).getByRole('button', { name: 'Friends settings' }).click();
  await sheet(p)
    .getByRole('button', { name: /^Handle and name/ })
    .click();
  const v = await sheet(p).getByLabel('Display name').inputValue();
  await sheet(p).getByRole('button', { name: 'Cancel' }).click();
  return v;
}
async function rename(p: Page, first: string, last: string): Promise<void> {
  await p.goto('/#you');
  await bar(p).getByRole('button', { name: 'Settings', exact: true }).click();
  await app(p)
    .getByRole('button', { name: /^Your name/ })
    .click();
  await sheet(p).getByRole('textbox', { name: 'First name' }).fill(first);
  await sheet(p).getByRole('textbox', { name: 'Last name' }).fill(last);
  await sheet(p).getByRole('button', { name: 'Save' }).click();
}

test('changing your name in Settings changes your Friends name too, and Undo puts both back', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'samename@example.com', url: baseURL ?? '' }]);
  const p = await ctx.newPage();
  await p.goto('/');
  await p.getByText('I was sent a profile file').click();
  const prof = JSON.parse(fixtureProfile()) as { docs: { cfg: { data: { settings: { name: string } } } } };
  prof.docs.cfg.data.settings.name = 'Alex';
  await p.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await p.getByRole('button', { name: 'Import and start' }).click();
  await expect(p.locator('#tabs')).toBeVisible();
  // A Friends profile first.
  await p.goto('/#feed');
  await bar(p)
    .getByRole('button', { name: /^(Friends|Search people)/ })
    .click();
  await expect(sheet(p).getByRole('heading', { name: 'Choose your handle' })).toBeVisible();
  await sheet(p).getByRole('textbox', { name: 'Handle' }).fill('samename');
  await sheet(p).getByRole('button', { name: 'Save' }).click();
  await expect(sheet(p)).toHaveCount(0);
  expect(await friendsName(p)).toBe('Alex');

  await rename(p, 'Jo', 'Park');
  const toast = p.locator('#toast');
  await expect(toast).toContainText('Name saved, Friends too');
  expect(await friendsName(p)).toBe('Jo Park');

  // Undo, straight after another change.
  await rename(p, 'Sam', 'Kerr');
  await expect(toast).toContainText('Name saved, Friends too');
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect(app(p).getByRole('button', { name: 'Your name, Jo Park' })).toBeVisible();
  await expect.poll(() => friendsName(p)).toBe('Jo Park');
  await ctx.close();
});
