// Calorie floors (safety step 1, owner, 17 Dec): Settings → Nutrition → Calories a day refuses a target under the floor
// (Save off, and why), and asks under the lowest suggested, with Change it or Use. Made-up plan only.
import { test, expect, type Page } from '@playwright/test';
import { fixtureProfile } from './fixture.ts';
import { openSettings } from './shell.ts';

async function calories(p: Page): Promise<void> {
  await openSettings(p);
  await p.getByRole('button', { name: /^Nutrition/ }).click();
  await p.getByRole('button', { name: /^Calories a day/ }).click();
  await expect(p.locator('#sheet').getByLabel('Calories a day (kcal)')).toBeVisible();
}

test('Calories a day: refused under 1,200, asked up to 1,400, Use saves it', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addCookies([{ name: 'testuser', value: 'kcalfloor@example.com', url: baseURL ?? '' }]);
  const p = await ctx.newPage();
  await p.goto('/');
  await p.getByText('I was sent a profile file').click();
  const prof = JSON.parse(fixtureProfile()) as {
    docs: { cfg: { data: { settings: { sex?: string; track: { kcal: boolean; food: string } } } } };
  };
  prof.docs.cfg.data.settings.sex = 'female';
  prof.docs.cfg.data.settings.track.kcal = true;
  // Track macros (18 Dec): Tick it's done has no calorie target.
  prof.docs.cfg.data.settings.track.food = 'mfp';
  await p.fill('textarea[aria-label="Profile text"]', JSON.stringify(prof));
  await p.getByRole('button', { name: 'Import and start' }).click();
  await expect(p.locator('#tabs')).toBeVisible();
  await calories(p);
  const sheet = p.locator('#sheet'),
    box = sheet.getByLabel('Calories a day (kcal)'),
    save = sheet.getByRole('button', { name: 'Save', exact: true });
  // Under the floor: said plainly, the box marked, Save off.
  await box.fill('1000');
  await expect(sheet.getByText('Slancio won’t set a target under 1,200 kcal a day.')).toBeVisible();
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expect(save).toBeDisabled();
  // Under the lowest suggested: asked, in place of Save.
  await box.fill('1300');
  await expect(sheet.getByText('That’s under 1,400, the lowest Slancio suggests. Use 1,300 anyway?')).toBeVisible();
  await expect(save).toBeDisabled();
  const change = sheet.getByRole('button', { name: 'Change it' }),
    use = sheet.getByRole('button', { name: 'Use 1,300' });
  for (const b of [change, use]) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
  await change.click();
  await expect(box).toBeFocused();
  await use.click();
  await expect(sheet).toHaveCount(0);
  await expect(p.getByRole('button', { name: /^Calories a day/ })).toContainText('1300 kcal');
  // 1,400 and over: saved as before.
  await p.getByRole('button', { name: /^Calories a day/ }).click();
  await box.fill('1800');
  await expect(sheet.getByText(/won’t set|lowest Slancio suggests/)).toHaveCount(0);
  await save.click();
  await expect(p.getByRole('button', { name: /^Calories a day/ })).toContainText('1800 kcal');
  await ctx.close();
});
